import { db } from "@/lib/server/push";
import { syncConnection, monitorUser, expireProposals, sendDueReminders } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Background job (14): incremental sync for connected calendars (a full reconciliation once a day),
 * monitoring for users with upcoming events, and expiry of stale approvals. Call every 10-15 minutes
 * with ?key=CRON_SECRET. Work is limited per run so it fits in a serverless function.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || new URL(req.url).searchParams.get("key") !== process.env.CRON_SECRET) return Response.json({ ok: false, error: "Not allowed." }, { status: 403 });
  const started = Date.now(), c = db();
  await expireProposals();
  const reminders = await sendDueReminders(15).catch(() => 0);
  const { data: conns } = await c.from("calendar_connections").select("id, user_id, last_sync_attempt_at, last_successful_sync_at").in("connection_status", ["connected", "synced", "sync_failed", "sync_delayed", "syncing"]).order("last_sync_attempt_at", { ascending: true, nullsFirst: true }).limit(25);
  const synced: any[] = []; const users = new Set<string>();
  for (const x of conns || []) {
    if (Date.now() - started > 40000) break;
    // A full reconciliation on the first sync and once a day (during 02:00 UTC); otherwise incremental.
    const full = !x.last_successful_sync_at || new Date().getUTCHours() === 2;
    synced.push(await syncConnection(x.user_id, x.id, full).catch((e) => ({ ok: false, error: String(e?.message || e) })));
    users.add(x.user_id);
  }
  // Monitoring for users with Sebastian-native events coming up (connected users were monitored by their sync).
  const { data: soon } = await c.from("calendar_events").select("user_id").is("deleted_at", null).gte("start_at", new Date().toISOString()).lte("start_at", new Date(Date.now() + 7 * 86400000).toISOString()).limit(500);
  let monitored = 0;
  for (const uid of Array.from(new Set((soon || []).map((r: any) => r.user_id)))) {
    if (users.has(uid) || Date.now() - started > 50000) continue;
    await monitorUser(uid).catch(() => null); monitored++;
  }
  return Response.json({ ok: true, synced: synced.length, monitored, reminders, ms: Date.now() - started });
}
