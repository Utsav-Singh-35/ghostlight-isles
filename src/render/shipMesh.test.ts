import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ShipClass } from '../sim/fleet';
import { HULL_SPAN, deckTop, shipLayout } from './shipMesh';

const CLASSES: readonly ShipClass[] = ['sloop', 'brig', 'galleon'];

describe('fleet spec: ship models', () => {
  // Feature: fleet, Property 6. Validates: Requirements 5.2, 5.3
  it('Property 6: The crew stand on the decks', () => {
    fc.assert(
      fc.property(fc.constantFrom(...CLASSES), fc.double({ min: HULL_SPAN.stern, max: HULL_SPAN.bow, noNaN: true, noDefaultInfinity: true }), (shipClass, z) => {
        const layout = shipLayout(shipClass);
        const bare = { decks: [] };
        const [, helmY, helmZ] = layout.helm;
        // The helm stands on the main deck, with no raised deck over it.
        if (layout.decks.some((d) => helmZ >= d.z0 && helmZ <= d.z1)) return false;
        if (Math.abs(helmY - deckTop(bare, helmZ)) > 1e-9) return false;
        for (const [, y, at] of [layout.lookout, layout.sternLantern, layout.bowLantern]) if (y < deckTop(layout, at) - 1e-9) return false;
        // Raised decks lie within the hull and only ever raise the deck.
        if (!layout.decks.every((d) => d.z0 >= HULL_SPAN.stern && d.z1 <= HULL_SPAN.bow && d.z0 < d.z1 && d.rise > 0)) return false;
        return deckTop(layout, z) >= deckTop(bare, z);
      }),
      { numRuns: 200 },
    );
  });

  it('a brig and a galleon get raised decks, and a galleon the tallest stern', () => {
    expect(shipLayout('sloop').decks).toHaveLength(0);
    expect(shipLayout('brig').decks.length).toBeGreaterThan(0);
    const stern = (c: ShipClass) => deckTop(shipLayout(c), HULL_SPAN.stern + 0.1);
    expect(stern('galleon')).toBeGreaterThan(stern('brig'));
    expect(stern('brig')).toBeGreaterThan(stern('sloop'));
  });
});
