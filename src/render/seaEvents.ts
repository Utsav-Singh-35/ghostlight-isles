import * as THREE from 'three';
import { SEA } from '../sim/balance';
import { TAU } from '../sim/math';
import { createRng } from '../sim/rng';
import type { Drifter, FogBank } from '../sim/sea';
import { MeshBuilder } from './meshBuilder';
import { PALETTE } from './palette';
import { createShipModel, type ShipModel } from './shipMesh';
import { sampleWaveHeight } from './waves';

/** What the open sea's events look like this frame. Worked out by the game from the simulation. */
export interface SeaView {
  readonly banks: readonly FogBank[];
  /** Fog banks that hide a ghost ambush this round. */
  readonly armed: ReadonlySet<number>;
  readonly drifters: readonly Drifter[];
  /** Treasure marks on the beaches, with the ground height under each. */
  readonly marks: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  /** The flare: where it went up and how many seconds ago. */
  readonly flare: { readonly x: number; readonly z: number; readonly age: number } | null;
  /** A trick-or-treat caller's ship, anchored off Last Light. */
  readonly visitor: { readonly x: number; readonly z: number; readonly heading: number } | null;
  readonly ship: { readonly x: number; readonly z: number };
}

const PUFFS = 12;
const GLOWS = 3;

/** A soft round puff, white in the middle and clear at the edge. */
function puffTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A painted X, two crossed planks, lying flat. */
function crossGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  for (const a of [Math.PI / 4, -Math.PI / 4]) b.add(new THREE.BoxGeometry(0.7, 0.12, 4.2).rotateY(a), PALETTE.treasure);
  return b.build();
}

/**
 * The open sea's events: drifting fog banks, the ghost-lights that give away an ambush (faint, or
 * bright under a flare), Mary Celeste drifters, treasure marks, the flare and a caller's ship.
 * Reads what it is given; never changes the simulation.
 */
