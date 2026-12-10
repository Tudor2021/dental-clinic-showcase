import { Link } from 'react-router-dom';
import { CLINIC } from '../config/clinic';
import styles from './PrivacyPage.module.css';

// TEMPLATE — the clinic must review this text (ideally with its DPO / lawyer)
// and fill in the operator details before going live.
export default function PrivacyPage() {
  const contact = [CLINIC.address, CLINIC.phone, CLINIC.email].filter(Boolean).join(' · ') || '[clinic contact details]';
  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>← Back</Link>
      <h1>Privacy policy</h1>
      <p className={styles.draft}>
        Template document — the clinic must review and complete it before use.
      </p>

      <h2>Who processes your data</h2>
      <p>The data controller is {CLINIC.name}, {contact}.</p>

      <h2>What data we process</h2>
      <ul>
        <li>Identification and contact details: name, phone, email (optional), county and city.</li>
        <li>Medical data: medical history, allergies, medication, condition of the teeth, treatments, photos and X-rays.</li>
        <li>Appointments and the SMS reminders sent.</li>
      </ul>

      <h2>Why</h2>
      <p>
        To provide dental treatment, keep your medical file, manage appointments and — only with your consent — send SMS reminders.
      </p>

      <h2>Who has access</h2>
      <p>
        Only clinic staff (doctors, assistants, reception), as far as their duties require. Every change to medical data is logged (who and when). Photos and X-rays are stored privately and are not publicly accessible.
      </p>

      <h2>How long we keep the data</h2>
      <p>[Retention period for medical records, as required by law.]</p>

      <h2>Your rights</h2>
      <p>
        You have the right of access, rectification, restriction, portability and objection, and you can withdraw your SMS consent at any time. To exercise these rights, use the contact details above. You can also file a complaint with the Romanian data protection authority (ANSPDCP).
      </p>

      <h2>Cookies</h2>
      <p>
        This site only uses one strictly necessary cookie to keep you logged in. We don't use tracking or advertising cookies.
      </p>
    </div>
  );
}
