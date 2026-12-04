import { SHIP } from '../sim/balance';
import { FLAG, type BattleInput } from '../sim/battle';
import { walkCode } from '../sim/captain';
import type { ShipInput } from '../sim/ship';

const RAISE = ['KeyW', 'ArrowUp'];
const LOWER = ['KeyS', 'ArrowDown'];
const PORT = ['KeyA', 'ArrowLeft'];
const STARBOARD = ['KeyD', 'ArrowRight'];
const SAILING_KEYS = new Set([...RAISE, ...LOWER, ...PORT, ...STARBOARD]);
/** Keys the game uses, so the browser doesn't scroll or switch focus on them. */
const CAPTURED = new Set([...SAILING_KEYS, 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyB', 'KeyG', 'KeyT', 'KeyL', 'KeyC', 'KeyH', 'KeyV', 'KeyX', 'KeyJ', 'Space', 'Tab']);

/** Keyboard state for sailing and battles, plus one-shot key handlers for menus. */
export class Keyboard {
  private readonly held = new Set<string>();
  private readonly handlers = new Map<string, Array<() => void>>();
  private firstKey: (() => void) | null = null;
  private retreat = false;
  /** A press of L, kept until the next battle tick so even a quick tap lands the party. */
  private land = false;
  /** The sail order: 0 Furled, 1 Half sail, 2 Full sail. */
  sailLevel = 0;
  /** True while Salt Shot is loaded instead of cannonballs. */
  salt = false;
  /** The locked target's id in battle, or 0. */
  lock = 0;
  /** While false, sailing and battle keys are ignored (menus and the title screen). */
  enabled = true;
  /** True while the captain is on his feet: W, A, S and D walk him instead of sailing the ship. */
  onFoot = false;
  /** The world heading W walks him toward: the camera's view heading plus its drag. */
  walkFrame = 0;
  /** A press of J, kept until the next battle tick. */
  private captainPress = false;
  /** Weapon keys clicked on the battle HUD (combat 6.5): held for the next battle tick only. */
  private readonly taps = new Set<string>();

  private readonly onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (CAPTURED.has(event.code)) event.preventDefault();
    if (this.firstKey && SAILING_KEYS.has(event.code)) {
      const callback = this.firstKey;
      this.firstKey = null;
      callback();
    }
    if (!event.repeat) for (const handler of this.handlers.get(event.code) ?? []) handler();
    if (!this.enabled) return;
    this.held.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyL') this.land = true;
    if (event.code === 'KeyJ') this.captainPress = true;
    // On foot, W and S walk; the sail order waits for the captain's return.
    if (this.onFoot) return;
    if (RAISE.includes(event.code)) this.sailLevel = Math.min(SHIP.maxSailLevel, this.sailLevel + 1);
    if (LOWER.includes(event.code)) this.sailLevel = Math.max(0, this.sailLevel - 1);
  };
  private readonly onKeyUp = (event: KeyboardEvent) => this.held.delete(event.code);
  private readonly onBlur = () => this.held.clear();

  constructor(private readonly target: Window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  private holding(codes: readonly string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }

  /** Runs `handler` every time `code` is pressed. Returns a function that removes it. */
  on(code: string, handler: () => void): () => void {
    const list = this.handlers.get(code) ?? [];
    list.push(handler);
    this.handlers.set(code, list);
    return () => this.handlers.set(code, (this.handlers.get(code) ?? []).filter((h) => h !== handler));
  }

  /** Called once, on the first sailing key press. */
  onFirstSailingKey(callback: () => void): void {
    this.firstKey = callback;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.held.clear();
      this.taps.clear();
    }
  }

  /** Input for one sailing tick. */
  shipInput(): ShipInput {
    const rudder = (this.holding(STARBOARD) ? 1 : 0) - (this.holding(PORT) ? 1 : 0);
    return { rudder, sailLevel: this.sailLevel };
  }

  /** The walk code for the keys held now: 0 when none (or opposite ones) are held. */
  walk(): number {
    if (!this.enabled) return 0;
    const ahead = (this.holding(RAISE) ? 1 : 0) - (this.holding(LOWER) ? 1 : 0);
    const left = (this.holding(PORT) ? 1 : 0) - (this.holding(STARBOARD) ? 1 : 0);
    if (ahead === 0 && left === 0) return 0;
    // Left is a quarter turn to port of ahead: heading + pi/2.
    return walkCode(this.walkFrame + Math.atan2(left, ahead));
  }

  /** Sends J with the next battle tick, as a press of J does (the captain card's button). */
  requestCaptain(): void {
    this.captainPress = true;
  }

  /** Takes a press of J made since the last call. */
  takeCaptainPress(): boolean {
    const pressed = this.captainPress;
    this.captainPress = false;
    return pressed;
  }

  /** Presses code for the next battle tick only, as a click on its weapon does (combat 6.5). */
  tap(code: string): void {
    if (this.enabled) this.taps.add(code);
  }

  /** Lands the party with the next battle tick, as a press of L does. */
  requestLand(): void {
    this.land = true;
  }

  /** Asks to retreat; sent with the next battle tick. */
  requestRetreat(): void {
    this.retreat = true;
  }

  /** Input for one battle tick: steering, sails, held weapons and the loaded ammo. */
  battleInput(): BattleInput {
    const { rudder, sailLevel } = this.shipInput();
    let flags = 0;
    const down = (code: string) => this.held.has(code) || this.taps.has(code);
    if (this.enabled) {
      if (down('KeyQ')) flags |= FLAG.port;
      if (down('KeyE')) flags |= FLAG.starboard;
      if (down('KeyF')) flags |= FLAG.barrel;
      if (down('KeyB')) flags |= FLAG.bats;
      if (down('KeyG')) flags |= FLAG.mortar;
      if (down('KeyH')) flags |= FLAG.harpoon;
      if (down('KeyV')) flags |= FLAG.rockets;
      if (down('KeyX')) flags |= FLAG.ability;
      if (this.land || this.held.has('KeyL')) flags |= FLAG.land;
      if (this.held.has('Space')) flags |= FLAG.strike;
      if (this.captainPress) flags |= FLAG.captain;
    }
    this.land = false;
    this.captainPress = false;
    this.taps.clear();
    if (this.salt) flags |= FLAG.salt;
    if (this.retreat) flags |= FLAG.retreat;
    this.retreat = false;
    // On foot, the arrows walk him: the ship's helm is unmanned, so they don't steer her.
    if (this.onFoot) return { rudder: 0, sailLevel: this.sailLevel, flags, target: this.lock, walk: this.walk() };
    return { rudder, sailLevel, flags, target: this.lock };
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }
}
