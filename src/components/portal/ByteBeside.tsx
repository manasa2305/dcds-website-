import type { ReactNode } from "react";
import { Slot } from "./stage/Slot";
import type { Pose, SlotConfig } from "./stage/stage";

const scenes = Object.fromEntries((["think", "wave", "idle"] as const).map((pose) => [pose, { form: "orbit", tone: "light", ridge: { scale: 1.1, z: -1.4, tilt: 0.2, roll: 0.12 }, byte: { scale: 0.95, y: -0.02, turn: -0.25, pose } } satisfies SlotConfig])) as Record<Pose, SlotConfig>;

/** Byte next to what it goes with, such as an empty list. Not on phones, where there is no room to spare. */
export function ByteBeside({ pose, children }: { pose: "think" | "wave" | "idle"; children: ReactNode }) {
  return (
    <div className="flex items-center gap-8">
      <div className="relative z-[2] min-w-0 flex-1">{children}</div>
      <Slot config={scenes[pose]} className="size-52 shrink-0 max-md:hidden" />
    </div>
  );
}
