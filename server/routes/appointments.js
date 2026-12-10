import { Router } from 'express';
import { prisma } from '../store/db.js';
import { isStaff, parseId } from '../utils/access.js';
import {
  isValidDateKey, isWorkingDayKey, isValidSlot, isPastSlot, dbDateKey, DAY_NAMES, weekdayOfKey, clinicNow,
} from '../../src/shared/schedule.js';
import { holidayName, holidaysInRange } from '../../src/shared/holidays.js';
import { medicalAlerts, ALERT_FIELDS } from '../../src/shared/medicalAlerts.js';
import { foldText } from '../../src/shared/text.js';

const router = Router();

const STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];
const ACTIVE = { isDeleted: false, status: { not: 'CANCELLED' } };
// Online booking is open to anyone who registers: cap how many upcoming
// appointments a patient can hold so one account can't fill the calendar.
export const PATIENT_MAX_UPCOMING = 3;

const include = {
  patient: { select: { id: true, firstName: true, lastName: true, phone: true, medicalHistory: { select: ALERT_FIELDS } } },
  doctor: { select: { id: true, firstName: true, lastName: true, specialization: true } },
};

const format = (apt) => ({
  id: apt.id,
  patientId: apt.patientId,
  patientName: `${apt.patient.lastName} ${apt.patient.firstName}`,
  contact: apt.patient.phone,
  doctorId: apt.doctorId,
  doctor: `Dr. ${apt.doctor.firstName} ${apt.doctor.lastName}`,
  date: dbDateKey(apt.date),
  time: apt.time,
  status: apt.status.toLowerCase(),
  notes: apt.notes,
  alerts: medicalAlerts(apt.patient.medicalHistory),
  createdAt: apt.createdAt.toISOString(),
});

// Medical alerts are for staff only (also keeps unverified patients from
// seeing medical data through their own appointments).
const out = (req, apt) => (isStaff(req.user) ? format(apt) : { ...format(apt), alerts: [] });

class SlotError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const dateOf = (key) => new Date(`${key}T00:00:00Z`);

/**
 * Throws SlotError unless (date, time, doctor) is a bookable slot:
 * working day, fixed hourly slot, not in the past, clinic/doctor not off,
 * doctor free and patient not already booked at that hour.
 */
const assertBookable = async ({ date, time, doctorId, patientId, excludeId = null, allowPast = false }) => {
  if (!isValidDateKey(date)) throw new SlotError('Dată invalidă.');
  if (!isWorkingDayKey(date)) throw new SlotError(`Clinica nu lucrează ${DAY_NAMES[weekdayOfKey(date)].toLowerCase()}.`);
  if (!isValidSlot(time)) throw new SlotError('Programările se fac din oră în oră, între 09:00 și 19:00.');
  if (!allowPast && isPastSlot(date, time)) throw new SlotError('Nu se pot face programări în trecut.');

  const holiday = holidayName(date);
  if (holiday) throw new SlotError(`Clinica este închisă: ${holiday}.`);

  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, isDeleted: false } });
  if (!doctor) throw new SlotError('Medicul nu există.');

  const closed = await prisma.closedDay.findFirst({
    where: { date: dateOf(date), OR: [{ doctorId: null }, { doctorId }] },
  });
  if (closed) throw new SlotError(`Ziua nu este disponibilă: ${closed.reason}.`);

  const notSelf = excludeId ? { id: { not: excludeId } } : {};
  const taken = await prisma.appointment.findFirst({ where: { ...ACTIVE, ...notSelf, doctorId, date: dateOf(date), time } });
  if (taken) throw new SlotError('Ora este deja ocupată. Alege altă oră.', 409);

  const patientBusy = await prisma.appointment.findFirst({ where: { ...ACTIVE, ...notSelf, patientId, date: dateOf(date), time } });
  if (patientBusy) throw new SlotError('Pacientul are deja o programare la această oră.', 409);
};

