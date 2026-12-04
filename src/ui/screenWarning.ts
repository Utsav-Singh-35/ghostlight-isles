/**
 * The small-screen warning (guest-demo Requirement 6): on a phone, a tablet or a very narrow
 * window, a card over the page says the game is made for a laptop or desktop. The game keeps
 * loading behind it, and "Continue anyway" closes it.
 */
import { el } from './dom';

/** What counts as too small. Display only, so it lives here rather than in balance.ts. */
export const SCREEN = {
  /** Windows narrower than this, in CSS pixels, get the warning. */
  minWidth: 700,
} as const;

/** What the page knows about the screen: its width and its main pointer. */
export interface ScreenInfo {
  readonly width: number;
  /** The main pointer is coarse (a finger). */
  readonly coarse: boolean;
  /** The main pointer can hover (a mouse or trackpad). */
  readonly hover: boolean;
}

/** True when the game won't fit: a touch-only pointer, or a window narrower than `SCREEN.minWidth`. */
export function needsScreenWarning(screen: ScreenInfo): boolean {
  if (screen.coarse && !screen.hover) return true;
  return Number.isFinite(screen.width) && screen.width < SCREEN.minWidth;
}

/** The screen this page is on, from the browser. */
export function currentScreen(): ScreenInfo {
  const query = (q: string) => (typeof window.matchMedia === 'function' ? window.matchMedia(q).matches : false);
  return { width: window.innerWidth, coarse: query('(pointer: coarse)'), hover: query('(hover: hover)') };
}

/** Shows the warning over `parent`. "Continue anyway" removes it. */
export function showScreenWarning(parent: HTMLElement): HTMLElement {
  const layer = el('div', 'screen-warning');
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-labelledby', 'screen-warning-title');
  const card = el('div', 'screen-warning-card');
  const title = el('h2', 'screen-warning-title', 'Best on a laptop or desktop');
  title.id = 'screen-warning-title';
  const why = el('p', undefined, 'Ghostlight Isles is designed for a laptop or desktop with a keyboard and a bigger screen. On a phone or tablet you can\'t sail or fight without a keyboard, and the text is small.');
  const how = el('p', undefined, 'For the full game, open this same link on a laptop or desktop.');
  const button = el('button', 'intro-start', 'Continue anyway');
  button.type = 'button';
  button.addEventListener('click', () => layer.remove());
  card.append(title, why, how, button);
  layer.append(card);
  parent.append(layer);
  return layer;
}
