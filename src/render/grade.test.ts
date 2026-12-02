import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gradePixel, hexToLinear, hue, luma, type Rgb } from './grade';
import { PALETTE } from './palette';

const blood = fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 });
/** How bright glows are drawn: lantern glass x1.4, ghost lights x1.6, rockets x2.2, dim pools x0.4. */
const glow = fc.double({ noNaN: true, noDefaultInfinity: true, min: 0.4, max: 2.4 });
const scaled = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

const LANTERN = hexToLinear(PALETTE.lantern);
const SPECTRAL = hexToLinear(PALETTE.spectral);
const MINE = hexToLinear(PALETTE.teamMine);
const FOE = hexToLinear(PALETTE.teamFoe);

/** Shortest distance between two hues, in degrees. */
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

describe('cinematic-look spec: the grade', () => {
  // Feature: cinematic-look, Property 1. Validates: Requirement 2.1
  it('Property 1: the colour code survives the grade', () => {
    fc.assert(
      fc.property(blood, glow, (b, k) => {
        const lantern = hue(gradePixel(scaled(LANTERN, k), b));
        const spectral = hue(gradePixel(scaled(SPECTRAL, k), b));
        const mine = hue(gradePixel(scaled(MINE, k), b));
        const foe = hue(gradePixel(scaled(FOE, k), b));
        expect(lantern).toBeGreaterThanOrEqual(18);
        expect(lantern).toBeLessThanOrEqual(52);
        expect(spectral).toBeGreaterThanOrEqual(128);
        expect(spectral).toBeLessThanOrEqual(178);
        expect(mine).toBeGreaterThanOrEqual(200);
        expect(mine).toBeLessThanOrEqual(236);
        expect(foe <= 20 || foe >= 340).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: cinematic-look, Property 2. Validates: Requirement 2.1
  it('Property 2: warm and green never meet', () => {
    fc.assert(
      fc.property(blood, glow, glow, (b, k1, k2) => {
        const warm = hue(gradePixel(scaled(LANTERN, k1), b));
        const dead = hue(gradePixel(scaled(SPECTRAL, k2), b));
        expect(hueGap(warm, dead)).toBeGreaterThanOrEqual(90);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: cinematic-look, Property 3. Validates: Requirement 2.2
  it('Property 3: brighter in, brighter out', () => {
    const colour = fc.tuple(fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 }), fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 }), fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 }));
    const k = fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 4 });
    fc.assert(
      fc.property(colour, blood, k, k, (c, b, ka, kb) => {
        const [k1, k2] = ka <= kb ? [ka, kb] : [kb, ka];
        const dim = luma(gradePixel(scaled(c, k1), b));
        const bright = luma(gradePixel(scaled(c, k2), b));
        expect(bright).toBeGreaterThanOrEqual(dim - 1e-6);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: cinematic-look, Property 4. Validates: Requirement 2.3
  it('Property 4: the Blood Moon reddens only the dark', () => {
    const channel = fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 1 });
    fc.assert(
      fc.property(fc.tuple(channel, channel, channel), blood, blood, (c, ba, bb) => {
        const [b1, b2] = ba <= bb ? [ba, bb] : [bb, ba];
        const l = luma(c);
        if (l >= 0.25) {
          const h1 = hue(gradePixel(c, b1));
          const h2 = hue(gradePixel(c, b2));
          if (!Number.isNaN(h1) && !Number.isNaN(h2)) expect(hueGap(h1, h2)).toBeLessThanOrEqual(0.5);
        } else if (l > 0.001 && c[0] >= 0.05 * (c[0] + c[1] + c[2])) {
          // Dark colours with some red in them: the crimson tint can only grow it. (A colour with no
          // red has none to grow; the example tests below bound what it loses.)
          const share = (p: Rgb) => p[0] / Math.max(1e-9, p[0] + p[1] + p[2]);
          expect(share(gradePixel(c, b2))).toBeGreaterThanOrEqual(share(gradePixel(c, b1)) - 1e-6);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Property 4's counterexamples (Dec 2): dark blues with no red lost red share under a full moon,
  // 1.0e-6 and 1.0e-5 of it; the worst, from no moon to a full one, is 0.6 points at [0, 0.051, 0.951].
  it('a dark blue with no red loses under one point of red share under a full Blood Moon', () => {
    const share = (p: Rgb) => p[0] / (p[0] + p[1] + p[2]);
    for (const c of [[0, 0.0000029332661154055064, 0.9960975646386594], [0, 0.000029345141361200673, 0.9960975646827239], [0, 0.05063, 0.95062]] as Rgb[]) {
      expect(share(gradePixel(c, 0)) - share(gradePixel(c, 1))).toBeLessThan(0.01);
    }
  });
  it('the lantern stays amber and the dead stay green under a full Blood Moon', () => {
    expect(hue(gradePixel(scaled(LANTERN, 1.4), 1))).toBeGreaterThan(25);
    expect(hue(gradePixel(scaled(SPECTRAL, 1.6), 1))).toBeGreaterThan(140);
  });
});
