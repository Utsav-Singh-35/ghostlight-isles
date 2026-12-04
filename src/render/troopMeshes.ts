import * as THREE from 'three';
import { TICK_SECONDS, TROOPS } from '../sim/balance';
import { GHOST_TROOPS, TROOP_TYPES, type Troop, type TroopType } from '../sim/troops';
import { MeshBuilder, placed, type Vec3 } from './meshBuilder';
import { PALETTE } from './palette';

/**
 * The crew and the dead, as low-poly figures facing +Z with their feet at y = 0. Parts drawn in
 * TEAM take the troop's side colour in the shader: blue for yours, red for the enemy's, green for
 * the dead. Every figure glows a little, so it reads at night; each has its own outline, and the
 * marker under its feet is a ring for yours and a diamond for an enemy, so sides never rest on colour alone.
 */

/** Placeholder colour for team-coloured parts; the shader swaps it for the side's colour. */
const TEAM = '#FF00FF';
const SKIN = '#E2B48C';
const LANTERN = '#FFC266';
const IRON = '#4A4A55';
const STEEL = '#C8CED6';
const WOOD = '#8A6440';
const LEATHER = '#7A5634';
const CLOTH = '#E8E2D4';
const BONE = '#EDE4CC';

/** Whose a troop is, for its colours: yours, the enemy's, or the dead's. */
export type Team = 'mine' | 'foe' | 'ghost';

const TEAM_COLORS: Readonly<Record<Team, THREE.Color>> = {
  mine: new THREE.Color(PALETTE.teamMine),
  foe: new THREE.Color(PALETTE.teamFoe),
  ghost: new THREE.Color(PALETTE.spectral),
};

export function teamColor(team: Team): THREE.Color {
  return TEAM_COLORS[team];
}

type B = MeshBuilder;

const BOOT = '#2E2119';
const CUFF = '#5A4030';
const SOLE = '#1A1210';
const HAIR = '#4A3020';

/**
 * Legs in the captain's style: tapered trousers over tall boots with a folded cuff, a rounded toe
 * and a sole, joined at the hips. `bare` keeps plain legs and feet, for the drowned.
 */
function legs(b: B, color: string, spread = 0.14, height = 0.8, width = 0.16, bare = false): void {
  if (bare) {
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(width, height, width * 1.2), color, placed([s * spread, height / 2, 0]));
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(width * 1.15, 0.12, width * 1.8), '#3A2A20', placed([s * spread, 0.06, 0.04]));
    return;
  }
  const boot = height * 0.34;
  for (const s of [-1, 1]) {
    const x = s * spread;
    b.add(new THREE.CylinderGeometry(width * 0.66, width * 0.5, height - boot + 0.04, 7), color, placed([x, (height + boot) / 2 - 0.02, 0]));
    b.add(new THREE.CylinderGeometry(width * 0.6, width * 0.58, boot, 7), BOOT, placed([x, boot / 2, 0]));
    b.add(new THREE.CylinderGeometry(width * 0.74, width * 0.68, height * 0.09, 7), CUFF, placed([x, boot, 0]));
    b.add(new THREE.SphereGeometry(width * 0.6, 7, 5), BOOT, placed([x, width * 0.33, width * 0.5], [0, 0, 0], [1, 0.55, 1.5]));
    b.add(new THREE.BoxGeometry(width * 1.2, 0.04, width * 1.9), SOLE, placed([x, 0.02, width * 0.3]));
  }
  b.add(new THREE.BoxGeometry(spread * 2 + width * 1.2, 0.16, width * 1.3), color, placed([0, height - 0.06, 0]));
}

/** A tapered sleeve from the shoulder, a cuff and a round hand. */
function arm(b: B, side: number, y: number, x: number, color: string, out = 0.35, forward = 0, length = 0.62): void {
  const along = placed([side * x, y - length / 2 + 0.08, forward], [forward * -0.8, 0, side * out]);
  b.add(new THREE.CylinderGeometry(0.085, 0.065, length, 6), color, along);
  b.add(new THREE.SphereGeometry(0.085, 6, 4), color, along.clone().multiply(new THREE.Matrix4().makeTranslation(0, length / 2, 0)));
  b.add(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 6), color === SKIN ? LEATHER : CLOTH, along.clone().multiply(new THREE.Matrix4().makeTranslation(0, -length / 2 + 0.06, 0)));
  b.add(new THREE.SphereGeometry(0.085, 6, 5), SKIN, placed([side * (x + Math.sin(out) * length * 0.9), y - Math.cos(out) * length * 0.95 + 0.08, forward]));
}

/**
 * A head with a face: round eyes, brows, a nose and ears, all inside the old head's size so every
 * hat still fits. `eyes: false` leaves the eyes to the troop (the Brute's patch and lantern eye).
 */
function head(b: B, y: number, r = 0.2, color: string = SKIN, eyes = true): void {
  b.add(new THREE.SphereGeometry(r, 8, 7), color, placed([0, y, 0], [0, 0, 0], [1, 1.08, 1]));
  if (eyes) {
    for (const s of [-1, 1]) {
      if (color === SKIN) b.add(new THREE.SphereGeometry(r * 0.17, 5, 4), '#F2EEE6', placed([s * r * 0.36, y + r * 0.1, r * 0.84], [0, 0, 0], [1, 1, 0.6]));
      b.add(new THREE.SphereGeometry(r * 0.1, 5, 4), '#1A1414', placed([s * r * 0.36, y + r * 0.1, r * 0.94]));
    }
  }
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(r * 0.36, r * 0.09, r * 0.1), HAIR, placed([s * r * 0.36, y + r * 0.32, r * 0.88], [0, 0, s * -0.18]));
    b.add(new THREE.SphereGeometry(r * 0.2, 5, 4), color, placed([s * r * 0.98, y + r * 0.02, -r * 0.05], [0, 0, 0], [0.5, 1, 0.8]));
  }
  b.add(new THREE.ConeGeometry(r * 0.13, r * 0.32, 4), color, placed([0, y - r * 0.08, r * 1.02], [Math.PI / 2, 0, 0]));
}

/** A full beard and moustache, under the head of radius `r` at height `y`. */
function beard(b: B, y: number, r: number, color: string): void {
  b.add(new THREE.SphereGeometry(r * 0.72, 7, 5), color, placed([0, y - r * 0.62, r * 0.42], [0.3, 0, 0], [1, 0.9, 0.62]));
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(r * 0.42, r * 0.12, r * 0.12), color, placed([s * r * 0.2, y - r * 0.3, r * 0.96], [0, 0, s * 0.25]));
}
function lantern(b: B, x: number, y: number, z: number, size = 0.13): void {
  b.add(new THREE.BoxGeometry(size, size * 1.3, size), LANTERN, placed([x, y, z]), 1.8);
  b.add(new THREE.BoxGeometry(size * 1.2, 0.03, size * 1.2), IRON, placed([x, y + size * 0.7, z]));
}

/** A team-coloured sash across the chest, worn by every living troop. */
function sash(b: B, y: number, width: number, depth: number): void {
  b.add(new THREE.BoxGeometry(width * 1.04, 0.12, depth * 1.06), TEAM, placed([0, y, 0], [0, 0, 0.55]));
}

/** Short and stocky, sleeves rolled, a mallet in hand and a plank on his back. */
function deckhand(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#4A4A58', 0.15, 0.6, 0.18);
  b.add(new THREE.CylinderGeometry(0.3, 0.27, 0.64, 9), TEAM, placed([0, 0.92, 0], [0, 0, 0], [1, 1, 0.66]));
  b.add(new THREE.SphereGeometry(0.3, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), TEAM, placed([0, 1.24, 0], [0, 0, 0], [1, 0.4, 0.66]));
  b.add(new THREE.CylinderGeometry(0.29, 0.29, 0.12, 9), LEATHER, placed([0, 0.64, 0], [0, 0, 0], [1, 1, 0.7]));
  b.add(new THREE.BoxGeometry(0.1, 0.09, 0.03), LANTERN, placed([0, 0.64, 0.21]), 1.5);
  head(b, 1.44, 0.23);
  beard(b, 1.44, 0.23, '#6A4428');
  b.add(new THREE.CylinderGeometry(0.24, 0.25, 0.12, 8), CLOTH, placed([0, 1.6, 0]));
  arm(b, -1, 1.18, 0.37, SKIN, 0.25);
  b.add(new THREE.BoxGeometry(0.18, 1.3, 0.06), '#C49A62', placed([0, 1.0, -0.26], [0, 0, 0.5]));
  lantern(b, -0.32, 0.62, 0.22, 0.12);
  return b.build();
}

