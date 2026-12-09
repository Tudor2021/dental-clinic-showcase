import { useCallback, useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import MedicalAlerts from '../components/MedicalAlerts';
import { medicalAlerts } from '../shared/medicalAlerts';
import { useAuth } from '../store/AuthContext';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { ageFromBirthDate, isChildBirthDate } from '../shared/cnp';
import { formatPhone } from '../shared/phone';
import { CLINIC } from '../config/clinic';
import PersonalTab from './patient/PersonalTab';
import MedicalHistoryTab from './patient/MedicalHistoryTab';
import TeethTab from './patient/TeethTab';
import FilesTab from './patient/FilesTab';
import AppointmentsTab from './patient/AppointmentsTab';
import styles from './patient/PatientFile.module.css';

const TABS = [
  ['personal', 'Date personale'],
  ['medical', 'Istoric medical'],
  ['teeth', 'Odontogramă'],
  ['files', 'Poze & radiografii'],
  ['appointments', 'Programări'],
];

export default function DetailView() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isPatient = user?.role === 'patient';
  const isStaff = ['admin', 'doctor', 'assistant'].includes(user?.role);
  const canEditClinical = ['admin', 'doctor'].includes(user?.role);

  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('teeth');
  // Printing renders every section (not just the open tab), then prints.
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 900); // let the sections load
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);

  // Patients can only open their own file
  useEffect(() => {
    if (isPatient && user?.patientId && parseInt(id, 10) !== user.patientId) {
      navigate(`/patient/${user.patientId}`, { replace: true });
    }
  }, [isPatient, user, id, navigate]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchWithAuth(`/api/patients/${id}`);
      if (res.status === 404) throw new Error('Pacientul nu a fost găsit.');
      if (!res.ok) throw new Error('Nu am putut încărca fișa pacientului.');
      const data = await res.json();
      setPatient({
        ...data,
        age: ageFromBirthDate(data.birthDate),
        isChild: isChildBirthDate(data.birthDate),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const backTo = isPatient ? '/appointments' : '/patients';

  if (loading) return <div className={styles.container}><p className={styles.muted}>Se încarcă fișa pacientului…</p></div>;

  if (error || !patient) {
    return (
      <div className={styles.container}>
        <Link to={backTo} className={styles.backBtn}><ArrowLeft size={16} /> Înapoi</Link>
        <h2>{error || 'Pacientul nu a fost găsit.'}</h2>
      </div>
    );
  }

  const alerts = medicalAlerts(patient.medicalHistory);
  // Self-registered patients see medical data only after the clinic checked their ID.
  const locked = isPatient && !patient.verifiedAt;
  const MEDICAL_TABS = ['medical', 'teeth', 'files'];
  const visibleTabs = locked ? TABS.filter(([k]) => !MEDICAL_TABS.includes(k)) : TABS;
  const activeTab = locked && MEDICAL_TABS.includes(tab) ? 'appointments' : tab;

  return (
    <div className={styles.container}>
      <Link to={backTo} className={styles.backBtn}>
        <ArrowLeft size={16} /> {isPatient ? 'Înapoi la programări' : 'Înapoi la pacienți'}
      </Link>

      <div className={styles.header}>
        <div>
          <h1>{patient.lastName} {patient.firstName}</h1>
          <div className={styles.meta}>
            {patient.age !== null && <span>{patient.age} ani{patient.isChild ? ' · copil' : ''}</span>}
            <span>{formatPhone(patient.phone)}</span>
            {(patient.city || patient.county) && (
              <span>{[patient.city, patient.county].filter(Boolean).join(', ')}</span>
            )}
            {isStaff && patient.cnp && <span>CNP {patient.cnp}</span>}
          </div>
        </div>
        <button type="button" className="btn btn-outline noPrint" onClick={() => setPrinting(true)} disabled={printing}>
          <Printer size={16} /> {printing ? 'Se pregătește…' : 'Tipărește fișa'}
        </button>
      </div>

      <MedicalAlerts alerts={alerts} variant="banner" />

      {locked && (
        <div className={styles.infoBanner} role="status">
          Fișa medicală (odontograma, istoricul, radiografiile) devine vizibilă după ce clinica îți confirmă
          identitatea la prima vizită. Până atunci îți poți face și vedea programările.
        </div>
      )}

      <p className={styles.printOnly}>
        {CLINIC.name} · Fișa pacientului · tipărită la {new Date().toLocaleString('ro-RO')}
      </p>

      <div className={`${styles.tabs} noPrint`} role="tablist">
        {visibleTabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={`${styles.tab} ${activeTab === key ? styles.tabActive : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {printing ? (
        <div className={styles.printStack}>
          <PersonalTab patient={patient} canEdit={false} onSaved={load} />
          {!locked && <MedicalHistoryTab patient={patient} canEdit={false} onSaved={load} />}
          {!locked && <TeethTab patient={patient} alerts={alerts} canEdit={false} printMode />}
          {!locked && <FilesTab patient={patient} canEdit={false} />}
          <AppointmentsTab patient={patient} />
        </div>
      ) : (
        <>
          {activeTab === 'personal' && <PersonalTab patient={patient} canEdit={isStaff} onSaved={load} />}
          {activeTab === 'medical' && <MedicalHistoryTab patient={patient} canEdit={canEditClinical} onSaved={load} />}
          {activeTab === 'teeth' && <TeethTab patient={patient} alerts={alerts} canEdit={canEditClinical} currentDoctorId={user?.doctorId} />}
          {activeTab === 'files' && <FilesTab patient={patient} canEdit={canEditClinical} />}
          {activeTab === 'appointments' && <AppointmentsTab patient={patient} canBook={isStaff} />}
        </>
      )}
    </div>
  );
}