const handleError = (res, error, label) => {
  if (error instanceof SlotError) return res.status(error.status).json({ error: error.message });
  // Partial unique index on (doctor_id, date, time) — a concurrent booking won the race
  if (error?.code === 'P2002') return res.status(409).json({ error: 'Ora este deja ocupată. Alege altă oră.' });
  console.error(label, error);
  return res.status(500).json({ error: 'Internal server error' });
};

// GET /api/appointments — staff see all; a patient only their own
router.get('/', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 500);
    const where = { isDeleted: false };

    if (req.user.role === 'patient') {
      if (!req.user.patientId) return res.json({ data: [], pagination: { total: 0, page, limit, totalPages: 0 } });
      where.patientId = req.user.patientId;
    } else if (!isStaff(req.user)) {
      return res.status(403).json({ error: 'Acces interzis.' });
    } else {
      const patientId = parseId(req.query.patientId);
      if (patientId) where.patientId = patientId;
    }

    const status = String(req.query.status || '').toUpperCase();
    if (STATUSES.includes(status)) where.status = status;

    const doctorId = parseId(req.query.doctorId);
    if (doctorId) where.doctorId = doctorId;

    if (isValidDateKey(req.query.dateFrom) || isValidDateKey(req.query.dateTo)) {
      where.date = {};
      if (isValidDateKey(req.query.dateFrom)) where.date.gte = dateOf(req.query.dateFrom);
      if (isValidDateKey(req.query.dateTo)) where.date.lte = dateOf(req.query.dateTo);
    }

    const search = String(req.query.search || '').trim();
    if (search && isStaff(req.user)) {
      where.AND = search.split(/\s+/).map((t) => ({
        OR: [
          { patient: { searchName: { contains: foldText(t) } } },
          { patient: { phone: { contains: t.replace(/^0/, '') } } },
        ],
      }));
    }

    const order = req.query.order === 'desc' ? 'desc' : 'asc';
    const [data, total] = await Promise.all([
      prisma.appointment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ date: order }, { time: order }],
        include,
      }),
      prisma.appointment.count({ where }),
    ]);

    res.json({ data: data.map((a) => out(req, a)), pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } });
  } catch (error) {
    handleError(res, error, 'GET /api/appointments error:');
  }
});

// GET /api/appointments/slots/:doctorId?dateFrom&dateTo — booked hours + days off
router.get('/slots/:doctorId', async (req, res) => {
  const doctorId = parseId(req.params.doctorId);
  if (!doctorId) return res.status(400).json({ error: 'Medic invalid.' });
  const { dateFrom, dateTo } = req.query;
  if (!isValidDateKey(dateFrom) || !isValidDateKey(dateTo)) return res.status(400).json({ error: 'dateFrom și dateTo (YYYY-MM-DD) sunt obligatorii.' });

  try {
    const range = { gte: dateOf(dateFrom), lte: dateOf(dateTo) };
    const [appointments, closed] = await Promise.all([
      prisma.appointment.findMany({ where: { ...ACTIVE, doctorId, date: range }, select: { date: true, time: true } }),
      prisma.closedDay.findMany({ where: { date: range, OR: [{ doctorId: null }, { doctorId }] }, select: { date: true, reason: true } }),
    ]);

    const bookedSlots = {};
    for (const a of appointments) (bookedSlots[dbDateKey(a.date)] ||= []).push(a.time);
    // Legal holidays are computed; ClosedDay rows add leave and special closures.
    const closedDays = { ...holidaysInRange(dateFrom, dateTo), ...Object.fromEntries(closed.map((c) => [dbDateKey(c.date), c.reason])) };

    res.json({ doctorId, dateFrom, dateTo, bookedSlots, closedDays });
  } catch (error) {
    handleError(res, error, 'GET /api/appointments/slots error:');
  }
});

