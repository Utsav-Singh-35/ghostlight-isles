/**
 * Pumpkins (pumpkins spec): one jack-o'-lantern model, where Last Light's jack-o'-lanterns stand,
 * and how each kind of shot is drawn, so Cannon Towers fire pumpkins. Drawn only: nothing here
 * touches the simulation, so rules, rewards and replays don't change.
 */
import * as THREE from 'three';
import { BLOOD_MOON, CITADEL, HOME_LANDMARKS } from '../sim/balance';
import { bloodMoonAt } from '../sim/bloodMoon';
import { citadelPieces, citadelStands } from '../sim/citadel';
import { MeshBuilder, placed, type Vec3 } from './meshBuilder';
import { PALETTE } from './palette';

/** The pumpkins' numbers. They change only what is drawn, so they live here, not in balance.ts. Metres. */
export const PUMPKINS = {
  /** Round the lighthouse: between its 3 m base and the captain's `CAPTAIN.keepRadius`. */
  ringRadius: 3.75,
  ringCount: 6,
  /** The barracks yard's half-width and wall-top height above its base (garrisons.ts). */
  yardHalf: 4.2,
  yardWallTop: 1.53,
  /** Gate pumpkins stand this far in front of the citadel's south wall line, and this far either side of the door. */
  gateOut: 1.45,
  gateSide: 1.2,
  gateSize: 0.45,
  /** Inside the citadel, where the captain never goes: one in each corner of the courtyard, this far out on x and z. */
  courtyard: [4.6, 3.1],
  courtyardSize: 0.75,
  /** A wall-top spot whose surface is steeper than this (the normal's y) is skipped. */
  maxSlope: 0.8,
  /** Body radius of Last Light's pumpkins, on the ground and on walls. */
  groundSize: 0.8,
  wallSize: 0.6,
  /** A Cannon Tower's pumpkin shot: body radius and tumble speed (rad/s); at most `pool` in flight. */
  /** The ectoplasm cauldron, in the barracks yard's own frame: between the gate and the weapon rack. */
  cauldron: [-2.4, -2.6],
  cannonPumpkinSize: 0.55,
  tumble: 9,
  pool: 120,
} as const;

/** Colours: lit pumpkins (in the props' lit material) and glowing ones (unlit, for Last Light and shots). */
const LOOKS = {
  lit: { body: '#E07A1F', stem: '#4A5A2A', face: '#FFD27A', faceShade: 1.25 },
  glowing: { body: '#A84E18', stem: '#3E4A22', face: '#FFD27A', faceShade: 2.2 },
  /** An unlit jack-o'-lantern of the pumpkin clock: the same pumpkin, its face a dull ember. */
  dark: { body: '#7A3A14', stem: '#2E3A1A', face: '#4A1E0A', faceShade: 1 },
} as const;

/** Lobes round a pumpkin, how deep the creases between them cut, and how flat it sits. */
const LOBES = 8;
const CREASE = 0.13;
const SQUASH = 0.74;

/** The body's radius share at angle `a` round it: full on a lobe, `1 - CREASE` in a crease. */
function lobe(a: number): number {
  return 1 - CREASE * (1 - Math.abs(Math.cos((a * LOBES) / 2)));
}

/** The point on a pumpkin of radius 1 facing +Z at sideways `lx` and height `ly` (body units), and the surface's turn there. */
function onSurface(lx: number, ly: number): { z: number; turn: number } {
  const flat = Math.sqrt(Math.max(0, 1 - (ly / SQUASH) ** 2));
  const turn = Math.asin(Math.max(-1, Math.min(1, lx / Math.max(0.2, flat * 0.93))));
  return { z: lobe(turn) * flat * Math.cos(turn), turn };
}

/**
 * Adds a pumpkin to `b`: an eight-lobed, squashed body of radius `size` sitting on (x, y, z), its
 * creases shaded darker, a curved stem with a leaf and a curling vine and, when `carved`, a
 * jack-o'-lantern's face lit from inside on the side `yaw` turns toward (three.js `rotation.y` of +Z):
 * triangle eyes and nose and a grin with teeth.
 */
