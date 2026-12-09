import { Router } from 'express';
import { Readable } from 'node:stream';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { prisma } from '../store/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { CLINICAL_ROLES, requirePatientAccess, requireVerifiedPatient, parseId } from '../utils/access.js';
import { logAudit } from '../utils/audit.js';
import { isStorageConfigured, uploadBuffer, signedUrl } from '../utils/storage.js';
import { isValidFdi } from '../../src/shared/fdi.js';
import { isValidDateKey } from '../../src/shared/schedule.js';

const router = Router();

const KINDS = ['PHOTO_BEFORE', 'PHOTO_AFTER', 'XRAY', 'OTHER'];
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED.includes(file.mimetype)),
});

// Files are never exposed by their Cloudinary URL. The API hands out links
// to /api/files/:id/content carrying a short-lived token (15 min) tied to the
// file; that endpoint re-checks the file still exists and streams it.
const LINK_TTL = '15m';
const linkSecret = () => `${process.env.JWT_SECRET}:file-link`;
const contentUrl = (f, thumbnail = false) => {
  const t = jwt.sign({ fid: f.id, th: thumbnail ? 1 : 0 }, linkSecret(), { expiresIn: LINK_TTL });
  return `/api/files/${f.id}/content?t=${t}`;
};

const format = (f) => ({
  id: f.id,
  kind: f.kind,
  caption: f.caption,
  toothNumber: f.toothNumber,
  takenAt: f.takenAt ? f.takenAt.toISOString().slice(0, 10) : null,
  createdAt: f.createdAt.toISOString(),
  format: f.format,
  isLink: !f.publicId,
  url: f.publicId ? contentUrl(f) : f.url, // CT links stay external
  thumbnailUrl: f.publicId ? contentUrl(f, true) : null,
});

// GET /api/files/:id/content?t=… — mounted WITHOUT verifyToken (an <img> can't
// send the Authorization header); the link token is the credential.
export const fileContentRouter = Router();
fileContentRouter.get('/:id/content', async (req, res) => {
  let claims;
  try {
    claims = jwt.verify(String(req.query.t || ''), linkSecret());
  } catch {
    return res.status(403).json({ error: 'Link expirat. Reîncarcă pagina.' });
  }
  const id = parseId(req.params.id);
  if (!id || claims.fid !== id) return res.status(403).json({ error: 'Link invalid.' });
  try {
    const file = await prisma.patientFile.findFirst({ where: { id, isDeleted: false } });
    if (!file?.publicId) return res.status(404).json({ error: 'Fișierul nu există.' });
    if (!isStorageConfigured()) return res.status(503).json({ error: 'Stocarea nu este configurată.' });

    const upstream = await fetch(signedUrl(file, { thumbnail: claims.th === 1 }));
    if (!upstream.ok || !upstream.body) return res.status(502).json({ error: 'Fișierul nu a putut fi încărcat.' });
    res.set({
      'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'private, max-age=900',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    const length = upstream.headers.get('content-length');
    if (length) res.set('Content-Length', length);
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error('GET /api/files/:id/content error:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
  }
});

const parseMeta = (body = {}) => {
  const meta = {};
  if (body.caption) meta.caption = String(body.caption).trim().slice(0, 255) || null;
  if (body.toothNumber) {
    const n = parseId(body.toothNumber);
    if (!n || !isValidFdi(n)) throw new Error('Număr de dinte invalid.');
    meta.toothNumber = n;
  }
  if (body.takenAt) {
    if (!isValidDateKey(body.takenAt)) throw new Error('Dată invalidă.');
    meta.takenAt = new Date(`${body.takenAt}T00:00:00Z`);
  }
  return meta;
};

// GET /api/patients/:patientId/files
router.get('/patients/:patientId/files', requirePatientAccess(), requireVerifiedPatient, async (req, res) => {
  try {
    const files = await prisma.patientFile.findMany({
      where: { patientId: req.patientId, isDeleted: false },
      orderBy: [{ takenAt: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({ uploadsEnabled: isStorageConfigured(), files: files.map(format) });
  } catch (error) {
    console.error('GET files error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/patients/:patientId/files — multipart upload (field "file")
router.post(
  '/patients/:patientId/files',
  requireRole(CLINICAL_ROLES),
  requirePatientAccess(),
  (req, res, next) => {
    if (!isStorageConfigured()) return res.status(503).json({ error: 'Încărcarea fișierelor nu este configurată pe server (Cloudinary).' });
    upload.single('file')(req, res, (err) => {
      if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Fișierul depășește 15 MB.' });
      if (err) return res.status(400).json({ error: 'Fișier invalid.' });
      next();
    });
  },
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Alege o imagine (JPG, PNG, WEBP, HEIC) sau un PDF.' });
    const kind = String(req.body?.kind || '').toUpperCase();
    if (!KINDS.includes(kind)) return res.status(400).json({ error: 'Tip de fișier invalid.' });
    let meta;
    try { meta = parseMeta(req.body); } catch (e) { return res.status(400).json({ error: e.message }); }

    try {
      const patient = await prisma.patient.findFirst({ where: { id: req.patientId, isDeleted: false } });
      if (!patient) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });

      const result = await uploadBuffer(req.file.buffer, { patientId: req.patientId });
      const created = await prisma.patientFile.create({
        data: {
          kind,
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type,
          format: result.format,
          uploadedById: req.user.userId,
          patientId: req.patientId,
          ...meta,
        },
      });
      await logAudit(req, { action: 'UPLOAD', entity: 'PatientFile', entityId: created.id, patientId: req.patientId, details: { kind } });
      res.status(201).json(format(created));
    } catch (error) {
      console.error('POST files error:', error);
      res.status(502).json({ error: 'Încărcarea a eșuat. Încearcă din nou.' });
    }
  },
);

// POST /api/patients/:patientId/links — external CT / imaging link
router.post('/patients/:patientId/links', requireRole(CLINICAL_ROLES), requirePatientAccess(), async (req, res) => {
  const raw = String(req.body?.url || '').trim();
  let url;
  try {
    url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
  } catch {
    return res.status(400).json({ error: 'Link invalid (trebuie să înceapă cu https://).' });
  }
  let meta;
  try { meta = parseMeta(req.body); } catch (e) { return res.status(400).json({ error: e.message }); }
  try {
    const patient = await prisma.patient.findFirst({ where: { id: req.patientId, isDeleted: false } });
    if (!patient) return res.status(404).json({ error: 'Pacientul nu a fost găsit.' });
    const created = await prisma.patientFile.create({
      data: { kind: 'CT_LINK', url: url.toString(), uploadedById: req.user.userId, patientId: req.patientId, ...meta },
    });
    await logAudit(req, { action: 'CREATE', entity: 'PatientFile', entityId: created.id, patientId: req.patientId, details: { kind: 'CT_LINK' } });
    res.status(201).json(format(created));
  } catch (error) {
    console.error('POST links error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/files/:id — soft delete only: medical records must be retained,
// so the Cloudinary asset is kept and simply hidden from the patient file.
router.delete('/files/:id', requireRole(CLINICAL_ROLES), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalid.' });
  try {
    const file = await prisma.patientFile.findFirst({ where: { id, isDeleted: false } });
    if (!file) return res.status(404).json({ error: 'Fișierul nu există.' });
    await prisma.patientFile.update({ where: { id }, data: { isDeleted: true } });
    await logAudit(req, { action: 'DELETE', entity: 'PatientFile', entityId: id, patientId: file.patientId, details: { kind: file.kind } });
    res.status(204).send();
  } catch (error) {
    console.error('DELETE files error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
