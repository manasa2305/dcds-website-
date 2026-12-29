/**
 * Byte's entrance: on the public page it arrives in pieces, which find their places. `t` is its
 * only clock, in seconds. The Director advances it with clamped frame times, so a slow phone plays
 * it slower instead of skipping parts of it.
 */
export const ASSEMBLE = { from: 0.45, to: 2.7 };

export const entrance = {
  playing: false,
  t: 0,
  /** Once per visit. After that Byte is simply there. */
  played: false,
};

export function startEntrance() {
  Object.assign(entrance, { playing: true, played: true, t: 0 });
}

export function advanceEntrance(dt: number) {
  if (!entrance.playing) return;
  entrance.t += dt;
  if (entrance.t >= ASSEMBLE.to) entrance.playing = false;
}

export const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
export const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
