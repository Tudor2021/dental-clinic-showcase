import { prisma } from '../store/db.js';

// Records who changed medical data. Never throws: an audit failure must not
// break the request, but it is logged so it can be noticed.
export const logAudit = async (req, { action, entity, entityId = null, patientId = null, details = null }) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId: req.user?.userId ?? null,
        action,
        entity,
        entityId,
        patientId,
        details: details ?? undefined,
      },
    });
  } catch (err) {
    console.error('Audit log write failed:', err.message);
  }
};
