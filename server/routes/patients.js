import { Router } from 'express';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { STAFF_ROLES, CLINICAL_ROLES, requirePatientAccess, requireVerifiedPatient, parseId, blockInDemo, IS_DEMO_MODE } from '../utils/access.js';
import { revokeAllSessions } from '../services/sessionService.js';
import { logAudit } from '../utils/audit.js';
import {
  parsePatientInput, createPatient, updatePatient, setPatientPassword, PatientInputError,
} from '../services/patientService.js';
import { normalizePhone } from '../../src/shared/phone.js';
import { foldText } from '../../src/shared/text.js';

const router = Router();

const handleInputError = (res, err) => {
  if (err instanceof PatientInputError) {
    res.status(400).json({ error: err.message });
    return true;
  }
  return false;
};

// Fields shown in lists; never includes the login account itself.
const listSelect = {
  id: true, firstName: true, lastName: true, phone: true, cnp: true, birthDate: true,
  county: true, city: true, userId: true, verifiedAt: true, createdAt: true, updatedAt: true,
};

// GET /api/patients — staff only; search by name, phone or CNP
router.get('/', requireRole(STAFF_ROLES), async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 200);
    const search = String(req.query.search || '').trim();
    const sortBy = ['firstName', 'lastName', 'createdAt', 'updatedAt'].includes(req.query.sortBy) ? req.query.sortBy : 'lastName';
    const order = req.query.order === 'desc' ? 'desc' : 'asc';

    const where = { isDeleted: false };
    if (search) {
      const or = [];
      const terms = search.split(/\s+/).filter(Boolean);
      // Every word must appear in the name, in any order and with or without
      // diacritics ("crisan vasile" finds "Crișan Vasile")
      or.push({ AND: terms.map((t) => ({ searchName: { contains: foldText(t) } })) });
      const digits = search.replace(/\D/g, '');
      if (digits.length >= 4) {
        or.push({ cnp: { startsWith: digits } });
        const phone = normalizePhone(search);
        if (phone) or.push({ phone });
        else or.push({ phone: { contains: digits.replace(/^0/, '') } });
      }
      where.OR = or;
    }

    const [data, total] = await Promise.all([
      prisma.patient.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ [sortBy]: order }, { firstName: 'asc' }],
        select: listSelect,
      }),
      prisma.patient.count({ where }),
    ]);

    res.json({
      data: data.map(({ userId, ...p }) => ({ ...p, hasAccount: Boolean(userId) })),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('GET /api/patients error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/patients/:id — staff, or the patient themself
router.get('/:id', requirePatientAccess('id'), async (req, res) => {
  try {
    const patient = await prisma.patient.findFirst({
      where: { id: req.patientId, isDeleted: false },
      include: { medicalHistory: true },
    });
    if (!patient) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });
    const { userId, ...rest } = patient;
    // Unverified self-registered patients see their personal data only.
    const hideMedical = req.user.role === 'patient' && !patient.verifiedAt;
    res.json({ ...rest, medicalHistory: hideMedical ? null : rest.medicalHistory, hasAccount: Boolean(userId) });
  } catch (error) {
    console.error('GET /api/patients/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/patients — staff creates a patient (optionally with a login account)
router.post('/', requireRole(STAFF_ROLES), async (req, res) => {
  try {
    const input = parsePatientInput(req.body);
    // Created at the desk by staff: identity is checked there.
    input.patient.verifiedAt = new Date();
    const { patient } = await createPatient(input);
    await logAudit(req, { action: 'CREATE', entity: 'Patient', entityId: patient.id, patientId: patient.id, details: { withAccount: Boolean(input.password) } });
    const { userId, ...rest } = patient;
    res.status(201).json({ ...rest, hasAccount: Boolean(userId) });
  } catch (error) {
    if (handleInputError(res, error)) return;
    console.error('POST /api/patients error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/patients/:id — staff updates personal data (partial)
router.put('/:id', requireRole(STAFF_ROLES), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const existing = await prisma.patient.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });

    const { password: _ignored, ...body } = req.body ?? {};
    if (IS_DEMO_MODE && existing.userId && body.phone !== undefined) {
      return res.status(403).json({ error: 'În demo nu se poate schimba telefonul unui cont de test.' });
    }
    const input = parsePatientInput(body, { partial: true });
    const updated = await updatePatient(id, input);
    await logAudit(req, { action: 'UPDATE', entity: 'Patient', entityId: id, patientId: id, details: { fields: Object.keys(input.patient) } });
    const { userId, ...rest } = updated;
    res.json({ ...rest, hasAccount: Boolean(userId) });
  } catch (error) {
    if (handleInputError(res, error)) return;
    console.error('PUT /api/patients/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/patients/:id/password — staff sets a new password (creates the account if missing)
router.put('/:id/password', requireRole(STAFF_ROLES), blockInDemo, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const result = await setPatientPassword(id, req.body?.password);
    if (!result) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });
    await logAudit(req, { action: result.created ? 'CREATE_ACCOUNT' : 'SET_PASSWORD', entity: 'User', patientId: id });
    res.json({ ok: true, created: result.created });
  } catch (error) {
    if (handleInputError(res, error)) return;
    console.error('PUT /api/patients/:id/password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/patients/:id/verify — staff confirm the identity (ID card checked)
router.put('/:id/verify', requireRole(STAFF_ROLES), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const existing = await prisma.patient.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });
    const updated = await prisma.patient.update({ where: { id }, data: { verifiedAt: existing.verifiedAt ?? new Date() } });
    await logAudit(req, { action: 'VERIFY_IDENTITY', entity: 'Patient', entityId: id, patientId: id });
    res.json({ ok: true, verifiedAt: updated.verifiedAt });
  } catch (error) {
    console.error('PUT /api/patients/:id/verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/patients/:id — soft delete (admin only); also disables the login
router.delete('/:id', requireRole(['admin']), blockInDemo, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const existing = await prisma.patient.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });

    const now = new Date();
    await prisma.$transaction([
      prisma.patient.update({ where: { id }, data: { isDeleted: true, deletedAt: now } }),
      prisma.appointment.updateMany({ where: { patientId: id, isDeleted: false }, data: { isDeleted: true, deletedAt: now } }),
      ...(existing.userId
        ? [prisma.user.update({ where: { id: existing.userId }, data: { isDeleted: true } }), revokeAllSessions(existing.userId)]
        : []),
    ]);
    await logAudit(req, { action: 'DELETE', entity: 'Patient', entityId: id, patientId: id });
    res.status(204).send();
  } catch (error) {
    console.error('DELETE /api/patients/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Medical history (anamneză) ───────────────────────────────────
const HISTORY_FLAGS = ['diabetes', 'hypertension', 'heartDisease', 'anticoagulants', 'pregnancy', 'hepatitis', 'hiv', 'epilepsy', 'asthma'];
const HISTORY_TEXT = { allergies: 2000, currentMedication: 2000, otherConditions: 2000, notes: 5000 };

router.get('/:id/medical-history', requirePatientAccess('id'), requireVerifiedPatient, async (req, res) => {
  try {
    const history = await prisma.medicalHistory.findUnique({ where: { patientId: req.patientId } });
    res.json(history);
  } catch (error) {
    console.error('GET medical-history error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id/medical-history', requireRole(CLINICAL_ROLES), requirePatientAccess('id'), async (req, res) => {
  try {
    const patient = await prisma.patient.findFirst({ where: { id: req.patientId, isDeleted: false } });
    if (!patient) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });

    const body = req.body ?? {};
    const data = { updatedById: req.user.userId };
    for (const flag of HISTORY_FLAGS) if (flag in body) data[flag] = body[flag] === true;
    for (const [field, max] of Object.entries(HISTORY_TEXT)) {
      if (!(field in body)) continue;
      const v = body[field] == null ? '' : String(body[field]).trim();
      if (v.length > max) return res.status(400).json({ error: `Câmpul ${field} este prea lung.` });
      data[field] = v || null;
    }

    const history = await prisma.medicalHistory.upsert({
      where: { patientId: req.patientId },
      update: data,
      create: { patientId: req.patientId, ...data },
    });
    await logAudit(req, { action: 'UPDATE', entity: 'MedicalHistory', entityId: history.id, patientId: req.patientId, details: { fields: Object.keys(data).filter((k) => k !== 'updatedById') } });
    res.json(history);
  } catch (error) {
    console.error('PUT medical-history error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