/** Lean, team bandana and striped shirt, cutlass held high, bare feet. */
function buccaneer(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#3A4258', 0.12, 0.82, 0.14);
  for (let i = 0; i < 4; i++) b.add(new THREE.CylinderGeometry(0.22 + i * 0.008, 0.21 + i * 0.008, 0.14, 9), i % 2 ? CLOTH : TEAM, placed([0, 0.92 + i * 0.14, 0], [0, 0, 0], [1, 1, 0.62]));
  b.add(new THREE.SphereGeometry(0.245, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), TEAM, placed([0, 1.33, 0], [0, 0, 0], [1, 0.4, 0.62]));
  b.add(new THREE.CylinderGeometry(0.235, 0.235, 0.08, 9), LEATHER, placed([0, 0.86, 0], [0, 0, 0], [1, 1, 0.66]));
  b.add(new THREE.BoxGeometry(0.1, 0.1, 0.04), LANTERN, placed([0, 0.86, 0.15]), 1.5);
  head(b, 1.62, 0.2);
  b.add(new THREE.SphereGeometry(0.215, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), TEAM, placed([0, 1.66, 0]));
  b.add(new THREE.BoxGeometry(0.06, 0.06, 0.3), TEAM, placed([0, 1.63, -0.3], [0.5, 0, 0]));
  arm(b, -1, 1.42, 0.27, SKIN, 0.3);
  return b.build();
}

/** Wide and hunched behind a round shield made from a ship's wheel, painted in the team colour. */
function shieldbearer(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#4E4A44', 0.2, 0.7, 0.2);
  b.add(new THREE.BoxGeometry(0.8, 0.74, 0.52), '#8A6A4C', placed([0, 1.06, 0], [0.18, 0, 0]));
  sash(b, 1.08, 0.8, 0.52);
  head(b, 1.6, 0.22);
  b.add(new THREE.SphereGeometry(0.26, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), STEEL, placed([0, 1.64, 0]), 0.85);
  b.add(new THREE.BoxGeometry(0.06, 0.22, 0.12), STEEL, placed([0, 1.55, 0.25]), 0.85);
  b.add(new THREE.ConeGeometry(0.06, 0.25, 4), TEAM, placed([0, 1.98, 0]));
  // The wheel: rim, painted face, spokes and a lantern boss, held in front.
  b.add(new THREE.TorusGeometry(0.58, 0.07, 5, 14), WOOD, placed([0, 1.0, 0.5]));
  b.add(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 14), TEAM, placed([0, 1.0, 0.47], [Math.PI / 2, 0, 0]));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.add(new THREE.BoxGeometry(0.07, 0.32, 0.07), WOOD, placed([Math.sin(a) * 0.72, 1.0 + Math.cos(a) * 0.72, 0.5], [0, 0, -a]));
  }
  b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8), LANTERN, placed([0, 1.0, 0.52], [Math.PI / 2, 0, 0]), 1.5);
  return b.build();
}

/** Tall and thin in a long team-coloured coat; a hooded lantern on a pole, and a curved bow. */
function archer(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#3A3C34', 0.1, 0.9, 0.12);
  b.add(new THREE.CylinderGeometry(0.2, 0.33, 1.0, 7), TEAM, placed([0, 1.1, 0]));
  b.add(new THREE.BoxGeometry(0.42, 0.08, 0.3), LEATHER, placed([0, 1.05, 0]));
  head(b, 1.78, 0.17);
  b.add(new THREE.ConeGeometry(0.25, 0.42, 7), '#3E4A3A', placed([0, 1.9, -0.03]));
  arm(b, -1, 1.55, 0.22, TEAM, 0.15, 0.25);
  for (let k = 0; k < 7; k++) {
    const a = -0.9 + (k / 6) * 1.8;
    b.add(new THREE.BoxGeometry(0.06, 0.26, 0.06), WOOD, placed([-0.3 + Math.cos(a) * 0.08, 1.35 + Math.sin(a) * 0.7, 0.42 + Math.cos(a) * 0.12], [0, 0, a]));
  }
  b.add(new THREE.BoxGeometry(0.02, 1.3, 0.02), BONE, placed([-0.36, 1.35, 0.36]));
  // A quiver of lantern-tipped arrows.
  b.add(new THREE.CylinderGeometry(0.1, 0.08, 0.6, 6), LEATHER, placed([-0.12, 1.5, -0.22], [0.2, 0, 0.2]));
  for (const dx of [-0.05, 0.03, 0.1]) b.add(new THREE.BoxGeometry(0.04, 0.12, 0.04), LANTERN, placed([-0.18 + dx, 1.86, -0.28]), 1.5);
  b.add(new THREE.BoxGeometry(0.05, 1.5, 0.05), WOOD, placed([0.18, 1.7, -0.2], [0.25, 0, -0.2]));
  lantern(b, 0.34, 2.42, -0.38, 0.17);
  return b.build();
}

/** A small kid in a team-coloured shirt under a huge keg, its fuse sparking. */
function powderMonkey(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#5A4A3A', 0.1, 0.5, 0.12);
  b.add(new THREE.CylinderGeometry(0.19, 0.2, 0.42, 9), TEAM, placed([0, 0.7, 0], [0, 0, 0], [1, 1, 0.7]));
  b.add(new THREE.CylinderGeometry(0.205, 0.205, 0.06, 9), LEATHER, placed([0, 0.52, 0], [0, 0, 0], [1, 1, 0.74]));
  head(b, 1.04, 0.18);
  b.add(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 8), LEATHER, placed([0, 1.18, 0]));
  arm(b, -1, 1.02, 0.22, SKIN, -2.6);
  arm(b, 1, 1.02, 0.22, SKIN, 2.6);
  b.add(new THREE.CylinderGeometry(0.34, 0.34, 0.6, 9), '#7A5634', placed([0, 1.52, 0], [0, 0, Math.PI / 2]));
  for (const x of [-0.22, 0.22]) b.add(new THREE.CylinderGeometry(0.36, 0.36, 0.07, 9), IRON, placed([x, 1.52, 0], [0, 0, Math.PI / 2]));
  b.add(new THREE.BoxGeometry(0.2, 0.2, 0.02), BONE, placed([0, 1.52, 0.35]));
  b.add(new THREE.BoxGeometry(0.03, 0.3, 0.03), '#2A2020', placed([0.1, 1.95, 0], [0, 0, 0.5]));
  b.add(new THREE.OctahedronGeometry(0.1, 0), LANTERN, placed([0.2, 2.1, 0]), 2);
  return b.build();
}

/** Huge and broad, a team-coloured vest under chains, swinging a ship's anchor; one eye a glowing lantern. */
function brute(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#4A4038', 0.3, 0.95, 0.3);
  b.add(new THREE.BoxGeometry(1.2, 1.0, 0.72), SKIN, placed([0, 1.45, 0]));
  b.add(new THREE.BoxGeometry(1.24, 0.75, 0.76), TEAM, placed([0, 1.35, 0]));
  b.add(new THREE.BoxGeometry(1.0, 0.3, 0.6), SKIN, placed([0, 2.05, 0]));
  head(b, 2.4, 0.27, SKIN, false);
  beard(b, 2.4, 0.27, '#3A2418');
  b.add(new THREE.BoxGeometry(0.14, 0.09, 0.04), '#141414', placed([-0.1, 2.46, 0.27]));
  b.add(new THREE.SphereGeometry(0.07, 6, 5), LANTERN, placed([0.1, 2.46, 0.26]), 2);
  for (let k = 0; k < 7; k++) b.add(new THREE.TorusGeometry(0.07, 0.03, 4, 6), STEEL, placed([-0.5 + k * 0.17, 1.2 + k * 0.12, 0.39], [0, Math.PI / 2, 0]), 0.8);
  b.add(new THREE.BoxGeometry(0.28, 0.9, 0.28), SKIN, placed([-0.76, 1.6, 0.05], [0, 0, -0.3]));
  return b.build();
}

