import type { ReactNode } from "react";
import { isMock } from "@/lib/api";
import { Mark, Wordmark } from "../ops/brand/Mark";
import { MockBanner } from "../ops/layout/OpsShell";
import { ButtonLink } from "../ops/ui/Button";
import { Empty } from "../ops/ui/States";
import { Byte } from "./Byte";

export function PortalLogo() {
  return (
    <span className="flex items-center gap-3">
      <Mark className="h-10 w-auto" />
      <span><Wordmark className="h-[0.95rem] w-auto" /><span className="mt-1.5 block text-sm leading-none text-silver">Events</span></span>
    </span>
  );
}

export function Full({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center">{children}</main>;
}

/** Shown in place of the portal in demo mode, which has no participants, payments or progress to show truthfully. */
export function NeedsServer() {
  return <Full><Empty title="The participant portal needs the live server." action={<ButtonLink href="/ops/dashboard" variant="secondary" size="sm">Open the demo for organisers</ButtonLink>}>This site is running on demo data. Set NEXT_PUBLIC_API_MODE to live to use the portal.</Empty></Full>;
}

/** `demo` is for the one page that also works on demo data. `puzzled` is for when something went wrong: Byte thinks about it. */
export function Frame({ title, line, demo, puzzled, children }: { title: string; line: string; demo?: boolean; puzzled?: boolean; children: ReactNode }) {
  if (isMock && !demo) return <NeedsServer />;
  return (
    <>
    <MockBanner />
    <div className="grid min-h-dvh max-lg:grid-rows-[auto_1fr] lg:grid-cols-[1fr_1.15fr]">
      <div className="relative flex flex-col justify-between gap-8 overflow-hidden bg-obsidian p-6 text-white lg:sticky lg:top-0 lg:h-dvh lg:p-12">
        <Byte pose={puzzled ? "think" : "idle"} facing={0.16} className="absolute! -right-5 -bottom-8 size-44 lg:inset-x-0 lg:top-[4%] lg:bottom-[calc(min(13.2vw,13.2rem)+3.25rem)] lg:h-auto lg:w-full" />
        <div className="pointer-events-none relative"><PortalLogo /></div>
        <p className="display pointer-events-none relative max-w-[7em] text-[clamp(1.9rem,4.4vw,4.4rem)]">{line}</p>
      </div>
      <main className="grid place-items-center bg-white px-6 py-10 lg:py-14">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
    </>
  );
}
