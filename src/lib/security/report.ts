// Records security incidents, emails the admin (throttled; critical always), and applies temporary lockouts.
import { createHash } from "crypto";
import { db } from "@/lib/server/push";
import { sendMail } from "@/lib/server/mail";
import { redactSecrets } from "./guard";

export const internalSecret = () => process.env.SECURITY_REPORT_SECRET || process.env.CRON_SECRET || process.env.BILLING_SECRET || "";
const adminEmail = () => (process.env.ADMIN_EMAIL || "kimberlyrmunyoro@gmail.com").split(",")[0].trim();
const SERIOUS = ["prompt_injection", "secrets", "other_users_data", "hacking"];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export type Incident = { user_id?: string | null; email?: string | null; category: string; severity: "medium" | "high" | "critical"; action: "refused" | "supported" | "blocked" | "output_filtered"; route?: string; reasons?: string[]; excerpt?: string; ip?: string };

export async function recordIncident(i: Incident) {
  const c = db();
  const excerpt = redactSecrets(String(i.excerpt || "")).replace(/\s+/g, " ").slice(0, 300);
  const ip_hash = i.ip ? createHash("sha256").update(`${i.ip}|${internalSecret()}`).digest("hex").slice(0, 24) : null;
  const { data: row } = await c.from("security_events").insert({ user_id: i.user_id || null, email: i.email || null, category: i.category, severity: i.severity, action: i.action, route: i.route || null, reasons: i.reasons || [], excerpt, ip_hash }).select("id").single();
  // Lockout: 5 serious attempts in an hour pause this user's AI features for an hour.
  let lockedUntil: string | null = null;
  if (i.user_id && SERIOUS.includes(i.category)) {
    const { count } = await c.from("security_events").select("id", { count: "exact", head: true }).eq("user_id", i.user_id).in("category", SERIOUS).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    if ((count || 0) >= 5) { lockedUntil = new Date(Date.now() + 3600e3).toISOString(); await c.from("security_blocks").upsert({ user_id: i.user_id, until: lockedUntil, reason: "Repeated prompt-injection or data-access attempts" }); }
  }
  // Email the admin: at most once per user and category per hour; critical incidents and new lockouts always.
  let send = i.severity === "critical" || !!lockedUntil;
  if (!send) {
    const q = c.from("security_events").select("id", { count: "exact", head: true }).eq("category", i.category).eq("emailed", true).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    const { count } = await (i.user_id ? q.eq("user_id", i.user_id) : q.is("user_id", null));
    send = !count;
  }
  if (send) {
    const label = i.category.replace(/_/g, " ");
    const r = await sendMail({
      to: adminEmail(),
      subject: `${i.severity === "critical" ? "URGENT: " : ""}Sebastian safety alert: ${label}${lockedUntil ? " (account paused)" : ""}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px">
        <h2 style="font-family:Georgia,serif;font-weight:normal">Sebastian safety alert</h2>
        <p><b>What:</b> ${esc(label)} (${i.severity}). Sebastian ${i.action === "supported" ? "responded with care and helpline information" : i.action === "output_filtered" ? "stopped a reply that would have leaked protected information" : "politely refused"}.</p>
        <p><b>Who:</b> ${esc(i.email || "unknown user")}${i.user_id ? ` (${esc(i.user_id)})` : ""}<br><b>Where:</b> ${esc(i.route || "-")}<br><b>When:</b> ${new Date().toUTCString()}</p>
        ${i.reasons?.length ? `<p><b>Why:</b> ${esc(i.reasons.join("; "))}</p>` : ""}
        <p><b>Excerpt (shortened, secrets removed):</b><br><span style="background:#f6f3ec;display:block;padding:8px">${esc(excerpt)}</span></p>
        ${lockedUntil ? `<p><b>This account's AI features are paused until ${new Date(lockedUntil).toUTCString()}.</b></p>` : ""}
        ${i.category === "self_harm" ? "<p>Sebastian shared emergency and helpline information. If you know this person, consider checking in on them.</p>" : ""}
        <p style="color:#777;font-size:12px">Further alerts of this kind for this user are paused for an hour. See /admin, Security, for the full list.</p></div>`,
    }).catch(() => ({ ok: false }));
    if (r.ok && row) await c.from("security_events").update({ emailed: true }).eq("id", row.id);
  }
  return { lockedUntil };
}
