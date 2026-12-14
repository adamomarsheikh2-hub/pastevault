import { api, ApiError } from "../api.js";
import { appShell, expiryBadge, icon, publicShell, visibilityBadge } from "../components.js";
import { replaceQuery } from "../router.js";
import { state } from "../state.js";
import { domainOf, escapeHtml, formatDate, formatRelative, snippetUrl, toast } from "../utils.js";

function statePage({ code, title, emphasis, text, primaryHref, primaryLabel, secondaryHref, secondaryLabel, iconName = "file" }) {
  return `
    <div class="state-page reveal">
      <span class="state-art">${icon(iconName, "icon--lg")}</span>
      <span class="state-code">${escapeHtml(code)}</span>
      <h1>${escapeHtml(title)} <em>${escapeHtml(emphasis)}</em></h1>
      <p>${escapeHtml(text)}</p>
      <div class="state-actions">
        <a class="btn btn--primary" href="${primaryHref}" data-link>${escapeHtml(primaryLabel)}</a>
        ${secondaryHref ? `<a class="btn btn--ghost" href="${secondaryHref}" data-link>${escapeHtml(secondaryLabel)}</a>` : ""}
      </div>
    </div>`;
}

function errorContent({ status, message }) {
  if (status === 410) {
    return statePage({
      code: "Link expired",
      title: "This snippet has",
      emphasis: "faded.",
      text: "Its expiration date has passed, so the link no longer opens. The rest of your vault is right where you left it.",
      primaryHref: state.user ? "/" : "/signup",
      primaryLabel: state.user ? "Back to the vault" : "Create your own vault",
      secondaryHref: state.user ? "/new" : "/login",
      secondaryLabel: state.user ? "Save something new" : "Sign in",
      iconName: "clock",
    });
  }
  return statePage({
    code: status === 404 ? "Nothing here" : "Unavailable",
    title: status === 404 ? "This link is" : "The vault is",
    emphasis: status === 404 ? "private or gone." : "out of reach.",
    text:
      status === 404
        ? "It may belong to a private note, or it may have been deleted. Private snippets only open for their owner."
        : message || "We couldn’t load this snippet. Please try again in a moment.",
    primaryHref: state.user ? "/" : "/login",
    primaryLabel: state.user ? "Back to the vault" : "Sign in",
    secondaryHref: state.user ? "/new" : "/signup",
    secondaryLabel: state.user ? "New snippet" : "Create your vault",
    iconName: status === 404 ? "lock" : "alert",
  });
}

function buildContent(snippet) {
  if (snippet.type === "url") {
    return `
      <div class="snippet-content snippet-content--url">
        ${icon("link")}
        <a id="snippet-content-text" href="${escapeHtml(snippet.content)}" target="_blank" rel="noopener noreferrer">${escapeHtml(snippet.content)}</a>
      </div>`;
  }
  return `<pre class="snippet-content" id="snippet-content-text">${escapeHtml(snippet.content)}</pre>`;
}

