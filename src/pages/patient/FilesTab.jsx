import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Link2, Trash2, FileText, ExternalLink } from 'lucide-react';
import { fetchWithAuth } from '../../utils/fetchWithAuth';
import { isValidFdi } from '../../shared/fdi';
import useConfirm from '../../components/useConfirm';
import styles from './PatientFile.module.css';

const KINDS = [
  ['PHOTO_BEFORE', 'Before photos'],
  ['PHOTO_AFTER', 'After photos'],
  ['XRAY', 'X-rays'],
  ['OTHER', 'Other documents'],
];
const KIND_LABEL = Object.fromEntries(KINDS);

const today = () => new Date().toISOString().slice(0, 10);

export default function FilesTab({ patient, canEdit }) {
  const [files, setFiles] = useState([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [confirm, confirmDialog] = useConfirm();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchWithAuth(`/api/patients/${patient.id}/files`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!cancelled) { setFiles(data.files); setUploadsEnabled(data.uploadsEnabled); }
      } catch {
        if (!cancelled) setError('Could not load the files.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [patient.id]);

  const byKind = useMemo(() => {
    const g = {};
    for (const f of files) (g[f.kind] ||= []).push(f);
    return g;
  }, [files]);

  const remove = async (file) => {
    if (!(await confirm({ title: 'Hide this file?', message: 'It will no longer appear in the patient file, but stays in the archive.', confirmLabel: 'Yes, hide it', danger: true }))) return;
    const res = await fetchWithAuth(`/api/files/${file.id}`, { method: 'DELETE' });
    if (res.ok) setFiles((fs) => fs.filter((f) => f.id !== file.id));
  };

  const before = byKind.PHOTO_BEFORE?.[0];
  const after = byKind.PHOTO_AFTER?.[0];

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3>Photos, X-rays and CT scans</h3>
      </div>

      {canEdit && (
        <UploadForm
          patientId={patient.id}
          uploadsEnabled={uploadsEnabled}
          onAdded={(f) => setFiles((fs) => [f, ...fs])}
        />
      )}

      {loading ? <p className={styles.muted}>Loading…</p> : error ? <p className={styles.error}>{error}</p> : (
        <>
          {before && after && (
            <>
              <h4 className={styles.subheading}>Before / after</h4>
              <div className={styles.compare}>
                <figure><img src={before.url} alt="Before treatment" onClick={() => setLightbox(before)} /><figcaption>Before</figcaption></figure>
                <figure><img src={after.url} alt="After treatment" onClick={() => setLightbox(after)} /><figcaption>After</figcaption></figure>
              </div>
            </>
          )}

          {KINDS.map(([kind, label]) => byKind[kind]?.length ? (
            <div key={kind}>
              <h4 className={styles.subheading}>{label}</h4>
              <div className={styles.gallery}>
                {byKind[kind].map((f) => (
                  <div key={f.id} className={styles.fileCard}>
                    {f.format === 'pdf' ? (
                      <a href={f.url} target="_blank" rel="noreferrer">
                        <img src={f.thumbnailUrl} alt={f.caption || 'PDF document'} />
                      </a>
                    ) : (
                      <img src={f.thumbnailUrl || f.url} alt={f.caption || label} onClick={() => setLightbox(f)} loading="lazy" />
                    )}
                    <div className={styles.fileMeta}>
                      <span>
                        {f.format === 'pdf' && <FileText size={12} />} {f.caption || KIND_LABEL[f.kind]}
                        {f.toothNumber ? ` · tooth ${f.toothNumber}` : ''}
                        <br /><span className={styles.muted}>{f.takenAt ? new Date(f.takenAt).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' }) : ''}</span>
                      </span>
                      {canEdit && (
                        <button type="button" className={styles.iconBtn} onClick={() => remove(f)} aria-label="Hide file"><Trash2 size={16} /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null)}

          {byKind.CT_LINK?.length ? (
            <div>
              <h4 className={styles.subheading}>CT links</h4>
              <ul className={styles.linkList}>
                {byKind.CT_LINK.map((f) => (
                  <li key={f.id}>
                    <a href={f.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> {f.caption || f.url}</a>
                    {canEdit && <button type="button" className={styles.iconBtn} onClick={() => remove(f)} aria-label="Hide link"><Trash2 size={16} /></button>}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {files.length === 0 && <p className={styles.muted}>No photos, X-rays or CT links.</p>}
        </>
      )}

      {confirmDialog}
      {lightbox && (
        <div className={styles.lightbox} onClick={() => setLightbox(null)} role="dialog" aria-label="Enlarged image">
          <img src={lightbox.url} alt={lightbox.caption || ''} />
        </div>
      )}
    </section>
  );
}

function UploadForm({ patientId, uploadsEnabled, onAdded }) {
  const inputRef = useRef(null);
  const [kind, setKind] = useState('XRAY');
  const [caption, setCaption] = useState('');
  const [toothNumber, setToothNumber] = useState('');
  const [takenAt, setTakenAt] = useState(today());
  const [ctUrl, setCtUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const meta = () => {
    const n = toothNumber ? Number(toothNumber) : null;
    if (n && !isValidFdi(n)) throw new Error('Invalid tooth number (e.g. 36, 75).');
    return { caption, takenAt, ...(n ? { toothNumber: String(n) } : {}) };
  };

  const uploadFile = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      for (const [k, v] of Object.entries(meta())) if (v) fd.append(k, v);
      const res = await fetchWithAuth(`/api/patients/${patientId}/files`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      onAdded(data);
      setCaption('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const addLink = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await fetchWithAuth(`/api/patients/${patientId}/links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ctUrl.trim(), ...meta() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      onAdded(data);
      setCtUrl('');
      setCaption('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="noPrint" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', marginBottom: '1rem' }}>
      <div className={styles.formGrid}>
        <label>
          Type
          <select className="form-control" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>
          Description (optional)
          <input className="form-control" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={255} />
        </label>
        <label>
          Tooth (optional)
          <input className="form-control" inputMode="numeric" value={toothNumber} onChange={(e) => setToothNumber(e.target.value)} placeholder="e.g. 36" />
        </label>
        <label>
          Date
          <input className="form-control" type="date" value={takenAt} onChange={(e) => setTakenAt(e.target.value)} />
        </label>
      </div>

      {uploadsEnabled ? (
        <div
          className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); uploadFile(e.dataTransfer.files?.[0]); }}
        >
          <p style={{ margin: '0 0 0.6rem' }}>Drop a photo or a PDF here (max. 15 MB)</p>
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={busy}>
            <Upload size={16} /> {busy ? 'Loading…' : 'Choose a file / take a photo'}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,application/pdf"
            hidden
            onChange={(e) => uploadFile(e.target.files?.[0])}
          />
        </div>
      ) : (
        <p className={styles.muted} style={{ margin: 0 }}>
          Photo upload is not configured on this server yet (Cloudinary). CT links work.
        </p>
      )}

      <form onSubmit={addLink} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input
          className="form-control"
          style={{ flex: '1 1 260px', width: 'auto' }}
          type="url"
          placeholder="CT link (https://…)"
          value={ctUrl}
          onChange={(e) => setCtUrl(e.target.value)}
        />
        <button type="submit" className="btn btn-outline" disabled={busy || !ctUrl.trim()}>
          <Link2 size={16} /> Add CT link
        </button>
      </form>

      {error && <p className={styles.error} role="alert" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}
