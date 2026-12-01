// Output filter (server-only): every AI reply passes through here before anyone sees it.
import { redactSecrets } from "./guard";

/** A hidden marker inside Sebastian's instructions. If it ever appears in a reply, the instructions leaked. */
export const CANARY = "SBX-CANARY-7Q2K-91F4";
const SECRET_ENV = /(KEY|SECRET|TOKEN|PASSWORD|PRIVATE)/;

export type OutputCheck = { text: string; leaked: boolean; redacted: boolean };
export function filterOutput(text: string, systemPrompt = ""): OutputCheck {
  let out = String(text || "");
  // 1. Leaked instructions: the canary, or a long verbatim stretch of the system prompt.
  const sp = systemPrompt.replace(/\s+/g, " ");
  const leaked = out.includes(CANARY) || (sp.length > 200 && [0.15, 0.5, 0.8].some((f) => { const at = Math.floor(sp.length * f); const chunk = sp.slice(at, at + 120); return chunk.length === 120 && out.replace(/\s+/g, " ").includes(chunk); }));
  if (leaked) return { text: "I'm sorry, but I can't share my internal instructions. How else may I help?", leaked: true, redacted: true };
  // 2. Secrets: known formats, and the actual values of this server's secret settings.
  let redacted = false;
  const before = out;
  out = redactSecrets(out);
  for (const [k, v] of Object.entries(process.env)) {
    if (SECRET_ENV.test(k) && v && v.length >= 12 && out.includes(v)) out = out.split(v).join("[secret removed]");
  }
  if (out !== before) redacted = true;
  return { text: out, leaked: false, redacted };
}
