// Shared authorization helpers for route handlers.

export const STAFF_ROLES = ['admin', 'doctor', 'assistant'];
export const CLINICAL_ROLES = ['admin', 'doctor']; // may edit medical data

export const isStaff = (user) => STAFF_ROLES.includes(user?.role);
export const isClinical = (user) => CLINICAL_ROLES.includes(user?.role);

// Staff can see every patient; a patient only their own record.
export const canReadPatient = (user, patientId) =>
  isStaff(user) || (user?.role === 'patient' && user.patientId === patientId);

export const parseId = (value) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Express middleware: 403 unless the caller may read :patientId.
export const requirePatientAccess = (param = 'patientId') => (req, res, next) => {
  const patientId = parseId(req.params[param]);
  if (!patientId) return res.status(400).json({ error: 'Invalid patient ID.' });
  if (!canReadPatient(req.user, patientId)) return res.status(403).json({ error: 'Access denied.' });
  req.patientId = patientId;
  next();
};

export const UNVERIFIED_MESSAGE = 'Your medical file becomes visible once the clinic has confirmed your identity in person.';

// Medical data (teeth, files, history) for a patient account is shown only
// after staff verified the identity — stops someone who self-registered with
// another person's phone number from reading their record. Staff are unaffected.
export const requireVerifiedPatient = (req, res, next) => {
  if (req.user?.role === 'patient' && !req.user.patientVerified) {
    return res.status(403).json({ error: UNVERIFIED_MESSAGE, code: 'UNVERIFIED' });
  }
  next();
};

// Public demo (DEMO_MODE=true): block the few actions that would break the
// demo for the next visitor (deleting accounts, changing demo logins).
export const IS_DEMO_MODE = process.env.DEMO_MODE === 'true';
export const blockInDemo = (req, res, next) => {
  if (IS_DEMO_MODE) return res.status(403).json({ error: 'This action is disabled in the demo (it would break it for other visitors).' });
  next();
};
