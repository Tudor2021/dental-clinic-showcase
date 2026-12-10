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
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const verify = async () => {
    if (!(await confirm({ title: 'Confirm identity?', message: `Have you checked in person that ${patient.lastName} ${patient.firstName} is the account holder (phone ${formatPhone(patient.phone)})?`, confirmLabel: 'Yes, I checked' }))) return;
    const res = await fetchWithAuth(`/api/patients/${patient.id}/verify`, { method: 'PUT' });
    if (res.ok) onSaved?.();
    else setServerError((await res.json()).error || 'Something went wrong.');
  };


  return (
    <>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h3>Personal details</h3>
          {canEdit && !editing && (
            <button type="button" className="btn btn-outline noPrint" onClick={() => { setForm(toForm(patient)); setEditing(true); }}>
              <Edit2 size={16} /> Edit
            </button>
          )}
        </div>

        {canEdit && !patient.verifiedAt && (
          <div className={`${styles.verifyRow} noPrint`}>
            <span>
              <strong>Identity not verified.</strong> This account was created online; the patient can't see their medical file until you check their ID at the clinic.
            </span>
            <button type="button" className="btn btn-primary" onClick={verify}>Confirm identity</button>
          </div>
        )}

        {editing ? (
          <form onSubmit={save} noValidate>
            <PatientForm form={form} setForm={setForm} errors={errors} mode="edit" />
            {serverError && <p className={styles.error} role="alert">{serverError}</p>}
            <div className={styles.actions} style={{ marginTop: '1rem' }}>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Save</button>
            </div>
          </form>
        ) : (
          <dl className={styles.infoGrid}>
            <div><dt>Name</dt><dd>{patient.lastName} {patient.firstName}</dd></div>
            <div><dt>Phone</dt><dd>{formatPhone(patient.phone)}</dd></div>
            <div><dt>County</dt><dd>{patient.county || '—'}</dd></div>
            <div><dt>City</dt><dd>{patient.city || '—'}</dd></div>
            <div><dt>Address</dt><dd>{patient.address || '—'}</dd></div>
            <div><dt>Email</dt><dd>{patient.email || '—'}</dd></div>
            <div><dt>SMS reminders</dt><dd>{patient.smsConsent ? 'Yes' : 'No'}</dd></div>
            <div><dt>Data processing consent</dt><dd>{patient.gdprConsentAt ? new Date(patient.gdprConsentAt).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : 'No'}</dd></div>
            <div><dt>Online account</dt><dd>{patient.hasAccount ? 'Yes' : 'No'}</dd></div>
            <div><dt>Identity</dt><dd>{patient.verifiedAt ? `Verified on ${new Date(patient.verifiedAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}` : 'Not verified'}</dd></div>
          </dl>
        )}
      </section>

      {canEdit && !editing && <PasswordSection patient={patient} onSaved={onSaved} />}
      {confirmDialog}
    </>
  );
}

// Staff sets a new (possibly digits-only) password for patients who forgot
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
    if (password.length < 4) { setError('The password must be at least 4 characters long.'); return; }
    setSaving(true); setError(''); setMessage('');
    try {
      const res = await fetchWithAuth(`/api/patients/${patient.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      setMessage(data.created
        ? `Account created. The patient logs in with ${formatPhone(patient.phone)} and the password you set.`
        : 'The password has been changed.');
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
        <h3>Online account</h3>
        {!open && (
          <button type="button" className="btn btn-outline" onClick={() => { setOpen(true); setMessage(''); }}>
            <KeyRound size={16} /> {patient.hasAccount ? 'Set a new password' : 'Create account'}
          </button>
        )}
      </div>
      <p className={styles.muted} style={{ margin: 0 }}>
        The patient logs in with the phone number {formatPhone(patient.phone)}.
        {!patient.hasAccount && " They don't have an online account yet."}
      </p>
      {open && (
        <form onSubmit={save} className={styles.formGrid} style={{ marginTop: '1rem' }}>
          <label>
            New password
            <span style={{ display: 'flex', gap: '0.4rem' }}>
              <input className="form-control" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              <button type="button" className="btn btn-outline" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
          <div className={styles.actions} style={{ alignItems: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>Save password</button>
          </div>
        </form>
      )}
      {message && <p className={styles.success}>{message}</p>}
      {error && <p className={styles.error}>{error}</p>}
    </section>
  );
}
