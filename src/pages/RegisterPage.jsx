import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import PatientForm from '../components/PatientForm';
import { emptyPatientForm, validatePatientForm, patientPayload } from '../components/patientFormUtils';
import styles from './LoginPage.module.css';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ ...emptyPatientForm });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validatePatientForm(form, { requirePassword: true, requireConsent: true });
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setServerError('');
    try {
      await register(patientPayload(form, { includePassword: true }));
      navigate('/appointments', { replace: true, state: { welcome: true } });
    } catch (err) {
      setServerError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={`${styles.card} ${styles.cardWide}`}>
        <Link to="/" className={styles.logo}>
          <Shield size={28} color="#2563eb" />
          <span className={styles.brand}>DentalCare Pro</span>
        </Link>

        <h1 className={styles.title}>Create account</h1>
        <p className={styles.subtitle}>Book appointments and view your dental file online.</p>

        {serverError && <div className={styles.error} role="alert">{serverError}</div>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <PatientForm form={form} setForm={setForm} errors={errors} mode="register" />
          <button type="submit" className={`${styles.submit} ${styles.submitLarge}`} disabled={loading}>
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className={styles.footer}>
          Already have an account? <Link to="/login" className={styles.link}>Log in</Link>
        </p>
      </div>
    </div>
  );
}
