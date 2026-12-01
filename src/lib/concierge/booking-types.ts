// Booking task input and validation (CLAUDE.md 5.2, 5.3). Pure.
import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-02-15");
const today = () => new Date().toISOString().slice(0, 10);
export const CABINS = ["economy", "premium_economy", "business", "first"] as const;

export const BookingInput = z.object({
  kind: z.enum(["flights", "stays", "trip"]).default("flights"), // trip = flights and a stay (from Travel)
  trip_type: z.enum(["one_way", "return", "multi_city"]).default("return"),
  legs: z.array(z.object({ origin: z.string().trim().min(2).max(80), destination: z.string().trim().min(2).max(80), date })).max(4).default([]),
  adults: z.number().int().min(1).max(9),
  children_ages: z.array(z.number().int().min(0).max(17)).max(8).default([]),
  cabin: z.enum(CABINS).default("economy"),
  budget: z.object({ amount: z.number().positive().max(1e7), currency: z.string().length(3) }).nullable().default(null), // null = no fixed budget
  max_stops: z.number().int().min(0).max(2).nullable().default(null),
  preferred_airlines: z.array(z.string().max(40)).max(5).default([]),
  hotel: z.object({ enabled: z.boolean(), destination: z.string().max(120).optional(), check_in: date.optional(), check_out: date.optional(), rooms: z.number().int().min(1).max(9).default(1) }).default({ enabled: false, rooms: 1 }),
  device_location: z.literal(false).default(false), // Booking never uses GPS (5.3)
}).superRefine((b, ctx) => {
  const t = today();
  if (b.kind !== "stays" && !b.legs.length) ctx.addIssue({ code: "custom", path: ["legs"], message: "Add where you're flying from and to." });
  if (b.kind !== "flights" && !b.hotel.enabled) ctx.addIssue({ code: "custom", path: ["hotel"], message: "Add the stay's details." });
  if (b.hotel.enabled && !b.hotel.destination?.trim()) ctx.addIssue({ code: "custom", path: ["hotel", "destination"], message: "Where would you like to stay?" });
  b.legs.forEach((l, i) => {
    if (l.date < t) ctx.addIssue({ code: "custom", path: ["legs", i, "date"], message: "This date is in the past." });
    if (l.origin.toLowerCase() === l.destination.toLowerCase()) ctx.addIssue({ code: "custom", path: ["legs", i, "destination"], message: "The destination must differ from the origin." });
    if (i > 0 && l.date < b.legs[i - 1].date) ctx.addIssue({ code: "custom", path: ["legs", i, "date"], message: "Each journey must be on or after the previous one." });
  });
  if (b.legs.length && b.trip_type === "one_way" && b.legs.length !== 1) ctx.addIssue({ code: "custom", path: ["legs"], message: "A one-way trip has one journey." });
  if (b.legs.length && b.trip_type === "return" && (b.legs.length !== 2 || b.legs[1].origin.toLowerCase() !== b.legs[0].destination.toLowerCase() || b.legs[1].destination.toLowerCase() !== b.legs[0].origin.toLowerCase()))
    ctx.addIssue({ code: "custom", path: ["legs"], message: "A return trip goes there and back between the same places." });
  if (b.legs.length && b.trip_type === "multi_city" && b.legs.length < 2) ctx.addIssue({ code: "custom", path: ["legs"], message: "A multi-city trip has at least two journeys." });
  if (b.adults + b.children_ages.length > 9) ctx.addIssue({ code: "custom", path: ["adults"], message: "At most 9 travellers per booking." });
  if (b.hotel.enabled) {
    if (!b.hotel.check_in || !b.hotel.check_out) ctx.addIssue({ code: "custom", path: ["hotel"], message: "Add check-in and check-out dates." });
    else if (b.hotel.check_out <= b.hotel.check_in) ctx.addIssue({ code: "custom", path: ["hotel", "check_out"], message: "Check-out must be after check-in." });
    else if (b.hotel.check_in < t) ctx.addIssue({ code: "custom", path: ["hotel", "check_in"], message: "Check-in is in the past." });
  }
});
export type BookingSpec = z.infer<typeof BookingInput>;

/** Passenger details: asked for only when the user chooses an offer to book (10.3). */
export const PassengerInput = z.object({
  id: z.string().min(1), title: z.enum(["mr", "ms", "mrs", "miss", "dr"]), given_name: z.string().trim().min(1).max(60), family_name: z.string().trim().min(1).max(60),
  gender: z.enum(["m", "f"]), born_on: date, email: z.string().email().max(120), phone_number: z.string().regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +263771234567"),
});

export function bookingTitle(b: BookingSpec) {
  const d = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const people = `${b.adults} adult${b.adults > 1 ? "s" : ""}${b.children_ages.length ? `, ${b.children_ages.length} child${b.children_ages.length > 1 ? "ren" : ""}` : ""}`;
  if (b.kind === "stays") return `Stay in ${b.hotel.destination}, ${d(b.hotel.check_in!)} – ${d(b.hotel.check_out!)} (${people}, ${b.hotel.rooms} room${b.hotel.rooms > 1 ? "s" : ""})`;
  if (b.kind === "trip") return `Trip to ${b.hotel.destination}: flights from ${b.legs[0].origin} and a stay, ${d(b.legs[0].date)} – ${d(b.legs[b.legs.length - 1].date)}`;
  const first = b.legs[0];
  if (b.trip_type === "return") return `Return flight ${first.origin} → ${first.destination}, ${d(first.date)} – ${d(b.legs[1].date)}`;
  if (b.trip_type === "one_way") return `One-way flight ${first.origin} → ${first.destination}, ${d(first.date)}`;
  return `Multi-city trip: ${b.legs.map((l) => l.origin).concat(b.legs[b.legs.length - 1].destination).join(" → ")}`;
}
