// Real Chromium against a local test site. The decider is scripted (it stands in for the AI), everything else is real:
// the browser, the human-like clicks and typing, the guardrails, approvals and the session states.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import http from "http";
import { fakeDb } from "./fakeDb";
let DB = fakeDb();
vi.mock("@/lib/server/push", () => ({ db: () => DB.client }));
import { startBrowse, browseStep, browseApprove, browseTakeover, browseHandBack, browseClose, type Decider } from "../browser/agent";

const CHROME = "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";
let server: http.Server, base = "";
const page = (title: string, body: string) => `<!doctype html><html><head><title>${title}</title></head><body style="font-family:sans-serif;padding:20px">${body}</body></html>`;
const booked: any[] = [];
beforeAll(async () => {
  process.env.BROWSER_RUNTIME = "local"; process.env.BROWSER_EXECUTABLE_PATH = CHROME; process.env.BROWSER_ALLOW_PRIVATE = "true";
  server = http.createServer((req, res) => {
    const u = new URL(req.url!, "http://x"); res.setHeader("content-type", "text/html");
    if (u.pathname === "/") return res.end(page("SkyTest flights", `<h1>Find flights</h1><form action="/results"><label>From <input name="from"></label><label>To <input name="to"></label><label>Date <input name="date" type="date"></label><button>Search flights</button></form>`));
    if (u.pathname === "/results") return res.end(page("Results", `<h1>Flights ${u.searchParams.get("from")} to ${u.searchParams.get("to")}</h1><p>KQ 101 · 08:10 · $412</p><a href="/passenger?f=KQ101">Select KQ 101</a><p>ET 872 · 13:40 · $389</p><a href="/passenger?f=ET872">Select ET 872</a>`));
    if (u.pathname === "/passenger") return res.end(page("Passenger", `<h1>Passenger details for ${u.searchParams.get("f")}</h1><form action="/done"><input type="hidden" name="f" value="${u.searchParams.get("f")}"><label>Full name <input name="name"></label><label>Email <input name="email" type="email"></label><label>Passport number <input name="passport"></label><button>Book now</button></form>`));
    if (u.pathname === "/done") { booked.push(Object.fromEntries(u.searchParams)); return res.end(page("Booked", `<h1>Booking confirmed</h1><p>Reference SKY-77 for ${u.searchParams.get("name")}</p>`)); }
    if (u.pathname === "/captcha") return res.end(page("Check", `<h1>Please verify you are human</h1><iframe src="https://www.google.com/recaptcha/api2/anchor?k=x" width=300 height=80></iframe>`));
    res.statusCode = 404; res.end("no");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());
beforeEach(() => { DB = fakeDb(); booked.length = 0; triedPassport = false; });

const id = (pg: string, label: RegExp) => { const m = pg.split("\n").find((l) => label.test(l)); return m ? Number(m.match(/^\[(\d+)\]/)![1]) : undefined; };
let triedPassport = false;
const scripted: Decider = async ({ page: pg, goal }) => {
  if (/URL: about:blank/.test(pg)) return { say: "Opening the flight site", action: "navigate", url: goal.includes("captcha") ? `${base}/captcha` : base } as any;
  if (/Find flights/.test(pg) && !/value="Harare"/.test(pg)) return { say: "Typing where from", action: "type", id: id(pg, /"From"/), text: "Harare" } as any;
  if (/Find flights/.test(pg) && !/value="Nairobi"/.test(pg)) return { say: "Typing where to", action: "type", id: id(pg, /"To"/), text: "Nairobi" } as any;
  if (/Find flights/.test(pg)) return { say: "Searching", action: "click", id: id(pg, /Search flights/) } as any;
  if (/Flights Harare to Nairobi/.test(pg)) return { say: "ET 872 is cheapest", action: "click", id: id(pg, /Select ET 872/) } as any;
  if (/Passenger details/.test(pg) && !triedPassport) { triedPassport = true; return { say: "Trying passport", action: "type", id: id(pg, /Passport number/), text: "AB123" } as any; }
  if (/Passenger details/.test(pg) && !/value="Kimberly Munyoro"/.test(pg)) return { say: "Name", action: "type", id: id(pg, /"Full name"/), text: "Kimberly Munyoro" } as any;
  if (/Passenger details/.test(pg) && !/value="kim@example.com"/.test(pg)) return { say: "Email", action: "type", id: id(pg, /"Email"/), text: "kim@example.com" } as any;
  if (/Passenger details/.test(pg)) return { say: "Ready to book", action: "click", id: id(pg, /Book now/), details: ["ET 872, 13:40, $389"] } as any;
  if (/Booking confirmed/.test(pg)) return { say: "Confirmed", action: "done", result: "Booked ET 872 Harare to Nairobi, reference SKY-77." } as any;
  return { say: "Waiting", action: "wait" } as any;
};
const run = async (s: any, until: (s: any) => boolean, max = 25) => { for (let i = 0; i < max && !until(s); i++) s = await browseStep(s, scripted); return s; };

describe("a live browser session, end to end", () => {
  it("searches like a person, never types the passport, stops at Book now for approval, then books", async () => {
    let s = await startBrowse("u1", "Book the cheapest flight Harare to Nairobi", { name: "Kimberly Munyoro" });
    s = await run(s, (x) => x.state === "awaiting_approval");
    expect(s.state).toBe("awaiting_approval");
    expect(booked.length).toBe(0); // nothing pressed yet
    const ev = DB.tables.concierge_session_events.map((e: any) => e.result_summary).join("\n");
    expect(ev).toMatch(/Passport number" is a field only you fill in/); // sensitive field refused
    const a = DB.tables.concierge_approvals[0];
    expect(a.risk_level).toBe("R3");
    expect(a.action_snapshot.button).toBe("Book now");
    expect(a.action_snapshot.fields.map((f: any) => f.label)).toEqual(expect.arrayContaining(["Full name", "Email"]));
    expect(JSON.stringify(a.action_snapshot)).not.toMatch(/AB123/);
    expect(DB.tables.concierge_frames?.[0]?.image?.length).toBeGreaterThan(1000); // the live view has a real screenshot
    s = await browseApprove(s, a.id, "u1");
    s = await run(s, (x) => x.state === "completed");
    expect(s.state).toBe("completed");
    expect(booked).toEqual([{ f: "ET872", name: "Kimberly Munyoro", email: "kim@example.com", passport: "" }]);
    expect(s.result.final).toMatch(/SKY-77/);
    await browseClose(s);
  }, 120000);

  it("hands a CAPTCHA to the user and carries on only after they hand back", async () => {
    let s = await startBrowse("u1", "Find flights captcha", {});
    s = await run(s, (x) => x.state === "needs_attention");
    expect(s.state).toBe("needs_attention");
    expect(s.result.human.kind).toBe("captcha");
    s = await browseTakeover(s);
    expect(s.result.user_control).toBe(true);
    s = await browseHandBack(s);
    expect(s.state).toBe("executing");
    await browseClose(s);
  }, 60000);
});
