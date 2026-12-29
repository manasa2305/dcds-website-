/**
 * A secret: click on Byte, and for a moment someone else looks out of its visor. Drawn by the
 * shader of its face in Byte.tsx.
 */

/** Seconds: how long the face takes to break through, and how long it stays in all. */
const BREAK = 0.32;
const SHOWN = 1.7;
let since = -1;

export const hacked = {
  start() {
    if (since < 0) since = 0;
  },
  /** How much of the visor the face has taken over, and how badly the picture tears. */
  advance(dt: number, still: boolean) {
    if (since < 0) return { face: 0, tear: 0 };
    since += dt;
    if (since >= SHOWN) {
      since = -1;
      return { face: 0, tear: 0 };
    }
    // Reduced motion: the face simply appears, and goes.
    if (still) return { face: 1, tear: 0 };
    const face = Math.min(1, since / BREAK, (SHOWN - since) / BREAK);
    return { face, tear: Math.max(0.06, 1 - face) };
  },
};
