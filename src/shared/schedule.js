// Clinic schedule — shared by frontend (calendar, booking) and backend (validation).
// Monday, Tuesday, Thursday, Friday; one-hour slots starting 09:00 … 18:00
// (the last appointment ends at 19:00). Wednesday and weekends are closed.

export const CLINIC_TIMEZONE = 'Europe/Bucharest';
export const WORKING_DAYS = [1, 2, 4, 5]; // JS getDay(): 0 = Sunday
export const FIRST_HOUR = 9;
export const LAST_HOUR = 18; // last slot start
export const SLOT_MINUTES = 60;

export const SLOT_TIMES = Array.from(
  { length: LAST_HOUR - FIRST_HOUR + 1 },
  (_, i) => `${String(FIRST_HOUR + i).padStart(2, '0')}:00`,
);

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Local calendar date → "YYYY-MM-DD" (no UTC shift)
export const toDateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// DB @db.Date values come back as UTC midnight
export const dbDateKey = (d) => new Date(d).toISOString().slice(0, 10);

export const isValidDateKey = (key) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
};

export const weekdayOfKey = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();

export const isWorkingDayKey = (key) => isValidDateKey(key) && WORKING_DAYS.includes(weekdayOfKey(key));

export const isValidSlot = (time) => SLOT_TIMES.includes(time);

// Current date and hour in the clinic's timezone (the server runs in UTC).
export const clinicNow = (now = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: CLINIC_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { dateKey: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
};

// True if the slot has already started (clinic time).
export const isPastSlot = (dateKey, time, now = new Date()) => {
  const { dateKey: today, hour, minute } = clinicNow(now);
  if (dateKey < today) return true;
  if (dateKey > today) return false;
  const slotHour = Number(time.slice(0, 2));
  return slotHour < hour || (slotHour === hour && minute > 0);
};
