// Demo data for local development / staging. Wipes the database first.
// Run: npm run seed
import bcrypt from 'bcryptjs';
import { prisma } from '../server/store/db.js';
import { seedRolesAndPermissions } from '../server/store/seedRolesPermissions.js';
import { patientSearchName } from '../src/shared/text.js';
import { WORKING_DAYS, SLOT_TIMES, clinicNow, isPastSlot } from '../src/shared/schedule.js';
import { holidayName } from '../src/shared/holidays.js';

async function createUser({ firstName, lastName, phone, email = null, password, roleName }) {
  const role = await prisma.role.findUnique({ where: { name: roleName } });
  return prisma.user.create({
    data: {
      firstName, lastName, phone, email,
      password: await bcrypt.hash(password, 10),
      userRoles: { create: { roleId: role.id } },
    },
  });
}

// Safety: this script wipes every table. Only local databases, unless the
// target is explicitly a throwaway demo DB (SEED_ALLOW_REMOTE=yes, used by the
// nightly demo reset workflow).
const assertSafeTarget = () => {
  const host = new URL(process.env.DATABASE_URL || 'postgresql://x@localhost/x').hostname;
  if (['localhost', '127.0.0.1', '::1'].includes(host) || process.env.SEED_ALLOW_REMOTE === 'yes') return;
  console.error(`✖ Refusing to wipe non-local database "${host}". Set SEED_ALLOW_REMOTE=yes only for a throwaway demo DB.`);
  process.exit(1);
};

