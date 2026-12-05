import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { db } from "@/lib/server/push";
export const runtime = "nodejs";
/** The latest picture of the session's browser. */
export const GET = (req: Request, { params }: { params: { ref: string } }) => withOwner(req, async (uid) => {
  const s = await ownedSession(uid, params.ref);
  const { data } = await db().from("concierge_frames").select("image, url, updated_at").eq("session_id", s.id).maybeSingle();
  if (!data) return { frame: null };
  return Response.json({ ok: true, frame: `data:image/jpeg;base64,${data.image}`, url: data.url, at: data.updated_at }, { headers: { "cache-control": "no-store" } });
});