/** A team-coloured dress under a stained apron, a bone saw on her belt, and an amber lantern held up. */
function surgeon(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#3E3A40', 0.11, 0.82, 0.13);
  b.add(new THREE.CylinderGeometry(0.22, 0.34, 0.9, 7), TEAM, placed([0, 1.1, 0]));
  b.add(new THREE.BoxGeometry(0.46, 1.0, 0.04), CLOTH, placed([0, 1.0, 0.2]));
  for (const [x, y] of [[-0.1, 0.8], [0.12, 1.1], [0, 0.6]] as const) b.add(new THREE.BoxGeometry(0.1, 0.08, 0.02), '#9A2E2A', placed([x, y, 0.23]));
  // A white cross on the apron: the healer, at a glance.
  b.add(new THREE.BoxGeometry(0.2, 0.06, 0.02), '#FFFFFF', placed([0, 1.3, 0.23]), 1.3);
  b.add(new THREE.BoxGeometry(0.06, 0.2, 0.02), '#FFFFFF', placed([0, 1.3, 0.23]), 1.3);
  head(b, 1.78, 0.19);
  b.add(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 8), '#3A3A3A', placed([0, 1.95, 0]));
  arm(b, -1, 1.5, 0.27, TEAM, 0.3);
  b.add(new THREE.BoxGeometry(0.3, 0.24, 0.16), LEATHER, placed([-0.34, 0.95, -0.05]));
  b.add(new THREE.BoxGeometry(0.04, 0.32, 0.1), BONE, placed([0.28, 0.9, 0.14], [0, 0, 0.2]));
  return b.build();
}

/** A skeleton with a rusted sword, jaw hanging open, ghost fire in its eyes. */
function rattler(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.08, 0.82, 0.08), BONE, placed([s * 0.12, 0.41, 0]));
  b.add(new THREE.BoxGeometry(0.38, 0.1, 0.16), BONE, placed([0, 0.86, 0]));
  b.add(new THREE.BoxGeometry(0.07, 0.6, 0.07), BONE, placed([0, 1.15, 0]));
  for (let r = 0; r < 4; r++) b.add(new THREE.BoxGeometry(0.38 - r * 0.04, 0.045, 0.22), BONE, placed([0, 1.05 + r * 0.11, 0.02]));
  b.add(new THREE.SphereGeometry(0.2, 8, 6), BONE, placed([0, 1.62, 0.02]));
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.065, 5, 4), TEAM, placed([s * 0.075, 1.64, 0.17]));
  b.add(new THREE.BoxGeometry(0.2, 0.07, 0.14), BONE, placed([0, 1.42, 0.1], [0.4, 0, 0]));
  b.add(new THREE.BoxGeometry(0.07, 0.6, 0.07), BONE, placed([-0.24, 1.2, 0.05], [0, 0, -0.3]));
  // A tattered sash of ghost light.
  b.add(new THREE.BoxGeometry(0.4, 0.08, 0.24), TEAM, placed([0, 0.95, 0], [0, 0, 0.5]));
  return b.build();
}

/** Bloated and dripping, wrapped in seaweed, reaching out with glowing hands. */
function grabber(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  legs(b, '#6A8A7A', 0.17, 0.62, 0.2, true);
  b.add(new THREE.SphereGeometry(0.46, 8, 7), '#8AAA98', placed([0, 1.05, 0], [0, 0, 0], [1, 1.1, 0.9]));
  for (let k = 0; k < 5; k++) b.add(new THREE.TorusGeometry(0.44, 0.045, 4, 10), '#4A6A40', placed([0, 0.8 + k * 0.12, 0], [Math.PI / 2 + k * 0.2, 0, k * 0.4]));
  head(b, 1.6, 0.21, '#9ABAA8');
  for (let k = 0; k < 4; k++) b.add(new THREE.BoxGeometry(0.04, 0.4, 0.04), '#4A6A40', placed([-0.3 + k * 0.2, 0.55, 0.3]));
  return b.build();
}

/** A floating hooded shape with no legs, drawing a bow of ghost light. */
function wraithArcher(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  b.add(new THREE.ConeGeometry(0.42, 1.5, 7, 1, true), '#5A8A78', placed([0, 1.05, 0], [Math.PI, 0, 0]));
  b.add(new THREE.CylinderGeometry(0.16, 0.36, 0.7, 7), '#5A8A78', placed([0, 1.6, 0]));
  b.add(new THREE.ConeGeometry(0.27, 0.5, 7), '#3E6A5A', placed([0, 2.12, -0.03]));
  b.add(new THREE.SphereGeometry(0.15, 6, 5), '#0A120E', placed([0, 1.98, 0.07]));
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.04, 4, 3), TEAM, placed([s * 0.05, 2.0, 0.19]));
  for (let k = 0; k < 7; k++) {
    const a = -0.9 + (k / 6) * 1.8;
    b.add(new THREE.BoxGeometry(0.06, 0.24, 0.06), TEAM, placed([-0.3 + Math.cos(a) * 0.08, 1.6 + Math.sin(a) * 0.62, 0.42]));
  }
  return b.build();
}

/** A giant skeleton carrying its own skull like a lantern. */
function bosun(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.15, 1.3, 0.15), BONE, placed([s * 0.26, 0.65, 0]));
  b.add(new THREE.BoxGeometry(0.7, 0.16, 0.3), BONE, placed([0, 1.36, 0]));
  b.add(new THREE.BoxGeometry(0.11, 1.0, 0.11), BONE, placed([0, 1.85, 0]));
  for (let r = 0; r < 5; r++) b.add(new THREE.BoxGeometry(0.8 - r * 0.07, 0.08, 0.4), BONE, placed([0, 1.55 + r * 0.16, 0.03]));
  b.add(new THREE.BoxGeometry(1.0, 0.15, 0.3), BONE, placed([0, 2.4, 0]));
  // A cape of ghost light where the head should be.
  b.add(new THREE.BoxGeometry(1.0, 1.1, 0.06), TEAM, placed([0, 1.95, -0.22], [0.15, 0, 0]));
  b.add(new THREE.BoxGeometry(0.13, 1.0, 0.13), BONE, placed([-0.62, 1.95, 0.1], [0, 0, 0.15]));
  b.add(new THREE.SphereGeometry(0.27, 8, 6), BONE, placed([-0.72, 1.3, 0.2]));
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.085, 5, 4), TEAM, placed([-0.72 + s * 0.1, 1.33, 0.43]));
  return b.build();
}

/** A skeletal hound: four bone legs, a spine, hanging ribs, a long skull with ghost fire for eyes, a curled tail. */
function hound(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (const [x, z] of [[-0.17, 0.4], [0.17, 0.4], [-0.17, -0.42], [0.17, -0.42]] as const) b.add(new THREE.BoxGeometry(0.07, 0.64, 0.07), BONE, placed([x, 0.32, z]));
  for (let k = 0; k < 6; k++) b.add(new THREE.BoxGeometry(0.1, 0.1, 0.13), BONE, placed([0, 0.72 + Math.sin(k * 0.7) * 0.03, -0.5 + k * 0.19]));
  for (let k = 0; k < 4; k++) b.add(new THREE.TorusGeometry(0.19, 0.025, 4, 10, Math.PI), BONE, placed([0, 0.7, -0.14 + k * 0.12], [0, 0, Math.PI]));
  b.add(new THREE.BoxGeometry(0.22, 0.2, 0.36), BONE, placed([0, 0.88, 0.66]));
  b.add(new THREE.BoxGeometry(0.16, 0.06, 0.28), BONE, placed([0, 0.74, 0.72], [0.28, 0, 0]));
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.045, 5, 4), TEAM, placed([s * 0.07, 0.92, 0.84]));
    b.add(new THREE.ConeGeometry(0.05, 0.18, 4), BONE, placed([s * 0.08, 1.04, 0.55]));
  }
  for (let k = 0; k < 4; k++) b.add(new THREE.BoxGeometry(0.06, 0.06, 0.1), BONE, placed([0, 0.78 + k * 0.07, -0.62 - k * 0.07]));
  // A collar of ghost light.
  b.add(new THREE.TorusGeometry(0.13, 0.03, 4, 10), TEAM, placed([0, 0.82, 0.48]));
  return b.build();
}

