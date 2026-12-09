import { describe, it, expect } from 'vitest';
import { parseCnp, isValidCnp, ageFromBirthDate, isChildBirthDate } from './cnp';
import { normalizePhone, formatPhone } from './phone';
import { isValidFdi, toothName, ADULT_TEETH, CHILD_TEETH, isPrimaryTooth } from './fdi';
import { SLOT_TIMES, isWorkingDayKey, isPastSlot, clinicNow } from './schedule';
import { orthodoxEaster, romanianHolidays, holidayName, holidaysInRange } from './holidays';

describe('CNP', () => {
  it('validates the control digit', () => {
    expect(isValidCnp('1800101221144')).toBe(true);
    expect(isValidCnp('1800101221145')).toBe(false);
    expect(isValidCnp('180010122114')).toBe(false);
    expect(isValidCnp('abc')).toBe(false);
  });

  it('extracts birth date and sex across centuries', () => {
    expect(parseCnp('1800101221144')).toMatchObject({ sex: 'M' });
    expect(parseCnp('1800101221144').birthDate.toISOString().slice(0, 10)).toBe('1980-01-01');
    // A 2015 girl (S = 6); pick the one control digit that makes it valid
    const base = '615063012345';
    const valid = [...'0123456789'].map((c) => base + c).find(isValidCnp);
    expect(parseCnp(valid).birthDate.toISOString().slice(0, 10)).toBe('2015-06-30');
    expect(parseCnp(valid).sex).toBe('F');
  });

  it('rejects impossible dates', () => {
    const base = '180023112345'; // 31 Feb
    expect([...'0123456789'].some((c) => isValidCnp(base + c))).toBe(false);
  });

  it('computes age and the under-18 child flag', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    expect(ageFromBirthDate('2008-06-16', now)).toBe(17);
    expect(ageFromBirthDate('2008-06-15', now)).toBe(18);
    expect(isChildBirthDate('2008-06-16', now)).toBe(true);
    expect(isChildBirthDate('2008-06-15', now)).toBe(false);
    expect(isChildBirthDate(null, now)).toBe(false);
  });
});

describe('phone', () => {
  it('normalizes Romanian numbers to +40', () => {
    for (const raw of ['0721 123 456', '+40 721-123-456', '0040721123456', '40721123456', '(0721) 123.456']) {
      expect(normalizePhone(raw)).toBe('+40721123456');
    }
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(formatPhone('+40721123456')).toBe('0721 123 456');
  });
});

describe('FDI', () => {
  it('has 32 permanent and 20 primary teeth', () => {
    expect(ADULT_TEETH).toHaveLength(32);
    expect(CHILD_TEETH).toHaveLength(20);
    expect(ADULT_TEETH.every(isValidFdi)).toBe(true);
    expect(CHILD_TEETH.every(isValidFdi)).toBe(true);
    expect(CHILD_TEETH.every(isPrimaryTooth)).toBe(true);
  });

  it('rejects invalid numbers', () => {
    for (const n of [0, 9, 10, 19, 49, 56, 86, 91, 11.5]) expect(isValidFdi(n)).toBe(false);
  });

  it('names teeth in Romanian', () => {
    expect(toothName(11)).toMatch(/^Incisiv central — maxilar dreapta/);
    expect(toothName(38)).toMatch(/Molar 3/);
    expect(toothName(75)).toMatch(/Molar 2 temporar — mandibulă stânga/);
  });
});

describe('schedule', () => {
  it('has hourly slots 09:00–18:00', () => {
    expect(SLOT_TIMES[0]).toBe('09:00');
    expect(SLOT_TIMES.at(-1)).toBe('18:00');
    expect(SLOT_TIMES).toHaveLength(10);
  });

  it('works Monday, Tuesday, Thursday, Friday only', () => {
    // 5–11 January 2026: Mon … Sun
    expect(['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11'].map(isWorkingDayKey))
      .toEqual([true, true, false, true, true, false, false]);
  });

  it('uses Bucharest time for "now"', () => {
    const at = new Date('2026-01-08T07:30:00Z'); // 09:30 in Bucharest (UTC+2)
    expect(clinicNow(at)).toMatchObject({ dateKey: '2026-01-08', hour: 9, minute: 30 });
    expect(isPastSlot('2026-01-08', '09:00', at)).toBe(true);
    expect(isPastSlot('2026-01-08', '10:00', at)).toBe(false);
  });
});

describe('holidays', () => {
  it('computes Orthodox Easter', () => {
    expect(orthodoxEaster(2025).toISOString().slice(0, 10)).toBe('2025-04-20');
    expect(orthodoxEaster(2026).toISOString().slice(0, 10)).toBe('2026-04-12');
    expect(orthodoxEaster(2027).toISOString().slice(0, 10)).toBe('2027-05-02');
  });

  it('lists the legal holidays including Rusalii', () => {
    const h = romanianHolidays(2026);
    expect(h).toHaveLength(17);
    expect(holidayName('2026-06-01')).toBe('Ziua Copilului');
    expect(holidayName('2026-05-31')).toBe('Rusaliile');
    expect(holidayName('2026-06-02')).toBeNull();
    expect(Object.keys(holidaysInRange('2026-12-20', '2027-01-03'))).toEqual(['2026-12-25', '2026-12-26', '2027-01-01', '2027-01-02']);
  });
});
