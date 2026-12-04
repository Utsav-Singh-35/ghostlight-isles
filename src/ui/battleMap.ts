/**
 * The battle map (battle-map spec): a small north-up map on a 2D canvas at the top of the battle
 * HUD's right column, with each side's live counts beside it. It reads the battle state only.
 */
import type { BattleState } from '../sim/battle';
import { el, setText } from './dom';
import { MAP, mapView, type MapMarker, type MapTeam } from './mapView';

const COLOURS: Readonly<Record<MapTeam, string>> = { mine: '#3D8BFF', enemy: '#E8432E', ghost: '#5CFFB0' };
/** Your towers in a siege are lit warm, like everything living. */
const YOUR_TOWER = '#FFB347';
const DIM = 'rgba(150, 150, 150, 0.55)';

export class BattleMap {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly yours: HTMLElement;
  private readonly aboard: HTMLElement;
  private readonly yourShips: HTMLElement;
  private readonly theirs: HTMLElement;
  private readonly theirShips: HTMLElement;
  private drawnAt = -Infinity;
  private size = 0;

  constructor(parent: HTMLElement, private readonly cssSize = 184) {
    this.root = el('div', 'bm');
    const counts = el('div', 'bm-counts');
    const side = (title: string, cls: string) => {
      const box = el('div', `bm-side ${cls}`);
      const troops = el('div', 'bm-troops');
      const extra = el('div', 'bm-extra');
      const ships = el('div', 'bm-ships');
      box.append(el('div', 'bm-side-title', title), troops, extra, ships);
      counts.append(box);
      return { troops, extra, ships };
    };
    const mine = side('Yours', 'bm-mine');
    const them = side('Theirs', 'bm-them');
    this.yours = mine.troops;
    this.aboard = mine.extra;
    them.extra.hidden = true;
    this.yourShips = mine.ships;
    this.theirs = them.troops;
    this.theirShips = them.ships;
    this.canvas = el('canvas', 'bm-canvas');
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Map of the battle, north up');
    this.context = this.canvas.getContext('2d');
    this.root.append(counts, this.canvas);
    parent.prepend(this.root);
  }

  /** Redraws from the battle state, at most `MAP.redrawsPerSecond` times a second. */
  update(state: BattleState, now = performance.now()): void {
    if (now - this.drawnAt < 1000 / MAP.redrawsPerSecond) return;
    this.drawnAt = now;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const size = Math.round(this.cssSize * ratio);
    if (size !== this.size) {
      this.size = size;
      this.canvas.width = size;
      this.canvas.height = size;
      this.canvas.style.width = `${this.cssSize}px`;
      this.canvas.style.height = `${this.cssSize}px`;
    }
    const view = mapView(state, size);
    const c = view.counts;
    setText(this.yours, `${c.yours} ashore`);
    setText(this.aboard, c.aboard > 0 ? `${c.aboard} aboard` : '');
    this.aboard.hidden = c.aboard === 0;
    setText(this.yourShips, `${c.yourShips} ${c.yourShips === 1 ? 'ship' : 'ships'}`);
    setText(this.theirs, `${c.theirs} ${c.theirs === 1 ? 'troop' : 'troops'}`);
    setText(this.theirShips, `${c.theirShips} ghost ${c.theirShips === 1 ? 'ship' : 'ships'}`);
    this.draw(view, ratio, now, state.setup.mode === 'siege');
  }

