import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  prisma, resetDatabase, as, assistantToken, doctorToken, patientToken, createPatient, createDoctor,
} from './helpers.js';

describe('Teeth (FDI odontogram)', () => {
  let doctor, patient;

  beforeEach(async () => {
    await resetDatabase();
    doctor = await createDoctor();
    patient = await createPatient();
  });
  afterAll(() => prisma.$disconnect());

  const url = (n) => `/api/teeth/patient/${patient.id}/tooth/${n}`;

  it('accepts FDI numbers for permanent and primary teeth and rejects others', async () => {
    const client = as(doctorToken(doctor));
    for (const n of [11, 18, 28, 38, 48, 51, 55, 65, 75, 85]) {
      expect((await client.put(url(n)).send({ status: 'HEALTHY' })).status).toBe(200);
    }
    for (const n of [10, 19, 39, 56, 86, 90, 1]) {
      expect((await client.put(url(n)).send({ status: 'HEALTHY' })).status).toBe(400);
    }
  });

  it('marks a tooth as missing and keeps one record per tooth', async () => {
    const client = as(doctorToken(doctor));
    await client.put(url(36)).send({ status: 'CARIES' });
    const res = await client.put(url(36)).send({ status: 'MISSING', notes: 'Extracted 2024' });
    expect(res.body).toMatchObject({ toothNumber: 36, status: 'MISSING', notes: 'Extracted 2024' });
    expect(await prisma.toothRecord.count({ where: { patientId: patient.id } })).toBe(1);
  });

  it('rejects unknown statuses', async () => {
    const res = await as(doctorToken(doctor)).put(url(11)).send({ status: 'CRITICAL' });
    expect(res.status).toBe(400);
  });

  it('logs treatments with the logged-in doctor by default', async () => {
    const res = await as(doctorToken(doctor)).post(`${url(46)}/history`).send({ procedure: 'Filling', date: '2026-01-10' });
    expect(res.status).toBe(201);
    expect(res.body.doctor.id).toBe(doctor.id);
    const list = await as(patientToken(patient)).get(`/api/teeth/patient/${patient.id}`);
    expect(list.body[0].history[0].procedure).toBe('Filling');
  });

  it('only doctors and admins may edit; patients read only their own', async () => {
    expect((await as(await assistantToken()).put(url(11)).send({ status: 'MISSING' })).status).toBe(403);
    expect((await as(patientToken(patient)).put(url(11)).send({ status: 'MISSING' })).status).toBe(403);
    const other = await createPatient();
    expect((await as(patientToken(other)).get(`/api/teeth/patient/${patient.id}`)).status).toBe(403);
  });

  it('a treatment can update the tooth status in the same step (caries → filled)', async () => {
    const client = as(doctorToken(doctor));
    await client.put(url(36)).send({ status: 'CARIES' });
    const res = await client.post(`${url(36)}/history`).send({ procedure: 'Composite filling', status: 'FILLED' });
    expect(res.status).toBe(201);
    const list = await client.get(`/api/teeth/patient/${patient.id}`);
    expect(list.body.find((r) => r.toothNumber === 36).status).toBe('FILLED');
    expect((await client.post(`${url(36)}/history`).send({ procedure: 'x', status: 'NOPE' })).status).toBe(400);
  });
});
