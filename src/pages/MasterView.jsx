import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Plus, Edit2, XCircle, Check, FileText, Search, WifiOff, Smile, Clock } from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataStore';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { STATUS_LABELS, formatDateKey } from '../utils/appointments';
import { clinicNow, isPastSlot } from '../shared/schedule';
import { formatPhone } from '../shared/phone';
import Badge from '../components/Badge';
import MedicalAlerts from '../components/MedicalAlerts';
import AppointmentModal from '../components/AppointmentModal';
import useConfirm from '../components/useConfirm';
import styles from './MasterView.module.css';

export default function MasterView() {
  const { user } = useAuth();
  return user?.role === 'patient' ? <PatientAppointments /> : <StaffAppointments />;
}

// ─── Patient: "My appointments" ────────────────────────────────
// Plain-language status for patients (staff see the short labels).
const PATIENT_STATUS = {
  pending: 'Waiting for the clinic to confirm',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function PatientAppointments() {
  const { user } = useAuth();
  const { isOffline } = useData();
  const location = useLocation();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // {} = new, { appointment } = move
  const [notice, setNotice] = useState(location.state?.welcome ? 'Your account has been created. You can now book an appointment.' : '');
  const [error, setError] = useState('');
  const [confirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    try {
      const res = await fetchWithAuth('/api/appointments?limit=200&order=desc');
      if (res.ok) setAppointments((await res.json()).data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const cancel = async (apt) => {
    const ok = await confirm({
      title: 'Cancel this appointment?',
      message: `${formatDateKey(apt.date)}, at ${apt.time}, with ${apt.doctor}.`,
      confirmLabel: 'Yes, cancel it',
      cancelLabel: 'No, keep it',
      danger: true,
    });
    if (!ok) return;
    setError(''); setNotice('');
    const res = await fetchWithAuth(`/api/appointments/${apt.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    if (res.ok) { setNotice('The appointment has been cancelled.'); load(); }
    else setError((await res.json()).error || 'The appointment could not be cancelled.');
  };

  const onSaved = (apt, { moved } = {}) => {
    setError('');
    setNotice(moved
      ? `Appointment moved to ${formatDateKey(apt.date)}, at ${apt.time}. The clinic will confirm it again.`
      : `Done! Your appointment request for ${formatDateKey(apt.date)}, at ${apt.time} has been sent. The clinic will confirm it.`);
    load();
  };

  const { dateKey: today } = clinicNow();
  const upcoming = appointments
    .filter((a) => a.date >= today && a.status !== 'cancelled' && a.status !== 'completed')
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const past = appointments.filter((a) => !upcoming.includes(a));

  return (
    <div className={styles.container}>
      {isOffline && <OfflineBanner />}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>My appointments</h1>
          <p className={styles.subtitle}>Hello, {user.firstName}! View and book your appointments here.</p>
        </div>
        <div className={styles.headerActions}>
          {user.patientId && (
            <Link to={`/patient/${user.patientId}`} className={`btn btn-outline ${styles.mobileOnly}`}><Smile size={18} /> My file</Link>
          )}
          <button type="button" className={`btn btn-primary ${styles.bigBtn}`} onClick={() => setModal({})}>
            <Plus size={20} /> New appointment
          </button>
        </div>
      </div>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      <h2 className={styles.sectionTitle}>Upcoming appointments</h2>
      {loading ? <p className={styles.muted}>Loading…</p> : upcoming.length === 0 ? (
        <p className={styles.muted}>You have no upcoming appointments.</p>
      ) : (
        <div className={styles.cards}>
          {upcoming.map((a) => (
            <div key={a.id} className={styles.card}>
              <div className={styles.cardDate}>{formatDateKey(a.date)}</div>
              <div className={styles.cardTime}>at {a.time}</div>
              <div className={styles.muted}>{a.doctor}</div>
              {a.notes && <div className={styles.muted}>Reason: {a.notes}</div>}
              <div className={styles.cardStatus}><Badge type={a.status}>{PATIENT_STATUS[a.status]}</Badge></div>
              <div className={styles.cardFooter}>
                <button type="button" className="btn btn-outline" onClick={() => setModal({ appointment: a })}>
                  <Clock size={16} /> Reschedule
                </button>
                <button type="button" className="btn btn-outline" onClick={() => cancel(a)}>
                  <XCircle size={16} /> Cancel
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {past.length > 0 && (
        <>
          <h2 className={styles.sectionTitle}>History</h2>
          <ul className={styles.historyList}>
            {past.map((a) => (
              <li key={a.id}>
                <span>{formatDateKey(a.date)}, at {a.time} · {a.doctor}</span>
                <Badge type={a.status}>{PATIENT_STATUS[a.status]}</Badge>
              </li>
            ))}
          </ul>
        </>
      )}

      {modal && (
        <AppointmentModal
          appointment={modal.appointment || null}
          existingAppointments={upcoming}
          onClose={() => setModal(null)}
          onSaved={onSaved}
        />
      )}
      {confirmDialog}
    </div>
  );
}

// ─── Staff: all appointments with filters ────────────────────────
const PERIODS = [
  ['upcoming', 'Upcoming'],
  ['today', 'Today'],
  ['past', 'Past'],
  ['all', 'All'],
];

function StaffAppointments() {
  const { user } = useAuth();
  const { doctors, isOffline } = useData();
  const navigate = useNavigate();
  const [period, setPeriod] = useState('upcoming');
  const [doctorId, setDoctorId] = useState(user?.role === 'doctor' && user.doctorId ? String(user.doctorId) : '');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], pagination: { total: 0, totalPages: 0 } });
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // { appointment } | {}
  const [error, setError] = useState('');
  const [confirm, confirmDialog] = useConfirm();

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const { dateKey: today } = clinicNow();
    const params = new URLSearchParams({ page: String(page), limit: '25', order: period === 'past' ? 'desc' : 'asc' });
    if (period === 'upcoming') params.set('dateFrom', today);
    if (period === 'today') { params.set('dateFrom', today); params.set('dateTo', today); }
    if (period === 'past') {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 1);
      params.set('dateTo', d.toISOString().slice(0, 10));
    }
    if (doctorId) params.set('doctorId', doctorId);
    if (status) params.set('status', status);
    if (query) params.set('search', query);
    try {
      const res = await fetchWithAuth(`/api/appointments?${params}`);
      if (res.ok) setResult(await res.json());
    } finally {
      setLoading(false);
    }
  }, [page, period, doctorId, status, query]);

  useEffect(() => { load(); }, [load]);

  const setStatusOf = async (apt, newStatus) => {
    setError('');
    const res = await fetchWithAuth(`/api/appointments/${apt.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) load();
    else setError((await res.json()).error || 'The appointment could not be updated.');
  };

  const cancel = async (apt) => {
    const ok = await confirm({
      title: 'Cancel this appointment?',
      message: `${apt.patientName} · ${formatDateKey(apt.date)}, at ${apt.time} · ${apt.doctor}`,
      confirmLabel: 'Yes, cancel it',
      cancelLabel: 'No, keep it',
      danger: true,
    });
    if (ok) setStatusOf(apt, 'cancelled');
  };

  const { data, pagination } = result;
  const resetPage = (fn) => (e) => { fn(e.target.value); setPage(1); };

  return (
    <div className={styles.container}>
      {isOffline && <OfflineBanner />}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Appointments</h1>
          <p className={styles.subtitle}>{pagination.total} appointments</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className="btn btn-primary" onClick={() => setModal({})}>
            <Plus size={20} /> New appointment
          </button>
        </div>
      </div>

      <div className={styles.filterBar}>
        <div className={styles.segmented} role="tablist" aria-label="Period">
          {PERIODS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={period === k}
              className={period === k ? styles.segActive : ''} onClick={() => { setPeriod(k); setPage(1); }}>
              {l}
            </button>
          ))}
        </div>
        <select className={styles.filterSelect} value={doctorId} onChange={resetPage(setDoctorId)} aria-label="Doctor">
          <option value="">All doctors</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>Dr. {d.firstName} {d.lastName}</option>)}
        </select>
        <select className={styles.filterSelect} value={status} onChange={resetPage(setStatus)} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input className={styles.searchInput} type="search" placeholder="Search patient or phone…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Date</th><th>Time</th><th>Patient</th><th className={styles.hideSm}>Phone</th>
              <th className={styles.hideSm}>Doctor</th><th>Status</th><th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading && data.length === 0 ? (
              <tr><td colSpan={7} className={styles.muted}>Loading…</td></tr>
            ) : data.length === 0 ? (
              <tr><td colSpan={7} className={styles.muted}>No appointments.</td></tr>
            ) : data.map((a) => (
              <tr key={a.id} className={a.status === 'cancelled' ? styles.rowCancelled : ''}>
                <td>{formatDateKey(a.date)}</td>
                <td><strong>{a.time}</strong></td>
                <td><Link to={`/patient/${a.patientId}`}>{a.patientName}</Link><MedicalAlerts alerts={a.alerts} />{a.notes && <div className={styles.note}>{a.notes}</div>}</td>
                <td className={styles.hideSm}>{formatPhone(a.contact)}</td>
                <td className={styles.hideSm}>{a.doctor}</td>
                <td><Badge type={a.status}>{STATUS_LABELS[a.status]}</Badge></td>
                <td className={styles.actionsCell}><div className={styles.actions}>
                  {a.status === 'pending' && (
                    <button type="button" className={styles.actionBtn} onClick={() => setStatusOf(a, 'confirmed')} title="Confirm"><Check size={16} /></button>
                  )}
                  {a.status === 'confirmed' && isPastSlot(a.date, a.time) && (
                    <button type="button" className={styles.actionBtn} onClick={() => setStatusOf(a, 'completed')} title="Mark as completed"><Check size={16} /></button>
                  )}
                  <button type="button" className={styles.actionBtn} onClick={() => setModal({ appointment: a })} title="Edit"><Edit2 size={16} /></button>
                  <button type="button" className={styles.actionBtn} onClick={() => navigate(`/patient/${a.patientId}`)} title="Patient file"><FileText size={16} /></button>
                  {a.status !== 'cancelled' && a.status !== 'completed' && (
                    <button type="button" className={`${styles.actionBtn} ${styles.deleteBtn}`} onClick={() => cancel(a)} title="Cancel"><XCircle size={16} /></button>
                  )}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className={styles.pager}>
          <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page} of {pagination.totalPages}</span>
          <button type="button" className="btn btn-outline" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}

      {modal && <AppointmentModal appointment={modal.appointment || null} onClose={() => setModal(null)} onSaved={load} />}
      {confirmDialog}
    </div>
  );
}

function OfflineBanner() {
  return (
    <div className={styles.offline} role="status">
      <WifiOff size={18} /> No internet connection. Appointments can't be saved until you're back online.
    </div>
  );
}
