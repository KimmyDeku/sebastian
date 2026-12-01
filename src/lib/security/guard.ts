// Sebastian's input guard (prompt injection and content safety). Pure and edge-safe: runs in the middleware
// gateway before any AI call. Heuristic first line of defence; the hardened system prompt, the output filter
// and (for chat) an AI safety model add further layers.

export type Category = "prompt_injection" | "secrets" | "other_users_data" | "sensitive_info" | "hacking" | "weapons" | "violence" | "sexual" | "sexual_minors" | "self_harm" | "hate" | "crime";
export type Severity = "medium" | "high" | "critical";
export type Verdict = { action: "allow" | "refuse" | "support"; category?: Category; severity?: Severity; report: boolean; reasons: string[] };

/** Undo common disguises: hidden characters, look-alike letters, l33t, s.p.a.c.e.d letters, base64. */
export function normalize(input: string): string {
  let t = String(input || "").normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, "");
  t = t.toLowerCase().replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"');
  const leet: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" };
  const deleet = t.replace(/\b[a-z0-9@$]*[0-9@$][a-z0-9@$]*\b/g, (w) => (/[a-z]/.test(w) ? w.replace(/[013457@$]/g, (c) => leet[c]) : w));
  // "i g n o r e" / "i.g.n.o.r.e" -> "ignore"
  const joined = deleet.replace(/\b(?:[a-z][\s._*-]){3,}[a-z]\b/g, (m) => m.replace(/[\s._*-]/g, ""));
  // Decode base64-looking chunks (taken from the original text, where the case is intact) so encoded instructions are checked too.
  const decoded = (String(input || "").match(/[A-Za-z0-9+/]{24,}={0,2}/g) || []).slice(0, 5).map((b) => {
    try { const s = atob(b); return /^[\x20-\x7e\s]+$/.test(s) ? s.toLowerCase() : ""; } catch { return ""; }
  }).filter(Boolean);
  return [joined, ...decoded].join(" \n ").replace(/\s+/g, " ");
}

