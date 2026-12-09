#!/usr/bin/env node
// Sends one test SMS through the configured provider (server/utils/sms.js).
//   npm run sms:test -- 07xx xxx xxx
// Reads SMS_PROVIDER and the provider keys (e.g. TWILIO_*) from .env.
import 'dotenv/config';
import { sendSms, smsProviderName } from '../server/utils/sms.js';
import { normalizePhone } from '../src/shared/phone.js';

const phone = normalizePhone(process.argv.slice(2).join(''));
if (!phone) {
  console.error('✖ Folosire: npm run sms:test -- 07xx xxx xxx');
  process.exit(1);
}

const clinic = process.env.CLINIC_NAME || 'clinica stomatologica';
const text = `Test SMS de la ${clinic}. Daca ati primit acest mesaj, reamintirile functioneaza.`;

console.log(`→ Provider: ${smsProviderName()} · către ${phone}`);
try {
  const { providerId, skipped } = await sendSms(phone, text);
  if (skipped) console.log('ℹ SMS_PROVIDER=log: nu a plecat nimic (setează SMS_PROVIDER=twilio și cheile în .env).');
  else console.log(`✔ Trimis${providerId ? ` (id ${providerId})` : ''}`);
} catch (err) {
  console.error(`✖ ${err.message}`);
  process.exit(1);
}