// GET /api/appointments/:id
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const apt = await prisma.appointment.findFirst({ where: { id, isDeleted: false }, include });
    if (!apt || (!isStaff(req.user) && apt.patientId !== req.user.patientId)) {
      return res.status(404).json({ error: 'Programarea nu a fost găsită.' });
    }
    res.json(out(req, apt));
  } catch (error) {
    handleError(res, error, 'GET /api/appointments/:id error:');
  }
});

// POST /api/appointments — staff book for anyone; a patient only for themself
router.post('/', async (req, res) => {
  try {
    const body = req.body ?? {};
    const staff = isStaff(req.user);
    const patientId = staff ? parseId(body.patientId) : req.user.patientId;
    const anyDoctor = body.doctorId === 'any';
    let doctorId = anyDoctor ? null : parseId(body.doctorId);
    const { date, time } = body;

    if (!staff && req.user.role !== 'patient') return res.status(403).json({ error: 'Acces interzis.' });
    if (!patientId) return res.status(400).json({ error: 'Selectează pacientul.' });
    if (!doctorId && !anyDoctor) return res.status(400).json({ error: 'Selectează medicul.' });

    const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
    if (!patient) return res.status(400).json({ error: 'Pacientul nu există.' });

    if (!staff) {
      const upcoming = await prisma.appointment.count({
        where: { ...ACTIVE, patientId, status: { in: ['PENDING', 'CONFIRMED'] }, date: { gte: dateOf(clinicNow().dateKey) } },
      });
      if (upcoming >= PATIENT_MAX_UPCOMING) {
        return res.status(400).json({ error: `Poți avea cel mult ${PATIENT_MAX_UPCOMING} programări viitoare. Pentru mai multe, sună la clinică.` });
      }
    }

    if (anyDoctor) {
      // "Oricare medic": the first doctor free at that hour.
      const doctors = await prisma.doctor.findMany({ where: { isDeleted: false }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], select: { id: true } });
      let lastError = new SlotError('Nu mai există niciun medic liber la această oră.', 409);
      for (const d of doctors) {
        try {
          await assertBookable({ date, time, doctorId: d.id, patientId });
          doctorId = d.id;
          break;
        } catch (err) {
          if (!(err instanceof SlotError)) throw err;
          if (err.message.startsWith('Pacientul are deja')) throw err;
          lastError = err.status === 409 ? new SlotError('Nu mai există niciun medic liber la această oră.', 409) : err;
        }
      }
      if (!doctorId) throw lastError;
    } else {
      await assertBookable({ date, time, doctorId, patientId });
    }

    // Patients' online requests wait for the clinic to confirm.
    const status = staff && STATUSES.includes(String(body.status).toUpperCase()) ? String(body.status).toUpperCase() : (staff ? 'CONFIRMED' : 'PENDING');
    const notes = body.notes ? String(body.notes).slice(0, 2000) : null;

    const created = await prisma.appointment.create({
      data: { date: dateOf(date), time, status, notes, patientId, doctorId },
      include,
    });
    res.status(201).json(out(req, created));
  } catch (error) {
    handleError(res, error, 'POST /api/appointments error:');
  }
});

