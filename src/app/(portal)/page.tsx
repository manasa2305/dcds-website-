import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilledPrint } from "@/components/ops/brand/FilledPrint";
import { PortalLogo } from "@/components/portal/PortalShell";

export const metadata: Metadata = { title: { absolute: "DSCS Events" } };

// Both lead to a dashboard, which asks whoever isn't signed in to do that first.
const doors = [
  { href: "/portal/dashboard", title: "I'm a participant", text: "Register for events, send your payment receipt and get your pass." },
  { href: "/ops/dashboard", title: "I'm an organiser", text: "For admins and the organising committee. Manage events, check people in and hand out goodies." },
];

export default function Page() {
  return (
    <main className="relative flex min-h-dvh flex-col justify-between gap-12 overflow-hidden bg-obsidian p-6 text-white lg:p-12">
      <FilledPrint value={1} className="absolute top-1/2 -right-24 h-[125%] w-auto -translate-y-1/2 opacity-20 lg:-right-32 lg:opacity-30" />
      <div className="relative"><PortalLogo /></div>
      <h1 className="display relative max-w-[14ch] text-[clamp(2.3rem,6vw,5.5rem)]">Events by the Department Society of Cyber Security</h1>
      <div className="relative">
        <ul className="grid max-w-4xl gap-4 md:grid-cols-2">
          {doors.map(({ href, title, text }) => (
            <li key={href}>
              <Link href={href} prefetch={false} className="group flex h-full items-start justify-between gap-6 rounded-card bg-white p-6 text-obsidian transition-colors hover:bg-wash">
                <span><span className="block text-xl font-semibold">{title}</span><span className="mt-1.5 block text-muted">{text}</span></span>
                <ArrowRight aria-hidden className="mt-1 shrink-0 transition-transform duration-300 ease-dscs group-hover:translate-x-1" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-6">New here? <Link href="/portal/signup" className="underline underline-offset-4">Create a participant account</Link></p>
      </div>
    </main>
  );
}
