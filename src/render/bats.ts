import * as THREE from 'three';
import { TAU } from '../sim/math';
import { createRng } from '../sim/rng';

// Wings flap in the vertex shader from each bat's own phase and rate, so the CPU only moves bats.
const vertex = /* glsl */ `
#include <fog_pars_vertex>
attribute float aSpan;
attribute float aPhase;
attribute float aRate;
uniform float uTime;
void main() {
  vec3 p = position;
  float flap = sin(uTime * aRate + aPhase * 6.2831853);
  p.y += aSpan * aSpan * flap * 0.75;
  p.x *= 1.0 - 0.18 * aSpan * abs(flap);
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragment = /* glsl */ `
#include <fog_pars_fragment>
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

type V = readonly [number, number, number];

/** A bat facing +Z: a small body with ears, and two scalloped wings about 2 units across. */
function batGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const span: number[] = [];
  const tri = (a: V, b: V, c: V) => {
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      span.push(Math.min(1, Math.abs(v[0])));
    }
  };
  const nose: V = [0, 0.02, 0.32];
  const tail: V = [0, 0, -0.34];
  const left: V = [-0.08, 0, 0];
  const right: V = [0.08, 0, 0];
  const top: V = [0, 0.07, 0];
  const belly: V = [0, -0.05, 0];
  tri(nose, left, top);
  tri(nose, top, right);
  tri(tail, top, left);
  tri(tail, right, top);
  tri(nose, belly, left);
  tri(nose, right, belly);
  tri(tail, left, belly);
  tri(tail, belly, right);
  for (const s of [-1, 1]) {
    tri([s * 0.05, 0.05, 0.24], [s * 0.02, 0.05, 0.27], [s * 0.05, 0.15, 0.21]);
    const root: V = [s * 0.07, 0, 0.12];
    const rootBack: V = [s * 0.07, 0, -0.18];
    const elbow: V = [s * 0.45, 0.03, 0.2];
    const tip: V = [s * 1.0, 0, 0.05];
    const outer: V = [s * 0.78, 0, -0.18];
    const inner: V = [s * 0.45, 0, -0.26];
    tri(root, elbow, inner);
    tri(elbow, tip, outer);
    tri(elbow, outer, inner);
    tri(root, inner, rootBack);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSpan', new THREE.Float32BufferAttribute(span, 1));
  return geometry;
}

interface Bat {
  /** 0: circles the haunted island; 1: crosses the moon. */
  readonly flock: 0 | 1;
  readonly radius: number;
  readonly height: number;
  readonly speed: number;
  readonly phase: number;
}

/** Bats over the haunted island and across the moon's face: one draw call for all of them. */
export class Bats {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly bats: Bat[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scale = new THREE.Vector3();
  private readonly swarm = new THREE.Vector3();

  constructor(overIsland = 24, acrossMoon = 12) {
    const geometry = batGeometry();
    const count = overIsland + acrossMoon;
    const rng = createRng(0xba75);
    const phase = new Float32Array(count);
    const rate = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const flock = i < overIsland ? 0 : 1;
      this.bats.push({ flock, radius: flock === 0 ? rng.range(12, 36) : rng.range(14, 34), height: flock === 0 ? rng.range(22, 48) : rng.range(-10, 10), speed: (rng.next() < 0.5 ? -1 : 1) * rng.range(0.35, 0.75), phase: rng.range(0, TAU) });
      phase[i] = rng.next();
      rate[i] = rng.range(11, 16);
    }
    geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    geometry.setAttribute('aRate', new THREE.InstancedBufferAttribute(rate, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: new THREE.Color('#2A2034') } }]),
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
    this.mesh.name = 'bats';
    this.mesh.frustumCulled = false;
  }

  /** Where bat `i` is at time `t`, given the island they circle and the swarm before the moon. */
  private place(bat: Bat, t: number, focus: THREE.Vector3 | null, out: THREE.Vector3): boolean {
    const a = bat.phase + bat.speed * t;
    if (bat.flock === 0) {
      if (!focus) return false;
      const r = bat.radius + 4 * Math.sin(t * 0.7 + bat.phase);
      return Boolean(out.set(focus.x + Math.sin(a) * r, focus.y + bat.height + 3 * Math.sin(t * 1.3 + bat.phase * 2), focus.z + Math.cos(a) * r));
    }
    return Boolean(out.set(this.swarm.x + Math.sin(a) * bat.radius, this.swarm.y + bat.height + 8 * Math.cos(a * 1.3), this.swarm.z + Math.sin(a * 0.7 + bat.phase) * bat.radius * 0.6));
  }

  /**
   * Moves every bat. `focus` is the haunted island's heart they circle (none hides that flock);
   * the other flock flutters about 260 m out toward the moon, so it crosses the moon's face.
   */
  update(time: number, focus: THREE.Vector3 | null, camera: THREE.Camera, moonDirection: THREE.Vector3, stillWings: boolean): void {
    this.material.uniforms.uTime!.value = stillWings ? 0 : time;
    this.swarm.copy(camera.position).addScaledVector(moonDirection, 260);
    this.bats.forEach((bat, i) => {
      if (!this.place(bat, time, focus, this.position)) {
        this.matrix.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.matrix);
        return;
      }
      this.place(bat, time + 0.05, focus, this.ahead);
      const dx = this.ahead.x - this.position.x;
      const dy = this.ahead.y - this.position.y;
      const dz = this.ahead.z - this.position.z;
      const flat = Math.hypot(dx, dz);
      this.euler.set(-Math.atan2(dy, flat) * 0.6, Math.atan2(dx, dz), Math.sign(bat.speed) * 0.35);
      this.quaternion.setFromEuler(this.euler);
      const size = bat.flock === 0 ? 1.7 : 4;
      this.matrix.compose(this.position, this.quaternion, this.scale.set(size, size, size));
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