/** A woman of mist floating off the ground: a torn gown, hair streaming back, one arm reaching out, her mouth open in a wail. */
function banshee(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const mist = '#8FB8AA';
  b.add(new THREE.ConeGeometry(0.46, 1.3, 9, 1, true), mist, placed([0, 0.88, 0], [Math.PI, 0, 0]));
  b.add(new THREE.CylinderGeometry(0.16, 0.3, 0.62, 8), mist, placed([0, 1.55, 0]));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    b.add(new THREE.BoxGeometry(0.06, 0.42, 0.04), TEAM, placed([Math.sin(a) * 0.12, 0.3, Math.cos(a) * 0.12], [0.25, a, 0]));
  }
  b.add(new THREE.SphereGeometry(0.17, 8, 6), '#C8D8D0', placed([0, 2.0, 0.02]));
  for (let k = 0; k < 5; k++) b.add(new THREE.BoxGeometry(0.06, 0.72, 0.05), '#DDE8E2', placed([-0.12 + k * 0.06, 1.78, -0.15], [-0.38, 0, 0]));
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.035, 5, 4), TEAM, placed([s * 0.06, 2.03, 0.15]));
  b.add(new THREE.SphereGeometry(0.06, 6, 5), '#0A120E', placed([0, 1.92, 0.15], [0, 0, 0], [1, 1.5, 0.6]));
  b.add(new THREE.BoxGeometry(0.07, 0.62, 0.07), mist, placed([-0.3, 1.6, 0.2], [-1.0, 0, 0.5]));
  return b.build();
}

/**
 * The bones inside a ghost that isn't a skeleton already, shown glowing through its body while it
 * fights (landing-parties 10.1). White, so each instance takes its glow colour; the eye holes are black,
 * which adds no light.
 */
function hiddenSkeleton(height: number, legs: boolean): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const s = height / 1.7;
  const W = '#FFFFFF';
  if (legs) for (const x of [-0.12, 0.12]) b.add(new THREE.BoxGeometry(0.06, 0.8 * s, 0.06), W, placed([x, 0.42 * s, 0]));
  b.add(new THREE.BoxGeometry(0.34, 0.08, 0.12), W, placed([0, 0.86 * s, 0]));
  b.add(new THREE.BoxGeometry(0.05, 0.62 * s, 0.05), W, placed([0, 1.15 * s, 0]));
  for (let r = 0; r < 4; r++) b.add(new THREE.BoxGeometry(0.36 - r * 0.04, 0.035, 0.18), W, placed([0, (1.05 + r * 0.1) * s, 0.02]));
  for (const x of [-1, 1]) b.add(new THREE.BoxGeometry(0.05, 0.55 * s, 0.05), W, placed([x * 0.22, 1.2 * s, 0.04], [0, 0, x * 0.25]));
  b.add(new THREE.SphereGeometry(0.15, 7, 5), W, placed([0, 1.62 * s, 0.02]));
  for (const x of [-1, 1]) b.add(new THREE.SphereGeometry(0.045, 4, 3), '#000000', placed([x * 0.055, 1.64 * s, 0.13]));
  return b.build();
}

/** Ghosts whose bones show while they attack, and how tall the bones are. Skeletons already flare instead. */
const HIDDEN_BONES: Partial<Record<TroopType, () => THREE.BufferGeometry>> = {
  grabber: () => hiddenSkeleton(1.6, true),
  wraithArcher: () => hiddenSkeleton(2.0, false),
  banshee: () => hiddenSkeleton(2.0, false),
};
const BONY: ReadonlySet<TroopType> = new Set<TroopType>(['rattler', 'bosun', 'hound']);

// ---- Weapon arms: drawn apart from the body so they can wind up and strike ------------

/**
 * How a weapon arm moves, as angles about the shoulder's left-right axis: 0 points the arm
 * straight up, π/2 straight ahead, π straight down. `rest` is the guard, `windup` the top of the
 * back-swing, `strike` the blow. `roll` tips a slash across the body.
 */
interface Swing {
  readonly rest: number;
  readonly windup: number;
  readonly strike: number;
  readonly roll: number;
  /** Archers pull the string back this far, metres, instead of swinging. */
  readonly draw: number;
}

interface WeaponArm {
  readonly geometry: THREE.BufferGeometry;
  /** The shoulder, in the body model's space. */
  readonly pivot: Vec3;
  readonly swing: Swing;
}

/** An arm along +Y from the shoulder, with a hand at its end. */
function upperArm(w: B, color: string, length: number, width = 0.14): void {
  // Bone arms keep the skeletons' own shape.
  if (color === BONE) {
    w.add(new THREE.BoxGeometry(width, length, width), color, placed([0, length / 2, 0]));
    w.add(new THREE.SphereGeometry(width * 0.6, 5, 4), SKIN, placed([0, length, 0]));
    return;
  }
  // A tapered sleeve with a rounded shoulder, a cuff at the wrist and a round hand.
  w.add(new THREE.CylinderGeometry(width * 0.46, width * 0.6, length, 6), color, placed([0, length / 2, 0]));
  w.add(new THREE.SphereGeometry(width * 0.6, 6, 4), color, placed([0, 0, 0]));
  w.add(new THREE.CylinderGeometry(width * 0.56, width * 0.56, 0.06, 6), color === SKIN ? LEATHER : CLOTH, placed([0, length * 0.86, 0]));
  w.add(new THREE.SphereGeometry(width * 0.62, 6, 5), SKIN, placed([0, length, 0]));
}

const SLASH: Swing = { rest: 0.9, windup: -0.6, strike: 2.3, roll: 0.7, draw: 0 };
const CHOP: Swing = { rest: 1.4, windup: -0.5, strike: 2.2, roll: 0.15, draw: 0 };
const SMASH: Swing = { rest: 2.6, windup: -0.35, strike: 2.0, roll: 0, draw: 0 };
const REACH: Swing = { rest: 1.45, windup: 0.9, strike: 1.95, roll: 0, draw: 0 };
const DRAW: Swing = { rest: 1.5, windup: 1.55, strike: 1.45, roll: 0, draw: 0.32 };
const LIFT: Swing = { rest: 0.35, windup: 0.35, strike: -0.1, roll: 0, draw: 0 };

