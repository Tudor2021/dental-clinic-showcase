import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import Badge from '../../components/Badge';
import AppointmentModal from '../../components/AppointmentModal';
import { fetchWithAuth } from '../../utils/fetchWithAuth';
import { STATUS_LABELS, formatDateKey } from '../../utils/appointments';
import styles from './PatientFile.module.css';

// canBook: staff can book this patient straight from the file.
export default function AppointmentsTab({ patient, canBook = false }) {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithAuth(`/api/appointments?patientId=${patient.id}&limit=200&order=desc`);
      if (res.ok) setAppointments((await res.json()).data);
    } finally {
      setLoading(false);
    }
  }, [patient.id]);

  useEffect(() => { load(); }, [load]);

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3>Programări</h3>
        {canBook && (
          <button type="button" className="btn btn-primary noPrint" onClick={() => setShowNew(true)}>
            <Plus size={16} /> Programează
          </button>
        )}
      </div>
      {loading ? <p className={styles.muted}>Se încarcă…</p> : appointments.length === 0 ? (
        <p className={styles.muted}>Nicio programare.</p>
      ) : (
        <ul className={styles.historyList}>
          {appointments.map((a) => (
            <li key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span>
                <strong>{formatDateKey(a.date)}, ora {a.time}</strong>
                <span className={styles.muted}> · {a.doctor}</span>
                {a.notes && <div className={styles.historyNotes}>{a.notes}</div>}
              </span>
              <Badge type={a.status}>{STATUS_LABELS[a.status] || a.status}</Badge>
            </li>
          ))}
        </ul>
      )}
      {showNew && (
        <AppointmentModal
          prefill={{ patient: { id: patient.id, firstName: patient.firstName, lastName: patient.lastName, phone: patient.phone } }}
          existingAppointments={appointments}
          onClose={() => setShowNew(false)}
          onSaved={load}
        />
      )}
    </section>
  );
}