export function addPumpkin(b: MeshBuilder, x: number, y: number, z: number, size: number, yaw: number, carved: boolean, look: keyof typeof LOOKS = 'lit'): void {
  const colours = LOOKS[look];
  const lift = SQUASH * size;
  const centre = new THREE.Vector3(x, y + lift, z);
  const turn = new THREE.Matrix4().makeRotationY(yaw);
  const at = (v: THREE.Vector3) => v.applyMatrix4(turn).multiplyScalar(size).add(centre);
  // The body, triangle by triangle, so each can take the shade of its lobe: darker deep in a crease.
  const detail = carved ? [16, 10] : [12, 7];
  const sphere = new THREE.SphereGeometry(1, detail[0], detail[1]).toNonIndexed();
  const pos = sphere.getAttribute('position') as THREE.BufferAttribute;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < pos.count; i += 3) {
    let depth = 0;
    for (let k = 0; k < 3; k++) {
      v[k]!.fromBufferAttribute(pos, i + k);
      const a = Math.atan2(v[k]!.x, v[k]!.z);
      const r = lobe(a) * (1 - 0.22 * Math.abs(v[k]!.y) ** 6);
      depth += 1 - lobe(a);
      v[k]!.set(v[k]!.x * r, v[k]!.y * SQUASH * (v[k]!.y > 0.85 ? 0.9 : 1), v[k]!.z * r);
    }
    const shade = 1.05 - (depth / 3 / CREASE) * 0.32;
    const corner = (k: number): Vec3 => at(v[k]!.clone()).toArray() as [number, number, number];
    b.tri(corner(0), corner(1), corner(2), colours.body, shade);
  }
  sphere.dispose();
  // A curved stem in three pieces, a leaf beside it and a curling vine.
  const stemTop = SQUASH * 0.86;
  let sx = 0;
  let sy = stemTop;
  for (let k = 0; k < 3; k++) {
    const piece = new THREE.CylinderGeometry(0.07 - k * 0.012, 0.11 - k * 0.015, 0.16, 6).translate(0, 0.08, 0);
    const lean = 0.25 + k * 0.3;
    const m = new THREE.Matrix4().makeRotationZ(-lean).setPosition(sx, sy, 0);
    b.add(piece, colours.stem, new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(size, size, size)).multiply(turn).multiply(m), 1 - k * 0.08);
    sx += Math.sin(lean) * 0.15;
    sy += Math.cos(lean) * 0.15;
  }
  if (carved) {
    const leaf = new THREE.SphereGeometry(0.16, 5, 3).scale(1.6, 0.18, 1);
    b.add(leaf, '#4F6A2A', new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(size, size, size)).multiply(turn).multiply(new THREE.Matrix4().makeRotationY(2.2).multiply(new THREE.Matrix4().makeRotationZ(0.35)).setPosition(-0.18, stemTop + 0.02, -0.12)), look === 'glowing' ? 0.8 : 1);
    for (let k = 0; k < 6; k++) {
      const a = 0.9 + k * 0.85;
      const r = 0.24 - k * 0.025;
      b.add(new THREE.BoxGeometry(0.035, 0.035, 0.12), '#3E5424', new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(size, size, size)).multiply(turn).multiply(new THREE.Matrix4().makeRotationY(a).setPosition(0.12 + Math.cos(a) * r, stemTop + 0.04 + k * 0.012, Math.sin(a) * r)));
    }
  }
  if (!carved) return;
  // The face, cut into the body: each piece sits on the surface, turned with it, a little proud.
  const piece = (lx: number, ly: number, geometry: THREE.BufferGeometry, roll: number, colour: string, shade: number, proud: number) => {
    const s = onSurface(lx, ly);
    const m = new THREE.Matrix4().makeRotationY(s.turn).multiply(new THREE.Matrix4().makeRotationZ(roll)).setPosition(lx, ly, s.z + proud);
    b.add(geometry, colour, new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(size, size, size)).multiply(turn).multiply(m), shade);
  };
  // A triangle: a three-sided prism along +Z, one point up.
  const triangle = (w: number) => new THREE.CylinderGeometry(w, w, 0.12, 3).rotateX(Math.PI / 2).rotateZ(Math.PI);
  piece(-0.3, 0.16, triangle(0.15), 0, colours.face, colours.faceShade, 0);
  piece(0.3, 0.16, triangle(0.15), 0, colours.face, colours.faceShade, 0);
  piece(0, -0.02, triangle(0.08), 0, colours.face, colours.faceShade, 0);
  // The grin: a curve of glowing blocks, with teeth left standing in it.
  for (let k = -4; k <= 4; k++) {
    const lx = k * 0.095;
    const ly = -0.25 + 0.15 * (lx / 0.4) ** 2;
    piece(lx, ly, new THREE.BoxGeometry(0.1, 0.15 - Math.abs(k) * 0.012, 0.12), 0, colours.face, colours.faceShade, 0);
  }
  for (const [k, up] of [[-2, 1], [1, 1], [-1, -1], [2, -1]] as const) {
    const lx = k * 0.095;
    const ly = -0.25 + 0.15 * (lx / 0.4) ** 2 + up * 0.055;
    piece(lx, ly, new THREE.BoxGeometry(0.07, 0.07, 0.13), 0, colours.body, 1, 0.012);
  }
}
/** One of Last Light's jack-o'-lanterns, in metres from the keep, and what it stands on. */
export interface HomePumpkin {
  readonly x: number;
  readonly z: number;
  /** The way its face looks (three.js `rotation.y` of +Z). */
  readonly yaw: number;
  readonly size: number;
  /** The ground; the barracks yard's wall top; or the top of the citadel's mesh, found by the renderer. */
  readonly on: 'ground' | 'barracks' | 'citadel';
  /** True for the pumpkins that come with the citadel. */
  readonly castle: boolean;
  /** The pumpkin clock's order (0 to 5) for the six round the lighthouse; null for the rest. */
  readonly clock: number | null;
}

