// SMS sending behind a tiny adapter so the provider can change without
// touching the reminder logic. Select with SMS_PROVIDER:
//   log    — (default) send nothing; prints the SMS in dev, only a masked
//            line in production; reminders are recorded as SKIPPED
//   twilio — TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
// A Romanian provider (SMSO, SMSLink…) is added here once the clinic picks one.

const provider = (process.env.SMS_PROVIDER || 'log').toLowerCase();

// Romanian diacritics push an SMS to the UCS-2 charset (70 chars instead of
// 160 per part, i.e. double the cost), so messages are sent without them.
export const stripDiacritics = (text) =>
  text
    .replace(/[șş]/g, 's').replace(/[ȘŞ]/g, 'S')
    .replace(/[țţ]/g, 't').replace(/[ȚŢ]/g, 'T')
    .replace(/[ăâ]/g, 'a').replace(/[ĂÂ]/g, 'A')
    .replace(/î/g, 'i').replace(/Î/g, 'I');

const sendTwilio = async (to, body) => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) throw new Error('Twilio nu este configurat (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM).');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Twilio HTTP ${res.status}`);
  return { providerId: data.sid ?? null };
};

export const smsProviderName = () => provider;

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
export const maskPhone = (p) => String(p).replace(/^(\+?\d{3})\d+(\d{3})$/, '$1***$2');

export const sendSms = async (to, text) => {
  const body = stripDiacritics(text);
  if (provider === 'twilio') return sendTwilio(to, body);
  if (provider === 'log') {
    // Nothing is sent. In production don't write patient data to the logs.
    if (isProduction) console.log(`[SMS skipped: SMS_PROVIDER=log] to ${maskPhone(to)} (${body.length} chars)`);
    else console.log(`[SMS → ${to}] ${body}`);
    return { providerId: null, skipped: true };
  }
  throw new Error(`SMS_PROVIDER necunoscut: ${provider}`);
};
