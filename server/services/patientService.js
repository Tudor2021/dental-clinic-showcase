import bcrypt from 'bcryptjs';
import { prisma } from '../store/db.js';
import { parseCnp } from '../../src/shared/cnp.js';
import { normalizePhone } from '../../src/shared/phone.js';
import { COUNTIES } from '../../src/shared/counties.js';
import { revokeAllSessions } from './sessionService.js';
import { patientSearchName } from '../../src/shared/text.js';

export class PatientInputError extends Error {}

// Passwords are deliberately simple: the clinic often sets the patient's CNP
// (digits only) as the password at the front desk. Brute force is handled by
// the per-account lockout + IP rate limit in routes/auth.js.
export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 72; // bcrypt limit

export const validatePassword = (password) => {
  const p = String(password ?? '');
  if (p.length < PASSWORD_MIN_LENGTH) throw new PatientInputError(`Parola trebuie să aibă minim ${PASSWORD_MIN_LENGTH} caractere.`);
  if (p.length > PASSWORD_MAX_LENGTH) throw new PatientInputError('Parola este prea lungă.');
  return p;
};

const str = (v, max, label, { required = false } = {}) => {
  const s = String(v ?? '').trim();
  if (!s) {
    if (required) throw new PatientInputError(`${label} este obligatoriu.`);
    return null;
  }
  if (s.length > max) throw new PatientInputError(`${label} poate avea maxim ${max} caractere.`);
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

  if (has('firstName')) out.firstName = str(body.firstName, 100, 'Prenumele', { required: true });
  if (has('lastName')) out.lastName = str(body.lastName, 100, 'Numele', { required: true });

  if (has('phone')) {
    const phone = normalizePhone(body.phone);
    if (!phone) throw new PatientInputError('Număr de telefon invalid (ex. 0721 123 456).');
    out.phone = phone;
  }

  if (has('cnp')) {
    const raw = String(body.cnp ?? '').trim();
    if (raw) {
      const parsed = parseCnp(raw);
      if (!parsed) throw new PatientInputError('CNP-ul nu e corect. Verifică cele 13 cifre de pe buletin; dacă nu ai CNP, lasă câmpul gol și completează data nașterii.');
      out.cnp = parsed.cnp;
      out.birthDate = parsed.birthDate;
      out.sex = parsed.sex;
    } else {
      out.cnp = null;
    }
  }

  // Manual birth date only when there is no CNP (e.g. foreign patients)
  if (!out.cnp && has('birthDate') && body.birthDate) {
    const d = new Date(body.birthDate);
    if (Number.isNaN(d.getTime()) || d > new Date()) throw new PatientInputError('Data nașterii este invalidă.');
    out.birthDate = d;
  }

  if (has('email')) {
    const email = str(body.email, 255, 'Emailul');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PatientInputError('Email invalid.');
    out.email = email ? email.toLowerCase() : null;
  }

  if (has('county')) {
    const county = str(body.county, 60, 'Județul');
    if (county && !COUNTIES.includes(county)) throw new PatientInputError('Județ invalid.');
    out.county = county;
  }
  if (has('city')) out.city = str(body.city, 100, 'Localitatea');
  if (has('address')) out.address = str(body.address, 255, 'Adresa');

  if (has('smsConsent')) out.smsConsent = body.smsConsent === true || body.smsConsent === 'true';

  if (requireConsent && body.gdprConsent !== true && body.gdprConsent !== 'true') {
    throw new PatientInputError('Este necesar acordul pentru prelucrarea datelor personale.');
  }
  if (body.gdprConsent === true || body.gdprConsent === 'true') out.gdprConsentAt = new Date();

  const hasPassword = body.password !== undefined && body.password !== null && String(body.password) !== '';
  if (requireAccount && !hasPassword) throw new PatientInputError('Parola este obligatorie.');
  const password = hasPassword ? validatePassword(body.password) : null;

  return { patient: out, password };
};

const uniqueError = (err) => {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? err.meta?.driverAdapterError?.cause?.constraint?.fields ?? err.message);
  if (target.includes('cnp')) return new PatientInputError('Există deja un pacient cu acest CNP.');
  if (target.includes('phone')) return new PatientInputError('Există deja un cont cu acest număr de telefon.');
  if (target.includes('email')) return new PatientInputError('Există deja un cont cu acest email.');
  return new PatientInputError('Datele introduse există deja în sistem.');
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
        if (existing) throw new PatientInputError('Există deja un cont cu acest număr de telefon.');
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
        // A changed phone or CNP means the account may have belonged to
        // someone else: end every open session of that account.
        if (before.phone !== updated.phone || before.cnp !== updated.cnp) {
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
      if (existing) throw new PatientInputError('Numărul de telefon al pacientului este deja folosit de alt cont.');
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
