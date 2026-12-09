// Public demo deployment: VITE_DEMO=true shows a banner and one-click logins.
// The accounts below are created by prisma/seed.js (fictional data, reset nightly).
export const IS_DEMO = import.meta.env.VITE_DEMO === 'true';

export const DEMO_ACCOUNTS = [
  { role: 'Medic', hint: 'odontogramă, fișe, programul zilei', phone: '0721 201 001', password: 'doctor123' },
  { role: 'Recepție', hint: 'pacienți noi, programări, confirmări', phone: '0700 000 002', password: 'asistent123' },
  { role: 'Pacient', hint: 'programare online de pe telefon', phone: '0741 101 001', password: '2480314121011' },
  { role: 'Admin', hint: 'conturi de personal, zile libere', phone: '0700 000 001', password: 'admin123' },
];