  private draw(view: ReturnType<typeof mapView>, ratio: number, now: number, siege: boolean): void {
    const g = this.context;
    if (!g) return;
    const s = view.size;
    g.clearRect(0, 0, s, s);
    // The sea.
    const sea = g.createRadialGradient(s / 2, s / 2, s * 0.1, s / 2, s / 2, s * 0.72);
    sea.addColorStop(0, 'rgba(14, 52, 66, 0.92)');
    sea.addColorStop(1, 'rgba(5, 14, 24, 0.92)');
    g.fillStyle = sea;
    g.fillRect(0, 0, s, s);
    // Range rings every 50 m, faint, so distance reads at a glance.
    g.strokeStyle = 'rgba(207, 227, 255, 0.07)';
    g.lineWidth = ratio;
    for (let r = 50; r < view.range; r += 50) {
      g.beginPath();
      g.arc(s / 2, s / 2, r * view.scale, 0, Math.PI * 2);
      g.stroke();
    }
    // The island.
    g.fillStyle = '#2b4a3c';
    g.strokeStyle = '#c8b98f';
    g.lineWidth = 1.5 * ratio;
    for (const d of view.land) {
      g.beginPath();
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      g.stroke();
    }
    for (const d of view.land) {
      g.beginPath();
      g.arc(d.x, d.y, Math.max(0, d.r - 1.5 * ratio), 0, Math.PI * 2);
      g.fill();
    }
    if (view.wallRadius > 0) {
      g.strokeStyle = 'rgba(214, 206, 188, 0.85)';
      g.lineWidth = 2 * ratio;
      g.beginPath();
      g.arc(s / 2, s / 2, view.wallRadius, 0, Math.PI * 2);
      g.stroke();
    }
    // Structures first, then ships, then troops on top.
    const order: Record<MapMarker['kind'], number> = { keep: 0, tower: 1, store: 1, mine: 2, boat: 3, ship: 4, troop: 5, captain: 6 };
    const markers = [...view.markers].sort((a, b) => order[a.kind] - order[b.kind]);
    for (const m of markers) this.marker(g, m, ratio, siege);
    // Arrows at the edge for ghost ships beyond the map, pulsing.
    const pulse = 0.65 + 0.35 * Math.sin(now / 220);
    for (const a of view.arrows) {
      g.save();
      g.translate(a.x, a.y);
      g.rotate(a.angle);
      g.globalAlpha = pulse;
      g.fillStyle = COLOURS[a.team];
      g.beginPath();
      g.moveTo(6 * ratio, 0);
      g.lineTo(-4 * ratio, -5 * ratio);
      g.lineTo(-4 * ratio, 5 * ratio);
      g.closePath();
      g.fill();
      g.restore();
    }
    // North.
    g.fillStyle = 'rgba(227, 217, 194, 0.8)';
    g.font = `600 ${11 * ratio}px 'Alegreya Sans', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillText('N', s / 2, 3 * ratio);
  }

  private marker(g: CanvasRenderingContext2D, m: MapMarker, ratio: number, siege: boolean): void {
    const colour = m.dim ? DIM : m.team === 'mine' && (m.kind === 'tower' || m.kind === 'keep' || m.kind === 'store') && siege ? YOUR_TOWER : COLOURS[m.team];
    g.fillStyle = colour;
    g.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    g.lineWidth = ratio;
    switch (m.kind) {
      case 'keep':
      case 'tower':
      case 'store': {
        const h = (m.kind === 'keep' ? 5 : m.kind === 'tower' ? 3.2 : 2.4) * ratio;
        g.fillRect(m.x - h, m.y - h, h * 2, h * 2);
        g.strokeRect(m.x - h, m.y - h, h * 2, h * 2);
        return;
      }
      case 'mine':
        g.fillStyle = '#FF8A3D';
        g.beginPath();
        g.arc(m.x, m.y, 2 * ratio, 0, Math.PI * 2);
        g.fill();
        return;
      case 'ship':
      case 'boat': {
        // A triangle pointing the way it sails: heading h points along (sin h, cos h), and +z is down.
        const h = m.heading ?? 0;
        const len = (m.kind === 'ship' ? 7 : 4.5) * ratio;
        const fx = Math.sin(h);
        const fy = Math.cos(h);
        g.beginPath();
        g.moveTo(m.x + fx * len, m.y + fy * len);
        g.lineTo(m.x - fx * len * 0.6 + fy * len * 0.55, m.y - fy * len * 0.6 - fx * len * 0.55);
        g.lineTo(m.x - fx * len * 0.6 - fy * len * 0.55, m.y - fy * len * 0.6 + fx * len * 0.55);
        g.closePath();
        g.fill();
        // Living ships carry a warm lantern edge; ghost ships glow.
        g.strokeStyle = m.team === 'mine' ? '#FFB347' : 'rgba(0, 0, 0, 0.8)';
        g.stroke();
        return;
      }
      case 'captain':
        g.beginPath();
        g.arc(m.x, m.y, 3.6 * ratio, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#FFE2A8';
        g.lineWidth = 1.6 * ratio;
        g.stroke();
        return;
      case 'troop': {
        const r = 2.2 * ratio;
        g.beginPath();
        if (m.team === 'mine') g.arc(m.x, m.y, r, 0, Math.PI * 2);
        else {
          // The enemy are diamonds, as under their feet in the battle.
          g.moveTo(m.x, m.y - r * 1.3);
          g.lineTo(m.x + r * 1.3, m.y);
          g.lineTo(m.x, m.y + r * 1.3);
          g.lineTo(m.x - r * 1.3, m.y);
          g.closePath();
        }
        g.fill();
        g.stroke();
        return;
      }
    }
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.drawnAt = -Infinity;
  }
}
