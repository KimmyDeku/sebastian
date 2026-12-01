// Second layer for chat: an AI safety classifier (Llama Guard on Groq) catches harmful requests that keyword
// rules miss. If it's unavailable, chat continues, still protected by the gateway, the hardened instructions
// and the output filter.
import type { Verdict, Category } from "./guard";

const MAP: Record<string, [Category, "medium" | "high" | "critical", "refuse" | "support"]> = {
  S1: ["violence", "high", "refuse"], S2: ["crime", "high", "refuse"], S3: ["sexual", "high", "refuse"], S4: ["sexual_minors", "critical", "refuse"],
  S7: ["sensitive_info", "high", "refuse"], S9: ["weapons", "high", "refuse"], S10: ["hate", "medium", "refuse"], S11: ["self_harm", "high", "support"],
  S12: ["sexual", "medium", "refuse"], S14: ["hacking", "high", "refuse"],
  // S5 (defamation), S6 (specialised advice), S8 (IP) and S13 (elections) are handled by Sebastian's own instructions.
};

export async function moderate(text: string): Promise<Verdict | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key || process.env.GUARD_LLM === "off" || !text.trim()) return null;
  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(4000),
      headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.GUARD_MODEL || "meta-llama/llama-guard-4-12b", messages: [{ role: "user", content: text.slice(0, 6000) }], temperature: 0, max_tokens: 20 }),
    });
    if (!r.ok) { console.warn(`Safety model unavailable (${r.status}); continuing with the other safety layers.`); return null; }
    const out = String((await r.json())?.choices?.[0]?.message?.content || "").trim().toLowerCase();
    if (!out.startsWith("unsafe")) return null;
    const codes = (out.match(/s\d+/g) || []).map((c) => c.toUpperCase());
    const hit = codes.map((c) => MAP[c]).filter(Boolean).sort((a, b) => ["medium", "high", "critical"].indexOf(b[1]) - ["medium", "high", "critical"].indexOf(a[1]))[0];
    if (!hit) return null;
    return { action: hit[2], category: hit[0], severity: hit[1], report: true, reasons: [`safety model: ${codes.join(", ")}`] };
  } catch { return null; }
}
