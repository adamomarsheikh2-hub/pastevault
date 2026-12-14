# PASTEvault — Build Process and Workflow

This file records how the project was planned, built, tested, secured, documented, and published. It is written for an independent reviewer.

- **Project date:** 14 December 2026
- **Repository:** <https://github.com/adamomarsheikh2-hub/pastevault>
- **Initial published commit:** `7cd4b89`
- **Runtime used for the build:** Node.js 26.15.0, Windows 11, Git Bash
- **Application stack:** Node.js + Express 5 + built-in `node:sqlite` + vanilla ES-module SPA

## 1. Requirements and interpretation

The brief asked for a polished link/text-sharing product, not a prototype. The implementation choices were made against these requirements:

| Requirement | Implementation |
| --- | --- |
| Create snippets and URLs | Two snippet types, text or validated http(s) URL |
| Unique shareable links | Server-generated 10-character URL-safe slug per snippet |
| Copy links | Clipboard API with legacy fallback and visible confirmation |
| View previous snippets | Account-scoped dashboard with recent snippets and statistics |
| Delete snippets | Confirmation dialog; owner-only deletion endpoint |
| Search | Server-side case-insensitive title + content search, wildcard-safe SQL |
| Expiration | Presets (1h, 24h, 7d, 30d) plus custom local date/time |
| Private/public snippets | Server-enforced visibility; private snippets return 404 to non-owners |
| Persistent storage | SQLite in WAL mode with schema migrations |
| Input validation | Zod server schemas plus client-side validation |
| Secure access | scrypt passwords, hashed HTTP-only sessions, ownership checks, CSP |
| Real UI | Dashboard, create, detail, search, sidebar, responsive layouts |
| No fake controls | Every button is wired to backend behavior |
| GitHub delivery | Git initialized, secrets scanned, public repo created and verified |

## 2. Environment and stack decisions

The target folder was empty and not a Git repository. Before writing application code I checked:

- Node `v26.15.0`, npm `11.21.3`
- Python 3.12.10
- Git 2.56.1, GitHub CLI 2.105.0, authenticated with `repo` scope
- Chrome installed at `C:/Program Files/Google/Chrome/Application/chrome.exe`
- No existing GitHub repository named `pastevault`

The stack was deliberately kept small:

- **Express 5** for a real HTTP backend.
- **Node's built-in `node:sqlite`** for persistent storage without a native compile step.
- **Zod** for declarative server validation.
- **Helmet** for CSP and security headers.
- **Vanilla HTML/CSS/ES modules** for a zero-build frontend, avoiding framework and toolchain complexity.
- **Node test runner + Puppeteer Core** for API and real-browser testing.

No API keys, cloud database, or external frontend services are required.

## 3. Chronological workflow

### Phase 0 — Discovery

1. Inspected the empty project directory.
2. Verified runtime, Git, GitHub authentication, and browser availability.
3. Chose the stack and checked that the requested GitHub namespace was free.

### Phase 1 — Scaffolding

1. Created `package.json`, directories, and shared API expectations.
2. Defined a REST contract before frontend work began:
   - `/api/auth/*` for signup, login, logout, current user
   - `/api/snippets` for list/create
   - `/api/snippets/:slug` for detail
   - DELETE `/api/snippets/:id` for owner deletion
   - `/api/health` for readiness
3. Specified error shape, validation limits, cookie behavior, private-access rules, and expiration semantics.

### Phase 2 — Parallel implementation

- **Backend specialist:** built `src/`, schema/migrations, auth, validation, routes, and API tests.
- **Lead builder:** built the full frontend in `public/` while the backend was in progress.
- A contract correction was sent mid-build to add `isOwner` to snippet responses so owner-only actions could be rendered correctly.

### Phase 3 — Integration

1. Installed dependencies and started the server.
2. Ran the backend's original 18 API tests successfully.
3. Used Puppeteer screenshots to inspect the actual rendered UI.
4. Discovered a frontend runtime bug: the expiry reader returned `null` for "never" and was then treated as an object. Fixed by returning `{ value: null }`.
5. Repeated the browser journey and confirmed public snippet creation and viewing.

### Phase 4 — Visual and responsive QA

Screenshots at 1440px and 390px exposed these issues:

