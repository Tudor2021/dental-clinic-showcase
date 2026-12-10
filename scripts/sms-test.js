#!/usr/bin/env node
// Sends one test SMS through the configured provider (server/utils/sms.js).
//   npm run sms:test -- 07xx xxx xxx
// Reads SMS_PROVIDER and the provider keys (e.g. TWILIO_*) from .env.
import 'dotenv/config';
import { sendSms, smsProviderName } from '../server/utils/sms.js';
import { normalizePhone } from '../src/shared/phone.js';

const phone = normalizePhone(process.argv.slice(2).join(''));
if (!phone) {
  console.error('✖ Usage: npm run sms:test -- 07xx xxx xxx');
  process.exit(1);
}

const clinic = process.env.CLINIC_NAME || 'the dental clinic';
const text = `Test SMS from ${clinic}. If you received this message, reminders are working.`;

console.log(`→ Provider: ${smsProviderName()} · to ${phone}`);
try {
  const { providerId, skipped } = await sendSms(phone, text);
  if (skipped) console.log('ℹ SMS_PROVIDER=log: nothing was sent (set SMS_PROVIDER=twilio and the keys in .env).');
  else console.log(`✔ Sent${providerId ? ` (id ${providerId})` : ''}`);
} catch (err) {
  console.error(`✖ ${err.message}`);
  process.exit(1);
}
