import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import puppeteer from "puppeteer-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.E2E_PORT || 3217);
const base = `http://127.0.0.1:${port}`;
const dbPath = join(root, "data", `e2e-${Date.now()}.db`);
const shots = join(root, "shots");
mkdirSync(shots, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("Chrome not found. Set CHROME_PATH to a Chromium-based browser.");
  return found;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      /* keep waiting */
    }
    await new Promise((done) => setTimeout(done, 150));
  }
  throw new Error("PASTEvault test server did not become ready.");
}

const server = spawn(process.execPath, ["src/index.js"], {
  cwd: root,
  env: { ...process.env, PORT: String(port), DATABASE_PATH: dbPath, NODE_ENV: "test" },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverError = "";
server.stderr.on("data", (chunk) => {
  serverError += chunk.toString();
});

const results = [];
const errors = [];
async function step(name, run) {
  const started = Date.now();
  await run();
  results.push({ name, ms: Date.now() - started });
  console.log(`  ✓ ${name}`);
}

async function waitText(page, text, timeout = 7000) {
  await page.waitForFunction(
    (needle) => document.body.innerText.includes(needle),
    { timeout },
    text,
  );
}

const email = `e2e.${Date.now()}@example.com`;
const password = "vaultpass123";
let browser;
let owner;
let guest;
let guestContext;
let publicUrl;
let privateUrl;

try {
  await waitForServer();
  browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  browser.defaultBrowserContext().overridePermissions(base, ["clipboard-read", "clipboard-write"]).catch(() => {});

  owner = await browser.newPage();
  owner.setDefaultTimeout(8000);
  await owner.setViewport({ width: 1440, height: 1000 });
  for (const page of [owner]) {
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()}`);
    });
  }

  await step("Sign-up validation and account creation", async () => {
    await owner.goto(`${base}/signup`, { waitUntil: "networkidle0" });
    await owner.click("[data-submit]");
    await owner.waitForSelector('[data-error-for="email"]:not([hidden])');
    const validation = await owner.$eval('[data-error-for="email"]', (node) => node.textContent);
    assert.match(validation, /valid email/i);

    await owner.type("#auth-name", "E2E Tester");
    await owner.type("#auth-email", email);
    await owner.type("#auth-password", password);
    await owner.click("[data-submit]");
    await owner.waitForSelector(".dash-intro");
    await waitText(owner, "Your vault,");
    const name = await owner.$eval(".sidebar__user-name", (node) => node.textContent);
    assert.equal(name, "E2E Tester");
  });

  await step("Create a public text snippet with a unique link and expiry", async () => {
    await owner.goto(`${base}/new`, { waitUntil: "networkidle0" });
    await owner.type("#snippet-title", "The quiet interface");
    await owner.type(
      "#snippet-content",
      "Good design is not decoration. It is the removal of everything that gets between you and the thing you meant to do.",
    );
    await owner.click('.choice:has(input[value="public"])');
    await owner.select("#expires", "7d");
    await owner.click("[data-submit]");
    await owner.waitForSelector(".detail-head h1");
    assert.equal(await owner.$eval(".detail-head h1", (node) => node.textContent.trim()), "The quiet interface");
    assert.match(await owner.$eval(".detail-head__meta", (node) => node.innerText), /PUBLIC/i);
    assert.match(await owner.$eval(".detail-head__meta", (node) => node.innerText), /in 7d/i);
    publicUrl = await owner.$eval(".link-box span", (node) => node.textContent.trim());
    assert.match(publicUrl, new RegExp(`^${base}/s/[A-Za-z0-9_-]{10}$`));
    await new Promise((done) => setTimeout(done, 450));
    await owner.screenshot({ path: join(shots, "e2e-detail-public.png"), fullPage: true });
  });

  await step("Copy the share link to the clipboard", async () => {
    await owner.click(".link-card .btn--secondary");
    await owner.waitForFunction(() =>
      [...document.querySelectorAll(".toast__message")].some((node) => node.textContent.includes("Share link copied")),
    );
    const clipboard = await owner.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (clipboard) assert.equal(clipboard, publicUrl);
  });

  await step("Guest can open a public snippet", async () => {
    guestContext = await browser.createBrowserContext();
    guest = await guestContext.newPage();
    guest.setDefaultTimeout(8000);
    guest.on("pageerror", (error) => errors.push(`guest pageerror: ${error.message}`));
    await guest.setViewport({ width: 1280, height: 900 });
    await guest.goto(publicUrl, { waitUntil: "networkidle0" });
    await guest.waitForSelector(".detail-head h1");
    assert.equal(await guest.$eval(".detail-head h1", (node) => node.textContent.trim()), "The quiet interface");
    assert.equal(await guest.$("[data-action=\"delete-snippet\"]"), null);
    assert.ok(await guest.$(".public-shell"));
    assert.ok(await guest.$(".public-nav"));
    await guest.screenshot({ path: join(shots, "e2e-guest-public.png"), fullPage: true });

    await guest.goto(`${base}/`, { waitUntil: "networkidle0" });
    await guest.waitForFunction(() => location.pathname === "/login");
    await guest.waitForSelector("#auth-form");
    await guest.goto(`${base}/new`, { waitUntil: "networkidle0" });
    await guest.waitForFunction(() => location.pathname === "/login");
  });

  await step("Create a private snippet and enforce owner-only access", async () => {
    await owner.goto(`${base}/new`, { waitUntil: "networkidle0" });
    await owner.type("#snippet-title", "Private launch plan");
    await owner.type("#snippet-content", "Confidential launch notes that must never reach a guest.");
    await owner.click("[data-submit]");
    await owner.waitForSelector(".detail-head h1");
    assert.match(await owner.$eval(".detail-head__meta", (node) => node.innerText), /PRIVATE/i);
    assert.match(await owner.$eval(".link-card", (node) => node.innerText), /Only you can open/i);
    assert.ok(await owner.$("[data-action=\"delete-snippet\"]"));
    privateUrl = await owner.$eval(".link-box span", (node) => node.textContent.trim());

    await guest.goto(privateUrl, { waitUntil: "networkidle0" });
    await guest.waitForSelector(".state-page");
    await waitText(guest, "private or gone");
    assert.ok(!(await guest.evaluate(() => document.body.innerText.includes("Confidential launch notes"))));
    await guest.screenshot({ path: join(shots, "e2e-guest-private.png"), fullPage: true });
  });

  await step("Search snippets and filter results", async () => {
    await owner.goto(`${base}/`, { waitUntil: "networkidle0" });
    await owner.waitForSelector(".snippet-list");
    await owner.type("#global-search", "quiet");
    await owner.keyboard.press("Enter");
    await owner.waitForFunction(() => new URL(location.href).searchParams.get("q") === "quiet");
    await owner.waitForSelector(".snippet-list .snippet-card");
    assert.equal(await owner.$$eval(".snippet-list .snippet-card", (nodes) => nodes.length), 1);
    assert.match(await owner.$eval(".snippet-card__title", (node) => node.textContent), /quiet interface/i);

    await owner.click('a.filter-tab[href*="visibility=public"]');
    await owner.waitForFunction(() => new URL(location.href).searchParams.get("visibility") === "public");
    await owner.waitForSelector(".snippet-list .snippet-card");
    assert.equal(await owner.$$eval(".snippet-list .snippet-card", (nodes) => nodes.length), 1);

    await owner.click('.search-context [aria-label="Clear search"]');
    await owner.waitForFunction(() => !new URL(location.href).searchParams.has("q"));
    await owner.waitForSelector(".snippet-list");

    await owner.type("#global-search", "no-such-snippet");
    await owner.keyboard.press("Enter");
    await owner.waitForSelector(".empty-state");
    await waitText(owner, "No matches");
    await owner.click(".empty-state a");
    await owner.waitForSelector(".snippet-list");
  });

  await step("Invalid snippet input is rejected in the UI", async () => {
    await owner.goto(`${base}/new`, { waitUntil: "networkidle0" });
    await owner.click("[data-submit]");
    await owner.waitForSelector('[data-error-for="content"]:not([hidden])');
    assert.match(await owner.$eval('[data-error-for="content"]', (node) => node.textContent), /write or paste/i);

    await owner.click('[data-type="url"]');
    await owner.type("#snippet-content", "definitely not a link");
    await owner.click("[data-submit]");
    await owner.waitForSelector('[data-error-for="content"]:not([hidden])');
    assert.match(await owner.$eval('[data-error-for="content"]', (node) => node.textContent), /http|web address/i);
  });

  await step("Create a URL snippet with automatic title", async () => {
    await owner.goto(`${base}/new`, { waitUntil: "networkidle0" });
    await owner.click('[data-type="url"]');
    await owner.type("#snippet-content", "example.com");
    await owner.click("[data-submit]");
    await owner.waitForSelector(".detail-head h1");
    assert.equal(await owner.$eval(".detail-head h1", (node) => node.textContent.trim()), "example.com");
    const href = await owner.$eval("#snippet-content-text", (node) => node.getAttribute("href"));
    assert.equal(href, "https://example.com");
  });

  await step("Dashboard shows recent snippets and statistics", async () => {
    await owner.goto(`${base}/`, { waitUntil: "networkidle0" });
    await owner.waitForSelector(".snippet-list");
    const count = await owner.$$eval(".snippet-list .snippet-card", (nodes) => nodes.length);
    assert.equal(count, 3);
    const total = await owner.$eval(".stat--accent .stat__value", (node) => node.textContent.trim());
    assert.equal(total, "3");
    const navCounts = await owner.$$eval("[data-nav-count]", (nodes) =>
      Object.fromEntries(nodes.map((node) => [node.dataset.navCount, node.textContent.trim()])),
    );
    assert.equal(navCounts.public, "1");
    assert.equal(navCounts.private, "2");
    await new Promise((done) => setTimeout(done, 450));
    await owner.screenshot({ path: join(shots, "e2e-dashboard.png"), fullPage: true });
  });

  await step("Delete a snippet from its detail page", async () => {
    await owner.goto(privateUrl, { waitUntil: "networkidle0" });
    await owner.waitForSelector(".detail-head h1");
    await owner.click('button[data-action="delete-snippet"]');
    await owner.waitForSelector("dialog.modal[open]");
    assert.match(await owner.$eval("dialog.modal", (node) => node.innerText), /can’t be undone/i);
    await owner.click("dialog.modal [data-confirm]");
    await owner.waitForFunction(() => location.pathname === "/");
    await owner.waitForSelector(".dash-intro");
    await owner.waitForFunction(() => !document.body.innerText.includes("Private launch plan"));
  });

  await step("Delete a snippet from the dashboard", async () => {
    await owner.waitForSelector(".snippet-list");
    const cards = await owner.$$(".snippet-card");
    let target = null;
    for (const card of cards) {
      const title = await card.$eval(".snippet-card__title", (node) => node.textContent.trim());
      if (title === "The quiet interface") {
        target = card;
        break;
      }
    }
    assert.ok(target, "public snippet card should be present");
    await (await target.$('[data-action="delete-snippet"]')).click();
    await owner.waitForSelector("dialog.modal[open]");
    await owner.click("dialog.modal [data-confirm]");
    await owner.waitForFunction(() => !document.body.innerText.includes("The quiet interface"));
    assert.equal(await owner.$$eval(".snippet-list .snippet-card", (nodes) => nodes.length), 1);
  });

  await step("Sign out and sign back in", async () => {
    await owner.click('[data-action="logout"]');
    await owner.waitForFunction(() => location.pathname === "/login");
    await owner.waitForSelector("#auth-form");
    await owner.type("#auth-email", email);
    await owner.type("#auth-password", password);
    await owner.click("[data-submit]");
    await owner.waitForSelector(".dash-intro");
    await owner.waitForSelector(".snippet-list .snippet-card");
    assert.match(await owner.$eval(".snippet-card__title", (node) => node.textContent), /example\.com/i);
  });

  await step("Mobile layout has no horizontal overflow and navigation opens", async () => {
    await owner.setViewport({ width: 390, height: 844 });
    await owner.goto(`${base}/`, { waitUntil: "networkidle0" });
    await owner.waitForSelector(".dash-intro");
    const metrics = await owner.evaluate(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.equal(metrics.scrollWidth, metrics.width);
    await owner.click('[data-action="open-nav"]');
    await owner.waitForSelector(".app.is-nav-open");
    await new Promise((done) => setTimeout(done, 380));
    const sidebarX = await owner.$eval(".sidebar", (node) => node.getBoundingClientRect().x);
    assert.ok(sidebarX >= -1);
    await owner.screenshot({ path: join(shots, "e2e-mobile-nav.png"), fullPage: false });
    await owner.keyboard.press("Escape");
    await owner.waitForFunction(() => !document.querySelector(".app").classList.contains("is-nav-open"));
  });

  await step("Mobile sign-in screen renders cleanly", async () => {
    await owner.evaluate(() => {
      document.querySelector('[data-action="logout"]')?.click();
    });
    await owner.waitForFunction(() => location.pathname === "/login");
    await owner.waitForSelector("#auth-form");
    await new Promise((done) => setTimeout(done, 700));
    await owner.screenshot({ path: join(shots, "e2e-mobile-auth.png"), fullPage: true });
    const overflow = await owner.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.equal(overflow, 0);
  });

  assert.deepEqual(errors, [], `Browser errors detected:\n${errors.join("\n")}`);
  console.log(`\n  ${results.length} browser journey checks passed.`);
  console.log(`  Screenshots written to ${shots}`);
} catch (error) {
  console.error("\n  Browser check failed:", error.message);
  if (owner) {
    await owner.screenshot({ path: join(shots, "e2e-failure.png"), fullPage: true }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  server.kill("SIGTERM");
  await new Promise((done) => setTimeout(done, 400));
  for (const suffix of ["", "-wal", "-shm"]) rmSync(`${dbPath}${suffix}`, { force: true });
  if (serverError && process.exitCode) console.error(`Server output:\n${serverError.slice(-1200)}`);
}
