import { api, ApiError } from "../api.js";
import { appShell, formErrors, icon } from "../components.js";
import { navigate } from "../router.js";
import { state } from "../state.js";
import { domainOf, escapeHtml, isValidHttpUrl, setBusy } from "../utils.js";

const MAX_CONTENT = 100_000;

function toLocalInputValue(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function expiryOptions() {
  return [
    ["never", "Never expires"],
    ["1h", "In 1 hour"],
    ["24h", "In 24 hours"],
    ["7d", "In 7 days"],
    ["30d", "In 30 days"],
    ["custom", "Custom date & time…"],
  ].map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
}

function shellMarkup() {
  return appShell({
    active: "new",
    title: "New snippet",
    content: `
      <div class="page-head reveal">
        <div>
          <div class="eyebrow">New entry</div>
          <h1 class="page-title page-title--spaced">Keep a <em>thought.</em></h1>
          <p class="page-sub">Text, a link, a fragment you don’t want to lose. Give it a home and, if you like, a link to share.</p>
        </div>
      </div>

      <form id="create-form" novalidate>
        <div class="create-grid">
          <div class="card editor-card reveal reveal--2">
            <div class="editor-card__inner">
              <div class="type-switch" role="group" aria-label="Snippet type">
                <button class="type-switch__btn is-active" type="button" data-type="text" aria-pressed="true">
                  ${icon("file", "icon--sm")} Text
                </button>
                <button class="type-switch__btn" type="button" data-type="url" aria-pressed="false">
                  ${icon("link", "icon--sm")} Link
                </button>
              </div>

              <div class="form-errors" data-form-errors></div>

              <div class="editor-fields">
                <div class="field">
                  <label class="field__label" for="snippet-title">Title <span class="optional">Optional</span></label>
                  <input class="input" id="snippet-title" name="title" type="text" maxlength="120" placeholder="Give it a name" autocomplete="off" />
                  <span class="field__error" data-error-for="title" hidden></span>
                </div>

                <div class="field">
                  <label class="field__label" for="snippet-content" data-content-label>Content</label>
                  <textarea
                    class="textarea editor-content"
                    id="snippet-content"
                    name="content"
                    maxlength="${MAX_CONTENT}"
                    placeholder="Paste or write anything…"
                    spellcheck="true"
                    required
                  ></textarea>
                  <span class="field__error" data-error-for="content" hidden></span>
                  <div class="editor-meta">
                    <span class="field__hint" data-content-hint>Plain text, saved exactly as you write it.</span>
                    <span class="char-count" data-char-count>0 / 100,000</span>
                  </div>
                </div>

                <div class="url-preview" data-url-preview hidden>
                  ${icon("link")}
                  <span>Link preview <strong data-url-domain></strong></span>
                </div>
              </div>

              <div class="editor-foot">
                <span class="editor-foot__hint"><kbd>Ctrl</kbd><span>+</span><kbd>↵</kbd> to save</span>
                <div class="editor-foot__actions">
                  <a class="btn btn--ghost" href="/" data-link>Cancel</a>
                  <button class="btn btn--primary" type="submit" data-submit>
                    Save snippet ${icon("arrow-right", "icon--sm")}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <aside class="create-side reveal reveal--3" aria-label="Snippet settings">
            <div class="card option-card">
              <div class="option-card__label"><span class="panel-label">Who can open it</span>${icon("lock")}</div>
              <label class="choice">
                <input type="radio" name="visibility" value="private" checked />
                <span class="choice__radio" aria-hidden="true"></span>
                <span class="choice__text">
                  <strong>${icon("lock", "icon--sm")} Private note</strong>
                  <small>Only your signed-in account can open it.</small>
                </span>
              </label>
              <label class="choice">
                <input type="radio" name="visibility" value="public" />
                <span class="choice__radio" aria-hidden="true"></span>
                <span class="choice__text">
                  <strong>${icon("globe", "icon--sm")} Public link</strong>
                  <small>Anyone with the unique link can read it.</small>
                </span>
              </label>
            </div>

            <div class="card option-card">
              <div class="option-card__label"><span class="panel-label">Expiration</span>${icon("clock")}</div>
              <label class="sr-only" for="expires">Expiration</label>
              <select class="select" id="expires" name="expires">${expiryOptions()}</select>
              <div class="field expiry-custom" data-custom-expiry hidden>
                <label class="field__label" for="expires-at">Expires at</label>
                <input class="input" id="expires-at" name="expiresAt" type="datetime-local" min="${toLocalInputValue(new Date(Date.now() + 60_000))}" />
                <span class="field__error" data-error-for="expiresAt" hidden></span>
              </div>
              <p class="field__hint">Expired snippets close permanently. Nothing renews automatically.</p>
            </div>

            <div class="create-note">
              ${icon("sparkle")}
              <span>Every snippet gets a unique address the moment it’s saved. Private notes stay owner-only even if the link is shared.</span>
            </div>
          </aside>
        </div>
      </form>
    `,
  });
}

function clearFieldError(form, name) {
  const error = form.querySelector(`[data-error-for="${name}"]`);
  const input = form.querySelector(`[name="${name}"]`);
  if (error) {
    error.hidden = true;
    error.textContent = "";
  }
  input?.removeAttribute("aria-invalid");
}

function showFieldError(form, name, message) {
  const error = form.querySelector(`[data-error-for="${name}"]`);
  const input = form.querySelector(`[name="${name}"]`);
  if (error) {
    error.textContent = message;
    error.hidden = false;
  }
  input?.setAttribute("aria-invalid", "true");
}

export async function createView(root) {
  if (!state.user) {
    navigate(`/login?next=${encodeURIComponent("/new")}`, { replace: true });
    return;
  }

  root.innerHTML = shellMarkup();
  document.title = "New snippet — PASTEvault";

  const form = document.getElementById("create-form");
  const content = document.getElementById("snippet-content");
  const title = document.getElementById("snippet-title");
  const charCount = form.querySelector("[data-char-count]");
  const contentLabel = form.querySelector("[data-content-label]");
  const contentHint = form.querySelector("[data-content-hint]");
  const urlPreview = form.querySelector("[data-url-preview]");
  const urlDomain = form.querySelector("[data-url-domain]");
  const customExpiry = form.querySelector("[data-custom-expiry]");
  const expirySelect = document.getElementById("expires");
  const expiresAtInput = document.getElementById("expires-at");
  const submitButton = form.querySelector("[data-submit]");
  const errorRegion = form.querySelector("[data-form-errors]");
  let type = "text";
  let submitting = false;

  const updateCount = () => {
    charCount.textContent = `${content.value.length.toLocaleString()} / ${MAX_CONTENT.toLocaleString()}`;
  };

  const updateUrlPreview = () => {
    const value = content.value.trim();
    const looksValid = isValidHttpUrl(value) || isValidHttpUrl(`https://${value}`);
    if (type === "url" && value && looksValid) {
      urlPreview.hidden = false;
      urlDomain.textContent = domainOf(value.includes("://") ? value : `https://${value}`);
    } else {
      urlPreview.hidden = true;
    }
  };

  form.querySelectorAll("[data-type]").forEach((button) => {
    button.addEventListener("click", () => {
      type = button.dataset.type;
      form.querySelectorAll("[data-type]").forEach((other) => {
        const selected = other === button;
        other.classList.toggle("is-active", selected);
        other.setAttribute("aria-pressed", selected ? "true" : "false");
      });
      content.classList.toggle("editor-content--url", type === "url");
      content.placeholder = type === "url" ? "https://example.com/article" : "Paste or write anything…";
      content.spellcheck = type !== "url";
      contentLabel.textContent = type === "url" ? "Link" : "Content";
      contentHint.textContent = type === "url" ? "Web addresses only — http or https." : "Plain text, saved exactly as you write it.";
      updateCount();
      updateUrlPreview();
      content.focus();
    });
  });

  content.addEventListener("input", () => {
    updateCount();
    updateUrlPreview();
    clearFieldError(form, "content");
  });
  title.addEventListener("input", () => clearFieldError(form, "title"));

  expirySelect.addEventListener("change", () => {
    const custom = expirySelect.value === "custom";
    customExpiry.hidden = !custom;
    clearFieldError(form, "expiresAt");
    if (custom && !expiresAtInput.value) {
      const nextWeek = new Date(Date.now() + 7 * 86_400_000);
      nextWeek.setHours(18, 0, 0, 0);
      expiresAtInput.value = toLocalInputValue(nextWeek);
      expiresAtInput.focus();
    }
  });
  expiresAtInput.addEventListener("input", () => clearFieldError(form, "expiresAt"));

  const readExpiry = () => {
    const value = expirySelect.value;
    if (value === "never") return { value: null };
    if (value === "custom") {
      if (!expiresAtInput.value) return { error: "Choose an expiration date and time." };
      const date = new Date(expiresAtInput.value);
      if (Number.isNaN(date.getTime())) return { error: "That expiration date isn’t valid." };
      if (date.getTime() <= Date.now()) return { error: "Choose a future date and time." };
      return { value: date.toISOString() };
    }
    const durations = { "1h": 3_600_000, "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };
    return { value: new Date(Date.now() + durations[value]).toISOString() };
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    errorRegion.innerHTML = "";
    ["title", "content", "expiresAt"].forEach((name) => clearFieldError(form, name));

    let trimmedTitle = title.value.trim();
    let trimmedContent = content.value.trim();
    let invalid = false;

    if (!trimmedContent) {
      showFieldError(form, "content", "Write or paste something first.");
      invalid = true;
    } else if (trimmedContent.length > MAX_CONTENT) {
      showFieldError(form, "content", "Keep snippets under 100,000 characters.");
      invalid = true;
    }
    if (trimmedTitle.length > 120) {
      showFieldError(form, "title", "Titles can be up to 120 characters.");
      invalid = true;
    }
    if (type === "url") {
      if (!trimmedContent) {
        showFieldError(form, "content", "Add a web address to save.");
        invalid = true;
      } else {
        const normalized = /^[a-z][a-z0-9+.-]*:/i.test(trimmedContent) ? trimmedContent : `https://${trimmedContent}`;
        if (!isValidHttpUrl(normalized)) {
          showFieldError(form, "content", "Enter a valid http or https web address.");
          invalid = true;
        } else {
          trimmedContent = normalized;
        }
      }
    }

    const expiry = readExpiry();
    if (expiry.error) {
      showFieldError(form, "expiresAt", expiry.error);
      invalid = true;
    }
    if (invalid) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    submitting = true;
    setBusy(submitButton, true, "Saving…");
    try {
      const visibility = form.querySelector('input[name="visibility"]:checked')?.value || "private";
      const { snippet } = await api.createSnippet({
        title: trimmedTitle,
        content: trimmedContent,
        type,
        visibility,
        expiresAt: expiry.value ?? null,
      });
      navigate(`/s/${encodeURIComponent(snippet.slug)}?created=1`);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "The snippet could not be saved. Please try again.";
      errorRegion.innerHTML = formErrors([message]);
      errorRegion.scrollIntoView({ behavior: "smooth", block: "center" });
      submitting = false;
      setBusy(submitButton, false);
    }
  });

  form.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  title.focus({ preventScroll: true });
}
