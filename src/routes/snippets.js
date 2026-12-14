import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import {
  createSnippetSchema,
  listQuerySchema,
  sendError,
  validationDetails,
} from '../validation.js';

const SLUG_LENGTH = 10;
const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SNIPPETS_PER_USER = 500;
const MAX_TOTAL_CONTENT_PER_USER = 5_000_000;

function generateSlug() {
  const bytes = randomBytes(SLUG_LENGTH);
  let out = '';
  for (let i = 0; i < SLUG_LENGTH; i += 1) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function toFullSnippet(row, extra = {}) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    content: row.content,
    type: row.type,
    visibility: row.visibility,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? null,
    views: row.views,
    ...extra,
  };
}

function toListItem(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    type: row.type,
    contentPreview: row.content.length > 180 ? `${row.content.slice(0, 180)}` : row.content,
    visibility: row.visibility,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? null,
    views: row.views,
  };
}

function deriveTitle(rawTitle, content, type) {
  const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  if (title) return title;
  if (type === 'url') {
    try {
      return new URL(content.trim()).hostname || 'Untitled link';
    } catch {
      return 'Untitled link';
    }
  }
  const firstLine = content.split(/\r?\n/, 1)[0].trim();
  return firstLine ? firstLine.slice(0, 120) : 'Untitled snippet';
}

