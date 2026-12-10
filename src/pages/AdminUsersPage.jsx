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
  doctor: { label: 'Medic', Icon: Stethoscope },
  assistant: { label: 'Asistent / recepție', Icon: UserCheck },
  patient: { label: 'Pacient', Icon: User },
};

const BLANK = { firstName: '', lastName: '', phone: '', email: '', password: '', role: 'doctor', specialization: 'Stomatologie generală' };

export default function AdminUsersPage() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Administrare</h1>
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
    if (!isValidPhone(form.phone)) return setError('Număr de telefon invalid.');
    if (form.password.length < 8) return setError('Parola personalului trebuie să aibă minim 8 caractere.');
    setSaving(true); setError(''); setSuccess('');
    try {
      const res = await fetchWithAuth('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Eroare.');
      setSuccess(`Cont creat: ${data.firstName} ${data.lastName} (${ROLE_META[data.role]?.label}). Se autentifică cu ${formatPhone(data.phone)}.`);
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
    if (!(await confirm({ title: 'Dezactivezi contul?', message: `${u.firstName} ${u.lastName} nu se va mai putea autentifica.`, confirmLabel: 'Da, dezactivează', danger: true }))) return;
    const res = await fetchWithAuth(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    if (res.ok) { load(); fetchDoctors(); }
    else setError((await res.json()).error || 'Eroare.');
  };

  const staff = users.filter((u) => u.role !== 'patient');
  const patientAccounts = users.length - staff.length;

  return (
    <>
      <section className={styles.card}>
        <h2 className={styles.cardTitle}><UserPlus size={18} /> Cont nou pentru personal</h2>
        <p className={styles.subtitle}>Pacienții se adaugă din pagina <Link to="/patients">Pacienți</Link>.</p>
        <form className={styles.form} onSubmit={submit}>
          <div className={styles.row}>
            <label className={styles.field}>Nume<input className="form-control" value={form.lastName} onChange={set('lastName')} required /></label>
            <label className={styles.field}>Prenume<input className="form-control" value={form.firstName} onChange={set('firstName')} required /></label>
          </div>
          <div className={styles.row}>
            <label className={styles.field}>Telefon (login)<input className="form-control" type="tel" value={form.phone} onChange={set('phone')} placeholder="07xx xxx xxx" required /></label>
            <label className={styles.field}>Email (opțional)<input className="form-control" type="email" value={form.email} onChange={set('email')} /></label>
          </div>
          <div className={styles.row}>
            <label className={styles.field}>
              Rol
              <select className="form-control" value={form.role} onChange={set('role')}>
                <option value="doctor">Medic</option>
                <option value="assistant">Asistent / recepție</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            <label className={styles.field}>Parolă<input className="form-control" type="text" value={form.password} onChange={set('password')} autoComplete="new-password" required /></label>
          </div>
          {form.role === 'doctor' && (
            <label className={styles.field}>Specializare<input className="form-control" value={form.specialization} onChange={set('specialization')} /></label>
          )}
          {error && <div className={styles.error}>{error}</div>}
          {success && <div className={styles.success}>{success}</div>}
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Se creează…' : 'Creează contul'}</button>
        </form>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}><Shield size={18} /> Personal ({staff.length})</h2>
        <p className={styles.subtitle}>{patientAccounts} pacienți au cont online.</p>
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
                <button type="button" className={styles.iconBtn} onClick={() => remove(u)} aria-label={`Dezactivează ${u.firstName} ${u.lastName}`}>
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
    else setError((await res.json()).error || 'Eroare.');
  };

  const remove = async (d) => {
    const res = await fetchWithAuth(`/api/closed-days/${d.id}`, { method: 'DELETE' });
    if (res.ok) load();
  };

  const year = Number(today.slice(0, 4));
  const holidays = [...romanianHolidays(year), ...romanianHolidays(year + 1)].filter((h) => h.date >= today).slice(0, 6);

  return (
    <section className={`${styles.card} ${styles.wide}`}>
      <h2 className={styles.cardTitle}><CalendarOff size={18} /> Zile libere și concedii</h2>
      <p className={styles.subtitle}>
        În aceste zile nu se pot face programări. Sărbătorile legale sunt blocate automat.
      </p>
      <form className={styles.inlineForm} onSubmit={submit}>
        <input className="form-control" type="date" value={form.date} min={today} onChange={(e) => setForm({ ...form, date: e.target.value })} required aria-label="Data" />
        <select className="form-control" value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })} aria-label="Pentru">
          <option value="">Toată clinica</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>Dr. {d.firstName} {d.lastName}</option>)}
        </select>
        <input className="form-control" placeholder="Motiv (ex. concediu)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required maxLength={200} />
        <button type="submit" className="btn btn-primary">Adaugă</button>
      </form>
      {error && <div className={styles.error}>{error}</div>}

      <ul className={styles.list}>
        {days.length === 0 && <li className={styles.subtitle}>Nicio zi liberă programată.</li>}
        {days.map((d) => (
          <li key={d.id} className={styles.item}>
            <span className={styles.itemInfo}>
              <strong>{formatDateKey(d.date)}</strong>
              <span>{d.reason} · {d.doctor || 'toată clinica'}</span>
            </span>
            <button type="button" className={styles.iconBtn} onClick={() => remove(d)} aria-label="Șterge"><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>

      <h3 className={styles.smallTitle}>Următoarele sărbători legale (automat)</h3>
      <ul className={styles.holidays}>
        {holidays.map((h) => <li key={h.date}>{formatDateKey(h.date)} — {h.name}</li>)}
      </ul>
    </section>
  );
}
