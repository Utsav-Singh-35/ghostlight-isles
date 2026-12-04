import * as THREE from 'three';
import { SHIP } from '../sim/balance';
import type { BattleEvent, BattleState } from '../sim/battle';
import type { ShipState } from '../sim/ship';
import type { World } from '../sim/world';
import { BattleLayer } from './battleLayer';
import { CameraRig, type CameraMode, type CameraTarget } from './cameraRig';
import { createGlows, createWake, createWisps, pointScale, type Glows, type Wake, type Wisps } from './effects';
import { createIslands, type IslandScene, type LightAnchor } from './islands';
import { createOcean, type Ocean, type Shore } from './ocean';
import { PALETTE } from './palette';
import { createShipModel, type ShipModel } from './shipMesh';
import { CAPTAIN_FOOT_SCALE, CAPTAIN_HELM_SCALE, CaptainFigure } from './captainFigure';
import { HeightField } from './heightField';
import { createSky, type Sky } from './sky';
import { GLOW_HEIGHT, StructureSet, fortDefenseViews, type StructureView } from './structureMeshes';
import { buildCitadel } from './citadel';
import { citadelStands } from '../sim/citadel';
import { MeshBuilder, vertexColorMaterial } from './meshBuilder';
import { PUMPKINS, addCauldron, addPumpkin, cauldronSpot, lastLightPumpkins } from './pumpkins';
import { BARRACKS_OFFSET } from './garrisons';
import type { ScreenSegment } from './pick';
import type { DefenseType } from '../sim/layout';
import { IslandGarrisons } from './garrisons';
import { TroopSet } from './troopMeshes';
import type { ShipClass } from '../sim/fleet';
import type { TroopCounts } from '../sim/troops';
import { sampleWaveHeight } from './waves';
import { SeaEvents, type SeaView } from './seaEvents';
import type { Costume } from '../sim/profile';
import { PostFx, supportsPostFx } from './postfx';
import { MoonShadows } from './shadows';
import { Bats } from './bats';
import { Mist } from './mist';
import { PLACEMENT } from '../sim/balance';
import type { IslandShape } from '../sim/shape';

export type Quality = 'high' | 'low';

export interface RenderStats {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly pointLights: number;
  readonly fps: number;
  readonly pixelRatio: number;
  /** High's bloom and grade, and the moon's shadows; both off on Low. */
  readonly postProcessing: boolean;
  readonly shadows: boolean;
}

export interface BattleFrame {
  readonly prev: BattleState;
  readonly current: BattleState;
  readonly alpha: number;
  /** Battle events since the last frame. */
  readonly events: readonly BattleEvent[];
}

export interface Frame {
  /** The player's ship, already interpolated between ticks. */
  readonly ship: ShipState;
  /** Seconds since the game started (render clock, visual only). */
  readonly time: number;
  /** Seconds since the last frame. */
  readonly dt: number;
  readonly mode: CameraMode;
  /** What the camera looks at; the ship when left out. */
  readonly cameraTarget?: CameraTarget;
  readonly battle?: BattleFrame;
  /** How red the night is, 0 to 1. */
  readonly bloodMoon: number;
  /** The open sea's events, outside battles. */
  readonly sea?: SeaView;
  /** How deep in a fog bank the ship is, 0 to 1: the fog thickens. */
  readonly fogBoost?: number;
  /** Where the captain is; at the helm when left out. */
  readonly captain?: CaptainView;
}

/** The captain as the renderer draws him. Positions are world coordinates, already interpolated. */
export interface CaptainView {
  readonly mode: 'helm' | 'foot' | 'boat' | 'fallen' | 'none';
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  /** The island under him at sea, or -1 in a battle. */
  readonly islandId: number;
  readonly moving: boolean;
  /** Changes on each strike, so a new value swings the cutlass once. */
  readonly struck: number;
  /** At the helm: wave instead of standing easy (the title screen). */
  readonly wave?: boolean;
  /** A won battle (victory spec): he waves, and ashore swings his cutlass in turn. */
  readonly cheer?: boolean;
}

const AT_HELM: CaptainView = { mode: 'helm', x: 0, z: 0, facing: 0, islandId: -1, moving: false, struck: -1 };

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

// Low over the sea (about 13Â°), so it sits inside the chase camera's view.
const MOON_DIRECTION = new THREE.Vector3(-0.35, 0.25, 1.0).normalize();
/**
 * On High the moonlight that casts shadows comes from higher (about 30 degrees) than the moon you
 * see (13 degrees): from that low, flat ground takes almost no direct light and shadows don't read.
 * The visible moon and its road on the sea stay where they are.
 */
const MOON_LIGHT_DIRECTION = new THREE.Vector3(-0.35, 0.62, 1.0).normalize();
const FOG_DENSITY = 0.0032;
const BLOOD_FOG_DENSITY = 0.0046;
/** Extra fog at the heart of a fog bank. */
const BANK_FOG_DENSITY = 0.009;