function mainContent(snippet, isOwner, isGuest) {
  const contentId = "snippet-content-text";
  const creation = snippet.createdAt;
  const author = snippet.authorName || "Vault owner";
  const typeLabel = snippet.type === "url" ? "Web address" : "Plain text";

  return `
    <div class="detail-layout reveal">
      <div class="detail-main">
        <div class="detail-head">
          <div class="detail-head__meta">
            ${visibilityBadge(snippet.visibility)}
            <span class="badge ${snippet.type === "url" ? "badge--info" : ""}">${icon(snippet.type === "url" ? "link" : "file")}${snippet.type === "url" ? "Link" : "Text"}</span>
            ${expiryBadge(snippet.expiresAt)}
          </div>
          <h1>${escapeHtml(snippet.title || "Untitled snippet")}</h1>
          <div class="detail-head__sub">
            <span>Saved ${escapeHtml(formatDate(creation))}</span>
            <span class="dot"></span>
            <span>by ${escapeHtml(author)}</span>
            <span class="dot"></span>
            <span>${snippet.views} ${snippet.views === 1 ? "view" : "views"}</span>
          </div>
        </div>

        <div class="card content-card">
          <div class="content-toolbar">
            <span class="content-toolbar__label"><span class="dot"></span>${typeLabel}</span>
            <div class="content-toolbar__actions">
              <button class="btn btn--icon btn--sm" type="button" data-action="copy-content" data-target="#${contentId}" aria-label="Copy snippet content" title="Copy content">${icon("copy", "icon--sm")}</button>
              ${snippet.type === "url" ? `<a class="btn btn--icon btn--sm" href="${escapeHtml(snippet.content)}" target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open link">${icon("external", "icon--sm")}</a>` : ""}
            </div>
          </div>
          ${buildContent(snippet)}
        </div>

        <div class="detail-foot">${icon("lock")} ${isGuest ? "Stored securely in a PASTEvault account." : isOwner ? "Stored with your account. Only you control this snippet." : "This snippet lives in another vault member’s account."}</div>

        ${
          isGuest
            ? `<div class="share-cta">
                <div>
                  <h3>Keep what matters, too.</h3>
                  <p>PASTEvault gives every thought a quiet place and every link a clean address.</p>
                </div>
                <a class="btn btn--primary" href="/signup" data-link>Create your vault ${icon("arrow-right", "icon--sm")}</a>
              </div>`
            : ""
        }
      </div>

      <aside class="detail-side">
        <div class="card meta-card">
          <span class="panel-label">Details</span>
          <div class="meta-row">
            <span class="meta-row__label">${icon("lock")}Access</span>
            <span class="meta-row__value">${snippet.visibility === "public" ? "Anyone with link" : "Owner only"}</span>
          </div>
          <div class="meta-row">
            <span class="meta-row__label">${icon("clock")}Created</span>
            <span class="meta-row__value">${escapeHtml(formatRelative(creation))}</span>
          </div>
          <div class="meta-row">
            <span class="meta-row__label">${icon("clock")}Expires</span>
            <span class="meta-row__value">${snippet.expiresAt ? escapeHtml(formatDate(snippet.expiresAt)) : "Never"}</span>
          </div>
          <div class="meta-row">
            <span class="meta-row__label">${icon("eye")}Views</span>
            <span class="meta-row__value">${snippet.views}</span>
          </div>
          <div class="meta-row">
            <span class="meta-row__label">${icon("user")}Owner</span>
            <span class="meta-row__value">${escapeHtml(author)}</span>
          </div>
        </div>

        <div class="card link-card">
          <span class="panel-label">Unique share link</span>
          <div class="link-box">
            <span>${escapeHtml(snippetUrl(snippet.slug))}</span>
            <button class="btn btn--icon btn--sm" type="button" data-action="copy-link" data-slug="${escapeHtml(snippet.slug)}" data-visibility="${escapeHtml(snippet.visibility)}" aria-label="Copy share link" title="Copy link">${icon("copy", "icon--sm")}</button>
          </div>
          <button class="btn btn--secondary btn--block" type="button" data-action="copy-link" data-slug="${escapeHtml(snippet.slug)}" data-visibility="${escapeHtml(snippet.visibility)}">
            ${icon("copy", "icon--sm")} Copy share link
          </button>
          <p class="link-card__note">${
            snippet.visibility === "public"
              ? "Anyone with this link can read the snippet."
              : "Only you can open this link. Sharing it won’t grant access."
          }</p>
        </div>

        ${
          isOwner
            ? `<button class="btn btn--danger btn--block" type="button" data-action="delete-snippet" data-id="${escapeHtml(snippet.id)}" data-title="${escapeHtml(snippet.title || "Untitled snippet")}">${icon("trash", "icon--sm")} Delete snippet</button>`
            : ""
        }
      </aside>
    </div>`;
}

export async function detailView(root, { slug, initial = false } = {}) {
  if (!slug) {
    root.innerHTML = errorContent({ status: 404 });
    return;
  }

  const loading = `<div class="loading-page"><span class="spinner spinner--light"></span><p>Opening snippet…</p></div>`;
  root.innerHTML = state.user
    ? appShell({ active: "", title: "Snippet", content: loading })
    : publicShell({ content: loading });

  try {
    const { snippet } = await api.getSnippet(slug);
    const isOwner = Boolean(state.user && snippet.isOwner);
    const isGuest = !state.user;
    const content = mainContent(snippet, isOwner, isGuest);

    if (isGuest) {
      root.innerHTML = publicShell({ content });
    } else {
      root.innerHTML = appShell({ active: "", title: "Snippet", q: "", content });
    }
    document.title = `${snippet.title || "Snippet"} — PASTEvault`;

    if (snapshotCreated()) {
      toast("Snippet saved. Copy the link to share it.");
      replaceQuery({ created: null });
    }
    if (initial) {
      document.querySelector(".detail-main h1")?.setAttribute("tabindex", "-1");
    }
    if (snippet.type === "url") {
      const link = document.getElementById("snippet-content-text");
      if (link) link.title = domainOf(snippet.content);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      root.innerHTML = appShell({ active: "", title: "Snippet", content: errorContent({ status: 404 }) });
      return;
    }
    const status = error instanceof ApiError ? error.status : 0;
    const content = errorContent({ status, message: error?.message });
    if (state.user) root.innerHTML = appShell({ active: "", title: "Snippet", content });
    else root.innerHTML = publicShell({ content });
    document.title = status === 410 ? "Expired — PASTEvault" : "Not found — PASTEvault";
  }
}

function snapshotCreated() {
  return new URLSearchParams(window.location.search).get("created") === "1";
}
