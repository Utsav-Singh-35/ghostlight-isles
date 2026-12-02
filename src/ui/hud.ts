import { headingToBearing } from '../sim/math';
import type { ShipState } from '../sim/ship';
import { el, setText } from './dom';
import type { HudLayout } from './layout';

const SAIL_NAMES = ['Furled', 'Half sail', 'Full sail'] as const;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const KNOTS_PER_MPS = 1.943844;

export function compassPoint(bearing: number): string {
  return COMPASS[Math.round(bearing / 45) % 8] as string;
}

/** Which keys the corner list explains: sailing, or the captain on his feet. */
export type KeyHints = 'sail' | 'foot';

export interface Hud {
  update(ship: ShipState, sailOrder: number): void;
  setVisible(visible: boolean): void;
  setKeys(hints: KeyHints): void;
}

export interface HudButton {
  /** A fixed label, or a function for one that changes (read every frame). */
  readonly label: string | (() => string);
  readonly title: string;
  readonly run: () => void;
}

const KEYS: Readonly<Record<KeyHints, ReadonlyArray<readonly [string, string]>>> = {
  sail: [
    ['W/S', 'Sails'],
    ['A/D', 'Steer'],
    ['J', 'Go ashore (by your islands)'],
    ['F', 'Flare'],
    ['Drag', 'Look'],
    ['Scroll', 'Zoom'],
    ['M', 'Sound'],
  ],
  foot: [
    ['W/A/S/D', 'Walk'],
    ['J', 'Back to the ship (at the shore)'],
    ['Drag', 'Turn the view'],
    ['Scroll', 'Zoom'],
    ['M', 'Sound'],
  ],
};

/**
 * The sea's HUD, laid out round the edges: the name at the top left, the menu at the top right,
 * the keys at the bottom left and a small compass strip at the bottom centre.
 */
export function createHud(layout: HudLayout, quality: 'high' | 'low', onToggleQuality: () => void, buttons: readonly HudButton[] = []): Hud {
  const brand = el('div', 'hud-brand hud-piece', 'Ghostlight Isles');
  const menu = el('div', 'hud-menu hud-piece');
  const live: { button: HTMLElement; label: () => string }[] = [];
  for (const b of buttons) {
    const button = el('button', 'hud-base', typeof b.label === 'string' ? b.label : b.label());
    button.type = 'button';
    button.title = b.title;
    button.addEventListener('click', b.run);
    menu.append(button);
    if (typeof b.label === 'function') live.push({ button, label: b.label });
  }
  const qualityButton = el('button', 'hud-base hud-quality', quality === 'high' ? 'Graphics: High' : 'Graphics: Low');
  qualityButton.type = 'button';
  qualityButton.title = 'Switch graphics quality (reloads the page)';
  qualityButton.addEventListener('click', onToggleQuality);
  menu.append(qualityButton);

  const panel = el('div', 'hud-panel hud-piece');
  const bearing = el('div', 'hud-bearing');
  const bearingValue = el('span', 'hud-big');
  bearing.append(bearingValue, el('span', 'hud-small', 'Heading'));
  const sails = el('div', 'hud-sails');
  const pips = el('div', 'hud-pips');
  const pipEls = [el('span', 'pip'), el('span', 'pip')];
  pips.append(...pipEls);
  const sailName = el('span', 'hud-small');
  sails.append(pips, sailName);
  const speed = el('div', 'hud-speed');
  const speedValue = el('span', 'hud-big');
  speed.append(speedValue, el('span', 'hud-small', 'knots'));
  panel.append(bearing, sails, speed);

  const keys = el('div', 'hud-keys hud-piece');
  let shown: KeyHints | null = null;
  const setKeys = (hints: KeyHints) => {
    if (hints === shown) return;
    shown = hints;
    keys.replaceChildren(
      ...KEYS[hints].map(([key, action]) => {
        const item = el('span', 'hud-key');
        item.append(el('kbd', undefined, key), document.createTextNode(` ${action}`));
        return item;
      }),
    );
  };
  setKeys('sail');

  layout.left.prepend(brand);
  layout.right.prepend(menu);
  layout.bottom.append(panel);
  layout.leftEnd.append(keys);
  const pieces = [brand, menu, panel, keys];
  for (const piece of pieces) piece.hidden = true;

  return {
    update(ship, sailOrder) {
      const degrees = headingToBearing(ship.heading);
      setText(bearingValue, `${compassPoint(degrees)} ${Math.round(degrees) % 360}°`);
      const level = Math.max(0, Math.min(2, Math.round(sailOrder)));
      setText(sailName, SAIL_NAMES[level] as string);
      pipEls.forEach((pip, i) => pip.classList.toggle('pip-on', i < level));
      setText(speedValue, (ship.speed * KNOTS_PER_MPS).toFixed(1));
      for (const { button, label } of live) setText(button, label());
    },
    setVisible(visible) {
      for (const piece of pieces) piece.hidden = !visible;
    },
    setKeys,
  };
}
