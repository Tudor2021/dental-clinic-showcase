import { DAY_NAMES } from '../shared/schedule';

export const STATUS_LABELS = {
  pending: 'În așteptare',
  confirmed: 'Confirmată',
  completed: 'Finalizată',
  cancelled: 'Anulată',
};

export const formatDateKey = (key) => {
  const d = new Date(`${key}T00:00:00Z`);
  return `${DAY_NAMES[d.getUTCDay()]}, ${d.toLocaleDateString('ro-RO', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })}`;
};
