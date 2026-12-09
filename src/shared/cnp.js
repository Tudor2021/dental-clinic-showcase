// Romanian CNP (Cod Numeric Personal) helpers — shared by frontend and backend.
// Format: S YY MM DD JJ NNN C
//   S  = sex + century (1/2: 1900s, 3/4: 1800s, 5/6: 2000s, 7/8: residents, 9: foreigners)
//   JJ = county code, C = control digit.

const CONTROL_KEY = '279146358279';

const centuryFor = (s) => {
  if (s === 1 || s === 2) return 1900;
  if (s === 3 || s === 4) return 1800;
  if (s === 5 || s === 6) return 2000;
  return null; // 7, 8, 9: century not encoded — resolved below
};

export const parseCnp = (raw) => {
  const cnp = String(raw ?? '').trim();
  if (!/^[1-9]\d{12}$/.test(cnp)) return null;

  const digits = cnp.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += digits[i] * Number(CONTROL_KEY[i]);
  let control = sum % 11;
  if (control === 10) control = 1;
  if (control !== digits[12]) return null;

  const s = digits[0];
  const yy = Number(cnp.slice(1, 3));
  const mm = Number(cnp.slice(3, 5));
  const dd = Number(cnp.slice(5, 7));

  let century = centuryFor(s);
  if (century === null) {
    // Residents/foreigners: pick the century that doesn't put the birth date in the future.
    const currentYY = new Date().getFullYear() % 100;
    century = yy > currentYY ? 1900 : 2000;
  }
  const year = century + yy;

  const birthDate = new Date(Date.UTC(year, mm - 1, dd));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== mm - 1 ||
    birthDate.getUTCDate() !== dd
  ) return null;

  const sex = s === 9 ? null : (s % 2 === 1 ? 'M' : 'F');
  return { cnp, birthDate, sex };
};

export const isValidCnp = (raw) => parseCnp(raw) !== null;

export const ageFromBirthDate = (birthDate, now = new Date()) => {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  let age = now.getFullYear() - b.getUTCFullYear();
  const m = now.getMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getUTCDate())) age--;
  return age;
};

// Children (under 18) get the primary-teeth odontogram by default.
export const CHILD_AGE_LIMIT = 18;
export const isChildBirthDate = (birthDate, now = new Date()) => {
  const age = ageFromBirthDate(birthDate, now);
  return age !== null && age < CHILD_AGE_LIMIT;
};
