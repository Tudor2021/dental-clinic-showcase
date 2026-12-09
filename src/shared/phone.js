// Romanian phone number helpers — shared by frontend and backend.
// Everything is stored normalized as +40XXXXXXXXX so "0721 123 456",
// "+40 721-123-456" and "0040721123456" all refer to the same account.

export const normalizePhone = (raw) => {
  let p = String(raw ?? '').replace(/[\s\-().]/g, '');
  if (!p) return null;
  if (p.startsWith('0040')) p = '+40' + p.slice(4);
  else if (p.startsWith('40') && p.length === 11) p = '+' + p;
  else if (p.startsWith('0') && p.length === 10) p = '+40' + p.slice(1);
  if (!/^\+40\d{9}$/.test(p)) return null;
  return p;
};

export const isValidPhone = (raw) => normalizePhone(raw) !== null;

// "+40721123456" → "0721 123 456"
export const formatPhone = (p) => {
  const n = normalizePhone(p);
  if (!n) return p ?? '';
  const local = '0' + n.slice(3);
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
};
