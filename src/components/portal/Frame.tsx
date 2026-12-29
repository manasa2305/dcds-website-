import type { FocusEvent, ReactNode } from "react";
import { isMock } from "@/lib/api";
import { FilledPrint } from "../ops/brand/FilledPrint";
import { Mark, Wordmark } from "../ops/brand/Mark";
import { MockBanner } from "../ops/layout/OpsShell";
import { ButtonLink } from "../ops/ui/Button";
import { Empty } from "../ops/ui/States";
import { Slot } from "./stage/Slot";
import type { Pose, SlotConfig } from "./stage/stage";
import { turn } from "./stage/turn";
import "./portal.css";

export function PortalLogo() {
  return (
    <span className="flex items-center gap-3">
      <Mark className="h-10 w-auto" />
      <span><Wordmark className="h-[0.95rem] w-auto" /><span className="mt-1.5 block text-sm leading-none text-silver">Events</span></span>
    </span>
  );
}

export function Full({ children }: { children: ReactNode }) {
  return <main className="portal grid min-h-dvh place-items-center">{children}</main>;
}

/** Shown in place of the portal in demo mode, which has no participants, payments or progress to show truthfully. */
export function NeedsServer() {
  return <Full><Empty title="The participant portal needs the live server." action={<ButtonLink href="/ops/dashboard" variant="secondary" size="sm">Open the demo for organisers</ButtonLink>}>This site is running on demo data. Set NEXT_PUBLIC_API_MODE to live to use the portal.</Empty></Full>;
}

const scenes = Object.fromEntries((["idle", "wave", "think"] as const).map((pose) => [pose, { form: "orbit", tone: "light", ridge: { scale: 1.12, z: -1.6, tilt: 0.2, roll: 0.1 }, byte: { scale: 0.92, y: -0.03, turn: 0.2, pose } } satisfies SlotConfig])) as Record<Pose & ("idle" | "wave" | "think"), SlotConfig>;
/** Byte doesn't watch anyone type a password. */
const passwords = (e: FocusEvent) => turn.lookAway(e.type === "focus" && e.target instanceof HTMLInputElement && e.target.type === "password");

/** `demo` is for the one page that also works on demo data. Pages for participants have Byte beside them, in the pose of `byte`. */
export function Frame({ title, line, demo, byte, children }: { title: string; line: string; demo?: boolean; byte?: keyof typeof scenes; children: ReactNode }) {
  if (isMock && !demo) return <NeedsServer />;
  if (byte) {
    return (
      <div className="portal min-h-dvh">
        <MockBanner />
        <div className="mx-auto grid min-h-dvh max-w-[1240px] gap-x-12 gap-y-6 px-4 py-4 max-lg:grid-rows-[auto_1fr] sm:px-6 sm:py-6 lg:grid-cols-[1.15fr_1fr] lg:px-8">
          <div className="flex min-w-0 flex-col justify-between gap-6 lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)]">
            <div className="slab relative z-[2] self-start rounded-full! py-2.5 pr-8 pl-6"><PortalLogo /></div>
            <Slot config={scenes[byte]} className="min-h-0 flex-1 max-lg:hidden" />
            <p className="display widen relative z-[2] max-w-[14ch] self-start text-[clamp(1.8rem,3.6vw,3.2rem)] max-lg:max-w-none">{line}</p>
          </div>
          <main className="grid lg:place-items-center" onFocus={passwords} onBlur={passwords}>
            <div className="w-full self-start rounded-card bg-white p-6 sm:p-10 lg:max-w-[30rem] lg:self-center">
              <h1 className="display text-[clamp(1.6rem,2.6vw,2.1rem)]">{title}</h1>
              {children}
            </div>
          </main>
        </div>
      </div>
    );
  }
  return (
    <>
    <MockBanner />
    <div className="grid min-h-dvh max-lg:grid-rows-[auto_1fr] lg:grid-cols-[1fr_1.15fr]">
      <div className="relative flex flex-col justify-between gap-8 overflow-hidden bg-obsidian p-6 text-white lg:sticky lg:top-0 lg:h-dvh lg:p-12">
        <PortalLogo />
        <FilledPrint value={1} className="absolute top-1/2 -right-24 h-[125%] w-auto -translate-y-1/2 opacity-20 lg:-right-32 lg:opacity-30" />
        <p className="display relative max-w-[12ch] text-[clamp(1.9rem,4.4vw,4.4rem)]">{line}</p>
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
