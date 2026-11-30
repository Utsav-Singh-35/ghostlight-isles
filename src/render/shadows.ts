import * as THREE from 'three';

/** What decides a mesh's shadow role: its material's kind and whether it is see-through or hidden. */
export interface MaterialInfo {
  readonly type: string;
  readonly transparent: boolean;
  readonly visible: boolean;
}

/** Materials that take light, and so can stand in the moon's way and be shaded. */
const LIT = new Set(['MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshToonMaterial']);

/**
 * Whether a mesh casts and receives moon shadows: only when every material it uses is visible,
 * opaque and lit. Ghosts are see-through, so the dead cast no shadow; glows, fog, mist, the sea
 * and the sky (unlit or custom shaders) take no part either.
 */
export function shadowRole(materials: readonly MaterialInfo[]): { cast: boolean; receive: boolean } {
  const solid = materials.length > 0 && materials.every((m) => m.visible && !m.transparent && LIT.has(m.type));
  return { cast: solid, receive: solid };
}

/** Half the shadow camera's width and height in light space, metres. The light is low, so ground squeezes into a shorter height. */
const HALF_WIDTH = 110;
const HALF_HEIGHT = 70;
/** How far from the shadow's centre the light stands, toward the moon, metres. */
const DISTANCE = 420;
const MAP = 2048;

/**
 * The moon's shadows on High: a 2048 map over a box that follows the camera at sea and covers the
 * island in battle, snapped to whole shadow texels so edges don't crawl as the camera moves.
 */
export class MoonShadows {
  /** The light camera's right and up directions, fixed because the moon is. */
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly toward = new THREE.Vector3();
  private readonly centre = new THREE.Vector3();
  private frame = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly light: THREE.DirectionalLight,
    moonDirection: THREE.Vector3,
  ) {
    renderer.shadowMap.enabled = true;
    // three r187 removed the soft variant; PCF with a radius gives soft edges.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    light.castShadow = true;
    light.shadow.mapSize.set(MAP, MAP);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.12;
    light.shadow.radius = 3;
    const camera = light.shadow.camera;
    camera.left = -HALF_WIDTH;
    camera.right = HALF_WIDTH;
    camera.top = HALF_HEIGHT;
    camera.bottom = -HALF_HEIGHT;
    camera.near = 150;
    camera.far = 720;
    camera.updateProjectionMatrix();
    this.toward.copy(moonDirection).normalize();
    // The same axes three.js gives the shadow camera when it looks from the light at its target.
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), this.toward).normalize();
    this.up.crossVectors(this.toward, this.right).normalize();
  }

  /** Centres the shadows on a point on the sea plane. */
  follow(x: number, z: number): void {
    const texelX = (2 * HALF_WIDTH) / MAP;
    const texelY = (2 * HALF_HEIGHT) / MAP;
    this.centre.set(x, 0, z);
    const along = this.centre.dot(this.toward);
    const r = Math.round(this.centre.dot(this.right) / texelX) * texelX;
    const u = Math.round(this.centre.dot(this.up) / texelY) * texelY;
    this.centre.copy(this.right).multiplyScalar(r).addScaledVector(this.up, u).addScaledVector(this.toward, along);
    this.light.target.position.copy(this.centre);
    this.light.position.copy(this.centre).addScaledVector(this.toward, DISTANCE);
    this.light.target.updateMatrixWorld();
    this.light.updateMatrixWorld();
  }

  /** Gives every mesh in the scene its shadow role, every 30 frames, so meshes made later pick theirs up. */
  update(scene: THREE.Object3D): void {
    if (this.frame++ % 30 !== 0) return;
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const role = shadowRole(materials.map((m) => ({ type: m.type, transparent: m.transparent, visible: m.visible })));
      mesh.castShadow = role.cast;
      mesh.receiveShadow = role.receive;
    });
  }
}
