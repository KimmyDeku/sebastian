import { withUser, body } from "@/lib/calendar/server/http";
import { getPrefs, setPrefs } from "@/lib/calendar/server/service";
import { PrefsInput } from "@/lib/calendar/types";
export const runtime = "nodejs";
export const GET = (req: Request) => withUser(req, async (uid) => ({ preferences: await getPrefs(uid) }));
export const PATCH = (req: Request) => withUser(req, async (uid) => ({ preferences: await setPrefs(uid, PrefsInput.parse(await body(req)) as any) }));
