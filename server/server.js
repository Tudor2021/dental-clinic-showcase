import http from 'http';
import https from 'https';
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import app from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 3001;
const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER;

let server;
if (isProd) {
  server = http.createServer(app);
} else {
  const keyPath = path.join(__dirname, 'certs/key.pem');
  const certPath = path.join(__dirname, 'certs/cert.pem');
  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    console.error('Lipsesc certificatele HTTPS locale (server/certs). Rulează: npm run certs');
    process.exit(1);
  }
  const sslOptions = { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  server = https.createServer(sslOptions, app);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on ${isProd ? 'http' : 'https'}://0.0.0.0:${PORT}`);
});
