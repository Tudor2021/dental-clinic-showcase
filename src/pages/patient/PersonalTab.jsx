import { useState } from 'react';
import { Edit2, KeyRound, Eye, EyeOff } from 'lucide-react';
import PatientForm from '../../components/PatientForm';
import { emptyPatientForm, validatePatientForm, patientPayload } from '../../components/patientFormUtils';
import { fetchWithAuth } from '../../utils/fetchWithAuth';
import { formatPhone } from '../../shared/phone';
import useConfirm from '../../components/useConfirm';
import styles from './PatientFile.module.css';

const toForm = (p) => ({
  ...emptyPatientForm,
  firstName: p.firstName || '',
  lastName: p.lastName || '',
  phone: formatPhone(p.phone),
  cnp: p.cnp || '',
  birthDate: p.birthDate ? String(p.birthDate).slice(0, 10) : '',
  county: p.county || '',
  city: p.city || '',
  address: p.address || '',
  email: p.email || '',
  smsConsent: Boolean(p.smsConsent),
});

export default function PersonalTab({ patient, canEdit, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => toForm(patient));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const save = async (e) => {
    e.preventDefault();
    const errs = validatePatientForm(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setServerError('');
    try {
      const res = await fetchWithAuth(`/api/patients/${patient.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patientPayload(form)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Eroare la salvare.');
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const verify = async () => {
    if (!(await confirm({ title: 'Confirmi identitatea?', message: `Ai verificat actul de identitate: ${patient.lastName} ${patient.firstName}, CNP ${patient.cnp || '—'}?`, confirmLabel: 'Da, am verificat' }))) return;
    const res = await fetchWithAuth(`/api/patients/${patient.id}/verify`, { method: 'PUT' });
    if (res.ok) onSaved?.();
    else setServerError((await res.json()).error || 'Eroare.');
  };

  const birth = patient.birthDate ? new Date(patient.birthDate).toLocaleDateString('ro-RO', { timeZone: 'UTC' }) : '—';
  const sex = patient.sex === 'M' ? 'Masculin' : patient.sex === 'F' ? 'Feminin' : '—';

  return (
    <>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3>Date personale</h3>
          {canEdit && !editing && (
            <button type="button" className="btn btn-outline noPrint" onClick={() => { setForm(toForm(patient)); setEditing(true); }}>
              <Edit2 size={16} /> Modifică
            </button>
          )}
        </div>

        {canEdit && !patient.verifiedAt && (
          <div className={`${styles.verifyRow} noPrint`}>
            <span>
              <strong>Identitate neverificată.</strong> Contul a fost creat online; pacientul nu își vede fișa medicală
              până nu confirmați identitatea cu actul la cabinet.
            </span>
            <button type="button" className="btn btn-primary" onClick={verify}>Confirmă identitatea</button>
          </div>
        )}

        {editing ? (
          <form onSubmit={save} noValidate>
            <PatientForm form={form} setForm={setForm} errors={errors} mode="edit" />
            {serverError && <p className={styles.error} role="alert">{serverError}</p>}
            <div className={styles.actions} style={{ marginTop: '1rem' }}>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Renunță</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Salvează</button>
            </div>
          </form>
        ) : (
          <dl className={styles.infoGrid}>
            <div><dt>Nume</dt><dd>{patient.lastName} {patient.firstName}</dd></div>
            <div><dt>Telefon</dt><dd>{formatPhone(patient.phone)}</dd></div>
            <div><dt>CNP</dt><dd>{patient.cnp || '—'}</dd></div>
            <div><dt>Data nașterii</dt><dd>{birth}{patient.age !== null ? ` (${patient.age} ani)` : ''}</dd></div>
            <div><dt>Sex</dt><dd>{sex}</dd></div>
            <div><dt>Județ</dt><dd>{patient.county || '—'}</dd></div>
            <div><dt>Localitate</dt><dd>{patient.city || '—'}</dd></div>
            <div><dt>Adresă</dt><dd>{patient.address || '—'}</dd></div>
            <div><dt>Email</dt><dd>{patient.email || '—'}</dd></div>
            <div><dt>SMS reamintire</dt><dd>{patient.smsConsent ? 'Da' : 'Nu'}</dd></div>
            <div><dt>Acord date personale</dt><dd>{patient.gdprConsentAt ? new Date(patient.gdprConsentAt).toLocaleDateString('ro-RO') : 'Nu'}</dd></div>
            <div><dt>Cont online</dt><dd>{patient.hasAccount ? 'Da' : 'Nu'}</dd></div>
            <div><dt>Identitate</dt><dd>{patient.verifiedAt ? `Verificată ${new Date(patient.verifiedAt).toLocaleDateString('ro-RO')}` : 'Neverificată'}</dd></div>
          </dl>
        )}
      </section>

      {canEdit && !editing && <PasswordSection patient={patient} onSaved={onSaved} />}
      {confirmDialog}
    </>
  );
}

// Staff sets the patient's password (often the CNP) for patients who forgot
// it; creates the online account if the patient doesn't have one yet.
function PasswordSection({ patient, onSaved }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    if (password.length < 4) { setError('Parola trebuie să aibă minim 4 caractere.'); return; }
    setSaving(true); setError(''); setMessage('');
    try {
      const res = await fetchWithAuth(`/api/patients/${patient.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Eroare la salvare.');
      setMessage(data.created
        ? `Contul a fost creat. Pacientul se autentifică cu ${formatPhone(patient.phone)} și parola setată.`
        : 'Parola a fost schimbată.');
      setPassword('');
      setOpen(false);
      if (data.created) onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`${styles.section} noPrint`} style={{ marginTop: '1rem' }}>
      <div className={styles.sectionHeader}>
        <h3>Cont online</h3>
        {!open && (
          <button type="button" className="btn btn-outline" onClick={() => { setOpen(true); setMessage(''); }}>
            <KeyRound size={16} /> {patient.hasAccount ? 'Setează parolă nouă' : 'Creează cont'}
          </button>
        )}
      </div>
      <p className={styles.muted} style={{ margin: 0 }}>
        Pacientul se autentifică cu numărul de telefon {formatPhone(patient.phone)}.
        {!patient.hasAccount && ' Momentan nu are cont online.'}
      </p>
      {open && (
        <form onSubmit={save} className={styles.formGrid} style={{ marginTop: '1rem' }}>
          <label>
            Parolă nouă
            <span style={{ display: 'flex', gap: '0.4rem' }}>
              <input className="form-control" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              <button type="button" className="btn btn-outline" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ascunde parola' : 'Arată parola'}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
          <div className={styles.actions} style={{ alignItems: 'flex-end' }}>
            {patient.cnp && (
              <button type="button" className="btn btn-outline" onClick={() => setPassword(patient.cnp)}>Pune CNP-ul</button>
            )}
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Renunță</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>Salvează parola</button>
          </div>
        </form>
      )}
      {message && <p className={styles.success}>{message}</p>}
      {error && <p className={styles.error}>{error}</p>}
    </section>
  );
}
