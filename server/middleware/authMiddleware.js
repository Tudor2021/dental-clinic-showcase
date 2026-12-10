import jwt from 'jsonwebtoken';
import { prisma } from '../store/db.js';

const JWT_SECRET = process.env.JWT_SECRET;

// Verifies the access token, then loads the user from the DB on every request
// so a deleted/disabled account or a changed role takes effect immediately
// (not 30 minutes later when the token expires). One indexed lookup.
export const verifyToken = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Access denied. No token provided.' });

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: Number(decoded.userId) || -1 },
      select: {
        id: true,
        isDeleted: true,
        userRoles: { select: { role: { select: { name: true } } } },
        patient: { select: { id: true, verifiedAt: true, isDeleted: true } },
        doctor: { select: { id: true, isDeleted: true } },
      },
    });
    if (!user || user.isDeleted) return res.status(401).json({ error: 'This account is no longer active.' });

    req.user = {
      userId: user.id,
      role: user.userRoles[0]?.role?.name ?? 'patient',
      permissions: decoded.permissions ?? [],
      patientId: user.patient && !user.patient.isDeleted ? user.patient.id : null,
      patientVerified: Boolean(user.patient?.verifiedAt),
      doctorId: user.doctor && !user.doctor.isDeleted ? user.doctor.id : null,
    };
    next();
  } catch (err) {
    next(err);
  }
};

// Usage: requireRole(['admin', 'doctor'])
export const requireRole = (roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
  }
  next();
};

export const requirePermission = (permission) => (req, res, next) => {
  if (!req.user || !req.user.permissions.includes(permission)) {
    return res.status(403).json({ error: `Access denied. Missing permission: ${permission}` });
  }
  next();
};
