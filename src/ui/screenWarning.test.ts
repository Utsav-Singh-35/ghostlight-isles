import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCREEN, needsScreenWarning } from './screenWarning';

describe('guest-demo spec: the small-screen warning', () => {
  // Feature: guest-demo, Property 7. Validates: Requirements 6.1, 6.3
  it("Property 7: The warning shows only where the game doesn't fit", () => {
    const widths = fc.oneof(fc.double({ min: 0, max: 5000, noNaN: true, noDefaultInfinity: true }), fc.constantFrom(Number.NaN, Infinity, -Infinity, SCREEN.minWidth, SCREEN.minWidth - 1));
    fc.assert(
      fc.property(widths, fc.boolean(), fc.boolean(), (width, coarse, hover) => {
        const touchOnly = coarse && !hover;
        const narrow = Number.isFinite(width) && width < SCREEN.minWidth;
        return needsScreenWarning({ width, coarse, hover }) === (touchOnly || narrow);
      }),
      { numRuns: 200 },
    );
  });

  it('a phone is warned and a laptop is not', () => {
    expect(needsScreenWarning({ width: 390, coarse: true, hover: false })).toBe(true);
    expect(needsScreenWarning({ width: 1024, coarse: true, hover: false })).toBe(true);
    expect(needsScreenWarning({ width: 1366, coarse: false, hover: true })).toBe(false);
    // A desktop window dragged narrow is warned too.
    expect(needsScreenWarning({ width: 600, coarse: false, hover: true })).toBe(true);
  });
});