const ARMS: Partial<Record<TroopType, () => WeaponArm>> = {
  deckhand: () => {
    const w = new MeshBuilder();
    upperArm(w, SKIN, 0.5);
    w.add(new THREE.BoxGeometry(0.07, 0.6, 0.07), WOOD, placed([0, 0.8, 0]));
    w.add(new THREE.BoxGeometry(0.28, 0.2, 0.2), STEEL, placed([0, 1.12, 0]), 0.9);
    return { geometry: w.build(), pivot: [0.38, 1.18, 0.05], swing: CHOP };
  },
  buccaneer: () => {
    const w = new MeshBuilder();
    upperArm(w, SKIN, 0.58, 0.13);
    w.add(new THREE.BoxGeometry(0.26, 0.06, 0.16), LANTERN, placed([0, 0.64, 0]));
    w.add(new THREE.BoxGeometry(0.06, 0.95, 0.14), STEEL, placed([0, 1.15, 0.02]), 1.3);
    return { geometry: w.build(), pivot: [0.3, 1.45, 0.05], swing: SLASH };
  },
  shieldbearer: () => {
    const w = new MeshBuilder();
    upperArm(w, '#8A6A4C', 0.5, 0.16);
    w.add(new THREE.BoxGeometry(0.07, 0.65, 0.07), WOOD, placed([0, 0.85, 0]));
    w.add(new THREE.BoxGeometry(0.06, 0.26, 0.34), STEEL, placed([0, 1.1, 0.12]), 1.3);
    return { geometry: w.build(), pivot: [0.46, 1.3, 0.05], swing: CHOP };
  },
  archer: () => {
    const w = new MeshBuilder();
    upperArm(w, TEAM, 0.55, 0.13);
    // The nocked arrow, lantern-tipped.
    w.add(new THREE.BoxGeometry(0.03, 0.75, 0.03), BONE, placed([-0.12, 0.62, 0]));
    w.add(new THREE.BoxGeometry(0.06, 0.1, 0.06), LANTERN, placed([-0.12, 1.0, 0]), 1.6);
    return { geometry: w.build(), pivot: [0.22, 1.55, 0.05], swing: DRAW };
  },
  brute: () => {
    const w = new MeshBuilder();
    upperArm(w, SKIN, 0.85, 0.28);
    // The anchor: shank, stock and flukes, held by the ring.
    w.add(new THREE.BoxGeometry(0.13, 1.5, 0.13), IRON, placed([0, 1.6, 0]));
    w.add(new THREE.BoxGeometry(0.7, 0.11, 0.11), IRON, placed([0, 1.1, 0]));
    w.add(new THREE.TorusGeometry(0.42, 0.08, 5, 10, Math.PI), IRON, placed([0, 2.35, 0]));
    w.add(new THREE.ConeGeometry(0.12, 0.26, 4), IRON, placed([-0.42, 2.25, 0], [0, 0, Math.PI - 0.5]));
    w.add(new THREE.ConeGeometry(0.12, 0.26, 4), IRON, placed([0.42, 2.25, 0], [0, 0, Math.PI + 0.5]));
    return { geometry: w.build(), pivot: [0.8, 2.0, 0.05], swing: SMASH };
  },
  surgeon: () => {
    const w = new MeshBuilder();
    upperArm(w, TEAM, 0.6, 0.13);
    lantern(w, 0, 0.78, 0, 0.18);
    return { geometry: w.build(), pivot: [0.3, 1.6, 0.05], swing: LIFT };
  },
  rattler: () => {
    const w = new MeshBuilder();
    upperArm(w, BONE, 0.58, 0.07);
    w.add(new THREE.BoxGeometry(0.06, 0.8, 0.11), '#9A7A5A', placed([0, 1.0, 0.02]));
    return { geometry: w.build(), pivot: [0.24, 1.45, 0.05], swing: SLASH };
  },
  grabber: () => {
    const w = new MeshBuilder();
    for (const s of [-1, 1]) {
      w.add(new THREE.BoxGeometry(0.17, 0.72, 0.17), '#8AAA98', placed([s * 0.42, 0.36, 0]));
      w.add(new THREE.SphereGeometry(0.14, 6, 5), TEAM, placed([s * 0.42, 0.78, 0]));
    }
    return { geometry: w.build(), pivot: [0, 1.25, 0.15], swing: REACH };
  },
  bosun: () => {
    const w = new MeshBuilder();
    upperArm(w, BONE, 0.95, 0.13);
    w.add(new THREE.BoxGeometry(0.11, 1.3, 0.26), STEEL, placed([0, 1.6, 0.08]), 0.75);
    return { geometry: w.build(), pivot: [0.62, 2.35, 0.2], swing: SMASH };
  },
  // The banshee raises her arm and its claws of ghost light as she wails.
  banshee: () => {
    const w = new MeshBuilder();
    w.add(new THREE.BoxGeometry(0.07, 0.62, 0.07), '#8FB8AA', placed([0, 0.31, 0]));
    for (const x of [-0.04, 0, 0.04]) w.add(new THREE.BoxGeometry(0.02, 0.16, 0.02), TEAM, placed([x, 0.7, 0], [0, 0, x * 4]));
    return { geometry: w.build(), pivot: [0.28, 1.78, 0.04], swing: LIFT };
  },
};

/** The arm's angle about the shoulder (and roll, and draw), `since` seconds after the last blow, for a troop striking every `period` seconds. */
function swingPose(swing: Swing, since: number, period: number, engaged: boolean): { pitch: number; roll: number; draw: number } {
  const ease = (x: number) => x * x * (3 - 2 * x);
  const recover = Math.min(0.3, period * 0.3);
  if (since >= 0 && since < 0.08) return { pitch: swing.strike, roll: swing.roll, draw: 0 };
  if (since >= 0.08 && since < recover) {
    const p = ease((since - 0.08) / (recover - 0.08));
    return { pitch: swing.strike + (swing.rest - swing.strike) * p, roll: swing.roll * (1 - p), draw: 0 };
  }
  // Still in the fight: wind up for the next blow over the last stretch before it lands.
  const windStart = period * 0.6;
  if (engaged && since >= windStart) {
    const p = ease(Math.min(1, (since - windStart) / (period * 0.4)));
    return { pitch: swing.rest + (swing.windup - swing.rest) * p, roll: -swing.roll * 0.4 * p, draw: swing.draw * p };
  }
  return { pitch: swing.rest, roll: 0, draw: 0 };
}

/** A melee blow's flash, or a heavy blow's shockwave, drawn only. */
interface Blow {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: number;
  readonly start: number;
  readonly team: Team;
  readonly heavy: boolean;
}

const BLOW_SECONDS = 0.22;
const SHOCK_SECONDS = 0.45;

const BUILDERS: Readonly<Record<TroopType, () => THREE.BufferGeometry>> = {
  deckhand,
  buccaneer,
  shieldbearer,
  archer,
  powderMonkey,
  brute,
  surgeon,
  rattler,
  grabber,
  wraithArcher,
  bosun,
  hound,
  banshee,
  // The captain is drawn from his own model (captainFigure.ts); this stands in only if it can't load.
  captain: buccaneer,
};

/** Every troop is drawn this many times its real size, so a figure reads from the battle camera. */
export const TROOP_DRAW_SCALE = 1.8;

/** A troop's body, as the troop set draws it (landing-parties 11). */
export function troopBodyGeometry(type: TroopType): THREE.BufferGeometry {
  return BUILDERS[type]();
}

const isGhostType = (type: TroopType) => (GHOST_TROOPS as readonly string[]).includes(type);

/**
 * A troop material: vertex colours, with TEAM parts taking the instance's side colour, and a
 * glow of their own so figures never go black at night. Team parts glow brightest.
 */
function troopMaterial(ghostly: boolean): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    transparent: ghostly,
    opacity: ghostly ? 0.82 : 1,
    depthWrite: !ghostly,
  });
  const base = ghostly ? '0.45' : '0.28';
  const team = ghostly ? '1.1' : '0.75';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTeam;').replace(
      '#include <color_vertex>',
      `#include <color_vertex>
      vTeam = step(0.97, color.r) * step(color.g, 0.03) * step(0.97, color.b);
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb = mix(color.rgb, instanceColor.rgb, vTeam);
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTeam;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * (${base} + vTeam * ${team});`,
    );
  };
  return material;
}

/** A troop to draw: from a battle, or a garrison idling on an island. */
export interface TroopView {
  readonly troop: Troop;
  readonly team: Team;
  /** A passenger in a boat: drawn at this height, sitting, with no marker or health bar. */
  readonly seatedAt?: number;
}

/** An arrow in flight, drawn only. */
interface Arrow {
  readonly fromX: number;
  readonly fromZ: number;
  readonly toX: number;
  readonly toZ: number;
  readonly fromY: number;
  readonly toY: number;
  readonly start: number;
  readonly team: Team;
}

const ARROW_SECONDS = 0.35;

/**
 * One instanced mesh per troop type and one per weapon arm, plus side markers, health bars,
 * arrows and the flash of blows. Living crews are solid; the dead are see-through.
 */
