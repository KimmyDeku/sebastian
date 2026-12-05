// Guardrails for Sebastian's browser (pure, tested). The agent proposes; these rules decide.

/** Buttons that commit the user to something: never pressed without the user's approval. */
export const COMMIT = /\b(pay|pay now|purchase|buy( now)?|place (your |my )?order|complete (my |your |the )?(booking|purchase|order|reservation|payment)|confirm( and pay| (the |your |my )?(booking|purchase|order|reservation|payment|appointment))|book( now| (this|it|the (flight|room|hotel|table|ticket)s?))?|reserve( now| (this|it|a table))?|checkout|check out|submit( (order|payment|booking|application|request))?|send( (message|email|request|enquiry|inquiry))?|post|publish|sign up|subscribe|donate|transfer|delete( account)?)\b/i;
/** Labels that look like commit buttons but are only navigation. */
const SAFE = /\b(search|find|show|see|view|filter|sort|compare|more|next|continue to (search|results)|select (date|dates|flight|seat)|details|menu|accept( all)? cookies|reject( all)? cookies|close|dismiss|ok|got it|load more)\b/i;

export const isCommitLabel = (label: string) => {
  const l = String(label || "").trim();
  if (!l || l.length > 60) return false;
  return COMMIT.test(l) && !(SAFE.test(l) && !/\b(pay|purchase|buy|order|booking|book|reserve|checkout)\b/i.test(l));
};

export type Field = { tag: string; type?: string; label?: string; name?: string; autocomplete?: string };
/** Fields Sebastian never types into: the user does (passwords, cards, ID numbers, codes). */
const SENSITIVE = /(password|passcode|card ?(number|no)|cc-?(number|csc|exp)|cvv|cvc|security code|expir(y|ation)|iban|account number|routing|sort code|swift|bic|passport|national id|id number|ssn|social security|tax id|pin\b|otp|one[- ]time|verification code|2fa|auth(entication)? code|mother'?s maiden)/i;
export function isSensitiveField(f: Field) {
  if ((f.type || "").toLowerCase() === "password") return true;
  if (/^cc-|^one-time-code$|^current-password$|^new-password$/i.test(f.autocomplete || "")) return true;
  return SENSITIVE.test(`${f.label || ""} ${f.name || ""} ${f.autocomplete || ""}`);
}

/** Only ordinary web pages; never local files, browser internals or private networks. */
export function safeUrl(raw: string, allowPrivate = false): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  const priv = h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "[::1]" || h === "metadata.google.internal";
  if (priv && !allowPrivate) return null;
  return u.toString();
}

export type Blocker = { kind: "captcha" | "login" | "payment"; reason: string } | null;
/** Things only the user may handle: human checks, sign-ins and card payment forms. */
export function detectBlocker(o: { iframes: string[]; text: string; fields: Field[]; url: string }): Blocker {
  const t = (o.text || "").slice(0, 4000).toLowerCase();
  if (o.iframes.some((s) => /recaptcha|hcaptcha|turnstile|challenges\.cloudflare|arkoselabs|funcaptcha|captcha/i.test(s)) || /\b(verify (that )?you('| a)re (a )?human|are you a robot|i'm not a robot|press (and|&) hold|complete the security check|unusual traffic from your computer|checking (if the site connection is secure|your browser))\b/.test(t))
    return { kind: "captcha", reason: "The site wants to check that a person is browsing." };
  if (o.fields.some((f) => /^cc-/.test(f.autocomplete || "") || /card ?number|cvv|cvc|security code/i.test(`${f.label} ${f.name}`)))
    return { kind: "payment", reason: "This is a payment form. Card details are always entered by you." };
  if (o.fields.some((f) => (f.type || "").toLowerCase() === "password"))
    return { kind: "login", reason: "The site wants you to sign in. Sebastian never types passwords." };
  return null;
}

/** Keys the agent may press. */
export const KEYS = ["Enter", "Tab", "Escape", "ArrowDown", "ArrowUp", "PageDown", "PageUp"];
export const MAX_STEPS = 30;

/** Allowed state changes for browser sessions. */
const NEXT: Record<string, string[]> = {
  created: ["executing"],
  executing: ["executing", "awaiting_clarification", "awaiting_approval", "needs_attention", "completed"],
  awaiting_clarification: ["executing"],
  awaiting_approval: ["approved", "executing"],
  approved: ["completing", "executing"],
  completing: ["executing", "needs_attention", "completed"],
  needs_attention: ["executing"],
};
export function canMove(from: string, to: string) {
  if (["completed", "cancelled", "failed"].includes(from)) return false;
  if (to === "cancelled" || to === "failed") return true;
  return (NEXT[from] || []).includes(to);
}
