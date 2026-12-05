import { describe, it, expect, vi, beforeEach } from "vitest";
const auth = { getSession: vi.fn(), refreshSession: vi.fn(), signInAnonymously: vi.fn() };
vi.mock("../supabase", () => ({ cloudEnabled: true, supabase: { auth } }));
let sessionId: string | null = "u1";
vi.mock("../store", () => ({ useStore: { getState: () => ({ sessionId }) } }));
const load = async () => { vi.resetModules(); return (await import("../serverSession")).ensureServerSession; };

describe("keeping a server sign-in without asking the user", () => {
  beforeEach(() => { Object.values(auth).forEach((f) => f.mockReset()); sessionId = "u1"; });
  it("uses the current sign-in", async () => {
    auth.getSession.mockResolvedValue({ data: { session: { access_token: "live" } } });
    expect(await (await load())()).toBe("live");
    expect(auth.refreshSession).not.toHaveBeenCalled();
  });
  it("renews an expired one", async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    auth.refreshSession.mockResolvedValue({ data: { session: { access_token: "renewed" } } });
    expect(await (await load())()).toBe("renewed");
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });
  it("starts a guest session when it can't be renewed", async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    auth.refreshSession.mockResolvedValue({ data: { session: null } });
    auth.signInAnonymously.mockResolvedValue({ data: { session: { access_token: "guest" } } });
    expect(await (await load())()).toBe("guest");
  });
  it("never starts a guest session for someone who isn't using Sebastian", async () => {
    sessionId = null;
    auth.getSession.mockResolvedValue({ data: { session: null } });
    auth.refreshSession.mockResolvedValue({ data: { session: null } });
    expect(await (await load())()).toBeNull();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });
  it("stops trying guest sessions for a while if they're switched off", async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    auth.refreshSession.mockResolvedValue({ data: { session: null } });
    auth.signInAnonymously.mockResolvedValue({ data: { session: null }, error: { message: "Anonymous sign-ins are disabled" } });
    const ensure = await load();
    expect(await ensure()).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    expect(await ensure()).toBeNull();
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
});
