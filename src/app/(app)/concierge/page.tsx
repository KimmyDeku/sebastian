import { redirect } from "next/navigation";
// Concierge is the design of the Booking section, not a separate service.
export default function Concierge() { redirect("/booking"); }
