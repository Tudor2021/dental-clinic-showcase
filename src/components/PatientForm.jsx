import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { parseCnp, ageFromBirthDate } from '../shared/cnp';
import { COUNTIES, COUNTY_SEATS } from '../shared/counties';
import styles from './PatientForm.module.css';

/**
 * Patient fields used by the register page, the staff "new patient" form
 * and the edit form in the patient file.
 *  - mode: 'register' | 'staff-create' | 'edit'
 */
export default function PatientForm({ form, setForm, errors = {}, mode = 'staff-create' }) {
  const uid = useId();
  const [showPassword, setShowPassword] = useState(mode === 'staff-create');
  const set = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [field]: value }));
  };

  const parsed = form.cnp.trim() ? parseCnp(form.cnp) : null;
  const age = parsed ? ageFromBirthDate(parsed.birthDate) : null;
  const withPassword = mode !== 'edit';
  const id = (name) => `${uid}-${name}`;

  const field = (name, label, input, hint) => (
    <div className={styles.field}>
      <label htmlFor={id(name)}>{label}</label>
      {input}
      {errors[name] ? <span className={styles.error}>{errors[name]}</span> : hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  );

  return (
    <div className={styles.grid}>
      {field('lastName', 'Nume', <input id={id('lastName')} className="form-control" value={form.lastName} onChange={set('lastName')} autoComplete="family-name" />)}
      {field('firstName', 'Prenume', <input id={id('firstName')} className="form-control" value={form.firstName} onChange={set('firstName')} autoComplete="given-name" />)}

      {field('phone', 'Telefon', (
        <input id={id('phone')} className="form-control" type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="07xx xxx xxx" autoComplete="tel" />
      ), mode === 'staff-create' ? 'Pentru copii se poate trece telefonul părintelui.' : 'Cu acest număr te vei autentifica.')}

      {field('cnp', 'CNP', (
        <input id={id('cnp')} className="form-control" inputMode="numeric" maxLength={13} value={form.cnp} onChange={set('cnp')} />
      ), parsed ? `Născut(ă) ${parsed.birthDate.toLocaleDateString('ro-RO', { timeZone: 'UTC' })} · ${age} ani${age < 18 ? ' · copil' : ''}` : 'Din CNP se calculează vârsta.')}

      {!form.cnp.trim() && field('birthDate', 'Data nașterii (dacă nu are CNP)', (
        <input id={id('birthDate')} className="form-control" type="date" value={form.birthDate} onChange={set('birthDate')} />
      ))}

      {field('county', 'Județ', (
        <select id={id('county')} className="form-control" value={form.county} onChange={set('county')}>
          <option value="">Alege județul…</option>
          {COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      ))}

      {field('city', 'Localitate', (
        <>
          <input id={id('city')} className="form-control" value={form.city} onChange={set('city')} list={id('cities')} autoComplete="address-level2" />
          <datalist id={id('cities')}>
            {form.county && COUNTY_SEATS[form.county] && <option value={COUNTY_SEATS[form.county]} />}
          </datalist>
        </>
      ))}

      {mode !== 'register' && field('address', 'Adresă (opțional)', <input id={id('address')} className="form-control" value={form.address} onChange={set('address')} autoComplete="street-address" />)}
      {field('email', 'Email (opțional)', <input id={id('email')} className="form-control" type="email" value={form.email} onChange={set('email')} autoComplete="email" />)}

      {withPassword && field('password', mode === 'register' ? 'Parolă' : 'Parolă cont (opțional)', (
        <div className={styles.passwordRow}>
          <input
            id={id('password')}
            className="form-control"
            type={showPassword ? 'text' : 'password'}
            value={form.password}
            onChange={set('password')}
            autoComplete="new-password"
          />
          <button type="button" className={styles.iconBtn} onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'}>
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
          {mode === 'staff-create' && parsed && (
            <button type="button" className={styles.linkBtn} onClick={() => setForm((f) => ({ ...f, password: parsed.cnp }))}>
              Pune CNP-ul
            </button>
          )}
        </div>
      ), mode === 'register'
        ? 'Minim 4 caractere; pot fi doar cifre.'
        : 'Completează doar dacă pacientul vrea cont online. Minim 4 caractere.')}

      <label className={`${styles.check} ${styles.full}`}>
        <input type="checkbox" checked={form.smsConsent} onChange={set('smsConsent')} />
        {mode === 'register' ? 'Vreau să primesc SMS de reamintire înainte de programări.' : 'Acceptă SMS de reamintire pentru programări.'}
      </label>

      {mode !== 'edit' && (
        <div className={styles.full}>
          {/* The link sits outside the label: tapping the sentence ticks the box
              instead of opening another page. */}
          <label className={styles.check}>
            <input type="checkbox" checked={form.gdprConsent} onChange={set('gdprConsent')} />
            <span>
              {mode === 'register' ? 'Sunt de acord' : 'Pacientul este de acord'} ca datele personale și medicale să fie folosite pentru tratament.
            </span>
          </label>
          <a className={styles.policyLink} href="/confidentialitate" target="_blank" rel="noreferrer">Citește politica de confidențialitate</a>
        </div>
      )}
      {errors.gdprConsent && <span className={`${styles.error} ${styles.full}`}>{errors.gdprConsent}</span>}
    </div>
  );
}
