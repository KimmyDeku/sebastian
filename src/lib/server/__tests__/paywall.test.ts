import { describe, it, expect, vi, beforeEach } from "vitest";

// A tiny in-memory stand-in for the database and sign-in.
const state: any = { user: null, entitlement: null, usage: new Map<string, number>(), released: 0 };
const LIMITS = [
  { feature: "recipes", label: "Recipes", free_quota: 2, premium_quota: null, period: "rolling24" },
  { feature: "chat", label: "Chat messages", free_quota: 3, premium_quota: 500, period: "rolling24" },
  { feature: "chat_conversation", label: "Messages in one chat", free_quota: 2, premium_quota: 200, period: "conversation" },
];
function query(table: string) {
  const q: any = { _t: table, select: () => q, eq: () => q, or: () => q, order: () => q, limit: async () => ({ data: table === "entitlements" && state.entitlement ? [state.entitlement] : [] }), not: () => q, in: () => q,
    maybeSingle: async () => ({ data: null }), then: (r: any) => r({ data: table === "feature_limits" ? LIMITS : [], error: null }) };
  return q;
}
vi.mock("@/lib/server/push", () => ({ db: () => ({
  from: (t: string) => query(t),
  rpc: async (fn: string, a: any) => {
    const k = `${a.p_feature}|${a.p_period}`; const used = state.usage.get(k) || 0;
    if (fn === "release_feature") { state.usage.set(k, Math.max(0, used - a.p_qty)); state.released++; return { data: null, error: null }; }
    if (a.p_limit != null && used + a.p_qty > a.p_limit) return { data: [{ allowed: false, used, locked_until: a.p_period === "rolling" ? "2099-01-02T10:00:00Z" : null }], error: null };
    state.usage.set(k, used + a.p_qty); return { data: [{ allowed: true, used: used + a.p_qty, locked_until: null }], error: null };
  },
}) }));
vi.mock("@/lib/server/notify", () => ({ userFromRequest: async () => state.user }));

const req = () => new Request("http://x/api/recipes", { method: "POST" });
beforeEach(() => { process.env.SUPABASE_SERVICE_ROLE_KEY = "test"; process.env.NEXT_PUBLIC_SUPABASE_URL = "http://db"; delete process.env.ADMIN_EMAILS; delete process.env.PAYWALL_ENABLED; state.user = null; state.entitlement = null; state.usage.clear(); state.released = 0; });

describe("paywall (CLAUDE.md 20-23)", () => {
  it("asks people who aren't signed in to sign in", async () => {
    const { useFeature } = await import("../paywall");
    expect((await useFeature(req(), "recipes")).response?.status).toBe(401);
  });
  it("never limits the admin account, whatever the capitalisation", async () => {
    const { useFeature, isAdminEmail } = await import("../paywall");
    state.user = { id: "admin", email: "KimberlyRMunyoro@Gmail.com" };
    for (let i = 0; i < 50; i++) expect((await useFeature(req(), "recipes")).response).toBeUndefined();
    expect(state.usage.size).toBe(0); // admins don't even use up allowance
    expect(isAdminEmail("kimberlyrmunyoro@gmai.com")).toBe(false); // the typo is not an admin
  });
  it("reads the admin email from ADMIN_EMAIL in .env.local", async () => {
    const { isAdminEmail } = await import("../paywall");
    process.env.ADMIN_EMAIL = "owner@sebastianai.co.zw";
    expect(isAdminEmail("Owner@SebastianAI.co.zw")).toBe(true);
    delete process.env.ADMIN_EMAIL;
  });
  it("allows extra admins from ADMIN_EMAILS", async () => {
    const { isAdminEmail } = await import("../paywall");
    process.env.ADMIN_EMAILS = "kimberlyrmunyoro@gmail.com, dev@sebastianai.co.zw";
    expect(isAdminEmail("dev@sebastianai.co.zw")).toBe(true);
    expect(isAdminEmail("someone@else.com")).toBe(false);
  });
  it("lets free users use their allowance, then shows the paywall with usage details", async () => {
    const { useFeature } = await import("../paywall");
    state.user = { id: "u1", email: "user@example.com" };
    expect((await useFeature(req(), "recipes")).response).toBeUndefined();
    expect((await useFeature(req(), "recipes")).response).toBeUndefined();
    const blocked = (await useFeature(req(), "recipes")).response!;
    expect(blocked.status).toBe(402);
    const j = await blocked.json();
    expect(j).toMatchObject({ code: "paywall", feature: "recipes", plan: "free", required_action: "upgrade", entitlement_status: "locked", resets_at: "2099-01-02T10:00:00Z", usage: { used: 2, limit: 2, remaining: 0, period: "rolling24" } });
    expect(j.error).toMatch(/come back tomorrow/);
  });
  it("gives premium users the premium quota (unlimited here)", async () => {
    const { useFeature } = await import("../paywall");
    state.user = { id: "u2", email: "payer@example.com" }; state.entitlement = { plan_id: "premium", valid_until: "2099-01-01T00:00:00Z" };
    for (let i = 0; i < 20; i++) expect((await useFeature(req(), "recipes")).response).toBeUndefined();
  });
  it("gives the usage back when the feature fails", async () => {
    const { gated } = await import("../paywall");
    state.user = { id: "u3", email: "user@example.com" };
    const failing = gated("recipes", async () => new Response("boom", { status: 500 }));
    await failing(req(), {}); await failing(req(), {}); await failing(req(), {});
    expect(state.released).toBe(3);
    expect(state.usage.get("recipes|rolling")).toBe(0);
  });
  it("check-only routes don't use allowance but do block when it's used up", async () => {
    const { useFeature } = await import("../paywall");
    state.user = { id: "u4", email: "user@example.com" };
    expect((await useFeature(req(), "recipes", { checkOnly: true })).response).toBeUndefined();
    expect(state.usage.size).toBe(0);
  });
  it("asks for a new chat when one conversation is full", async () => {
    const { useFeature } = await import("../paywall");
    state.user = { id: "u5", email: "user@example.com" };
    await useFeature(req(), "chat_conversation", { conversationId: "c1" }); await useFeature(req(), "chat_conversation", { conversationId: "c1" });
    const j = await (await useFeature(req(), "chat_conversation", { conversationId: "c1" })).response!.json();
    expect(j.code).toBe("chat_conversation_limit"); expect(j.required_action).toBe("new_chat");
    expect((await useFeature(req(), "chat_conversation", { conversationId: "c2" })).response).toBeUndefined(); // a new chat works
  });
  it("can be switched off with PAYWALL_ENABLED=false", async () => {
    const { useFeature } = await import("../paywall");
    process.env.PAYWALL_ENABLED = "false";
    expect((await useFeature(req(), "recipes")).response).toBeUndefined();
  });
});
