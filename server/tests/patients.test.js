import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import {
  app, prisma, resetDatabase, as, adminToken, assistantToken, doctorToken, patientToken,
  createPatient, createDoctor, makeCnp,
} from './helpers.js';

describe('Patients API', () => {
  beforeEach(resetDatabase);
  afterAll(() => prisma.$disconnect());

  describe('access control', () => {
    it('does not let a patient list patients or read another patient', async () => {
      const me = await createPatient();
      const other = await createPatient({ firstName: 'Ana' });
      const token = patientToken(me);
      expect((await as(token).get('/api/patients')).status).toBe(403);
      expect((await as(token).get(`/api/patients/${other.id}`)).status).toBe(403);
      expect((await as(token).get(`/api/patients/${me.id}`)).status).toBe(200);
    });

    it('does not let a patient edit data or create patients', async () => {
      const me = await createPatient();
      const token = patientToken(me);
      expect((await as(token).put(`/api/patients/${me.id}`).send({ firstName: 'X' })).status).toBe(403);
      expect((await as(token).post('/api/patients').send({ firstName: 'X', lastName: 'Y', phone: '0722000000' })).status).toBe(403);
    });

    it('requires a token', async () => {
      expect((await request(app).get('/api/patients')).status).toBe(401);
    });
  });

  describe('staff creates patients', () => {
    it('creates a child without an account, with the parent phone', async () => {
      const cnp = makeCnp(5, 2018, 3, 1);
      const res = await as(await assistantToken()).post('/api/patients').send({
        firstName: 'Luca', lastName: 'Rusu', phone: '0741 101 003', cnp,
      });
      expect(res.status).toBe(201);
      expect(res.body.hasAccount).toBe(false);
      expect(res.body.birthDate.slice(0, 10)).toBe('2018-03-01');
    });

    it('creates the login account when staff give a (digits-only) password', async () => {
      const cnp = makeCnp(2, 1948, 3, 14);
      const res = await as(await assistantToken()).post('/api/patients').send({
        firstName: 'Maria', lastName: 'Ionescu', phone: '0741 200 300', cnp, password: '5521',
      });
      expect(res.status).toBe(201);
      expect(res.body.hasAccount).toBe(true);
      const login = await request(app).post('/api/auth/login').send({ identifier: '0741200300', password: '5521' });
      expect(login.status).toBe(200);
      expect(login.body.patientId).toBe(res.body.id);
    });

    it('rejects a duplicate CNP', async () => {
      const cnp = makeCnp(1, 1970, 7, 7);
      await createPatient({ cnp });
      const res = await as(await assistantToken()).post('/api/patients').send({ firstName: 'A', lastName: 'B', phone: '0722333444', cnp });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/CNP/);
    });
  });

  it('finds patients by name in any order, phone in any format, and CNP prefix', async () => {
    const cnp = makeCnp(1, 1955, 11, 2);
    await createPatient({ firstName: 'Gheorghe', lastName: 'Popescu', phone: '+40741101002', cnp });
    await createPatient({ firstName: 'Ana', lastName: 'Matei' });
    const staff = as(await assistantToken());
    for (const search of ['popescu gheorghe', 'Gheorghe Popescu', '0741 101 002', cnp.slice(0, 7)]) {
      const res = await staff.get(`/api/patients?search=${encodeURIComponent(search)}`);
      expect(res.status).toBe(200);
      expect(res.body.data.map((p) => p.lastName)).toEqual(['Popescu']);
    }
  });

  it('finds names with or without diacritics, and keeps it in sync on rename', async () => {
    const staff = as(await assistantToken());
    const created = await staff.post('/api/patients').send({ firstName: 'Ștefan', lastName: 'Crișan', phone: '0744 210 115' });
    for (const search of ['crisan', 'CRISAN stefan', 'Crișan', 'ştefan']) {
      const res = await staff.get(`/api/patients?search=${encodeURIComponent(search)}`);
      expect(res.body.data.map((p) => p.id)).toEqual([created.body.id]);
    }
    await staff.put(`/api/patients/${created.body.id}`).send({ lastName: 'Țăranu' });
    expect((await staff.get('/api/patients?search=taranu')).body.data).toHaveLength(1);
    expect((await staff.get('/api/patients?search=crisan')).body.data).toHaveLength(0);
  });

  it('lets staff reset a password, which also ends existing sessions', async () => {
    const patient = await createPatient({ phone: '+40741555666', password: 'veche' });
    await request(app).post('/api/auth/login').send({ identifier: '0741555666', password: 'veche' });
    expect(await prisma.session.count({ where: { userId: patient.userId } })).toBe(1);
    const res = await as(await assistantToken()).put(`/api/patients/${patient.id}/password`).send({ password: '9999' });
    expect(res.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: patient.userId } })).toBe(0);
    expect((await request(app).post('/api/auth/login').send({ identifier: '0741555666', password: '9999' })).status).toBe(200);
  });

  it('changing the phone or CNP ends the account sessions and syncs the login email', async () => {
    const patient = await createPatient({ phone: '+40741000111', password: '1234' });
    await request(app).post('/api/auth/login').send({ identifier: '0741000111', password: '1234' });
    const staff = as(await assistantToken());

    await staff.put(`/api/patients/${patient.id}`).send({ email: 'nou@example.com' });
    expect(await prisma.session.count({ where: { userId: patient.userId } })).toBe(1);
    expect((await prisma.user.findUnique({ where: { id: patient.userId } })).email).toBe('nou@example.com');

    await staff.put(`/api/patients/${patient.id}`).send({ phone: '0741 000 222' });
    expect(await prisma.session.count({ where: { userId: patient.userId } })).toBe(0);
  });

  describe('identity verification', () => {
    it('an unverified self-registered patient sees personal data but no medical data until staff verify', async () => {
      const patient = await createPatient({ verified: false });
      const doctor = await createDoctor();
      await as(doctorToken(doctor)).put(`/api/patients/${patient.id}/medical-history`).send({ allergies: 'Latex' });
      const client = as(patientToken(patient));

      const own = await client.get(`/api/patients/${patient.id}`);
      expect(own.status).toBe(200);
      expect(own.body.medicalHistory).toBeNull();
      expect((await client.get(`/api/teeth/patient/${patient.id}`)).status).toBe(403);
      expect((await client.get(`/api/patients/${patient.id}/files`)).status).toBe(403);
      expect((await client.get(`/api/patients/${patient.id}/medical-history`)).status).toBe(403);

      expect((await client.put(`/api/patients/${patient.id}/verify`)).status).toBe(403);
      expect((await as(await assistantToken()).put(`/api/patients/${patient.id}/verify`)).status).toBe(200);

      expect((await client.get(`/api/teeth/patient/${patient.id}`)).status).toBe(200);
      expect((await client.get(`/api/patients/${patient.id}`)).body.medicalHistory.allergies).toBe('Latex');
    });

    it('patients created by staff are verified; self-registered ones are not', async () => {
      const staffMade = await as(await assistantToken()).post('/api/patients').send({ firstName: 'A', lastName: 'B', phone: '0722111222' });
      expect(staffMade.body.verifiedAt).toBeTruthy();
      const reg = await request(app).post('/api/auth/register').send({ firstName: 'C', lastName: 'D', phone: '0722111333', password: '1234', gdprConsent: true });
      const p = await prisma.patient.findUnique({ where: { id: reg.body.patientId } });
      expect(p.verifiedAt).toBeNull();
    });
  });

  describe('medical history', () => {
    it('doctors write it, assistants and patients only read it', async () => {
      const patient = await createPatient();
      const doctor = await createDoctor();
      const body = { allergies: 'Penicilină', anticoagulants: true };

      expect((await as(await assistantToken()).put(`/api/patients/${patient.id}/medical-history`).send(body)).status).toBe(403);
      expect((await as(patientToken(patient)).put(`/api/patients/${patient.id}/medical-history`).send(body)).status).toBe(403);

      const res = await as(doctorToken(doctor)).put(`/api/patients/${patient.id}/medical-history`).send(body);
      expect(res.status).toBe(200);
      expect(res.body.allergies).toBe('Penicilină');

      const own = await as(patientToken(patient)).get(`/api/patients/${patient.id}`);
      expect(own.body.medicalHistory.anticoagulants).toBe(true);

      const audit = await prisma.auditLog.findMany({ where: { patientId: patient.id, entity: 'MedicalHistory' } });
      expect(audit).toHaveLength(1);
    });
  });

  it('soft-deletes a patient (admin only) and disables their login', async () => {
    const patient = await createPatient({ phone: '+40741777888', password: '1234' });
    expect((await as(await assistantToken()).delete(`/api/patients/${patient.id}`)).status).toBe(403);
    expect((await as(await adminToken()).delete(`/api/patients/${patient.id}`)).status).toBe(204);
    expect((await request(app).post('/api/auth/login').send({ identifier: '0741777888', password: '1234' })).status).toBe(401);
  });
});