export class TroopSet {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<TroopType, THREE.InstancedMesh>();
  private readonly arms = new Map<TroopType, { mesh: THREE.InstancedMesh; pivot: THREE.Matrix4; swing: Swing; pivotPoint: Vec3 }>();
  private readonly living = troopMaterial(false);
  private readonly ghostly = troopMaterial(true);
  private readonly markerMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  /** Rings under your troops, diamonds under enemies'. */
  private readonly rings: THREE.InstancedMesh;
  private readonly diamonds: THREE.InstancedMesh;
  private readonly barMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', depthWrite: false, transparent: true, toneMapped: false });
  private readonly barBack: THREE.InstancedMesh;
  private readonly barFill: THREE.InstancedMesh;
  private readonly arrowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  private readonly arrowMesh: THREE.InstancedMesh;
  private readonly arrows: Arrow[] = [];
  /** Slash arcs and shockwaves: additive, fading by colour. */
  private readonly blowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  private readonly slashes: THREE.InstancedMesh;
  private readonly shocks: THREE.InstancedMesh;
  private readonly blows: Blow[] = [];
  /** Glowing bones for ghosts that hide them, drawn only while they fight (landing-parties 10). */
  private readonly boneMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private readonly bones = new Map<TroopType, THREE.InstancedMesh>();
  private readonly boneGlow = new THREE.Color(PALETTE.spectral);
  private readonly boneColor = new THREE.Color();
  private readonly matrix = new THREE.Matrix4();
  private readonly armMatrix = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly dark = new THREE.Color('#14100E');
  private readonly white = new THREE.Color('#ffffff');
  private readonly flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  /** When each fallen troop fell, render seconds. */
  private readonly fellAt = new Map<number, number>();
  /** Each troop's health last frame, and when it was last hit, for the flash and stagger. */
  private readonly lastHp = new Map<number, number>();
  private readonly hitAt = new Map<number, number>();

