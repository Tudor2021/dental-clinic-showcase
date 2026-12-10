import { DAY_NAMES } from '../shared/schedule';

export const STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const formatDateKey = (key) => {
  const d = new Date(`${key}T00:00:00Z`);
  return `${DAY_NAMES[d.getUTCDay()]}, ${d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })}`;
};
