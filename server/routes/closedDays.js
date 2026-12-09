import { Router } from 'express';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { parseId } from '../utils/access.js';
import { isValidDateKey, dbDateKey } from '../../src/shared/schedule.js';

const router = Router();

const format = (c) => ({
  id: c.id,
  date: dbDateKey(c.date),
  reason: c.reason,
  doctorId: c.doctorId,
  doctor: c.doctor ? `Dr. ${c.doctor.firstName} ${c.doctor.lastName}` : null,
});

// GET /api/closed-days?from=YYYY-MM-DD&to=YYYY-MM-DD — everyone (calendar + booking)
router.get('/', async (req, res) => {
  try {
    const where = {};
    if (isValidDateKey(req.query.from) || isValidDateKey(req.query.to)) {
      where.date = {};
      if (isValidDateKey(req.query.from)) where.date.gte = new Date(`${req.query.from}T00:00:00Z`);
      if (isValidDateKey(req.query.to)) where.date.lte = new Date(`${req.query.to}T00:00:00Z`);
    }
    const days = await prisma.closedDay.findMany({
      where,
      orderBy: { date: 'asc' },
      include: { doctor: { select: { firstName: true, lastName: true } } },
    });
    res.json(days.map(format));
  } catch (error) {
    console.error('GET /api/closed-days error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/closed-days — admin marks a holiday / a doctor's leave
router.post('/', requireRole(['admin']), async (req, res) => {
  const { date, reason } = req.body ?? {};
  const doctorId = req.body?.doctorId ? parseId(req.body.doctorId) : null;
  if (!isValidDateKey(date)) return res.status(400).json({ error: 'Dată invalidă.' });
  if (!reason || !String(reason).trim()) return res.status(400).json({ error: 'Motivul este obligatoriu.' });
  try {
    const created = await prisma.closedDay.create({
      data: { date: new Date(`${date}T00:00:00Z`), reason: String(reason).trim().slice(0, 200), doctorId },
      include: { doctor: { select: { firstName: true, lastName: true } } },
    });
    res.status(201).json(format(created));
  } catch (error) {
    console.error('POST /api/closed-days error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', requireRole(['admin']), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    await prisma.closedDay.delete({ where: { id } });
    res.status(204).send();
  } catch (error) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Nu există.' });
    console.error('DELETE /api/closed-days/:id error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