  constructor(
    private readonly capacity = 48,
    /** Health bars, arrows and blows are for battles; idle garrisons don't need them. */
    private readonly battle = true,
  ) {
    for (const type of TROOP_TYPES) {
      const ghost = isGhostType(type);
      const material = ghost ? this.ghostly : this.living;
      const mesh = new THREE.InstancedMesh(troopBodyGeometry(type), material, capacity);
      // Colour every instance once, so the shader is built with instance colours.
      for (let i = 0; i < capacity; i++) mesh.setColorAt(i, TEAM_COLORS.mine);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.name = `troop-${type}`;
      if (ghost) mesh.renderOrder = 3;
      this.meshes.set(type, mesh);
      this.group.add(mesh);
      const make = ARMS[type];
      if (make) {
        const arm = make();
        const armMesh = new THREE.InstancedMesh(arm.geometry, material, capacity);
        for (let i = 0; i < capacity; i++) armMesh.setColorAt(i, TEAM_COLORS.mine);
        armMesh.count = 0;
        armMesh.frustumCulled = false;
        if (ghost) armMesh.renderOrder = 3;
        this.group.add(armMesh);
        this.arms.set(type, { mesh: armMesh, pivot: new THREE.Matrix4().makeTranslation(arm.pivot[0], arm.pivot[1], arm.pivot[2]), swing: arm.swing, pivotPoint: arm.pivot });
      }
      const bones = HIDDEN_BONES[type];
      if (bones) {
        const boneMesh = new THREE.InstancedMesh(bones(), this.boneMaterial, capacity);
        for (let i = 0; i < capacity; i++) boneMesh.setColorAt(i, this.boneGlow);
        boneMesh.count = 0;
        boneMesh.frustumCulled = false;
        boneMesh.renderOrder = 4;
        this.group.add(boneMesh);
        this.bones.set(type, boneMesh);
      }
    }
    const make = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, order: number) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      for (let i = 0; i < count; i++) mesh.setColorAt(i, TEAM_COLORS.mine);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    };
    this.rings = make(new THREE.RingGeometry(0.42, 0.56, 20), this.markerMaterial, capacity, 2);
    this.diamonds = make(new THREE.RingGeometry(0.4, 0.58, 4, 1, Math.PI / 4), this.markerMaterial, capacity, 2);
    this.barBack = make(new THREE.PlaneGeometry(1, 0.16), this.barMaterial, battle ? capacity : 1, 7);
    this.barFill = make(new THREE.PlaneGeometry(1, 0.1).translate(0.5, 0, 0.01), this.barMaterial, battle ? capacity : 1, 8);
    this.arrowMesh = make(new THREE.BoxGeometry(0.05, 0.05, 0.9), this.arrowMaterial, battle ? 32 : 1, 6);
    // A crescent standing up in front of the troop, and a flat ring on the ground.
    this.slashes = make(new THREE.RingGeometry(0.9, 1.35, 16, 1, Math.PI * 0.15, Math.PI * 0.7), this.blowMaterial, battle ? 40 : 1, 9);
    this.shocks = make(new THREE.RingGeometry(0.85, 1.0, 28), this.blowMaterial, battle ? 12 : 1, 9);
  }

  /** An arrow (or a bolt of ghost light) from one point to another, for a ranged strike. */
  shoot(fromX: number, fromZ: number, toX: number, toZ: number, team: Team, time: number, groundAt: (x: number, z: number) => number): void {
    if (!this.battle) return;
    if (this.arrows.length >= 32) this.arrows.shift();
    this.arrows.push({ fromX, fromZ, toX, toZ, fromY: groundAt(fromX, fromZ) + 2.6, toY: groundAt(toX, toZ) + 1.6, start: time, team });
  }

  /** The flash of a melee blow where it lands; a heavy one also sends a shockwave along the ground. */
  blow(fromX: number, fromZ: number, toX: number, toZ: number, team: Team, heavy: boolean, time: number, groundAt: (x: number, z: number) => number): void {
    if (!this.battle) return;
    if (this.blows.length >= 40) this.blows.shift();
    const x = fromX + (toX - fromX) * 0.6;
    const z = fromZ + (toZ - fromZ) * 0.6;
    this.blows.push({ x, y: groundAt(x, z), z, facing: Math.atan2(toX - fromX, toZ - fromZ), start: time, team, heavy });
  }

  /**
   * Draws troops between two ticks: bodies, weapon arms in time with their blows, markers, bars,
   * arrows and blows. `camera` turns health bars to face it. `groundAt` gives the terrain height.
   */
  update(
    prev: readonly Troop[],
    current: readonly TroopView[],
    alpha: number,
    tick: number,
    time: number,
    groundAt: (x: number, z: number) => number,
    camera?: THREE.Camera,
    /** Troops celebrating a win (victory spec): they hop, sway and wave their weapons overhead. */
    cheering?: ReadonlySet<number>,
  ): void {
    const before = new Map(prev.map((t) => [t.id, t]));
    const counts = new Map<TroopType, number>();
    const boneCounts = new Map<TroopType, number>();
    let rings = 0;
    let diamonds = 0;
    let bars = 0;
    for (const { troop: t, team, seatedAt } of current) {
      const mesh = this.meshes.get(t.type)!;
      let fallen = 0;
      if (t.dead) {
        if (!this.fellAt.has(t.id)) this.fellAt.set(t.id, time);
        fallen = time - this.fellAt.get(t.id)!;
        // The fallen lie a while, then sink away; ghosts rise and fade faster.
        if (fallen > (isGhostType(t.type) ? 1.4 : 3)) continue;
      }
      const index = counts.get(t.type) ?? 0;
      if (index >= this.capacity) continue;
      counts.set(t.type, index + 1);

      // A blow taken: flash white and stagger.
      const was = this.lastHp.get(t.id);
      if (was !== undefined && t.hp < was - 1e-6) this.hitAt.set(t.id, time);
      this.lastHp.set(t.id, t.hp);
      const sinceHit = time - (this.hitAt.get(t.id) ?? -10);

      const p = before.get(t.id) ?? t;
      const x = p.x + (t.x - p.x) * alpha;
      const z = p.z + (t.z - p.z) * alpha;
      const ground = seatedAt ?? groundAt(x, z);
      const moving = Math.hypot(t.x - p.x, t.z - p.z) > 1e-4;
      const ghost = isGhostType(t.type);
      const period = TROOPS.types[t.type].cooldownSeconds;
      const since = (tick - t.struckAt) * TICK_SECONDS + (alpha - 1) * TICK_SECONDS;
      const engaged = !t.dead && since >= 0 && since < period * 2.2;
      // The body steps into the blow, then back.
      const lunge = since >= 0 && since < 0.3 ? Math.sin((since / 0.3) * Math.PI) : 0;
      const heavy = t.type === 'brute' || t.type === 'bosun';
      const step = lunge * (heavy ? 0.5 : 0.35);
      const bob = moving ? Math.abs(Math.sin(time * 9 + t.id)) * 0.12 : 0;
      const hover = ghost ? 0.25 + Math.sin(time * 2 + t.id) * 0.12 : 0;
      const rise = ghost && t.dead ? fallen * 1.6 : 0;
      const sink = !ghost && fallen > 1.5 ? (fallen - 1.5) * 0.6 : 0;
      const stagger = sinceHit < 0.2 ? (1 - sinceHit / 0.2) * 0.3 : 0;
      // A win: hop up to 0.55 m about 1.6 times a second and sway round, each in its own rhythm.
      const cheer = !t.dead && cheering?.has(t.id) === true;
      const hop = cheer ? Math.abs(Math.sin(time * Math.PI * 1.6 + t.id * 1.7)) * 0.55 : 0;
      const sway = cheer ? Math.sin(time * 2.2 + t.id) * 0.6 : 0;
      this.pos.set(
        x + Math.sin(t.facing) * (step - stagger * 0.5),
        ground - 0.05 + bob + hover + rise - sink + hop,
        z + Math.cos(t.facing) * (step - stagger * 0.5),
      );
      // The living topple backwards; ghosts stay upright as they fade.
      const fall = t.dead && !ghost ? -Math.min(1.45, fallen * 4) : 0;
      this.euler.set(fall + lunge * (heavy ? 0.25 : 0.15) - stagger, t.facing + sway + (engaged ? Math.sin(since * 6) * 0.08 : 0), moving ? Math.sin(time * 9 + t.id) * 0.06 : 0, 'YXZ');
      this.quat.setFromEuler(this.euler);
      const shrink = ghost && t.dead ? Math.max(0.05, 1 - fallen / 1.4) : 1;
      this.scale.set(TROOP_DRAW_SCALE * shrink, TROOP_DRAW_SCALE * (seatedAt !== undefined ? 0.72 : 1) * (ghost && t.dead ? 1 + fallen * 0.5 : 1), TROOP_DRAW_SCALE * shrink);
      this.matrix.compose(this.pos, this.quat, this.scale);
      mesh.setMatrixAt(index, this.matrix);
      // The fallen fade to grey; the hit flash white.
      this.color.copy(TEAM_COLORS[team]);
      if (t.dead) this.color.lerp(this.dark, Math.min(1, fallen));
      if (sinceHit < 0.12) this.color.lerp(this.white, 0.75 * (1 - sinceHit / 0.12));
      // The dead show their bones as they fight (landing-parties 10): through a dimmed body, or a skeleton's flare.
      const flash = !t.dead && since >= 0 && since < 0.25 ? 1 - since / 0.25 : 0;
      const boneMesh = this.bones.get(t.type);
      const showBones = boneMesh !== undefined && engaged && seatedAt === undefined;
      if (showBones) this.color.multiplyScalar(0.55);
      else if (BONY.has(t.type) && flash > 0) this.color.lerp(this.white, 0.45 * flash);
      mesh.setColorAt(index, this.color);
      if (showBones) {
        const b = boneCounts.get(t.type) ?? 0;
        if (b < this.capacity) {
          boneMesh.setMatrixAt(b, this.matrix);
          boneMesh.setColorAt(b, this.boneColor.copy(this.boneGlow).multiplyScalar(0.6 + flash * 1.4));
          boneCounts.set(t.type, b + 1);
        }
      }

      // The weapon arm, swung about the shoulder in time with the blows.
      const arm = this.arms.get(t.type);
      if (arm) {
        const pose = t.dead
          ? { pitch: arm.swing.rest + 0.6, roll: 0, draw: 0 }
          : seatedAt !== undefined
            ? { pitch: arm.swing.rest, roll: 0, draw: 0 }
            : cheer
              ? // Weapons waved over the head: the arm near upright, sweeping side to side.
                { pitch: 0.25 + Math.sin(time * 7 + t.id) * 0.4, roll: Math.sin(time * 3.5 + t.id * 2) * 0.35, draw: 0 }
              : swingPose(arm.swing, since, period, engaged);
        this.local.makeRotationFromEuler(this.euler.set(pose.pitch, 0, -pose.roll, 'ZXY'));
        this.local.setPosition(0, 0, -pose.draw);
        this.armMatrix.multiplyMatrices(this.matrix, arm.pivot).multiply(this.local);
        arm.mesh.setMatrixAt(index, this.armMatrix);
        arm.mesh.setColorAt(index, this.color);
      }
      if (t.dead || seatedAt !== undefined) continue;

      // A ring under your own, a diamond under the enemy's.
      const marker = team === 'mine' ? this.rings : this.diamonds;
      const m = team === 'mine' ? rings++ : diamonds++;
      if (m < this.capacity) {
        this.pos.set(x, ground + 0.08, z);
        this.scale.setScalar(heavy ? 2.4 : 1.6);
        marker.setMatrixAt(m, this.matrix.compose(this.pos, this.flat, this.scale));
        marker.setColorAt(m, TEAM_COLORS[team]);
      }

      // A health bar over its head, facing the camera.
      if (this.battle && camera && bars < this.capacity) {
        const tall = heavy ? 3.2 : t.type === 'powderMonkey' ? 2.4 : 2.7;
        const top = ground + tall * TROOP_DRAW_SCALE * 0.8 + hover;
        this.pos.set(x, top, z);
        this.scale.set(1.2, 1, 1);
        this.barBack.setMatrixAt(bars, this.matrix.compose(this.pos, camera.quaternion, this.scale));
        this.barBack.setColorAt(bars, this.dark);
        const share = Math.max(0, Math.min(1, t.hp / t.maxHp));
        this.pos.set(x, top, z).add(this.scale.set(-0.6, 0, 0).applyQuaternion(camera.quaternion));
        this.scale.set(1.2 * share, 1, 1);
        this.barFill.setMatrixAt(bars, this.matrix.compose(this.pos, camera.quaternion, this.scale));
        this.barFill.setColorAt(bars, sinceHit < 0.12 ? this.white : TEAM_COLORS[team]);
        bars++;
      }
    }
    for (const [type, mesh] of this.meshes) {
      const n = counts.get(type) ?? 0;
      this.finish(mesh, n);
      const arm = this.arms.get(type);
      if (arm) this.finish(arm.mesh, n);
    }
    for (const [type, mesh] of this.bones) this.finish(mesh, boneCounts.get(type) ?? 0);
    this.finish(this.rings, rings);
    this.finish(this.diamonds, diamonds);
    this.finish(this.barBack, bars);
    this.finish(this.barFill, bars);
    this.drawArrows(time);
    this.drawBlows(time);
  }

  private drawArrows(time: number): void {
    let a = 0;
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const arrow = this.arrows[i]!;
      const p = (time - arrow.start) / ARROW_SECONDS;
      if (p > 1 || p < 0) {
        if (p > 1) this.arrows.splice(i, 1);
        continue;
      }
      const x = arrow.fromX + (arrow.toX - arrow.fromX) * p;
      const z = arrow.fromZ + (arrow.toZ - arrow.fromZ) * p;
      const y = arrow.fromY + (arrow.toY - arrow.fromY) * p + Math.sin(p * Math.PI) * 1.2;
      const yaw = Math.atan2(arrow.toX - arrow.fromX, arrow.toZ - arrow.fromZ);
      this.pos.set(x, y, z);
      this.quat.setFromEuler(this.euler.set(-Math.cos(p * Math.PI) * 0.5, yaw, 0, 'YXZ'));
      this.scale.setScalar(1);
      this.arrowMesh.setMatrixAt(a, this.matrix.compose(this.pos, this.quat, this.scale));
      this.color.set(arrow.team === 'ghost' ? PALETTE.spectral : LANTERN).multiplyScalar(1.6);
      this.arrowMesh.setColorAt(a++, this.color);
    }
    this.finish(this.arrowMesh, a);
  }

  /** Slash arcs sweep across the blow and fade; shockwaves spread along the ground. */
  private drawBlows(time: number): void {
    let s = 0;
    let w = 0;
    for (let i = this.blows.length - 1; i >= 0; i--) {
      const b = this.blows[i]!;
      const age = time - b.start;
      if (age > SHOCK_SECONDS || age < 0) {
        if (age > SHOCK_SECONDS) this.blows.splice(i, 1);
        continue;
      }
      if (age < BLOW_SECONDS && s < this.slashes.instanceMatrix.count) {
        const p = age / BLOW_SECONDS;
        this.pos.set(b.x, b.y + (b.heavy ? 2.4 : 2.0), b.z);
        // Standing across the blow, tipped like a diagonal cut, sweeping as it fades.
        this.quat.setFromEuler(this.euler.set(0, b.facing + Math.PI / 2, -0.6 + p * 1.2, 'YXZ'));
        this.scale.setScalar((b.heavy ? 1.6 : 1.1) * (1 + p * 0.3));
        this.slashes.setMatrixAt(s, this.matrix.compose(this.pos, this.quat, this.scale));
        this.color.copy(b.team === 'ghost' ? TEAM_COLORS.ghost : this.white).lerp(TEAM_COLORS[b.team], 0.4).multiplyScalar(1.4 * (1 - p));
        this.slashes.setColorAt(s++, this.color);
      }
      if (b.heavy && w < this.shocks.instanceMatrix.count) {
        const p = age / SHOCK_SECONDS;
        this.pos.set(b.x, b.y + 0.12, b.z);
        this.scale.setScalar(0.6 + p * 3.6);
        this.shocks.setMatrixAt(w, this.matrix.compose(this.pos, this.flat, this.scale));
        this.color.set('#FFE2B0').multiplyScalar(1.2 * (1 - p));
        this.shocks.setColorAt(w++, this.color);
      }
    }
    this.finish(this.slashes, s);
    this.finish(this.shocks, w);
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = Math.min(count, mesh.instanceMatrix.count);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Lines every troop type up in a row facing `heading`, for looking at the art: living ones in your colours. `cheer` shows them celebrating a win. */
  lineup(x: number, z: number, heading: number, groundAt: (x: number, z: number) => number, time: number, cheer = false): void {
    const px = Math.cos(heading);
    const pz = -Math.sin(heading);
    const views: TroopView[] = TROOP_TYPES.map((type, i) => {
      const offset = (i - (TROOP_TYPES.length - 1) / 2) * 2.6;
      const tx = x + px * offset;
      const tz = z + pz * offset;
      // Each strikes in turn, so the lineup shows every attack.
      const period = TROOPS.types[type].cooldownSeconds;
      const struckAt = Math.floor((time - i * 0.15) / (period * 1.4)) * ((period * 1.4) / TICK_SECONDS) + (i * 0.15) / TICK_SECONDS;
      const troop: Troop = { id: 9000 + i, type, side: 'player', x: tx, z: tz, hp: 1, maxHp: 1, cooldown: 0, slowedUntil: 0, postX: tx, postZ: tz, facing: heading, struckAt, dead: false };
      return { troop, team: isGhostType(type) ? 'ghost' : 'mine' };
    });
    this.update([], views, 1, time / TICK_SECONDS, time, groundAt, undefined, cheer ? new Set(views.map((v) => v.troop.id)) : undefined);
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) mesh.geometry.dispose();
    for (const arm of this.arms.values()) arm.mesh.geometry.dispose();
    for (const mesh of this.bones.values()) mesh.geometry.dispose();
    this.boneMaterial.dispose();
    for (const mesh of [this.rings, this.diamonds, this.barBack, this.barFill, this.arrowMesh, this.slashes, this.shocks]) mesh.geometry.dispose();
    this.living.dispose();
    this.ghostly.dispose();
    this.markerMaterial.dispose();
    this.barMaterial.dispose();
    this.arrowMaterial.dispose();
    this.blowMaterial.dispose();
  }
}

