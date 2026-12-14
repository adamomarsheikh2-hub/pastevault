import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

export const SESSION_COOKIE = 'pv_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT_KEYLEN = 64;

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return scrypt(password, salt, SCRYPT_KEYLEN).then((key) => ({
    hash: key.toString('hex'),
    salt,
  }));
}

export async function verifyPassword(password, hashHex, saltHex) {
  if (typeof hashHex !== 'string' || typeof saltHex !== 'string') return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const actual = await scrypt(password, saltHex, SCRYPT_KEYLEN);
  return timingSafeEqual(expected, actual);
}

export function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    sha256(token),
    userId,
    expiresAt,
  );
  return { token, expiresAt };
}

export function findSessionUser(db, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), new Date().toISOString());
  return row ? toPublicUser(row) : null;
}

export function revokeSession(db, token) {
  if (typeof token !== 'string' || !token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function toPublicUser(row) {
  if (!row) return null;
  return { id: row.id, name: row.name, email: row.email, createdAt: row.created_at };
}

export function parseCookies(header) {
  const out = Object.create(null);
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export function readSessionToken(req) {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE] || null;
}

export function buildSessionCookie(token, maxAgeSeconds = SESSION_TTL_MS / 1000) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeSeconds)}`,
  ];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie() {
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

/** Attaches req.user (or null) from the session cookie. Never throws. */
export function attachUser(db) {
  return (req, _res, next) => {
    req.user = null;
    try {
      const token = readSessionToken(req);
      if (token) req.user = findSessionUser(db, token);
    } catch {
      req.user = null;
    }
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res
      .status(401)
      .json({ error: { code: 'unauthorized', message: 'Authentication required.' } });
  }
  next();
}

/** Tiny in-memory fixed-window limiter, keyed per IP by default. */
export function rateLimit({ windowMs = 10 * 60 * 1000, max = 60, keyFn } = {}) {
  const buckets = new Map();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of buckets) {
      if (entry.start <= cutoff) buckets.delete(key);
    }
  }, Math.min(windowMs, 60_000));
  if (typeof timer.unref === 'function') timer.unref();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const key = keyFn
      ? String(keyFn(req))
      : req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = buckets.get(key);
    if (!entry || entry.start <= now - windowMs) {
      entry = { start: now, count: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.start + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: { code: 'rate_limited', message: 'Too many requests. Please try again later.' },
      });
    }
    next();
  };
  middleware.dispose = () => clearInterval(timer);
  return middleware;
}
