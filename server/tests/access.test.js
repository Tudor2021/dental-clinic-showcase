import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app, prisma, resetDatabase, as, adminToken, assistantToken, doctorToken, patientToken, createPatient, createDoctor } from './helpers.js';

describe('Role checks on other routes', () => {
  beforeEach(resetDatabase);
  afterAll(() => prisma.$disconnect());

  it('patients see only public doctor fields and cannot edit doctors', async () => {
    const doctor = await createDoctor({ phone: '+40721000999' });
    const patient = await createPatient();
    const res = await as(patientToken(patient)).get('/api/doctors');
    expect(res.body[0]).toEqual({ id: doctor.id, firstName: 'Andrei', lastName: 'Popa', specialization: 'General' });
    expect((await as(patientToken(patient)).put(`/api/doctors/${doctor.id}`).send({ lastName: 'X' })).status).toBe(403);
    expect((await as(doctorToken(doctor)).put(`/api/doctors/${doctor.id}`).send({ lastName: 'X' })).status).toBe(403);
    expect((await as(await adminToken()).put(`/api/doctors/${doctor.id}`).send({ lastName: 'Ionescu' })).body.lastName).toBe('Ionescu');
  });

  it('only admins manage accounts and closed days', async () => {
    expect((await as(await assistantToken()).get('/api/admin/users')).status).toBe(403);
    expect((await as(await assistantToken()).post('/api/closed-days').send({ date: '2030-01-10', reason: 'x' })).status).toBe(403);
    expect((await as(await adminToken()).post('/api/closed-days').send({ date: '2030-01-10', reason: 'Stocktaking' })).status).toBe(201);
  });

  it('admin creates a doctor account that can log in by phone', async () => {
    const doctor = { firstName: 'Ioana', lastName: 'Dumitrescu', phone: '0721 201 002', role: 'doctor', specialization: 'Endodontics' };
    // Staff open every patient file: a short PIN is not accepted for them
    expect((await as(await adminToken()).post('/api/admin/users').send({ ...doctor, password: '1234567' })).status).toBe(400);
    const res = await as(await adminToken()).post('/api/admin/users').send({ ...doctor, password: 'doctor123' });
    expect(res.status).toBe(201);
    expect(await prisma.doctor.count({ where: { lastName: 'Dumitrescu' } })).toBe(1);
    expect((await as(await adminToken()).post('/api/admin/users').send({ firstName: 'P', lastName: 'Q', phone: '0721000111', password: '12345678', role: 'patient' })).status).toBe(400);
  });

  it('statistics are staff-only', async () => {
    const patient = await createPatient();
    expect((await as(patientToken(patient)).get('/api/statistics')).status).toBe(403);
    expect((await as(await assistantToken()).get('/api/statistics')).status).toBe(200);
  });

  it('files: listing is per-patient and uploads are refused when storage is not configured', async () => {
    const patient = await createPatient();
    const other = await createPatient();
    const doctor = await createDoctor();
    expect((await as(patientToken(other)).get(`/api/patients/${patient.id}/files`)).status).toBe(403);
    const list = await as(patientToken(patient)).get(`/api/patients/${patient.id}/files`);
    expect(list.body).toEqual({ uploadsEnabled: false, files: [] });
    const upload = await as(doctorToken(doctor)).post(`/api/patients/${patient.id}/files`).field('kind', 'XRAY');
    expect(upload.status).toBe(503);
    const link = await as(doctorToken(doctor)).post(`/api/patients/${patient.id}/links`).send({ url: 'https://ct.example.com/s/123' });
    expect(link.status).toBe(201);
    expect(link.body).toMatchObject({ kind: 'CT_LINK', isLink: true });
    expect((await as(doctorToken(doctor)).post(`/api/patients/${patient.id}/links`).send({ url: 'javascript:alert(1)' })).status).toBe(400);
  });

  it('file links are short-lived, tied to one file and stop working once the file is hidden', async () => {
    const patient = await createPatient();
    const doctor = await createDoctor();
    const file = await prisma.patientFile.create({
      data: { kind: 'XRAY', url: 'https://res.cloudinary.com/x', publicId: 'dental/p/1', resourceType: 'image', format: 'jpg', patientId: patient.id },
    });
    const other = await prisma.patientFile.create({
      data: { kind: 'XRAY', url: 'https://res.cloudinary.com/y', publicId: 'dental/p/2', resourceType: 'image', format: 'jpg', patientId: patient.id },
    });
    const list = await as(patientToken(patient)).get(`/api/patients/${patient.id}/files`);
    const entry = list.body.files.find((f) => f.id === file.id);
    expect(entry.url).toMatch(new RegExp(`^/api/files/${file.id}/content\\?t=`));
    expect(entry.url).not.toContain('cloudinary');

    // No/forged token → 403; a token for another file → 403
    expect((await request(app).get(`/api/files/${file.id}/content`)).status).toBe(403);
    expect((await request(app).get(`/api/files/${file.id}/content?t=abc`)).status).toBe(403);
    const tokenForOther = new URL(entry.url, 'http://x').searchParams.get('t');
    expect((await request(app).get(`/api/files/${other.id}/content?t=${tokenForOther}`)).status).toBe(403);
    // Valid link: reaches storage (not configured in tests → 503)
    expect((await request(app).get(entry.url)).status).toBe(503);
    // Hidden file → 404 even with a valid link
    await as(doctorToken(doctor)).delete(`/api/files/${file.id}`);
    expect((await request(app).get(entry.url)).status).toBe(404);
  });
});