// PUT /api/appointments/:id — staff edit anything; a patient may move or cancel their own future one
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const existing = await prisma.appointment.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Programarea nu a fost găsită.' });

    const body = req.body ?? {};
    const staff = isStaff(req.user);

    if (!staff) {
      if (existing.patientId !== req.user.patientId) return res.status(404).json({ error: 'Programarea nu a fost găsită.' });
      if (isPastSlot(dbDateKey(existing.date), existing.time)) return res.status(400).json({ error: 'Programarea a trecut deja.' });
      if (['CANCELLED', 'COMPLETED'].includes(existing.status)) return res.status(400).json({ error: 'Programarea nu mai poate fi modificată.' });
      const keys = Object.keys(body);

      // 1) Cancel own appointment
      if (keys.length === 1 && String(body.status).toUpperCase() === 'CANCELLED') {
        const updated = await prisma.appointment.update({ where: { id }, data: { status: 'CANCELLED' }, include });
        return res.json(out(req, updated));
      }
      // 2) Move own appointment (new day/hour/doctor, reason); the clinic confirms it again
      if (keys.length && keys.every((k) => ['date', 'time', 'doctorId', 'notes'].includes(k))) {
        const next = {
          date: body.date ?? dbDateKey(existing.date),
          time: body.time ?? existing.time,
          doctorId: body.doctorId !== undefined ? parseId(body.doctorId) : existing.doctorId,
          patientId: existing.patientId,
        };
        if (!next.doctorId) return res.status(400).json({ error: 'Selectează medicul.' });
        const moved = next.date !== dbDateKey(existing.date) || next.time !== existing.time || next.doctorId !== existing.doctorId;
        if (moved) await assertBookable({ ...next, excludeId: id });
        const data = {
          ...(moved ? { date: dateOf(next.date), time: next.time, doctorId: next.doctorId, status: 'PENDING' } : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).slice(0, 2000) : null } : {}),
        };
        const updated = await prisma.appointment.update({ where: { id }, data, include });
        return res.json(out(req, updated));
      }
      return res.status(403).json({ error: 'Poți să îți muți sau să îți anulezi programarea.' });
    }

    const data = {};
    const next = {
      date: body.date ?? dbDateKey(existing.date),
      time: body.time ?? existing.time,
      doctorId: body.doctorId !== undefined ? parseId(body.doctorId) : existing.doctorId,
      patientId: body.patientId !== undefined ? parseId(body.patientId) : existing.patientId,
    };
    if (!next.doctorId) return res.status(400).json({ error: 'Selectează medicul.' });
    if (!next.patientId) return res.status(400).json({ error: 'Selectează pacientul.' });

    const slotChanged =
      next.date !== dbDateKey(existing.date) || next.time !== existing.time ||
      next.doctorId !== existing.doctorId || next.patientId !== existing.patientId;

    let status = existing.status;
    if (body.status !== undefined) {
      status = String(body.status).toUpperCase();
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Status invalid.' });
      data.status = status;
    }
    const reactivating = existing.status === 'CANCELLED' && status !== 'CANCELLED';

    // A moved slot must always be well-formed, even when it's being cancelled.
    if (slotChanged && (!isValidDateKey(next.date) || !isValidSlot(next.time))) {
      return res.status(400).json({ error: 'Dată sau oră invalidă.' });
    }
    if (status === 'COMPLETED' && status !== existing.status && !isPastSlot(next.date, next.time)) {
      return res.status(400).json({ error: 'O programare poate fi marcată finalizată doar după ce a început.' });
    }
    if (status !== 'CANCELLED' && (slotChanged || reactivating)) {
      // Undoing a mistaken cancellation keeps its original (possibly past)
      // slot; only the free-slot checks apply then.
      await assertBookable({ ...next, excludeId: id, allowPast: !slotChanged });
    }
    if (slotChanged) {
      data.date = dateOf(next.date);
      data.time = next.time;
      data.doctorId = next.doctorId;
      data.patientId = next.patientId;
    }
    if (body.notes !== undefined) data.notes = body.notes ? String(body.notes).slice(0, 2000) : null;

    const updated = await prisma.appointment.update({ where: { id }, data, include });
    res.json(out(req, updated));
  } catch (error) {
    handleError(res, error, 'PUT /api/appointments/:id error:');
  }
});

// DELETE /api/appointments/:id — soft delete (staff only; patients cancel instead)
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Acces interzis.' });
  try {
    const existing = await prisma.appointment.findFirst({ where: { id, isDeleted: false } });
    if (!existing) return res.status(404).json({ error: 'Programarea nu a fost găsită.' });
    await prisma.appointment.update({ where: { id }, data: { isDeleted: true, deletedAt: new Date() } });
    res.status(204).send();
  } catch (error) {
    handleError(res, error, 'DELETE /api/appointments/:id error:');
  }
});

export default router;
