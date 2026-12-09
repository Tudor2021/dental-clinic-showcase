import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app, prisma, resetDatabase, createPatient, createStaffUser, makeCnp, as, tokenFor, adminToken } from './helpers.js';

const PIN = '482913'; // staff may set short, digits-only passwords

describe('Auth: phone + simple password', () => {
  beforeEach(resetDatabase);
  afterAll(() => prisma.$disconnect());

  it('logs a patient in with phone and a digits-only password, in any phone format', async () => {
    await createPatient({ phone: '+40741000001', password: PIN });
    for (const identifier of ['0741 000 001', '+40 741-000-001', '0040741000001']) {
      const res = await request(app).post('/api/auth/login').send({ identifier, password: PIN });
      expect(res.status).toBe(200);
      expect(res.body.role).toBe('patient');
      expect(res.body.token).toBeTruthy();
      expect(res.body.patientId).toBeTruthy();
    }
  });

  it('rejects a wrong password with a generic message', async () => {
    await createPatient({ phone: '+40741000002', password: PIN });
    const res = await request(app).post('/api/auth/login').send({ identifier: '0741000002', password: '0000' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Telefon sau parolă greșită/);
  });

  it('locks the account after 5 failed attempts, even with the right password', async () => {
    await createPatient({ phone: '+40741000003', password: PIN });
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/auth/login').send({ identifier: '0741000003', password: `bad${i}` });
    }
    const res = await request(app).post('/api/auth/login').send({ identifier: '0741000003', password: PIN });
    expect(res.status).toBe(429);
  });

  it('lets staff log in with email as well', async () => {
    await createStaffUser({ role: 'doctor', email: 'dr@clinic.ro', password: 'doctor1' });
    const res = await request(app).post('/api/auth/login').send({ identifier: 'dr@clinic.ro', password: 'doctor1' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('doctor');
  });

  describe('POST /api/auth/register', () => {
    const base = {
      firstName: 'Ion', lastName: 'Pop', phone: '0755 111 222', password: '1234',
      county: 'Cluj', city: 'Dej', gdprConsent: true, smsConsent: true,
    };

    it('accepts a short numeric password and derives birth date from the CNP', async () => {
      const cnp = makeCnp(1, 1960, 1, 15);
      const res = await request(app).post('/api/auth/register').send({ ...base, cnp });
      expect(res.status).toBe(201);
      const patient = await prisma.patient.findUnique({ where: { id: res.body.patientId } });
      expect(patient.phone).toBe('+40755111222');
      expect(patient.birthDate.toISOString().slice(0, 10)).toBe('1960-01-15');
      expect(patient.sex).toBe('M');
      expect(patient.gdprConsentAt).not.toBeNull();
      const user = await prisma.user.findUnique({ where: { phone: '+40755111222' } });
      expect(user.password).not.toBe('1234'); // hashed
    });

    it('requires GDPR consent', async () => {
      const res = await request(app).post('/api/auth/register').send({ ...base, gdprConsent: false });
      expect(res.status).toBe(400);
    });

    it('rejects an invalid CNP and an invalid county', async () => {
      expect((await request(app).post('/api/auth/register').send({ ...base, cnp: '1234567890123' })).status).toBe(400);
      expect((await request(app).post('/api/auth/register').send({ ...base, county: 'Atlantida' })).status).toBe(400);
    });

    it('rejects passwords shorter than 4 characters', async () => {
      const res = await request(app).post('/api/auth/register').send({ ...base, password: '123' });
      expect(res.status).toBe(400);
    });

    it('rejects a phone number that already has an account', async () => {
      await request(app).post('/api/auth/register').send(base);
      const res = await request(app).post('/api/auth/register').send({ ...base, phone: '+40755111222' });
      expect(res.status).toBe(409);
    });

    it('does not reveal whether a CNP or phone belongs to an existing patient', async () => {
      const cnp = makeCnp(1, 1970, 2, 2);
      await createPatient({ cnp, phone: '+40755999000' });
      const byCnp = await request(app).post('/api/auth/register').send({ ...base, phone: '0755 222 333', cnp });
      const byPhone = await request(app).post('/api/auth/register').send({ ...base, phone: '0755 999 000' });
      expect(byCnp.status).toBe(409);
      expect(byPhone.status).toBe(409);
      expect(byCnp.body.error).toBe(byPhone.body.error);
      expect(byCnp.body.error).not.toMatch(/CNP|telefon/i);
    });
  });

  it('shares one lockout counter between the phone and the email of an account', async () => {
    await createStaffUser({ role: 'doctor', phone: '+40721000100', email: 'dr2@clinic.ro', password: 'doctor1' });
    for (let i = 0; i < 3; i++) await request(app).post('/api/auth/login').send({ identifier: '0721000100', password: 'x' });
    for (let i = 0; i < 2; i++) await request(app).post('/api/auth/login').send({ identifier: 'dr2@clinic.ro', password: 'x' });
    const res = await request(app).post('/api/auth/login').send({ identifier: 'dr2@clinic.ro', password: 'doctor1' });
    expect(res.status).toBe(429);
    const user = await prisma.user.findUnique({ where: { phone: '+40721000100' } });
    expect(user.lockedUntil).not.toBeNull(); // stored in the DB, survives restarts
  });

  describe('sessions', () => {
    const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='))?.split(';')[0];
    const refresh = (cookie) => request(app).post('/api/auth/refresh').set('Cookie', cookie);

    it('rotates the refresh token; a parallel refresh within the grace period still succeeds', async () => {
      await createPatient({ phone: '+40741000300', password: '1234' });
      const login = await request(app).post('/api/auth/login').send({ identifier: '0741000300', password: '1234' });
      const original = cookieOf(login);

      const [a, b] = await Promise.all([refresh(original), refresh(original)]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(cookieOf(a)).not.toBe(original);
      expect((await refresh(cookieOf(b))).status).toBe(200);
    });

    it('keeps phone and desktop logged in independently; logout ends only that device', async () => {
      await createPatient({ phone: '+40741000301', password: '1234' });
      const creds = { identifier: '0741000301', password: '1234' };
      const phone = cookieOf(await request(app).post('/api/auth/login').send(creds));
      const desktop = cookieOf(await request(app).post('/api/auth/login').send(creds));

      const desktopNext = cookieOf(await refresh(desktop));
      expect((await refresh(phone)).status).toBe(200);

      await request(app).post('/api/auth/logout').set('Cookie', desktopNext);
      expect((await refresh(desktopNext)).status).toBe(401);
    });

    it('stores only a hash of the refresh token', async () => {
      const patient = await createPatient({ phone: '+40741000302', password: '1234' });
      const cookie = cookieOf(await request(app).post('/api/auth/login').send({ identifier: '0741000302', password: '1234' }));
      const session = await prisma.session.findFirst({ where: { userId: patient.userId } });
      expect(cookie).not.toContain(session.tokenHash);
      expect(session.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('rejects the access token of a disabled account immediately', async () => {
      const staff = await createStaffUser({ role: 'assistant' });
      const token = tokenFor({ userId: staff.id, role: 'assistant' });
      expect((await as(token).get('/api/patients')).status).toBe(200);
      expect((await as(await adminToken()).delete(`/api/admin/users/${staff.id}`)).status).toBe(200);
      expect((await as(token).get('/api/patients')).status).toBe(401);
    });

    it('uses the role from the database, not the one claimed in the token', async () => {
      const patient = await createPatient();
      const forged = tokenFor({ userId: patient.userId, role: 'admin' });
      expect((await as(forged).get('/api/patients')).status).toBe(403);
    });
  });
});
