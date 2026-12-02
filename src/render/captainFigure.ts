import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { PALETTE } from './palette';
import { rowboatGeometry } from './troopMeshes';
import { vertexColorMaterial } from './meshBuilder';

/** What the captain is doing, as the model shows it. */
export type CaptainPose = 'idle' | 'run' | 'strike' | 'fall' | 'wave';

/** Quaternius's Pirate Captain (CC0), packed by scripts/pack-model.mjs. It faces +Z. */
const MODEL_URL = `${import.meta.env.BASE_URL}models/quaternius/captain.glb`;
const CLIPS: Readonly<Record<CaptainPose, string>> = { idle: 'Idle', run: 'Run', strike: 'Sword', fall: 'Death', wave: 'Wave' };
/** The model is 1.71 m tall. Ashore he is drawn a little bigger than troops (1.8x) so the hero reads; at the helm, near life size. */
export const CAPTAIN_FOOT_SCALE = 1.95;
export const CAPTAIN_HELM_SCALE = 1.3;

let loading: Promise<GLTF> | null = null;
function loadModel(): Promise<GLTF> {
  loading ??= new GLTFLoader().loadAsync(MODEL_URL);
  return loading;
}

/** A round soft-edged spot, white in the middle and clear at the rim, for the halo. */
function haloMap(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The captain: one animated figure, at the helm of the player's ship or on foot. A matte
 * material that keeps a little of its own colour lit at night, a blue ring underfoot ashore
 * (like the player's troops), and a jolly boat for the trips between. Visual only.
 */
export class CaptainFigure {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly boat: THREE.Mesh;
  /** A soft warm halo: the living glow lantern-warm, so he reads against a fort's green light. */
  private readonly halo: THREE.Sprite;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<CaptainPose, THREE.AnimationAction>();
  private pose: CaptainPose | null = null;
  private strikeUntil = 0;
  private clock = 0;
  private disposed = false;
  private readonly owned: Array<THREE.Material | THREE.BufferGeometry> = [];
  private readonly textures: THREE.Texture[] = [];

  constructor() {
    this.group.name = 'captain';
    this.group.add(this.body);
    const ringGeometry = new THREE.RingGeometry(0.95, 1.25, 28).rotateX(-Math.PI / 2);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: PALETTE.teamMine, transparent: true, opacity: 0.85, depthWrite: false, fog: true });
    this.ring = new THREE.Mesh(ringGeometry, ringMaterial);
    this.ring.position.y = 0.06;
    this.ring.renderOrder = 2;
    const boatGeometry = rowboatGeometry();
    const boatMaterial = vertexColorMaterial();
    this.boat = new THREE.Mesh(boatGeometry, boatMaterial);
    this.boat.scale.setScalar(1.4);
    this.boat.visible = false;
    const haloTexture = haloMap();
    const haloMaterial = new THREE.SpriteMaterial({ map: haloTexture, color: PALETTE.lantern, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
    this.halo = new THREE.Sprite(haloMaterial);
    this.halo.scale.setScalar(2.9);
    this.halo.position.y = 1.7;
    this.halo.visible = false;
    this.owned.push(ringGeometry, ringMaterial, boatGeometry, boatMaterial, haloMaterial);
    this.textures.push(haloTexture);
    this.group.add(this.ring, this.boat, this.halo);
    this.group.visible = false;
    loadModel()
      .then((gltf) => this.build(gltf))
      .catch((error: unknown) => console.error('The captain model could not be loaded; playing on without him.', error));
  }

  /** True once the model has loaded. */
  get ready(): boolean {
    return this.mixer !== null;
  }

  private build(gltf: GLTF): void {
    if (this.disposed) return;
    // Only one captain is ever drawn, so the loaded scene itself is used, not a clone.
    const model = gltf.scene;
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = mesh.material as THREE.MeshStandardMaterial;
      // Matte like the rest of the low-poly world, keeping a third of its own colour lit so he reads at night.
      const material = new THREE.MeshLambertMaterial({ map: old.map, emissive: 0xffffff, emissiveMap: old.map, emissiveIntensity: 0.32 });
      old.dispose();
      mesh.material = material;
      mesh.frustumCulled = false;
      this.owned.push(material, mesh.geometry);
    });
    this.body.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const [pose, name] of Object.entries(CLIPS) as Array<[CaptainPose, string]>) {
      const clip = gltf.animations.find((a) => a.name === name);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      if (pose === 'fall' || pose === 'strike') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = pose === 'fall';
      }
      this.actions.set(pose, action);
    }
    this.play('idle');
  }

  /** Crossfades to a pose. A strike plays once over whatever comes next; a fall stays down. */
  play(pose: CaptainPose): void {
    if (!this.mixer) return;
    if (pose === 'strike') {
      const action = this.actions.get('strike');
      if (!action) return;
      action.reset().setEffectiveWeight(1).fadeIn(0.06).play();
      this.strikeUntil = this.clock + action.getClip().duration * 0.8;
      return;
    }
    if (pose === this.pose) return;
    const next = this.actions.get(pose);
    if (!next) return;
    const previous = this.pose ? this.actions.get(this.pose) : undefined;
    next.reset().setEffectiveWeight(1).play();
    if (previous && previous !== next) next.crossFadeFrom(previous, pose === 'fall' ? 0.15 : 0.25, false);
    this.pose = pose;
  }

  /** Shows him at the helm (no ring), on foot (ring), in the jolly boat, or not at all. */
  setMode(mode: 'helm' | 'foot' | 'boat' | 'hidden', scale: number): void {
    this.group.visible = mode !== 'hidden';
    this.ring.visible = mode === 'foot';
    this.halo.visible = mode === 'foot';
    this.boat.visible = mode === 'boat';
    this.body.scale.setScalar(scale);
    // Seated low in the boat.
    this.body.position.y = mode === 'boat' ? 0.25 : 0;
  }

  update(dt: number): void {
    this.clock += dt;
    this.mixer?.update(dt);
    const strike = this.actions.get('strike');
    if (strike && strike.isRunning() && this.clock > this.strikeUntil) strike.fadeOut(0.15);
  }

  dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    for (const thing of this.owned) thing.dispose();
    for (const texture of this.textures) texture.dispose();
    this.group.removeFromParent();
  }
}
