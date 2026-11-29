/**
 * The admin console's sign-in. Server-only. Credentials come from ADMIN_EMAIL and ADMIN_PASSWORD in the
 * environment; the session is a signed, HTTP-only cookie. Nothing in the normal app links here.
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { db } from "./push";

export const COOKIE = "seb_admin";
const SESSION_HOURS = 8;
const sha = (s: string) => createHash("sha256").update(s).digest();
const email = () => (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = () => process.env.ADMIN_PASSWORD || "";
export const adminConfigured = () => !!email() && password().length >= 12;
// Changing ADMIN_PASSWORD changes this secret, which signs every existing admin session out.
const secret = () => sha(`${process.env.ADMIN_SESSION_SECRET || ""}|${password()}|${process.env.BILLING_SECRET || ""}|sebastian-admin`);

/** Compares in constant time, so response timing reveals nothing about how close a guess was. */
export function credentialsMatch(e: string, p: string) {
  if (!adminConfigured()) return false;
  const a = timingSafeEqual(sha(String(e || "").trim().toLowerCase()), sha(email()));
  const b = timingSafeEqual(sha(String(p || "")), sha(password()));
  return a && b;
}
export function makeSession() {
  const body = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_HOURS * 3600e3 })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}
export function sessionValid(token?: string | null) {
  if (!token || !adminConfigured()) return false;
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;
  const want = createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return false;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()).exp > Date.now(); } catch { return false; }
}
const cookieFrom = (req: Request) => (req.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || null;
export const isAdminRequest = (req: Request) => sessionValid(cookieFrom(req));
export const cookieHeader = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
export const sessionMaxAge = SESSION_HOURS * 3600;

/** Lockout: 5 failed attempts from one connection in 15 minutes locks sign-in for that connection. */
export function ipHash(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", secret()).update(ip).digest("hex").slice(0, 32);
}
export async function lockedOut(hash: string) {
  const { count } = await db().from("admin_login_attempts").select("id", { count: "exact", head: true }).eq("ip_hash", hash).eq("success", false).gte("created_at", new Date(Date.now() - 15 * 60000).toISOString());
  return (count || 0) >= 5;
}
export const recordAttempt = (hash: string, success: boolean) => db().from("admin_login_attempts").insert({ ip_hash: hash, success });
export const adminAudit = (action: string, target?: string | null, details: any = {}) => db().from("admin_audit").insert({ action, target: target || null, details });

/** Wraps admin API routes: anything without a valid admin session gets a plain 404 (it doesn't exist). */
export function adminOnly(handler: (req: Request, ctx: any) => Promise<Response>) {
  return async (req: Request, ctx: any) => {
    if (!isAdminRequest(req)) return new Response("Not found", { status: 404 });
    try { return await handler(req, ctx); }
    catch (e: any) { console.error("admin route", e?.message); return Response.json({ ok: false, error: "Something went wrong." }, { status: 500 }); }
  };
}
