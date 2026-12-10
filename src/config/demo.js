// Public demo deployment: VITE_DEMO=true shows a banner and one-click logins.
// The accounts below are created by prisma/seed.js (fictional data, reset nightly).
export const IS_DEMO = import.meta.env.VITE_DEMO === 'true';

export const DEMO_ACCOUNTS = [
  { role: 'Doctor', hint: 'dental chart, patient files, day view', phone: '0721 201 001', password: 'doctor123' },
  { role: 'Reception', hint: 'new patients, bookings, confirmations', phone: '0700 000 002', password: 'asistent123' },
  { role: 'Patient', hint: 'online booking from a phone', phone: '0741 101 001', password: 'pacient123' },
  { role: 'Admin', hint: 'staff accounts, days off', phone: '0700 000 001', password: 'admin123' },
];
