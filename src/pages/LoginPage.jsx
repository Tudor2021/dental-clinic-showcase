import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import { CLINIC } from '../config/clinic';
import { IS_DEMO, DEMO_ACCOUNTS } from '../config/demo';
import styles from './LoginPage.module.css';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  // Most patients' passwords are their CNP: show the numeric keypad on phones,
  // with a switch for passwords that contain letters.
  const [lettersKeyboard, setLettersKeyboard] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const quickLogin = async (account) => {
    setLoading(true);
    setError('');
    try {
      const user = await login(account.phone, account.password);
      navigate(user.role === 'patient' ? '/appointments' : '/today', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Introdu numărul de telefon și parola.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const user = await login(identifier.trim(), password);
      navigate(user.role === 'patient' ? '/appointments' : '/today', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <Link to="/" className={styles.logo}>
          <Shield size={28} color="#2563eb" />
          <span className={styles.brand}>DentalCare Pro</span>
        </Link>

        <h1 className={styles.title}>Autentificare</h1>
        <p className={styles.subtitle}>Intră cu numărul de telefon și parola ta (cea aleasă la înregistrare sau primită la clinică).</p>

        {IS_DEMO && (
          <div className={styles.demoBox}>
            <div className={styles.demoTitle}>Demo — intră cu un cont de test:</div>
            <div className={styles.demoGrid}>
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.role} type="button" className={styles.demoBtn} onClick={() => quickLogin(a)} disabled={loading}>
                  <strong>{a.role}</strong>
                  <span>{a.hint}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <div className={styles.error} role="alert">{error}</div>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-phone">Număr de telefon</label>
            <input
              id="login-phone"
              className={`${styles.input} ${styles.inputLarge}`}
              type="tel"
              inputMode="tel"
              autoComplete="username"
              placeholder="07xx xxx xxx"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-password">Parolă</label>
            <div className={styles.passwordRow}>
              <input
                id="login-password"
                className={`${styles.input} ${styles.inputLarge}`}
                type={showPassword ? 'text' : 'password'}
                inputMode={lettersKeyboard ? 'text' : 'numeric'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'}
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            <button type="button" className={styles.textBtn} onClick={() => setLettersKeyboard((v) => !v)}>
              {lettersKeyboard ? 'Parola mea are doar cifre' : 'Parola mea conține litere'}
            </button>
          </div>

          <button type="submit" className={`${styles.submit} ${styles.submitLarge}`} disabled={loading}>
            {loading ? 'Se verifică…' : 'Intră în cont'}
          </button>
        </form>

        <p className={styles.footer}>
          Ai uitat parola? Sună la clinică{CLINIC.phone && (
            <> la <a className={styles.link} href={`tel:${CLINIC.phone.replace(/\s/g, '')}`}>{CLINIC.phone}</a></>
          )} și ți-o resetăm.
        </p>
        <p className={styles.footer}>
          Nu ai cont? <Link to="/register" className={styles.link}>Creează unul</Link>
        </p>
      </div>
    </div>
  );
}
