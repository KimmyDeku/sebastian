import { describe, it, expect, beforeEach, vi } from "vitest";
vi.mock("@/lib/server/push", () => ({ db: () => ({ from: () => ({ insert: async () => ({}) }) }) }));

beforeEach(() => { process.env.ADMIN_EMAIL = "kimberlyrmunyoro@gmail.com"; process.env.ADMIN_PASSWORD = "Correct-Horse-Battery-9"; process.env.BILLING_SECRET = "b"; });

describe("admin console security", () => {
  it("accepts the right email (any capitalisation) and password, and refuses anything else", async () => {
    const { credentialsMatch } = await import("../admin");
    expect(credentialsMatch("KimberlyRMunyoro@gmail.com", "Correct-Horse-Battery-9")).toBe(true);
    expect(credentialsMatch("kimberlyrmunyoro@gmail.com", "correct-horse-battery-9")).toBe(false);
    expect(credentialsMatch("kimberlyrmunyoro@gmai.com", "Correct-Horse-Battery-9")).toBe(false);
    expect(credentialsMatch("", "")).toBe(false);
  });
  it("can't be signed into when the password is missing or too short", async () => {
    const { credentialsMatch, adminConfigured } = await import("../admin");
    process.env.ADMIN_PASSWORD = "short"; expect(adminConfigured()).toBe(false); expect(credentialsMatch("kimberlyrmunyoro@gmail.com", "short")).toBe(false);
    delete process.env.ADMIN_PASSWORD; expect(credentialsMatch("kimberlyrmunyoro@gmail.com", "")).toBe(false);
  });
  it("issues sessions that can't be forged or tampered with", async () => {
    const { makeSession, sessionValid } = await import("../admin");
    const s = makeSession();
    expect(sessionValid(s)).toBe(true);
    const [body, sig] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ exp: Date.now() + 1e10 })).toString("base64url");
    expect(sessionValid(`${forged}.${sig}`)).toBe(false);
    expect(sessionValid(`${body}.${sig.slice(0, -3)}abc`)).toBe(false);
    expect(sessionValid("nonsense")).toBe(false);
  });
  it("signs every session out when the admin password changes", async () => {
    const { makeSession, sessionValid } = await import("../admin");
    const s = makeSession();
    process.env.ADMIN_PASSWORD = "A-Brand-New-Password-2027";
    expect(sessionValid(s)).toBe(false);
  });
  it("answers 'Not found' to admin routes without a valid session, and serves them with one", async () => {
    const { adminOnly, makeSession, COOKIE } = await import("../admin");
    const route = adminOnly(async () => Response.json({ ok: true, secret: "figures" }));
    const anon = await route(new Request("http://x/api/admin/overview"), {});
    expect(anon.status).toBe(404); expect(await anon.text()).not.toContain("figures");
    const withCookie = await route(new Request("http://x/api/admin/overview", { headers: { cookie: `other=1; ${COOKIE}=${makeSession()}` } }), {});
    expect(withCookie.status).toBe(200);
  });
});
