import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, Trash2, Shield, Stethoscope, UserCheck, User, CalendarOff } from 'lucide-react';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { useData } from '../store/DataStore';
import { formatPhone, isValidPhone } from '../shared/phone';
import { romanianHolidays } from '../shared/holidays';
import { clinicNow } from '../shared/schedule';
import { formatDateKey } from '../utils/appointments';
import useConfirm from '../components/useConfirm';
import styles from './AdminUsersPage.module.css';

const ROLE_META = {
  admin: { label: 'Administrator', Icon: Shield },
  doctor: { label: 'Doctor', Icon: Stethoscope },
  assistant: { label: 'Assistant / reception', Icon: UserCheck },
  patient: { label: 'Patient', Icon: User },
};

const BLANK = { firstName: '', lastName: '', phone: '', email: '', password: '', role: 'doctor', specialization: 'General dentistry' };

export default function AdminUsersPage() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Administration</h1>
      <div className={styles.layout}>
        <StaffAccounts />
        <ClosedDays />
      </div>
    </div>
  );
}

// ─── Staff accounts ──────────────────────────────────────────────
function StaffAccounts() {
  const { fetchDoctors } = useData();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    const res = await fetchWithAuth('/api/admin/users');
    if (res.ok) setUsers(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    if (!isValidPhone(form.phone)) return setError('Invalid phone number.');
    if (form.password.length < 8) return setError('Staff passwords must be at least 8 characters long.');
    setSaving(true); setError(''); setSuccess('');
    try {
      const res = await fetchWithAuth('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong.');
      setSuccess(`Account created: ${data.firstName} ${data.lastName} (${ROLE_META[data.role]?.label}). They log in with ${formatPhone(data.phone)}.`);
      setForm(BLANK);
      load();
      if (data.role === 'doctor') fetchDoctors();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (u) => {
    if (!(await confirm({ title: 'Deactivate this account?', message: `${u.firstName} ${u.lastName} will no longer be able to log in.`, confirmLabel: 'Yes, deactivate', danger: true }))) return;
    const res = await fetchWithAuth(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    if (res.ok) { load(); fetchDoctors(); }
    else setError((await res.json()).error || 'Something went wrong.');
  };

  const staff = users.filter((u) => u.role !== 'patient');
  const patientAccounts = users.length - staff.length;

  return (
    <>
      <section className={styles.card}>
        <h2 className={styles.cardTitle}><UserPlus size={18} /> New staff account</h2>
        <p className={styles.subtitle}>Patients are added from the <Link to="/patients">Patients</Link>{' '}page.</p>
        <form className={styles.form} onSubmit={submit}>
          <div className={styles.row}>
            <label className={styles.field}>Last name<input className="form-control" value={form.lastName} onChange={set('lastName')} required /></label>
            <label className={styles.field}>First name<input className="form-control" value={form.firstName} onChange={set('firstName')} required /></label>
          </div>
          <div className={styles.row}>
            <label className={styles.field}>Phone (login)<input className="form-control" type="tel" value={form.phone} onChange={set('phone')} placeholder="07xx xxx xxx" required /></label>
            <label className={styles.field}>Email (optional)<input className="form-control" type="email" value={form.email} onChange={set('email')} /></label>
          </div>
          <div className={styles.row}>
            <label className={styles.field}>
              Role
              <select className="form-control" value={form.role} onChange={set('role')}>
                <option value="doctor">Doctor</option>
                <option value="assistant">Assistant / reception</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            <label className={styles.field}>Password<input className="form-control" type="text" value={form.password} onChange={set('password')} autoComplete="new-password" required /></label>
          </div>
          {form.role === 'doctor' && (
            <label className={styles.field}>Specialization<input className="form-control" value={form.specialization} onChange={set('specialization')} /></label>
          )}
          {error && <div className={styles.error}>{error}</div>}
          {success && <div className={styles.success}>{success}</div>}
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create account'}</button>
        </form>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}><Shield size={18} /> Staff ({staff.length})</h2>
        <p className={styles.subtitle}>{patientAccounts} patients have an online account.</p>
        <ul className={styles.list}>
          {staff.map((u) => {
            const { label, Icon } = ROLE_META[u.role] || ROLE_META.patient;
            return (
              <li key={u.id} className={styles.item}>
                <span className={styles.roleIcon}><Icon size={16} /></span>
                <span className={styles.itemInfo}>
                  <strong>{u.lastName} {u.firstName}</strong>
                  <span>{label}{u.specialization ? ` · ${u.specialization}` : ''} · {formatPhone(u.phone)}</span>
                </span>
                <button type="button" className={styles.iconBtn} onClick={() => remove(u)} aria-label={`Deactivate ${u.firstName} ${u.lastName}`}>
                  <Trash2 size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {confirmDialog}
    </>
  );
}

// ─── Closed days: leave and special closures ─────────────────────
function ClosedDays() {
  const { doctors } = useData();
  const [days, setDays] = useState([]);
  const [form, setForm] = useState({ date: '', reason: '', doctorId: '' });
  const [error, setError] = useState('');
  const today = clinicNow().dateKey;

  const load = useCallback(async () => {
    const res = await fetchWithAuth(`/api/closed-days?from=${today}`);
    if (res.ok) setDays(await res.json());
  }, [today]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const res = await fetchWithAuth('/api/closed-days', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, doctorId: form.doctorId || null }),
    });
    if (res.ok) { setForm({ date: '', reason: '', doctorId: '' }); load(); }
    else setError((await res.json()).error || 'Something went wrong.');
  };

  const remove = async (d) => {
    const res = await fetchWithAuth(`/api/closed-days/${d.id}`, { method: 'DELETE' });
    if (res.ok) load();
  };

  const year = Number(today.slice(0, 4));
  const holidays = [...romanianHolidays(year), ...romanianHolidays(year + 1)].filter((h) => h.date >= today).slice(0, 6);

  return (
    <section className={`${styles.card} ${styles.wide}`}>
      <h2 className={styles.cardTitle}><CalendarOff size={18} /> Days off and leave</h2>
      <p className={styles.subtitle}>
        No appointments can be booked on these days. Public holidays are blocked automatically.
      </p>
      <form className={styles.inlineForm} onSubmit={submit}>
        <input className="form-control" type="date" value={form.date} min={today} onChange={(e) => setForm({ ...form, date: e.target.value })} required aria-label="Date" />
        <select className="form-control" value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })} aria-label="For">
          <option value="">Whole clinic</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>Dr. {d.firstName} {d.lastName}</option>)}
        </select>
        <input className="form-control" placeholder="Reason (e.g. annual leave)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required maxLength={200} />
        <button type="submit" className="btn btn-primary">Add</button>
      </form>
      {error && <div className={styles.error}>{error}</div>}

      <ul className={styles.list}>
        {days.length === 0 && <li className={styles.subtitle}>No days off scheduled.</li>}
        {days.map((d) => (
          <li key={d.id} className={styles.item}>
            <span className={styles.itemInfo}>
              <strong>{formatDateKey(d.date)}</strong>
              <span>{d.reason} · {d.doctor || 'whole clinic'}</span>
            </span>
            <button type="button" className={styles.iconBtn} onClick={() => remove(d)} aria-label="Delete"><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>

      <h3 className={styles.smallTitle}>Upcoming public holidays (automatic)</h3>
      <ul className={styles.holidays}>
        {holidays.map((h) => <li key={h.date}>{formatDateKey(h.date)} — {h.name}</li>)}
      </ul>
    </section>
  );
}
