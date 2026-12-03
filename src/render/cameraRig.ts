import * as THREE from 'three';
import { clamp, wrapAngle } from '../sim/math';
import { insideDiscs, toLand, type Disc } from '../sim/shape';

export type CameraMode = 'intro' | 'chase' | 'battle' | 'base';

export interface CameraTarget {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  /** The ground under the target, metres: someone on a hill. The camera's height and aim are measured from it; sea level when left out. */
  readonly y?: number;
}

export const MIN_ZOOM = 14;
export const MAX_ZOOM = 70;
/** In the base view the wheel zooms out this far, to see all of Last Light with its land. Metres. */
export const BASE_MAX_ZOOM = 160;
/** The base view looks at a point no farther than this off Last Light's land. Metres. */
export const BASE_PAN_MARGIN = 12;
/** The camera's vertical field of view, degrees. */
const FOV = 55;

/** What `panBy` needs to know about the view: where the camera sits round its target, its tilt and zoom, and the viewport's height in pixels. */
export interface PanView {
  readonly around: number;
  readonly pitch: number;
  readonly distance: number;
  readonly height: number;
}

/**
 * Grab-style panning (base-building 3.5): the view moves against a drag of (dx, dy) pixels by the
 * ground the pointer covered, so the ground under the pointer follows it. `pan` is the offset from
 * `base`, the point the view would look at unpanned. `area` keeps the point looked at over the land
 * (discs already grown by the margin): a pan that would leave it is pulled back to the nearest edge.
 */
export function panBy(pan: { readonly x: number; readonly z: number }, dx: number, dy: number, view: PanView, base: { readonly x: number; readonly z: number }, area: readonly Disc[] | null): { x: number; z: number } {
  const across = (2 * view.distance * Math.tan((FOV * Math.PI) / 360)) / Math.max(1, view.height);
  // Down the screen a pixel covers more ground the flatter the view.
  const along = across / Math.max(0.2, Math.sin(view.pitch));
  // The camera looks along (−sin a, −cos a); the screen's right is (cos a, −sin a).
  const rightX = Math.cos(view.around);
  const rightZ = -Math.sin(view.around);
  let x = base.x + pan.x - rightX * dx * across - Math.sin(view.around) * dy * along;
  let z = base.z + pan.z - rightZ * dx * across - Math.cos(view.around) * dy * along;
  if (area && area.length > 0 && !insideDiscs(area, x, z)) ({ x, z } = toLand(x, z, area));
  return { x: x - base.x, z: z - base.z };
}
/** The camera keeps this far above the ground, and its view of the target's chest (this high) this far above any ground between. */
const VIEW_CLEARANCE = 1.5;
const CHEST = 2;
/** The view is checked at points no more than this far apart. Metres. */
const VIEW_STEP = 2;

/**
 * The least height a camera at (cx, cz) may have so that it stands `clearance` above the ground,
 * and the line from (tx, ty, tz) to it stays `clearance` above the ground at check points no more
 * than `step` apart (the last one under the camera). `ground` is the sea or the land, whichever is higher.
 */
export function clearViewHeight(tx: number, ty: number, tz: number, cx: number, cz: number, ground: (x: number, z: number) => number, clearance = VIEW_CLEARANCE, step = VIEW_STEP): number {
  const run = Math.hypot(cx - tx, cz - tz);
  const n = Math.max(1, Math.ceil(run / step));
  let need = ground(cx, cz) + clearance;
  for (let k = 1; k <= n; k++) {
    const f = k / n;
    // The line's height at f is ty + (h - ty) f; it must reach the ground there plus the clearance.
    need = Math.max(need, ty + (ground(tx + (cx - tx) * f, tz + (cz - tz) * f) + clearance - ty) / f);
  }
  return need;
}