const BARRACKS = HOME_LANDMARKS.find((l) => l.name === 'barracks')!;
/** The yard turns its gate (−X) toward the lighthouse, as `islands.ts` draws it. */
const YARD_YAW = Math.atan2(-BARRACKS.z, BARRACKS.x);

/** Where Last Light's jack-o'-lanterns stand at this home level. */
export function lastLightPumpkins(homeLevel: number): HomePumpkin[] {
  const out: HomePumpkin[] = [];
  for (let k = 0; k < PUMPKINS.ringCount; k++) {
    const a = ((k + 0.25) / PUMPKINS.ringCount) * Math.PI * 2;
    out.push({ x: Math.sin(a) * PUMPKINS.ringRadius, z: Math.cos(a) * PUMPKINS.ringRadius, yaw: a, size: PUMPKINS.groundSize, on: 'ground', castle: false, clock: k });
  }
  const h = PUMPKINS.yardHalf;
  const c = Math.cos(YARD_YAW);
  const s = Math.sin(YARD_YAW);
  // Along the yard's walls, clear of its corner posts: the back wall, both sides, and the gate posts.
  for (const [lx, lz] of [[h, 0], [h, h * 0.62], [h, -h * 0.62], [0, h], [0, -h], [-h, 1.05], [-h, -1.05]] as const) {
    // three.js rotation.y maps (x, z) to (x cos + z sin, −x sin + z cos).
    const dx = lx * c + lz * s;
    const dz = -lx * s + lz * c;
    out.push({ x: BARRACKS.x + dx, z: BARRACKS.z + dz, yaw: Math.atan2(dx, dz), size: PUMPKINS.wallSize, on: 'barracks', castle: false, clock: null });
  }
  if (citadelStands(homeLevel)) {
    for (const side of [-1, 1]) out.push({ x: side * PUMPKINS.gateSide, z: CITADEL.halfDepth + PUMPKINS.gateOut, yaw: 0, size: PUMPKINS.gateSize, on: 'ground', castle: true, clock: null });
    const [cx, cz] = PUMPKINS.courtyard;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) {
      out.push({ x: sx * cx, z: sz * cz, yaw: Math.atan2(sx * cx, sz * cz), size: PUMPKINS.courtyardSize, on: 'ground', castle: true, clock: null });
    }
    for (const p of citadelPieces()) if (p.kind === 'wall') out.push({ x: p.x, z: p.z, yaw: p.yaw, size: PUMPKINS.wallSize, on: 'citadel', castle: true, clock: null });
  }
  return out;
}

