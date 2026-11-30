import * as THREE from 'three';
import { createRng } from '../sim/rng';
import { PALETTE } from './palette';

/** Mist puffs tile a square this wide around the camera, metres, and drift on the wind. */
const TILE = 420;
const WIND = { x: 0.9, z: -0.5 };
/** Brightest a puff adds: faint, so the mist never hides a ship or a ghost. */
const STRENGTH = 0.075;

/** A soft round puff, white in the middle and clear at the edge. */
export function puffTexture(): THREE.CanvasTexture {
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

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Low mist on the water near the camera: billboards below 3 m that drift with the wind, fade
 * near the camera and far away, and stay off land. Added light, so a fade is just a dimmer puff.
 */
export class Mist {
  readonly mesh: THREE.InstancedMesh;
  private readonly texture = puffTexture();
  private readonly material: THREE.MeshBasicMaterial;
  private readonly puffs: Array<{ x: number; z: number; y: number; width: number; phase: number }> = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly base = new THREE.Color(PALETTE.fog);

  constructor(count = 40) {
    const rng = createRng(0x6d157);
    for (let i = 0; i < count; i++) this.puffs.push({ x: rng.range(0, TILE), z: rng.range(0, TILE), y: rng.range(0.5, 2.2), width: rng.range(18, 40), phase: rng.range(0, Math.PI * 2) });
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.material, count);
    this.mesh.name = 'mist';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, this.color.setRGB(0, 0, 0));
  }

  update(time: number, camera: THREE.Camera, onLand: (x: number, z: number) => boolean): void {
    const cx = camera.position.x;
    const cz = camera.position.z;
    const wrap = (v: number) => ((v % TILE) + TILE) % TILE;
    this.puffs.forEach((p, i) => {
      const x = cx + wrap(p.x + WIND.x * time - cx) - TILE / 2;
      const z = cz + wrap(p.z + WIND.z * time - cz) - TILE / 2;
      const d = Math.hypot(x - cx, z - cz);
      const fade = onLand(x, z) ? 0 : smoothstep(16, 45, d) * (1 - smoothstep(140, TILE / 2, d)) * (0.75 + 0.25 * Math.sin(time * 0.3 + p.phase));
      this.position.set(x, p.y, z);
      this.matrix.compose(this.position, camera.quaternion, this.scale.set(p.width, p.width * 0.28, 1));
      this.mesh.setMatrixAt(i, this.matrix);
      this.mesh.setColorAt(i, this.color.copy(this.base).multiplyScalar(STRENGTH * fade));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
