import { Router } from 'express';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { isStaff, parseId } from '../utils/access.js';
import { normalizePhone } from '../../src/shared/phone.js';

const router = Router();

// Patients only need what the booking form shows.
const publicSelect = { id: true, firstName: true, lastName: true, specialization: true };

// GET /api/doctors — every logged-in user (patients pick a doctor when booking)
router.get('/', async (req, res) => {
  try {
    const doctors = await prisma.doctor.findMany({
      where: { isDeleted: false },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      ...(isStaff(req.user) ? {} : { select: publicSelect }),
    });
    res.json(doctors);
  } catch (error) {
    console.error('GET /api/doctors error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const doctor = await prisma.doctor.findFirst({
      where: { id, isDeleted: false },
      ...(isStaff(req.user) ? {} : { select: publicSelect }),
    });
    if (!doctor) return res.status(404).json({ error: 'Medicul nu a fost găsit.' });
    res.json(doctor);
  } catch (error) {
    console.error('GET /api/doctors/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/doctors/:id — admin edits profile fields (accounts are created in /api/admin/users)
router.put('/:id', requireRole(['admin']), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const existing = await prisma.doctor.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Medicul nu a fost găsit.' });

    const { firstName, lastName, specialization, phone, email } = req.body ?? {};
    const data = {};
    if (firstName !== undefined) data.firstName = String(firstName).trim().slice(0, 100);
    if (lastName !== undefined) data.lastName = String(lastName).trim().slice(0, 100);
    if (specialization !== undefined) data.specialization = String(specialization).trim().slice(0, 100);
    if (email !== undefined) data.email = email ? String(email).trim().toLowerCase().slice(0, 255) : null;
    if (phone !== undefined) {
      const p = normalizePhone(phone);
      if (!p) return res.status(400).json({ error: 'Număr de telefon invalid.' });
      data.phone = p;
    }
    if (data.firstName === '' || data.lastName === '') return res.status(400).json({ error: 'Numele este obligatoriu.' });

    const updated = await prisma.doctor.update({ where: { id }, data });
    res.json(updated);
  } catch (error) {
    console.error('PUT /api/doctors/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
