// Seeing and acting on a page like a person: read what's visible, move the mouse, type with a human rhythm.
import type { Page } from "playwright-core";
import { detectBlocker, isSensitiveField, type Field } from "./policy";

export type El = { id: number; tag: string; role?: string; type?: string; label: string; name?: string; autocomplete?: string; value?: string; checked?: boolean; options?: string[]; sensitive?: boolean };
export type Obs = { url: string; title: string; elements: El[]; text: string; iframes: string[]; blocker: ReturnType<typeof detectBlocker> };

/** Labels every visible control on the page (data-seb-id) and reads the visible text. */
export async function observe(page: Page): Promise<Obs> {
  const raw = await page.evaluate(() => {
    const out: any[] = [];
    const sel = "a[href],button,input,select,textarea,[role=button],[role=link],[role=option],[role=tab],[role=checkbox],[role=radio],[role=combobox],[role=menuitem],[contenteditable=true]";
    document.querySelectorAll("[data-seb-id]").forEach((e) => e.removeAttribute("data-seb-id"));
    const vh = window.innerHeight;
    let n = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (n >= 90) break;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.display === "none" || r.bottom < -40 || r.top > vh * 2.2) continue;
      if ((el as HTMLInputElement).type === "hidden") continue;
      const input = el as HTMLInputElement;
      const lab = (el.getAttribute("aria-label") || (input.labels && input.labels[0]?.innerText) || el.innerText || input.placeholder || el.getAttribute("title") || input.name || input.value || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 90);
      if (!lab && !/input|select|textarea/i.test(el.tagName)) continue;
      el.setAttribute("data-seb-id", String(++n));
      const tag = el.tagName.toLowerCase();
      out.push({ id: n, tag, role: el.getAttribute("role") || undefined, type: input.type || undefined, label: lab, name: input.name || undefined, autocomplete: input.autocomplete || undefined,
        value: tag === "select" ? ((el as HTMLSelectElement).selectedOptions[0]?.text || "").trim().slice(0, 80) : /input|textarea/.test(tag) && input.type !== "password" ? String(input.value || "").slice(0, 80) : undefined, checked: /checkbox|radio/.test(input.type || "") ? input.checked : undefined,
        options: tag === "select" ? Array.from((el as HTMLSelectElement).options).slice(0, 20).map((o) => o.text.trim()) : undefined });
    }
    const iframes = Array.from(document.querySelectorAll("iframe")).map((f) => f.getAttribute("src") || "").filter(Boolean).slice(0, 20);
    return { url: location.href, title: document.title, elements: out, text: (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").slice(0, 3500), iframes };
  });
  const elements: El[] = raw.elements.map((e: El) => ({ ...e, sensitive: /input|textarea/.test(e.tag) ? isSensitiveField(e as Field) : false }));
  return { ...raw, elements, blocker: detectBlocker({ iframes: raw.iframes, text: raw.text, url: raw.url, fields: elements.filter((e) => /input|textarea/.test(e.tag)) as Field[] }) };
}

/** The page as the agent sees it: one line per control. */
export function describe(o: Obs) {
  const lines = o.elements.map((e) => `[${e.id}] ${e.tag}${e.type && e.tag === "input" ? `(${e.type})` : ""}${e.role ? ` role=${e.role}` : ""} "${e.label}"${e.value ? ` value="${e.value}"` : ""}${e.checked !== undefined ? ` checked=${e.checked}` : ""}${e.options ? ` options=${JSON.stringify(e.options)}` : ""}${e.sensitive ? " (SENSITIVE: user only)" : ""}`);
  return `URL: ${o.url}\nTitle: ${o.title}\nControls:\n${lines.join("\n") || "(none)"}\nVisible text:\n${o.text}`;
}

const loc = (page: Page, id: number) => page.locator(`[data-seb-id="${id}"]`).first();
/** Moves the mouse to an element the way a person would, then clicks. */
export async function humanClick(page: Page, id: number) {
  const l = loc(page, id);
  await l.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const b = await l.boundingBox();
  if (!b) { await l.click({ timeout: 5000 }); return; }
  const x = b.x + b.width / 2 + (Math.random() * 6 - 3), y = b.y + b.height / 2 + (Math.random() * 4 - 2);
  await page.mouse.move(x, y, { steps: 14 });
  await page.waitForTimeout(120 + Math.random() * 120);
  await page.mouse.click(x, y);
}
export async function humanType(page: Page, id: number, text: string) {
  await humanClick(page, id);
  const l = loc(page, id);
  await l.fill("").catch(() => {});
  await page.keyboard.type(text, { delay: 45 + Math.round(Math.random() * 25) });
}
export async function choose(page: Page, id: number, option: string) {
  const l = loc(page, id);
  await l.selectOption({ label: option }).catch(() => l.selectOption(option));
}
export async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(700);
}
export async function snap(page: Page) {
  const buf = await page.screenshot({ type: "jpeg", quality: 55, timeout: 10000 });
  return Buffer.from(buf).toString("base64");
}
/** The values Sebastian has typed into the page so far (sensitive ones masked), for the approval summary. */
export function filledFields(o: Obs) {
  return o.elements.filter((e) => /input|textarea|select/.test(e.tag) && (e.value || e.checked)).slice(0, 20)
    .map((e) => ({ label: e.label || e.name || "Field", value: e.sensitive ? "•••• (entered by you)" : e.checked !== undefined ? (e.checked ? "Ticked" : "Not ticked") : e.value! }));
}
