const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function plural(count, singular, pluralWord = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function initials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function firstName(name = "") {
  return name.trim().split(/\s+/)[0] || "there";
}

export function greeting(now = new Date()) {
  const hour = now.getHours();
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const shortDateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const longDateFmt = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

export function formatDate(value, { short = false, long = false } = {}) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (long) return longDateFmt.format(date);
  return (short ? shortDateFmt : dateFmt).format(date);
}

export function formatRelative(value, now = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = date.getTime() - now;
  const abs = Math.abs(diff);
  const future = diff > 0;
  const suffix = (text) => (future ? `in ${text}` : `${text} ago`);
  const round = future ? Math.ceil : Math.floor;
  if (abs < 45_000) return future ? "in a moment" : "just now";
  if (abs < 3_600_000) return suffix(`${round(abs / 60_000)}m`);
  if (abs < 86_400_000) return suffix(`${round(abs / 3_600_000)}h`);
  if (abs < 7 * 86_400_000) return suffix(`${round(abs / 86_400_000)}d`);
  if (!future && abs < 2 * 86_400_000) return "yesterday";
  return formatDate(date, { short: true });
}

export function expiryLabel(value, now = Date.now()) {
  if (!value) return "Never";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Never";
  if (time <= now) return "Expired";
  return formatRelative(time, now);
}

export function isExpired(value, now = Date.now()) {
  return Boolean(value && new Date(value).getTime() <= now);
}

export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function isValidHttpUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\/\S+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function snippetUrl(slug) {
  return `${window.location.origin}/s/${slug}`;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy copy */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "sr-only";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

export function debounce(fn, wait = 220) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function setBusy(button, busy, label = "Saving…") {
  if (!button) return;
  if (busy) {
    button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span><span>${escapeHtml(label)}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

export function flashCopied(button, label = "Copied") {
  if (!button) return;
  const previous = button.innerHTML;
  const previousLabel = button.getAttribute("aria-label");
  button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>`;
  button.setAttribute("aria-label", label);
  setTimeout(() => {
    button.innerHTML = previous;
    if (previousLabel) button.setAttribute("aria-label", previousLabel);
    else button.removeAttribute("aria-label");
  }, 1500);
}

export function toast(message, kind = "success") {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const node = document.createElement("div");
  node.className = `toast toast--${kind}`;
  node.setAttribute("role", kind === "error" ? "alert" : "status");
  node.innerHTML = `<span class="toast__icon"><svg class="icon icon--sm" aria-hidden="true"><use href="#i-${kind === "error" ? "alert" : "check"}"></use></svg></span><span class="toast__message"></span>`;
  node.querySelector(".toast__message").textContent = message;
  region.appendChild(node);
  setTimeout(() => {
    node.classList.add("is-leaving");
    setTimeout(() => node.remove(), 200);
  }, 3600);
}

export function confirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false }) {
  const dialog = document.createElement("dialog");
  dialog.className = "modal";
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "confirm-title");
  dialog.setAttribute("aria-describedby", "confirm-description");
  dialog.innerHTML = `
    <div class="modal__body">
      <div class="modal__icon">${danger ? '<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>' : '<svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>'}</div>
      <h2 class="modal__title" id="confirm-title">${escapeHtml(title)}</h2>
      <p class="modal__text" id="confirm-description">${escapeHtml(message)}</p>
      <div class="modal__actions">
        <button class="btn btn--ghost" type="button" data-cancel>${escapeHtml(cancelLabel)}</button>
        <button class="btn ${danger ? "btn--danger" : "btn--primary"}" type="button" data-confirm>${escapeHtml(confirmLabel)}</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.querySelector("[data-cancel]").addEventListener("click", () => finish(false));
    dialog.querySelector("[data-confirm]").addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) finish(false);
    });
    dialog.showModal();
    dialog.querySelector("[data-confirm]").focus();
  });
}

export function focusWithoutScroll(element) {
  if (!element) return;
  element.focus({ preventScroll: true });
}
