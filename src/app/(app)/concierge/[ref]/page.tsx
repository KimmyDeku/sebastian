import { redirect } from "next/navigation";
export default function ConciergeSession({ params }: { params: { ref: string } }) { redirect(`/booking/${encodeURIComponent(params.ref)}`); }
