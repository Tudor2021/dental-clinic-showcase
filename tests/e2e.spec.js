// End-to-end flows. Needs the backend running against a seeded local DB:
//   DATABASE_URL=<local db> npm run seed && DATABASE_URL=<local db> npm run start:server
//   VITE_API_URL= npx playwright test
import { test, expect } from '@playwright/test';

const PATIENT = { phone: '0741 101 001', password: '2480314121011' }; // seed: Maria Ionescu, parola = CNP
const ASSISTANT = { phone: '0700 000 002', password: 'asistent123' };

const login = async (page, { phone, password }) => {
  await page.goto('/login');
  await page.getByLabel('Număr de telefon').fill(phone);
  await page.getByLabel('Parolă', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
};

test('patient logs in with phone + CNP and sees the adult odontogram', async ({ page }) => {
  await login(page, PATIENT);
  await expect(page.getByRole('heading', { name: 'Programările mele' })).toBeVisible();
  await page.getByRole('link', { name: 'Fișa mea' }).first().click();
  await expect(page.getByRole('group', { name: 'Odontogramă' })).toBeVisible();
  await expect(page.locator('[data-tooth="18"]')).toHaveAttribute('data-status', 'MISSING');
  await expect(page.locator('[data-tooth="55"]')).toHaveCount(0);
});

test('patient books a free hour and can cancel it', async ({ page }) => {
  await login(page, PATIENT);
  await page.getByRole('button', { name: /Programare nouă/ }).click();
  await page.getByLabel('Medic').selectOption({ index: 1 });
  // wait for availability to load, then pick the last enabled day and its last free hour
  await expect(page.getByText('Alege ziua')).toBeVisible();
  const day = page.locator('button[title$="ore libere"]:enabled').last();
  await day.click();
  const hour = page.locator('button[title="Liber"]').last();
  const time = await hour.textContent();
  await hour.click();
  await page.getByRole('button', { name: 'Programează' }).click();
  await expect(page.getByText(`ora ${time}`).first()).toBeVisible();

  await page.getByRole('button', { name: /Anulează/ }).last().click();
  await page.getByRole('button', { name: 'Da, anulează' }).click();
  await expect(page.getByText('Programarea a fost anulată.')).toBeVisible();
});

test('patient moves an appointment with "Schimbă ora"', async ({ page }) => {
  await login(page, PATIENT);
  await page.getByRole('button', { name: /Schimbă ora/ }).first().click();
  await expect(page.getByText('Alege ziua')).toBeVisible();
  await page.locator('button[title$="ore libere"]:enabled').last().click();
  const hour = page.locator('button[title="Liber"]').first();
  const time = await hour.textContent();
  await hour.click();
  await page.getByRole('button', { name: 'Salvează' }).click();
  await expect(page.getByText(`ora ${time}. Clinica o va confirma din nou.`)).toBeVisible();
});

test('doctor sees the anticoagulant alert and quick-marks teeth', async ({ page }) => {
  await login(page, { phone: '0721 201 001', password: 'doctor123' });
  await page.getByRole('link', { name: 'Pacienți' }).first().click();
  await page.getByLabel('Caută pacient').fill('ionescu');
  await page.getByText('Ionescu Maria').click();
  await expect(page.getByText('Anticoagulant').first()).toBeVisible();
  await page.getByRole('button', { name: /^Lipsă$/ }).click(); // quick-marking brush
  await page.locator('[data-tooth="17"]').click();
  await expect(page.locator('[data-tooth="17"]')).toHaveAttribute('data-status', 'MISSING');
  await page.reload();
  await expect(page.locator('[data-tooth="17"]')).toHaveAttribute('data-status', 'MISSING');
});

test('reception sees today view and finds a patient by phone', async ({ page }) => {
  await login(page, ASSISTANT);
  await expect(page).toHaveURL(/\/today/);
  await page.getByRole('link', { name: 'Pacienți' }).first().click();
  await page.getByLabel('Caută pacient').fill('0741 101 002');
  await expect(page.getByText('Popescu Gheorghe')).toBeVisible();
});

test('session survives a reload and an expired access token (refresh via cookie)', async ({ page }) => {
  await login(page, ASSISTANT);
  await expect(page).toHaveURL(/\/today/);

  await page.reload();
  await expect(page).toHaveURL(/\/today/);

  // Replace the access token with an expired one: the app must refresh
  // silently on start-up (and in parallel page requests) without logging out.
  await page.evaluate(() => {
    const key = 'dental_auth_user';
    const u = JSON.parse(localStorage.getItem(key));
    const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    u.token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: u.id, exp: 1 })}.x`;
    localStorage.setItem(key, JSON.stringify(u));
  });
  await page.goto('/patients');
  await expect(page.getByRole('heading', { name: 'Pacienți' })).toBeVisible();
  await expect(page.getByText('Popescu Gheorghe')).toBeVisible();

  await page.getByRole('button', { name: 'Ieșire' }).click();
  await page.goto('/today');
  await expect(page).toHaveURL(/\/login/);
});
