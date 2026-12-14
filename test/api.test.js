import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';

let app;
let server;
let base;
let tmpDir;

const cookies = {};
const userIds = {};

function cookieFrom(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const raw of list) {
    if (raw.startsWith('pv_session=')) return raw.split(';')[0];
  }
  return null;
}

async function api(path, options = {}) {
  const { method = 'GET', body, cookie, headers = {}, rawBody } = options;
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    h['content-type'] ??= 'application/json';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    h['content-type'] ??= 'application/json';
  }
  const res = await fetch(base + path, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { res, status: res.status, json, cookie: cookieFrom(res) };
}

async function signup(name, email, password = 'correct horse battery') {
  return api('/api/auth/signup', { method: 'POST', body: { name, email, password } });
}

async function createSnippet(cookie, payload) {
  return api('/api/snippets', { method: 'POST', cookie, body: payload });
}

before(async () => {
  process.env.NODE_ENV = 'test';
  tmpDir = mkdtempSync(join(tmpdir(), 'pastevault-test-'));
  app = createApp({ dbPath: join(tmpDir, 'test.db') });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

  for (const [key, name, email] of [
    ['alice', 'Alice Anderson', 'alice@example.com'],
    ['bob', 'Bob Brown', 'bob@example.com'],
    ['erin', 'Erin Evans', 'erin@example.com'],
  ]) {
    const out = await signup(name, email);
    assert.equal(out.status, 201, `signup ${key}`);
    cookies[key] = out.cookie;
    userIds[key] = out.json.user.id;
  }
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (app) app.locals.closeDb();
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* Windows may hold WAL handles briefly */
  }
});

test('GET /api/health returns ok', async () => {
  const out = await api('/api/health');
  assert.equal(out.status, 200);
  assert.deepEqual(out.json, { status: 'ok' });
});

test('signup creates user, lowercases email, sets session cookie', async () => {
  const out = await signup('Mixed Case', 'Mixed@Case.COM', 'long-enough-pass');
  assert.equal(out.status, 201);
  assert.equal(out.json.user.name, 'Mixed Case');
  assert.equal(out.json.user.email, 'mixed@case.com');
  assert.equal(typeof out.json.user.id, 'number');
  assert.ok(!('password_hash' in out.json.user));
  assert.ok(out.cookie.startsWith('pv_session='));
  assert.ok(!out.json.user.passwordHash);

  const me = await api('/api/auth/me', { cookie: out.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, 'mixed@case.com');

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'MIXED@case.com', password: 'long-enough-pass' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.id, out.json.user.id);
});

test('signup rejects duplicate email (case-insensitive)', async () => {
  const out = await signup('Imposter', 'ALICE@EXAMPLE.COM');
  assert.equal(out.status, 409);
  assert.equal(out.json.error.code, 'email_taken');
});

test('signup validates name, email and password', async () => {
  const cases = [
    { name: 'A', email: 'ok@example.com', password: 'long-enough-pass' },
    { name: 'Valid Name', email: 'not-an-email', password: 'long-enough-pass' },
    { name: 'Valid Name', email: 'ok2@example.com', password: 'short' },
  ];
  for (const body of cases) {
    const out = await api('/api/auth/signup', { method: 'POST', body });
    assert.equal(out.status, 400);
    assert.equal(out.json.error.code, 'invalid_input');
    assert.ok(out.json.error.details);
  }
});

test('login rejects bad credentials generically', async () => {
  const wrongPass = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'wrong-password' },
  });
  assert.equal(wrongPass.status, 401);
  assert.equal(wrongPass.json.error.code, 'invalid_credentials');

  const unknown = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'nobody@example.com', password: 'wrong-password' },
  });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.json.error.code, 'invalid_credentials');
  assert.equal(unknown.json.error.message, wrongPass.json.error.message);
});

