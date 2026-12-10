import { isValidPhone } from '../shared/phone';

export const emptyPatientForm = {
  firstName: '', lastName: '', phone: '',
  county: '', city: '', address: '', email: '', smsConsent: false, // GDPR: consent must be opt-in
  password: '', gdprConsent: false,
};

// Client-side checks mirroring server/services/patientService.js
export const validatePatientForm = (form, { requirePassword = false, requireConsent = false, withPassword = false } = {}) => {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = 'First name is required.';
  if (!form.lastName.trim()) errors.lastName = 'Last name is required.';
  if (!isValidPhone(form.phone)) errors.phone = 'Invalid phone number (e.g. 0721 123 456).';
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Invalid email address.';
  if (withPassword || requirePassword) {
    if (requirePassword && !form.password) errors.password = 'Password is required.';
    else if (form.password && form.password.length < 4) errors.password = 'At least 4 characters.';
  }
  if (requireConsent && !form.gdprConsent) errors.gdprConsent = 'Your consent is required.';
  return errors;
};

// Payload for POST/PUT (drops UI-only fields)
export const patientPayload = (form, { includePassword = false } = {}) => {
  const p = {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    phone: form.phone,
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
