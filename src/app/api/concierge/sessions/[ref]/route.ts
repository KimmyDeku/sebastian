import { withOwner } from "@/lib/concierge/server/http";
import { snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
export const GET = (req: Request, { params }: { params: { ref: string } }) => withOwner(req, (uid) => snapshot(uid, params.ref));
