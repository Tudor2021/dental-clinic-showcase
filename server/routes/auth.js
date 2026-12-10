import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { prisma } from '../store/db.js';
import { seedRolesAndPermissions } from '../store/seedRolesPermissions.js';
import { normalizePhone } from '../../src/shared/phone.js';
import { parsePatientInput, createPatient, PatientInputError } from '../services/patientService.js';
import { createSession, rotateSession, revokeSession, SESSION_TTL_MS } from '../services/sessionService.js';

const JWT_SECRET = process.env.JWT_SECRET;
const REFRESH_COOKIE = 'refreshToken';
const COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  path: '/api/auth',
  maxAge: SESSION_TTL_MS,
};

const router = Router();

// Only attempts that fail count against the IP limit, so a clinic where all
// staff share one public IP isn't throttled by normal logins and refreshes.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Prea multe încercări. Încearcă din nou mai târziu.' },
});

// ── Account lockout ───────────────────────────────────────────────
// Passwords may be short and digits-only (set by staff at the desk), so
// failures are capped per ACCOUNT (stored in the DB: survives restarts, and
// phone/email logins of the same user share one counter). Unknown
// identifiers get the same treatment in memory so lockouts don't reveal
// which phone numbers have accounts.
const LOCKOUT_MAX = 5;
const LOCKOUT_WINDOW = 15 * 60 * 1000;
const unknownAttempts = new Map();
// Compared against when the user doesn't exist, so timing doesn't reveal it.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const lockedMessage = (until) => {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60000));
  return `Prea multe încercări greșite. Încearcă din nou în ${minutes} minut${minutes === 1 ? '' : 'e'}.`;
};

const unknownLocked = (key) => {
  const e = unknownAttempts.get(key);
  return e?.lockedUntil && Date.now() < e.lockedUntil ? e.lockedUntil : null;
};

const recordUnknownFailure = (key) => {
  const e = unknownAttempts.get(key) || { count: 0, lockedUntil: null };
  e.count += 1;
  if (e.count >= LOCKOUT_MAX) { e.lockedUntil = Date.now() + LOCKOUT_WINDOW; e.count = 0; }
  unknownAttempts.set(key, e);
  if (unknownAttempts.size > 10_000) unknownAttempts.clear(); // bound memory
};

const recordUserFailure = (user) => {
  const failed = user.failedLogins + 1;
  const lock = failed >= LOCKOUT_MAX;
  return prisma.user.update({
    where: { id: user.id },
    data: lock ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCKOUT_WINDOW) } : { failedLogins: failed },
  });
};

// Exposed for tests
export const resetLockouts = () => unknownAttempts.clear();

// ── Helpers ───────────────────────────────────────────────────────
let seeded = false;
const ensureSeeded = async () => {
  if (!seeded) { await seedRolesAndPermissions(); seeded = true; }
};

const withRoles = { userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } } };

const buildUserPayload = async (user) => {
  const roleName = user.userRoles?.[0]?.role?.name ?? 'patient';
  const permissions = [...new Set(user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.name)))];
  const [doctor, patient] = await Promise.all([
    prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } }),
    prisma.patient.findUnique({ where: { userId: user.id }, select: { id: true } }),
  ]);
  return {
    id: user.id, firstName: user.firstName, lastName: user.lastName,
    phone: user.phone, email: user.email, role: roleName, permissions,
    doctorId: doctor?.id ?? null, patientId: patient?.id ?? null,
  };
};

const accessToken = (payload) =>
  jwt.sign({ userId: payload.id, role: payload.role, permissions: payload.permissions }, JWT_SECRET, { expiresIn: '30m' });

const startSession = async (req, res, user) => {
  const payload = await buildUserPayload(user);
  const refresh = await createSession(user.id, req.get('user-agent'));
  res.cookie(REFRESH_COOKIE, refresh, COOKIE_OPTS);
  return { ...payload, token: accessToken(payload) };
};

// ─── POST /api/auth/register — patient creates their own account ──
router.post('/register', credentialLimiter, async (req, res) => {
  await ensureSeeded();
  let input;
  try {
    input = parsePatientInput(req.body, { requireAccount: true, requireConsent: true });
  } catch (err) {
    if (err instanceof PatientInputError) return res.status(400).json({ error: err.message });
    throw err;
  }

  try {
    // Self-registered patients start unverified (no access to medical data).
    const { user } = await createPatient(input);
    const fullUser = await prisma.user.findUnique({ where: { id: user.id }, include: withRoles });
    const result = await startSession(req, res, fullUser);
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof PatientInputError) {
      // Generic on purpose: don't confirm whether someone is a patient here.
      return res.status(409).json({
        error: 'Nu am putut crea contul cu aceste date. Dacă ești deja pacient al clinicii, cere la recepție acces online.',
      });
    }
    console.error('POST /api/auth/register error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── POST /api/auth/login — phone (or staff email) + password ─────
router.post('/login', credentialLimiter, async (req, res) => {
  const identifier = String(req.body?.identifier ?? req.body?.phone ?? req.body?.email ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!identifier || !password) return res.status(400).json({ error: 'Introdu telefonul și parola.' });

  const phone = normalizePhone(identifier);
  const email = !phone && identifier.includes('@') ? identifier.toLowerCase() : null;
  if (!phone && !email) return res.status(400).json({ error: 'Număr de telefon invalid.' });

  const user = await prisma.user.findUnique({ where: phone ? { phone } : { email }, include: withRoles });
  const invalid = () => res.status(401).json({ error: 'Telefon sau parolă greșită.' });

  if (!user || user.isDeleted) {
    const key = phone ?? email;
    const until = unknownLocked(key);
    if (until) return res.status(429).json({ error: lockedMessage(until) });
    await bcrypt.compare(password, DUMMY_HASH);
    recordUnknownFailure(key);
    return invalid();
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return res.status(429).json({ error: lockedMessage(user.lockedUntil) });
  }

  if (!(await bcrypt.compare(password, user.password))) {
    await recordUserFailure(user);
    return invalid();
  }

  if (user.failedLogins || user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  }
  return res.json(await startSession(req, res, user));
});

// ─── POST /api/auth/refresh ───────────────────────────────────────
router.post('/refresh', async (req, res) => {
  const rotated = await rotateSession(req.cookies?.[REFRESH_COOKIE]);
  if (!rotated) {
    res.clearCookie(REFRESH_COOKIE, COOKIE_OPTS);
    return res.status(401).json({ error: 'Sesiune expirată.' });
  }
  const user = await prisma.user.findUnique({ where: { id: rotated.userId }, include: withRoles });
  if (!user || user.isDeleted) {
    res.clearCookie(REFRESH_COOKIE, COOKIE_OPTS);
    return res.status(401).json({ error: 'Sesiune expirată.' });
  }
  const payload = await buildUserPayload(user);
  res.cookie(REFRESH_COOKIE, rotated.token, COOKIE_OPTS);
  return res.json({ ...payload, token: accessToken(payload) });
});

// ─── POST /api/auth/logout ────────────────────────────────────────
router.post('/logout', async (req, res) => {
  await revokeSession(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, COOKIE_OPTS);
  return res.json({ ok: true });
});

export default router;
