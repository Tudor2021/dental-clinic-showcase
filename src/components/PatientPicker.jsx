import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { formatPhone } from '../shared/phone';
import styles from './PatientPicker.module.css';

// Search-as-you-type patient selector (name, phone or CNP). Staff only.
export default function PatientPicker({ value, onChange, autoFocus = false }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); return undefined; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await fetchWithAuth(`/api/patients?limit=8&search=${encodeURIComponent(q)}`);
        if (res.ok && !cancelled) { setResults((await res.json()).data); setOpen(true); }
      } catch { /* ignore */ }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query]);

  if (value) {
    return (
      <div className={styles.selected}>
        <span><strong>{value.lastName} {value.firstName}</strong> · {formatPhone(value.phone)}</span>
        <button type="button" className={styles.clear} onClick={() => onChange(null)} aria-label="Schimbă pacientul"><X size={16} /></button>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.inputRow}>
        <Search size={16} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          placeholder="Caută după nume, telefon sau CNP…"
          autoFocus={autoFocus}
          aria-label="Caută pacient"
        />
      </div>
      {open && query.trim().length >= 2 && (
        <ul className={styles.results} role="listbox">
          {results.length === 0 ? (
            <li className={styles.empty}>Niciun pacient găsit.</li>
          ) : results.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onChange(p); setQuery(''); setOpen(false); }}>
                <strong>{p.lastName} {p.firstName}</strong>
                <span>{formatPhone(p.phone)}{p.cnp ? ` · ${p.cnp}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
