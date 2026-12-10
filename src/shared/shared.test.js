import { describe, it, expect } from 'vitest';
import { normalizePhone, formatPhone } from './phone';
import { isValidFdi, toothName, ADULT_TEETH, CHILD_TEETH, isPrimaryTooth } from './fdi';
import { SLOT_TIMES, isWorkingDayKey, isPastSlot, clinicNow } from './schedule';
import { orthodoxEaster, romanianHolidays, holidayName, holidaysInRange } from './holidays';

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

  it('names teeth by position and quadrant', () => {
    expect(toothName(11)).toMatch(/^Central incisor — upper right/);
    expect(toothName(38)).toMatch(/Third molar/);
    expect(toothName(75)).toMatch(/Primary second molar — lower left/);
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

  it('lists the legal holidays including Pentecost', () => {
    const h = romanianHolidays(2026);
    expect(h).toHaveLength(17);
    expect(holidayName('2026-06-01')).toBe("Children's Day");
    expect(holidayName('2026-05-31')).toBe('Pentecost');
    expect(holidayName('2026-06-02')).toBeNull();
    expect(Object.keys(holidaysInRange('2026-12-20', '2027-01-03'))).toEqual(['2026-12-25', '2026-12-26', '2027-01-01', '2027-01-02']);
  });
});
