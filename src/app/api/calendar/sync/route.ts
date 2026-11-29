import { db } from "@/lib/server/push";
import { withUser, body } from "@/lib/calendar/server/http";
import { syncConnection } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const maxDuration = 60;
export const POST = (req: Request) => withUser(req, async (uid) => {
  const b = await body(req);
  const { data: conns } = await db().from("calendar_connections").select("id").eq("user_id", uid).neq("connection_status", "disconnected");
  const results = [];
  for (const c of (conns || []).filter((x: any) => !b.connection_id || x.id === b.connection_id)) results.push(await syncConnection(uid, c.id, !!b.full));
  return { results };
});
