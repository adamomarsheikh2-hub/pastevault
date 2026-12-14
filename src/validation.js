import { z } from 'zod';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email must be at most 254 characters.')
  .regex(EMAIL_RE, 'A valid email address is required.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(200, 'Password must be at most 200 characters.');

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters.')
  .max(60, 'Name must be at most 60 characters.');

export const signupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.').max(200),
});

export const listQuerySchema = z.object({
  q: z.string().max(100, 'Search query must be at most 100 characters.').optional(),
  visibility: z.enum(['all', 'public', 'private']).optional().default('all'),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

function futureIsoDate(value) {
  if (typeof value !== 'string' || value.length > 64) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms > Date.now();
}

export const createSnippetSchema = z
  .object({
    title: z
      .string()
      .trim()
      .max(120, 'Title must be at most 120 characters.')
      .optional(),
    content: z
      .string()
      .min(1, 'Content is required.')
      .max(100000, 'Content must be at most 100000 characters.'),
    type: z.enum(['text', 'url'], {
      error: 'Type must be "text" or "url".',
    }),
    visibility: z.enum(['public', 'private'], {
      error: 'Visibility must be "public" or "private".',
    }),
    expiresAt: z.any().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.expiresAt !== undefined && value.expiresAt !== null && !futureIsoDate(value.expiresAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiresAt'],
        message: 'expiresAt must be a valid ISO date in the future.',
      });
    }
    if (value.type === 'url') {
      const trimmed = value.content.trim();
      let parsed;
      try {
        parsed = new URL(trimmed);
      } catch {
        parsed = null;
      }
      if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
        ctx.addIssue({
          code: 'custom',
          path: ['content'],
          message: 'URL snippets must contain a valid http(s) URL.',
        });
      } else if (trimmed.length > 2048) {
        ctx.addIssue({
          code: 'custom',
          path: ['content'],
          message: 'URL must be at most 2048 characters.',
        });
      }
    }
  });

export function sendError(res, status, code, message, details) {
  const body = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  return res.status(status).json(body);
}

export function validationDetails(error) {
  const flattened = error.flatten();
  return {
    fieldErrors: flattened.fieldErrors,
    formErrors: flattened.formErrors,
  };
}

export function requireJsonContentType(req, res, next) {
  const method = req.method.toUpperCase();
  if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH' && method !== 'DELETE') {
    return next();
  }
  const hasBody =
    Number(req.headers['content-length'] || 0) > 0 ||
    req.headers['transfer-encoding'] !== undefined;
  if (!hasBody) return next();
  const type = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (type !== 'application/json' && type !== 'application/*+json') {
    return sendError(res, 415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
  next();
}

export function checkOrigin(req, res, next) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  const origin = req.headers.origin;
  if (!origin || origin === 'null') {
    if (origin === 'null') {
      return sendError(res, 403, 'forbidden', 'Cross-origin request rejected.');
    }
    return next();
  }
  let originHost;
  let originProto;
  try {
    const url = new URL(origin);
    originHost = url.host;
    originProto = url.protocol;
  } catch {
    return sendError(res, 403, 'forbidden', 'Cross-origin request rejected.');
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host || originHost !== host) {
    return sendError(res, 403, 'forbidden', 'Cross-origin request rejected.');
  }
  if (originProto !== 'http:' && originProto !== 'https:') {
    return sendError(res, 403, 'forbidden', 'Cross-origin request rejected.');
  }
  next();
}
