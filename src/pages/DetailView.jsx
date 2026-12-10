import { useCallback, useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import MedicalAlerts from '../components/MedicalAlerts';
import { medicalAlerts } from '../shared/medicalAlerts';
import { useAuth } from '../store/AuthContext';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { formatPhone } from '../shared/phone';
import { CLINIC } from '../config/clinic';
import PersonalTab from './patient/PersonalTab';
import MedicalHistoryTab from './patient/MedicalHistoryTab';
import TeethTab from './patient/TeethTab';
import FilesTab from './patient/FilesTab';
import AppointmentsTab from './patient/AppointmentsTab';
import styles from './patient/PatientFile.module.css';

const TABS = [
  ['personal', 'Personal details'],
  ['medical', 'Medical history'],
  ['teeth', 'Dental chart'],
  ['files', 'Photos & X-rays'],
  ['appointments', 'Appointments'],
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
      if (res.status === 404) throw new Error('Patient not found.');
      if (!res.ok) throw new Error('Could not load the patient file.');
      const data = await res.json();
      setPatient(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const backTo = isPatient ? '/appointments' : '/patients';

  if (loading) return <div className={styles.container}><p className={styles.muted}>Loading patient file…</p></div>;

  if (error || !patient) {
    return (
      <div className={styles.container}>
        <Link to={backTo} className={styles.backBtn}><ArrowLeft size={16} /> Back</Link>
        <h2>{error || 'Patient not found.'}</h2>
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
        <ArrowLeft size={16} /> {isPatient ? 'Back to appointments' : 'Back to patients'}
      </Link>

      <div className={styles.header}>
        <div>
          <h1>{patient.lastName} {patient.firstName}</h1>
          <div className={styles.meta}>
            <span>{formatPhone(patient.phone)}</span>
            {(patient.city || patient.county) && (
              <span>{[patient.city, patient.county].filter(Boolean).join(', ')}</span>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-outline noPrint" onClick={() => setPrinting(true)} disabled={printing}>
          <Printer size={16} /> {printing ? 'Preparing…' : 'Print file'}
        </button>
      </div>

      <MedicalAlerts alerts={alerts} variant="banner" />

      {locked && (
        <div className={styles.infoBanner} role="status">
          Your medical file (dental chart, history, X-rays) becomes visible once the clinic confirms your identity at your first visit. Until then you can book and view your appointments.
        </div>
      )}

      <p className={styles.printOnly}>
        {CLINIC.name} · Patient file · printed on {new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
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
