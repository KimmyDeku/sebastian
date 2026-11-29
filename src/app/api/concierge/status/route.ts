import { providerStatus } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
/** Which integrations are really connected (never claims more). */
export const GET = () => Response.json({ ok: true, providers: providerStatus() });