/** A support gunboat: an open hull, a stubby mast with a scrap of sail, and a swivel gun at the bow. */
export function gunboatGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const hull = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  b.add(hull, PALETTE.hullDark, placed([0, 0.55, 0], [0, 0, 0], [1.1, 0.7, 2.6]));
  b.add(new THREE.BoxGeometry(2.0, 0.12, 4.6), PALETTE.hullTrim, placed([0, 0.6, 0]));
  b.add(new THREE.BoxGeometry(1.8, 0.08, 1.0), PALETTE.deck, placed([0, 0.5, -0.6]));
  b.add(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6), PALETTE.mast, placed([0, 1.8, -0.2]));
  b.add(new THREE.BoxGeometry(0.04, 1.3, 1.1), PALETTE.sailCloth, placed([0.05, 2.1, -0.6]));
  b.add(new THREE.BoxGeometry(0.03, 0.5, 0.7), PALETTE.teamMine, placed([0.05, 3.0, -0.4]), 1.2);
  b.add(new THREE.CylinderGeometry(0.1, 0.13, 0.9, 7), '#2C2C32', placed([0, 0.95, 1.85], [Math.PI / 2 - 0.15, 0, 0]));
  b.add(new THREE.BoxGeometry(0.2, 0.3, 0.2), '#2C2C32', placed([0, 0.72, 1.6]));
  b.add(new THREE.BoxGeometry(0.16, 0.2, 0.16), LANTERN, placed([0, 0.9, -2.0]), 1.6);
  return b.build();
}

/** The rowboat that takes the landing party ashore: room for four, oars out, a lantern at the stern. */
export function rowboatGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const hull = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  b.add(hull, '#B08660', placed([0, 0.4, 0], [0, 0, 0], [0.85, 0.45, 2.1]));
  b.add(new THREE.BoxGeometry(1.72, 0.12, 4.1), '#E2D4B8', placed([0, 0.47, 0]), 1.1);
  b.add(new THREE.BoxGeometry(1.65, 0.1, 4.0), '#5A4030', placed([0, 0.42, 0]));
  for (const z of [-0.8, 0.2, 1.1]) b.add(new THREE.BoxGeometry(1.5, 0.08, 0.28), PALETTE.deck, placed([0, 0.36, z]));
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.06, 0.06, 2.2), WOOD, placed([s * 1.0, 0.45, 0.2], [0, s * 0.5, s * 0.4]));
  b.add(new THREE.BoxGeometry(0.03, 0.4, 0.5), PALETTE.teamMine, placed([0, 1.0, -1.7]), 1.2);
  b.add(new THREE.BoxGeometry(0.03, 0.9, 0.03), WOOD, placed([0, 0.8, -1.7]));
  b.add(new THREE.BoxGeometry(0.32, 0.4, 0.32), LANTERN, placed([0, 1.35, -1.7]), 2.2);
  return b.build();
}

/** The gate's portcullis, drawn apart from the fort so it can fall. Faces along +X, `width` wide. */
export function portcullisGeometry(width: number, height: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (let i = 0; i < 5; i++) b.add(new THREE.BoxGeometry(0.12, height, 0.12), '#2C2C32', placed([0, height / 2, -width / 2 + ((i + 0.5) / 5) * width]));
  for (const y of [0.5, height * 0.55, height - 0.3]) b.add(new THREE.BoxGeometry(0.1, 0.1, width), '#2C2C32', placed([0, y, 0]));
  b.add(new THREE.BoxGeometry(0.2, 0.5, width * 0.5), '#3A2A1E', placed([0.05, 0.6, 0]));
  return b.build();
}
