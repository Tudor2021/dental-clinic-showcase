import { useState } from 'react';
import Modal from './Modal';
import SlotPicker from './SlotPicker';
import PatientPicker from './PatientPicker';
import { useAuth } from '../store/AuthContext';
import { useData } from '../store/DataStore';
import { fetchWithAuth } from '../utils/fetchWithAuth';
import { STATUS_LABELS, formatDateKey } from '../utils/appointments';
import styles from './AppointmentModal.module.css';

/**
 * Create or edit an appointment.
 *  - appointment: existing appointment (edit / patient "Reschedule") or null (new)
 *  - prefill: { doctorId, date, time, patient } for a new one (e.g. clicked slot)
 *  - existingAppointments: the patient's other active appointments (same-day warning)
 */
export default function AppointmentModal({ appointment = null, prefill = {}, existingAppointments = [], onClose, onSaved }) {
  const { user } = useAuth();
  const { doctors } = useData();
  const isPatient = user?.role === 'patient';
  const editing = Boolean(appointment);

  const [patient, setPatient] = useState(
    appointment
      ? { id: appointment.patientId, lastName: appointment.patientName, firstName: '', phone: appointment.contact }
      : prefill.patient || null,
  );
  const [doctorId, setDoctorId] = useState(
    String(appointment?.doctorId || prefill.doctorId || (user?.role === 'doctor' ? user.doctorId : '') || ''),
  );
  const [slot, setSlot] = useState({ date: appointment?.date || prefill.date || '', time: appointment?.time || prefill.time || '' });
  const [status, setStatus] = useState(appointment?.status || 'confirmed');
  const [notes, setNotes] = useState(appointment?.notes || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const sameDay = slot.date
    ? existingAppointments.filter((a) => a.id !== appointment?.id && a.date === slot.date && !['cancelled', 'completed'].includes(a.status))
    : [];

  const submit = async (e) => {
    e.preventDefault();
    if (!isPatient && !patient) return setError('Choose a patient.');
    if (!doctorId) return setError('Choose a doctor.');
    if (!slot.date || !slot.time) return setError('Choose a day and time.');

    setSaving(true);
    setError('');
    try {
      const body = { doctorId: doctorId === 'any' ? 'any' : Number(doctorId), date: slot.date, time: slot.time, notes };
      if (!isPatient) { body.patientId = patient.id; body.status = status; }
      const res = await fetchWithAuth(editing ? `/api/appointments/${appointment.id}` : '/api/appointments', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'The appointment could not be saved.');
      onSaved?.(data, { moved: editing });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const title = editing ? (isPatient ? 'Reschedule appointment' : 'Edit appointment') : 'New appointment';

  return (
    <Modal isOpen onClose={onClose} title={title} wide>
      <form onSubmit={submit} className={styles.form}>
        {!isPatient && (
          <div className={styles.group}>
            <label>Patient</label>
            <PatientPicker value={patient} onChange={setPatient} autoFocus={!patient} />
          </div>
        )}

        <div className={styles.row}>
          <div className={styles.group}>
            <label htmlFor="apt-doctor">Doctor</label>
            <select
              id="apt-doctor"
              className="form-control"
              value={doctorId}
              onChange={(e) => { setDoctorId(e.target.value); setSlot({ date: '', time: '' }); }}
            >
              <option value="">Choose a doctor…</option>
              {!editing && doctors.length > 1 && <option value="any">Any doctor — first one available</option>}
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>Dr. {d.firstName} {d.lastName} — {d.specialization}</option>
              ))}
            </select>
          </div>
          {!isPatient && (
            <div className={styles.group}>
              <label htmlFor="apt-status">Status</label>
              <select id="apt-status" className="form-control" value={status} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
          )}
        </div>

        <div className={styles.group}>
          <label>Day and time</label>
          <SlotPicker
            doctorId={doctorId}
            value={slot}
            onChange={setSlot}
            ownSlot={editing && String(appointment.doctorId) === doctorId ? { date: appointment.date, time: appointment.time } : null}
          />
        </div>

        <div className={styles.group}>
          <label htmlFor="apt-notes">{isPatient ? 'Reason for your visit (optional)' : 'Notes (optional)'}</label>
          <textarea id="apt-notes" className="form-control" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000}
            placeholder={isPatient ? 'e.g. toothache, lower right' : ''} />
        </div>

        {sameDay.length > 0 && (
          <p className={styles.warning} role="status">
            {isPatient ? 'You already have' : 'The patient already has'} an appointment on this day, at {sameDay.map((a) => a.time).join(', ')}.
            {isPatient && !editing && ' If you only want to change the time, use “Reschedule” on the existing appointment.'}
          </p>
        )}

        <div className={styles.footer}>
          {slot.date && slot.time && (
            <p className={styles.summary}>
              {formatDateKey(slot.date)}, at <strong>{slot.time}</strong>
              {doctorId === 'any' && ' · with the first available doctor'}
              {isPatient && ' — the clinic will confirm your appointment.'}
            </p>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <button type="button" className="btn btn-outline" onClick={onClose}>Go back</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save' : 'Book'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
