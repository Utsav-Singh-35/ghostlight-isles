import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FLAG } from '../sim/battle';
import { Keyboard } from './input';

/** The battle HUD's weapons: the key each one presses and the flag it sets. */
const WEAPONS = [
  ['KeyQ', FLAG.port],
  ['KeyE', FLAG.starboard],
  ['KeyF', FLAG.barrel],
  ['KeyB', FLAG.bats],
  ['KeyG', FLAG.mortar],
  ['KeyH', FLAG.harpoon],
  ['KeyV', FLAG.rockets],
  ['KeyX', FLAG.ability],
] as const;
const ALL_WEAPONS = WEAPONS.reduce((bits, [, flag]) => bits | flag, 0);

/** A keyboard listening to a bare event target: no key events reach it in these tests. */
const keyboard = () => new Keyboard(new EventTarget() as unknown as Window);

describe('combat spec: clicking a weapon', () => {
  // Feature: combat, Property 13. Validates: Requirements 6.5
  it('Property 13: A click fires once', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: WEAPONS.length - 1 }), { maxLength: 12 }), fc.boolean(), (picks, enabled) => {
        const k = keyboard();
        k.setEnabled(enabled);
        for (const i of picks) k.tap(WEAPONS[i]![0]);
        const expected = enabled ? picks.reduce((bits, i) => bits | WEAPONS[i]![1], 0) : 0;
        const first = k.battleInput().flags & ALL_WEAPONS;
        const second = k.battleInput().flags & ALL_WEAPONS;
        k.dispose();
        return first === expected && second === 0;
      }),
      { numRuns: 200 },
    );
  });

  it('a tap made before the keyboard is disabled is dropped', () => {
    const k = keyboard();
    k.tap('KeyQ');
    k.setEnabled(false);
    k.setEnabled(true);
    expect(k.battleInput().flags & FLAG.port).toBe(0);
    k.dispose();
  });
});
