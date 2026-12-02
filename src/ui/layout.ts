import { el } from './dom';

/**
 * Where the HUD goes: a column down each side of the screen and one small strip at the bottom
 * centre, so the middle stays clear for the sea and the fight. Each column has a stack at its top
 * and one at its foot.
 */
export interface HudLayout {
  readonly left: HTMLElement;
  readonly leftEnd: HTMLElement;
  readonly right: HTMLElement;
  readonly rightEnd: HTMLElement;
  /** Short notices, stacked over the bottom strip. */
  readonly notes: HTMLElement;
  /** The bottom strip: the compass at sea, the hull in battle. */
  readonly bottom: HTMLElement;
  /** The screen's free middle in CSS pixels, between the columns, for floating labels to keep to. */
  clearSpan(): { readonly left: number; readonly right: number };
}

export function createLayout(parent: HTMLElement): HudLayout {
  const column = (side: 'left' | 'right') => {
    const root = el('div', `hud-col hud-col-${side}`);
    const top = el('div', 'hud-stack');
    const end = el('div', 'hud-stack hud-stack-end');
    root.append(top, end);
    parent.append(root);
    return { root, top, end };
  };
  const left = column('left');
  const right = column('right');
  const strip = el('div', 'hud-bottom');
  const notes = el('div', 'hud-notes');
  const bottom = el('div', 'hud-bottom-main');
  strip.append(notes, bottom);
  parent.append(strip);
  let span = { left: 0, right: 0, at: -1 };
  return {
    left: left.top,
    leftEnd: left.end,
    right: right.top,
    rightEnd: right.end,
    notes,
    bottom,
    clearSpan() {
      // Columns change size only on resize; measuring once a second is plenty.
      const now = performance.now();
      if (now - span.at > 1000) {
        const a = left.root.getBoundingClientRect();
        const b = right.root.getBoundingClientRect();
        span = { left: a.right, right: b.left || window.innerWidth, at: now };
      }
      return span;
    },
  };
}
