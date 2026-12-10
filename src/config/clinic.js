// Public clinic details shown on the site. Set them per deployment in the
// frontend environment (Vercel → Environment Variables), e.g.:
//   VITE_CLINIC_NAME="Dental Clinic X"
//   VITE_CLINIC_PHONE="0264 123 456"
//   VITE_CLINIC_ADDRESS="1 Example St, Cluj-Napoca"
// Empty values are simply not displayed.
import { WORKING_DAYS, DAY_NAMES, FIRST_HOUR, LAST_HOUR } from '../shared/schedule';

const env = import.meta.env;

export const CLINIC = {
  name: env.VITE_CLINIC_NAME || 'DentalCare Pro',
  phone: env.VITE_CLINIC_PHONE || '',
  address: env.VITE_CLINIC_ADDRESS || '',
  email: env.VITE_CLINIC_EMAIL || '',
};

// "Monday, Tuesday, Thursday, Friday: 09:00 – 19:00"
export const OPENING_HOURS = `${WORKING_DAYS.map((d) => DAY_NAMES[d]).join(', ')}: ${String(FIRST_HOUR).padStart(2, '0')}:00 – ${LAST_HOUR + 1}:00`;
