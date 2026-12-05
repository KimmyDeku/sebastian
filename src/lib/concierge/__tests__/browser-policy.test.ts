import { describe, it, expect } from "vitest";
import { isCommitLabel, isSensitiveField, safeUrl, detectBlocker, canMove } from "../browser/policy";
import { wantsSession } from "@/lib/sessionIntent";

describe("commit buttons need the user's approval", () => {
  for (const l of ["Pay now", "Book now", "Complete booking", "Confirm and pay", "Place order", "Reserve now", "Checkout", "Buy now", "Send message", "Submit order"]) it(`"${l}" needs approval`, () => expect(isCommitLabel(l)).toBe(true));
  for (const l of ["Search flights", "Find hotels", "Show more results", "Continue to results", "Accept all cookies", "See details", "Sort by price", "Next"]) it(`"${l}" is ordinary`, () => expect(isCommitLabel(l)).toBe(false));
});
describe("fields only the user fills in", () => {
  it("passwords, cards, passports, codes", () => {
    expect(isSensitiveField({ tag: "input", type: "password" })).toBe(true);
    expect(isSensitiveField({ tag: "input", autocomplete: "cc-number" })).toBe(true);
    expect(isSensitiveField({ tag: "input", label: "Passport number" })).toBe(true);
    expect(isSensitiveField({ tag: "input", label: "Verification code" })).toBe(true);
    expect(isSensitiveField({ tag: "input", label: "First name" })).toBe(false);
    expect(isSensitiveField({ tag: "input", label: "Email" })).toBe(false);
  });
});
describe("only ordinary web pages", () => {
  it("blocks files, browser internals and private networks", () => {
    for (const u of ["file:///etc/passwd", "chrome://settings", "javascript:alert(1)", "http://localhost:3000", "http://169.254.169.254/latest", "http://192.168.1.1", "http://10.0.0.5"]) expect(safeUrl(u)).toBeNull();
    expect(safeUrl("https://www.skyscanner.net/flights")).toBe("https://www.skyscanner.net/flights");
  });
});
describe("hand-overs to the user", () => {
  it("captcha, payment and sign-in", () => {
    expect(detectBlocker({ iframes: ["https://www.google.com/recaptcha/api2/anchor?k=x"], text: "", fields: [], url: "" })?.kind).toBe("captcha");
    expect(detectBlocker({ iframes: [], text: "Please verify you are human to continue", fields: [], url: "" })?.kind).toBe("captcha");
    expect(detectBlocker({ iframes: [], text: "", fields: [{ tag: "input", autocomplete: "cc-number" }], url: "" })?.kind).toBe("payment");
    expect(detectBlocker({ iframes: [], text: "", fields: [{ tag: "input", type: "password" }], url: "" })?.kind).toBe("login");
    expect(detectBlocker({ iframes: [], text: "Flights from Harare", fields: [{ tag: "input", label: "From" }], url: "" })).toBeNull();
  });
});
describe("session states", () => {
  it("allows only sensible moves", () => {
    expect(canMove("executing", "awaiting_approval")).toBe(true);
    expect(canMove("awaiting_approval", "completing")).toBe(false); // can't skip approval
    expect(canMove("completed", "executing")).toBe(false);
    expect(canMove("needs_attention", "cancelled")).toBe(true);
  });
});
describe("which messages open a live session", () => {
  for (const t of ["Book a flight to Kenya next Friday", "Find a quiet hotel near Victoria Falls for two nights", "Find a chicken curry recipe for four", "Add lunch with Tendai on Thursday at 1pm to my calendar", "Compare flights to Dubai in February"]) it(`session: ${t}`, () => expect(wantsSession(t)).toBe(true));
  for (const t of ["Hello Sebastian", "What is the capital of Kenya?", "How are you today?", "Tell me about flights in general", "Thanks!"]) it(`chat: ${t}`, () => expect(wantsSession(t)).toBe(false));
});

describe("web lookups also use the browser", () => {
  for (const t of ["What's the weather in Harare tomorrow?", "How much is a PS5 in South Africa?", "Look up the opening hours of Sam Levy's Village", "What's the USD to ZAR exchange rate?", "Search for Ceres apple juice"]) it(`browser: ${t}`, () => expect(wantsSession(t)).toBe(true));
});
import { needsConnection } from "@/lib/connections";
describe("asking to connect an app", () => {
  it("spots mail and calendar requests", () => {
    expect(needsConnection("Check my inbox for the Togame receipt")).toBe("gmail");
    expect(needsConnection("Add lunch with Tendai to my calendar")).toBe("calendar");
    expect(needsConnection("Find a chicken curry recipe")).toBeNull();
  });
});
describe("anything to get done opens the browser", () => {
  for (const t of ["buy shoes on amazon", "Plan a trip to Tokyo", "I need a plumber in Borrowdale", "Can you find me a birthday gift for my sister", "Order 3 bottles of Ceres apple juice"]) it(`browser: ${t}`, () => expect(wantsSession(t)).toBe(true));
  for (const t of ["Write a poem about rain", "Explain how interest rates work", "Thanks Sebastian", "Draft an email to my landlord"]) it(`reply: ${t}`, () => expect(wantsSession(t)).toBe(false));
});
