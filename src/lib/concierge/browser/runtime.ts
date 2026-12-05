// Where Sebastian's browser runs (server-only):
//  - Browserbase: a cloud Chrome, for the live site (BROWSERBASE_API_KEY + BROWSERBASE_PROJECT_ID). It also
//    gives a live view the user can watch and take control of directly.
//  - Local: Chrome on your own computer when you run `npm run dev` (BROWSER_RUNTIME=local). Not on Vercel.
import type { Browser, Page } from "playwright-core";

export type RuntimeKind = "browserbase" | "local" | "none";
export type Handle = { provider: "browserbase" | "local"; id: string; live_url?: string | null };
export class RuntimeError extends Error { constructor(msg: string, public code = "runtime") { super(msg); } }

export function runtimeKind(): RuntimeKind {
  if (process.env.BROWSERBASE_API_KEY && process.env.BROWSERBASE_PROJECT_ID) return "browserbase";
  if (process.env.BROWSER_RUNTIME === "local" && !process.env.VERCEL) return "local";
  return "none";
}
const pw = async () => (await import("playwright-core")).chromium;
const VIEWPORT = { width: 1280, height: 800 };

/* ---------- Local Chrome (kept in memory while the dev server runs) ---------- */
type Local = { browser: Browser; page: Page };
const locals: Map<string, Local> = ((globalThis as any).__sebBrowsers ||= new Map());
async function localOpen(id: string): Promise<Local> {
  const existing = locals.get(id);
  if (existing && existing.browser.isConnected()) return existing;
  const browser = await (await pw()).launch({ headless: process.env.BROWSER_HEADLESS !== "false", executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined, args: ["--disable-blink-features=AutomationControlled"] });
  const ctx = await browser.newContext({ viewport: VIEWPORT, locale: "en-GB", userAgent: undefined });
  const page = await ctx.newPage();
  const l = { browser, page };
  locals.set(id, l);
  return l;
}

/* ---------- Browserbase ---------- */
const BB = "https://api.browserbase.com/v1";
const bbHeaders = () => ({ "X-BB-API-Key": process.env.BROWSERBASE_API_KEY || "", "Content-Type": "application/json" });
async function bb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${BB}${path}`, { ...init, headers: { ...bbHeaders(), ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new RuntimeError(`Browserbase: ${j?.message || j?.error || r.status}`, r.status === 401 ? "not_configured" : "runtime");
  return j;
}

/** Starts a browser for a session. */
export async function openBrowser(sessionId: string): Promise<Handle> {
  const kind = runtimeKind();
  if (kind === "none") throw new RuntimeError("No browser is connected.", "not_configured");
  if (kind === "local") { await localOpen(sessionId); return { provider: "local", id: sessionId, live_url: null }; }
  const s = await bb("/sessions", { method: "POST", body: JSON.stringify({ projectId: process.env.BROWSERBASE_PROJECT_ID, keepAlive: true, timeout: 1800, browserSettings: { viewport: VIEWPORT } }) });
  let live: string | null = null;
  try { const d = await bb(`/sessions/${s.id}/debug`); live = d.debuggerFullscreenUrl || null; } catch {}
  return { provider: "browserbase", id: s.id, live_url: live };
}

/** Runs `fn` with the session's page (reconnecting to Browserbase for each step). */
export async function withPage<T>(h: Handle, fn: (page: Page) => Promise<T>): Promise<T> {
  if (h.provider === "local") { const l = await localOpen(h.id); return fn(l.page); }
  const url = `wss://connect.browserbase.com?apiKey=${encodeURIComponent(process.env.BROWSERBASE_API_KEY || "")}&sessionId=${encodeURIComponent(h.id)}`;
  const browser = await (await pw()).connectOverCDP(url, { timeout: 20000 });
  try {
    const ctx = browser.contexts()[0] || (await browser.newContext({ viewport: VIEWPORT }));
    const page = ctx.pages()[0] || (await ctx.newPage());
    return await fn(page);
  } finally { await browser.close().catch(() => {}); } // disconnects; the remote browser stays open (keepAlive)
}

/** Ends the browser. */
export async function closeBrowser(h: Handle | null | undefined) {
  if (!h) return;
  if (h.provider === "local") { const l = locals.get(h.id); locals.delete(h.id); await l?.browser.close().catch(() => {}); return; }
  await bb(`/sessions/${h.id}`, { method: "POST", body: JSON.stringify({ projectId: process.env.BROWSERBASE_PROJECT_ID, status: "REQUEST_RELEASE" }) }).catch(() => {});
}