/** The ectoplasm cauldron's fill (pumpkins 5): the share of the store that is full, in whole tenths. */
export function cauldronFill(ectoplasm: number, cap: number): number {
  if (Number.isNaN(ectoplasm) || !(cap > 0) || ectoplasm <= 0) return 0;
  if (ectoplasm >= cap) return 1;
  return Math.floor((10 * ectoplasm) / cap) / 10;
}

/** Where the cauldron stands, in metres from the keep, and the way it faces. */
export function cauldronSpot(): { x: number; z: number; yaw: number } {
  const [lx, lz] = PUMPKINS.cauldron;
  const c = Math.cos(YARD_YAW);
  const s = Math.sin(YARD_YAW);
  return { x: BARRACKS.x + lx * c + lz * s, z: BARRACKS.z - lx * s + lz * c, yaw: YARD_YAW };
}

/** A witch's cauldron on (x, y, z): an iron pot on three legs over embers, ectoplasm glowing in it up to `fill` (0 to 1). */
export function addCauldron(b: MeshBuilder, x: number, y: number, z: number, fill: number): void {
  const iron = '#1E1E24';
  const legs = 0.25;
  const depth = 0.9;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    b.add(new THREE.BoxGeometry(0.1, legs + 0.1, 0.1), iron, placed([x + Math.sin(a) * 0.45, y + legs / 2, z + Math.cos(a) * 0.45]));
    b.add(new THREE.BoxGeometry(0.16, 0.08, 0.1), '#FF6A1A', placed([x + Math.sin(a + 1) * 0.2, y + 0.04, z + Math.cos(a + 1) * 0.2], [0, a, 0]), 1.6);
  }
  b.add(new THREE.CylinderGeometry(0.75, 0.55, depth, 10), iron, placed([x, y + legs + depth / 2, z]));
  b.add(new THREE.CylinderGeometry(0.82, 0.82, 0.08, 10), '#2C2C34', placed([x, y + legs + depth, z]));
  if (!(fill > 0)) return;
  const f = Math.min(1, fill);
  const level = y + legs + 0.1 + f * (depth - 0.14);
  const radius = 0.55 + 0.2 * ((level - y - legs) / depth) - 0.02;
  b.add(new THREE.CylinderGeometry(radius, radius, 0.04, 10), PALETTE.spectral, placed([x, level, z]), 1.8);
  for (const [dx, dz] of [[0.2, 0.1], [-0.25, -0.05], [0.02, -0.3]] as const) {
    b.add(new THREE.SphereGeometry(0.07, 6, 4), PALETTE.spectral, placed([x + dx * radius * 1.6, level + 0.04, z + dz * radius * 1.6]), 2.2);
  }
}
const CALM_MS = (BLOOD_MOON.periodSeconds - BLOOD_MOON.durationSeconds) * 1000;

/**
 * The pumpkin clock (pumpkins 4): how many of the six round the lighthouse burn. One more lights
 * each time another sixth of the calm since the last shared Blood Moon has passed (0 to 5), and all
 * six burn while a Blood Moon, shared or summoned, is up.
 */
export function pumpkinClock(now: number, moonUp: boolean): number {
  if (moonUp) return PUMPKINS.ringCount;
  if (!Number.isFinite(now)) return 0;
  const moon = bloodMoonAt(now);
  if (moon.active) return PUMPKINS.ringCount;
  const calm = now - moon.endsAt;
  return Math.max(0, Math.min(PUMPKINS.ringCount - 1, Math.floor((calm / CALM_MS) * PUMPKINS.ringCount)));
}

export type ShotLook = 'pumpkin' | 'glow' | 'barrel' | 'dark';

/** How a shot of this kind is drawn: Cannon Towers' shots as pumpkins, the rest as before. */
export function shotLook(kind: string): ShotLook {
  if (kind === 'tower') return 'pumpkin';
  if (kind === 'barrel') return 'barrel';
  if (kind === 'salt' || kind === 'lantern' || kind === 'bolt' || kind === 'pumpkin' || kind === 'rocket') return 'glow';
  return 'dark';
}

/** A glowing jack-o'-lantern of radius 1 centred on the origin, facing +Z: the Cannon Tower's shot. */
export function cannonPumpkinGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  addPumpkin(b, 0, -0.72, 0, 1, 0, true, 'glowing');
  return b.build();
}