/** Follows the ship from behind; drag to orbit, scroll to zoom. Visual only. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private pitch = 0.3;
  private distance = 30;
  private dragging = false;
  /** While true the base view stops turning by itself (choosing a spot to place a defense). */
  hold = false;
  /** The base view's pan from the point it would look at, where it may go, and whether this drag pans. */
  private panX = 0;
  private panZ = 0;
  private panArea: readonly Disc[] | null = null;
  private panning = false;
  /** True once the captain has panned, turned or zoomed this base view: it stops turning by itself. */
  private touched = false;
  /** The last frame's mode and view, which a drag between frames works from. */
  private lastMode: CameraMode = 'intro';
  private lastAround = 0;
  private lastPitch = 0.3;
  private baseX = 0;
  private baseZ = 0;
  private lastDrag = -Infinity;
  private lastX = 0;
  private lastY = 0;
  private clock = 0;
  private placed = false;
  private readonly position = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly cleanup: Array<() => void> = [];

  constructor(element: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.5, 5000);

    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      element.addEventListener(type, handler as EventListener, options);
      this.cleanup.push(() => element.removeEventListener(type, handler as EventListener, options));
    };

    listen('pointerdown', (event) => {
      this.dragging = true;
      // In the base view a left-button or one-finger drag pans; the right button or Shift turns.
      this.panning = this.lastMode === 'base' && !event.shiftKey && (event.button === 0 || event.pointerType === 'touch');
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      element.setPointerCapture(event.pointerId);
    });
    listen('pointermove', (event) => {
      if (!this.dragging) return;
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      if (this.lastMode === 'base' && (dx !== 0 || dy !== 0)) this.touched = true;
      if (this.panning) {
        const view = { around: this.lastAround, pitch: this.lastPitch, distance: this.distance, height: element.clientHeight || 720 };
        const next = panBy({ x: this.panX, z: this.panZ }, dx, dy, view, { x: this.baseX, z: this.baseZ }, this.panArea);
        this.panX = next.x;
        this.panZ = next.z;
      } else {
        this.yaw = wrapAngle(this.yaw - dx * 0.006);
        this.pitch = clamp(this.pitch + dy * 0.004, 0.06, 1.1);
      }
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    const release = () => {
      this.dragging = false;
      this.lastDrag = this.clock;
    };
    listen('pointerup', release);
    listen('pointercancel', release);
    listen(
      'wheel',
      (event) => {
        event.preventDefault();
        const base = this.lastMode === 'base';
        if (base) this.touched = true;
        this.distance = clamp(this.distance * Math.exp(event.deltaY * 0.0012), MIN_ZOOM, base ? BASE_MAX_ZOOM : MAX_ZOOM);
      },
      { passive: false },
    );
    listen('contextmenu', (event) => event.preventDefault());
  }

  get zoom(): number {
    return this.distance;
  }

  /** How far the player has dragged the view round the target's heading, radians. */
  get lookYaw(): number {
    return this.yaw;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Sets the look angle and distance, for example when a battle starts. Clears the base view's pan. */
  setView(pitch: number, distance: number): void {
    this.yaw = 0;
    this.pitch = clamp(pitch, 0.06, 1.3);
    this.distance = clamp(distance, MIN_ZOOM, BASE_MAX_ZOOM);
    this.panX = 0;
    this.panZ = 0;
    this.touched = false;
  }

  /** Where the base view may look: Last Light's land discs grown by `BASE_PAN_MARGIN`, or null for anywhere. */
  setPanArea(area: readonly Disc[] | null): void {
    this.panArea = area;
  }

  /** Jumps straight to the desired view on the next update, instead of gliding there. */
  snap(): void {
    this.placed = false;
  }

  /**
   * Moves the camera. In battles, `focus` is the island: the camera sits behind the ship on
   * the line from the island, so the ship and the island stay in view together.
   */
  update(
    target: CameraTarget,
    dt: number,
    time: number,
    mode: CameraMode,
    surface: (x: number, z: number) => number,
    focus?: { readonly x: number; readonly z: number },
  ): void {
    this.clock = time;
    this.lastMode = mode;
    let yaw: number;
    let pitch: number;
    let distance: number;
    if (mode === 'base') {
      // The base view looks at its target plus the captain's pan, kept over the land.
      this.baseX = target.x;
      this.baseZ = target.z;
      if (this.panArea && (this.panX !== 0 || this.panZ !== 0)) {
        const kept = panBy({ x: this.panX, z: this.panZ }, 0, 0, { around: this.lastAround, pitch: this.lastPitch, distance: this.distance, height: 720 }, target, this.panArea);
        this.panX = kept.x;
        this.panZ = kept.z;
      }
      target = { ...target, x: target.x + this.panX, z: target.z + this.panZ };
    }
    if (mode === 'intro') {
      yaw = time * 0.09 + 2.4;
      pitch = 0.16;
      distance = 34;
    } else if (mode === 'base') {
      // Overlook the island slowly, until the captain pans, turns or zooms it.
      if (!this.dragging && !this.hold && !this.touched && time - this.lastDrag > 4) this.yaw = wrapAngle(this.yaw + dt * 0.05);
      yaw = this.yaw;
      pitch = Math.max(this.pitch, 0.55);
      distance = this.distance;
    } else {
      // Ease back behind the ship after the player lets go, once it is moving.
      if (!this.dragging && time - this.lastDrag > 1.5 && target.speed > 1) {
        this.yaw = wrapAngle(this.yaw * Math.exp(-dt * 0.8));
      }
      yaw = this.yaw;
      pitch = this.pitch;
      distance = this.distance;
    }

    const framing = mode === 'battle' && focus !== undefined;
    const fromFocus = framing ? Math.atan2(target.x - focus.x, target.z - focus.z) : 0;
    const around = (framing ? fromFocus : target.heading + Math.PI) + yaw;
    this.lastAround = around;
    this.lastPitch = pitch;
    const flat = distance * Math.cos(pitch);
    // Someone on land: heights are measured from the ground under them (sea level for a ship).
    const base = target.y ?? 0;
    this.desired.set(
      target.x + Math.sin(around) * flat,
      base + distance * Math.sin(pitch) + 3.5,
      target.z + Math.cos(around) * flat,
    );
    if (framing) {
      // Look a little past the ship toward the island.
      this.desiredLook.set(target.x + (focus.x - target.x) * 0.35, base + 3.5, target.z + (focus.z - target.z) * 0.35);
    } else {
      const ahead = mode === 'chase' ? 8 : 0;
      this.desiredLook.set(
        target.x + Math.sin(target.heading) * ahead,
        base + (mode === 'intro' ? 4.5 : mode === 'base' ? 2 : 3.5),
        target.z + Math.cos(target.heading) * ahead,
      );
    }

    // Never under the land, and never with a hill between the camera and what it follows.
    this.desired.y = Math.max(this.desired.y, clearViewHeight(target.x, base + CHEST, target.z, this.desired.x, this.desired.z, surface));
    if (!this.placed) {
      this.position.copy(this.desired);
      this.look.copy(this.desiredLook);
      this.placed = true;
    } else {
      this.position.lerp(this.desired, 1 - Math.exp(-dt * (mode === 'intro' ? 2 : 5)));
      this.look.lerp(this.desiredLook, 1 - Math.exp(-dt * 8));
    }
    // The same floor for where the camera is now, while it glides: it pops up rather than look through a hill.
    this.position.y = Math.max(this.position.y, surface(this.position.x, this.position.z) + 1.6, clearViewHeight(target.x, base + CHEST, target.z, this.position.x, this.position.z, surface));
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.look);
  }

  dispose(): void {
    for (const remove of this.cleanup) remove();
  }
}
