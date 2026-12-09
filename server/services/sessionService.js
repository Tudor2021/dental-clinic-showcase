import crypto from 'crypto';
import { prisma } from '../store/db.js';

// Refresh-token sessions, one row per logged-in device.
// Only the SHA-256 of the token is stored. On rotation the old hash is kept
// for GRACE_MS so parallel refreshes (two tabs, a page reload racing a fetch)
// succeed instead of logging the user out.

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GRACE_MS = 30 * 1000;

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(40).toString('hex');

export const createSession = async (userId, userAgent = null) => {
  const token = newToken();
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      userAgent: userAgent ? String(userAgent).slice(0, 255) : null,
    },
  });
  return token;
};

/**
 * Validates a refresh token and rotates it. Returns { userId, token } with the
 * new token, or null if the token is unknown, expired, or the user is gone.
 * The absolute session lifetime is fixed at creation (no sliding expiry).
 */
export const rotateSession = async (token) => {
  if (!token) return null;
  const h = hash(token);
  const now = new Date();

  let session = await prisma.session.findUnique({ where: { tokenHash: h }, include: { user: true } });
  let viaGrace = false;
  if (!session) {
    session = await prisma.session.findUnique({ where: { previousTokenHash: h }, include: { user: true } });
    viaGrace = Boolean(session?.rotatedAt && now - session.rotatedAt < GRACE_MS);
    if (!viaGrace) session = null;
  }
  if (!session || session.expiresAt <= now || session.user.isDeleted) return null;

  const next = newToken();
  if (viaGrace) {
    // A parallel request already rotated: hand out a fresh token, keep the
    // original previous hash so a third racer still works within the window.
    await prisma.session.update({ where: { id: session.id }, data: { tokenHash: hash(next) } });
  } else {
    await prisma.session.update({
      where: { id: session.id },
      data: { previousTokenHash: h, tokenHash: hash(next), rotatedAt: now },
    });
  }
  return { userId: session.userId, token: next };
};

export const revokeSession = async (token) => {
  if (!token) return;
  const h = hash(token);
  await prisma.session.deleteMany({ where: { OR: [{ tokenHash: h }, { previousTokenHash: h }] } });
};

// Logs the user out everywhere (password/phone change, account disabled).
export const revokeAllSessions = (userId, tx = prisma) => tx.session.deleteMany({ where: { userId } });
