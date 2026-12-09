// Backend tests wipe every table. They must never touch a real database, so
// they only run against TEST_DATABASE_URL and only if it points at this machine.
//   TEST_DATABASE_URL="postgresql://user@localhost:5432/dental_clinic_test" npm run test:server
import 'dotenv/config';

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error('Set TEST_DATABASE_URL to a local, throwaway PostgreSQL database to run backend tests.');
}
const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  throw new Error(`Refusing to run destructive tests against non-local database host "${host}".`);
}

process.env.DATABASE_URL = url;
process.env.JWT_SECRET ||= 'test-secret';
process.env.CRON_SECRET = 'test-cron-secret';
process.env.SMS_PROVIDER = 'log';