/** Builds the 3D scene once and draws one frame at a time. Reads simulation state, never writes it. */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private readonly fog: THREE.FogExp2;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly moon: THREE.DirectionalLight;
  private readonly ocean: Ocean;
  private readonly sky: Sky;
  private readonly islands: IslandScene;
  private readonly worldIslands: World['islands'];
  private readonly homeDefenses = new StructureSet(24);
  /** The haunted forts' towers, vaults and powder stores. Captured forts show theirs as rubble. */
  private readonly fortDefenses: StructureSet;
  private readonly fortViews: ReturnType<typeof fortDefenseViews>;
  private readonly garrisons: IslandGarrisons;
  private ship: ShipModel;
  private shipLook = 'brig';
  /** The captain: at the helm, on foot or in the jolly boat. */
  private readonly captain = new CaptainFigure();
  private lastStruck = -1;
  /** The last 1.2 s beat of the captain's cheer, so each swing starts once. */
  private cheerBeat = -1;
  /** Each sea island's heights, for the camera's view checks; Last Light's is rebuilt when it grows. */
  private readonly seaFields = new Map<number, HeightField>();
  /** What the camera followed last frame, for `viewClearance`. */
  private viewTarget: CameraTarget = { x: 0, z: 0, heading: 0, speed: 0 };
  /** Picking a spot on Last Light, and the marker that shows it (free-placement). */
  private readonly pointer = new THREE.Vector2();
  private readonly picker = new THREE.Raycaster();
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly placeWarm = new THREE.Color(PALETTE.lantern);
  private readonly placeBad = new THREE.Color('#FF4D4D');
  private readonly placeDisc = new THREE.Mesh(new THREE.CircleGeometry(PLACEMENT.footprint, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, fog: false }));
  private readonly placeRing = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  private readonly seaEvents = new SeaEvents();
  private fogDensity = FOG_DENSITY;
  private fogBoost = 0;
  /** High only: bloom and the cinematic grade, and the moon's shadows. Null on Low (or without half-float targets). */
  private readonly postfx: PostFx | null;
  private readonly moonShadows: MoonShadows | null;
  private readonly bats = new Bats();
  private readonly mist = new Mist();
  private readonly batFocus = new THREE.Vector3();
  /** The player's system asks for less motion: still grain, no lantern flicker. */
  private readonly reducedMotion: boolean;
  private readonly glows: Glows;
  private readonly wisps: Wisps;
  private readonly wake: Wake;
  private readonly shipLight: THREE.PointLight;
  private readonly lighthouseLight: THREE.PointLight;
  private readonly ghostLight: THREE.PointLight;
  private readonly lighthousePosition = new THREE.Vector3();
  private readonly spectralAnchors: LightAnchor[];
  private readonly pointLightCount: number;
  private readonly pixelRatio: number;
  private battle: BattleLayer | null = null;
  private captured: ReadonlySet<number> = new Set();
  private scale = 500;
  private fps = 60;
  private pitch = 0;
  private roll = 0;
  private bob = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly shores: Shore[] = [];
  /** Last Light's citadel, once built (base-building 5). */
  private citadel: THREE.Mesh | null = null;
  private citadelWanted = false;
  private citadelBuilding = false;
  private readonly citadelMaterial = vertexColorMaterial();
  /** Last Light's jack-o'-lanterns (pumpkins spec): one unlit mesh, so they glow and cast no shadow. */
  private homePumpkins: THREE.Mesh | null = null;
  private homePumpkinKey = '';
  private homePumpkinsDrawn = 0;
  /** The pumpkin clock (pumpkins 4): how many round the lighthouse burn, and the home level last drawn. */
  private pumpkinsLit: number = PUMPKINS.ringCount;
  private pumpkinLevel = 1;
  /** The ectoplasm cauldron's fill in tenths (pumpkins 5). */
  private cauldronFillDrawn = 0;
  private readonly homePumpkinMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** Every character in a row, for the lineup scene; null otherwise. */
  private lineup: { set: TroopSet; x: number; z: number; heading: number; cheer: boolean } | null = null;
  private readonly lanternColor = new THREE.Color(PALETTE.lantern);
  private readonly spectralColor = new THREE.Color(PALETTE.spectral);
  private readonly night = {
    top: new THREE.Color(PALETTE.skyTop),
    horizon: new THREE.Color(PALETTE.horizon),
    moon: new THREE.Color(PALETTE.moonlight),
    sky: new THREE.Color(PALETTE.hemisphereSky),
  };
  private readonly blood = {
    top: new THREE.Color('#14030A'),
    horizon: new THREE.Color('#2A0A12'),
    moon: new THREE.Color(PALETTE.bloodMoon).multiplyScalar(1.3),
    sky: new THREE.Color('#7A3040'),
  };
  private readonly mix = { top: new THREE.Color(), horizon: new THREE.Color(), moon: new THREE.Color(), sky: new THREE.Color() };
  private lastBlood = -1;
  private readonly onResize = () => this.resize();

  constructor(
    private readonly container: HTMLElement,
    world: World,
    readonly quality: Quality,
    onContextLost: () => void,
  ) {
    const high = quality === 'high';
    // High antialiases in its own multisampled scene target, so the canvas itself needs none.
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    const cinematic = high && supportsPostFx(this.renderer);
    this.pixelRatio = high ? Math.min(window.devicePixelRatio || 1, cinematic ? 1.5 : 2) : 1;
    this.renderer.setPixelRatio(this.pixelRatio);
    // Every pass of a frame counts toward the draw-call budget: the frame resets the count once.
    this.renderer.info.autoReset = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      onContextLost();
    });
    container.appendChild(this.renderer.domElement);

    this.rig = new CameraRig(this.renderer.domElement, 1);
    this.fog = new THREE.FogExp2(PALETTE.horizon, FOG_DENSITY);
    this.scene.fog = this.fog;

    // Moonlight and a cold night sky; lanterns add warm pools.
    this.hemisphere = new THREE.HemisphereLight(PALETTE.hemisphereSky, PALETTE.hemisphereGround, 2.4);
    this.moon = new THREE.DirectionalLight(PALETTE.moonlight, 1.8);
    this.moon.position.copy(MOON_DIRECTION).multiplyScalar(500);
    this.scene.add(this.hemisphere, this.moon);

    this.sky = createSky(MOON_DIRECTION, high ? 1400 : 700, high ? 4 : 3);
    this.sky.setPixelRatio(this.pixelRatio);
    this.scene.add(this.sky.dome, this.sky.stars);

    this.ocean = createOcean(high ? 4 : 8, MOON_DIRECTION, quality);
    this.scene.add(this.ocean.mesh);

    this.worldIslands = world.islands;
    this.islands = createIslands(world);
    this.islands.group.add(this.homeDefenses.group);
    // Every fort shows the towers and treasure it will fight with, so a captain can size it up from the sea.
    this.fortViews = fortDefenseViews(world, (id, x, z) => this.islands.groundAt(id, x, z));
    this.fortDefenses = new StructureSet(Math.max(1, this.fortViews.length));
    this.fortDefenses.set(this.fortViews);
    this.islands.group.add(this.fortDefenses.group);
    // The troops who live on the islands: your garrison at the barracks, and the forts' ghosts.
    this.garrisons = new IslandGarrisons(
      world,
      (id, x, z) => this.islands.groundAt(id, x, z),
      (x, z) => this.terrainAt(x, z),
    );
    this.islands.group.add(this.garrisons.group);
    this.scene.add(this.islands.group);

    for (const island of world.islands) this.buildField(island.id);

    this.ship = createShipModel();
    this.scene.add(this.ship.group);
    this.ship.group.add(this.captain.group);
    for (const marker of [this.placeDisc, this.placeRing]) {
      marker.visible = false;
      marker.renderOrder = 10;
      marker.frustumCulled = false;
      this.scene.add(marker);
    }

    this.glows = createGlows(this.islands.glows, [
      { position: new THREE.Vector3(), kind: 'lantern', size: 1.9 },
      { position: new THREE.Vector3(), kind: 'lantern', size: 1.5 },
    ]);
    this.wisps = createWisps(this.islands.wisps);
    // Low's sea grid is twice as coarse, so its foam floats a little higher.
    this.wake = createWake(high ? 260 : 120, high ? 0.15 : 0.35);
    this.scene.add(this.glows.points, this.wisps.points, this.wake.points);

    // At most three point lights: the ship's lantern, the lighthouse and the nearest ghost light.
    this.shipLight = new THREE.PointLight(PALETTE.lantern, 8, 18, 1.6);
    this.lighthouseLight = new THREE.PointLight(PALETTE.lantern, 260, 80, 1.6);
    this.ghostLight = new THREE.PointLight(PALETTE.spectral, 60, 38, 1.6);
    const lighthouse = this.islands.lights.find((anchor) => anchor.kind === 'lantern');
    if (lighthouse) this.lighthousePosition.copy(lighthouse.position).add(new THREE.Vector3(0, -1.5, 0));
    this.lighthouseLight.position.copy(this.lighthousePosition);
    this.spectralAnchors = this.islands.lights.filter((anchor) => anchor.kind === 'spectral');
    this.scene.add(this.shipLight, this.lighthouseLight, this.ghostLight, this.seaEvents.group, this.bats.mesh, this.mist.mesh);

    // High: the moon casts shadows (a little more of the night's light comes straight from it, so
    // they read), and the picture is finished with bloom and the cinematic grade.
    this.moonShadows = cinematic ? new MoonShadows(this.renderer, this.moon, MOON_LIGHT_DIRECTION) : null;
    if (this.moonShadows) {
      this.scene.add(this.moon.target);
      this.moon.intensity = 2.7;
      this.hemisphere.intensity = 1.8;
    }
    this.postfx = cinematic ? new PostFx(this.renderer, this.scene, this.rig.camera, this.reducedMotion) : null;
    let lights = 0;
    this.scene.traverse((object) => {
      if ((object as THREE.PointLight).isPointLight) lights++;
    });
    this.pointLightCount = lights;

    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  private resize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.postfx?.setSize(width, height, this.pixelRatio);
    this.rig.setAspect(width / Math.max(1, height));
    this.scale = pointScale(this.rig.camera, height * this.pixelRatio);
  }

  /** Switches the scene to a battle: the open sea's islands hide and the battle island appears. `fortLevel` draws a haunted fort's walls. */
  enterBattle(state: BattleState, fortLevel = 0): void {
    this.exitBattle();
    this.battle = new BattleLayer(state, this.quality, fortLevel);
    this.scene.add(this.battle.group);
    this.islands.group.visible = false;
    this.wisps.points.visible = false;
    this.glows.points.visible = false;
    this.rig.setView(0.5, 52);
    this.rig.snap();
  }

  /** Back to the open sea. */
  exitBattle(): void {
    if (!this.battle) return;
    this.scene.remove(this.battle.group);
    this.battle.dispose();
    this.battle = null;
    this.islands.group.visible = true;
    this.wisps.points.visible = true;
    this.glows.points.visible = true;
    this.rig.setView(0.3, 30);
    this.rig.snap();
  }

  get inBattle(): boolean {
    return this.battle !== null;
  }

  /** Raises Last Light's citadel from its home level, or takes it down (base-building 5). Built once, drawn only. */
  setHomeLevel(level: number): void {
    this.citadelWanted = citadelStands(level);
    if (this.citadel) this.citadel.visible = this.citadelWanted;
    this.buildHomePumpkins(level);
    if (!this.citadelWanted || this.citadel || this.citadelBuilding) return;
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (!home) return;
    this.citadelBuilding = true;
    buildCitadel((x, z) => this.islands.groundAt(home.id, home.x + x, home.z + z))
      .then((geometry) => {
        const mesh = new THREE.Mesh(geometry, this.citadelMaterial);
        mesh.name = 'citadel';
        mesh.position.set(home.x, 0, home.z);
        mesh.visible = this.citadelWanted;
        this.citadel = mesh;
        this.islands.group.add(mesh);
        // The wall-top pumpkins stand on the citadel, so they wait for it (pumpkins 1.1).
        this.buildHomePumpkins(level, true);
      })
      .catch(() => {
        // The castle is decoration: without its models Last Light keeps its lighthouse alone.
        this.citadelBuilding = false;
      });
  }

  /** True once the citadel stands on Last Light (for the debug API). */
  get citadelShown(): boolean {
    return this.citadel?.visible === true;
  }

  /** Lights this many of the six pumpkins round the lighthouse (pumpkins 4); rebuilds only on a change. */
  setPumpkinClock(lit: number): void {
    if (lit === this.pumpkinsLit) return;
    this.pumpkinsLit = lit;
    this.buildHomePumpkins(this.pumpkinLevel, true);
  }

  /** Fills the barracks yard's cauldron to this share, in tenths (pumpkins 5); rebuilds only on a change. */
  setCauldron(fill: number): void {
    if (fill === this.cauldronFillDrawn) return;
    this.cauldronFillDrawn = fill;
    this.buildHomePumpkins(this.pumpkinLevel, true);
  }

  /** How full the cauldron is drawn, for the debug API. */
  get cauldronShown(): number {
    return this.cauldronFillDrawn;
  }

  /** How many of the clock's pumpkins burn now, for the debug API. */
  get pumpkinClockLit(): number {
    return this.pumpkinsLit;
  }

  /** How many jack-o'-lanterns stand on Last Light (pumpkins spec), for the debug API. */
  get homePumpkinCount(): number {
    return this.homePumpkinsDrawn;
  }

  /**
   * Builds Last Light's jack-o'-lanterns (pumpkins 1) as one unlit mesh: on the ground, on the
   * barracks yard's walls and, once the citadel has loaded, on its walls. Rebuilt only when the set changes.
   */
  private buildHomePumpkins(level: number, force = false): void {
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (!home) return;
    const castle = this.citadelWanted && this.citadel !== null;
    const key = `${citadelStands(level)}:${castle}`;
    if (!force && key === this.homePumpkinKey) return;
    this.homePumpkinKey = key;
    this.pumpkinLevel = level;
    const groundAt = (x: number, z: number) => this.islands.groundAt(home.id, home.x + x, home.z + z);
    const yardBase = groundAt(BARRACKS_OFFSET.x, BARRACKS_OFFSET.z) - 0.3;
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    this.citadel?.updateMatrixWorld();
    const b = new MeshBuilder();
    let drawn = 0;
    for (const p of lastLightPumpkins(level)) {
      let y: number;
      if (p.on === 'ground') y = groundAt(p.x, p.z) - 0.08;
      else if (p.on === 'barracks') y = yardBase + PUMPKINS.yardWallTop;
      else {
        if (!castle || !this.citadel) continue;
        ray.set(new THREE.Vector3(home.x + p.x, 200, home.z + p.z), down);
        const hit = ray.intersectObject(this.citadel, false)[0];
        if (!hit || !hit.face || Math.abs(hit.face.normal.y) < PUMPKINS.maxSlope) continue;
        y = hit.point.y;
      }
      addPumpkin(b, p.x, y, p.z, p.size, p.yaw, true, p.clock !== null && p.clock >= this.pumpkinsLit ? 'dark' : 'glowing');
      drawn++;
    }
    const pot = cauldronSpot();
    addCauldron(b, pot.x, groundAt(pot.x, pot.z) - 0.05, pot.z, this.cauldronFillDrawn);
    if (this.homePumpkins) {
      this.homePumpkins.geometry.dispose();
      this.homePumpkins.removeFromParent();
    }
    const mesh = new THREE.Mesh(b.build(), this.homePumpkinMaterial);
    mesh.name = 'home-pumpkins';
    mesh.position.set(home.x, 0, home.z);
    this.homePumpkins = mesh;
    this.homePumpkinsDrawn = drawn;
    this.islands.group.add(mesh);
  }
  /** Redraws Last Light with the land it owns (island-shapes). */
  setHomeShape(shape: IslandShape | undefined): void {
    this.islands.setHomeShape(shape);
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (home) this.buildField(home.id);
    this.garrisons.setHomeShape(shape);
  }

  private buildField(islandId: number): void {
    const terrain = this.islands.terrainOf(islandId);
    if (terrain) this.seaFields.set(islandId, new HeightField(terrain.geometry, terrain.position.x, terrain.position.z));
  }

  /** The land's height at a point (the battle island, or an island at sea), or -Infinity over open water. */
  terrainAt(x: number, z: number): number {
    if (this.battle) return this.battle.field.heightAt(x, z);
    let best = -Infinity;
    for (const field of this.seaFields.values()) if (field.covers(x, z)) best = Math.max(best, field.heightAt(x, z));
    return best;
  }

  /** The ground under a point for a camera target: the land, or sea level. */
  groundHeight(x: number, z: number): number {
    return Math.max(0, this.terrainAt(x, z));
  }

  /**
   * For the smoke test: how high the camera stands over the ground under it, and the least height of
   * its line of sight to what it follows (2 m above the ground there) over the ground between,
   * sampled every metre. Metres; negative means the view goes through the ground.
   */
  viewClearance(): { readonly above: number; readonly sightline: number } {
    const c = this.rig.camera.position;
    const { x, z } = this.viewTarget;
    const y = this.groundHeight(x, z) + 2;
    const n = Math.max(1, Math.ceil(Math.hypot(c.x - x, c.z - z)));
    let sightline = Infinity;
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      sightline = Math.min(sightline, y + (c.y - y) * f - this.groundHeight(x + (c.x - x) * f, z + (c.z - z) * f));
    }
    return { above: c.y - this.groundHeight(c.x, c.z), sightline };
  }

  /** Where the pointer at (clientX, clientY) touches Last Light, or the sea round it: metres from its keep. */
  pickHome(clientX: number, clientY: number): { x: number; z: number; y: number } | null {
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (!home) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.picker.setFromCamera(this.pointer, this.rig.camera);
    const terrain = this.islands.terrainOf(home.id);
    const hit = terrain ? this.picker.intersectObject(terrain, false)[0] : undefined;
    if (hit && hit.point.y > 0.15) return { x: hit.point.x - home.x, z: hit.point.z - home.z, y: hit.point.y };
    const p = this.picker.ray.intersectPlane(this.waterPlane, this.tmp);
    return p ? { x: p.x - home.x, z: p.z - home.z, y: 0.12 } : null;
  }

  /**
   * Each defense on Last Light (metres from its keep) as the line on screen from its foot to its top,
   * in CSS pixels, or null when it is off screen: what a click picks (free-placement 5).
   */
  homeDefenseSegments(spots: ReadonlyArray<{ readonly x: number; readonly z: number; readonly type: DefenseType }>): Array<ScreenSegment | null> {
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (!home) return spots.map(() => null);
    const foot: ScreenPoint = { x: 0, y: 0, visible: false };
    const top: ScreenPoint = { x: 0, y: 0, visible: false };
    return spots.map((s) => {
      const y = s.type === 'mine' ? 0.1 : this.islands.groundAt(home.id, home.x + s.x, home.z + s.z);
      this.project(new THREE.Vector3(home.x + s.x, y, home.z + s.z), foot);
      this.project(new THREE.Vector3(home.x + s.x, y + GLOW_HEIGHT[s.type] + 1, home.z + s.z), top);
      return foot.visible || top.visible ? { ax: foot.x, ay: foot.y, bx: top.x, by: top.y } : null;
    });
  }
  /** Where a spot of Last Light (metres from its keep) is on screen, in CSS pixels. */
  screenOfHome(x: number, z: number): ScreenPoint {
    const home = this.worldIslands.find((i) => i.kind === 'home')!;
    const at = this.projected.set(home.x + x, this.islands.groundAt(home.id, home.x + x, home.z + z), home.z + z);
    return this.project(at.clone(), { x: 0, y: 0, visible: false });
  }

  /** The placement marker on Last Light: the defense's footprint and range, warm where allowed, red where not. Null hides it. */
  setPlacement(view: { x: number; z: number; y: number; range: number; ok: boolean } | null): void {
    this.placeDisc.visible = view !== null;
    this.placeRing.visible = view !== null && view.range > 0;
    if (!view) return;
    const color = view.ok ? this.placeWarm : this.placeBad;
    (this.placeDisc.material as THREE.MeshBasicMaterial).color.copy(color);
    (this.placeRing.material as THREE.MeshBasicMaterial).color.copy(color);
    this.placeDisc.position.set(view.x, view.y + 0.15, view.z);
    this.placeRing.position.set(view.x, Math.max(0.3, view.y * 0.5), view.z);
    this.placeRing.scale.setScalar(Math.max(1, view.range));
  }

  /** True once the captain's model has loaded. */
  get captainReady(): boolean {
    return this.captain.ready;
  }

  /** Lines up every character on Last Light's beach, facing the sea. */
  showLineup(cheer = false): void {
    if (this.lineup) return;
    const home = this.worldIslands[0]!;
    const set = new TroopSet(1);
    this.scene.add(set.group);
    // On the beach on the dock's side, facing out to sea; `cheer` shows a win's celebration.
    this.lineup = { set, x: home.x, z: home.z + home.radius * 0.7, heading: 0, cheer };
  }

  /** Where the lineup stands, while it is shown. */
  get lineupSpot(): { x: number; z: number } | null {
    return this.lineup;
  }

  /** Rebuilds the player's ship for the flagship's class (sloop, brig or galleon) and its costume. */
  setShip(shipClass: ShipClass, costume?: Costume): void {
    const look = `${shipClass}|${costume ? Object.values(costume).join(',') : ''}`;
    if (look === this.shipLook) return;
    this.shipLook = look;
    this.scene.remove(this.ship.group);
    this.ship.dispose();
    const atHelm = this.captain.group.parent !== null && this.captain.group.parent !== this.scene;
    this.ship = createShipModel(shipClass, false, costume);
    this.shipLight.color.copy(this.ship.lanternColor);
    this.scene.add(this.ship.group);
    if (atHelm) this.ship.group.add(this.captain.group);
  }

  /** Where the crew ashore are walking on Last Light, in the world (for the smoke test). */
  crewSpots(): Array<{ x: number; z: number }> {
    return this.garrisons.homeSpots();
  }

  /** Shows the captain's crew ashore walking about Last Light. */
  setHomeGarrison(counts: TroopCounts): void {
    this.garrisons.setHome(counts);
  }

  /** Draws the player's defenses on Last Light. */
  setHomeDefenses(views: readonly StructureView[]): void {
    this.homeDefenses.set(views);
    // The crew ashore walk round the towers (landing-parties 8.2).
    const home = this.worldIslands.find((i) => i.kind === 'home');
    if (home) this.garrisons.setHomeDefenses(views.filter((v) => v.type !== 'mine').map((v) => ({ x: v.x - home.x, z: v.z - home.z })));
  }

  /** Terrain height on an island in the open sea. */
  groundAt(islandId: number, x: number, z: number): number {
    return this.islands.groundAt(islandId, x, z);
  }

  /** Captured islands burn warm lanterns and lose their ghost lights. */
  setCapturedIslands(ids: readonly number[]): void {
    const set = new Set(ids);
    this.captured = set;
    this.islands.setCaptured(set);
    this.fortDefenses.set(this.fortViews.map((v) => (set.has(v.islandId) ? { ...v, destroyed: true } : v)));
    this.garrisons.setCaptured(set);
    this.glows.setCaptured(set);
    this.wisps.setCaptured(set);
  }

  /** Draws one frame. */
  render(frame: Frame): void {
    const { ship, time, dt } = frame;
    this.renderer.info.reset();
    if (dt > 0) this.fps += (1 / dt - this.fps) * Math.min(1, dt * 2);
    const sea = (x: number, z: number) => sampleWaveHeight(x, z, time);
    this.applyBloodMoon(frame.bloodMoon);

    // Float the ship on the same waves the sea shader draws.
    const fx = Math.sin(ship.heading);
    const fz = Math.cos(ship.heading);
    const px = Math.cos(ship.heading);
    const pz = -Math.sin(ship.heading);
    const bow = sea(ship.x + fx * 5, ship.z + fz * 5);
    const stern = sea(ship.x - fx * 5, ship.z - fz * 5);
    const port = sea(ship.x + px * 2, ship.z + pz * 2);
    const starboard = sea(ship.x - px * 2, ship.z - pz * 2);
    const heel = -ship.rudder * (ship.speed / SHIP.maxSpeed) * 0.12;
    const follow = 1 - Math.exp(-dt * 6);
    const sunk = frame.battle?.current.player.sunk ?? false;
    this.pitch += (Math.atan2(bow - stern, 10) - this.pitch) * follow;
    this.roll += (Math.atan2(port - starboard, 4) * 0.8 + heel + (sunk ? 0.9 : 0) - this.roll) * follow;
    this.bob += (((bow + stern + port + starboard) / 4) * 0.85 - (sunk ? 4 : 0) - this.bob) * follow;
    this.ship.group.position.set(ship.x, this.bob - 0.1, ship.z);
    this.ship.group.rotation.set(-this.pitch, ship.heading, this.roll, 'YXZ');
    this.ship.setSail(ship.sail);
    this.ship.animate(time);
    this.ship.group.updateMatrixWorld();
    this.placeCaptain(frame.captain ?? AT_HELM, time, dt, sunk);

    const sternLantern = this.ship.group.localToWorld(this.tmp.copy(this.ship.sternLantern));
    this.shipLight.position.copy(sternLantern);
    // A flame, not a bulb: the lantern breathes a little (held steady for reduced motion).
    const flicker = this.reducedMotion ? 1 : 0.9 + 0.06 * Math.sin(time * 9.1) + 0.04 * Math.sin(time * 23.7 + 1.3);
    this.shipLight.intensity = sunk ? 0 : 8 * flicker;
    this.glows.setMovable(0, sternLantern);
    this.ocean.setLight(0, sternLantern, 13, this.ship.lanternColor, sunk ? 0 : 0.4 * flicker);
    const bowLantern = this.ship.group.localToWorld(this.tmp.copy(this.ship.bowLantern));
    this.glows.setMovable(1, bowLantern);
    this.ocean.setLight(3, bowLantern, 9, this.ship.lanternColor, sunk ? 0 : 0.4);
    // Deep in a fog bank the night closes in; it lifts gently as the ship sails out.
    this.fogBoost += ((frame.battle ? 0 : (frame.fogBoost ?? 0)) - this.fogBoost) * Math.min(1, dt * 1.5);
    this.fog.density = this.fogDensity + this.fogBoost * BANK_FOG_DENSITY;
    this.seaEvents.group.visible = !this.battle && frame.sea !== undefined;
    if (frame.sea && !this.battle) this.seaEvents.update(frame.sea, time, this.rig.camera);

    if (this.battle && frame.battle) {
      const b = this.battle;
      const { prev, current, alpha, events } = frame.battle;
      b.update(prev, current, alpha, time, dt, this.scale, events, this.rig.camera);
      const keepStanding = !current.structures.find((s) => s.type === 'keep')?.destroyed;
      if (b.living) {
        this.lighthouseLight.position.copy(b.keepLantern).setY(b.keepLantern.y - 1.5);
        this.lighthouseLight.intensity = keepStanding ? 260 : 0;
        this.ocean.setLight(1, b.keepLantern, 110, this.lanternColor, keepStanding ? 0.8 : 0);
      } else {
        this.lighthouseLight.intensity = 0;
        this.ocean.setLight(1, b.keepLantern, 95, this.spectralColor, keepStanding ? 0.5 : 0);
      }
      const ghost = b.nearestGhost(current, ship.x, ship.z) ?? (!b.living && keepStanding ? b.keepLantern : null);
      this.ghostLight.intensity = ghost ? 60 : 0;
      if (ghost) {
        this.ghostLight.position.copy(ghost);
        this.ocean.setLight(2, ghost, 40, this.spectralColor, 0.9);
      } else {
        this.ocean.setLight(2, this.tmp.set(0, 0, 0), 0, this.spectralColor, 0);
      }
    } else {
      this.lighthouseLight.position.copy(this.lighthousePosition);
      this.lighthouseLight.intensity = 260;
      this.ocean.setLight(1, this.lighthouseLight.position, 110, this.lanternColor, 0.8);
      // Reuse one green light for whichever haunted island is closest.
      let nearest: LightAnchor | null = null;
      let best = Infinity;
      for (const anchor of this.spectralAnchors) {
        if (this.captured.has(anchor.islandId)) continue;
        const d = Math.hypot(anchor.position.x - ship.x, anchor.position.z - ship.z);
        if (d < best) {
          best = d;
          nearest = anchor;
        }
      }
      this.ghostLight.intensity = nearest ? 60 : 0;
      if (nearest) {
        this.ghostLight.position.copy(nearest.position);
        this.ocean.setLight(2, nearest.position, 40, this.spectralColor, 0.9);
      }
      this.glows.update(time, this.scale);
      this.wisps.update(time, this.scale);
      this.garrisons.update(time);
    }

    this.wake.update({ x: ship.x, z: ship.z, heading: ship.heading, speed: sunk ? 0 : ship.speed, maxSpeed: SHIP.maxSpeed }, dt, time, this.scale);
    // The camera keeps above the sea or the land, whichever is higher (it used to know only the sea).
    const surface = (x: number, z: number) => Math.max(sea(x, z), this.terrainAt(x, z));
    this.viewTarget = frame.cameraTarget ?? ship;
    this.rig.update(this.viewTarget, dt, time, frame.mode, surface, this.battle ? { x: 0, z: 0 } : undefined);
    this.sky.update(this.rig.camera, time);
    const camera = this.rig.camera.position;
    this.ocean.update(camera.x, camera.z, time);
    // Surf and shallows around the battle island, or the islands nearest the camera.
    this.shores.length = 0;
    if (this.battle) {
      this.shores.push(...this.battle.shores);
    } else {
      this.shores.push(...this.islands.shores);
      this.shores.sort((a, b) => Math.hypot(a.x - camera.x, a.z - camera.z) - Math.hypot(b.x - camera.x, b.z - camera.z));
    }
    this.ocean.setShores(this.shores);
    if (this.lineup) {
      const { set, x, z, heading, cheer } = this.lineup;
      set.lineup(x, z, heading, (px, pz) => this.islands.groundAt(this.worldIslands[0]!.id, px, pz), time, cheer);
    }

    // The night's small movements: bats over the haunted island (or the battle island) and across
    // the moon, and mist on the water that keeps off land.
    const focus = frame.cameraTarget ?? ship;
    this.bats.update(time, this.batIsland(focus.x, focus.z), this.rig.camera, MOON_DIRECTION, this.reducedMotion);
    this.mist.update(time, this.rig.camera, (x, z) => this.onLand(x, z));

    // Shadows cover the island in battle and follow the camera's target at sea.
    if (this.moonShadows) {
      if (this.battle) this.moonShadows.follow(0, 0);
      else this.moonShadows.follow(focus.x, focus.z);
      this.moonShadows.update(this.scene);
    }

    if (this.postfx) {
      this.postfx.setBlood(Math.max(0, this.lastBlood));
      this.postfx.render(dt, time);
    } else {
      this.renderer.render(this.scene, this.rig.camera);
    }
  }

  /** Puts the captain at the helm, on his feet, in the jolly boat or where he fell, in the pose that matches. */
  private placeCaptain(view: CaptainView, time: number, dt: number, sunk: boolean): void {
    const figure = this.captain;
    if (this.battle) this.battle.drawCaptain = !figure.ready;
    const ground = (x: number, z: number) => (this.battle ? this.battle.heightAt(x, z) : view.islandId >= 0 ? this.islands.groundAt(view.islandId, x, z) : 0);
    if (view.mode === 'helm') {
      if (figure.group.parent !== this.ship.group) this.ship.group.add(figure.group);
      figure.group.position.copy(this.ship.helm);
      figure.group.rotation.set(0, 0, 0);
      figure.setMode(sunk ? 'hidden' : 'helm', CAPTAIN_HELM_SCALE);
      figure.play(view.wave || view.cheer ? 'wave' : 'idle');
    } else {
      if (figure.group.parent !== this.scene) this.scene.add(figure.group);
      if (view.mode === 'boat') {
        figure.group.position.set(view.x, sampleWaveHeight(view.x, view.z, time) - 0.15, view.z);
        figure.setMode('boat', CAPTAIN_HELM_SCALE);
        figure.play('idle');
      } else if (view.mode === 'foot' || view.mode === 'fallen') {
        figure.group.position.set(view.x, ground(view.x, view.z), view.z);
        figure.setMode(view.mode === 'foot' ? 'foot' : 'helm', CAPTAIN_FOOT_SCALE);
        if (view.cheer && view.mode === 'foot') {
          // A win: wave, and every other 1.2 s swing the cutlass over the wave.
          figure.play('wave');
          const beat = Math.floor(time / 1.2);
          if (beat !== this.cheerBeat && beat % 2 === 1) figure.play('strike');
          this.cheerBeat = beat;
        } else {
          figure.play(view.mode === 'fallen' ? 'fall' : view.moving ? 'run' : 'idle');
          if (view.mode === 'foot' && view.struck !== this.lastStruck && view.struck >= 0) figure.play('strike');
        }
      } else {
        figure.setMode('hidden', 1);
      }
      figure.group.rotation.set(0, view.facing, 0);
    }
    this.lastStruck = view.struck;
    figure.update(dt);
  }

  /** The island the bats circle: the battle island, or the nearest haunted island within 600 m. */
  private batIsland(x: number, z: number): THREE.Vector3 | null {
    if (this.battle) return this.batFocus.set(0, 6, 0);
    let best: World['islands'][number] | null = null;
    let bestD = 600;
    for (const island of this.worldIslands) {
      if (island.kind !== 'haunted' || this.captured.has(island.id)) continue;
      const d = Math.hypot(island.x - x, island.z - z) - island.radius;
      if (d < bestD) {
        best = island;
        bestD = d;
      }
    }
    return best ? this.batFocus.set(best.x, 6, best.z) : null;
  }

  /** True on an island's land (with a margin), so the mist stays on the water. */
  private onLand(x: number, z: number): boolean {
    // Every hill's shore counts (island-shapes), the sea's islands' as the surf has them.
    const shores = this.battle ? this.battle.shores : this.islands.shores;
    return shores.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 10);
  }

  private applyBloodMoon(amount: number): void {
    const t = Math.round(Math.min(1, Math.max(0, amount)) * 100) / 100;
    if (t === this.lastBlood) return;
    this.lastBlood = t;
    const { mix, night, blood } = this;
    mix.top.lerpColors(night.top, blood.top, t);
    mix.horizon.lerpColors(night.horizon, blood.horizon, t);
    mix.moon.lerpColors(night.moon, blood.moon, t);
    mix.sky.lerpColors(night.sky, blood.sky, t);
    this.sky.setColors(mix.top, mix.horizon, mix.moon);
    this.ocean.setColors(mix.moon, mix.horizon, mix.top);
    this.fog.color.copy(mix.horizon);
    this.fogDensity = FOG_DENSITY + (BLOOD_FOG_DENSITY - FOG_DENSITY) * t;
    this.moon.color.copy(mix.moon);
    this.hemisphere.color.copy(mix.sky);
  }

  /** The screen's right-hand direction on the sea plane, as a unit vector, for stereo sound. */
  screenRight(): { x: number; z: number } {
    // The first column of the camera's world matrix is its local X axis in world space.
    const e = this.rig.camera.matrixWorld.elements;
    const x = e[0]!;
    const z = e[2]!;
    const length = Math.hypot(x, z);
    return length > 1e-6 ? { x: x / length, z: z / length } : { x: 1, z: 0 };
  }

  /** Where a world position lands on screen, in CSS pixels. */
  project(position: THREE.Vector3, out: ScreenPoint): ScreenPoint {
    this.projected.copy(position).project(this.rig.camera);
    const canvas = this.renderer.domElement;
    out.visible = this.projected.z > -1 && this.projected.z < 1 && Math.abs(this.projected.x) < 1.1 && Math.abs(this.projected.y) < 1.1;
    out.x = ((this.projected.x + 1) / 2) * canvas.clientWidth;
    out.y = ((1 - this.projected.y) / 2) * canvas.clientHeight;
    return out;
  }

  get labelAnchors(): readonly THREE.Vector3[] {
    return this.islands.labelAnchors;
  }

  /** The battle layer, while a battle is shown (for health-bar anchors). */
  get battleLayer(): BattleLayer | null {
    return this.battle;
  }

  getStats(): RenderStats {
    const info = this.renderer.info.render;
    return {
      drawCalls: info.calls,
      triangles: info.triangles,
      pointLights: this.pointLightCount,
      fps: Math.round(this.fps),
      pixelRatio: this.pixelRatio,
      postProcessing: this.postfx !== null,
      shadows: this.moonShadows !== null,
    };
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.exitBattle();
    this.rig.dispose();
    this.ocean.dispose();
    this.sky.dispose();
    this.islands.dispose();
    this.homeDefenses.dispose();
    this.fortDefenses.dispose();
    this.lineup?.set.dispose();
    this.citadel?.geometry.dispose();
    this.citadelMaterial.dispose();
    this.homePumpkins?.geometry.dispose();
    this.homePumpkinMaterial.dispose();
    this.garrisons.dispose();
    this.ship.dispose();
    this.captain.dispose();
    for (const marker of [this.placeDisc, this.placeRing]) {
      marker.geometry.dispose();
      (marker.material as THREE.Material).dispose();
    }
    this.seaEvents.dispose();
    this.postfx?.dispose();
    this.bats.dispose();
    this.mist.dispose();
    this.glows.dispose();
    this.wisps.dispose();
    this.wake.dispose();
    this.renderer.dispose();
  }
}