test('me is null when signed out, logout revokes session', async () => {
  const guest = await api('/api/auth/me');
  assert.equal(guest.status, 200);
  assert.equal(guest.json.user, null);

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@example.com', password: 'correct horse battery' },
  });
  assert.equal(login.status, 200);
  const session = login.cookie;
  assert.ok(session);

  const logout = await api('/api/auth/logout', { method: 'POST', cookie: session });
  assert.equal(logout.status, 204);
  assert.ok(String(logout.res.headers.get('set-cookie')).includes('Max-Age=0'));

  const me = await api('/api/auth/me', { cookie: session });
  assert.equal(me.json.user, null);

  const anonLogout = await api('/api/auth/logout', { method: 'POST' });
  assert.equal(anonLogout.status, 204);
});

test('snippet creation requires authentication', async () => {
  const out = await createSnippet(null, {
    content: 'hello',
    type: 'text',
    visibility: 'private',
  });
  assert.equal(out.status, 401);
  assert.equal(out.json.error.code, 'unauthorized');

  const del = await api('/api/snippets/1', { method: 'DELETE' });
  assert.equal(del.status, 401);
});

test('creates text and url snippets with correct defaults', async () => {
  const text = await createSnippet(cookies.alice, {
    title: 'Groceries',
    content: 'milk and eggs',
    type: 'text',
    visibility: 'private',
  });
  assert.equal(text.status, 201);
  const t = text.json.snippet;
  assert.equal(t.title, 'Groceries');
  assert.equal(t.content, 'milk and eggs');
  assert.equal(t.type, 'text');
  assert.equal(t.visibility, 'private');
  assert.equal(t.views, 0);
  assert.equal(t.isOwner, true);
  assert.equal(t.expiresAt, null);
  assert.match(t.slug, /^[A-Za-z0-9_-]{10}$/);

  const url = await createSnippet(cookies.alice, {
    content: '  https://example.com/path?x=1  ',
    type: 'url',
    visibility: 'public',
  });
  assert.equal(url.status, 201);
  const u = url.json.snippet;
  assert.equal(u.title, 'example.com');
  assert.equal(u.content, 'https://example.com/path?x=1');
  assert.equal(u.type, 'url');
  assert.equal(u.visibility, 'public');
});

test('rejects invalid snippet input', async () => {
  const cases = [
    { content: '', type: 'text', visibility: 'private' },
    { content: '   \n\t ', type: 'text', visibility: 'private' },
    { content: 'x', type: 'text', visibility: 'friends' },
    { content: 'x', type: 'image', visibility: 'public' },
    { content: 'ftp://example.com/file', type: 'url', visibility: 'public' },
    { content: 'not a url', type: 'url', visibility: 'public' },
    { content: 'x', type: 'text', visibility: 'public', expiresAt: '2020-01-01T00:00:00Z' },
    { content: 'x', type: 'text', visibility: 'public', expiresAt: 'not-a-date' },
  ];
  for (const body of cases) {
    const out = await createSnippet(cookies.alice, body);
    assert.equal(out.status, 400, JSON.stringify(body));
    assert.equal(out.json.error.code, 'invalid_input');
  }
});

test('generates unique url-safe slugs', async () => {
  const slugs = new Set();
  for (let i = 0; i < 8; i += 1) {
    const out = await createSnippet(cookies.alice, {
      content: `snippet body ${i}`,
      type: 'text',
      visibility: 'private',
    });
    assert.equal(out.status, 201);
    slugs.add(out.json.snippet.slug);
  }
  assert.equal(slugs.size, 8);
  for (const slug of slugs) assert.match(slug, /^[A-Za-z0-9_-]{10}$/);
});

