# DentalCare Pro — dental practice management

[![CI](https://github.com/Tudor2021/dental-clinic-showcase/actions/workflows/ci.yml/badge.svg)](https://github.com/Tudor2021/dental-clinic-showcase/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![Express 5](https://img.shields.io/badge/Express-5-black)
![PostgreSQL + Prisma](https://img.shields.io/badge/PostgreSQL-Prisma-336791)
![Tests](https://img.shields.io/badge/tests-88%20(unit%20%C2%B7%20API%20%C2%B7%20E2E)-brightgreen)

Full-stack web app for a small dental practice: **online booking, patient files with an FDI dental chart, medical-risk alerts and SMS reminders**, used by three kinds of people — doctors, reception and patients (many of them elderly, on phones).

Built for a real family-run dental practice in Romania; this repository is the public showcase version (fictional data, no clinic branding). The UI here is in English (the clinic's own version is in Romanian); phone numbers, counties, public holidays and the time zone stay Romanian.

**▶ Live demo: [dentalcare-pro-demo.vercel.app](https://dentalcare-pro-demo.vercel.app)** — one-click test accounts on the login page, data resets every night. The API runs on a free instance, so the first request after a quiet period can take up to a minute.

![Doctor's view of a patient file](docs/screenshots/05-patient-file-odontogram.png)

## Try it

| Role | Phone | Password | What to look at |
|---|---|---|---|
| Doctor | `0721 201 001` | `doctor123` | Day view, patient file, odontogram (quick-marking, treatments) |
| Reception | `0700 000 002` | `asistent123` | New patient at the desk, search by name/phone, confirm online bookings |
| Patient | `0741 101 001` | `pacient123` | Book, move or cancel an appointment on a phone |
| Admin | `0700 000 001` | `admin123` | Staff accounts, holidays / leave days |

Staff can also create a patient's account at the desk and set a simple password, which helps elderly patients.

## What it does

**Doctors**
- **FDI odontogram laid out like the paper exam sheet** (18–11 \| 21–28 / 48–41 \| 31–38), adult / child (primary teeth) / mixed dentition views. Status saves on click; *quick-marking* paints many teeth with one status; adding a treatment can update the tooth's status in the same step.
- **Medical-risk alerts** (anticoagulants, allergies, cardiac, diabetes, pregnancy…) next to the patient's name everywhere: file, tooth modal, day view, appointment list.
- Medical history, photos / X-rays (private Cloudinary storage), CT links, printable full patient file.

**Reception**
- Day view per doctor, click a free hour to book; search patients **with or without diacritics** ("crisan" finds "Crișan"), or by phone in any format.
- Create a patient at the desk, optionally with an online account; confirm identity of patients who signed up online.

**Patients**
- Phone-first booking: pick a doctor or **"any doctor – first free slot"**, a day, an hour. Move or cancel own appointments. Large tap targets and plain language for older users.
- Next-day **SMS reminders** for patients who opted in (provider adapter: log / Twilio).

## Engineering highlights

- **No double booking, even under races** — API checks plus a *partial unique index* `(doctor_id, date, time) WHERE active` in PostgreSQL; a conflicting insert surfaces as HTTP 409.
- **Scheduling rules shared by client and server** (`src/shared/`): Mon/Tue/Thu/Fri hourly slots in the clinic's timezone (`Europe/Bucharest`) while the server runs in UTC; Romanian legal holidays computed for any year, including **Orthodox Easter and Pentecost** (Meeus' Julian algorithm); doctor leave days.
- **Authentication built for weak-but-required passwords** (clinic requirement: staff can set short, digits-only passwords for elderly patients): bcrypt, per-account lockout persisted in the DB (phone and email share one counter), dummy hash comparison so unknown accounts take the same time, IP limiter counting only failed attempts.
- **Sessions per device**: refresh tokens stored only as SHA-256 hashes, rotated on use with a 30-second grace window so parallel tabs don't log each other out; every request re-reads the user's role and status from the DB, so disabling an account takes effect immediately.
- **Identity verification**: self-registered patients can't see medical data until staff confirm their identity in person, so registering with someone else's name or phone number reveals nothing; changing the phone or password revokes sessions.
- **Private files**: images are never exposed by their storage URL — the API streams them through 15-minute signed links bound to one file.
- **GDPR-minded**: audit log for medical-data changes, opt-in SMS consent, medical alerts only ever sent to staff, no patient data in production logs.
- **Same-site deployment**: the SPA on Vercel proxies `/api` to the Express API, so the httpOnly refresh cookie is first-party (works on Safari/iOS).

## Tests & CI

88 automated tests run on every push ([CI workflow](.github/workflows/ci.yml)):

- **19 unit tests** (Vitest + Testing Library): phone normalization, FDI numbering, schedule/timezone, holidays, odontogram layout, data store.
- **63 API tests** (Vitest + Supertest against a real PostgreSQL service): authorization for every role, booking rules, double booking at the DB level (including simultaneous requests), sessions and lockout, identity verification, file links, SMS idempotency.
- **6 end-to-end tests** (Playwright): patient login → book → move → cancel, doctor quick-marking with alerts, reception search, session refresh after token expiry.

## Tech stack

| | |
|---|---|
| Frontend | React 19, React Router, Vite, CSS Modules, container queries |
| Backend | Node.js, Express 5, Prisma 7 (driver adapter `pg`), JWT, bcrypt, multer |
| Data | PostgreSQL (Neon in production), Cloudinary (authenticated assets) |
| Infra | Vercel (SPA + `/api` rewrite), Render (API), GitHub Actions (CI, nightly demo reset) |
| Testing | Vitest, Supertest, Testing Library, Playwright |

```mermaid
flowchart LR
  B[Browser / phone] -->|HTTPS| V[Vercel: React SPA]
  V -->|/api rewrite, same site| R[Render: Express API]
  R -->|Prisma| P[(PostgreSQL)]
  R -->|signed, streamed| C[(Cloudinary)]
  G[GitHub Actions] -->|nightly reset / reminders| R
  R -->|reminders| S[SMS provider]
```

## Screenshots

| | |
|---|---|
| ![Landing](docs/screenshots/01-landing.png) | ![Interactive odontogram](docs/screenshots/02-interactive-odontogram.png) |
| ![Doctor day view](docs/screenshots/04-doctor-day-view.png) | ![Tooth modal](docs/screenshots/06-tooth-modal.png) |
| ![Calendar](docs/screenshots/07-calendar-week.png) | ![Appointments](docs/screenshots/08-appointments-list.png) |
| ![Patient on a phone](docs/screenshots/09-mobile-my-appointments.png) | ![Booking on a phone](docs/screenshots/10-mobile-booking.png) |

## Run locally

Requires Node 22+ and PostgreSQL.

```bash
npm install
npm run certs                         # local HTTPS certificate (once)
createdb dental_demo
export DATABASE_URL="postgresql://$USER@localhost:5432/dental_demo"
npx prisma migrate deploy
npm run seed                          # fictional demo data (refuses non-local DBs)
JWT_SECRET=dev npm run start:server   # API on https://localhost:3001
VITE_API_URL= VITE_DEMO=true npm run dev   # app on https://localhost:5173
```

Tests: `npm test`, `TEST_DATABASE_URL=postgresql://$USER@localhost:5432/dental_test npm run test:server` (wipes that DB), `npx playwright test`.

## Deploying the demo

1. **Neon**: create a database; note the pooled and the direct connection strings.
2. **Render** (web service from this repo): build `npm install && npm run build:server`, start `npm run start:server`; env `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `DEMO_MODE=true`, `COOKIE_SAMESITE=lax`, `TRUST_PROXY_HOPS=2`, `FRONTEND_URL`.
3. **Vercel** (import this repo): env `VITE_DEMO=true`; set the Render URL in [`vercel.json`](vercel.json).
4. **Seed once / reset nightly**: repo secrets `DEMO_DATABASE_URL`, `DEMO_DIRECT_URL`, repo variable `DEMO_RESET_ENABLED=true`, then run the *Reset demo data* workflow.

`DEMO_MODE=true` blocks the few actions that would break the demo for the next visitor (deleting accounts, changing demo logins).

## Project structure

```
src/
  shared/        pure JS used by client and server: FDI, phone, schedule, holidays, alerts
  components/    Odontogram, SlotPicker, AppointmentModal, PatientPicker, …
  pages/         Today (reception), Appointments, Calendar, Patients, patient file tabs, admin
server/
  routes/        auth, patients, appointments, teeth, files, closed days, admin, cron
  services/      patient + session logic
  tests/         API tests (Supertest, real PostgreSQL)
prisma/          schema, migrations (incl. the partial unique index), demo seed
tests/           Playwright end-to-end tests
```

---

Made by [Tudor Ioan-Alexandru](https://github.com/Tudor2021).
