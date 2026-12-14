import { api, ApiError } from "../api.js";
import { appShell, emptyState, routeError, snippetCard, statsCards } from "../components.js";
import { navigate } from "../router.js";
import { setUser, state, updateStats } from "../state.js";
import { escapeHtml, formatDate, greeting, firstName, plural } from "../utils.js";

function skeleton() {
  const rows = Array.from({ length: 5 }, () => `
    <div class="skeleton-row">
      <div class="skeleton skeleton-row__icon"></div>
      <div class="skeleton-row__lines">
        <div class="skeleton skeleton-row__title"></div>
        <div class="skeleton skeleton-row__preview"></div>
      </div>
      <div class="skeleton skeleton-row__badge"></div>
    </div>`).join("");
  return `
    <div class="reveal">
      <div class="dash-greeting"><span class="dot"></span><span class="skeleton skeleton-greeting"></span></div>
      <div class="dash-intro"><div class="skeleton skeleton-headline"></div></div>
      <div class="stats stats--loading">
        ${Array.from({ length: 4 }, () => '<div class="card stat skeleton"></div>').join("")}
      </div>
      <div class="snippet-list">${rows}</div>
    </div>`;
}

function filterHref(visibility, q) {
  const params = new URLSearchParams();
  if (visibility !== "all") params.set("visibility", visibility);
  if (q) params.set("q", q);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export async function dashboardView(root, { initial = false } = {}) {
  if (!state.user) {
    navigate(`/login?next=${encodeURIComponent("/")}`, { replace: true });
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const q = (params.get("q") || "").trim().slice(0, 100);
  const rawVisibility = params.get("visibility");
  const visibility = ["public", "private"].includes(rawVisibility) ? rawVisibility : "all";
  const active = visibility === "public" ? "public" : visibility === "private" ? "private" : "overview";

  root.innerHTML = appShell({ active, title: "Overview", q, content: skeleton() });

  try {
    const data = await api.listSnippets({ q, visibility });
    const totalShown = data.items.length;
    const dateLine = formatDate(new Date(), { long: true }).toUpperCase();

    const filter = (value, label) => {
      const selected = visibility === value;
      return `<a class="filter-tab${selected ? " is-active" : ""}" href="${filterHref(value, q)}" data-link${selected ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
    };

    const searchContext = q
      ? `<div class="search-context">
          ${'<svg class="icon" aria-hidden="true"><use href="#i-search"></use></svg>'}
          <span>Results for <strong>“${escapeHtml(q)}”</strong></span>
          <a href="${filterHref(visibility, "")}" data-link aria-label="Clear search"><svg class="icon icon--sm" aria-hidden="true"><use href="#i-close"></use></svg></a>
        </div>`
      : "";

    let listContent;
    if (data.items.length) {
      listContent = `<div class="snippet-list reveal reveal--2">${data.items.map(snippetCard).join("")}</div>`;
    } else if (q) {
      listContent = emptyState({
        iconName: "search",
        title: "No matches in the vault",
        text: `Nothing matched “${q}”. Try a different title, link or phrase.`,
        actionHref: filterHref(visibility, ""),
        actionLabel: "Clear search",
      });
    } else if (visibility === "public") {
      listContent = emptyState({
        iconName: "globe",
        title: "No public links yet",
        text: "Public snippets get a shareable link that anyone can open. Create one when you’re ready to share.",
        actionHref: "/new",
        actionLabel: "Create a snippet",
      });
    } else if (visibility === "private") {
      listContent = emptyState({
        iconName: "lock",
        title: "No private notes yet",
        text: "Private snippets stay locked to your account. They’re the quiet, unfinished thoughts.",
        actionHref: "/new",
        actionLabel: "Write a private note",
      });
    } else {
      listContent = emptyState({
        iconName: "file",
        title: "Your vault is empty",
        text: "Keep a link, a quote, a recipe or a passing idea. It takes less than a minute.",
        actionHref: "/new",
        actionLabel: "Create your first snippet",
      });
    }

    const shownLabel = data.total > totalShown ? `${totalShown} of ${data.total}` : String(totalShown);

    root.innerHTML = appShell({
      active,
      title: "Overview",
      q,
      content: `
        <div class="dash-intro reveal">
          <div class="dash-greeting"><span class="dot"></span> ${escapeHtml(dateLine)} <span class="dot"></span> ${escapeHtml(greeting())}, ${escapeHtml(firstName(state.user.name))}</div>
          <h1 class="page-title">Your vault, <em>at a glance.</em></h1>
          <p class="page-sub">Every link, quote and fleeting thought — safely kept and ready when you need it.</p>
        </div>

        ${statsCards(data.stats)}

        ${searchContext}

        <div class="list-head reveal reveal--2">
          <div class="list-head__left">
            <h2 class="section-title">${q ? "Search results" : "Recent snippets"}</h2>
            <span class="list-head__count">${shownLabel}</span>
          </div>
          <div class="filters" role="group" aria-label="Filter snippets">
            ${filter("all", "All")}
            ${filter("public", "Public")}
            ${filter("private", "Private")}
          </div>
        </div>
        ${listContent}
      `,
    });

    updateStats(data.stats);
    document.title = q ? `Search — PASTEvault` : "Overview — PASTEvault";
    if (initial) {
      const search = document.getElementById("global-search");
      if (q && search) search.setSelectionRange(q.length, q.length);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      setUser(null);
      navigate(`/login?next=${encodeURIComponent("/")}`, { replace: true });
      return;
    }
    root.innerHTML = appShell({
      active,
      title: "Overview",
      q,
      content: routeError(error?.message || "The vault could not be loaded."),
    });
  }
}
