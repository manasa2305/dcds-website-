import { CORE_Y, STROKE, resample, strands } from "@/lib/mark";

/**
 * Every shape the ridges can take. A form maps (ridge i, position s along it)
 * to a point in a box of roughly -1.25..1.25, so any form can become any other.
 */
export type FormName = "fingerprint" | "orbit" | "flag" | "helix" | "shield" | "signal" | "mobius";

/** The logo, cut into as many lines as the richer shapes need. */
const print = strands(28);
export const RIDGES = print.length;
export const SAMPLES = 110;
export const PADS = print.map((r) => r.pad);
/** Which line of the logo each ridge is a piece of, and which part of it. */
export const PARTS = print.map(({ line, from, to }) => ({ line, from, to }));

const TAU = Math.PI * 2;
/** The middle of the mark's arches. */
export const EYE_Y = CORE_Y;
/**
 * Where round each circle of "orbit" a ridge starts, and which way it runs. Matched
 * to its arc in the print, so the print's arcs simply grow into whole circles.
 */
const sweepOf = print.map(({ points }) => {
  const line = resample(points, SAMPLES);
  const angle = (j: number) => Math.atan2(line[j][1] - EYE_Y, line[j][0]);
  const mid = Math.round(SAMPLES * 0.25);
  const turn = angle(mid + 6) - angle(mid - 6);
  const way = Math.sin(turn) < 0 ? -1 : 1;
  return { way, start: angle(mid) - way * 0.25 * Math.PI * 2 };
});
export const orbitAngle = (i: number, s: number) => sweepOf[i].start + sweepOf[i].way * s * Math.PI * 2;

type V3 = [number, number, number];
type Form = (i: number, s: number) => V3;

export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Heater-shield outline, t from 0 to 1, starting at the bottom point. */
function shieldOutline(t: number): [number, number] {
  const half = t < 0.5 ? t * 2 : (1 - t) * 2;
  const side = t < 0.5 ? 1 : -1;
  let x: number, y: number;
  if (half < 0.72) {
    const q = half / 0.72;
    x = 0.95 * Math.sin((q * Math.PI) / 2) ** 0.8;
    y = -1.15 + 1.95 * q ** 1.35;
  } else {
    const q = (half - 0.72) / 0.28;
    x = 0.95 * (1 - q);
    y = 0.8 + 0.22 * q ** 1.6;
  }
  return [side * x, y];
}

const forms: Record<Exclude<FormName, "fingerprint">, Form> = {
  // Two strands joined by rungs.
  helix(i, s) {
    const strands = 10;
    if (i < strands) {
      const side = i % 2 ? Math.PI : 0;
      const lane = (Math.floor(i / 2) - 2) * 0.05;
      const a = s * TAU * 1.35 + side + lane;
      return [0.62 * Math.cos(a), -1.25 + 2.5 * s + lane * 0.6, 0.62 * Math.sin(a)];
    }
    const h = (i - strands + 0.5) / (RIDGES - strands);
    const a = h * TAU * 1.35;
    const r = 0.62 * (1 - 2 * s);
    return [r * Math.cos(a), -1.25 + 2.5 * h, r * Math.sin(a)];
  },
  shield(i, s) {
    const k = 0.06 + 0.94 * ((i + 1) / RIDGES);
    const [x, y] = shieldOutline(s);
    return [x * k, (y + 0.1) * k, 0.42 * (1 - k * k)];
  },
  // One continuous band.
  mobius(i, s) {
    const w = ((i / (RIDGES - 1)) * 2 - 1) * 0.42;
    const a = s * TAU;
    const r = 0.86 + w * Math.cos(a / 2);
    return [r * Math.cos(a), r * Math.sin(a) * 0.98, w * Math.sin(a / 2) * 1.5];
  },
  // Nested orbits, each on its own tilt.
  orbit(i, s) {
    const r = 0.22 + (i / (RIDGES - 1)) * 0.98;
    const a = orbitAngle(i, s);
    const tilt = i * 0.075;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    return [x, z * Math.sin(tilt), z * Math.cos(tilt)];
  },
  // Arcs leaving a single source.
  signal(i, s) {
    const band = i % 9;
    const lean = (Math.floor(i / 9) / Math.max(1, Math.ceil(RIDGES / 9) - 1) - 0.5) * 1.5;
    const r = 0.16 + band * 0.2;
    const a = (s - 0.5) * 1.9;
    const x = r * Math.cos(a);
    return [-0.8 + x * Math.cos(lean), r * Math.sin(a), x * Math.sin(lean)];
  },
  // A pole and a swallow-tailed flag. Ridges.tsx makes the cloth wave.
  flag(i, s) {
    const pole = 3;
    if (i < pole) return [-0.98 + (i - 1) * 0.022, -1.28 + 2.56 * s, i === 1 ? 0.02 : 0];
    const h = (i - pole) / (RIDGES - pole - 1);
    const reach = 2.05 - 0.42 * (1 - Math.abs(2 * h - 1));
    return [-0.94 + reach * s, 1.22 - 1.3 * h, 0.1 * s * Math.sin(s * 5)];
  },
};

const cache = new Map<FormName, Float32Array>();

export function formPositions(name: FormName): Float32Array {
  const hit = cache.get(name);
  if (hit) return hit;
  const data = new Float32Array(RIDGES * SAMPLES * 3);
  for (let i = 0; i < RIDGES; i++) {
    const flat = name === "fingerprint" ? resample(print[i].points, SAMPLES) : null;
    for (let j = 0; j < SAMPLES; j++) {
      const s = j / (SAMPLES - 1);
      const p: V3 = flat
        ? [flat[j][0], flat[j][1], 0]
        : forms[name as Exclude<FormName, "fingerprint">](i, s);
      data.set(p, (i * SAMPLES + j) * 3);
    }
  }
  cache.set(name, data);
  return data;
}

/** Line weight per form: open shapes carry a heavier line than dense ones. */
export const FORM_RADIUS: Record<FormName, number> = {
  fingerprint: STROKE / 2,
  helix: 0.017,
  shield: 0.0085,
  mobius: 0.0095,
  orbit: 0.008,
  signal: 0.013,
  flag: 0.0125,
};
