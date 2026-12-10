import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useData } from '../store/DataStore';
import { SLOT_TIMES, WORKING_DAYS, DAY_NAMES, toDateKey, isPastSlot, clinicNow } from '../shared/schedule';
import styles from './SlotPicker.module.css';

const DAYS_PER_PAGE = 8; // two working weeks
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Working days (Mon/Tue/Thu/Fri) starting at `fromKey`
const workingDaysFrom = (fromKey, count) => {
  const out = [];
  const d = new Date(`${fromKey}T12:00:00`);
  while (out.length < count) {
    if (WORKING_DAYS.includes(d.getDay())) out.push(toDateKey(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
};

const nextDayKey = (key) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return toDateKey(d);
};

// For "any doctor": an hour is taken only if every doctor is busy or off.
const mergeAvailability = (results, days) => {
  const bookedSlots = {};
  const closedDays = {};
  for (const date of days) {
    const closedFor = results.filter((r) => r.closedDays?.[date]);
    if (closedFor.length === results.length && results.length) {
      closedDays[date] = closedFor[0].closedDays[date];
      continue;
    }
    bookedSlots[date] = SLOT_TIMES.filter((t) =>
      results.every((r) => r.closedDays?.[date] || (r.bookedSlots?.[date] || []).includes(t)));
  }
  return { bookedSlots, closedDays };
};

/**
 * Pick a day, then a free hour, for one doctor (or doctorId="any": all doctors).
 * `ownSlot` = the slot of the appointment being edited (shown as free).
 */
export default function SlotPicker({ doctorId, value, onChange, ownSlot = null }) {
  const { fetchDoctorSlots, doctors } = useData();
  const today = clinicNow().dateKey;
  const [pageStart, setPageStart] = useState(() => (value?.date && value.date > today ? value.date : today));
  const [data, setData] = useState({ bookedSlots: {}, closedDays: {} });
  const [loading, setLoading] = useState(false);

  const days = useMemo(() => workingDaysFrom(pageStart, DAYS_PER_PAGE), [pageStart]);

  useEffect(() => {
    if (!doctorId) return undefined;
    let cancelled = false;
    setLoading(true);
    const from = days[0];
    const to = days[days.length - 1];
    const load = doctorId === 'any'
      ? Promise.all(doctors.map((d) => fetchDoctorSlots(d.id, from, to))).then((all) => mergeAvailability(all, days))
      : fetchDoctorSlots(doctorId, from, to);
    load
      .then((res) => { if (!cancelled) setData({ bookedSlots: res.bookedSlots || {}, closedDays: res.closedDays || {} }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [doctorId, days, fetchDoctorSlots, doctors]);

  if (!doctorId) return <p className={styles.hint}>Choose a doctor first.</p>;

  const isBooked = (date, time) =>
    (data.bookedSlots[date] || []).includes(time) && !(ownSlot && ownSlot.date === date && ownSlot.time === time);

  const freeCount = (date) =>
    data.closedDays[date] ? 0 : SLOT_TIMES.filter((t) => !isPastSlot(date, t) && !isBooked(date, t)).length;

  const selectedDate = value?.date;
  const canGoBack = pageStart > today;

  const goBack = () => {
    // Step back DAYS_PER_PAGE working days, but never before today
    const d = new Date(`${pageStart}T12:00:00`);
    let n = 0;
    while (n < DAYS_PER_PAGE) {
      d.setDate(d.getDate() - 1);
      if (WORKING_DAYS.includes(d.getDay())) n++;
    }
    const key = toDateKey(d);
    setPageStart(key < today ? today : key);
  };

  return (
    <div className={styles.picker}>
      <div className={styles.daysHeader}>
        <button type="button" className={styles.navBtn} onClick={goBack} disabled={!canGoBack} aria-label="Previous days">
          <ChevronLeft size={18} />
        </button>
        <span className={styles.hint}>{loading ? 'Loading…' : 'Choose a day'}</span>
        <button type="button" className={styles.navBtn} onClick={() => setPageStart(nextDayKey(days[days.length - 1]))} aria-label="Next days">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className={styles.days}>
        {days.map((key) => {
          const d = new Date(`${key}T12:00:00`);
          const closed = data.closedDays[key];
          const free = freeCount(key);
          const disabled = Boolean(closed) || free === 0;
          return (
            <button
              key={key}
              type="button"
              className={`${styles.day} ${selectedDate === key ? styles.daySelected : ''}`}
              disabled={disabled && selectedDate !== key}
              onClick={() => onChange({ date: key, time: '' })}
              title={closed || (free === 0 ? 'No free slots' : `${free} free ${free === 1 ? 'slot' : 'slots'}`)}
              aria-label={`${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}: ${closed ? `closed (${closed})` : free === 0 ? 'fully booked' : `${free} free ${free === 1 ? 'slot' : 'slots'}`}`}
            >
              <span className={styles.dayName}>{DAY_NAMES[d.getDay()]}</span>
              <span className={styles.dayNum}>{d.getDate()} {MONTHS[d.getMonth()]}</span>
              <span className={styles.dayInfo}>{closed ? `Closed · ${closed}` : free === 0 ? 'Full' : `${free} free ${free === 1 ? 'slot' : 'slots'}`}</span>
            </button>
          );
        })}
      </div>

      {selectedDate && (
        <>
          <div className={styles.hint}>Choose a time</div>
          {data.closedDays[selectedDate] ? (
            <p className={styles.closed}>Closed: {data.closedDays[selectedDate]}</p>
          ) : (
            <div className={styles.hours}>
              {SLOT_TIMES.map((t) => {
                const past = isPastSlot(selectedDate, t);
                const booked = isBooked(selectedDate, t);
                return (
                  <button
                    key={t}
                    type="button"
                    className={`${styles.hour} ${value?.time === t ? styles.hourSelected : ''}`}
                    disabled={past || booked}
                    onClick={() => onChange({ date: selectedDate, time: t })}
                    title={booked ? 'Booked' : past ? 'Past' : 'Free'}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
