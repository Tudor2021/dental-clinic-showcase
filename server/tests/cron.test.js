import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { app, prisma, resetDatabase, createPatient, createDoctor, tomorrowKey, addDays } from './helpers.js';
import { reminderText } from '../routes/cron.js';
import { stripDiacritics } from '../utils/sms.js';

const send = () => request(app).post('/api/cron/send-reminders').set('Authorization', 'Bearer test-cron-secret');

describe('SMS reminders', () => {
  let doctor;
  beforeEach(async () => {
    await resetDatabase();
    doctor = await createDoctor({ lastName: 'Popa' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterAll(() => prisma.$disconnect());

  // Created directly: tomorrow may be a Wednesday/holiday, the API would refuse it.
  const appointmentOn = (dateKey, patient, extra = {}) =>
    prisma.appointment.create({
      data: { date: new Date(`${dateKey}T00:00:00Z`), time: '10:00', status: 'CONFIRMED', doctorId: doctor.id, patientId: patient.id, ...extra },
    });

  it('requires the cron secret', async () => {
    expect((await request(app).post('/api/cron/send-reminders')).status).toBe(401);
    expect((await request(app).post('/api/cron/send-reminders').set('Authorization', 'Bearer wrong')).status).toBe(401);
  });

  it("texts tomorrow's patients who agreed to SMS, once", async () => {
    const yes = await createPatient({ firstName: 'Maria', smsConsent: true });
    const no = await createPatient({ firstName: 'Ion', smsConsent: false });
    const later = await createPatient({ firstName: 'Ana', smsConsent: true });
    const cancelled = await createPatient({ firstName: 'Dan', smsConsent: true });
    await appointmentOn(tomorrowKey(), yes);
    await appointmentOn(tomorrowKey(), no, { time: '11:00' });
    await appointmentOn(addDays(tomorrowKey(), 1), later);
    await appointmentOn(tomorrowKey(), cancelled, { time: '12:00', status: 'CANCELLED' });

    // SMS_PROVIDER=log in tests: nothing is sent, recorded as SKIPPED
    const first = await send();
    expect(first.body).toMatchObject({ date: tomorrowKey(), sent: 0, skipped: 1, failed: 0 });
    const logs = await prisma.smsLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ phone: yes.phone, status: 'SKIPPED', type: 'REMINDER' });

    const second = await send();
    expect(second.body).toMatchObject({ sent: 0, skipped: 0 });
  });

  it('retries a reminder stuck in SENDING for more than 10 minutes, not one in flight', async () => {
    const stuck = await createPatient({ smsConsent: true });
    const inFlight = await createPatient({ smsConsent: true });
    const a = await appointmentOn(tomorrowKey(), stuck);
    const b = await appointmentOn(tomorrowKey(), inFlight, { time: '11:00' });
    await prisma.smsLog.create({ data: { appointmentId: a.id, type: 'REMINDER', phone: stuck.phone, status: 'SENDING', sentAt: new Date(Date.now() - 20 * 60 * 1000) } });
    await prisma.smsLog.create({ data: { appointmentId: b.id, type: 'REMINDER', phone: inFlight.phone, status: 'SENDING' } });

    const res = await send();
    expect(res.body.skipped).toBe(1);
    expect((await prisma.smsLog.findUnique({ where: { appointmentId_type: { appointmentId: a.id, type: 'REMINDER' } } })).status).toBe('SKIPPED');
    expect((await prisma.smsLog.findUnique({ where: { appointmentId_type: { appointmentId: b.id, type: 'REMINDER' } } })).status).toBe('SENDING');
  });

  it('writes the message without diacritics (cheaper GSM-7 SMS)', () => {
    const text = reminderText({ time: '09:00', patient: { firstName: 'Ștefan' }, doctor: { lastName: 'Țăranu' } }, '2030-01-10');
    expect(stripDiacritics(text)).toMatch(/Stefan.*tomorrow, Thursday,? 10 January, at 09:00 with Dr\. Taranu/);
  });
});