- Long preview text created horizontal overflow on mobile because the preview was an inline `<span>`; changed to `display: block` with overflow clipping.
- Dashboard action buttons were hidden on small screens; reorganized the mobile grid so copy/delete remain available.
- Sidebar counts were populated before the final dashboard render, then immediately erased by that render; moved the statistics update after rendering.
- Future expiry labels rounded down (“6d” instead of “7d”); future durations now round up.
- The URL input accepted `https://` with literal spaces in the host; validation now rejects whitespace before parsing.
- Mobile navigation needed a visible close control and improved focus state; added a close button and `aria-expanded`.
- The boot screen used a translating line animation; replaced it with an opacity pulse after a design-hook review flagged marquee-like auto-scrolling.
- Public-page footer icon alignment on mobile was corrected.
- The guest detail footer incorrectly mentioned “your account”; it now distinguishes guest, owner, and other-user contexts.

### Phase 5 — Test automation

Wrote `scripts/browser-check.js` to start an isolated test server and temporary SQLite database, drive Chrome, and verify 14 real user journeys. It asserts no browser console/page errors and checks mobile overflow.

### Phase 6 — Security review and hardening

An independent security review found no critical or high issues and confirmed that SQL is parameterized, private access is owner-only, all rendered user data is escaped, CSP has no inline script/style, and sessions use random hashed tokens.

Findings and responses:

1. **Medium — Unbounded authenticated storage.** Added a per-user limit of 500 snippets / approximately 5 million characters, plus a 120-requests-per-10-minute snippet creation limiter.
2. **Low — Login limiter keyed only by IP.** Changed login limiting to `IP + normalized email`; added optional `TRUST_PROXY=1` for deployments behind one trusted proxy.
3. **Low — Signup reveals whether an email exists.** Accepted as a scope trade-off: there is no email-verification pipeline, and revealing this during account creation is standard for this product scope. Signup is IP-rate-limited to reduce bulk enumeration. This limitation is documented.

### Phase 7 — Documentation and Git

1. Added `.env.example`, `.gitignore`, `.gitattributes`, and a full README.
2. Captured a curated dashboard screenshot at `docs/dashboard.png`.
3. Scanned for secrets with grep patterns; no credentials, tokens, `.env`, or private keys exist in tracked files.
4. Ran `npm run check`: **19 API tests + 14 browser journeys**, all passing.
5. Initialized Git on `main`, configured a local GitHub noreply identity, and made the initial commit.

### Phase 8 — GitHub publication

1. Re-confirmed that `adamomarsheikh2-hub/pastevault` did not exist.
2. Waited for explicit user approval before creating a public repository.
3. Created the public repo and pushed `main`.
4. Verified:
   - visibility: PUBLIC
   - default branch: `main`
   - remote SHA equals local SHA `7cd4b89`
   - 31 tracked files present on GitHub
5. Later ran the app locally for the user, then stopped the server on request.
6. Added this build log as a follow-up documentation commit.

## 4. Final architecture

```text
public SPA
  └── fetch + session cookie
        └── Express 5
              ├── Helmet CSP / origin checks / JSON-only mutations
              ├── auth (scrypt, hashed sessions)
              ├── Zod validation
              ├── ownership + visibility checks
              └── node:sqlite (WAL)
```

Key behavior:

- Passwords are salted and hashed with scrypt; verification uses `timingSafeEqual`.
- A random 256-bit session token is sent in an HTTP-only, SameSite=Lax cookie. Only its SHA-256 hash is persisted.
- Sessions expire after 30 days or on logout.
- Private snippet access checks compare the authenticated user ID with the snippet owner ID.
- Expired snippets return 410 and are excluded from listings.
- Public snippets increment view count on detail reads.
- The frontend escapes every user-controlled value before insertion into HTML.

## 5. Test evidence

Commands:

```bash
npm test
npm run test:e2e
npm run check
```

Results from the final run:

- **API integration tests:** 19 passed, 0 failed.
- **Browser journey checks:** 14 passed, 0 failed.
- **Combined check:** passed.
- Browser console/page errors during the suite: none.

Coverage includes account flows, duplicate email, unauthorized actions, text and URL creation, unique slugs, search and wildcard escaping, stats/filters, owner vs. stranger vs. guest access, expiry 410, invalid inputs, malformed/oversized JSON, content-type and origin rejection, deletion, and per-user quota.

