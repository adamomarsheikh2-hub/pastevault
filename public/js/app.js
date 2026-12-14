import { api, ApiError } from "./api.js";
import { appShell, publicShell } from "./components.js";
import { closeNavigation, navigate, openNavigation, parseRoute, refresh, startRouter } from "./router.js";
import { setUser, state } from "./state.js";
import { authView } from "./views/auth.js";
import { createView } from "./views/create.js";
import { dashboardView } from "./views/dashboard.js";
import { detailView } from "./views/detail.js";
import {
  confirmDialog,
  copyText,
  escapeHtml,
  flashCopied,
  snippetUrl,
  toast,
} from "./utils.js";

const root = document.getElementById("app");

function notFoundView() {
  const content = `
    <div class="state-page reveal">
      <span class="state-art"><svg class="icon icon--lg" aria-hidden="true"><use href="#i-alert"></use></svg></span>
      <span class="state-code">404 — Off the map</span>
      <h1>This page isn’t <em>here.</em></h1>
      <p>The address may be mistyped, or the page may have moved. Your vault is still right where you left it.</p>
      <div class="state-actions">
        <a class="btn btn--primary" href="${state.user ? "/" : "/login"}" data-link>${state.user ? "Back to the vault" : "Sign in"}</a>
        ${state.user ? '<a class="btn btn--ghost" href="/new" data-link>New snippet</a>' : '<a class="btn btn--ghost" href="/signup" data-link>Create a vault</a>'}
      </div>
    </div>`;
  root.innerHTML = state.user
    ? appShell({ active: "", title: "Not found", content })
    : publicShell({ content });
  document.title = "Page not found — PASTEvault";
}

async function renderRoute({ scroll = true } = {}) {
  const route = parseRoute();
  if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
  closeNavigation();

  if (route.name === "auth") {
    authView(root, route);
    return;
  }
  if (route.name === "dashboard") {
    await dashboardView(root);
    return;
  }
  if (route.name === "create") {
    await createView(root);
    return;
  }
  if (route.name === "detail") {
    await detailView(root, route);
    return;
  }
  notFoundView();
}

function wireSearch() {
  document.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-global-search]");
    if (!form) return;
    event.preventDefault();
    const q = new FormData(form).get("q")?.toString().trim().slice(0, 100) || "";
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const query = params.toString();
    navigate(query ? `/?${query}` : "/");
  });
}

function wireActions() {
  document.addEventListener("click", async (event) => {
    const actionNode = event.target.closest("[data-action]");
    if (!actionNode) return;
    const action = actionNode.dataset.action;

    if (action === "open-nav") {
      event.preventDefault();
      openNavigation();
      return;
    }
    if (action === "close-nav") {
      event.preventDefault();
      closeNavigation();
      return;
    }
    if (action === "logout") {
      event.preventDefault();
      actionNode.disabled = true;
      try {
        await api.logout();
      } catch {
        /* Clear the client session regardless; the cookie expires server-side. */
      }
      setUser(null);
      toast("You’re signed out.");
      navigate("/login", { replace: true });
      return;
    }
    if (action === "copy-link") {
      const slug = actionNode.dataset.slug;
      if (!slug) return;
      const copied = await copyText(snippetUrl(slug));
      if (copied) {
        toast(actionNode.dataset.visibility === "private" ? "Link copied. Only you can open it." : "Share link copied to clipboard.");
        if (actionNode.classList.contains("btn--icon")) flashCopied(actionNode);
      } else {
        toast("Couldn’t copy the link. Select it and copy manually.", "error");
      }
      return;
    }
    if (action === "copy-content") {
      const target = document.querySelector(actionNode.dataset.target);
      if (!target) return;
      const copied = await copyText(target.textContent);
      if (copied) {
        toast("Snippet copied.");
        flashCopied(actionNode);
      } else {
        toast("Couldn’t copy the snippet.", "error");
      }
      return;
    }
    if (action === "delete-snippet") {
      if (!state.user) return;
      const id = actionNode.dataset.id;
      const title = actionNode.dataset.title || "this snippet";
      const confirmed = await confirmDialog({
        title: "Delete this snippet?",
        message: `“${title}” will be removed from your vault and its link will stop working. This can’t be undone.`,
        confirmLabel: "Delete snippet",
        danger: true,
      });
      if (!confirmed) return;
      actionNode.disabled = true;
      try {
        await api.deleteSnippet(id);
        toast("Snippet deleted.");
        if (window.location.pathname.startsWith("/s/")) navigate("/");
        else refresh();
      } catch (error) {
        actionNode.disabled = false;
        toast(error instanceof ApiError ? error.message : "The snippet couldn’t be deleted.", "error");
      }
    }
  });
}

function wireKeyboard() {
  document.addEventListener("keydown", (event) => {
    const inTextField =
      event.target.matches("input, textarea, select") || event.target.isContentEditable;
    if (
      (event.key === "/" && !inTextField) ||
      ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")
    ) {
      const search = document.getElementById("global-search");
      if (search) {
        event.preventDefault();
        search.focus();
        search.select();
      }
      return;
    }
    if (event.key === "Escape") {
      closeNavigation();
      if (event.target === document.getElementById("global-search")) event.target.blur();
    }
  });
}

async function boot() {
  try {
    const data = await api.me();
    setUser(data.user ?? null);
  } catch {
    setUser(null);
  }
  state.authReady = true;
  wireSearch();
  wireActions();
  wireKeyboard();
  startRouter(renderRoute);
}

boot();
