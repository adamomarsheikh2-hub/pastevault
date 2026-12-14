import { api, ApiError } from "../api.js";
import { icon } from "../components.js";
import { navigate } from "../router.js";
import { setUser, state } from "../state.js";
import { escapeHtml, setBusy, toast } from "../utils.js";

function safeNext(params) {
  const raw = params.get("next");
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  try {
    const url = new URL(raw, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}` : "/";
  } catch {
    return "/";
  }
}

function visual() {
  return `
    <section class="auth-visual">
      <a class="auth-visual__brand" href="/" data-link aria-label="PASTEvault home">
        <span class="brand-mark">${icon("logo")}</span>
        <span>
          <span class="brand-word">PASTE<span>vault</span></span>
          <span class="brand-sub">Private notes</span>
        </span>
      </a>

      <div class="auth-visual__copy">
        <div class="eyebrow">A quiet place for loud ideas</div>
        <h2 class="auth-display">Every link.<br />Every note.<br /><em>Kept.</em></h2>
        <p>Write it down, paste it in, send it on. PASTEvault gives your fragments a clean address and leaves the clutter behind.</p>
      </div>

      <div class="auth-stack" aria-hidden="true">
        <div class="auth-slip">
          <div class="auth-slip__top">
            ${icon("file", "icon--sm")}
            <span class="badge">TEXT</span>
            <span class="badge badge--private">Private</span>
          </div>
          <div class="auth-slip__title">The shape of a good idea</div>
          <div class="auth-slip__lines"><span></span><span></span><span></span></div>
        </div>
        <div class="auth-slip">
          <div class="auth-slip__top">
            ${icon("link", "icon--sm")}
            <span class="badge">LINK</span>
            <span class="badge badge--public">Public</span>
          </div>
          <div class="auth-slip__title">Reference: type and spacing</div>
          <div class="auth-slip__lines"><span></span><span></span><span></span></div>
        </div>
        <div class="auth-slip">
          <div class="auth-slip__top">
            ${icon("file", "icon--sm")}
            <span class="badge">TEXT</span>
            <span class="badge badge--public">Public</span>
          </div>
          <div class="auth-slip__title">Weekend reading</div>
          <div class="auth-slip__lines"><span></span><span></span><span></span></div>
          <div class="auth-slip__url">${icon("link")}<span>/s/k7f2p9x1</span></div>
        </div>
      </div>

      <div class="auth-visual__foot"><span class="dot"></span> Private by default <span class="dot"></span> No noise</div>
    </section>`;
}

function fieldMarkup(mode) {
  const isSignup = mode === "signup";
  return `
    ${isSignup ? `
      <div class="field">
        <label class="field__label" for="auth-name">Your name</label>
        <div class="input-wrap">
          ${icon("user")}
          <input class="input" id="auth-name" name="name" type="text" autocomplete="name" placeholder="Ada Lovelace" maxlength="60" />
        </div>
        <span class="field__error" data-error-for="name" hidden></span>
      </div>` : ""}
    <div class="field">
      <label class="field__label" for="auth-email">Email</label>
      <div class="input-wrap">
        ${icon("mail")}
        <input class="input" id="auth-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required />
      </div>
      <span class="field__error" data-error-for="email" hidden></span>
    </div>
    <div class="field">
      <label class="field__label" for="auth-password">Password</label>
      <div class="input-wrap">
        ${icon("lock")}
        <input class="input" id="auth-password" name="password" type="password" autocomplete="${isSignup ? "new-password" : "current-password"}" placeholder="${isSignup ? "At least 8 characters" : "Your password"}" maxlength="200" required />
        <button class="input-wrap__action" type="button" data-password-toggle aria-label="Show password">
          ${icon("eye", "icon--sm")}
        </button>
      </div>
      ${isSignup ? '<span class="field__hint">Eight characters or more. Passwords are salted and hashed.</span>' : ""}
      <span class="field__error" data-error-for="password" hidden></span>
    </div>`;
}

export function authView(root, { mode, params }) {
  if (state.user) {
    navigate("/", { replace: true });
    return;
  }

  const isSignup = mode === "signup";
  const next = safeNext(params);
  const switchBase = isSignup ? "/login" : "/signup";
  const switchHref = next !== "/" ? `${switchBase}?next=${encodeURIComponent(next)}` : switchBase;

  root.innerHTML = `
    <div class="auth">
      ${visual()}
      <section class="auth-panel">
        <div class="auth-form">
          <a class="auth-mobile-brand" href="/" data-link aria-label="PASTEvault home">
            <span class="brand-mark">${icon("logo")}</span>
            <span class="brand-word">PASTE<span>vault</span></span>
          </a>
          <div class="auth-form__head">
            <div class="eyebrow">${isSignup ? "Open your vault" : "Welcome back"}</div>
            <h1>${isSignup ? "Make room for ideas." : "Your vault is waiting."}</h1>
            <p>${isSignup ? "One account keeps every snippet and link in reach." : "Sign in to pick up where you left off."}</p>
          </div>

          <form id="auth-form" novalidate>
            <div data-form-errors></div>
            <div class="auth-fields">
              ${fieldMarkup(mode)}
              <button class="btn btn--primary btn--block" type="submit" data-submit>
                ${isSignup ? "Create my vault" : "Sign in"} ${icon("arrow-right", "icon--sm")}
              </button>
            </div>
          </form>

          <div class="auth-switch">
            ${isSignup ? "Already have a vault?" : "New to PASTEvault?"}
            <a href="${switchHref}" data-link>${isSignup ? "Sign in" : "Create one"}</a>
          </div>
          <p class="auth-legal">${isSignup ? "Your notes are private by default. You choose what becomes a public link." : "Secure, HTTP-only sessions keep your vault signed in on this device."}</p>
        </div>
      </section>
    </div>`;

  document.title = `${isSignup ? "Create your vault" : "Sign in"} — PASTEvault`;

  const form = document.getElementById("auth-form");
  const errorRegion = form.querySelector("[data-form-errors]");
  const submit = form.querySelector("[data-submit]");
  let submitting = false;

  const clearErrors = () => {
    errorRegion.innerHTML = "";
    form.querySelectorAll(".field__error").forEach((node) => {
      node.hidden = true;
      node.textContent = "";
    });
    form.querySelectorAll("[aria-invalid]").forEach((node) => node.removeAttribute("aria-invalid"));
  };

  const showFieldError = (name, message) => {
    const node = form.querySelector(`[data-error-for="${name}"]`);
    const input = form.querySelector(`[name="${name}"]`);
    if (node) {
      node.textContent = message;
      node.hidden = false;
    }
    input?.setAttribute("aria-invalid", "true");
  };

  form.querySelector("[data-password-toggle]").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const password = document.getElementById("auth-password");
    const visible = password.type === "text";
    password.type = visible ? "password" : "text";
    button.setAttribute("aria-label", visible ? "Show password" : "Hide password");
    button.innerHTML = `<svg class="icon icon--sm" aria-hidden="true"><use href="#i-${visible ? "eye" : "close"}"></use></svg>`;
    password.focus({ preventScroll: true });
  });

  form.addEventListener("input", (event) => {
    const name = event.target.name;
    if (name) {
      const node = form.querySelector(`[data-error-for="${name}"]`);
      if (node) {
        node.hidden = true;
        node.textContent = "";
      }
      event.target.removeAttribute("aria-invalid");
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    clearErrors();

    const name = form.querySelector('[name="name"]')?.value.trim() || "";
    const email = form.querySelector('[name="email"]').value.trim();
    const password = form.querySelector('[name="password"]').value;
    let invalid = false;

    if (isSignup && name.length < 2) {
      showFieldError("name", "Tell us what to call you (2 characters or more).");
      invalid = true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
      showFieldError("email", "Enter a valid email address.");
      invalid = true;
    }
    if (isSignup && password.length < 8) {
      showFieldError("password", "Use at least 8 characters.");
      invalid = true;
    }
    if (!isSignup && !password) {
      showFieldError("password", "Enter your password.");
      invalid = true;
    }
    if (invalid) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    submitting = true;
    setBusy(submit, true, isSignup ? "Creating…" : "Signing in…");
    try {
      const response = isSignup
        ? await api.signup({ name, email, password })
        : await api.login({ email, password });
      setUser(response.user);
      toast(isSignup ? "Your vault is ready." : `Welcome back, ${response.user.name.split(" ")[0]}.`);
      navigate(next, { replace: true });
    } catch (error) {
      submitting = false;
      setBusy(submit, false);
      if (error instanceof ApiError && error.details?.fieldErrors) {
        Object.entries(error.details.fieldErrors).forEach(([field, messages]) => {
          if (messages?.length) showFieldError(field, messages[0]);
        });
      }
      const message = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
      errorRegion.innerHTML = `<div class="form-error" role="alert">${icon("alert")}<span>${escapeHtml(message)}</span></div>`;
      if (error instanceof ApiError && error.code === "email_taken") {
        errorRegion.querySelector("span").innerHTML = `That email already has a vault. <a href="/login" data-link>Sign in instead</a>.`;
      }
      form.querySelector('[aria-invalid="true"]')?.focus();
    }
  });

  document.getElementById("auth-email")?.focus({ preventScroll: true });
}
