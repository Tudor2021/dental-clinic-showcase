import bcrypt from 'bcryptjs';
import { prisma } from '../store/db.js';
import { normalizePhone } from '../../src/shared/phone.js';
import { COUNTIES } from '../../src/shared/counties.js';
import { revokeAllSessions } from './sessionService.js';
import { patientSearchName } from '../../src/shared/text.js';

export class PatientInputError extends Error {}

// Passwords are deliberately simple: staff may set a short, digits-only
// password at the front desk for elderly patients. Brute force is handled by
// the per-account lockout + IP rate limit in routes/auth.js.
export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 72; // bcrypt limit

export const validatePassword = (password) => {
  const p = String(password ?? '');
  if (p.length < PASSWORD_MIN_LENGTH) throw new PatientInputError(`The password must be at least ${PASSWORD_MIN_LENGTH} characters long.`);
  if (p.length > PASSWORD_MAX_LENGTH) throw new PatientInputError('The password is too long.');
  return p;
};

const str = (v, max, label, { required = false } = {}) => {
  const s = String(v ?? '').trim();
  if (!s) {
    if (required) throw new PatientInputError(`${label} is required.`);
    return null;
  }
  if (s.length > max) throw new PatientInputError(`${label} can be at most ${max} characters long.`);
  return s;
};

/**
 * Validates and normalizes patient form input (register page + staff form).
 *  - requireAccount: a password must be given (self-registration)
 *  - requireConsent: GDPR consent checkbox must be ticked
 * Returns { patient: {...prisma fields}, password: string|null }.
 */
export const parsePatientInput = (body = {}, { requireAccount = false, requireConsent = false, partial = false } = {}) => {
  const out = {};
  const has = (k) => !partial || Object.prototype.hasOwnProperty.call(body, k);

  if (has('firstName')) out.firstName = str(body.firstName, 100, 'First name', { required: true });
  if (has('lastName')) out.lastName = str(body.lastName, 100, 'Last name', { required: true });

  if (has('phone')) {
    const phone = normalizePhone(body.phone);
    if (!phone) throw new PatientInputError('Invalid phone number (e.g. 0721 123 456).');
    out.phone = phone;
  }

  if (has('email')) {
    const email = str(body.email, 255, 'Email');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PatientInputError('Invalid email address.');
    out.email = email ? email.toLowerCase() : null;
  }

  if (has('county')) {
    const county = str(body.county, 60, 'County');
    if (county && !COUNTIES.includes(county)) throw new PatientInputError('Invalid county.');
    out.county = county;
  }
  if (has('city')) out.city = str(body.city, 100, 'City');
  if (has('address')) out.address = str(body.address, 255, 'Address');

  if (has('smsConsent')) out.smsConsent = body.smsConsent === true || body.smsConsent === 'true';

  if (requireConsent && body.gdprConsent !== true && body.gdprConsent !== 'true') {
    throw new PatientInputError('Consent to personal data processing is required.');
  }
  if (body.gdprConsent === true || body.gdprConsent === 'true') out.gdprConsentAt = new Date();

  const hasPassword = body.password !== undefined && body.password !== null && String(body.password) !== '';
  if (requireAccount && !hasPassword) throw new PatientInputError('Password is required.');
  const password = hasPassword ? validatePassword(body.password) : null;

  return { patient: out, password };
};

const uniqueError = (err) => {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? err.meta?.driverAdapterError?.cause?.constraint?.fields ?? err.message);
  if (target.includes('phone')) return new PatientInputError('An account with this phone number already exists.');
  if (target.includes('email')) return new PatientInputError('An account with this email already exists.');
  return new PatientInputError('These details already exist in the system.');
};

/**
 * Creates the Patient and, when a password is given, its login User (role
 * "patient") in one transaction. Children can be created without an account.
 */
export const createPatient = async ({ patient, password }) => {
  try {
    return await prisma.$transaction(async (tx) => {
      let user = null;
      if (password) {
        const existing = await tx.user.findUnique({ where: { phone: patient.phone } });
        if (existing) throw new PatientInputError('An account with this phone number already exists.');
        const role = await tx.role.findUnique({ where: { name: 'patient' } });
        user = await tx.user.create({
          data: {
            firstName: patient.firstName,
            lastName: patient.lastName,
            phone: patient.phone,
            email: patient.email || null,
            password: await bcrypt.hash(password, 10),
            ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
          },
        });
      }
      const created = await tx.patient.create({
        data: { ...patient, searchName: patientSearchName(patient), ...(user ? { userId: user.id } : {}) },
      });
      return { patient: created, user };
    });
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
};

export const updatePatient = async (id, { patient }) => {
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.patient.findUnique({ where: { id } });
      const names = { firstName: patient.firstName ?? before.firstName, lastName: patient.lastName ?? before.lastName };
      const updated = await tx.patient.update({ where: { id }, data: { ...patient, searchName: patientSearchName(names) } });
      if (updated.userId) {
        // Keep the login account in sync with the patient file
        const userData = {};
        if (patient.firstName) userData.firstName = patient.firstName;
        if (patient.lastName) userData.lastName = patient.lastName;
        if (patient.phone) userData.phone = patient.phone;
        if ('email' in patient) userData.email = patient.email || null;
        if (Object.keys(userData).length) await tx.user.update({ where: { id: updated.userId }, data: userData });
        // A changed phone means the account may have belonged to someone
        // else: end every open session of that account.
        if (before.phone !== updated.phone) {
          await revokeAllSessions(updated.userId, tx);
        }
      }
      return updated;
    });
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
};

/**
 * Staff sets a new password for a patient (e.g. after they forgot it).
 * Creates the login account if the patient does not have one yet.
 */
export const setPatientPassword = async (patientId, rawPassword) => {
  const password = validatePassword(rawPassword);
  const hash = await bcrypt.hash(password, 10);
  try {
    return await prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, isDeleted: false } });
      if (!patient) return null;
      if (patient.userId) {
        // New password also ends any existing session.
        await tx.user.update({
          where: { id: patient.userId },
          data: { password: hash, isDeleted: false, failedLogins: 0, lockedUntil: null },
        });
        await revokeAllSessions(patient.userId, tx);
        return { created: false };
      }
      const existing = await tx.user.findUnique({ where: { phone: patient.phone } });
      if (existing) throw new PatientInputError("The patient's phone number is already used by another account.");
      const role = await tx.role.findUnique({ where: { name: 'patient' } });
      const user = await tx.user.create({
        data: {
          firstName: patient.firstName,
          lastName: patient.lastName,
          phone: patient.phone,
          email: patient.email || null,
          password: hash,
          ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
        },
      });
      await tx.patient.update({ where: { id: patientId }, data: { userId: user.id } });
      return { created: true };
    });
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
};
