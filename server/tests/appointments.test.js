import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  prisma, resetDatabase, as, assistantToken, patientToken, createPatient, createDoctor,
  futureWorkingDay, nextWeekday, addDays,
} from './helpers.js';
import { romanianHolidays } from '../../src/shared/holidays.js';
import { WORKING_DAYS } from '../../src/shared/schedule.js';

describe('Appointments: fixed hourly slots', () => {
  let doctor, patient, staff;

  beforeEach(async () => {
    await resetDatabase();
    doctor = await createDoctor();
    patient = await createPatient();
    staff = as(await assistantToken());
  });
  afterAll(() => prisma.$disconnect());

  const book = (body, client = staff) => client.post('/api/appointments').send({ doctorId: doctor.id, patientId: patient.id, ...body });

  it('books a free hourly slot on a working day', async () => {
    const date = futureWorkingDay();
    const res = await book({ date, time: '09:00' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ date, time: '09:00', status: 'confirmed' });
    expect(res.body).not.toHaveProperty('type');
  });

  it('allows 18:00 as the last slot and rejects 19:00, 08:00 and half hours', async () => {
    const date = futureWorkingDay();
    expect((await book({ date, time: '18:00' })).status).toBe(201);
    for (const time of ['19:00', '08:00', '10:30']) {
      expect((await book({ date, time })).status).toBe(400);
    }
  });

  it('rejects Wednesdays and weekends', async () => {
    for (const weekday of [3, 6, 0]) {
      const res = await book({ date: nextWeekday(weekday), time: '10:00' });
      expect(res.status).toBe(400);
    }
  });

  it('rejects past dates', async () => {
    const res = await book({ date: '2020-01-06', time: '10:00' });
    expect(res.status).toBe(400);
  });

  it('rejects legal holidays (computed for any year)', async () => {
    const year = new Date().getFullYear() + 3;
    const holiday = romanianHolidays(year).find((h) => WORKING_DAYS.includes(new Date(`${h.date}T00:00:00Z`).getUTCDay()));
    const res = await book({ date: holiday.date, time: '10:00' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/is closed/);
  });

  it("rejects a doctor's leave day but allows other doctors", async () => {
    const date = futureWorkingDay();
    await prisma.closedDay.create({ data: { date: new Date(`${date}T00:00:00Z`), reason: 'Annual leave', doctorId: doctor.id } });
    expect((await book({ date, time: '10:00' })).status).toBe(400);
    const other = await createDoctor({ lastName: 'Stan' });
    expect((await book({ date, time: '10:00', doctorId: other.id })).status).toBe(201);
  });

  it('prevents double booking of a doctor, but a cancelled slot is free again', async () => {
    const date = futureWorkingDay();
    const first = await book({ date, time: '11:00' });
    const other = await createPatient({ firstName: 'Ana' });
    expect((await book({ date, time: '11:00', patientId: other.id })).status).toBe(409);

    await staff.put(`/api/appointments/${first.body.id}`).send({ status: 'cancelled' });
    expect((await book({ date, time: '11:00', patientId: other.id })).status).toBe(201);
  });

  it('lets only one of several simultaneous requests book the same slot', async () => {
    const date = futureWorkingDay();
    const patients = [];
    for (let i = 0; i < 8; i += 1) patients.push(await createPatient({ firstName: `Parallel${i}` }));
    // All requests are in flight at once, so each can pass the API's "is it free?" check
    // before any of them is saved; only the partial unique index can stop the rest.
    const results = await Promise.all(patients.map(p => book({ date, time: '13:00', patientId: p.id })));
    const statuses = results.map(r => r.status).sort();
    expect(statuses).toEqual([201, ...Array(patients.length - 1).fill(409)]);
    const saved = await prisma.appointment.count({
      where: { doctorId: doctor.id, date: new Date(`${date}T00:00:00Z`), time: '13:00', isDeleted: false },
    });
    expect(saved).toBe(1);
  });

  it('the database index blocks double booking even without the API checks', async () => {
    const date = new Date(`${futureWorkingDay()}T00:00:00Z`);
    await prisma.appointment.create({ data: { date, time: '12:00', doctorId: doctor.id, patientId: patient.id } });
    const other = await createPatient();
    await expect(
      prisma.appointment.create({ data: { date, time: '12:00', doctorId: doctor.id, patientId: other.id } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  describe('patients', () => {
    it('book only for themselves, as pending', async () => {
      const someoneElse = await createPatient({ firstName: 'Ana' });
      const res = await book({ date: futureWorkingDay(), time: '10:00', patientId: someoneElse.id, status: 'confirmed' }, as(patientToken(patient)));
      expect(res.status).toBe(201);
      expect(res.body.patientId).toBe(patient.id);
      expect(res.body.status).toBe('pending');
    });

    it('hold at most 3 upcoming appointments (staff can still add more)', async () => {
      const client = as(patientToken(patient));
      const date = futureWorkingDay();
      for (const time of ['09:00', '10:00', '11:00']) expect((await book({ date, time }, client)).status).toBe(201);
      const fourth = await book({ date, time: '12:00' }, client);
      expect(fourth.status).toBe(400);
      expect(fourth.body.error).toMatch(/at most 3/);
      expect((await book({ date, time: '12:00' })).status).toBe(201);
    });

    it('only see their own appointments', async () => {
      const someoneElse = await createPatient({ firstName: 'Ana' });
      const date = futureWorkingDay();
      await book({ date, time: '09:00' });
      await book({ date, time: '10:00', patientId: someoneElse.id });
      const res = await as(patientToken(patient)).get('/api/appointments?patientId=' + someoneElse.id);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].patientId).toBe(patient.id);
    });

    it('may cancel their own appointment but not confirm it or touch others', async () => {
      const date = futureWorkingDay();
      const mine = await book({ date, time: '09:00' });
      const other = await book({ date, time: '10:00', patientId: (await createPatient()).id });
      const client = as(patientToken(patient));

      expect((await client.put(`/api/appointments/${mine.body.id}`).send({ status: 'confirmed' })).status).toBe(403);
      expect((await client.put(`/api/appointments/${other.body.id}`).send({ status: 'cancelled' })).status).toBe(404);
      const res = await client.put(`/api/appointments/${mine.body.id}`).send({ status: 'cancelled' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('cancelled');
      expect((await client.delete(`/api/appointments/${mine.body.id}`)).status).toBe(403);
    });
  });

  it('slots endpoint lists booked hours, leave days and holidays', async () => {
    const date = futureWorkingDay();
    await book({ date, time: '15:00' });
    const year = new Date().getFullYear() + 1;
    const res = await staff.get(`/api/appointments/slots/${doctor.id}?dateFrom=${date}&dateTo=${addDays(date, 1)}`);
    expect(res.status).toBe(200);
    expect(res.body.bookedSlots[date]).toEqual(['15:00']);

    const xmas = await staff.get(`/api/appointments/slots/${doctor.id}?dateFrom=${year}-12-24&dateTo=${year}-12-27`);
    expect(xmas.body.closedDays[`${year}-12-25`]).toBe('Christmas Day');
  });

  it('validates a moved slot even when cancelling, and lets staff undo a past cancellation', async () => {
    const date = futureWorkingDay();
    const apt = await book({ date, time: '09:00' });
    expect((await staff.put(`/api/appointments/${apt.body.id}`).send({ status: 'cancelled', time: 'zz' })).status).toBe(400);
    expect((await staff.put(`/api/appointments/${apt.body.id}`).send({ status: 'cancelled', date: 'not-a-date' })).status).toBe(400);

    const past = await prisma.appointment.create({
      data: { date: new Date('2026-01-08T00:00:00Z'), time: '10:00', status: 'CANCELLED', doctorId: doctor.id, patientId: patient.id },
    });
    const undo = await staff.put(`/api/appointments/${past.id}`).send({ status: 'completed' });
    expect(undo.status).toBe(200);
    expect(undo.body.status).toBe('completed');
  });

  it('shows medical alerts (anticoagulant, allergies) to staff, never to the patient', async () => {
    await prisma.medicalHistory.create({ data: { patientId: patient.id, anticoagulants: true, allergies: 'Penicillin' } });
    await book({ date: futureWorkingDay(), time: '09:00' });
    const staffView = await staff.get('/api/appointments');
    expect(staffView.body.data[0].alerts.map((a) => a.key)).toEqual(['allergies', 'anticoagulants']);
    const own = await as(patientToken(patient)).get('/api/appointments');
    expect(own.body.data[0].alerts).toEqual([]);
  });

  describe('patient moves an appointment and "any doctor"', () => {
    it('lets a patient move their own appointment; it goes back to pending', async () => {
      const client = as(patientToken(patient));
      const date = futureWorkingDay();
      const created = await book({ date, time: '09:00' });
      await staff.put(`/api/appointments/${created.body.id}`).send({ status: 'confirmed' });
      const moved = await client.put(`/api/appointments/${created.body.id}`).send({ time: '11:00', notes: 'Toothache' });
      expect(moved.status).toBe(200);
      expect(moved.body).toMatchObject({ time: '11:00', status: 'pending', notes: 'Toothache' });
      // can't change status or patient, can't move into a taken slot
      expect((await client.put(`/api/appointments/${created.body.id}`).send({ status: 'confirmed' })).status).toBe(403);
      const other = await createPatient();
      await book({ date, time: '12:00', patientId: other.id });
      expect((await client.put(`/api/appointments/${created.body.id}`).send({ time: '12:00' })).status).toBe(409);
    });

    it('books "any doctor" with the first one free at that hour', async () => {
      const second = await createDoctor({ lastName: 'Zamfir' });
      const date = futureWorkingDay();
      await book({ date, time: '10:00', patientId: (await createPatient()).id }); // Popa is busy at 10
      const res = await as(patientToken(patient)).post('/api/appointments').send({ doctorId: 'any', date, time: '10:00' });
      expect(res.status).toBe(201);
      expect(res.body.doctorId).toBe(second.id);
      await book({ date, time: '11:00', patientId: (await createPatient()).id });
      await book({ date, time: '11:00', doctorId: second.id, patientId: (await createPatient()).id });
      expect((await as(patientToken(patient)).post('/api/appointments').send({ doctorId: 'any', date, time: '11:00' })).status).toBe(409);
    });

    it('refuses to mark a future appointment as completed', async () => {
      const created = await book({ date: futureWorkingDay(), time: '09:00' });
      expect((await staff.put(`/api/appointments/${created.body.id}`).send({ status: 'completed' })).status).toBe(400);
    });
  });
});
