import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import app from '../app.js';
import { prisma } from '../store/db.js';
import { seedRolesAndPermissions } from '../store/seedRolesPermissions.js';
import { resetLockouts } from '../routes/auth.js';
import { parseCnp } from '../../src/shared/cnp.js';
import { patientSearchName } from '../../src/shared/text.js';
import { WORKING_DAYS, clinicNow } from '../../src/shared/schedule.js';
import { holidayName } from '../../src/shared/holidays.js';

export { app, prisma };

// ─── Database ────────────────────────────────────────────────────
export async function resetDatabase() {
  await prisma.smsLog.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.patientFile.deleteMany();
  await prisma.medicalHistory.deleteMany();
  await prisma.toothHistory.deleteMany();
  await prisma.toothRecord.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.closedDay.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.session.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.user.deleteMany();
  await seedRolesAndPermissions();
  resetLockouts();
}

// ─── Tokens ──────────────────────────────────────────────────────
// verifyToken loads the user from the DB, so every token must belong to a
// real user with that role.
export const tokenFor = ({ userId, role }) =>
  jwt.sign({ userId, role, permissions: [] }, process.env.JWT_SECRET, { expiresIn: '1h' });

export const as = (token) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url) => request(app).post(url).set('Authorization', `Bearer ${token}`),
  put: (url) => request(app).put(url).set('Authorization', `Bearer ${token}`),
  delete: (url) => request(app).delete(url).set('Authorization', `Bearer ${token}`),
});

export const adminToken = async () => tokenFor({ userId: (await createStaffUser({ role: 'admin' })).id, role: 'admin' });
export const assistantToken = async () => tokenFor({ userId: (await createStaffUser({ role: 'assistant' })).id, role: 'assistant' });
export const doctorToken = (doctor) => tokenFor({ userId: doctor.userId, role: 'doctor' });
export const patientToken = (patient) => {
  if (!patient.userId) throw new Error('patientToken: patient has no account');
  return tokenFor({ userId: patient.userId, role: 'patient' });
};

// ─── Factories ───────────────────────────────────────────────────
let seq = 0;
const nextPhone = () => `+407${String(10000000 + ++seq).padStart(8, '0')}`;

// Valid CNP for a birth date (control digit computed)
export const makeCnp = (s, y, m, d, county = '12', serial = '345') => {
  const base = `${s}${String(y % 100).padStart(2, '0')}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}${county}${serial}`;
  const key = '279146358279';
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * Number(key[i]);
  const c = sum % 11 === 10 ? 1 : sum % 11;
  return base + c;
};

export async function createDoctor(overrides = {}) {
  const user = await createStaffUser({ role: 'doctor' });
  return prisma.doctor.create({
    data: { firstName: 'Andrei', lastName: 'Popa', phone: nextPhone(), specialization: 'Generală', userId: user.id, ...overrides },
  });
}

// Patients get a login account by default (needed for patientToken);
// pass account: false for e.g. a child without one, verified: false for a
// self-registered patient whose identity wasn't checked yet.
export async function createPatient({ password = 'parola1', account = true, verified = true, cnp = null, ...overrides } = {}) {
  const phone = overrides.phone ?? nextPhone();
  let userId = null;
  if (account) {
    const role = await prisma.role.findUnique({ where: { name: 'patient' } });
    const user = await prisma.user.create({
      data: {
        firstName: overrides.firstName ?? 'Maria', lastName: overrides.lastName ?? 'Ionescu', phone,
        password: await bcrypt.hash(password, 4),
        userRoles: { create: { roleId: role.id } },
      },
    });
    userId = user.id;
  }
  const parsed = cnp ? parseCnp(cnp) : null;
  const names = { firstName: overrides.firstName ?? 'Maria', lastName: overrides.lastName ?? 'Ionescu' };
  return prisma.patient.create({
    data: {
      firstName: 'Maria', lastName: 'Ionescu', searchName: patientSearchName(names), phone, userId,
      verifiedAt: verified ? new Date() : null,
      ...(parsed ? { cnp: parsed.cnp, birthDate: parsed.birthDate, sex: parsed.sex } : {}),
      ...overrides,
    },
  });
}

export async function createStaffUser({ role, phone = nextPhone(), email = null, password = 'parola1' }) {
  const roleRecord = await prisma.role.findUnique({ where: { name: role } });
  return prisma.user.create({
    data: {
      firstName: 'Staff', lastName: role, phone, email,
      password: await bcrypt.hash(password, 4),
      userRoles: { create: { roleId: roleRecord.id } },
    },
  });
}

// ─── Dates ───────────────────────────────────────────────────────
const addDays = (key, n) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// A bookable working day at least `minDaysAhead` days from today (clinic time)
export const futureWorkingDay = (minDaysAhead = 7) => {
  let key = addDays(clinicNow().dateKey, minDaysAhead);
  while (!WORKING_DAYS.includes(new Date(`${key}T00:00:00Z`).getUTCDay()) || holidayName(key)) key = addDays(key, 1);
  return key;
};

// First date on/after `fromKey` that falls on the given weekday (0 = Sunday)
export const nextWeekday = (weekday, fromKey = futureWorkingDay()) => {
  let key = fromKey;
  while (new Date(`${key}T00:00:00Z`).getUTCDay() !== weekday) key = addDays(key, 1);
  return key;
};

export const tomorrowKey = () => addDays(clinicNow().dateKey, 1);
export { addDays };
