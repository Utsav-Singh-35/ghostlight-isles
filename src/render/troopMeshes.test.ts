import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GHOST_TROOPS, TROOP_TYPES, type TroopType } from '../sim/troops';
import { troopBodyGeometry } from './troopMeshes';

/** Troops that float instead of walking. */
const FLOATING: ReadonlySet<TroopType> = new Set<TroopType>(['wraithArcher', 'banshee']);
const isGhost = (type: TroopType) => (GHOST_TROOPS as readonly string[]).includes(type);

/** The shader's test for a team-coloured vertex, in `troopMaterial`. */
const isTeam = (r: number, g: number, b: number) => r >= 0.97 && g <= 0.03 && b >= 0.97;

function measure(type: TroopType) {
  const geometry = troopBodyGeometry(type);
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  let minY = Infinity;
  let reach = 0;
  let team = 0;
  for (let i = 0; i < position.count; i++) {
    minY = Math.min(minY, position.getY(i));
    reach = Math.max(reach, Math.abs(position.getX(i)), Math.abs(position.getZ(i)));
    if (isTeam(color.getX(i), color.getY(i), color.getZ(i))) team++;
  }
  const triangles = position.count / 3;
  geometry.dispose();
  return { triangles, minY, reach, team };
}

describe('troop models', () => {
  // Feature: landing-parties, Property 13. Validates: Requirements 11.1, 11.2
  it('Property 13: Every troop is drawn whole', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TROOP_TYPES), (type) => {
        const body = measure(type);
        expect(body.triangles).toBeGreaterThan(0);
        if (!isGhost(type)) expect(body.team).toBeGreaterThan(0);
        if (FLOATING.has(type)) expect(body.minY).toBeGreaterThan(0.05);
        else expect(Math.abs(body.minY)).toBeLessThanOrEqual(0.05);
        expect(body.reach).toBeLessThanOrEqual(1.1);
      }),
      { numRuns: 100 },
    );
  });

  it('gives every living troop boots, a face and more shape than a box figure', () => {
    for (const type of ['deckhand', 'buccaneer', 'archer', 'brute', 'surgeon'] as const) expect(measure(type).triangles).toBeGreaterThan(800);
  });
});