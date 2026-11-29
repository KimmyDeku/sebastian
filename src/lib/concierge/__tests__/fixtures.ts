// TEST FIXTURES ONLY: shaped like Duffel API responses, never shown to users.
export const harareSuggestions = [{ type: "city", name: "Harare", iata_code: "HRE", airports: [{ type: "airport", iata_code: "HRE", name: "Robert Gabriel Mugabe International Airport" }] }];
export const dubaiSuggestions = [{ type: "city", name: "Dubai", iata_code: "DXB", airports: [{ type: "airport", iata_code: "DXB", name: "Dubai International Airport" }, { type: "airport", iata_code: "DWC", name: "Al Maktoum International Airport" }] }];
const seg = (from: string, to: string, dep: string, arr: string, carrier = "Emirates", code = "EK", no = "714", tzFrom = "Africa/Harare", tzTo = "Asia/Dubai") => ({
  origin: { iata_code: from, name: from, time_zone: tzFrom }, destination: { iata_code: to, name: to, time_zone: tzTo }, departing_at: dep, arriving_at: arr, duration: "PT7H",
  marketing_carrier: { name: carrier, iata_code: code }, operating_carrier: { name: carrier }, marketing_carrier_flight_number: no, passengers: [{ cabin_class_marketing_name: "Economy", baggages: [{ type: "checked", quantity: 1 }, { type: "carry_on", quantity: 1 }] }] });
export const offer = (id: string, total: string, opts: { stops?: boolean; refundable?: boolean; duration?: string } = {}) => ({
  id, total_amount: total, total_currency: "USD", base_amount: (Number(total) * 0.8).toFixed(2), tax_amount: (Number(total) * 0.2).toFixed(2), expires_at: new Date(Date.now() + 3600e3).toISOString(),
  owner: { name: opts.stops ? "Ethiopian Airlines" : "Emirates" }, passengers: [{ id: "pas_1", type: "adult" }],
  payment_requirements: { requires_instant_payment: true, price_guarantee_expires_at: new Date(Date.now() + 1800e3).toISOString() },
  conditions: { refund_before_departure: opts.refundable ? { allowed: true, penalty_amount: "0", penalty_currency: "USD" } : { allowed: false }, change_before_departure: { allowed: true, penalty_amount: "100", penalty_currency: "USD" } },
  slices: [
    { origin: { iata_code: "HRE" }, destination: { iata_code: "DXB" }, duration: opts.duration || (opts.stops ? "PT13H" : "PT7H"), segments: opts.stops ? [seg("HRE", "ADD", "2027-02-15T08:00:00", "2027-02-15T11:30:00", "Ethiopian Airlines", "ET", "872", "Africa/Harare", "Africa/Addis_Ababa"), seg("ADD", "DXB", "2027-02-15T14:00:00", "2027-02-15T19:00:00", "Ethiopian Airlines", "ET", "620", "Africa/Addis_Ababa", "Asia/Dubai")] : [seg("HRE", "DXB", "2027-02-15T10:00:00", "2027-02-15T19:00:00")] },
    { origin: { iata_code: "DXB" }, destination: { iata_code: "HRE" }, duration: "PT7H", segments: [seg("DXB", "HRE", "2027-02-22T03:00:00", "2027-02-22T08:00:00", "Emirates", "EK", "713", "Asia/Dubai", "Africa/Harare")] },
  ],
});
export const sampleTask = {
  trip_type: "return", legs: [{ origin: "Harare", destination: "Dubai", date: "2027-02-15" }, { origin: "Dubai", destination: "Harare", date: "2027-02-22" }],
  adults: 1, children_ages: [], cabin: "economy", budget: null, hotel: { enabled: true, check_in: "2027-02-15", check_out: "2027-02-22", rooms: 1 }, device_location: false,
};
export const passenger = { id: "pas_1", title: "ms", given_name: "Tendai", family_name: "Moyo", gender: "f", born_on: "1990-04-02", email: "tendai@example.com", phone_number: "+263771234567" };