Browser journeys verified: signup validation, public snippet creation and link copy, signed-out public viewing, private access denial, search/filter/empty states, invalid URL handling, URL snippet auto-title, dashboard stats and counts, deletion from detail and dashboard, sign-out/sign-in, mobile overflow, drawer navigation, and mobile auth.

## 6. Agent and tooling statistics

Three agent roles participated:

| Role | Work | Reported tool steps | Reported tokens |
| --- | --- | ---: | ---: |
| Lead builder | Planning, frontend, integration, QA, security changes, docs, Git | 184 main-session tool uses at cutoff | See session telemetry below |
| backend-builder | Backend, schema, auth, validation, API tests | 24 | 36,020 |
| security-reviewer | Read-only security audit | 38 | 72,526 |
| **Total specialist agents** | | **62** | **108,546** |

Main-session tool-use breakdown at the measurement cutoff: 77 Bash, 56 Edit, 22 Write, 19 Read, 3 ToolSearch, 3 TaskStop, 2 Agent, 1 SendMessage, 1 WebSearch. That is **184 unique main-session tool calls**, plus 62 specialist tool operations — **approximately 246 tool steps** overall. Some later documentation/telemetry commands are outside this cutoff.

## 7. Token usage

Local session telemetry is available in the runtime's JSONL log. At the cutoff `2026-12-14T13:16:10Z`, the main session had made **143 model requests** and processed:

| Category | Tokens |
| --- | ---: |
| Uncached input | 617,522 |
| Cached input reads | 17,534,208 |
| Output | 140,633 |
| Cache writes | 0 |
| **Total processed** | **18,292,363** |
| Input + output excluding cache reads | 758,155 |

The two specialist agents separately reported **108,546 tokens** in total. The runtime did not expose a split of their input/output/cache tokens, so they cannot be priced exactly.

## 8. API cost estimate

**Important:** the runtime did not expose a billed monetary cost. The figures below are an estimate using published DeepSeek-V4.1-Flash API list pricing at the time of writing. Actual charges depend on the account, provider, and billing plan. The runtime model ID is `deepseek/deepseek-v4.1-flash-1017`, while public pricing is listed for the DeepSeek Flash family.

Public pricing used (USD per 1M tokens):

| Tier | Cache-miss input | Cache-hit input | Output |
| --- | ---: | ---: | ---: |
| Peak | $0.30 | $0.006 | $1.20 |
| Off-peak | $0.15 | $0.003 | $0.60 |

All recorded requests occurred in the 13:00 UTC hour on Monday, which is outside the published peak windows (01:00–04:00 and 06:00–10:00 UTC).

**Main-session cost estimate:**

- Uncached input: `617,522 × $0.15 / 1M` = **$0.0926**
- Cached input: `17,534,208 × $0.003 / 1M` = **$0.0526**
- Output: `140,633 × $0.60 / 1M` = **$0.0844**
- **Off-peak total: ≈ $0.2296 (~$0.23)**
- If the same usage were billed at peak rates: **≈ $0.4592 (~$0.46)**

**Specialist agents:** 108,546 tokens with unknown composition. At the same public rates, a conservative extra estimate is **$0.02–$0.07**.

**Estimated total cost:**

- **Off-peak: approximately $0.25–$0.30**
- **Peak equivalent: approximately $0.48–$0.53**

These estimates are not an invoice. Provider usage dashboards are the authoritative source.

Pricing reference: <https://api-docs.deepseek.com/quick_start/pricing>

## 9. Known limitations

- No email verification, password-reset email flow, OAuth, teams, or billing.
- SQLite is appropriate for a single-node deployment; horizontal scaling would require another database.
- Rate limiting is in-process, so it resets on restart and is per-process only.
- Signup can reveal that an email is already registered.
- No production deployment or domain is provided; the task covered code and GitHub publication.
- Build-time token totals include the analysis performed to create this report, not just the application build; the stated cutoff makes this explicit.

## 10. Reviewer hotspots

For an independent review, the highest-value files are:

- `src/auth.js` — password hashing, sessions, cookies, rate limiting
- `src/routes/snippets.js` — ownership, quota, search, expiry, views
- `src/validation.js` — input schemas and request guards
- `src/app.js` — CSP, middleware order, static/SPA serving
- `public/js/views/*.js` — rendering and escaping
- `public/js/utils.js` — HTML escaping, copy behavior, dialog
- `test/api.test.js` and `scripts/browser-check.js` — test coverage
