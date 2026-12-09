import { useState } from 'react';
import { Edit2 } from 'lucide-react';
import { fetchWithAuth } from '../../utils/fetchWithAuth';
import styles from './PatientFile.module.css';

const CONDITIONS = [
  ['diabetes', 'Diabet'],
  ['hypertension', 'Hipertensiune'],
  ['heartDisease', 'Boli cardiace'],
  ['anticoagulants', 'Tratament anticoagulant'],
  ['pregnancy', 'Sarcină'],
  ['hepatitis', 'Hepatită'],
  ['hiv', 'HIV'],
  ['epilepsy', 'Epilepsie'],
  ['asthma', 'Astm'],
];

const TEXT_FIELDS = [
  ['allergies', 'Alergii', 'ex. penicilină, latex, anestezice…'],
  ['currentMedication', 'Medicație curentă', 'Medicamentele pe care le ia pacientul și dozele'],
  ['otherConditions', 'Alte afecțiuni / intervenții', ''],
  ['notes', 'Observații', ''],
];

const toForm = (h) => ({
  ...Object.fromEntries(CONDITIONS.map(([k]) => [k, Boolean(h?.[k])])),
  ...Object.fromEntries(TEXT_FIELDS.map(([k]) => [k, h?.[k] || ''])),
});

export default function MedicalHistoryTab({ patient, canEdit, onSaved }) {
  const history = patient.medicalHistory;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => toForm(history));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetchWithAuth(`/api/patients/${patient.id}/medical-history`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Eroare la salvare.');
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const active = CONDITIONS.filter(([k]) => history?.[k]);
  const conditions = CONDITIONS.filter(([k]) => !(k === 'pregnancy' && patient.sex === 'M'));

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3>Istoric medical (anamneză)</h3>
        {canEdit && !editing && (
          <button type="button" className="btn btn-outline noPrint" onClick={() => { setForm(toForm(history)); setEditing(true); }}>
            <Edit2 size={16} /> {history ? 'Modifică' : 'Completează'}
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={save} className={styles.toothBody}>
          <div>
            <div className={styles.label}>Afecțiuni</div>
            <div className={styles.checkGrid}>
              {conditions.map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className={styles.formGrid}>
            {TEXT_FIELDS.map(([key, label, placeholder]) => (
              <label key={key} className={styles.full}>
                {label}
                <textarea className={styles.textarea} value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </label>
            ))}
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Renunță</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>Salvează</button>
          </div>
        </form>
      ) : !history ? (
        <p className={styles.muted}>Istoricul medical nu a fost completat.</p>
      ) : (
        <div className={styles.toothBody}>
          <div>
            <div className={styles.label}>Afecțiuni</div>
            {active.length ? (
              <ul className={styles.conditionList}>{active.map(([k, l]) => <li key={k}>{l}</li>)}</ul>
            ) : <p className={styles.muted} style={{ margin: 0 }}>Nicio afecțiune declarată.</p>}
          </div>
          {TEXT_FIELDS.map(([key, label]) => (
            <div key={key}>
              <div className={styles.label}>{label}</div>
              <p className={styles.readOnly} style={key === 'allergies' && history.allergies ? { color: '#991b1b', fontWeight: 600 } : undefined}>
                {history[key] || <span className={styles.muted}>—</span>}
              </p>
            </div>
          ))}
          <p className={styles.muted} style={{ fontSize: '0.85rem', margin: 0 }}>
            Actualizat la {new Date(history.updatedAt).toLocaleString('ro-RO')}
          </p>
        </div>
      )}
    </section>
  );
}