async function main() {
  assertSafeTarget();
  console.log('🌱 Seeding database…');

  // Clean in FK order
  await prisma.smsLog.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.patientFile.deleteMany();
  await prisma.medicalHistory.deleteMany();
  await prisma.toothHistory.deleteMany();
  await prisma.toothRecord.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.closedDay.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();

  await seedRolesAndPermissions();
  console.log('  ✅ Roles & permissions');

  // ─── Staff ───────────────────────────────────────────────────
  await createUser({ firstName: 'Admin', lastName: 'Clinic', phone: '+40700000001', email: 'admin@clinic.ro', password: 'admin123', roleName: 'admin' });
  await createUser({ firstName: 'Elena', lastName: 'Marin', phone: '+40700000002', password: 'asistent123', roleName: 'assistant' });

  const doctorDefs = [
    { firstName: 'Andrei', lastName: 'Popa', phone: '+40721201001', specialization: 'General dentistry' },
    { firstName: 'Ioana', lastName: 'Dumitrescu', phone: '+40721201002', specialization: 'Endodontics' },
    { firstName: 'Mihai', lastName: 'Stan', phone: '+40721201003', specialization: 'Orthodontics' },
  ];
  const doctors = [];
  for (const d of doctorDefs) {
    const u = await createUser({ ...d, password: 'doctor123', roleName: 'doctor' });
    doctors.push(await prisma.doctor.create({ data: { ...d, userId: u.id } }));
  }
  console.log('  ✅ Staff');

  // ─── Patients (simple demo password; staff can also set digits-only ones) ─
  // Deterministic pseudo-random generator: the demo looks the same after each reset.
  let rngState = 20261127;
  const rnd = () => { rngState = (rngState * 1103515245 + 12345) % 2147483648; return rngState / 2147483648; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const corePatients = [
    { firstName: 'Maria', lastName: 'Ionescu', phone: '+40741101001', county: 'Cluj', city: 'Cluj-Napoca', account: true },
    { firstName: 'Gheorghe', lastName: 'Popescu', phone: '+40741101002', county: 'Cluj', city: 'Turda', account: true },
    { firstName: 'Ana', lastName: 'Rusu', phone: '+40741101003', county: 'Cluj', city: 'Florești', account: true, email: 'ana.rusu@example.com' },
    { firstName: 'Luca', lastName: 'Rusu', phone: '+40741101003', county: 'Cluj', city: 'Florești', account: false },
    { firstName: 'Sofia', lastName: 'Matei', phone: '+40741101005', county: 'Bihor', city: 'Oradea', account: true },
  ];
  const FIRST_M = ['Andrei', 'Mihai', 'Ion', 'Vasile', 'Radu', 'Cristian', 'Dan', 'Florin', 'Gabriel', 'Ștefan'];
  const FIRST_F = ['Elena', 'Ioana', 'Andreea', 'Cristina', 'Mihaela', 'Raluca', 'Diana', 'Alexandra', 'Gabriela', 'Lavinia'];
  const LAST = ['Pop', 'Moldovan', 'Crișan', 'Toma', 'Mureșan', 'Avram', 'Lazăr', 'Bogdan', 'Oprea', 'Sârbu', 'Dinu', 'Neagu', 'Ilie', 'Păun', 'Marin'];
  const CITIES = [['Cluj', 'Cluj-Napoca'], ['Cluj', 'Florești'], ['Cluj', 'Apahida'], ['Cluj', 'Dej'], ['Alba', 'Alba Iulia'], ['Mureș', 'Târgu Mureș']];
  const generated = Array.from({ length: 18 }, (_, i) => {
    const female = rnd() < 0.55;
    const [county, city] = pick(CITIES);
    return {
      firstName: female ? pick(FIRST_F) : pick(FIRST_M),
      lastName: pick(LAST),
      phone: `+40744${String(200000 + i * 137).padStart(6, '0')}`,
      county, city,
      account: rnd() < 0.6,
    };
  });
  // One patient who signed up online and still waits for the ID check at the desk
  generated.push({ firstName: 'Ioana', lastName: 'Moldovan', phone: '+40755400321', county: 'Cluj', city: 'Cluj-Napoca', account: true, unverified: true });

  const patients = [];
  for (const p of [...corePatients, ...generated]) {
    let userId = null;
    if (p.account) {
      const u = await createUser({ firstName: p.firstName, lastName: p.lastName, phone: p.phone, email: p.email ?? null, password: 'pacient123', roleName: 'patient' });
      userId = u.id;
    }
    patients.push(await prisma.patient.create({
      data: {
        firstName: p.firstName, lastName: p.lastName, searchName: patientSearchName(p), phone: p.phone, email: p.email ?? null,
        county: p.county, city: p.city,
        smsConsent: rnd() < 0.8, gdprConsentAt: new Date(), verifiedAt: p.unverified ? null : new Date(), userId,
      },
    }));
  }
  const [maria, gheorghe, ana, luca] = patients;
  console.log(`  ✅ Patients (${patients.length})`);

  // ─── Medical history ─────────────────────────────────────────
  await prisma.medicalHistory.create({ data: { patientId: maria.id, hypertension: true, anticoagulants: true, allergies: 'Penicillin', currentMedication: 'Acenocoumarol 4 mg, Perindopril 5 mg' } });
  await prisma.medicalHistory.create({ data: { patientId: gheorghe.id, diabetes: true, currentMedication: 'Metformin 1000 mg' } });
  await prisma.medicalHistory.create({ data: { patientId: luca.id, asthma: true, notes: 'Accompanied by his mother (Ana Rusu).' } });
  for (const p of patients.slice(5)) {
    if (rnd() < 0.5) continue;
    await prisma.medicalHistory.create({
      data: {
        patientId: p.id,
        hypertension: rnd() < 0.3, diabetes: rnd() < 0.15, heartDisease: rnd() < 0.1, anticoagulants: rnd() < 0.1,
        allergies: rnd() < 0.2 ? pick(['Latex', 'Penicillin', 'Ibuprofen', 'Lidocaine']) : null,
      },
    });
  }

  // ─── Teeth (FDI) ─────────────────────────────────────────────
  const teeth = [
    [maria.id, 18, 'MISSING'], [maria.id, 28, 'MISSING'], [maria.id, 38, 'MISSING'], [maria.id, 48, 'MISSING'],
    [maria.id, 36, 'CROWN', 'Metal-ceramic crown, 2019'], [maria.id, 46, 'IMPLANT'], [maria.id, 25, 'CARIES', 'Distal caries'],
    [gheorghe.id, 16, 'ROOT_CANAL'], [gheorghe.id, 26, 'FILLED'], [gheorghe.id, 47, 'TO_EXTRACT', 'Retained root'],
    [ana.id, 14, 'FILLED'], [ana.id, 37, 'CARIES'],
    [luca.id, 54, 'CARIES', 'Occlusal caries'], [luca.id, 75, 'FILLED'], [luca.id, 81, 'MISSING', 'Exfoliated'],
  ];
  const ADULT = [11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48];
  const WEIGHTED = ['FILLED', 'FILLED', 'FILLED', 'CARIES', 'CARIES', 'ROOT_CANAL', 'CROWN', 'MISSING', 'MISSING', 'IMPLANT', 'TO_EXTRACT', 'BRIDGE'];
  for (const p of patients.slice(5)) {
    const used = new Set();
    const count = 2 + Math.floor(rnd() * 8);
    for (let i = 0; i < count; i++) {
      const n = pick(ADULT);
      if (used.has(n)) continue;
      used.add(n);
      teeth.push([p.id, n, pick(WEIGHTED)]);
    }
  }
  for (const [patientId, toothNumber, status, notes] of teeth) {
    await prisma.toothRecord.create({ data: { patientId, toothNumber, status, notes: notes ?? null } });
  }
  // Treatment history on some treated teeth
  const PROCEDURE = { FILLED: 'Composite filling', ROOT_CANAL: 'Root canal treatment', CROWN: 'Metal-ceramic crown', IMPLANT: 'Dental implant', MISSING: 'Extraction' };
  const treated = await prisma.toothRecord.findMany({ where: { status: { in: Object.keys(PROCEDURE) } } });
  for (const r of treated) {
    if (rnd() < 0.4) continue;
    const date = new Date(Date.UTC(2021 + Math.floor(rnd() * 5), Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 27)));
    await prisma.toothHistory.create({ data: { toothRecordId: r.id, doctorId: pick(doctors).id, procedure: PROCEDURE[r.status], date } });
  }
  await prisma.patientFile.create({ data: { patientId: maria.id, kind: 'CT_LINK', url: 'https://example.com/ct/demo-maria-ionescu', caption: 'Upper jaw CT (demo)' } });
  console.log(`  ✅ Teeth (${teeth.length} records)`);

  // ─── Appointments: past 4 weeks, today, next 2 weeks ────────
  const today = clinicNow().dateKey;
  const addDays = (key, n) => { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const leaveDay = (() => { let k = addDays(today, 9); while (!WORKING_DAYS.includes(new Date(`${k}T00:00:00Z`).getUTCDay()) || holidayName(k)) k = addDays(k, 1); return k; })();
  const REASONS = [null, null, 'Check-up', 'Toothache', 'Scaling', 'Filling', 'Post-treatment check-up', 'Sensitivity to cold', 'Child consultation', 'Whitening'];
  // The demo patient gets a single upcoming appointment (below), so visitors can
  // still book online: patients may hold at most 3 upcoming ones.
  const others = patients.filter((p) => p.id !== maria.id);
  const busyPatient = new Set();
  let created = 0;
  for (let offset = -28; offset <= 14; offset++) {
    const date = addDays(today, offset);
    if (!WORKING_DAYS.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) || holidayName(date)) continue;
    for (const doctor of doctors) {
      if (date === leaveDay && doctor.id === doctors[1].id) continue;
      for (const time of SLOT_TIMES) {
        const fill = offset < 0 ? 0.55 : offset <= 3 ? 0.6 : 0.35;
        if (rnd() > fill) continue;
        const patient = pick(offset < 0 ? patients : others);
        const key = `${patient.id}|${date}|${time}`;
        if (busyPatient.has(key)) continue;
        busyPatient.add(key);
        const past = isPastSlot(date, time);
        const status = past
          ? (rnd() < 0.1 ? 'CANCELLED' : 'COMPLETED')
          : (offset <= 2 ? (rnd() < 0.85 ? 'CONFIRMED' : 'PENDING') : (rnd() < 0.6 ? 'CONFIRMED' : rnd() < 0.85 ? 'PENDING' : 'CANCELLED'));
        await prisma.appointment.create({
          data: { date: new Date(`${date}T00:00:00Z`), time, status, notes: pick(REASONS), patientId: patient.id, doctorId: doctor.id },
        });
        created++;
      }
    }
  }
  // The demo patient (quick login) always has an upcoming, confirmed appointment
  const upcomingForMaria = await prisma.appointment.count({ where: { patientId: maria.id, date: { gte: new Date(`${today}T00:00:00Z`) }, status: { in: ['PENDING', 'CONFIRMED'] } } });
  if (!upcomingForMaria) {
    for (let offset = 1; offset <= 14; offset++) {
      const date = addDays(today, offset);
      if (!WORKING_DAYS.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) || holidayName(date)) continue;
      const taken = await prisma.appointment.findFirst({ where: { doctorId: doctors[0].id, date: new Date(`${date}T00:00:00Z`), time: '10:00', status: { not: 'CANCELLED' } } });
      if (taken) continue;
      await prisma.appointment.create({ data: { date: new Date(`${date}T00:00:00Z`), time: '10:00', status: 'CONFIRMED', notes: 'Check filling on tooth 25', patientId: maria.id, doctorId: doctors[0].id } });
      created++;
      break;
    }
  }
  console.log(`  ✅ Appointments (${created})`);

  // ─── Closed days (legal holidays are computed automatically) ─
  await prisma.closedDay.create({ data: { date: new Date(`${leaveDay}T00:00:00Z`), reason: 'Annual leave', doctorId: doctors[1].id } });
  console.log('  ✅ Closed days');

  console.log('\n🎉 Seed complete!\n');
  console.log('Demo accounts (phone / password):');
  console.log('  Admin      → 0700 000 001 / admin123   (or admin@clinic.ro)');
  console.log('  Reception  → 0700 000 002 / asistent123');
  console.log('  Doctor     → 0721 201 001 / doctor123');
  console.log('  Patient    → 0741 101 001 / pacient123');
}

main()
  .catch((e) => { console.error('❌ Seed failed:', e); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