export function snippetsRouter(db) {
  const router = Router();

  router.post('/', requireAuth, (req, res, next) => {
    try {
      const parsed = createSnippetSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'invalid_input',
          'Please check the submitted fields.',
          validationDetails(parsed.error),
        );
      }
      const { type, visibility } = parsed.data;
      const rawTitle = parsed.data.title;
      const content = type === 'url' ? parsed.data.content.trim() : parsed.data.content;
      if (!content.trim().length) {
        return sendError(res, 400, 'invalid_input', 'Content is required.', {
          fieldErrors: { content: ['Content is required.'] },
        });
      }
      const title = deriveTitle(rawTitle, content, type);
      const usage = db
        .prepare(
          'SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(content)), 0) AS chars FROM snippets WHERE user_id = ?',
        )
        .get(req.user.id);
      if (
        Number(usage?.count ?? 0) >= MAX_SNIPPETS_PER_USER ||
        Number(usage?.chars ?? 0) + content.length > MAX_TOTAL_CONTENT_PER_USER
      ) {
        return sendError(
          res,
          400,
          'quota_exceeded',
          'Your vault has reached its storage limit. Delete a snippet to make room.',
        );
      }
      const now = new Date();
      const createdAt = now.toISOString();
      const expiresAt = parsed.data.expiresAt
        ? new Date(parsed.data.expiresAt).toISOString()
        : null;

      let inserted = null;
      for (let attempt = 0; attempt < 8 && !inserted; attempt += 1) {
        const slug = generateSlug();
        try {
          const result = db
            .prepare(
              `INSERT INTO snippets
                 (user_id, slug, title, content, type, visibility, created_at, expires_at, views)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            )
            .run(req.user.id, slug, title, content, type, visibility, createdAt, expiresAt);
          inserted = db
            .prepare('SELECT * FROM snippets WHERE id = ?')
            .get(Number(result.lastInsertRowid));
        } catch (err) {
          const code = String(err?.code || '');
          const message = String(err?.message || '');
          if (code.includes('CONSTRAINT') || /UNIQUE|constraint/i.test(message)) continue;
          throw err;
        }
      }
      if (!inserted) {
        return sendError(res, 500, 'server_error', 'Could not create the snippet.');
      }
      return res.status(201).json({ snippet: toFullSnippet(inserted, { isOwner: true }) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', requireAuth, (req, res, next) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query ?? {});
      if (!parsed.success) {
        return sendError(
          res,
          400,
          'invalid_input',
          'Please check the query parameters.',
          validationDetails(parsed.error),
        );
      }
      const { q, visibility, limit, offset } = parsed.data;
      const now = new Date();
      const nowIso = now.toISOString();

      const conditions = ['user_id = ?', '(expires_at IS NULL OR expires_at > ?)'];
      const params = [req.user.id, nowIso];
      if (visibility !== 'all') {
        conditions.push('visibility = ?');
        params.push(visibility);
      }
      if (q && q.trim() !== '') {
        const pattern = `%${escapeLike(q.trim().toLowerCase())}%`;
        conditions.push(
          "(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(content) LIKE ? ESCAPE '\\')",
        );
        params.push(pattern, pattern);
      }
      const where = conditions.join(' AND ');

      const totalRow = db
        .prepare(`SELECT COUNT(*) AS total FROM snippets WHERE ${where}`)
        .get(...params);
      const total = Number(totalRow?.total ?? 0);

      const rows = db
        .prepare(
          `SELECT id, slug, title, content, type, visibility, created_at, expires_at, views
             FROM snippets
            WHERE ${where}
            ORDER BY created_at DESC, id DESC
            LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset);

      const weekAhead = new Date(now.getTime() + SEVEN_DAYS_MS).toISOString();
      const statsRow = db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN visibility = 'public' THEN 1 ELSE 0 END), 0) AS public,
             COALESCE(SUM(CASE WHEN visibility = 'private' THEN 1 ELSE 0 END), 0) AS private,
             COALESCE(SUM(CASE WHEN expires_at IS NOT NULL AND expires_at > ? AND expires_at <= ?
                               THEN 1 ELSE 0 END), 0) AS expiring,
             COALESCE(SUM(views), 0) AS views
           FROM snippets
           WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)`,
        )
        .get(nowIso, weekAhead, req.user.id, nowIso);

      return res.status(200).json({
        items: rows.map(toListItem),
        total,
        stats: {
          total: Number(statsRow?.total ?? 0),
          public: Number(statsRow?.public ?? 0),
          private: Number(statsRow?.private ?? 0),
          expiring: Number(statsRow?.expiring ?? 0),
          views: Number(statsRow?.views ?? 0),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:slug', (req, res, next) => {
    try {
      const { slug } = req.params;
      if (typeof slug !== 'string' || slug.length < 1 || slug.length > 64) {
        return sendError(res, 404, 'not_found', 'Snippet not found.');
      }
      const row = db
        .prepare(
          `SELECT s.*, u.name AS author_name
             FROM snippets s JOIN users u ON u.id = s.user_id
            WHERE s.slug = ?`,
        )
        .get(slug);
      if (!row) return sendError(res, 404, 'not_found', 'Snippet not found.');

      const isOwner = req.user && req.user.id === row.user_id;
      if (row.visibility === 'private' && !isOwner) {
        return sendError(res, 404, 'not_found', 'Snippet not found.');
      }
      const nowIso = new Date().toISOString();
      if (row.expires_at && row.expires_at <= nowIso) {
        return sendError(res, 410, 'expired', 'This snippet has expired.');
      }
      db.prepare('UPDATE snippets SET views = views + 1 WHERE id = ?').run(row.id);
      const views = row.views + 1;
      return res.status(200).json({
        snippet: {
          ...toFullSnippet({ ...row, views }, { isOwner: Boolean(isOwner) }),
          authorName: row.author_name,
          sharePath: `/s/${row.slug}`,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireAuth, (req, res, next) => {
    try {
      const rawId = req.params.id;
      if (!/^\d+$/.test(rawId)) {
        return sendError(res, 404, 'not_found', 'Snippet not found.');
      }
      const id = Number(rawId);
      const row = db.prepare('SELECT id, user_id FROM snippets WHERE id = ?').get(id);
      if (!row || row.user_id !== req.user.id) {
        return sendError(res, 404, 'not_found', 'Snippet not found.');
      }
      db.prepare('DELETE FROM snippets WHERE id = ?').run(id);
      return res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
