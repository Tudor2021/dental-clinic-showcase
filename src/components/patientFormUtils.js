import { parseCnp } from '../shared/cnp';
import { isValidPhone } from '../shared/phone';

export const emptyPatientForm = {
  firstName: '', lastName: '', phone: '', cnp: '', birthDate: '',
  county: '', city: '', address: '', email: '', smsConsent: false, // GDPR: consent must be opt-in
  password: '', gdprConsent: false,
};

// Client-side checks mirroring server/services/patientService.js
export const validatePatientForm = (form, { requirePassword = false, requireConsent = false, withPassword = false } = {}) => {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = 'Prenumele este obligatoriu.';
  if (!form.lastName.trim()) errors.lastName = 'Numele este obligatoriu.';
  if (!isValidPhone(form.phone)) errors.phone = 'Telefon invalid (ex. 0721 123 456).';
  if (form.cnp.trim() && !parseCnp(form.cnp)) errors.cnp = 'CNP-ul nu e corect. Verifică cele 13 cifre de pe buletin; dacă nu ai CNP, lasă câmpul gol și completează data nașterii.';
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Email invalid.';
  if (withPassword || requirePassword) {
    if (requirePassword && !form.password) errors.password = 'Parola este obligatorie.';
    else if (form.password && form.password.length < 4) errors.password = 'Minim 4 caractere.';
  }
  if (requireConsent && !form.gdprConsent) errors.gdprConsent = 'Este necesar acordul.';
  return errors;
};

// Payload for POST/PUT (drops UI-only fields)
export const patientPayload = (form, { includePassword = false } = {}) => {
  const p = {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    phone: form.phone,
    cnp: form.cnp.trim(),
    birthDate: form.cnp.trim() ? undefined : (form.birthDate || undefined),
    county: form.county,
    city: form.city.trim(),
    address: form.address.trim(),
    email: form.email.trim(),
    smsConsent: form.smsConsent,
  };
  if (includePassword && form.password) p.password = form.password;
  if (form.gdprConsent) p.gdprConsent = true;
  return p;
};
