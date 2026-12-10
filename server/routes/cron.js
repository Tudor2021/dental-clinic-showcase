import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../store/db.js';
import { sendSms } from '../utils/sms.js';
import { clinicNow } from '../../src/shared/schedule.js';

// Endpoints called by an external scheduler (GitHub Actions / cron-job.org),
// because a sleeping free-tier server can't run its own timer reliably.
// Auth: header "Authorization: Bearer <CRON_SECRET>".

const router = Router();

const authorized = (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// A SENDING row older than this is considered abandoned and retried.
const STALE_MS = 10 * 60 * 1000;
const staleBefore = () => new Date(Date.now() - STALE_MS);

const tomorrowKey = (now = new Date()) => {
  const { dateKey } = clinicNow(now);
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export const reminderText = (apt, dateKey) => {
  const clinic = process.env.CLINIC_NAME || 'the dental clinic';
  const phone = process.env.CLINIC_PHONE ? ` To cancel, call ${process.env.CLINIC_PHONE}.` : '';
  // "Thursday, 10 January"
  const day = new Date(`${dateKey}T00:00:00Z`)
    .toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  return `Hello, ${apt.patient.firstName}! Reminder: you have an appointment at ${clinic} tomorrow, ${day}, at ${apt.time} with Dr. ${apt.doctor.lastName}.${phone}`;
};

// POST /api/cron/send-reminders — SMS for tomorrow's appointments (idempotent)
router.post('/send-reminders', async (req, res) => {
  if (!authorized(req)) return res.status(401).json({ error: 'Unauthorized' });

  const dateKey = req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : tomorrowKey();
  try {
    const appointments = await prisma.appointment.findMany({
      where: {
        date: new Date(`${dateKey}T00:00:00Z`),
        isDeleted: false,
        status: { in: ['PENDING', 'CONFIRMED'] },
        patient: { isDeleted: false, smsConsent: true },
        // Retry failures and attempts stuck in SENDING (crash/deploy mid-run);
        // skip anything sent, skipped, or genuinely in flight.
        smsLogs: {
          none: {
            type: 'REMINDER',
            OR: [{ status: { in: ['SENT', 'SKIPPED'] } }, { status: 'SENDING', sentAt: { gt: staleBefore() } }],
          },
        },
      },
      include: {
        patient: { select: { firstName: true, phone: true } },
        doctor: { select: { lastName: true } },
      },
      orderBy: { time: 'asc' },
    });

    const results = { date: dateKey, sent: 0, skipped: 0, failed: 0 };
    for (const apt of appointments) {
      // Claim the reminder first: the unique (appointment, type) row stops a
      // parallel run from texting the same patient twice.
      let log;
      try {
        log = await prisma.smsLog.create({ data: { appointmentId: apt.id, type: 'REMINDER', phone: apt.patient.phone, status: 'SENDING' } });
      } catch (err) {
        if (err?.code !== 'P2002') throw err;
        // A previous attempt failed or got stuck: re-claim it atomically.
        const claimed = await prisma.smsLog.updateMany({
          where: {
            appointmentId: apt.id,
            type: 'REMINDER',
            OR: [{ status: 'FAILED' }, { status: 'SENDING', sentAt: { lte: staleBefore() } }],
          },
          data: { status: 'SENDING', error: null, phone: apt.patient.phone, sentAt: new Date() },
        });
        if (claimed.count === 0) continue;
        log = await prisma.smsLog.findUnique({ where: { appointmentId_type: { appointmentId: apt.id, type: 'REMINDER' } } });
      }
      try {
        const { providerId, skipped } = await sendSms(apt.patient.phone, reminderText(apt, dateKey));
        await prisma.smsLog.update({ where: { id: log.id }, data: { status: skipped ? 'SKIPPED' : 'SENT', providerId } });
        results[skipped ? 'skipped' : 'sent']++;
      } catch (err) {
        await prisma.smsLog.update({ where: { id: log.id }, data: { status: 'FAILED', error: String(err.message).slice(0, 1000) } });
        results.failed++;
      }
    }
    res.json(results);
  } catch (error) {
    console.error('POST /api/cron/send-reminders error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
