import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, UserCheck } from 'lucide-react';
import Modal from '../components/Modal';
import PatientForm from '../components/PatientForm';
import { emptyPatientForm, validatePatientForm, patientPayload } from '../components/patientFormUtils';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { ageFromBirthDate } from '../shared/cnp';
import { formatPhone } from '../shared/phone';
import styles from './PatientsPage.module.css';

const PAGE_SIZE = 25;

export default function PatientsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], pagination: { total: 0, totalPages: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);

  // Debounce typing in the search box
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (query) params.set('search', query);
      const res = await fetchWithAuth(`/api/patients?${params}`);
      if (!res.ok) throw new Error();
      setResult(await res.json());
    } catch {
      setError('Nu am putut încărca lista de pacienți.');
    } finally {
      setLoading(false);
    }
  }, [page, query]);

  useEffect(() => { load(); }, [load]);

  const { data, pagination } = result;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1>Pacienți</h1>
          <p className={styles.muted}>{pagination.total} pacienți în evidență</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowNew(true)}>
          <Plus size={18} /> Pacient nou
        </button>
      </div>

      <div className={styles.searchBox}>
        <Search size={18} />
        <input
          type="search"
          placeholder="Caută după nume, telefon sau CNP…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Caută pacient"
          autoFocus
        />
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nume</th>
              <th>Vârstă</th>
              <th>Telefon</th>
              <th className={styles.hideSm}>CNP</th>
              <th className={styles.hideSm}>Localitate</th>
              <th className={styles.hideSm}>Cont</th>
            </tr>
          </thead>
          <tbody>
            {loading && data.length === 0 ? (
              <tr><td colSpan={6} className={styles.muted}>Se încarcă…</td></tr>
            ) : data.length === 0 ? (
              <tr><td colSpan={6} className={styles.muted}>{query ? 'Niciun pacient găsit.' : 'Nu există pacienți încă.'}</td></tr>
            ) : data.map((p) => {
              const age = ageFromBirthDate(p.birthDate);
              return (
                <tr key={p.id} onClick={() => navigate(`/patient/${p.id}`)} tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/patient/${p.id}`); }}>
                  <td>
                    <strong>{p.lastName} {p.firstName}</strong>
                    {!p.verifiedAt && <span className={styles.unverifiedTag} title="Cont creat online, identitate neverificată">neverificat</span>}
                  </td>
                  <td>{age !== null ? `${age} ani` : '—'}{age !== null && age < 18 && <span className={styles.childTag}>copil</span>}</td>
                  <td>{formatPhone(p.phone)}</td>
                  <td className={styles.hideSm}>{p.cnp || '—'}</td>
                  <td className={styles.hideSm}>{[p.city, p.county].filter(Boolean).join(', ') || '—'}</td>
                  <td className={styles.hideSm}>{p.hasAccount ? <UserCheck size={18} aria-label="Are cont" /> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className={styles.pager}>
          <button type="button" className="btn btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Înapoi</button>
          <span>Pagina {page} din {pagination.totalPages}</span>
          <button type="button" className="btn btn-outline" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Înainte</button>
        </div>
      )}

      {showNew && (
        <NewPatientModal
          onClose={() => setShowNew(false)}
          onCreated={(p) => navigate(`/patient/${p.id}`)}
        />
      )}
    </div>
  );
}

function NewPatientModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ ...emptyPatientForm, smsConsent: false });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = validatePatientForm(form, { withPassword: true });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setServerError('');
    try {
      const res = await fetchWithAuth('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patientPayload(form, { includePassword: true })),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Eroare la salvare.');
      onCreated(data);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Pacient nou" wide>
      <form onSubmit={submit} noValidate className={styles.modalForm}>
        <PatientForm form={form} setForm={setForm} errors={errors} mode="staff-create" />
        {serverError && <p className={styles.error} role="alert">{serverError}</p>}
        <div className={styles.modalActions}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Renunță</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Se salvează…' : 'Salvează pacientul'}</button>
        </div>
      </form>
    </Modal>
  );
}
