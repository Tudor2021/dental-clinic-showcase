// Turns a MedicalHistory record into the short alerts a dentist must see
// before treating (shown next to the patient's name everywhere).
// level: 'danger' = changes the treatment plan (bleeding, allergy),
//        'warning' = take into account.

const FLAGS = [
  ['anticoagulants', 'Anticoagulant', 'danger'],
  ['heartDisease', 'Heart disease', 'warning'],
  ['hypertension', 'Hypertension', 'warning'],
  ['diabetes', 'Diabetes', 'warning'],
  ['pregnancy', 'Pregnancy', 'warning'],
  ['epilepsy', 'Epilepsy', 'warning'],
  ['asthma', 'Asthma', 'warning'],
  ['hepatitis', 'Hepatitis', 'warning'],
  ['hiv', 'HIV', 'warning'],
];

export const medicalAlerts = (history) => {
  if (!history) return [];
  const alerts = [];
  const allergies = history.allergies?.trim();
  if (allergies) alerts.push({ key: 'allergies', label: `Allergies: ${allergies}`, level: 'danger' });
  for (const [key, label, level] of FLAGS) if (history[key]) alerts.push({ key, label, level });
  return alerts;
};

// Fields to select from MedicalHistory to compute the alerts.
export const ALERT_FIELDS = Object.fromEntries([['allergies', true], ...FLAGS.map(([k]) => [k, true])]);
