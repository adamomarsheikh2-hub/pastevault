import { Router } from 'express';
import {
  buildSessionCookie,
  clearSessionCookie,
  createSession,
  hashPassword,
  readSessionToken,
  revokeSession,
  toPublicUser,
  verifyPassword,
} from '../auth.js';
import {
  loginSchema,
  sendError,
  signupSchema,
  validationDetails,
} from '../validation.js';

let dummyCredentials = null;
async function getDummyCredentials() {
  if (!dummyCredentials) dummyCredentials = await hashPassword('dummy-password-value');
  return dummyCredentials;
}

export function authRouter(db) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'invalid_input',
          'Please check the submitted fields.',
          validationDetails(parsed.error),
        );
      }
      const { name, email, password } = parsed.data;
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        return sendError(res, 409, 'email_taken', 'An account with this email already exists.');
      }
      const { hash, salt } = await hashPassword(password);
      const createdAt = new Date().toISOString();
      let userId;
      try {
        const result = db
          .prepare(
            'INSERT INTO users (name, email, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)',
          )
          .run(name, email, hash, salt, createdAt);
        userId = Number(result.lastInsertRowid);
      } catch (err) {
        if (String(err?.code || '').includes('CONSTRAINT') || /UNIQUE/i.test(String(err?.message))) {
          return sendError(res, 409, 'email_taken', 'An account with this email already exists.');
        }
        throw err;
      }
      const { token } = createSession(db, userId);
      res.set('Set-Cookie', buildSessionCookie(token));
      return res.status(201).json({
        user: { id: userId, name, email, createdAt },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'invalid_input',
          'Please check the submitted fields.',
          validationDetails(parsed.error),
        );
      }
      const { email, password } = parsed.data;
      const user = db
        .prepare(
          'SELECT id, name, email, password_hash, password_salt, created_at FROM users WHERE email = ?',
        )
        .get(email);
      const valid = user
        ? await verifyPassword(password, user.password_hash, user.password_salt)
        : await verifyPassword(
            password,
            (await getDummyCredentials()).hash,
            (await getDummyCredentials()).salt,
          );
      if (!user || !valid) {
        return sendError(res, 401, 'invalid_credentials', 'Invalid email or password.');
      }
      const { token } = createSession(db, user.id);
      res.set('Set-Cookie', buildSessionCookie(token));
      return res.status(200).json({ user: toPublicUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (req, res, next) => {
    try {
      const token = readSessionToken(req);
      if (token) revokeSession(db, token);
      res.set('Set-Cookie', clearSessionCookie());
      return res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', (req, res) => {
    return res.status(200).json({ user: req.user ?? null });
  });

  return router;
}
