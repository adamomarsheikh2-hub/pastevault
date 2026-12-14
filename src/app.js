import express from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachUser, rateLimit } from './auth.js';
import { openDatabase } from './db.js';
import { authRouter } from './routes/auth.js';
import { snippetsRouter } from './routes/snippets.js';
import { checkOrigin, requireJsonContentType, sendError } from './validation.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC_DIR = process.env.PUBLIC_DIR
  ? resolve(process.env.PUBLIC_DIR)
  : join(ROOT, 'public');

export function createApp({ dbPath = process.env.DATABASE_PATH || './data/pastevault.db' } = {}) {
  const db = openDatabase(dbPath);
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(requireJsonContentType);
  app.use(checkOrigin);
  app.use(express.json({ limit: '200kb', type: ['application/json', 'application/*+json'] }));

  app.use((err, req, res, next) => {
    if (!err) return next();
    if (err.type === 'entity.too.large') {
      return sendError(res, 413, 'payload_too_large', 'Request body is too large.');
    }
    if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.');
    }
    return next(err);
  });

  app.use('/api', attachUser(db));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyFn: (req) => `${req.ip || 'unknown'}|${String(req.body?.email || '').toLowerCase()}`,
  });
  const snippetLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 120,
    keyFn: (req) => (req.user ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`),
  });
  app.use('/api/auth/signup', authLimiter);
  app.use('/api/auth/login', loginLimiter);
  app.post('/api/snippets', snippetLimiter);

  app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter(db));
  app.use('/api/snippets', snippetsRouter(db));

  app.use('/api', (req, res) => {
    sendError(res, 404, 'not_found', 'Resource not found.');
  });

  if (existsSync(PUBLIC_DIR)) {
    app.use(express.static(PUBLIC_DIR, { index: 'index.html', extensions: ['html'] }));
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api/') || req.path === '/api') {
      return sendError(res, 404, 'not_found', 'Resource not found.');
    }
    const indexFile = join(PUBLIC_DIR, 'index.html');
    if (existsSync(indexFile)) return res.sendFile(indexFile);
    return sendError(res, 404, 'not_found', 'Resource not found.');
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (process.env.NODE_ENV !== 'test') {
      console.error('[pastevault]', err?.message || err);
    }
    return sendError(res, 500, 'server_error', 'Something went wrong.');
  });

  app.locals.db = db;
  app.locals.dbPath = dbPath;
  app.locals.closeDb = () => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  };
  app.close = app.locals.closeDb;
  return app;
}
