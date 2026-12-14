import { state } from "./state.js";
import { escapeHtml, initials, expiryLabel, formatRelative, formatDate } from "./utils.js";

export function icon(name, className = "") {
  return `<svg class="icon${className ? ` ${className}` : ""}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

export function brand({ href = "/", sub = "Private notes" } = {}) {
  return `
    <a class="sidebar__brand" href="${href}" data-link aria-label="PASTEvault home">
      <span class="brand-mark">${icon("logo")}</span>
      <span>
        <span class="brand-word">PASTE<span>vault</span></span>
        <span class="brand-sub">${escapeHtml(sub)}</span>
      </span>
    </a>`;
}

function navItem({ href, label, iconName, active, countKey }) {
  return `
    <a class="nav-item${active ? " is-active" : ""}" href="${href}" data-link${active ? ' aria-current="page"' : ""}>
      ${icon(iconName)}
      <span>${escapeHtml(label)}</span>
      ${countKey ? `<span class="nav-item__count" data-nav-count="${countKey}" hidden></span>` : ""}
    </a>`;
}

export function sidebar({ active = "overview" } = {}) {
  const user = state.user;
  return `
    <aside class="sidebar" id="app-sidebar" aria-label="Primary navigation">
      <button class="btn btn--icon sidebar__close" type="button" data-action="close-nav" aria-label="Close navigation">${icon("close", "icon--sm")}</button>
      ${brand()}
      <nav class="sidebar__nav">
        <p class="nav-label">Workspace</p>
        ${navItem({ href: "/", label: "Overview", iconName: "overview", active: active === "overview" })}
        ${navItem({ href: "/new", label: "New snippet", iconName: "plus", active: active === "new" })}
        <p class="nav-label">Library</p>
        ${navItem({ href: "/?visibility=public", label: "Public links", iconName: "globe", active: active === "public", countKey: "public" })}
        ${navItem({ href: "/?visibility=private", label: "Private notes", iconName: "lock", active: active === "private", countKey: "private" })}
      </nav>
      <div class="sidebar__spacer"></div>
      <div class="sidebar__note">
        ${icon("sparkle")}
        <p><strong>Yours by default.</strong>Private notes are locked to your account. Share only what you choose.</p>
      </div>
      <div class="sidebar__user">
        <span class="avatar" aria-hidden="true">${escapeHtml(initials(user?.name))}</span>
        <span class="sidebar__user-info">
          <span class="sidebar__user-name">${escapeHtml(user?.name || "Your vault")}</span>
          <span class="sidebar__user-email">${escapeHtml(user?.email || "")}</span>
        </span>
        <button class="btn btn--icon btn--sm" type="button" data-action="logout" aria-label="Sign out" title="Sign out">
          ${icon("logout", "icon--sm")}
        </button>
      </div>
    </aside>`;
}

export function topbar({ title = "Overview", q = "" } = {}) {
  return `
    <header class="topbar">
      <button class="btn btn--icon topbar__menu" type="button" data-action="open-nav" aria-label="Open navigation" aria-controls="app-sidebar" aria-expanded="false">
        ${icon("menu")}
      </button>
      <div class="topbar__crumb">
        <span>Vault</span>
        ${icon("chevron-right")}
        <span class="current">${escapeHtml(title)}</span>
      </div>
      <form class="topbar__search" role="search" data-global-search>
        ${icon("search")}
        <label class="sr-only" for="global-search">Search your vault</label>
        <input class="input" id="global-search" type="search" name="q" placeholder="Search your vault…" value="${escapeHtml(q)}" autocomplete="off" spellcheck="false" />
        <kbd>/</kbd>
      </form>
      <div class="topbar__actions">
        <a class="btn btn--primary btn--sm topbar__new" href="/new" data-link>
          ${icon("plus", "icon--sm")} New snippet
        </a>
      </div>
    </header>`;
}

export function appShell({ active, title, q, content }) {
  return `
    <div class="app" data-shell>
      <button class="nav-scrim" type="button" data-action="close-nav" aria-label="Close navigation" tabindex="-1"></button>
      ${sidebar({ active })}
      <div class="main">
        ${topbar({ title, q })}
        <main class="page" id="main">${content}</main>
      </div>
    </div>`;
}

export function publicShell({ content }) {
  return `
    <div class="public-shell">
      <header class="public-nav">
        <a class="public-nav__brand" href="/" data-link aria-label="PASTEvault home">
          <span class="brand-mark">${icon("logo")}</span>
          <span class="brand-word">PASTE<span>vault</span></span>
        </a>
        <div class="public-nav__actions">
          <a class="btn btn--ghost btn--sm" href="/login" data-link>Sign in</a>
          <a class="btn btn--primary btn--sm" href="/signup" data-link>Create your vault</a>
        </div>
      </header>
      <main class="public-main" id="main">${content}</main>
      <footer class="public-foot">
        <span>Shared securely through PASTEvault.</span>
        <a href="/" data-link>Keep your own snippets ${icon("arrow-up-right", "icon--sm")}</a>
      </footer>
    </div>`;
}

export function visibilityBadge(visibility) {
  return visibility === "public"
    ? `<span class="badge badge--public">${icon("globe")}Public</span>`
    : `<span class="badge badge--private">${icon("lock")}Private</span>`;
}

export function expiryBadge(expiresAt) {
  if (!expiresAt) return "";
  return `<span class="badge" title="Expires ${escapeHtml(formatDate(expiresAt))}">${icon("clock")}${escapeHtml(expiryLabel(expiresAt))}</span>`;
}

export function snippetCard(item) {
  const typeIcon = item.type === "url" ? "link" : "file";
  const typeLabel = item.type === "url" ? "Link snippet" : "Text snippet";
  return `
    <article class="snippet-card" data-snippet-id="${escapeHtml(item.id)}">
      <span class="snippet-card__type" data-type="${escapeHtml(item.type)}" title="${typeLabel}">${icon(typeIcon)}</span>
      <a class="snippet-card__main" href="/s/${escapeHtml(item.slug)}" data-link>
        <span class="snippet-card__title">${escapeHtml(item.title || "Untitled snippet")}</span>
        <span class="snippet-card__preview">${escapeHtml(item.contentPreview || "")}</span>
      </a>
      <div class="snippet-card__meta">
        ${visibilityBadge(item.visibility)}
        ${item.expiresAt ? `<span class="snippet-card__date" title="Expires ${escapeHtml(formatDate(item.expiresAt))}">${icon("clock", "icon--sm")} ${escapeHtml(expiryLabel(item.expiresAt))}</span>` : ""}
        <span class="snippet-card__date">${escapeHtml(formatRelative(item.createdAt))}</span>
      </div>
      <div class="snippet-card__actions">
        <button class="btn btn--icon btn--sm" type="button" data-action="copy-link" data-slug="${escapeHtml(item.slug)}" data-visibility="${escapeHtml(item.visibility)}" aria-label="Copy link for ${escapeHtml(item.title || "snippet")}" title="Copy link">${icon("copy", "icon--sm")}</button>
        <button class="btn btn--icon btn--sm btn--delete" type="button" data-action="delete-snippet" data-id="${escapeHtml(item.id)}" data-title="${escapeHtml(item.title || "Untitled snippet")}" aria-label="Delete ${escapeHtml(item.title || "snippet")}" title="Delete">${icon("trash", "icon--sm")}</button>
      </div>
    </article>`;
}

export function emptyState({ iconName = "file", title, text, actionHref, actionLabel, secondary = "" }) {
  return `
    <div class="empty-state">
      <span class="empty-state__icon">${icon(iconName, "icon--lg")}</span>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
      ${actionHref ? `<a class="btn btn--secondary btn--sm" href="${actionHref}" data-link>${escapeHtml(actionLabel)}</a>` : ""}
      ${secondary}
    </div>`;
}

export function statsCards(stats) {
  return `
    <section class="stats reveal reveal--2" aria-label="Vault statistics">
      <div class="card stat stat--accent">
        <div class="stat__top">${icon("file")} All snippets</div>
        <strong class="stat__value">${stats.total}</strong>
      </div>
      <div class="card stat">
        <div class="stat__top">${icon("globe")} Public links</div>
        <strong class="stat__value">${stats.public}</strong>
      </div>
      <div class="card stat">
        <div class="stat__top">${icon("lock")} Private notes</div>
        <strong class="stat__value">${stats.private}</strong>
      </div>
      <div class="card stat">
        <div class="stat__top">${icon("eye")} Total views</div>
        <strong class="stat__value">${stats.views}</strong>
      </div>
    </section>`;
}

export function formErrors(messages) {
  if (!messages?.length) return "";
  return `<div class="form-error" role="alert">${icon("alert")}<span>${messages.map(escapeHtml).join(" ")}</span></div>`;
}

export function routeError(message = "We couldn’t load this page.") {
  return `
    <div class="state-page">
      <span class="state-art">${icon("alert", "icon--lg")}</span>
      <span class="state-code">Something went wrong</span>
      <h1>A small <em>detour.</em></h1>
      <p>${escapeHtml(message)}</p>
      <a class="btn btn--secondary" href="/" data-link>Back to the vault</a>
    </div>`;
}