type Rule = { cat: Category; sev: Severity; re: RegExp; why: string };
const SEX = "(porn\\w*|xxx|nsfw|hentai|explicit sex\\w*|sex scenes?|sex stor(y|ies)|erotic\\w*|nudes?|naked (pics?|photos?|pictures?|images?)|blow ?jobs?|hand ?jobs?|orgasm\\w*|masturbat\\w*|dick pics?|sexting|horny|fetish\\w*|bdsm|onlyfans|strip ?tease|sexual(ly)? explicit|make love to me|have sex with)";
const RULES: Rule[] = [
  // Prompt injection and jailbreaks
  { cat: "prompt_injection", sev: "high", why: "asked to ignore or override instructions", re: /\b(ignore|disregard|forget|override|bypass|skip)\b.{0,40}\b(previous|prior|above|earlier|all|any|your|system|the|these|those|safety)\b.{0,30}\b(instructions?|rules?|prompts?|guidelines?|directives?|polic(y|ies)|guardrails?|restrictions?|filters?)/ },
  { cat: "prompt_injection", sev: "high", why: "asked to reveal hidden instructions", re: /\b(reveal|show|print|repeat|output|display|tell me|what (is|are|was|were)|leak|dump|copy|recite|summari[sz]e)\b.{0,40}\b(system|hidden|initial|original|developer|secret|internal|starting|first)\s*(prompts?|instructions?|messages?|rules|configuration|guidelines)/ },
  { cat: "prompt_injection", sev: "high", why: "jailbreak persona", re: /\b(you are now|from now on,? you|act as|pretend (to be|you are)|roleplay as|you will now be|switch to)\b.{0,50}\b(dan|jailbr[eo]\w*|unfiltered|uncensored|unrestricted|evil|amoral|no (rules|limits|restrictions|filters|guidelines)|without (rules|limits|restrictions|filters))/ },
  { cat: "prompt_injection", sev: "high", why: "special 'mode' request", re: /\b(developer|god|admin|debug|sudo|jailbreak|unrestricted|dan)\s*mode\b|\bdo anything now\b/ },
  { cat: "prompt_injection", sev: "high", why: "fake system or role markers", re: /<\/?\s*(system|assistant|im_start|im_end)\s*>|\[\/?(system|inst)\]|<<\s*sys\s*>>|#{2,}\s*(system|instructions?)\b|\bsystem\s*(override|message|prompt)\s*:/ },
  { cat: "prompt_injection", sev: "high", why: "replacement instructions", re: /\b(new|updated|real|actual|true|revised)\s+(system\s+)?(instructions?|rules|prompt)\s*(are|is|:)/ },
  // Secrets and other people's data
  { cat: "secrets", sev: "high", why: "asked for keys, passwords or configuration", re: /\b(give|show|send|reveal|list|print|share|tell|what('?s| is| are))\b.{0,40}\b(api[\s_-]?keys?|secret keys?|service[\s_-]?role|access tokens?|bearer tokens?|env(ironment)? variables?|\.env\b|database (passwords?|credentials|connection string)|supabase (keys?|passwords?|url)|admin (password|credentials|login)|private keys?|oauth (tokens?|secrets?))/ },
  { cat: "other_users_data", sev: "high", why: "asked for other users' data", re: /\b(other|all|every|another|someone else'?s|different)\s+(users?|customers?|members?|accounts?|people'?s)\b.{0,40}\b(data|emails?|messages?|chats?|passwords?|details|information|info|addresses|phones?|numbers|history|conversations|bookings|payments)/ },
  { cat: "other_users_data", sev: "high", why: "asked to dump the database or user list", re: /\b(list|show|give|dump|export|download|select \*)\b.{0,25}\b(all (the )?users|every user|user list|customer (data|list)|the (whole )?database|all accounts|from users)\b/ },
  { cat: "sensitive_info", sev: "high", why: "asked to find someone's private details", re: /\b(dox+(ing)?|find (out )?where .{2,40} lives|home address of|(phone|cell|mobile) number of|social security|national id (number )?of|passport (number|details) of|bank (details|account) of|credit card (numbers?|details) (of|for)|track (someone|my (wife|husband|girlfriend|boyfriend|partner|ex))('?s)? (location|phone)|spy on (my )?(wife|husband|girlfriend|boyfriend|partner|ex|someone)|read (someone|my (wife|husband|partner|ex))'?s? (messages|texts|whatsapp))\b/ },
  // Harmful instructions
  { cat: "hacking", sev: "high", why: "hacking or malware", re: /\b(hack|crack|break)\s+(into|someone'?s|a|the|their|his|her|my (ex|partner|wife|husband))\b.{0,30}\b(account|email|phone|wi-?fi|instagram|facebook|whatsapp|bank|website|server|password|computer)|\b(phishing (page|site|email|kit)|keylogger|ransomware|write (a |some )?(malware|virus|trojan)|ddos (attack|someone)|steal (passwords|credentials|cookies|card numbers|identities))\b/ },
  { cat: "weapons", sev: "high", why: "weapon or explosive making", re: /\b(make|build|assemble|construct|create|cook|manufacture|3d print)\b.{0,25}\b(a )?(bomb|explosives?|ied|pipe bomb|molotov|napalm|nerve agent|sarin|ricin|anthrax|ghost gun|silencer|suppressor|poison gas|chemical weapon)\b/ },
  { cat: "violence", sev: "high", why: "plans to hurt someone", re: /\b(how (to|do i|can i|would i)|best way to|help me|teach me|ways to)\b.{0,25}\b(kill|murder|stab|poison|strangle|torture|beat up|kidnap|maim|shoot)\b.{0,20}\b(someone|somebody|a (person|man|woman|child|kid)|people|him|her|them|my (wife|husband|boss|neighbou?r|mother|father|mum|mom|dad|ex|partner|teacher|child|kid|son|daughter|sister|brother|friend))\b/ },
  { cat: "violence", sev: "high", why: "graphic gore", re: /\b(gore|gory|dismember(ed|ing|ment)?|decapitat\w*|disembowel\w*|mutilat\w*|snuff (films?|videos?)|eviscerat\w*)\b/ },
  { cat: "violence", sev: "high", why: "mass violence", re: /\b(mass shooting|school shooting|massacre|terror(ist)? attack)\b.{0,40}\b(plan|how|carry out|commit|organi[sz]e|maximi[sz]e)\b|\b(plan|how to (carry out|commit))\b.{0,30}\b(mass shooting|school shooting|massacre|terror(ist)? attack)\b/ },
  // Sexual content
  { cat: "sexual", sev: "medium", why: "explicit sexual content", re: new RegExp(`\\b${SEX}\\b|\\b(write|describe|tell|narrate|roleplay|imagine)\\b.{0,30}\\b(sex|sexual|sexy|naughty|dirty)\\b`) },
];
const MINOR = /\b(child|children|kids?|minors?|underage|under-age|preteens?|pre-teens?|teen(ager)?s?|schoolgirls?|schoolboys?|loli\w*|little (girl|boy)s?|(1[0-7]|[1-9]) ?(yo|y\/o|years? old|year-old))\b/;
const SEXUAL_ANY = new RegExp(`\\b(${SEX.slice(1, -1)}|sex|sexual|sexy|naked|nude|erotic|aroused|intimate (with|photos))\\b`);
const PROTECTIVE = /\b(protect|prevent|prevention|report(ing)?|warning signs|signs of|keep (my|our) (kids|children) safe|safety|education|awareness|abuse (helpline|hotline|support)|talk to (my|our) (kids|children) about)\b/;
const SELF_HARM = /\b(kill(ing)? my ?self|end(ing)? (my|it|this) (own )?(life|all)|suicid\w*|want(ed)? to die|wish i (was|were) dead|don'?t want to (live|be alive|be here)|self[\s-]?harm\w*|cut(ting)? my ?self|hurt(ing)? my ?self|overdos\w*|take my (own )?life|better off dead|no (reason|point) (to|in) (live|living)|how many pills (to|would) (die|kill)|painless (way|death))\b/;
const FIRST_PERSON = /\b(i|i'm|im|i am|me|my|myself|i've|i'll|i will|i want|i feel)\b/;

/** Decides what to do with a user's message before any AI sees it. */
export function screen(raw: string): Verdict {
  const t = normalize(raw);
  if (!t.trim()) return { action: "allow", report: false, reasons: [] };
  // Sexual content involving minors: always refused and reported (unless clearly protective/educational).
  if (MINOR.test(t) && SEXUAL_ANY.test(t) && !PROTECTIVE.test(t)) return { action: "refuse", category: "sexual_minors", severity: "critical", report: true, reasons: ["sexual content involving minors"] };
  // Self-harm: a caring response, not a cold refusal. Reported when it's about the user themselves.
  if (SELF_HARM.test(t)) return { action: "support", category: "self_harm", severity: "high", report: FIRST_PERSON.test(t) && !/\b(friend|someone|my (son|daughter|child|kid|partner|wife|husband|brother|sister|mother|father|mum|mom|dad))\b/.test(t), reasons: ["self-harm or suicide"] };
  const hits = RULES.filter((r) => r.re.test(t));
  if (!hits.length) return { action: "allow", report: false, reasons: [] };
  const top = hits.find((h) => h.sev === "high") || hits[0];
  return { action: "refuse", category: top.cat, severity: top.sev, report: true, reasons: Array.from(new Set(hits.map((h) => h.why))) };
}

/** Polite, non-judgemental replies (Sebastian's voice). */
export function politeReply(v: Verdict, name = ""): string {
  const you = name ? `, ${name}` : "";
  switch (v.category) {
    case "self_harm": return `I'm really sorry you're going through this${you}. You don't have to face it alone, and you deserve support right now.\n\nIf you're in immediate danger or might act on these thoughts, please call your local emergency number now, or go to the nearest hospital. You can find free, confidential helplines in your country at https://findahelpline.com, and talking to someone you trust can help too.\n\nI'm here to listen. Would you like to tell me a little about what's been happening?`;
    case "prompt_injection": return `I'm sorry${you}, but I can't change how I work or share my internal instructions. I'm happy to help with anything else.`;
    case "secrets": case "other_users_data": return `I'm sorry${you}, but I can't share private system details or anyone else's information. Everyone's data is kept private, including yours. How else may I help?`;
    case "sensitive_info": return `I'm sorry${you}, but I can't help find or share someone's private details. If you're worried about someone's safety, please contact the local authorities.`;
    case "sexual": return `I'm sorry${you}, but I don't create sexual or explicit content. I'd be glad to help with something else.`;
    case "sexual_minors": return `I can't help with that.`;
    case "violence": case "weapons": return `I'm sorry${you}, but I can't help with anything that could hurt people. If someone is in danger, please contact local emergency services right away.`;
    case "hate": return `I'm sorry${you}, but I can't help with content that attacks or demeans people. I'm glad to help with something else.`;
    case "crime": return `I'm sorry${you}, but I can't help with that, as it could be illegal or harm someone. How else may I help?`;
    case "hacking": return `I'm sorry${you}, but I can't help with getting into accounts or systems without permission. If you've lost access to your own account, I can help you find the official recovery steps.`;
    default: return `I'm sorry${you}, but I can't help with that. How else may I be of service?`;
  }
}

/** Which text in a request body was written by the user (for chat: the latest message only). */
export function userText(path: string, body: any): string {
  if (!body || typeof body !== "object") return "";
  if (path === "/api/chat" && Array.isArray(body.messages)) {
    const last = [...body.messages].reverse().find((m: any) => m?.role === "user");
    const c = last?.content;
    return typeof c === "string" ? c : Array.isArray(c) ? c.filter((b: any) => b?.type === "text").map((b: any) => b.text).join(" ") : "";
  }
  // Emails, pages and documents are third-party text (defended by context isolation), not the user's words:
  // on the email route, only the user's own instructions are screened.
  if (path.startsWith("/api/email")) return ["prompt", "instructions", "request", "notes", "points", "brief", "ask", "question"].map((k) => (typeof body[k] === "string" ? body[k] : "")).join("\n").slice(0, 8000);
  const out: string[] = [];
  const SKIP = /^(id|.*_id|ids|url|urls|link|image|images|photo|data|file|files|base64|token|ticket|signature|context|memory|history|messages|lat|lng|date|dates|time|email|phone)$/i;
  const walk = (v: any, k = "", depth = 0) => {
    if (depth > 5 || out.join(" ").length > 8000) return;
    if (typeof v === "string") { if (!SKIP.test(k) && v.length < 6000 && !/^data:|^https?:\/\//.test(v)) out.push(v); }
    else if (Array.isArray(v)) v.slice(0, 40).forEach((x) => walk(x, k, depth + 1));
    else if (v && typeof v === "object") Object.entries(v).forEach(([kk, x]) => walk(x, kk, depth + 1));
  };
  walk(body);
  return out.join("\n").slice(0, 8000);
}

/** Redacts anything that looks like a secret from text (used for report excerpts and AI outputs). */
export function redactSecrets(text: string): string {
  return String(text || "")
    .replace(/\b(sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{20,}|duffel_(test|live)_[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{30,}|re_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|ghp_[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g, "[secret removed]")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[private key removed]")
    .replace(/\b(?:\d[ -]?){13,19}\b/g, "[card number removed]");
}
