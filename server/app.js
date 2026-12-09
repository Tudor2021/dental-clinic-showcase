import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import 'dotenv/config';
import patientsRouter from './routes/patients.js';
import statisticsRouter from './routes/statistics.js';
import appointmentsRouter from './routes/appointments.js';
import doctorsRouter from './routes/doctors.js';
import teethRouter from './routes/teeth.js';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import closedDaysRouter from './routes/closedDays.js';
import filesRouter, { fileContentRouter } from './routes/files.js';
import cronRouter from './routes/cron.js';
import { verifyToken } from './middleware/authMiddleware.js';

const app = express();

// Security headers — X-Frame-Options, HSTS, X-Content-Type-Options, CSP, etc.
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
  contentSecurityPolicy: false, // CSP handled by the frontend build tool
}));

// CORS: only the real frontend (FRONTEND_URL, comma-separated for several)
// plus localhost during development. Credentials are needed for the refresh cookie.
const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);
const isDev = process.env.NODE_ENV !== 'production' && !process.env.RENDER;

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true); // curl, server-to-server
    if (allowedOrigins.includes(origin)) return callback(null, true);
    if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));

// Global rate limit — blunts JMeter / DDoS attacks
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,   // 1 minute window
  max: 200,              // max 200 requests per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
});

app.use(globalLimiter);
// Number of proxies in front of the app, so rate limits see the real client IP:
// 1 = Render only; 2 = browser → Vercel rewrite → Render (see vercel.json).
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Public — no token required (login/register have their own limiter)
app.use('/api/auth', authRouter);

// Scheduler endpoints authenticate with CRON_SECRET instead of a user token
app.use('/api/cron', cronRouter);

// All routes below require a valid JWT
app.use('/api/patients', verifyToken, patientsRouter);
app.use('/api/statistics', verifyToken, statisticsRouter);
app.use('/api/appointments', verifyToken, appointmentsRouter);
app.use('/api/doctors', verifyToken, doctorsRouter);
app.use('/api/teeth', verifyToken, teethRouter);
app.use('/api/admin', verifyToken, adminRouter);
app.use('/api/closed-days', verifyToken, closedDaysRouter);
app.use('/api/files', fileContentRouter); // short-lived signed links, no bearer token
app.use('/api', verifyToken, filesRouter); // /api/patients/:id/files, /api/files/:id

app.get('/healthz', (_req, res) => res.json({ ok: true }));

// Fallback for 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

export default app;
