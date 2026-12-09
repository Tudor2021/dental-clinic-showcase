import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Edit2 } from 'lucide-react';
import { formatPhone } from '../shared/phone';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataStore';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { STATUS_LABELS, formatDateKey } from '../utils/appointments';
import { SLOT_TIMES, WORKING_DAYS, clinicNow, isPastSlot, toDateKey } from '../shared/schedule';
import { holidayName } from '../shared/holidays';
import PatientPicker from '../components/PatientPicker';
import MedicalAlerts from '../components/MedicalAlerts';
import AppointmentModal from '../components/AppointmentModal';
import styles from './TodayPage.module.css';

// Nearest working day on or after `key` (direction +1) / before it (-1),
// skipping legal holidays.
const shiftWorkingDay = (key, dir, includeSelf = false) => {
  const d = new Date(`${key}T12:00:00`);
  if (!includeSelf) d.setDate(d.getDate() + dir);
  while (!WORKING_DAYS.includes(d.getDay()) || holidayName(toDateKey(d))) d.setDate(d.getDate() + dir);
  return toDateKey(d);
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Reception day view: one column per doctor, one row per hourly slot.
export default function TodayPage() {
  const { user } = useAuth();
  const { doctors } = useData();
  const [date, setDate] = useState(() => shiftWorkingDay(clinicNow().dateKey, 1, true));
  const [appointments, setAppointments] = useState([]);
  const [closed, setClosed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [pickedPatient, setPickedPatient] = useState(null);

  const visibleDoctors = useMemo(
    () => (user?.role === 'doctor' ? doctors.filter((d) => d.id === user.doctorId) : doctors),
    [doctors, user],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, cRes] = await Promise.all([
        fetchWithAuth(`/api/appointments?dateFrom=${date}&dateTo=${date}&limit=500`),
        fetchWithAuth(`/api/closed-days?from=${date}&to=${date}`),
      ]);
      if (aRes.ok) setAppointments((await aRes.json()).data);
      if (cRes.ok) setClosed(await cRes.json());
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const holiday = holidayName(date);
  const clinicClosed = holiday || closed.find((c) => !c.doctorId)?.reason;
  const doctorOff = (doctorId) => closed.find((c) => c.doctorId === doctorId)?.reason;

  const byCell = useMemo(() => {
    const m = {};
    for (const a of appointments) {
      if (a.status === 'cancelled') continue;
      m[`${a.doctorId}|${a.time}`] = a;
    }
    return m;
  }, [appointments]);

  const isToday = date === clinicNow().dateKey;
  const mine = user?.role === 'doctor' ? appointments.filter((a) => a.doctorId === user.doctorId) : appointments;
  const count = (st) => mine.filter((a) => a.status === st).length;
  const pendingCount = count('pending');
  const active = mine.filter((a) => a.status !== 'cancelled').length;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1>{isToday ? 'Azi' : 'Programul zilei'}</h1>
          <div className={styles.dateNav}>
            <button type="button" className={styles.navBtn} onClick={() => setDate((d) => shiftWorkingDay(d, -1))} aria-label="Ziua anterioară"><ChevronLeft size={18} /></button>
            <strong>{formatDateKey(date)}</strong>
            <button type="button" className={styles.navBtn} onClick={() => setDate((d) => shiftWorkingDay(d, 1))} aria-label="Ziua următoare"><ChevronRight size={18} /></button>
            {!isToday && (
              <button type="button" className="btn btn-outline" onClick={() => setDate(shiftWorkingDay(clinicNow().dateKey, 1, true))}>Azi</button>
            )}
          </div>
          {!loading && (
            <p className={styles.summary}>
              {active === 0 ? 'Nicio programare.' : (
                <>
                  <strong>{plural(active, 'programare', 'programări')}</strong>
                  {' · '}{count('confirmed')} confirmate
                  {count('completed') > 0 && <> · {count('completed')} finalizate</>}
                  {count('cancelled') > 0 && <> · {plural(count('cancelled'), 'anulată', 'anulate')}</>}
                </>
              )}
            </p>
          )}
          {pendingCount > 0 && (
            <p className={styles.pending}>
              {plural(pendingCount, 'programare online așteaptă', 'programări online așteaptă')} confirmare — <Link to="/appointments">vezi lista</Link>
            </p>
          )}
        </div>
        <div className={styles.quick}>
          <label className={styles.quickLabel}>Caută rapid un pacient</label>
          <PatientPicker value={pickedPatient} onChange={setPickedPatient} />
          {pickedPatient && (
            <div className={styles.quickActions}>
              <Link className="btn btn-outline" to={`/patient/${pickedPatient.id}`}>Deschide fișa</Link>
              <button type="button" className="btn btn-primary" onClick={() => setModal({ prefill: { patient: pickedPatient } })}>
                <Plus size={16} /> Programează
              </button>
            </div>
          )}
        </div>
      </div>

      {clinicClosed ? (
        <div className={styles.closedBanner}>Clinica este închisă: {clinicClosed}</div>
      ) : (
        <div className={styles.gridWrap}>
          <table className={styles.grid}>
            <thead>
              <tr>
                <th className={styles.timeCol}>Ora</th>
                {visibleDoctors.map((d) => (
                  <th key={d.id}>
                    Dr. {d.firstName} {d.lastName}
                    {doctorOff(d.id) && <span className={styles.off}>{doctorOff(d.id)}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SLOT_TIMES.map((t) => (
                <tr key={t}>
                  <td className={styles.timeCol}>{t}</td>
                  {visibleDoctors.map((d) => {
                    const apt = byCell[`${d.id}|${t}`];
                    const past = isPastSlot(date, t);
                    if (apt) {
                      return (
                        <td key={d.id}>
                          <div className={`${styles.apt} ${styles[`apt_${apt.status}`]}`}>
                            <Link to={`/patient/${apt.patientId}`} className={styles.aptName} title="Deschide fișa">
                              <MedicalAlerts alerts={apt.alerts} variant="icon" /> {apt.patientName}
                            </Link>
                            <span className={styles.aptMeta}>
                              {STATUS_LABELS[apt.status]} · {formatPhone(apt.contact)}
                              {apt.notes && <> · {apt.notes}</>}
                            </span>
                            <button type="button" className={styles.aptEdit} onClick={() => setModal({ appointment: apt })} aria-label="Modifică programarea" title="Modifică programarea">
                              <Edit2 size={13} />
                            </button>
                          </div>
                        </td>
                      );
                    }
                    const off = doctorOff(d.id);
                    return (
                      <td key={d.id}>
                        {off || past ? (
                          <span className={styles.unavailable} />
                        ) : (
                          <button type="button" className={styles.free} onClick={() => setModal({ prefill: { doctorId: d.id, date, time: t, patient: pickedPatient } })}>
                            liber
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <p className={styles.muted}>Se încarcă…</p>}
        </div>
      )}

      {modal && (
        <AppointmentModal
          appointment={modal.appointment || null}
          prefill={modal.prefill || {}}
          onClose={() => setModal(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
