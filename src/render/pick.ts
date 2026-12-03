/**
 * Picking a thing on screen by where it is drawn (free-placement 5): each thing is a segment from
 * its foot to its top in CSS pixels, so a click anywhere on a tall tower picks it.
 */

/** A thing on screen: the segment from its foot (a) to its top (b), in CSS pixels. */
export interface ScreenSegment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
}

/** How far from a defense's foot-to-top line a click may land and still pick it, in CSS pixels. */
export const PICK_PIXELS = 26;

/** Distance from (px, py) to the segment, in pixels. */
export function segmentDistance(s: ScreenSegment, px: number, py: number): number {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? Math.min(1, Math.max(0, ((px - s.ax) * dx + (py - s.ay) * dy) / length2)) : 0;
  return Math.hypot(px - (s.ax + t * dx), py - (s.ay + t * dy));
}

/** The index of the segment nearest (px, py) within `reach`, the first on a tie; null when none is that close. Null segments are off screen. */
export function pickNearest(segments: ReadonlyArray<ScreenSegment | null>, px: number, py: number, reach = PICK_PIXELS): number | null {
  let best: number | null = null;
  let bestDistance = reach;
  segments.forEach((s, i) => {
    if (!s) return;
    const d = segmentDistance(s, px, py);
    if (d < bestDistance || (d === bestDistance && best === null)) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}
