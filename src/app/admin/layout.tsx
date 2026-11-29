import type { Metadata } from "next";
// Never indexed or linked. (Not listed in robots.txt either, which would only advertise it.)
export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false, nocache: true } };
export default function AdminLayout({ children }: { children: React.ReactNode }) { return <div className="min-h-screen bg-canvas text-ink">{children}</div>; }
