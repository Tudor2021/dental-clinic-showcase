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
const lastName = (process.env.ADMIN_LAST_NAME || 'Clinic').trim();

if (!process.env.DATABASE_URL) fail('DATABASE_URL is missing.');
if (!phone) fail('ADMIN_PHONE is missing or invalid (e.g. 0721 123 456).');
// The admin sees every patient file: require a real password here.
if (password.length < 12) fail('ADMIN_PASSWORD must be at least 12 characters long.');

async function main() {
  await seedRolesAndPermissions();
  console.log('✔ Roles and permissions');

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing) {
    console.log(`ℹ An account with ${phone} already exists — leaving it unchanged.`);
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
  console.log(`✔ Admin account created: ${firstName} ${lastName} (${phone})`);
  console.log('  Add doctors and assistants from the app → Admin.');
}

main()
  .catch((e) => { console.error('✖ Setup failed:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