test('enforces a per-user snippet quota', async () => {
  const account = await signup('Quota Tester', 'quota@example.com');
  assert.equal(account.status, 201);
  const userId = account.json.user.id;
  const db = app.locals.db;
  const insert = db.prepare(
    `INSERT INTO snippets (user_id, slug, title, content, type, visibility, created_at)
     VALUES (?, ?, ?, ?, 'text', 'private', ?)`,
  );
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (let index = 0; index < 500; index += 1) {
      insert.run(userId, `quota${String(index).padStart(5, '0')}`, 'Quota filler', 'x', now);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const out = await createSnippet(account.cookie, {
    content: 'one too many',
    type: 'text',
    visibility: 'private',
  });
  assert.equal(out.status, 400);
  assert.equal(out.json.error.code, 'quota_exceeded');
});

test('listing returns previews, stats, filters and wildcard-safe search', async () => {
  await createSnippet(cookies.erin, {
    title: 'Alpha Note',
    content: 'Alpha Beta and Gamma',
    type: 'text',
    visibility: 'public',
  });
  await createSnippet(cookies.erin, {
    title: 'Visible Link',
    content: 'https://docs.example.org/guide',
    type: 'url',
    visibility: 'public',
  });
  await createSnippet(cookies.erin, {
    title: 'Secret Note',
    content: 'hidden content',
    type: 'text',
    visibility: 'private',
  });
  await createSnippet(cookies.erin, {
    title: 'Percent Note',
    content: '100% complete',
    type: 'text',
    visibility: 'private',
  });
  await createSnippet(cookies.erin, {
    title: 'Underscore Note',
    content: 'under_score value',
    type: 'text',
    visibility: 'private',
  });
  await createSnippet(cookies.erin, {
    title: 'Long Note',
    content: 'L'.repeat(500),
    type: 'text',
    visibility: 'private',
  });
  await createSnippet(cookies.erin, {
    title: 'Expiring Soon',
    content: 'goes away',
    type: 'text',
    visibility: 'public',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });

  const all = await api('/api/snippets', { cookie: cookies.erin });
  assert.equal(all.status, 200);
  assert.equal(all.json.total, 7);
  assert.equal(all.json.items.length, 7);
  assert.equal(all.json.stats.total, 7);
  assert.equal(all.json.stats.public, 3);
  assert.equal(all.json.stats.private, 4);
  assert.equal(all.json.stats.expiring, 1);
  assert.equal(all.json.stats.views, 0);
  for (const item of all.json.items) {
    assert.ok(item.contentPreview.length <= 180);
    assert.equal(item.content, undefined);
  }

  const searchLower = await api('/api/snippets?q=alpha', { cookie: cookies.erin });
  assert.equal(searchLower.json.total, 1);
  const searchUpper = await api('/api/snippets?q=ALPHA', { cookie: cookies.erin });
  assert.equal(searchUpper.json.total, 1);

  const percent = await api('/api/snippets?q=100%25', { cookie: cookies.erin });
  assert.equal(percent.json.total, 1);

  const wildcard = await api('/api/snippets?q=%25', { cookie: cookies.erin });
  assert.equal(wildcard.json.total, 1);

  const underscore = await api('/api/snippets?q=_', { cookie: cookies.erin });
  assert.equal(underscore.json.total, 1);

  const publicOnly = await api('/api/snippets?visibility=public', { cookie: cookies.erin });
  assert.equal(publicOnly.json.total, 3);
  assert.ok(publicOnly.json.items.every((s) => s.visibility === 'public'));

  const page = await api('/api/snippets?limit=2&offset=1', { cookie: cookies.erin });
  assert.equal(page.json.items.length, 2);
  assert.equal(page.json.total, 7);

  const otherUser = await api('/api/snippets', { cookie: cookies.bob });
  assert.equal(otherUser.json.total, 0);

  const badLimit = await api('/api/snippets?limit=500', { cookie: cookies.erin });
  assert.equal(badLimit.status, 400);
});

test('public snippet is readable signed out and increments views', async () => {
  const created = await createSnippet(cookies.alice, {
    title: 'Public note',
    content: 'Anyone can read this',
    type: 'text',
    visibility: 'public',
  });
  const slug = created.json.snippet.slug;

  const first = await api(`/api/snippets/${slug}`);
  assert.equal(first.status, 200);
  assert.equal(first.json.snippet.authorName, 'Alice Anderson');
  assert.equal(first.json.snippet.sharePath, `/s/${slug}`);
  assert.equal(first.json.snippet.views, 1);
  assert.equal(first.json.snippet.isOwner, false);

  const second = await api(`/api/snippets/${slug}`, { cookie: cookies.bob });
  assert.equal(second.json.snippet.views, 2);
  assert.equal(second.json.snippet.isOwner, false);

  const ownerView = await api(`/api/snippets/${slug}`, { cookie: cookies.alice });
  assert.equal(ownerView.json.snippet.isOwner, true);

  const missing = await api('/api/snippets/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, 'not_found');
});

test('private snippet is only visible to its owner', async () => {
  const created = await createSnippet(cookies.alice, {
    title: 'Private note',
    content: 'owner only',
    type: 'text',
    visibility: 'private',
  });
  const snippet = created.json.snippet;

  const guest = await api(`/api/snippets/${snippet.slug}`);
  assert.equal(guest.status, 404);
  assert.equal(guest.json.error.code, 'not_found');

  const stranger = await api(`/api/snippets/${snippet.slug}`, { cookie: cookies.bob });
  assert.equal(stranger.status, 404);

  const owner = await api(`/api/snippets/${snippet.slug}`, { cookie: cookies.alice });
  assert.equal(owner.status, 200);
  assert.equal(owner.json.snippet.content, 'owner only');
  assert.equal(owner.json.snippet.isOwner, true);
});

test('delete is restricted to the owner', async () => {
  const created = await createSnippet(cookies.alice, {
    title: 'Temp',
    content: 'delete me',
    type: 'text',
    visibility: 'private',
  });
  const { id, slug } = created.json.snippet;

  const stranger = await api(`/api/snippets/${id}`, {
    method: 'DELETE',
    cookie: cookies.bob,
  });
  assert.equal(stranger.status, 404);

  const guest = await api(`/api/snippets/${id}`, { method: 'DELETE' });
  assert.equal(guest.status, 401);

  const owner = await api(`/api/snippets/${id}`, {
    method: 'DELETE',
    cookie: cookies.alice,
  });
  assert.equal(owner.status, 204);

  const gone = await api(`/api/snippets/${slug}`);
  assert.equal(gone.status, 404);

  const again = await api(`/api/snippets/${id}`, {
    method: 'DELETE',
    cookie: cookies.alice,
  });
  assert.equal(again.status, 404);
});

test('expired snippets return 410 and are hidden from listings', async () => {
  const past = new Date(Date.now() - 60 * 1000).toISOString();
  const result = app.locals.db
    .prepare(
      `INSERT INTO snippets (user_id, slug, title, content, type, visibility, created_at, expires_at, views)
       VALUES (?, ?, ?, ?, 'text', 'public', ?, ?, 0)`,
    )
    .run(userIds.alice, 'expiredslug1', 'Expired', 'too late', past, past);
  assert.ok(result.lastInsertRowid);

  const out = await api('/api/snippets/expiredslug1');
  assert.equal(out.status, 410);
  assert.equal(out.json.error.code, 'expired');

  const list = await api('/api/snippets', { cookie: cookies.alice });
  assert.equal(list.status, 200);
  assert.ok(!list.json.items.some((s) => s.slug === 'expiredslug1'));
});

test('mutating routes reject wrong content types and cross-origin', async () => {
  const wrongType = await api('/api/auth/login', {
    method: 'POST',
    rawBody: JSON.stringify({ email: 'alice@example.com', password: 'correct horse battery' }),
    headers: { 'content-type': 'text/plain' },
  });
  assert.equal(wrongType.status, 415);
  assert.equal(wrongType.json.error.code, 'unsupported_media_type');

  const crossOrigin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'correct horse battery' },
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.json.error.code, 'forbidden');

  const sameOrigin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'correct horse battery' },
    headers: { origin: base },
  });
  assert.equal(sameOrigin.status, 200);
});

test('invalid JSON and oversize bodies get clean errors', async () => {
  const badJson = await api('/api/auth/login', {
    method: 'POST',
    rawBody: '{"email": not json',
  });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.error.code, 'invalid_json');

  const huge = JSON.stringify({ content: 'a'.repeat(210 * 1024), type: 'text', visibility: 'private' });
  const oversize = await api('/api/snippets', {
    method: 'POST',
    cookie: cookies.alice,
    rawBody: huge,
  });
  assert.equal(oversize.status, 413);
  assert.equal(oversize.json.error.code, 'payload_too_large');
});

test('unknown api routes return json 404 without internals', async () => {
  const out = await api('/api/does-not-exist');
  assert.equal(out.status, 404);
  assert.equal(out.json.error.code, 'not_found');
  assert.ok(!('stack' in out.json.error));
});
