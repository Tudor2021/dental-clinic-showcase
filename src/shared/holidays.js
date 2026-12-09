// Romanian legal holidays (Codul muncii, art. 139), including the movable
// Orthodox Easter and Pentecost (Rusalii). Used to pre-fill closed days.

const pad = (n) => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// Orthodox Easter (Meeus' Julian algorithm + 13 days; valid 1900–2099)
export const orthodoxEaster = (year) => {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day + 13));
};

const shift = (date, days) => {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return key(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};

export const romanianHolidays = (year) => {
  const easter = orthodoxEaster(year);
  return [
    { date: key(year, 1, 1), name: 'Anul Nou' },
    { date: key(year, 1, 2), name: 'Anul Nou' },
    { date: key(year, 1, 6), name: 'Bobotează' },
    { date: key(year, 1, 7), name: 'Sfântul Ioan Botezătorul' },
    { date: key(year, 1, 24), name: 'Ziua Unirii Principatelor Române' },
    { date: shift(easter, -2), name: 'Vinerea Mare' },
    { date: shift(easter, 0), name: 'Paștele' },
    { date: shift(easter, 1), name: 'A doua zi de Paște' },
    { date: key(year, 5, 1), name: 'Ziua Muncii' },
    { date: key(year, 6, 1), name: 'Ziua Copilului' },
    { date: shift(easter, 49), name: 'Rusaliile' },
    { date: shift(easter, 50), name: 'A doua zi de Rusalii' },
    { date: key(year, 8, 15), name: 'Adormirea Maicii Domnului' },
    { date: key(year, 11, 30), name: 'Sfântul Andrei' },
    { date: key(year, 12, 1), name: 'Ziua Națională a României' },
    { date: key(year, 12, 25), name: 'Crăciunul' },
    { date: key(year, 12, 26), name: 'A doua zi de Crăciun' },
  ].sort((x, y) => x.date.localeCompare(y.date));
};

// "YYYY-MM-DD" → holiday name, or null
export const holidayName = (dateKey) => {
  const year = Number(String(dateKey).slice(0, 4));
  if (!year) return null;
  return romanianHolidays(year).find((h) => h.date === dateKey)?.name ?? null;
};

// All holidays between two "YYYY-MM-DD" keys (inclusive) as { date: name }
export const holidaysInRange = (fromKey, toKey) => {
  const out = {};
  for (let y = Number(fromKey.slice(0, 4)); y <= Number(toKey.slice(0, 4)); y++) {
    for (const h of romanianHolidays(y)) if (h.date >= fromKey && h.date <= toKey) out[h.date] = h.name;
  }
  return out;
};
