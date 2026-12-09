// First-time production setup: roles/permissions + the clinic's admin account.
// No demo data. Safe to run more than once (existing accounts are left alone).
//
//   DATABASE_URL=<production url> ADMIN_PHONE=07xxxxxxxx ADMIN_PASSWORD='…' \
//   ADMIN_FIRST_NAME=Ion ADMIN_LAST_NAME=Popescu npm run seed:prod
import bcrypt from 'bcryptjs';
import { prisma } from '../server/store/db.js';
import { seedRolesAndPermissions } from '../server/store/seedRolesPermissions.js';
import { normalizePhone } from '../src/shared/phone.js';

const fail = (msg) => { console.error(`✖ ${msg}`); process.exit(1); };

const phone = normalizePhone(process.env.ADMIN_PHONE);
const password = process.env.ADMIN_PASSWORD || '';
const firstName = (process.env.ADMIN_FIRST_NAME || 'Admin').trim();
const lastName = (process.env.ADMIN_LAST_NAME || 'Clinică').trim();

if (!process.env.DATABASE_URL) fail('DATABASE_URL lipsește.');
if (!phone) fail('ADMIN_PHONE lipsește sau e invalid (ex. 0721 123 456).');
// The admin sees every patient file: require a real password here.
if (password.length < 12) fail('ADMIN_PASSWORD trebuie să aibă minim 12 caractere.');

async function main() {
  await seedRolesAndPermissions();
  console.log('✔ Roluri și permisiuni');

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing) {
    console.log(`ℹ Există deja un cont cu ${phone} — nu îl modific.`);
    return;
  }
  const role = await prisma.role.findUnique({ where: { name: 'admin' } });
  await prisma.user.create({
    data: {
      firstName, lastName, phone,
      email: process.env.ADMIN_EMAIL?.trim().toLowerCase() || null,
      password: await bcrypt.hash(password, 12),
      userRoles: { create: { roleId: role.id } },
    },
  });
  console.log(`✔ Cont admin creat: ${firstName} ${lastName} (${phone})`);
  console.log('  Medicii și asistentele se adaugă din aplicație → Administrare.');
}

main()
  .catch((e) => { console.error('✖ Setup eșuat:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
