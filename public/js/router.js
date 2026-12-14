import { state } from "./state.js";

let renderCurrent = null;

export function parseRoute() {
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  if (pathname === "/") return { name: "dashboard", params };
  if (pathname === "/new") return { name: "create", params };
  if (pathname === "/login" || pathname === "/signup") return { name: "auth", mode: pathname.slice(1), params };
  const detail = pathname.match(/^\/s\/([A-Za-z0-9_-]{1,80})\/?$/);
  if (detail) return { name: "detail", slug: detail[1], params };
  return { name: "notfound", params };
}

export function navigate(to, { replace = false } = {}) {
  const target = new URL(to, window.location.origin);
  if (target.origin !== window.location.origin) {
    window.location.assign(target.href);
    return;
  }
  const next = `${target.pathname}${target.search}${target.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) return;
  if (replace) window.history.replaceState({}, "", next);
  else window.history.pushState({}, "", next);
  closeNavigation();
  if (renderCurrent) renderCurrent({ scroll: !target.hash });
}

export function replaceQuery(updates = {}) {
  const url = new URL(window.location.href);
  Object.entries(updates).forEach(([key, value]) => {
    if (value === null || value === undefined || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  });
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

export function closeNavigation() {
  state.navOpen = false;
  document.querySelector("[data-shell]")?.classList.remove("is-nav-open");
  document.body.classList.remove("nav-locked");
  const trigger = document.querySelector('[data-action="open-nav"]');
  if (trigger) trigger.setAttribute("aria-expanded", "false");
}

export function openNavigation() {
  state.navOpen = true;
  document.querySelector("[data-shell]")?.classList.add("is-nav-open");
  document.body.classList.add("nav-locked");
  const trigger = document.querySelector('[data-action="open-nav"]');
  if (trigger) trigger.setAttribute("aria-expanded", "true");
  setTimeout(() => document.querySelector(".sidebar .nav-item")?.focus({ preventScroll: true }), 50);
}

export function startRouter(render) {
  renderCurrent = render;
  window.addEventListener("popstate", () => renderCurrent({ scroll: false }));
  document.addEventListener("click", (event) => {
    const anchor = event.target.closest("a[data-link]");
    if (!anchor) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (anchor.target && anchor.target !== "_self") return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  });
  renderCurrent({ scroll: false, initial: true });
}

export function refresh() {
  if (renderCurrent) renderCurrent({ scroll: false });
}
