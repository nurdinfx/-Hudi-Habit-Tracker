import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initSchema } from './db.js';
import { ensureVapidKeys } from './push.js';
import { startScheduler } from './scheduler.js';
import { apiRouter } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.use('/api', apiRouter);

app.get('/manifest.webmanifest', (req, res, next) => {
  const file = fs.existsSync(path.join(distDir, 'manifest.webmanifest'))
    ? path.join(distDir, 'manifest.webmanifest')
    : path.join(publicDir, 'manifest.webmanifest');
  if (fs.existsSync(file)) {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(file);
  }
  next();
});

app.get('/sw.js', (req, res, next) => {
  const file = fs.existsSync(path.join(distDir, 'sw.js'))
    ? path.join(distDir, 'sw.js')
    : path.join(publicDir, 'sw.js');
  if (fs.existsSync(file)) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(file);
  }
  next();
});

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      maxAge: '7d',
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      message: 'Hudi-Habit-Tracker API server is running. Run "npm run build" to serve the built PWA frontend.',
    });
  });
}

app.use((err, req, res, _next) => {
  console.error('[Hudi-Habit-Tracker Error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function bootstrap() {
  await initSchema();
  await ensureVapidKeys();

  const keyPath = process.env.SSL_KEY_PATH;
  const certPath = process.env.SSL_CERT_PATH;

  const server =
    keyPath && certPath && fs.existsSync(keyPath) && fs.existsSync(certPath)
      ? https.createServer(
          { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
          app
        )
      : http.createServer(app);

  const proto = keyPath && certPath ? 'https' : 'http';
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Hudi-Habit-Tracker] Server listening on ${proto}://localhost:${PORT}`);
    startScheduler(30000);
  });
}

bootstrap().catch((err) => {
  console.error('[Hudi-Habit-Tracker] Startup failed:', err);
  process.exit(1);
});
