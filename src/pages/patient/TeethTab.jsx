import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Plus, Check, Paintbrush, X } from 'lucide-react';
import Odontogram from '../../components/Odontogram';
import Modal from '../../components/Modal';
import MedicalAlerts from '../../components/MedicalAlerts';
import { fetchWithAuth } from '../../utils/fetchWithAuth';
import { useData } from '../../store/DataStore';
import { TOOTH_STATUSES, toothName } from '../../shared/fdi';
import styles from './PatientFile.module.css';

const today = () => new Date().toISOString().slice(0, 10);

// Procedure text → the tooth status it usually leads to (pre-selected, editable).
const STATUS_HINTS = [
  [/extrac/i, 'MISSING'],
  [/implant/i, 'IMPLANT'],
  [/coroan/i, 'CROWN'],
  [/punte/i, 'BRIDGE'],
  [/canal|endodon|devital/i, 'ROOT_CANAL'],
  [/obtura|plomb|compozit|ionomer|amalgam/i, 'FILLED'],
];
const suggestStatus = (procedure) => STATUS_HINTS.find(([re]) => re.test(procedure))?.[1] ?? '';

const putTooth = async (patientId, toothNumber, body) => {
  const res = await fetchWithAuth(`/api/teeth/patient/${patientId}/tooth/${toothNumber}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Eroare la salvare.');
  return data;
};

export default function TeethTab({ patient, alerts = [], canEdit, currentDoctorId, printMode = false }) {
  const { doctors } = useData();
  const [records, setRecords] = useState([]);
  const [mode, setMode] = useState(printMode ? 'both' : patient.isChild ? 'child' : 'adult');
  const [selected, setSelected] = useState(null);
  const [brush, setBrush] = useState(''); // quick-marking status, '' = off
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetchWithAuth(`/api/teeth/patient/${patient.id}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!cancelled) setRecords(data);
      } catch {
        if (!cancelled) setError('Nu am putut încărca odontograma.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [patient.id]);

  const statusByTooth = useMemo(
    () => Object.fromEntries(records.map((r) => [r.toothNumber, r.status])),
    [records],
  );
  const selectedRecord = records.find((r) => r.toothNumber === selected) || null;

  const upsertLocal = (record) =>
    setRecords((prev) => {
      const rest = prev.filter((r) => r.toothNumber !== record.toothNumber);
      return [...rest, record].sort((a, b) => a.toothNumber - b.toothNumber);
    });

  // Quick marking: each click saves the chosen status right away (no modal).
  const onToothClick = async (n) => {
    if (!brush) return setSelected(n);
    const previous = statusByTooth[n] || 'HEALTHY';
    const old = records.find((r) => r.toothNumber === n);
    upsertLocal({ ...(old || { toothNumber: n, history: [] }), status: brush }); // optimistic
    setError('');
    try {
      upsertLocal(await putTooth(patient.id, n, { status: brush }));
    } catch (e) {
      upsertLocal({ ...(old || { toothNumber: n, history: [] }), status: previous });
      setError(`Dintele ${n}: ${e.message}`);
    }
  };

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3>Odontogramă</h3>
        <div className={styles.segmented} role="tablist" aria-label="Tip dentiție">
          {[['adult', 'Adult'], ['child', 'Copil'], ['both', 'Ambele']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={mode === key}
              className={mode === key ? styles.segActive : ''} onClick={() => setMode(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {canEdit && (
        <div className={`${styles.brushBar} noPrint`}>
          <span className={styles.label} style={{ margin: 0 }}><Paintbrush size={16} /> Marcare rapidă:</span>
          <div className={styles.brushOptions}>
            {Object.entries(TOOTH_STATUSES).map(([key, st]) => (
              <button key={key} type="button"
                className={`${styles.brushBtn} ${brush === key ? styles.brushActive : ''}`}
                onClick={() => setBrush(brush === key ? '' : key)} aria-pressed={brush === key}>
                <span className={styles.swatch} style={{ background: st.bg, borderColor: st.border }} />
                {st.label}
              </button>
            ))}
          </div>
          {brush && (
            <span className={styles.brushHint}>
              Apasă pe dinți ca să-i marchezi „{TOOTH_STATUSES[brush].label}”. Se salvează imediat.
              <button type="button" className="btn btn-outline" onClick={() => setBrush('')}><X size={14} /> Gata</button>
            </span>
          )}
        </div>
      )}

      {error && <p className={styles.error}>{error}</p>}
      {loading ? (
        <p className={styles.muted}>Se încarcă…</p>
      ) : (
        <Odontogram mode={mode} statusByTooth={statusByTooth} selected={brush ? null : selected} onSelect={onToothClick} />
      )}

      {printMode && records.some((r) => r.history?.length || r.notes) && (
        <div className={styles.printTreatments}>
          <h4 className={styles.subheading}>Tratamente și observații pe dinți</h4>
          <ul className={styles.historyList}>
            {records.filter((r) => r.history?.length || r.notes).map((r) => (
              <li key={r.toothNumber}>
                <strong>{r.toothNumber}</strong> · {TOOTH_STATUSES[r.status]?.label}
                {r.notes && <> — {r.notes}</>}
                {r.history?.map((h) => (
                  <div key={h.id} className={styles.historyNotes}>
                    {new Date(h.date).toLocaleDateString('ro-RO', { timeZone: 'UTC' })}: {h.procedure}{h.doctor && ` (Dr. ${h.doctor.lastName})`}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {selected && !brush && (
        <ToothModal
          key={selected}
          patientId={patient.id}
          toothNumber={selected}
          record={selectedRecord}
          alerts={alerts}
          canEdit={canEdit}
          doctors={doctors}
          currentDoctorId={currentDoctorId}
          onClose={() => setSelected(null)}
          onSaved={upsertLocal}
        />
      )}
    </section>
  );
}

function ToothModal({ patientId, toothNumber, record, alerts, canEdit, doctors, currentDoctorId, onClose, onSaved }) {
  const [status, setStatus] = useState(record?.status || 'HEALTHY');
  const [notes, setNotes] = useState(record?.notes || '');
  const savedNotes = useRef(record?.notes || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [treatment, setTreatment] = useState({
    procedure: '', date: today(), notes: '', doctorId: currentDoctorId ? String(currentDoctorId) : '', status: '',
  });

  const history = record?.history || [];
  const s = TOOTH_STATUSES[status] || TOOTH_STATUSES.HEALTHY;

  // Status is saved on click.
  const chooseStatus = async (key) => {
    const previous = status;
    setStatus(key); setError(''); setMessage('');
    try {
      onSaved(await putTooth(patientId, toothNumber, { status: key }));
      setMessage(`Salvat: ${TOOTH_STATUSES[key].label}`);
    } catch (e) {
      setStatus(previous);
      setError(e.message);
    }
  };

  const saveNotes = async () => {
    if (notes === savedNotes.current) return true;
    try {
      onSaved(await putTooth(patientId, toothNumber, { notes }));
      savedNotes.current = notes;
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  // Closing (X, Esc, backdrop) saves pending notes instead of dropping them.
  const close = async () => {
    if (canEdit && !(await saveNotes())) return;
    onClose();
  };

  const addTreatment = async (e) => {
    e.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const res = await fetchWithAuth(`/api/teeth/patient/${patientId}/tooth/${toothNumber}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...treatment, status: treatment.status || undefined }),
      });
      const entry = await res.json();
      if (!res.ok) throw new Error(entry.error || 'Eroare la salvare.');
      const newStatus = treatment.status || status;
      const base = record || { toothNumber, notes: notes || null, history: [] };
      onSaved({ ...base, id: entry.toothRecordId, status: newStatus, history: [entry, ...(base.history || [])] });
      setStatus(newStatus);
      setTreatment((t) => ({ ...t, procedure: '', notes: '', status: '' }));
      setShowAdd(false);
      setMessage(treatment.status ? `Tratament adăugat, dinte marcat „${TOOTH_STATUSES[newStatus].label}”.` : 'Tratament adăugat.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      title={
        <span className={styles.toothTitle}>
          <span className={styles.toothBadge} style={{ background: s.bg, color: s.fg, borderColor: s.border }}>{toothNumber}</span>
          <span>
            <span className={styles.toothName}>{toothName(toothNumber)}</span>
            <small className={styles.muted}>{s.label}</small>
          </span>
        </span>
      }
    >
      <div className={styles.toothBody}>
        <MedicalAlerts alerts={alerts} variant="banner" />
        <div>
          <div className={styles.label}>Stare {canEdit && <span className={styles.muted} style={{ fontWeight: 400 }}>(se salvează la click)</span>}</div>
          {canEdit ? (
            <div className={styles.statusGrid}>
              {Object.entries(TOOTH_STATUSES).map(([key, st]) => (
                <button key={key} type="button"
                  className={`${styles.statusBtn} ${status === key ? styles.statusActive : ''}`}
                  onClick={() => chooseStatus(key)} aria-pressed={status === key}>
                  <span className={styles.swatch} style={{ background: st.bg, borderColor: st.border }} />
                  {st.label}
                  {status === key && <Check size={14} style={{ marginLeft: 'auto' }} />}
                </button>
              ))}
            </div>
          ) : (
            <p>{s.label}</p>
          )}
        </div>

        <div>
          <label className={styles.label} htmlFor="tooth-notes">Notițe medic</label>
          {canEdit ? (
            <>
              <textarea id="tooth-notes" className={styles.textarea} maxLength={500} value={notes}
                onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes}
                placeholder="Observații despre acest dinte… (se salvează automat)" />
              <span className={styles.counter}>{notes.length} / 500</span>
            </>
          ) : (
            <p className={styles.readOnly}>{notes || <em className={styles.muted}>Nu există notițe.</em>}</p>
          )}
        </div>

        <div>
          <div className={styles.label}><FileText size={16} /> Istoric tratamente</div>
          {history.length === 0 ? (
            <p className={styles.muted}>Niciun tratament înregistrat.</p>
          ) : (
            <ul className={styles.historyList}>
              {history.map((h) => (
                <li key={h.id}>
                  <strong>{h.procedure}</strong>
                  <span className={styles.muted}>
                    {' '}· {new Date(h.date).toLocaleDateString('ro-RO', { timeZone: 'UTC' })}
                    {h.doctor && ` · Dr. ${h.doctor.lastName}`}
                  </span>
                  {h.notes && <div className={styles.historyNotes}>{h.notes}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {canEdit && !showAdd && (
          <button type="button" className="btn btn-outline" onClick={() => setShowAdd(true)}>
            <Plus size={16} /> Adaugă tratament
          </button>
        )}

        {canEdit && showAdd && (
          <form className={styles.formGrid} onSubmit={addTreatment}>
            <label>
              Procedură
              <input className="form-control" required maxLength={200} value={treatment.procedure}
                onChange={(e) => {
                  const procedure = e.target.value;
                  setTreatment((t) => ({ ...t, procedure, status: suggestStatus(procedure) || t.status }));
                }}
                placeholder="ex. Obturație compozit" />
            </label>
            <label>
              Data
              <input type="date" className="form-control" required value={treatment.date}
                onChange={(e) => setTreatment({ ...treatment, date: e.target.value })} />
            </label>
            <label>
              Medic
              <select className="form-control" required value={treatment.doctorId}
                onChange={(e) => setTreatment({ ...treatment, doctorId: e.target.value })}>
                <option value="">Alege medicul…</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>Dr. {d.firstName} {d.lastName}</option>)}
              </select>
            </label>
            <label>
              Starea dintelui după tratament
              <select className="form-control" value={treatment.status}
                onChange={(e) => setTreatment({ ...treatment, status: e.target.value })}>
                <option value="">Neschimbată ({s.label})</option>
                {Object.entries(TOOTH_STATUSES).map(([k, st]) => <option key={k} value={k}>{st.label}</option>)}
              </select>
            </label>
            <label className={styles.full}>
              Observații
              <textarea className={styles.textarea} value={treatment.notes}
                onChange={(e) => setTreatment({ ...treatment, notes: e.target.value })} />
            </label>
            <div className={`${styles.actions} ${styles.full}`}>
              <button type="button" className="btn btn-outline" onClick={() => setShowAdd(false)}>Renunță</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Salvează tratamentul</button>
            </div>
          </form>
        )}

        {message && <p className={styles.success} role="status">{message}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
