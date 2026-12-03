import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PICK_PIXELS, pickNearest, segmentDistance, type ScreenSegment } from './pick';

const coord = (max: number) => fc.double({ min: -50, max, noNaN: true, noDefaultInfinity: true });
const segment: fc.Arbitrary<ScreenSegment | null> = fc.oneof(
  fc.constant(null),
  fc.record({ ax: coord(1920), ay: coord(1080), bx: coord(1920), by: coord(1080) }),
  // A defense seen from straight above: its foot and top on one point.
  coord(1920).chain((x) => coord(1080).map((y) => ({ ax: x, ay: y, bx: x, by: y }))),
);

describe('free-placement: picking a defense on screen', () => {
  // Feature: free-placement, Property 6. Validates: Requirements 5.2
  it('Property 6: a click picks what it lands on', () => {
    fc.assert(
      fc.property(fc.array(segment, { maxLength: 30 }), coord(1920), coord(1080), fc.double({ min: 1, max: 60, noNaN: true, noDefaultInfinity: true }), (segments, px, py, reach) => {
        const picked = pickNearest(segments, px, py, reach);
        const distances = segments.map((s) => (s ? segmentDistance(s, px, py) : Infinity));
        const nearest = Math.min(...distances, Infinity);
        if (nearest > reach) return picked === null;
        // The first segment at the nearest distance.
        return picked === distances.indexOf(nearest);
      }),
      { numRuns: 300 },
    );
  });

  it('a click on the top of a tall lantern picks it, not the short tower whose foot is nearer', () => {
    const shortTower: ScreenSegment = { ax: 500, ay: 420, bx: 500, by: 395 };
    const tallLantern: ScreenSegment = { ax: 540, ay: 470, bx: 540, by: 330 };
    expect(pickNearest([shortTower, tallLantern], 542, 340)).toBe(1);
    expect(pickNearest([shortTower, tallLantern], 501, 418)).toBe(0);
    expect(pickNearest([shortTower, tallLantern], 800, 100)).toBeNull();
    expect(pickNearest([null, null], 500, 400)).toBeNull();
    expect(PICK_PIXELS).toBeGreaterThan(10);
  });
});
