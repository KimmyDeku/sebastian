import { withUser, body } from "@/lib/calendar/server/http";
import { authUrl, googleConfigured } from "@/lib/calendar/server/google";
import { signState, keyConfigured } from "@/lib/calendar/server/crypto";
import { CalError } from "@/lib/calendar/server/service";
export const runtime = "nodejs";

/** Starts connecting Google Calendar: returns Google's consent page address (least-privilege scopes, 6.1). */
export const POST = (req: Request) => withUser(req, async (uid) => {
  if (!googleConfigured()) throw new CalError("Google Calendar isn't set up on the server (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).", 503, "not_configured");
  if (!keyConfigured()) throw new CalError("CALENDAR_TOKEN_KEY isn't set on the server.", 503, "not_configured");
  const mode = (await body(req)).mode === "read_write" ? "read_write" : "read";
  return { url: authUrl(signState({ uid, mode }), mode) };
});