export class SeaEvents {
  readonly group = new THREE.Group();
  private readonly texture = puffTexture();
  private readonly fogMaterial = new THREE.MeshBasicMaterial({ color: PALETTE.fog, map: this.texture, transparent: true, opacity: 0.32, depthWrite: false });
  private readonly glowMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.spectral).multiplyScalar(1.6), map: this.texture, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  private readonly flareMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.flare).multiplyScalar(2), map: this.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  private readonly markMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.treasure).multiplyScalar(1.5), toneMapped: false });
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly fog: THREE.InstancedMesh;
  private readonly glows: THREE.InstancedMesh;
  private readonly marks: THREE.InstancedMesh;
  private readonly flare: THREE.Mesh;
  readonly flareLight = new THREE.PointLight(PALETTE.flare, 0, 320, 1.2);
  private readonly drifters: ShipModel[] = [];
  private readonly visitor: ShipModel;
  /** Each puff's offset from its bank's centre: x, y, z and size. */
  private readonly offsets: Array<[number, number, number, number]> = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  constructor() {
    this.group.name = 'sea-events';
    const rng = createRng(0xf0661e);
    for (let i = 0; i < SEA.fogBanks * PUFFS; i++) {
      const a = rng.range(0, TAU);
      const r = Math.sqrt(rng.next()) * 0.8;
      this.offsets.push([Math.sin(a) * r, rng.range(4, 14), Math.cos(a) * r, rng.range(45, 80)]);
    }
    this.fog = new THREE.InstancedMesh(this.plane, this.fogMaterial, SEA.fogBanks * PUFFS);
    this.glows = new THREE.InstancedMesh(this.plane, this.glowMaterial, SEA.fogBanks * GLOWS);
    this.marks = new THREE.InstancedMesh(crossGeometry(), this.markMaterial, SEA.maxMaps);
    this.flare = new THREE.Mesh(this.plane, this.flareMaterial);
    for (const mesh of [this.fog, this.glows, this.marks]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
    this.fog.renderOrder = 3;
    this.glows.renderOrder = 4;
    this.flare.visible = false;
    this.group.add(this.flare, this.flareLight);
    for (let i = 0; i < SEA.drifters; i++) {
      // Abandoned: half-furled torn canvas and no lantern lit.
      const model = createShipModel('sloop', false, { sail: 'patched', figurehead: 'none', paint: 'moss', lantern: 'amber' });
      model.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).type === 'MeshBasicMaterial') mesh.visible = false;
      });
      model.group.visible = false;
      this.drifters.push(model);
      this.group.add(model.group);
    }
    this.visitor = createShipModel('brig', false, { sail: 'black', figurehead: 'pumpkin', paint: 'tar', lantern: 'pumpkin' });
    this.visitor.group.visible = false;
    this.group.add(this.visitor.group);
  }

  update(view: SeaView, time: number, camera: THREE.Camera): void {
    const flareUp = view.flare !== null && view.flare.age < SEA.flare.seconds;
    const lit = (x: number, z: number) => flareUp && Math.hypot(x - view.flare!.x, z - view.flare!.z) <= SEA.flare.radius;
    const near = (x: number, z: number, d: number) => Math.hypot(x - view.ship.x, z - view.ship.z) <= d;

    // Fog banks: billboard puffs that turn to the camera and drift on the wind.
    let n = 0;
    let g = 0;
    const q = camera.quaternion;
    for (const bank of view.banks) {
      for (let k = 0; k < PUFFS; k++) {
        const [ox, oy, oz, size] = this.offsets[bank.index * PUFFS + k]!;
        const sway = Math.sin(time * 0.05 + k) * 6;
        this.position.set(bank.x + ox * bank.radius + sway, oy, bank.z + oz * bank.radius);
        this.scale.set(size, size * 0.55, 1);
        this.matrix.compose(this.position, q, this.scale);
        this.fog.setMatrixAt(n++, this.matrix);
      }
      // Ghost-lights in a fog bank that hides an ambush: a faint warning close by, bright under a flare.
      if (!view.armed.has(bank.index)) continue;
      const bright = lit(bank.x, bank.z);
      if (!bright && !near(bank.x, bank.z, bank.radius + 120)) continue;
      for (let k = 0; k < GLOWS; k++) {
        const a = time * 0.2 + (k / GLOWS) * TAU + bank.index;
        const s = (bright ? 9 : 5) * (1 + 0.15 * Math.sin(time * 5 + k));
        this.position.set(bank.x + Math.sin(a) * bank.radius * 0.35, 3 + Math.sin(time * 1.3 + k), bank.z + Math.cos(a) * bank.radius * 0.35);
        this.scale.set(s, s, 1);
        this.matrix.compose(this.position, q, this.scale);
        this.glows.setMatrixAt(g++, this.matrix);
      }
    }
    this.fog.count = n;
    this.glows.count = g;
    this.glowMaterial.opacity = flareUp ? 0.85 : 0.22;
    this.fog.instanceMatrix.needsUpdate = true;
    this.glows.instanceMatrix.needsUpdate = true;

    // Drifters: seen through the fog when close, or under a flare.
    view.drifters.forEach((d, i) => {
      const model = this.drifters[i];
      if (!model) return;
      model.group.visible = near(d.x, d.z, SEA.sight) || lit(d.x, d.z);
      if (!model.group.visible) return;
      model.setSail(0.35);
      model.animate(time + i);
      model.group.position.set(d.x, sampleWaveHeight(d.x, d.z, time) * 0.85 - 0.25, d.z);
      model.group.rotation.set(Math.sin(time * 0.6 + i) * 0.06, d.heading, 0.12 + Math.sin(time * 0.5 + i) * 0.08, 'YXZ');
    });

    // Treasure marks: a glowing X on the beach, pulsing so it reads from the sea.
    let m = 0;
    for (const mark of view.marks) {
      if (!near(mark.x, mark.z, SEA.sight + 60) && !lit(mark.x, mark.z)) continue;
      const pulse = 1 + 0.12 * Math.sin(time * 4);
      this.matrix.makeScale(pulse, 1, pulse).setPosition(mark.x, mark.y + 0.15, mark.z);
      this.marks.setMatrixAt(m++, this.matrix);
    }
    this.marks.count = m;
    this.marks.instanceMatrix.needsUpdate = true;

    // The flare climbs, hangs and fades, lighting the sea round it.
    if (flareUp) {
      const f = view.flare!;
      const t = f.age / SEA.flare.seconds;
      const height = 18 + Math.min(1, f.age / 1.2) * 32 - t * 10;
      const glow = 1 - t * t;
      this.flare.visible = true;
      this.flare.position.set(f.x, height, f.z);
      this.flare.quaternion.copy(q);
      this.flare.scale.setScalar(10 + 2 * Math.sin(time * 20));
      this.flareMaterial.opacity = glow;
      this.flareLight.position.set(f.x, height, f.z);
      this.flareLight.intensity = 2200 * glow;
    } else {
      this.flare.visible = false;
      this.flareLight.intensity = 0;
    }

    // A caller's ship rides at anchor off Last Light, sails furled, lanterns lit.
    const v = view.visitor;
    this.visitor.group.visible = v !== null;
    if (v) {
      this.visitor.setSail(0.05);
      this.visitor.animate(time);
      this.visitor.group.position.set(v.x, sampleWaveHeight(v.x, v.z, time) * 0.85 - 0.1, v.z);
      this.visitor.group.rotation.set(Math.sin(time * 0.8) * 0.04, v.heading + Math.sin(time * 0.2) * 0.1, Math.sin(time * 0.6) * 0.05, 'YXZ');
    }
  }

  dispose(): void {
    this.texture.dispose();
    for (const m of [this.fogMaterial, this.glowMaterial, this.flareMaterial, this.markMaterial]) m.dispose();
    this.plane.dispose();
    this.marks.geometry.dispose();
    for (const d of this.drifters) d.dispose();
    this.visitor.dispose();
  }
}
