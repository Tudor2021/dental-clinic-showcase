// FDI (ISO 3950) tooth numbering — shared by frontend and backend.
// First digit = quadrant, second digit = position from the midline.
//   Permanent: 1 upper-right, 2 upper-left, 3 lower-left, 4 lower-right (positions 1–8)
//   Primary:   5 upper-right, 6 upper-left, 7 lower-left, 8 lower-right (positions 1–5)

const range = (from, to) => {
  const out = [];
  const step = from <= to ? 1 : -1;
  for (let n = from; n !== to + step; n += step) out.push(n);
  return out;
};

// Rows exactly as drawn on the exam chart (patient's right on the viewer's left).
export const ADULT_UPPER = { left: range(18, 11), right: range(21, 28) };
export const ADULT_LOWER = { left: range(48, 41), right: range(31, 38) };
export const CHILD_UPPER = { left: range(55, 51), right: range(61, 65) };
export const CHILD_LOWER = { left: range(85, 81), right: range(71, 75) };

export const ADULT_TEETH = [...ADULT_UPPER.left, ...ADULT_UPPER.right, ...ADULT_LOWER.left, ...ADULT_LOWER.right];
export const CHILD_TEETH = [...CHILD_UPPER.left, ...CHILD_UPPER.right, ...CHILD_LOWER.left, ...CHILD_LOWER.right];

export const isPrimaryTooth = (n) => Math.floor(n / 10) >= 5;

export const isValidFdi = (n) => {
  if (!Number.isInteger(n)) return false;
  const q = Math.floor(n / 10);
  const p = n % 10;
  if (q >= 1 && q <= 4) return p >= 1 && p <= 8;
  if (q >= 5 && q <= 8) return p >= 1 && p <= 5;
  return false;
};

const PERMANENT_NAMES = {
  1: 'Incisiv central', 2: 'Incisiv lateral', 3: 'Canin', 4: 'Premolar 1',
  5: 'Premolar 2', 6: 'Molar 1', 7: 'Molar 2', 8: 'Molar 3 (de minte)',
};
const PRIMARY_NAMES = {
  1: 'Incisiv central temporar', 2: 'Incisiv lateral temporar', 3: 'Canin temporar',
  4: 'Molar 1 temporar', 5: 'Molar 2 temporar',
};
const QUADRANT_NAMES = {
  1: 'maxilar dreapta', 2: 'maxilar stânga', 3: 'mandibulă stânga', 4: 'mandibulă dreapta',
  5: 'maxilar dreapta', 6: 'maxilar stânga', 7: 'mandibulă stânga', 8: 'mandibulă dreapta',
};

export const toothName = (n) => {
  if (!isValidFdi(n)) return `Dinte ${n}`;
  const names = isPrimaryTooth(n) ? PRIMARY_NAMES : PERMANENT_NAMES;
  return `${names[n % 10]} — ${QUADRANT_NAMES[Math.floor(n / 10)]}`;
};

// Tooth statuses: label (RO) + colors used by the odontogram.
export const TOOTH_STATUSES = {
  HEALTHY:    { label: 'Sănătos',          bg: '#ffffff', fg: '#0f172a', border: '#cbd5e1' },
  CARIES:     { label: 'Carie',            bg: '#fecaca', fg: '#7f1d1d', border: '#ef4444' },
  FILLED:     { label: 'Obturație',        bg: '#bfdbfe', fg: '#1e3a8a', border: '#3b82f6' },
  ROOT_CANAL: { label: 'Tratament canal',  bg: '#e9d5ff', fg: '#581c87', border: '#a855f7' },
  CROWN:      { label: 'Coroană',          bg: '#fde68a', fg: '#78350f', border: '#f59e0b' },
  BRIDGE:     { label: 'Punte',            bg: '#fed7aa', fg: '#7c2d12', border: '#f97316' },
  IMPLANT:    { label: 'Implant',          bg: '#a7f3d0', fg: '#064e3b', border: '#10b981' },
  TO_EXTRACT: { label: 'De extras',        bg: '#9f1239', fg: '#ffffff', border: '#881337' },
  MISSING:    { label: 'Lipsă',            bg: '#111827', fg: '#ffffff', border: '#111827' },
};

export const isValidToothStatus = (s) => Object.prototype.hasOwnProperty.call(TOOTH_STATUSES, s);
