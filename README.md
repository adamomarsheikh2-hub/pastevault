# PASTEvault

**Every link. Every note. Kept.**

PASTEvault is a calm, private home for the text snippets and links you want to keep. Write something down, save a URL, then share it as a clean, unique link — or keep it locked to your account.

![PASTEvault dashboard](docs/dashboard.png)

## Features

- **Text and link snippets** with titles, previews and full detail pages.
- **Unique shareable URLs** for every snippet, generated server-side.
- **Public and private visibility** — private snippets are only readable by their owner.
- **Optional expiry dates** — presets from one hour to 30 days, or a custom date and time.
- **Search and filters** across snippet titles and content, with All / Public / Private views.
- **Dashboard** with live totals, view counts and recent snippets.
- **One-click copying** for share links and snippet content.
- **Delete with confirmation**, restricted to the snippet owner.
- **Premium dark UI** with responsive sidebar navigation, keyboard search and accessible states.
- **Real accounts** with scrypt-hashed passwords and HTTP-only sessions.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 22.9+ |
| Server | Express 5 |
| Database | SQLite via Node's built-in `node:sqlite` |
| Validation | Zod |
| Security middleware | Helmet (strict CSP) |
| Frontend | Vanilla ES modules, HTML and CSS — no build step |
| Tests | Node test runner + Puppeteer-driven browser journeys |

## Architecture

```text
Browser (SPA)
  └── fetch, same-site session cookie
        └── Express JSON API
              ├── auth + ownership checks
              ├── Zod input validation
              └── node:sqlite
                    └── data/pastevault.db (WAL mode)
```

The public directory is served by Express, with a single-page-app fallback for non-API GET routes. API requests are never served the SPA shell.

**Data model:** `users`, `sessions` and `snippets`, with foreign keys and indexes for ownership, slug and expiry lookups.

**Sessions:** a 256-bit random token is set in an `HttpOnly`, `SameSite=Lax` cookie. Only its SHA-256 hash is stored in the database, and sessions expire after 30 days or on sign-out.

**Access:** snippet visibility and ownership are enforced on the server. A private snippet returns `404` to anyone other than its owner, so its existence is not disclosed. Expired snippets return `410`.

## Getting started

### Requirements

- Node.js **22.9 or newer** (the project uses `node:sqlite` and `--env-file-if-exists`)
- npm 10+
- A Chromium-based browser only if you want to run the end-to-end suite

### Install and run

```bash
git clone https://github.com/adamomarsheikh2-hub/pastevault.git
cd pastevault
npm install
cp .env.example .env
npm start
```

On Windows PowerShell, copy the environment file with:

```powershell
Copy-Item .env.example .env
```

Open <http://localhost:3000>, create an account, and start saving. No seeded or demo account is required; accounts are created through the sign-up screen. The SQLite database is created automatically at `data/pastevault.db`.

### Environment variables

Copy `.env.example` to `.env`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `NODE_ENV` | `development` | In `production`, session cookies are marked `Secure` |
| `DATABASE_PATH` | `./data/pastevault.db` | SQLite database location |
| `TRUST_PROXY` | `0` | Set to `1` only behind one trusted reverse proxy |

`.env` and database files are ignored by Git. The project contains no third-party API keys.

### Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the server |
| `npm run dev` | Start with Node's watch mode |
| `npm test` | Run API integration tests |
| `npm run test:e2e` | Run browser journeys against an isolated server and database |
| `npm run check` | Run both test suites |

## API

All request and response bodies are JSON. Errors use a consistent shape:

```json
{ "error": { "code": "invalid_input", "message": "Please check the submitted fields." } }
```

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Create an account and session |
| `POST` | `/api/auth/login` | Public | Sign in |
| `POST` | `/api/auth/logout` | Public | Revoke the current session |
| `GET` | `/api/auth/me` | Cookie | Current user or `null` |
| `GET` | `/api/snippets` | Auth | List, search and filter the user's snippets |
| `POST` | `/api/snippets` | Auth | Create a snippet |
| `GET` | `/api/snippets/:slug` | Public / owner | Read a snippet; private requires ownership |
| `DELETE` | `/api/snippets/:id` | Auth / owner | Delete a snippet |
| `GET` | `/api/health` | Public | Health check |

## Testing

### API integration tests

```bash
npm test
```

The suite runs against a temporary SQLite database and covers:

- Sign-up, login, logout and session revocation
- Duplicate accounts and generic invalid-credential responses
- Unauthorized creation/deletion
- Text and URL snippets, automatic URL titles and unique slug generation
- Listing, statistics, search and wildcard-safe queries
- Public and private retrieval, including owner vs. guest vs. other-user access
- Expiry (`410`) and exclusion of expired snippets from listings
- Invalid inputs, malformed JSON, oversized bodies, wrong content types and cross-origin requests
- Per-user snippet quota enforcement

**Current result: 19 tests passing.**

### Browser journeys

```bash
npm run test:e2e
```

This starts a dedicated server on port `3217` with a temporary database, then uses Chrome to verify:

- Sign-up validation and account creation
- Public snippet creation, unique link generation and link copying
- Guest access to public snippets
- Private snippets blocked from guests
- Search, filters and empty results
- Invalid text and URL input
- URL snippets and dashboard statistics
- Deletion from both detail and dashboard
- Sign-out and sign-in
- Mobile layout, no horizontal overflow, and navigation drawer

**Current result: 14 browser journey checks passing.** Screenshots are written to the git-ignored `shots/` folder.

Set `CHROME_PATH` if Chrome is not in a standard location, or `E2E_PORT` to change the test port.

## Security notes

- Passwords are salted and hashed with **scrypt**; plaintext passwords are never stored.
- Session tokens are random, HTTP-only and stored only as hashes. Logging out revokes the token.
- Every snippet mutation checks ownership server-side; private snippets are not disclosed to non-owners.
- All content is rendered as text in the frontend. Templates escape every user-controlled value.
- The server validates input with Zod: lengths, enums, URLs and future expiration dates.
- Helmet applies a strict Content Security Policy with no inline scripts or styles.
- JSON-only mutations, `SameSite=Lax` cookies, origin checks and rate limits reduce CSRF and brute-force risk.
- Accounts are bounded to 500 snippets and roughly 5 million characters of content to protect disk capacity. Auth and creation routes are rate-limited.
- For production, serve over HTTPS so `Secure` cookies work, place the SQLite data directory on persistent storage, and back it up.

## Project structure

```text
pastevault/
├── src/
│   ├── app.js            # Express app, security headers, static/SPA serving
│   ├── index.js          # Server entry and graceful shutdown
│   ├── db.js             # SQLite schema and migrations
│   ├── auth.js           # Password hashing, sessions, rate limiting
│   ├── validation.js     # Zod schemas and request guards
│   └── routes/
│       ├── auth.js
│       └── snippets.js
├── public/
│   ├── index.html        # App shell and SVG icon sprite
│   ├── css/              # Foundations, layout, pages
│   └── js/               # API client, router, components, views
├── test/api.test.js      # API integration suite
├── scripts/browser-check.js
├── .env.example
└── package.json
```

## Design

The interface uses a near-black canvas, warm ivory type, a single chartreuse accent and a restrained serif italic for emphasis. It is built with system fonts and inline SVG icons, so the app works without external font or asset requests. Layouts collapse cleanly to mobile, with an off-canvas navigation drawer and touch-friendly actions.

## Scope

PASTEvault intentionally focuses on doing one job well: saving and sharing snippets. It does not include email verification, password reset emails, OAuth or team workspaces. There are no placeholder buttons or simulated features — every control in the interface is wired to the API.
