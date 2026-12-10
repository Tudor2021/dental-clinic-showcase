import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { parseId, blockInDemo } from '../utils/access.js';
import { normalizePhone } from '../../src/shared/phone.js';
import { validatePassword, PatientInputError } from '../services/patientService.js';
import { revokeAllSessions } from '../services/sessionService.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
const STAFF_PASSWORD_MIN_LENGTH = 8;

// All admin routes require the admin role
router.use(requireRole(['admin']));

const STAFF_ACCOUNT_ROLES = ['admin', 'doctor', 'assistant'];

// ─── GET /api/admin/users ─────────────────────────────────────────
router.get('/users', async (_req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { isDeleted: false },
      include: { userRoles: { include: { role: true } }, doctor: true, patient: { select: { id: true } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });

    res.json(users.map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      email: u.email,
      role: u.userRoles[0]?.role?.name ?? 'patient',
      specialization: u.doctor?.specialization ?? null,
      patientId: u.patient?.id ?? null,
    })));
  } catch (error) {
    console.error('GET /api/admin/users error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── POST /api/admin/users — staff accounts (patients use /api/patients) ─
router.post('/users', async (req, res) => {
  const { firstName, lastName, email, password, role, specialization } = req.body ?? {};
  const phone = normalizePhone(req.body?.phone);

  if (!firstName?.trim() || !lastName?.trim() || !role) return res.status(400).json({ error: 'First name, last name and role are required.' });
  if (!phone) return res.status(400).json({ error: 'Invalid phone number.' });
  if (!STAFF_ACCOUNT_ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role. Patients are added from the Patients page.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email address.' });

  // Staff accounts open every patient file: no short PIN-style passwords here.
  if (String(password ?? '').length < STAFF_PASSWORD_MIN_LENGTH) {
    return res.status(400).json({ error: `Staff passwords must be at least ${STAFF_PASSWORD_MIN_LENGTH} characters long.` });
  }
  let validPassword;
  try {
    validPassword = validatePassword(password);
  } catch (err) {
    if (err instanceof PatientInputError) return res.status(400).json({ error: err.message });
    throw err;
  }

  try {
    const user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { phone } });
      if (existing && !existing.isDeleted) throw new PatientInputError('This phone number is already in use.');
      if (existing) {
        // Free the identifiers of a previously deleted account
        await tx.user.update({ where: { id: existing.id }, data: { phone: `del${existing.id}`, email: null } });
      }
      const roleRecord = await tx.role.findUnique({ where: { name: role } });
      const created = await tx.user.create({
        data: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone,
          email: email ? email.trim().toLowerCase() : null,
          password: await bcrypt.hash(validPassword, 10),
          ...(roleRecord ? { userRoles: { create: { roleId: roleRecord.id } } } : {}),
        },
      });
      if (role === 'doctor') {
        await tx.doctor.create({
          data: {
            firstName: created.firstName,
            lastName: created.lastName,
            email: created.email,
            phone,
            specialization: specialization?.trim() || 'General dentistry',
            userId: created.id,
          },
        });
      }
      return created;
    });
    await logAudit(req, { action: 'CREATE_ACCOUNT', entity: 'User', entityId: user.id, details: { role } });
    res.status(201).json({ id: user.id, firstName: user.firstName, lastName: user.lastName, phone: user.phone, email: user.email, role });
  } catch (error) {
    if (error instanceof PatientInputError) return res.status(400).json({ error: error.message });
    if (error?.code === 'P2002') return res.status(400).json({ error: 'This email or phone number is already in use.' });
    console.error('POST /api/admin/users error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── DELETE /api/admin/users/:id ──────────────────────────────────
router.delete('/users/:id', blockInDemo, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  if (id === req.user.userId) return res.status(400).json({ error: "You can't delete your own account." });

  try {
    const user = await prisma.user.findUnique({ where: { id }, include: { doctor: true } });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Disabling takes effect on the next request (verifyToken checks the DB).
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { isDeleted: true } }),
      revokeAllSessions(id),
      ...(user.doctor ? [prisma.doctor.update({ where: { id: user.doctor.id }, data: { isDeleted: true } })] : []),
    ]);
    await logAudit(req, { action: 'DISABLE_ACCOUNT', entity: 'User', entityId: id });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/users/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
