import { Router } from 'express';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { CLINICAL_ROLES, requirePatientAccess, requireVerifiedPatient, parseId } from '../utils/access.js';
import { logAudit } from '../utils/audit.js';
import { isValidFdi, isValidToothStatus } from '../../src/shared/fdi.js';

const router = Router();

const historyInclude = {
  history: {
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    include: { doctor: { select: { id: true, firstName: true, lastName: true } } },
  },
};

const parseTooth = (req, res) => {
  const toothNumber = parseId(req.params.toothNumber);
  if (!toothNumber || !isValidFdi(toothNumber)) {
    res.status(400).json({ error: 'Număr de dinte invalid (notație FDI).' });
    return null;
  }
  return toothNumber;
};

const ensurePatient = async (patientId, res) => {
  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) res.status(404).json({ error: 'Pacientul nu a fost găsit.' });
  return patient;
};

// GET /api/teeth/patient/:patientId — all recorded teeth (missing rows = healthy)
router.get('/patient/:patientId', requirePatientAccess(), requireVerifiedPatient, async (req, res) => {
  try {
    const records = await prisma.toothRecord.findMany({
      where: { patientId: req.patientId },
      orderBy: { toothNumber: 'asc' },
      include: historyInclude,
    });
    res.json(records);
  } catch (error) {
    console.error('GET /api/teeth/patient/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/teeth/patient/:patientId/tooth/:toothNumber — set status / notes (upsert)
router.put(
  '/patient/:patientId/tooth/:toothNumber',
  requireRole(CLINICAL_ROLES),
  requirePatientAccess(),
  async (req, res) => {
    const toothNumber = parseTooth(req, res);
    if (!toothNumber) return;
    try {
      if (!(await ensurePatient(req.patientId, res))) return;

      const { status, notes } = req.body ?? {};
      const data = {};
      if (status !== undefined) {
        const s = String(status).toUpperCase();
        if (!isValidToothStatus(s)) return res.status(400).json({ error: 'Status invalid.' });
        data.status = s;
      }
      if (notes !== undefined) {
        if (notes !== null && typeof notes !== 'string') return res.status(400).json({ error: 'Notițe invalide.' });
        if (notes && notes.length > 500) return res.status(400).json({ error: 'Notițele pot avea maxim 500 de caractere.' });
        data.notes = notes || null;
      }

      const record = await prisma.toothRecord.upsert({
        where: { patientId_toothNumber: { patientId: req.patientId, toothNumber } },
        update: data,
        create: { patientId: req.patientId, toothNumber, ...data },
        include: historyInclude,
      });
      await logAudit(req, { action: 'UPDATE', entity: 'ToothRecord', entityId: record.id, patientId: req.patientId, details: { toothNumber, ...data } });
      res.json(record);
    } catch (error) {
      console.error('PUT /api/teeth/.../tooth/:n error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
);

// POST /api/teeth/patient/:patientId/tooth/:toothNumber/history — log a procedure
router.post(
  '/patient/:patientId/tooth/:toothNumber/history',
  requireRole(CLINICAL_ROLES),
  requirePatientAccess(),
  async (req, res) => {
    const toothNumber = parseTooth(req, res);
    if (!toothNumber) return;
    try {
      if (!(await ensurePatient(req.patientId, res))) return;

      const { procedure, date, notes } = req.body ?? {};
      const doctorId = parseId(req.body?.doctorId) ?? req.user.doctorId ?? null;
      if (!procedure || !String(procedure).trim()) return res.status(400).json({ error: 'Procedura este obligatorie.' });
      if (String(procedure).length > 200) return res.status(400).json({ error: 'Procedura poate avea maxim 200 de caractere.' });
      if (notes && String(notes).length > 2000) return res.status(400).json({ error: 'Notițele pot avea maxim 2000 de caractere.' });
      if (!doctorId) return res.status(400).json({ error: 'Selectează medicul.' });
      const when = date ? new Date(date) : new Date();
      if (Number.isNaN(when.getTime())) return res.status(400).json({ error: 'Dată invalidă.' });

      const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, isDeleted: false } });
      if (!doctor) return res.status(400).json({ error: 'Medicul nu există.' });

      // Optional: the tooth's status after the procedure (e.g. CARIES → FILLED)
      let newStatus;
      if (req.body?.status) {
        newStatus = String(req.body.status).toUpperCase();
        if (!isValidToothStatus(newStatus)) return res.status(400).json({ error: 'Status invalid.' });
      }
      const record = await prisma.toothRecord.upsert({
        where: { patientId_toothNumber: { patientId: req.patientId, toothNumber } },
        update: newStatus ? { status: newStatus } : {},
        create: { patientId: req.patientId, toothNumber, ...(newStatus ? { status: newStatus } : {}) },
      });
      const entry = await prisma.toothHistory.create({
        data: {
          procedure: String(procedure).trim(),
          date: when,
          notes: notes ? String(notes) : null,
          toothRecordId: record.id,
          doctorId,
        },
        include: { doctor: { select: { id: true, firstName: true, lastName: true } } },
      });
      await logAudit(req, { action: 'CREATE', entity: 'ToothHistory', entityId: entry.id, patientId: req.patientId, details: { toothNumber, procedure: entry.procedure, ...(newStatus ? { status: newStatus } : {}) } });
      res.status(201).json(entry);
    } catch (error) {
      console.error('POST /api/teeth/.../history error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },
);

export default router;
