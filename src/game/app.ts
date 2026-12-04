import { Sound } from '../audio/sound';
import type { Effect } from '../audio/synth';
import { BLOOD_MOON, FLEET, KRAKEN, SEA, SHIP, TICK_SECONDS, TROOPS, WORLD } from '../sim/balance';
import { angleDelta } from '../sim/math';
import { OrdersView } from '../ui/ordersView';
import { ORDERS, currentOrder, observe, readDone, writeDone, type OrderId } from './orders';
import { isRevealed, secondsToTicks, type BattleMode, type BattleResult, type BattleSetup, type BattleState, type InputEvent, type Loadout } from '../sim/battle';
import type { RewardLine } from '../sim/captureRewards';
import { hashSeed } from '../sim/rng';
import type { ShipState } from '../sim/ship';
import { createWorldState, generateWorld, isAground, shapeWorld, stepWorld, withHomeShape, type World, type WorldState } from '../sim/world';
import { ApiError } from '../net/backend';
import { Session } from '../net/session';
import { DEFENSES, ECONOMY, FORTS, LAND, REWARDS } from '../sim/balance';
import { DEFENSE_NAMES, SHIP_PART_NAMES, crewOf, defenseCost, homeSpots } from '../sim/base';
import { flagshipClass } from '../sim/fleet';
import { fortDifficulty, fortLayout, fortSetup, type DefenseType, type PlacedDefense } from '../sim/layout';
import { pickNearest } from '../render/pick';
import type { StructureView } from '../render/structureMeshes';
import { BasePanel } from '../ui/basePanel';
import { SidePanel, ago, duration } from '../ui/sidePanel';
import { fortToughness, starText } from '../sim/toughness';
import { TROOP_NAMES, TROOP_TYPES, type TroopCounts } from '../sim/troops';
import { LockerView } from '../ui/lockerView';
import { CREW_NAMES } from '../sim/crew';
import { capsFor, describeCost, type Resources } from '../sim/economy';
import { bloodMoonAt, fleetCanSail, moonEndsAt, moonIsUp } from '../sim/bloodMoon';
import { cauldronFill, pumpkinClock } from '../render/pumpkins';
import type { PublicProfile } from '../sim/profile';
import { generatePuzzle, type Orientation } from '../sim/puzzle';
import type { Island } from '../sim/world';
import { ContextPrompt, type PromptAction } from '../ui/prompt';
import { PuzzleView } from '../ui/puzzleView';
import { Toasts } from '../ui/toast';
import { GameRenderer, type CaptainView, type Quality, type RenderStats } from '../render/gameRenderer';
import { BattleHud } from '../ui/battleHud';
import { AccountPanel, type AccountTab } from '../ui/accountPanel';
import { CaptainBar } from '../ui/captainBar';
import { el } from '../ui/dom';
import { createHud, type Hud } from '../ui/hud';
import { createLayout, type HudLayout } from '../ui/layout';
import { createIntro, type Intro } from '../ui/intro';
import { LABEL_RANGE, createLabels, type Labels } from '../ui/labels';
import { createNotice, showFatal, type Notice } from '../ui/notice';
import { ResultScreen, type ResultInfo } from '../ui/resultScreen';
import { BattleRunner } from './battleRunner';
import { Keyboard } from './input';
import { interpolateShip } from './interpolate';
import { createFixedLoop, type FixedLoop } from './loop';
import { SeaEventsController } from './events';
import { costumeOf, COSTUME_SLOT_NAMES } from '../sim/costumes';
import { ABILITY_NAMES } from '../sim/abilities';
import { ambushSetup } from '../sim/sea';
import { canGoAshoreAtSea, capturedGround, captainFighting, captainTroop, lastLightGround, returnAboard, shoreWalkAtShore, startShoreWalk, stepShoreWalk, type ShoreGround, type ShoreWalk } from '../sim/captain';
import { farReach, homeShape, hullDiscs, landDiscs, shapeReach, shoreGap } from '../sim/shape';
import { battleWon, celebrants } from '../sim/victory';

/** How long a win's celebration plays before the result card (victory spec). Seconds; timing only, not a rule. */
const VICTORY_SECONDS = 3.6;
import { BASE_PAN_MARGIN } from '../render/cameraRig';
import { homeGround, placementProblem } from '../sim/placement';

export type Mode = 'intro' | 'sail' | 'battle';

export interface AppOptions {
  readonly quality: Quality;
  readonly seedText: string;
  readonly skipIntro: boolean;
  readonly scenario: string | null;
  /** Play offline even if a server answers (for testing the offline path). */
  readonly offline: boolean;
  /** No automatic ghost sieges from the shared Blood Moon (summoning still works). For tests and recording. */
  readonly calm: boolean;
  /** A new guest gets the fresh start instead of the demo base (guest-demo). For tests. */
  readonly fresh: boolean;
}

/** A battle to fight: its setup, what to show, and what to do with the outcome. */
export interface BattleTicket {
  readonly title: string;
  readonly objective: string;
  readonly setup: BattleSetup;
  /** A haunted fort's level, for drawing its walls; leave out for living islands. */
  readonly fortLevel?: number;
  /** Called with the live result and the recorded inputs; returns the result card to show. */
  readonly finish: (result: BattleResult, inputs: readonly InputEvent[]) => Promise<ResultInfo> | ResultInfo;
}

/** The starting loadout, used for practice battles. */
export const PRACTICE_LOADOUT: Loadout = { hull: 160, cannon: 1, salt: 1, barrel: 1, bats: 1, mortar: 1, gunner: 'living', navigator: 'living', boats: 1, shipClass: 'brig', escorts: ['sloop'], harpoon: 1, rockets: 1, ability: 'deadMansCall' };
/** A practice landing party with one of every kind, so judges meet the whole crew. */
export const PRACTICE_PARTY: TroopCounts = { buccaneer: 3, shieldbearer: 1, archer: 2, powderMonkey: 1, surgeon: 1, deckhand: 1 };

const SIEGE_FAST_FORWARD = 4;
/** A haunted island can be attacked once its shore is this close, metres. */
const ATTACK_RANGE = 140;
const ORDERS_KEY = 'ghostlight.orders';
const ORDERS_HIDDEN_KEY = 'ghostlight.orders.hidden';

/** Reads a saved setting; private windows may refuse storage. */
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The setting then lasts for this visit only.
  }
}

export class App {
  readonly world: World;
  /** The world as the ship sails it: Last Light with the land the captain owns (island-shapes). */
  private seaWorld: World;
  /** Last Light's land as last drawn, to redraw it only when it changes. */
  private drawnLand = '';
  /** Choosing a spot on Last Light for a defense (free-placement): its type, and its slot when moving one. */
  private placing: { readonly type: DefenseType; readonly slot?: number } | null = null;
  private placeNotice!: Notice;
  private pressedAt: { x: number; y: number } | null = null;
  private lastPlacement: { x: number; z: number; ok: boolean; problem: string | null } | null = null;
  readonly renderer: GameRenderer;
  readonly keyboard: Keyboard;
  private readonly overlay: HTMLElement;
  private readonly layout: HudLayout;
  private readonly hud: Hud;
  private readonly labels: Labels;
  private readonly aground: Notice;
  private readonly slow: Notice;
  private readonly battleHud: BattleHud;
  private readonly results: ResultScreen;
  private readonly captainBar: CaptainBar;
  private readonly notice: Notice;
  private readonly prompt: ContextPrompt;
  private readonly puzzle: PuzzleView;
  readonly toasts: Toasts;
  /** Progress only happens in the standard sea; custom seeds are for exploring. */
  private readonly standardSea: boolean;
  /** True while a request to the server is in flight, so keys can't start two things at once. */
  private busy = false;
  private readonly basePanel: BasePanel;
  private readonly side: SidePanel;
  private readonly account: AccountPanel;
  /** While true in battle, the camera follows the fight ashore instead of the ship. */
  private watchFight = false;
  /** Whether this battle's landing has started, so the camera follows it only once. */
  private sawLanding = false;
  /** The captain on one of your islands at sea (null while he is aboard), and a tick ago. */
  private shoreWalk: ShoreWalk | null = null;
  private prevShoreWalk: ShoreWalk | null = null;
  /** The view heading while the captain is on foot: looking inland from where he landed. W walks that way. */
  private footView = 0;
  /** The captain's place in battle on the last frame, to turn the camera when it changes. */
  private captainPlace: string | null = null;
  private readonly fleetNotice: Notice;
  private readonly locker: LockerView;
  /** The open sea's events: flares, fog ambushes, drifters, maps, the kraken, callers and bargains. */
  private readonly events: SeaEventsController;
  /** How red the night is right now, easing toward the moon's state. */
  private bloodAmount = 0;
  /** When the ghost fleet reaches Last Light (local milliseconds), or null. */
  private fleetEta: number | null = null;
  private readonly intro: Intro | null;
  readonly sound = new Sound();
  private readonly ordersView: OrdersView;
  private ordersDone: Set<OrderId>;
  private ordersHidden: boolean;
  /** Orders carried out since the last frame (building, starting a siege or a raid). */
  private ordersDid: OrderId[] = [];
  /** True once the captain has loaded, so orders ticked from an old profile don't chime. */
  private ordersPrimed = false;
  /** The island whose fort report the player opened by clicking its label, or null. */
  private selected: number | null = null;
  /** Radians the ship has turned at sea this visit, for the steer order. */
  private turned = 0;
  private lastHeading: number | null = null;
  /** The signed-in captain, once the server (or offline save) has answered. */
  session: Session | null = null;
  private readonly loop: FixedLoop;
  private previous: WorldState;
  private current: WorldState;
  private runner: BattleRunner | null = null;
  private ticket: BattleTicket | null = null;
  private finishing = false;
  /** A won battle's celebration (victory spec): the camera's spot on the winners ashore, or the ship (null). */
  private cheering = false;
  private victoryFocus: { x: number; z: number } | null = null;
  private mode: Mode = 'intro';
  private time = 0;
  private slowFor = 0;
  private slowShown = false;
  private ready = false;

  constructor(
    root: HTMLElement,
    private readonly options: AppOptions,
    onSwitchQuality: () => void,
  ) {
    // Haunted islands get their coastlines; Last Light's shape follows the land the captain owns.
    this.world = shapeWorld(generateWorld(hashSeed(options.seedText)));
    this.seaWorld = this.world;
    this.previous = createWorldState(this.world);
    this.current = this.previous;
    this.keyboard = new Keyboard(window);
    this.renderer = new GameRenderer(root, this.world, options.quality, () => {
      this.loop.stop();
      showFatal(root, 'The graphics stopped working', 'The browser lost its WebGL context, which can happen when the graphics driver restarts. Reload the page to keep sailing.', true);
    });

    this.overlay = el('div', 'overlay');
    root.append(this.overlay);
    // Everything sits in a column down each side, or small at the bottom centre (the owner's layout, Dec 2).
    this.layout = createLayout(this.overlay);
    this.hud = createHud(this.layout, options.quality, onSwitchQuality, [
      { label: 'Base (Tab)', title: 'Build defenses on Last Light and refit your ship', run: () => this.toggleBase() },
      { label: 'Raid (R)', title: "Attack another captain's island while they're away", run: () => void this.openRaids() },
      { label: 'Log (L)', title: 'Reports and the leaderboard', run: () => void this.openLog('reports') },
      { label: 'Summon the Blood Moon', title: 'Call the ghost fleet to Last Light now instead of waiting for the shared Blood Moon', run: () => void this.summon() },
      { label: () => (this.sound.enabled ? 'Sound: On' : 'Sound: Off'), title: 'Turn sound on or off (M)', run: () => this.toggleSound() },
      {
        label: () => (this.session && !this.session.guest ? this.session.profile.username! : 'Sign up / Log in'),
        title: 'Sign up to keep your captain on any device, log in to one you saved, or log out',
        run: () => this.toggleAccount(),
      },
    ]);
    this.labels = createLabels(this.overlay, this.world, (id) => this.selectIsland(id));
    this.aground = createNotice(this.layout.notes, 'notice-aground');
    this.slow = createNotice(this.layout.notes, 'notice-slow');
    this.battleHud = new BattleHud(
      this.layout,
      this.overlay,
      () => this.keyboard.requestRetreat(),
      (id) => {
        this.keyboard.lock = this.keyboard.lock === id ? 0 : id;
      },
      () => this.keyboard.requestLand(),
      () => this.keyboard.requestCaptain(),
      (code) => this.keyboard.tap(code),
    );
    this.results = new ResultScreen(this.overlay, (tone) => {
      if (tone !== 'neutral') this.sound.play(tone);
    });
    this.captainBar = new CaptainBar(this.layout.left, () => this.toggleAccount());
    this.notice = createNotice(this.layout.notes, 'notice-info');
    this.prompt = new ContextPrompt(this.layout.rightEnd);
    this.puzzle = new PuzzleView(this.overlay, (cue) => this.sound.play(cue));
    this.toasts = new Toasts(this.layout.right);
    const command = (path: string, body: Record<string, unknown>, done: string, effect: Effect = 'build') =>
      void this.guarded(async () => {
        await this.session?.request('POST', path, body);
        this.sound.play(effect);
        if (path === '/base/build') this.ordersDid.push('build');
        this.toasts.show(done, 'good', 3);
      });
    this.basePanel = new BasePanel(this.overlay, {
      build: (type, slot) => command('/base/build', { type, slot }, `${DEFENSE_NAMES[type]} built`),
      upgrade: (type, slot) => command('/base/upgrade', { type, slot }, `${DEFENSE_NAMES[type]} upgraded`),
      remove: (type, slot) => command('/base/remove', { type, slot }, `${DEFENSE_NAMES[type]} removed`),
      upgradeHome: () => command('/base/home', {}, 'Last Light grows stronger'),
      upgradeShip: (part) => command('/ship/upgrade', { part }, `${SHIP_PART_NAMES[part]} refitted`),
      cleanse: () => command('/chapel/cleanse', {}, 'The chapel takes the cursed gold', 'coin'),
      keepCrew: (role) => command('/crew/keep', { role }, `Your ghost ${CREW_NAMES[role]} stays aboard`, 'lit'),
      hireCrew: (role) => command('/crew/hire', { role }, `A new ${CREW_NAMES[role]} signs on`, 'coin'),
      recruit: (type, post) => command('/troops/recruit', { type, post }, `A ${TROOP_NAMES[type]} signs on ${post === 'ship' ? 'aboard' : 'ashore'}`, 'coin'),
      moveTroop: (type, from) => command('/troops/move', { type, from }, `A ${TROOP_NAMES[type]} goes ${from === 'ship' ? 'ashore' : 'aboard'}`),
      buyShip: (shipClass) => command('/fleet/buy', { shipClass }, `A new ${FLEET.classes[shipClass].name} joins your fleet`, 'coin'),
      setFlagship: (index) => command('/fleet/flagship', { index }, 'You take command of a new flagship'),
      setEscort: (index, sail) => command('/fleet/escort', { index, sail }, sail ? 'The ship will sail with you' : 'The ship stays in port'),
      dismissTroop: (type, from) => command('/troops/dismiss', { type, from }, `A ${TROOP_NAMES[type]} leaves your crew`),
      setAbility: (ability) => command('/captain/ability', { ability }, `${ABILITY_NAMES[ability]} is your power. Press X in battle.`, 'lit'),
      setCostume: (slot, id) => command('/captain/costume', { slot, id }, `${COSTUME_SLOT_NAMES[slot]} changed`),
      place: (type) => this.beginPlacement(type),
      move: (type, slot) => this.beginPlacement(type, slot),
      buyLand: (plot) => command('/base/land', { plot }, `${LAND.plots.find((p) => p.id === plot)?.name ?? 'The land'} is yours. Last Light grows.`, 'coin'),
      close: () => this.toggleBase(false),
    });
    this.events = new SeaEventsController(
      {
        world: this.world,
        session: () => this.session,
        standardSea: options.seedText === WORLD.defaultSeed,
        calm: options.calm,
        free: () => this.mode === 'sail' && !this.busy && !this.puzzle.visible && !this.results.visible && !this.locker.visible && !this.basePanel.visible,
        ship: () => this.current.ship,
        groundAt: (id, x, z) => this.renderer.groundAt(id, x, z),
        guarded: (action) => this.guarded(action),
        startBattle: (ticket) => this.startBattle(ticket),
        toast: (text, tone, seconds) => this.toasts.show(text, tone, seconds),
        play: (effect) => this.sound.play(effect),
        showResult: (info) => this.results.show({ ...info, actions: info.actions.length ? info.actions : [{ label: 'Back to the sea', primary: true, run: () => this.results.hide() }] }),
        fleetComing: () => this.fleetEta !== null,
        stopFleet: () => {
          this.fleetEta = null;
          this.fleetNotice.show(null);
        },
        battleLines: (result) => battleLines(result, this.runner?.current.setup.mode ?? 'assault'),
      },
      this.layout.rightEnd,
      this.captainBar.column,
      this.layout.notes,
    );
    this.keyboard.on('KeyF', () => {
      if (this.mode === 'sail') this.events.fireFlare(this.time);
    });
    this.fleetNotice = createNotice(this.layout.notes, 'notice-fleet');
    this.placeNotice = createNotice(this.layout.notes, 'notice-place');
    // Choosing a spot: the marker follows the pointer, and a click (not a drag) places (free-placement).
    // In the base view a click on a defense picks it up to move it, and the pointer is a hand over one (free-placement 5).
    const canvas = this.renderer.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => (this.pressedAt = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointermove', (e) => {
      if (this.placing) this.showPlacement(e.clientX, e.clientY);
      else canvas.style.cursor = this.basePanel.visible && !this.pressedAt && this.defenseUnder(e.clientX, e.clientY) ? 'pointer' : '';
    });
    canvas.addEventListener('pointerup', (e) => {
      const from = this.pressedAt;
      this.pressedAt = null;
      if (!from || e.button !== 0 || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
      if (this.placing) void this.placeAt(e.clientX, e.clientY);
      else this.pickUpAt(e.clientX, e.clientY);
    });
    this.keyboard.on('KeyJ', () => {
      if (this.mode === 'sail' && !this.puzzle.visible && !this.results.visible && !this.locker.visible) this.toggleShore();
    });
    this.locker = new LockerView(this.overlay, this.renderer.renderer.domElement, {
      escape: () => void this.escapeLocker(),
      pay: () => void this.payFerryman(),
    });
    this.keyboard.on('Tab', () => this.toggleBase());
    this.side = new SidePanel(this.overlay, 'Raids and the Captain’s Log', () => this.side.close());
    this.keyboard.on('KeyR', () => {
      if (this.mode === 'sail') void (this.side.visible ? this.side.close() : this.openRaids());
    });
    this.keyboard.on('KeyL', () => {
      if (this.mode === 'sail') void (this.side.visible ? this.side.close() : this.openLog('reports'));
    });
    this.account = new AccountPanel(this.overlay, {
      register: async (username, password) => {
        await this.session!.register(username, password);
        this.account.close();
        this.toasts.show(`Welcome aboard, ${username}. Your captain is saved to your account.`, 'good', 4);
      },
      login: async (username, password) => {
        await this.session!.login(username, password);
        window.location.reload();
      },
      logout: () => {
        this.session?.logout();
        window.location.reload();
      },
      close: () => this.account.close(),
    });
    this.keyboard.on('Escape', () => {
      if (this.placing) {
        this.endPlacement();
        return;
      }
      this.account.close();
      this.side.close();
      this.toggleBase(false);
      this.selected = null;
    });
    this.keyboard.on('KeyM', () => this.toggleSound());
    this.keyboard.on('KeyT', () => this.cycleLock());
    // C: watch the fight ashore, or follow the ship again.
    this.keyboard.on('KeyC', () => {
      if (this.mode !== 'battle') return;
      this.watchFight = !this.watchFight;
      // Close in over the fight; back out to the usual battle view to follow the ship.
      if (this.watchFight) this.renderer.rig.setView(0.62, 22);
      else this.renderer.rig.setView(0.5, 52);
      this.toasts.show(this.watchFight ? 'Watching the fight ashore. Press C to follow your ship.' : 'Following your ship.', 'neutral', 2);
    });
    this.overlay.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('button')) this.sound.play('click');
    });
    this.ordersHidden = readStorage(ORDERS_HIDDEN_KEY) === '1';
    this.ordersDone = readDone(readStorage(ORDERS_KEY));
    this.ordersView = new OrdersView(this.captainBar.column, ORDERS.length, () => this.hideOrders());
    window.setInterval(() => {
      if (this.session) this.captainBar.set(this.session.profile, this.session.online, this.session.now());
    }, 30_000);
    this.standardSea = options.seedText === WORLD.defaultSeed;
    for (const code of ['Digit1', 'Digit2', 'Digit3']) {
      this.keyboard.on(code, () => {
        if (this.mode === 'sail' && !this.puzzle.visible && !this.results.visible && !this.locker.visible) this.prompt.press(code);
      });
    }
    window.setInterval(() => void this.collectTribute(), 60_000);
    Session.start(options.offline, options.fresh)
      .then((session) => {
        this.session = session;
        session.onChange((profile) => this.onProfile(profile));
        this.intro?.setAccount(session.guest ? null : session.profile.username!, session.profile.demo === true);
      })
      .catch((error: unknown) => {
        console.error(error);
        this.notice.show('Your captain could not be loaded. You can still sail; progress will not be saved.', {
          label: 'Retry',
          run: () => window.location.reload(),
        });
      });
    this.keyboard.on('KeyR', () => {
      if (this.mode === 'battle') this.keyboard.salt = !this.keyboard.salt;
    });

    this.keyboard.setEnabled(false);
    this.keyboard.onFirstSailingKey(() => this.setSail());
    const skip = options.skipIntro || options.scenario !== null;
    this.intro = skip
      ? null
      : createIntro(
          this.overlay,
          () => this.setSail(),
          [
          { label: 'Try a fort battle', run: () => this.startScenario('practice-fort') },
          { label: 'Fight the kraken', run: () => this.startScenario('practice-kraken') },
          {
            label: 'Summon the Blood Moon',
            run: () => {
              this.setSail();
              void this.summon();
            },
          },
          ],
          {
            signup: () => this.openAccountFromIntro('signup'),
            login: () => this.openAccountFromIntro('login'),
          },
        );
    if (skip) this.setSail();

    this.loop = createFixedLoop({
      tickSeconds: TICK_SECONDS,
      step: () => this.step(),
      render: (alpha, frameSeconds) => this.render(alpha, frameSeconds),
    });
    this.loop.start();
    if (options.scenario) this.startScenario(options.scenario);
  }

  /** The title screen's Sign up and Log in: set sail, then open the Account panel on that tab once the captain has loaded. */
  private openAccountFromIntro(tab: AccountTab): void {
    this.setSail();
    const open = () => (this.session ? this.toggleAccount(tab) : window.setTimeout(open, 200));
    open();
  }

  /** Opens or closes the Account panel. Only while sailing, so it never covers a battle. */
  private toggleAccount(tab?: AccountTab): void {
    if (this.account.visible && !tab) {
      this.account.close();
      return;
    }
    const session = this.session;
    if (!session || this.mode !== 'sail') return;
    this.side.close();
    this.toggleBase(false);
    this.account.show({ name: session.profile.name, username: session.profile.username, online: session.online, demo: session.profile.demo === true }, tab);
  }

  /** Leaves the title screen and hands control to the player. */
  setSail(): void {
    if (this.mode !== 'intro') return;
    this.mode = 'sail';
    this.intro?.hide();
    this.keyboard.setEnabled(true);
    this.hud.setVisible(true);
    this.labels.setVisible(true);
    this.captainBar.setVisible(this.session !== null);
  }

  /** Called whenever the captain's profile changes. */
  private onProfile(profile: PublicProfile): void {
    this.captainBar.set(profile, this.session?.online ?? false, this.session?.now() ?? Date.now());
    this.captainBar.setVisible(this.mode === 'sail');
    const captured = this.standardSea ? profile.captured : [];
    this.renderer.setCapturedIslands(captured);
    this.labels.setCaptured(captured);
    const land = [...(profile.land ?? [])].sort().join(',');
    if (land !== this.drawnLand) {
      this.drawnLand = land;
      this.seaWorld = withHomeShape(this.world, homeShape(profile.land));
      this.renderer.setHomeShape(homeShape(profile.land));
    }
    this.renderer.setHomeLevel(profile.homeLevel);
    this.renderer.setCauldron(cauldronFill(profile.resources.ectoplasm, capsFor(profile.homeLevel).ectoplasm));
    this.renderer.setHomeDefenses(this.homeViews(profile));
    this.renderer.setHomeGarrison(crewOf(profile).island);
    this.renderer.setShip(flagshipClass(profile), costumeOf(profile));
    this.basePanel.update(profile, this.session?.now() ?? Date.now());
    this.checkLocker();
  }

  /** Shows Davy Jones' Locker while the captain's ship lies on the seabed. */
  private checkLocker(): void {
    const sunk = this.session?.profile.sunk ?? false;
    if (sunk && this.mode === 'sail' && !this.puzzle.visible && !this.results.visible) {
      this.toggleBase(false);
      this.side.close();
      this.prompt.hide();
      this.keyboard.sailLevel = 0;
      this.keyboard.setEnabled(false);
      this.locker.show(this.session!.profile.resources);
    } else if (!sunk && this.locker.visible) {
      this.locker.hide();
      this.keyboard.setEnabled(true);
    }
  }

  /** Puts a freed ship back beside Last Light. */
  private washUp(): void {
    this.previous = createWorldState(this.world);
    this.current = this.previous;
    this.keyboard.sailLevel = 0;
    this.keyboard.setEnabled(true);
    this.renderer.rig.snap();
  }

  private async escapeLocker(): Promise<void> {
    const session = this.session;
    if (!session) return;
    await this.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; puzzleSeed: number; seconds: number } }>('POST', '/locker/escape');
      this.locker.show(session.profile.resources, true);
      const finish = async (orientation: Orientation[]) => {
        await this.guarded(async () => {
          const { outcome } = await session.request<{ outcome: { escaped: boolean; lost: number } }>('POST', '/locker/finish', { id: ticket.id, orientation });
          this.locker.hide();
          this.washUp();
          this.results.show(
            outcome.escaped
              ? { title: 'You rise from the deep', tone: 'win', lines: ['The beam lit every totem and the Ferryman let you go.', 'You wash up beside Last Light with nothing lost.'], actions: [{ label: 'Back to the sea', primary: true, run: () => {} }] }
              : { title: 'The sea took its toll', tone: 'loss', lines: [`You wash up beside Last Light, ${outcome.lost} gold lighter.`], actions: [{ label: 'Back to the sea', primary: true, run: () => {} }] },
          );
        });
        this.checkLocker();
      };
      this.puzzle.open(generatePuzzle(ticket.puzzleSeed), {
        title: "Escape Davy Jones' Locker",
        subtitle: 'Light every totem before the deep keeps you.',
        timeLimitSeconds: ticket.seconds,
        onSolved: (o) => void finish(o),
        onGiveUp: (o) => void finish(o),
        onTimeout: (o) => void finish(o),
      });
    });
  }

  private async payFerryman(): Promise<void> {
    const session = this.session;
    if (!session) return;
    await this.guarded(async () => {
      await session.request('POST', '/locker/pay');
      this.locker.hide();
      this.washUp();
      this.toasts.show('The Ferryman takes his fare and rows you back to Last Light.', 'good', 5);
    });
  }

  /** Calls up a personal Blood Moon; the fleet arrives a few seconds later. */
  private async summon(): Promise<void> {
    const session = this.session;
    if (!session || this.mode === 'battle' || this.locker.visible) return;
    if (!this.standardSea) {
      this.toasts.show('The ghost fleet only sails in the standard sea. Remove ?seed from the address.', 'bad', 6);
      return;
    }
    await this.guarded(async () => {
      await session.request('POST', '/ghosts/summon');
      this.toasts.show('The moon turns red. The ghost fleet is coming for Last Light!', 'bad', 5);
      this.fleetEta = Date.now() + BLOOD_MOON.summonWarningSeconds * 1000;
      this.sound.play('bell');
    });
  }

  /** Watches the moon: reddens the night, warns of the fleet and starts the siege when it arrives. */
  private watchMoon(frameSeconds: number): void {
    const session = this.session;
    const now = session?.now() ?? Date.now();
    const up = session ? moonIsUp(session.profile, now) && this.standardSea : false;
    this.bloodAmount += ((up ? 1 : 0) - this.bloodAmount) * Math.min(1, frameSeconds * 0.8);
    if (!session) return;
    const moon = bloodMoonAt(now);
    // The pumpkin clock (pumpkins 4): Last Light's lighthouse pumpkins light as the Blood Moon nears.
    const lit = pumpkinClock(now, up);
    this.renderer.setPumpkinClock(lit);
    const clock = (ms: number) => {
      const s = Math.max(0, Math.ceil(ms / 1000));
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    if (!up) {
      this.captainBar.setMoon(`Blood Moon rises in ${clock(moon.nextStart - now)} · ${lit} of 6 pumpkins lit`, false);
      this.fleetEta = null;
      this.fleetNotice.show(null);
      return;
    }
    const summoned = session.profile.summonedUntil > now;
    const sail = fleetCanSail(session.profile, now) && (summoned || !this.options.calm);
    if (!sail || session.profile.sunk) {
      this.captainBar.setMoon(`Blood Moon for ${clock(moonEndsAt(session.profile, now) - now)} · Last Light rests`, true);
      this.fleetEta = null;
      this.fleetNotice.show(null);
      return;
    }
    if (this.mode !== 'sail' || this.puzzle.visible || this.results.visible || this.busy) return;
    if (this.fleetEta === null) {
      this.fleetEta = Date.now() + BLOOD_MOON.warningSeconds * 1000;
      this.sound.play('bell');
    }
    const left = this.fleetEta - Date.now();
    this.captainBar.setMoon(`Blood Moon · the ghost fleet reaches Last Light in ${clock(left)}`, true);
    this.fleetNotice.show(`The ghost fleet sails for Last Light. It arrives in ${Math.max(0, Math.ceil(left / 1000))} s.`, {
      label: 'Defend now',
      run: () => void this.defend(),
    });
    if (left <= 0) void this.defend();
  }

  /** The siege of Last Light, fought under the Blood Moon. */
  private async defend(): Promise<void> {
    const session = this.session;
    if (!session || this.mode !== 'sail') return;
    this.fleetEta = null;
    this.fleetNotice.show(null);
    this.toggleBase(false);
    this.side.close();
    await this.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup } }>('POST', '/ghosts/defend');
      this.ordersDid.push('moon');
      this.startBattle({
        title: 'The ghost fleet comes for Last Light',
        objective: 'Sink every ghost before they put out the lighthouse. R loads Salt Shot.',
        setup: ticket.setup,
        finish: async (_live, inputs) => {
          const { outcome } = await session.request<{ outcome: GhostOutcome }>('POST', '/ghosts/finish', { id: ticket.id, inputs });
          const { result, taken, rewards } = outcome;
          const held = !result.keepDestroyed;
          const lines = battleLines(result, 'siege');
          lines.push(`+${rewards.cursedGold} cursed gold, +${rewards.ectoplasm} ectoplasm from the wrecks`);
          if (taken.gold + taken.cursedGold + taken.ectoplasm > 0) lines.push(`The ghosts carried off ${taken.gold + taken.cursedGold} gold and ${taken.ectoplasm} ectoplasm.`);
          lines.push('Last Light rests until the next Blood Moon.');
          return { title: held ? 'Last Light holds' : 'The lighthouse went dark', tone: held ? 'win' : 'loss', lines, actions: [] };
        },
      });
    });
  }

  /** Where the base view aims before any pan: the middle of Last Light's land, 20 m east so it clears the panel. */
  private homeViewCentre(home: { readonly x: number; readonly z: number }): { x: number; z: number } {
    const discs = landDiscs(WORLD.homeIslandRadius, homeShape(this.session?.profile.land), 1, home);
    const minX = Math.min(...discs.map((d) => d.x - d.r));
    const maxX = Math.max(...discs.map((d) => d.x + d.r));
    const minZ = Math.min(...discs.map((d) => d.z - d.r));
    const maxZ = Math.max(...discs.map((d) => d.z + d.r));
    return { x: (minX + maxX) / 2 + 20, z: (minZ + maxZ) / 2 };
  }

  /** The captain's defenses as they stand on Last Light in the open sea. */
  private homeViews(profile: PublicProfile): StructureView[] {
    const home = this.world.islands[0]!;
    // Each defense at its spot, or its slot position (free-placement): what you see is what fights.
    return homeSpots(profile).map(({ d, ...p }) => {
      const mine = d.type === 'mine';
      const x = home.x + p.x;
      const z = home.z + p.z;
      return { type: d.type, level: d.level, x, y: mine ? -0.15 : this.renderer.groundAt(home.id, x, z), z, facing: Math.atan2(p.x, p.z), destroyed: false, visible: true };
    });
  }

  /** Lists islands to raid. */
  private async openRaids(): Promise<void> {
    const session = this.session;
    if (!session || this.mode !== 'sail' || this.puzzle.visible || this.results.visible || this.locker.visible) return;
    this.toggleBase(false);
    await this.guarded(async () => {
      const { targets, now } = await session.request<{ targets: RaidTarget[]; now: number }>('GET', '/raids/targets');
      const rows = targets.map((t) => this.raidRow(t, now));
      const intro = el('p', 'sp-note', 'You fight a copy of their island; they can be away. Half the island earns a star, its lighthouse a second, everything a third. You take up to 30% of their storage.');
      // A demo guest raids demo islands and other demo guests only, and has no username search (guest-demo).
      const demo = session.profile.demo === true;
      const top = demo
        ? [el('p', 'sp-note sp-demo', 'Demo islands are big bases for guests playing the demo, and are never protected. Demo guests raid them, rivals and other demo guests; sign up to raid other captains.')]
        : [this.raidSearch()];
      this.side.show('Raid an island', [...top, intro, ...rows]);
    });
  }

  /** One island in the raid list: who, how tough, what it could lose, and a Raid button. */
  private raidRow(t: RaidTarget, now: number): HTMLElement {
    const row = el('div', 'sp-row');
    const who = t.kind === 'rival' ? `Captain ${t.name}` : t.kind === 'demo' ? `Captain ${t.name} (demo island)` : `Captain ${t.name} (a real player)`;
    const title = el('div', 'sp-row-title', who);
    const stars = el('span', 'toughness', ` ${starText(t.toughness)}`);
    stars.title = `Toughness ${t.toughness} of 5`;
    stars.setAttribute('aria-label', `Toughness ${t.toughness} of 5`);
    title.append(stars);
    row.append(
      title,
      el('p', 'sp-row-detail', `Island level ${t.homeLevel}, ${t.defenses} ${t.defenses === 1 ? 'defense' : 'defenses'}, ${t.infamy} infamy. Could lose up to ${t.loot.gold} gold and ${t.loot.ectoplasm} ectoplasm.`),
    );
    const shielded = (t.protectedUntil ?? 0) > now;
    const raid = el('button', 'bp-action', shielded ? `Protected for ${duration((t.protectedUntil ?? 0) - now)}` : `Raid ${t.name}`);
    raid.type = 'button';
    raid.disabled = shielded;
    raid.addEventListener('click', () => void this.startRaid(t.id));
    row.append(raid);
    return row;
  }

  /** Find a captain by username, to raid them. */
  private raidSearch(): HTMLElement {
    const form = el('form', 'sp-search');
    const input = el('input', 'ac-input');
    input.type = 'search';
    input.placeholder = 'Find a captain by username';
    input.setAttribute('aria-label', 'Find a captain by username');
    input.maxLength = 16;
    input.spellcheck = false;
    const go = el('button', 'ghost-button', 'Find');
    go.type = 'submit';
    const found = el('div', 'sp-found');
    form.append(input, go, found);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const session = this.session;
      const name = input.value.trim();
      if (!session || !name) return;
      session
        .request<{ target: RaidTarget; now: number }>('GET', `/raids/find/${encodeURIComponent(name)}`)
        .then(({ target, now }) => found.replaceChildren(this.raidRow(target, now)))
        .catch((e: unknown) => found.replaceChildren(el('p', 'ac-error', e instanceof Error ? e.message : 'Nobody answered.')));
    });
    return form;
  }

  private async startRaid(targetId: string): Promise<void> {
    const session = this.session;
    if (!session) return;
    this.side.close();
    await this.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup; targetName: string } }>('POST', '/raids/start', { targetId });
      this.ordersDid.push('raid');
      this.startBattle({
        title: `Raid on Captain ${ticket.targetName}`,
        objective: 'Destroy what you can; the lighthouse counts three times. Sail close and press L (or the Land button) to send your troops ashore.',
        setup: ticket.setup,
        finish: async (_live, inputs) => {
          const { outcome } = await session.request<{ outcome: RaidOutcome }>('POST', '/raids/finish', { id: ticket.id, inputs });
          const { result, loot } = outcome;
          const lines = battleLines(result, 'assault');
          lines.push(`Loot: ${loot.gold + loot.cursedGold} gold${loot.cursedGold ? ` (${loot.cursedGold} of it cursed)` : ''}, ${loot.ectoplasm} ectoplasm`);
          lines.push(`Infamy +${REWARDS.infamyPerStar * result.stars}`);
          return {
            title: result.stars > 0 ? `You raided Captain ${outcome.targetName}` : `Captain ${outcome.targetName}'s island held`,
            tone: result.stars > 0 ? 'win' : 'loss',
            stars: result.stars,
            lines,
            actions: [],
          };
        },
      });
    });
  }

  /** The Captain's Log: reports and the leaderboard. */
  private async openLog(tab: 'reports' | 'bounties' | 'maps' | 'leaderboard'): Promise<void> {
    const session = this.session;
    if (!session || this.mode !== 'sail' || this.locker.visible) return;
    this.toggleBase(false);
    const tabs = [
      { id: 'reports', label: 'Reports' },
      { id: 'bounties', label: 'Bounties' },
      { id: 'maps', label: 'Maps' },
      { id: 'leaderboard', label: 'Leaderboard' },
    ];
    const switchTab = (id: string) => void this.openLog(id === 'leaderboard' || id === 'bounties' || id === 'maps' ? id : 'reports');
    if (tab === 'maps') {
      const maps = this.events.maps();
      const rows: HTMLElement[] = maps.length
        ? maps.map((m, i) => {
            const row = el('div', 'sp-row sp-row-good');
            row.append(el('div', 'sp-row-title', `Treasure map ${i + 1}`), ...m.lines.map((line) => el('p', 'sp-row-detail', line)));
            return row;
          })
        : [el('p', 'sp-note', 'No maps yet. Board drifting ships, capture forts, win raids or give a trick-or-treater a treat, and a torn map may turn up.')];
      rows.push(el('p', 'sp-note', `You can hold ${SEA.maxMaps} maps. Sail to the shore the riddle names: a glowing X shows within ${SEA.sight} m, or under a flare (F). Press 2 there to dig.`));
      this.side.show('Captain’s Log', rows, tabs, 'maps', switchTab);
      return;
    }
    if (tab === 'bounties') {
      await this.guarded(async () => {
        const { bounties } = await session.request<{ bounties: Array<{ id: string; text: string; goal: number; progress: number; done: boolean; claimed: boolean; gold: number; ectoplasm: number }> }>('GET', '/bounties');
        const rows: HTMLElement[] = bounties.map((b) => {
          const row = el('div', `sp-row${b.claimed ? ' sp-row-neutral' : b.done ? ' sp-row-good' : ''}`);
          row.append(el('div', 'sp-row-title', b.text), el('p', 'sp-row-detail', `${b.progress} of ${b.goal}. Pays ${b.gold} gold and ${b.ectoplasm} ectoplasm.`));
          if (b.claimed) row.append(el('p', 'sp-row-detail', 'Paid.'));
          else if (b.done) {
            const claim = el('button', 'bp-action', `Claim ${b.gold} gold`);
            claim.type = 'button';
            claim.addEventListener('click', () => void this.claimBounty(b.id));
            row.append(claim);
          }
          return row;
        });
        rows.push(el('p', 'sp-note', 'Three new bounties every day (UTC). Only what you do after the day begins counts.'));
        this.side.show('Captain’s Log', rows, tabs, 'bounties', switchTab);
      });
      return;
    }
    if (tab === 'reports') {
      const now = session.now();
      const reports = session.profile.reports;
      const rows = reports.length
        ? reports.map((r) => {
            const row = el('div', `sp-row sp-row-${r.tone}`);
            row.append(el('div', 'sp-row-title', r.title), el('p', 'sp-row-detail', `${r.detail} (${ago(now - r.at)})`));
            if (r.from) {
              const back = el('button', 'bp-action', `Raid ${r.from.name} back`);
              back.type = 'button';
              back.addEventListener('click', () => void this.startRaid(r.from!.id));
              row.append(back);
            }
            return row;
          })
        : [el('p', 'sp-note', 'Nothing yet. Capture an island, raid a rival or survive a Blood Moon, and it will be written here.')];
      this.side.show('Captain’s Log', rows, tabs, 'reports', switchTab);
      return;
    }
    await this.guarded(async () => {
      const board = await session.request<{ entries: LeaderboardEntry[]; you: { rank: number; infamy: number; of: number } }>('GET', '/leaderboard');
      const rows: Node[] = board.entries.map((e) => {
        const row = el('div', `sp-rank${e.you ? ' sp-rank-you' : ''}`);
        row.append(el('span', undefined, `${e.rank}.`), el('span', undefined, `Captain ${e.name}${e.kind === 'rival' ? '' : ' (player)'}${e.you ? ' (you)' : ''}`), el('span', undefined, `${e.infamy} infamy`));
        return row;
      });
      rows.push(el('p', 'sp-note', `You are number ${board.you.rank} of ${board.you.of} with ${board.you.infamy} infamy. Infamy comes from captures (+${REWARDS.infamyPerCapture}), raid stars (+${REWARDS.infamyPerStar} each) and sinking ghost ships.`));
      if (session.profile.demo === true) rows.push(el('p', 'sp-note sp-demo', 'Demo guests only see themselves here: other captains never see a demo guest on their leaderboard. Sign up to join it.'));
      this.side.show('Captain’s Log', rows, tabs, 'leaderboard', switchTab);
    });
  }

  private async claimBounty(id: string): Promise<void> {
    const session = this.session;
    if (!session) return;
    await this.guarded(async () => {
      const { paid } = await session.request<{ paid: { gold: number; ectoplasm: number } }>('POST', '/bounties/claim', { id });
      this.sound.play('coin');
      this.toasts.show(`Bounty paid: +${paid.gold} gold, +${paid.ectoplasm} ectoplasm`, 'good', 4);
    });
    void this.openLog('bounties');
  }

  /** Opens or closes the base panel. The camera flies to Last Light while it is open. */
  toggleBase(open = !this.basePanel.visible): void {
    if (open) {
      if (this.mode !== 'sail' || !this.session || this.puzzle.visible || this.results.visible || this.locker.visible) return;
      this.side.close();
      this.keyboard.sailLevel = 0;
      this.keyboard.setEnabled(false);
      this.prompt.hide();
      this.labels.setVisible(false);
      // Far enough to see the land Last Light owns; drag pans over it, kept near its shores.
      const shape = homeShape(this.session.profile.land);
      const home = this.world.islands[0]!;
      this.renderer.rig.setView(0.75, Math.min(130, 70 + (shapeReach(shape) - 1) * 45));
      this.renderer.rig.setPanArea(landDiscs(WORLD.homeIslandRadius, shape, 1, home).map((d) => ({ ...d, r: d.r + BASE_PAN_MARGIN })));
      this.basePanel.open(this.session.profile, this.session.now());
      // The bottom strip moves right of the panel, so placing's words stay readable.
      this.overlay.classList.add('base-open');
    } else if (this.basePanel.visible) {
      this.endPlacement();
      this.basePanel.close();
      this.overlay.classList.remove('base-open');
      this.keyboard.setEnabled(true);
      this.labels.setVisible(true);
      this.renderer.rig.setPanArea(null);
      this.renderer.rig.setView(0.3, 30);
    }
  }

  /** A message that is safe to show for a failed request. */
  private messageOf(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    console.error(error);
    return 'The tide turned and the message was lost. Try again.';
  }

  /** Runs a server request with the busy flag set, showing any failure as a toast. */
  private async guarded(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await action();
    } catch (error) {
      this.toasts.show(this.messageOf(error), 'bad', 6);
    } finally {
      this.busy = false;
    }
  }

  private async collectTribute(): Promise<void> {
    const session = this.session;
    const due = session?.profile.cleanse && session.profile.cleanse.readyAt <= session.now();
    if (!session || (session.profile.captured.length === 0 && !due) || this.busy) return;
    try {
      const { gold, cleansed } = await session.request<{ gold: number; cleansed: number }>('POST', '/collect');
      if (gold > 0) {
        this.sound.play('coin');
        this.toasts.show(`+${gold} gold in tribute from your islands`, 'good');
      }
      if (cleansed > 0) {
        this.sound.play('coin');
        this.toasts.show(`The chapel returns ${cleansed} gold, cleansed of its curse`, 'good', 4);
      }
    } catch {
      // Tribute waits for the next minute.
    }
  }

  /** Place (a type) or Move (a defense): choose its spot on Last Light with the pointer (free-placement). */
  private beginPlacement(type: DefenseType, slot?: number): void {
    if (!this.session || !this.basePanel.visible) return;
    this.placing = slot === undefined ? { type } : { type, slot };
    this.renderer.rig.hold = true;
    this.placeNotice.show(`${slot === undefined ? 'Place' : 'Move'} the ${DEFENSE_NAMES[type]}: click a spot on Last Light. Esc cancels.`, { label: 'Cancel', run: () => this.endPlacement() });
  }

  private endPlacement(): void {
    if (!this.placing) return;
    this.placing = null;
    this.renderer.rig.hold = false;
    this.renderer.setPlacement(null);
    this.placeNotice.show(null);
  }

  /** The spot under the pointer and what's wrong with it, if anything. */
  private placementAt(clientX: number, clientY: number): { x: number; z: number; y: number; problem: string | null } | null {
    const placing = this.placing;
    const session = this.session;
    if (!placing || !session) return null;
    const p = this.renderer.pickHome(clientX, clientY);
    if (!p) return null;
    const profile = session.profile;
    const mine = placing.type === 'mine';
    const others = homeSpots(profile).filter((s) => (s.d.type === 'mine') === mine && !(s.d.type === placing.type && s.d.slot === placing.slot));
    return { ...p, problem: placementProblem(placing.type, p.x, p.z, homeGround(profile.land), others) };
  }

  /** The marker and the words in the bottom strip, as the pointer moves. */
  private showPlacement(clientX: number, clientY: number): void {
    const placing = this.placing;
    const at = this.placementAt(clientX, clientY);
    if (!placing || !at) {
      this.renderer.setPlacement(null);
      return;
    }
    const range = placing.type === 'mine' ? DEFENSES.mine.triggerRadius : DEFENSES[placing.type].range;
    this.renderer.setPlacement({ x: at.x, z: at.z, y: at.y, range, ok: at.problem === null });
    this.lastPlacement = { x: at.x, z: at.z, ok: at.problem === null, problem: at.problem };
    const name = DEFENSE_NAMES[placing.type];
    const what = placing.slot === undefined ? `Click to build the ${name} here (${describeCost(defenseCost(placing.type, 1))}).` : `Click to move the ${name} here (free).`;
    this.placeNotice.show(at.problem ?? `${what} Esc cancels.`, { label: 'Cancel', run: () => this.endPlacement() });
  }

  /** The defense drawn under the pointer in the base view, if any (free-placement 5.2). */
  private defenseUnder(clientX: number, clientY: number): PlacedDefense | null {
    const profile = this.session?.profile;
    if (!profile || !this.basePanel.visible || this.mode !== 'sail') return null;
    const spots = homeSpots(profile);
    const rect = this.renderer.renderer.domElement.getBoundingClientRect();
    const index = pickNearest(this.renderer.homeDefenseSegments(spots.map((s) => ({ x: s.x, z: s.z, type: s.d.type }))), clientX - rect.left, clientY - rect.top);
    return index === null ? null : spots[index]!.d;
  }

  /** A click on a defense in the base view picks it up: the move begins, as Move in the panel does. */
  private pickUpAt(clientX: number, clientY: number): void {
    const picked = this.defenseUnder(clientX, clientY);
    if (!picked) return;
    this.beginPlacement(picked.type, picked.slot);
    if (!this.placing) return;
    this.renderer.renderer.domElement.style.cursor = '';
    this.placeNotice.show(`Moving the ${DEFENSE_NAMES[picked.type]} (level ${picked.level}): click a clear spot on Last Light. Click it again or press Esc to leave it where it is.`, { label: 'Cancel', run: () => this.endPlacement() });
  }

  /** A click on a spot: build or move there, if the spot is allowed. */
  private async placeAt(clientX: number, clientY: number): Promise<void> {
    const placing = this.placing;
    // A click on the defense being moved puts it back (free-placement 5.3).
    const under = placing?.slot === undefined ? null : this.defenseUnder(clientX, clientY);
    if (placing && under && under.type === placing.type && under.slot === placing.slot) {
      this.endPlacement();
      this.toasts.show(`The ${DEFENSE_NAMES[placing.type]} stays where it was`, 'neutral', 2);
      return;
    }
    const at = this.placementAt(clientX, clientY);
    if (!placing || !at) return;
    if (at.problem) {
      this.toasts.show(at.problem, 'bad', 2.5);
      return;
    }
    const x = Math.round(at.x * 100) / 100;
    const z = Math.round(at.z * 100) / 100;
    this.endPlacement();
    const { type, slot } = placing;
    await this.guarded(async () => {
      await this.session?.request('POST', slot === undefined ? '/base/build' : '/base/move', slot === undefined ? { type, x, z } : { type, slot, x, z });
      this.sound.play('build');
      if (slot === undefined) this.ordersDid.push('build');
      this.toasts.show(slot === undefined ? `${DEFENSE_NAMES[type]} built` : `${DEFENSE_NAMES[type]} moved`, 'good', 3);
    });
  }

  /** The island whose shore is nearest, if within reach. */
  private nearbyIsland(): Island | null {
    const ship = this.current.ship;
    let best: Island | null = null;
    let bestDistance = ATTACK_RANGE;
    for (const island of this.seaWorld.islands) {
      // To the nearest land: a shaped island's hills count (island-shapes).
      const d = island.shape ? shoreGap(landDiscs(island.radius, island.shape, 1, island), ship.x, ship.z) : Math.hypot(island.x - ship.x, island.z - ship.z) - island.radius;
      if (d < bestDistance) {
        best = island;
        bestDistance = d;
      }
    }
    return best;
  }

  /** Shows what the captain can do at the nearest island. */
  private updatePrompt(): void {
    if (this.mode !== 'sail' || this.puzzle.visible || this.results.visible || this.basePanel.visible || this.locker.visible) {
      this.prompt.hide();
      return;
    }
    // Ashore, the prompt is about getting back to the ship.
    const walk = this.shoreWalk;
    if (walk) {
      const island = this.seaWorld.islands[walk.islandId]!;
      const name = island.kind === 'home' ? 'Last Light' : island.name;
      if (walk.place === 'rowing') this.prompt.show(`Rowing ashore to ${name}`, 'The jolly boat pulls for the beach.', []);
      else if (walk.place === 'returning') this.prompt.show('Rowing back to the ship', 'The jolly boat pulls for your ship.', []);
      else if (shoreWalkAtShore(walk, island)) this.prompt.show(`Ashore on ${name}`, 'W A S D walk. Your ship waits off the beach.', [{ code: 'KeyJ', key: 'J', label: 'Back to the ship', run: () => this.toggleShore() }]);
      else this.prompt.show(`Ashore on ${name}`, ['W A S D walk.', 'Walk to the shore to go back aboard.'], []);
      return;
    }
    // A fort report the player opened by clicking a label comes first, then a drifter or a dig spot.
    if (this.showFortReport()) return;
    const event = this.events.prompt();
    if (event) {
      this.prompt.show(event.title, event.lines, event.actions);
      return;
    }
    const island = this.nearbyIsland();
    const session = this.session;
    if (!island) {
      this.prompt.hide();
      return;
    }
    const actions: PromptAction[] = [];
    if (island.kind === 'home') {
      this.prompt.show('Last Light, your home', 'The lighthouse keeps the dead away while its lanterns burn.', [...this.homeActions(), ...this.ashoreActions(island)]);
      return;
    }
    if (!session) {
      this.prompt.show(island.name, 'Your captain is still being loaded…', actions);
      return;
    }
    if (!this.standardSea) {
      this.prompt.show(island.name, 'Captures need the standard sea. Remove ?seed from the address to play for real.', actions);
      return;
    }
    if (session.profile.captured.includes(island.id)) {
      this.prompt.show(`${island.name}, yours`, `Pays ${ECONOMY.tributePerMinute} gold a minute in tribute.`, [...actions, ...this.ashoreActions(island)]);
      return;
    }
    if (session.profile.sunk) {
      this.prompt.show(island.name, "Your ship lies in Davy Jones' Locker.", actions);
      return;
    }
    actions.push({ code: 'Digit1', key: '1', label: 'Attack the fort', run: () => void this.captureFort(island) });
    this.prompt.show(`${island.name}, haunted`, [fortDetail(island), 'Click its name for the full fort report.'], actions);
  }

  /** Clicking a haunted island's label opens its fort report; clicking it again closes it. */
  private selectIsland(id: number): void {
    if (this.mode !== 'sail') return;
    this.selected = this.selected === id ? null : id;
  }

  /** The fort report for the selected island, if it is still worth showing. Returns false when there is none. */
  private showFortReport(): boolean {
    const id = this.selected;
    const session = this.session;
    const island = id === null ? undefined : this.world.islands[id];
    if (!island || !session || island.kind !== 'haunted' || !this.standardSea || session.profile.captured.includes(island.id)) {
      this.selected = null;
      return false;
    }
    const ship = this.current.ship;
    const away = Math.hypot(island.x - ship.x, island.z - ship.z) - island.radius;
    if (away > LABEL_RANGE) {
      this.selected = null;
      return false;
    }
    const lines = fortReport(island);
    const actions: PromptAction[] = [];
    if (session.profile.sunk) lines.push("Your ship lies in Davy Jones' Locker.");
    else if (away <= ATTACK_RANGE) actions.push({ code: 'Digit1', key: '1', label: 'Attack the fort', run: () => void this.captureFort(island) });
    else lines.push(`Sail ${Math.ceil((away - ATTACK_RANGE) / 10) * 10} m closer to attack.`);
    this.prompt.show(`${island.name} · fort ${fortDifficulty(island)} of ${FORTS.levels}`, lines, actions);
    return true;
  }

  /** Ticks off the captain's orders from what happened this frame, and shows the next one. */
  private updateOrders(): void {
    if (this.ordersHidden || !this.standardSea || this.mode !== 'sail') {
      this.ordersView.hide();
      return;
    }
    const ship = this.current.ship;
    if (this.lastHeading !== null) this.turned += Math.abs(angleDelta(this.lastHeading, ship.heading));
    this.lastHeading = ship.heading;
    const session = this.session;
    const profile = session?.profile ?? null;
    const island = this.nearbyIsland();
    const nearHaunted = island !== null && island.kind === 'haunted' && profile !== null && !profile.captured.includes(island.id);
    const next = observe(this.ordersDone, {
      sailLevel: this.keyboard.sailLevel,
      turned: this.turned,
      nearHaunted,
      did: this.ordersDid,
      captain: profile
        ? {
            captured: profile.captured.length,
            defenses: profile.defenses.length,
            demo: profile.demo === true,
            raidsWon: profile.stats.raidsWon,
            ghostRaidsRepelled: profile.stats.ghostRaidsRepelled,
            ghostShipsSunk: profile.stats.ghostShipsSunk,
          }
        : null,
    });
    this.ordersDid = [];
    if (next.size !== this.ordersDone.size) {
      this.ordersDone = next;
      writeStorage(ORDERS_KEY, writeDone(next));
      if (this.ordersPrimed) this.sound.play('order');
    }
    if (session) this.ordersPrimed = true;
    const current = currentOrder(this.ordersDone);
    if (current) this.ordersView.show(current.number, ORDERS.length, current.order.text, ORDERS.map((o) => this.ordersDone.has(o.id)));
    else this.ordersView.finish(() => this.hideOrders());
  }

  private hideOrders(): void {
    this.ordersHidden = true;
    writeStorage(ORDERS_HIDDEN_KEY, '1');
  }

  /** T in battle: lock the next target by distance from the ship; after the last one, let go. */
  private cycleLock(): void {
    const state = this.runner?.current;
    if (this.mode !== 'battle' || !state) return;
    const p = state.player.ship;
    const away = (t: { x: number; z: number }) => Math.hypot(t.x - p.x, t.z - p.z);
    const targets = lockable(state, true).sort((a, b) => away(a) - away(b) || a.id - b.id);
    const i = targets.findIndex((t) => t.id === this.keyboard.lock);
    this.keyboard.lock = i < 0 ? (targets[0]?.id ?? 0) : (targets[i + 1]?.id ?? 0);
  }

  private toggleSound(): void {
    const on = this.sound.toggle();
    this.toasts.show(on ? 'Sound on. Press M to turn it off.' : 'Sound off. Press M to turn it on.', 'neutral', 2.5);
  }

  /** Actions at Last Light. */
  protected homeActions(): PromptAction[] {
    return [{ code: 'Digit1', key: '1', label: 'Open your base', run: () => this.toggleBase(true) }];
  }

  private async captureFort(island: Island): Promise<void> {
    const session = this.session;
    if (!session) return;
    await this.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup } }>('POST', '/captures/start', { islandId: island.id });
      this.startBattle({
        title: `Assault on ${island.name}, a level ${fortDifficulty(island)} fort`,
        objective: fortObjective(ticket.setup),
        setup: ticket.setup,
        fortLevel: fortDifficulty(island),
        finish: async (_live, inputs) => {
          const { outcome } = await session.request<{ outcome: CaptureOutcome }>('POST', '/captures/finish', { id: ticket.id, inputs });
          return this.captureResult(island, outcome);
        },
      });
    });
  }

  private captureResult(island: Island, outcome: CaptureOutcome): ResultInfo {
    const lines = battleLines(outcome.result, 'assault');
    if (outcome.won) {
      const { rewards } = outcome;
      // Each part of the reward on its own line, as the server worked it out from its replay.
      const parts = rewards.lines.map((l) => `${l.label}: +${l.gold} gold${l.ectoplasm ? `, +${l.ectoplasm} ectoplasm` : ''}`);
      return {
        title: `${island.name} is yours`,
        tone: 'win',
        stars: outcome.result.stars,
        lines: [
          ...lines,
          ...parts,
          `In all: +${rewards.gold} gold, +${rewards.ectoplasm} ectoplasm${rewards.full ? ' (your storage is full, so some was left behind)' : ''}`,
          `It pays ${ECONOMY.tributePerMinute} gold a minute in tribute.`,
        ],
        actions: [],
      };
    }
    return { title: `${island.name} stays haunted`, tone: 'loss', stars: outcome.result.stars, lines, actions: [] };
  }

  private step(): void {
    if (this.mode === 'battle' && this.runner) {
      const runner = this.runner;
      const state = runner.current;
      // On his feet, WASD walk the captain relative to the camera; aboard, they sail the ship.
      this.keyboard.onFoot = captainTroop(state.captain, state.troops) !== null;
      this.keyboard.walkFrame = this.footView + this.renderer.rig.lookYaw;
      // A siege without a ship hurries on to dawn, unless the captain fights on ashore.
      const siegeWithoutShip = state.setup.mode === 'siege' && state.player.sunk && !captainFighting(state.captain);
      const ticks = siegeWithoutShip ? SIEGE_FAST_FORWARD : 1;
      for (let i = 0; i < ticks; i++) runner.step(this.keyboard.battleInput());
      if (runner.result && !this.finishing) this.finishBattle();
      return;
    }
    this.previous = this.current;
    let order = this.keyboard.shipInput();
    const walk = this.shoreWalk;
    if (walk) {
      // The captain is ashore at sea: the ship waits, sails furled, and WASD walk him.
      const island = this.seaWorld.islands[walk.islandId]!;
      this.prevShoreWalk = walk;
      this.keyboard.walkFrame = this.footView + this.renderer.rig.lookYaw;
      const next = stepShoreWalk(walk, island, this.mode === 'sail' && !this.basePanel.visible ? this.keyboard.walk() : 0, TICK_SECONDS, this.shoreGround(island));
      if (walk.place === 'rowing' && next?.place === 'ashore') this.toasts.show(`Ashore on ${island.kind === 'home' ? 'Last Light' : island.name}. W A S D walk; J at the shore takes you back aboard.`, 'neutral', 4);
      this.shoreWalk = next;
      if (!next) this.backAboardAtSea();
      order = { rudder: 0, sailLevel: 0 };
    }
    this.current = stepWorld(this.seaWorld, this.current, order, TICK_SECONDS);
  }

  /** What the captain walks round on one of your islands at sea: Last Light's barracks and towers, or a captured fort's wall. */
  private shoreGround(island: Island): ShoreGround | undefined {
    if (island.kind === 'home') {
      const profile = this.session?.profile;
      return lastLightGround(profile ? homeSpots(profile).filter((s) => s.d.type !== 'mine') : [], profile?.homeLevel ?? 1);
    }
    return island.kind === 'haunted' ? capturedGround(island) : undefined;
  }

  /** J at sea: over the side to one of your islands, or back aboard from its shore. */
  private toggleShore(): void {
    if (this.basePanel.visible) return;
    const walk = this.shoreWalk;
    if (walk) {
      if (walk.place !== 'ashore') return;
      const island = this.seaWorld.islands[walk.islandId]!;
      if (!shoreWalkAtShore(walk, island)) {
        this.toasts.show('Walk to the shore to go back aboard.', 'neutral', 2.5);
        return;
      }
      this.shoreWalk = returnAboard(walk, island, this.current.ship);
      this.prevShoreWalk = this.shoreWalk;
      return;
    }
    const island = this.nearbyIsland();
    if (!island) {
      this.toasts.show('Sail close to one of your islands to go ashore.', 'neutral', 2.5);
      return;
    }
    if (!this.ownsIsland(island)) {
      this.toasts.show('The dead hold this shore. Take the fort first.', 'bad', 3);
      return;
    }
    if (!canGoAshoreAtSea(island, this.current.ship, true)) {
      this.toasts.show('Sail closer to the shore to go ashore.', 'neutral', 2.5);
      return;
    }
    const next = startShoreWalk(island, this.current.ship, this.shoreGround(island));
    this.shoreWalk = next;
    this.prevShoreWalk = next;
    // Look inland from where he lands; W walks that way.
    this.footView = Math.atan2(island.x - next.x, island.z - next.z);
    this.keyboard.onFoot = true;
    this.keyboard.sailLevel = 0;
    this.renderer.rig.setView(0.34, 15);
    this.hud.setKeys('foot');
    this.toasts.show('Your captain rows ashore.', 'neutral', 2.5);
  }

  /** The captain is back at the helm at sea. */
  private backAboardAtSea(): void {
    this.shoreWalk = null;
    this.prevShoreWalk = null;
    this.keyboard.onFoot = false;
    this.renderer.rig.setView(0.3, 30);
    this.hud.setKeys('sail');
  }

  /** Last Light and the forts you have taken. */
  private ownsIsland(island: Island): boolean {
    return island.kind === 'home' || (this.session?.profile.captured.includes(island.id) ?? false);
  }

  /** J's prompt action by one of your islands, when the ship is close enough. */
  private ashoreActions(island: Island): PromptAction[] {
    return canGoAshoreAtSea(island, this.current.ship, this.ownsIsland(island)) ? [{ code: 'KeyJ', key: 'J', label: 'Go ashore', run: () => this.toggleShore() }] : [];
  }

  /** Where the captain is at sea, interpolated: at the helm, in the jolly boat or on foot. */
  private seaCaptain(alpha: number): CaptainView {
    const w = this.shoreWalk;
    if (!w) return { mode: 'helm', x: 0, z: 0, facing: 0, islandId: -1, moving: false, struck: -1, wave: this.mode === 'intro' };
    const p = this.prevShoreWalk ?? w;
    if (w.place === 'ashore') {
      const from = p.place === 'ashore' ? p : w;
      return { mode: 'foot', x: from.x + (w.x - from.x) * alpha, z: from.z + (w.z - from.z) * alpha, facing: w.facing, islandId: w.islandId, moving: w.moving, struck: -1 };
    }
    const now = 1 - w.left / w.total;
    const before = p.place === w.place && p.total === w.total ? 1 - p.left / p.total : now;
    const share = Math.min(1, Math.max(0, before + (now - before) * alpha));
    return {
      mode: 'boat',
      x: w.fromX + (w.x - w.fromX) * share,
      z: w.fromZ + (w.z - w.fromZ) * share,
      facing: Math.atan2(w.x - w.fromX, w.z - w.fromZ),
      islandId: w.islandId,
      moving: false,
      struck: -1,
    };
  }

  /** Where the captain is in battle, interpolated between the last two ticks. */
  private battleCaptain(prev: BattleState, current: BattleState, alpha: number): CaptainView {
    const c = current.captain;
    const helm: CaptainView = { mode: 'helm', x: 0, z: 0, facing: 0, islandId: -1, moving: false, struck: -1 };
    if (!c || c.place === 'aboard') return helm;
    if (c.place === 'rowing' || c.place === 'returning') {
      const share = Math.min(1, Math.max(0, (current.tick - 1 + alpha - c.since) / Math.max(1, c.until - c.since)));
      return { ...helm, mode: 'boat', x: c.fromX + (c.x - c.fromX) * share, z: c.fromZ + (c.z - c.fromZ) * share, facing: Math.atan2(c.x - c.fromX, c.z - c.fromZ) };
    }
    const me = current.troops.find((t) => t.id === c.id && t.type === 'captain');
    if (!me) return { ...helm, mode: 'none' };
    const before = prev.troops.find((t) => t.id === c.id) ?? me;
    const x = before.x + (me.x - before.x) * alpha;
    const z = before.z + (me.z - before.z) * alpha;
    return { mode: c.place === 'fallen' ? 'fallen' : 'foot', x, z, facing: me.facing, islandId: -1, moving: Math.hypot(me.x - before.x, me.z - before.z) > 1e-4, struck: me.struckAt };
  }

  /** The camera and a word when the captain's place changes in battle. */
  private onCaptainPlace(state: BattleState): void {
    const c = state.captain;
    const place = c?.place ?? null;
    if (place === this.captainPlace) return;
    const was = this.captainPlace;
    this.captainPlace = place;
    if (!c || was === null) return;
    if (place === 'rowing') {
      this.footView = Math.atan2(-c.x, -c.z);
      this.renderer.rig.setView(0.34, 16);
      this.toasts.show(state.player.sunk ? 'Abandon ship! Your captain rows for the beach.' : 'Your captain rows ashore.', state.player.sunk ? 'bad' : 'neutral', 3);
    } else if (place === 'ashore') {
      this.toasts.show('Ashore. W A S D walk, hold Space to swing your cutlass; J at the shore takes you back aboard.', 'neutral', 4);
    } else if (place === 'aboard') {
      this.renderer.rig.setView(0.5, 52);
      this.toasts.show('Back at the helm.', 'neutral', 2);
    } else if (place === 'fallen') {
      this.toasts.show(state.player.sunk ? 'Your captain has fallen.' : 'Your captain has fallen. The crew holds the helm.', 'bad', 4);
      if (state.player.sunk) {
        this.watchFight = true;
        this.renderer.rig.setView(0.62, 22);
      } else this.renderer.rig.setView(0.5, 52);
    }
  }

  private render(alpha: number, frameSeconds: number): void {
    this.time += frameSeconds;
    const runner = this.runner;
    if (this.mode === 'battle' && runner) {
      const ship = interpolateShip(runner.prev.player.ship, runner.current.player.ship, alpha);
      const events = runner.takeEvents();
      const blood = runner.current.setup.mode === 'siege' ? 1 : 0;
      // When the party puts off, the camera goes with it once; C switches back to the ship.
      if (runner.current.landing && !this.sawLanding) {
        this.sawLanding = true;
        this.watchFight = true;
        this.renderer.rig.setView(0.62, 22);
        this.toasts.show('Your party rows ashore. Press C to follow your ship.', 'neutral', 3);
      }
      const boats = this.renderer.battleLayer?.landingBoats ?? [];
      const rowing = runner.current.landing && !runner.current.landing.done && boats.length > 0;
      const watching = !this.watchFight ? null : rowing ? { x: boats.reduce((s, b) => s + b.x, 0) / boats.length, z: boats.reduce((s, b) => s + b.z, 0) / boats.length } : fightCentre(runner.current);
      // A win's celebration looks at the winners ashore (victory 2.3).
      const fight = this.victoryFocus ?? watching;
      // The camera goes with the captain in the jolly boat and on his feet, looking inland.
      this.onCaptainPlace(runner.current);
      const captain = { ...this.battleCaptain(runner.prev, runner.current, alpha), cheer: this.cheering };
      const onFoot = captain.mode === 'foot' || captain.mode === 'boat';
      this.renderer.render({
        ship,
        time: this.time,
        dt: frameSeconds,
        mode: onFoot ? 'chase' : 'battle',
        // On land the camera is measured from the ground under what it follows.
        ...(onFoot
          ? { cameraTarget: { x: captain.x, z: captain.z, heading: this.footView, speed: 0, y: this.renderer.groundHeight(captain.x, captain.z) } }
          : fight
            ? { cameraTarget: { x: fight.x, z: fight.z, heading: 0, speed: 0, y: this.renderer.groundHeight(fight.x, fight.z) } }
            : {}),
        bloodMoon: blood,
        battle: { prev: runner.prev, current: runner.current, alpha, events },
        captain,
      });
      const right = this.renderer.screenRight();
      this.sound.battle(events, { x: ship.x, z: ship.z, rightX: right.x, rightZ: right.z }, runner.current.setup.island.radius);
      this.sound.frame({ dt: frameSeconds, speed: runner.current.player.sunk ? 0 : ship.speed / SHIP.maxSpeed, blood, underwater: false });
      // A lock on something destroyed or sunk lets go. (A ghost that slips into the fog stays locked.)
      const lock = this.keyboard.lock;
      if (lock && !lockable(runner.current, false).some((t) => t.id === lock)) this.keyboard.lock = 0;
      const layer = this.renderer.battleLayer;
      layer?.setLock(this.keyboard.lock);
      if (layer) this.battleHud.update(runner.current, layer, this.renderer, this.keyboard.salt, this.keyboard.lock);
    } else {
      const ship = interpolateShip(this.previous.ship, this.current.ship, alpha);
      const home = this.world.islands[0]!;
      const base = this.basePanel.visible;
      const lineup = this.renderer.lineupSpot;
      const sea = this.events.view(this.time);
      const captain = this.seaCaptain(alpha);
      const onFoot = captain.mode === 'foot' || captain.mode === 'boat';
      this.renderer.render({
        ship,
        time: this.time,
        dt: frameSeconds,
        mode: this.mode === 'intro' ? 'intro' : base || lineup ? 'base' : 'chase',
        ...(lineup
          ? { cameraTarget: { x: lineup.x, z: lineup.z, heading: 0, speed: 0 } }
          : base
            ? { cameraTarget: { ...this.homeViewCentre(home), heading: 0, speed: 0 } }
            : onFoot
              ? { cameraTarget: { x: captain.x, z: captain.z, heading: this.footView, speed: 0, y: this.renderer.groundHeight(captain.x, captain.z) } }
              : {}),
        bloodMoon: this.bloodAmount,
        sea: sea.sea,
        fogBoost: sea.fogBoost,
        captain,
      });
      this.watchMoon(frameSeconds);
      if (this.mode === 'sail') this.events.frame(sea.sea);
      else this.events.hide();
      this.sound.frame({ dt: frameSeconds, speed: ship.speed / SHIP.maxSpeed, blood: this.bloodAmount, underwater: this.locker.visible });
      this.hud.update(ship, this.keyboard.sailLevel);
      this.labels.update(ship, this.renderer, this.renderer.labelAnchors, this.selected, this.layout.clearSpan());
      const stuck = this.mode === 'sail' && this.current.ship.sail > 0.1 ? isAground(this.seaWorld, this.current.ship) : null;
      this.aground.show(stuck ? `Aground on ${stuck.name}. Steer away with A or D.` : null);
      this.updatePrompt();
      this.updateOrders();
    }
    this.watchFrameRate(frameSeconds);
    this.ready = true;
  }

  private watchFrameRate(frameSeconds: number): void {
    if (this.options.quality !== 'high' || this.slowShown || this.time < 3) return;
    this.slowFor = this.renderer.getStats().fps < 40 ? this.slowFor + frameSeconds : 0;
    if (this.slowFor <= 5) return;
    this.slowShown = true;
    this.slow.show('Running slowly? Low graphics may help.', { label: 'Switch to Low', run: () => this.switchQuality() });
    window.setTimeout(() => this.slow.show(null), 15000);
  }

  private switchQuality(): void {
    this.hud.setVisible(true);
    const url = new URL(window.location.href);
    url.searchParams.set('quality', this.options.quality === 'high' ? 'low' : 'high');
    window.location.href = url.toString();
  }

  /** Starts a battle. The open sea waits where the player left it. */
  startBattle(ticket: BattleTicket): void {
    if (this.mode === 'battle') return;
    this.toggleBase(false);
    this.intro?.hide();
    this.results.hide();
    this.ticket = ticket;
    this.runner = new BattleRunner(ticket.setup);
    this.finishing = false;
    this.mode = 'battle';
    this.keyboard.setEnabled(true);
    this.keyboard.sailLevel = 1;
    // Salt Shot for ghost sieges; cannonballs for the kraken's living flesh.
    this.keyboard.salt = ticket.setup.mode === 'siege' && ticket.setup.loadout.salt > 0 && !ticket.setup.kraken;
    this.keyboard.lock = 0;
    this.watchFight = false;
    this.sawLanding = false;
    // A battle calls the captain back to the helm at once, and forgets any J pressed at sea.
    if (this.shoreWalk) this.backAboardAtSea();
    this.keyboard.onFoot = false;
    this.keyboard.takeCaptainPress();
    this.captainPlace = null;
    this.hud.setVisible(false);
    this.labels.setVisible(false);
    this.captainBar.setVisible(false);
    this.prompt.hide();
    this.aground.show(null);
    this.events.hide();
    this.renderer.enterBattle(this.runner.current, ticket.fortLevel ?? 0);
    // Retreat is open in assaults and ambushes; Last Light is never abandoned.
    this.battleHud.show({ title: ticket.title, objective: ticket.objective }, ticket.setup.mode !== 'siege');
  }

  private finishBattle(): void {
    const runner = this.runner;
    const ticket = this.ticket;
    if (!runner || !ticket || !runner.result) return;
    this.finishing = true;
    const result = runner.result;
    const inputs = runner.inputs.slice();
    // A win: the winners celebrate before the card (victory spec). Drawn and heard only.
    const won = battleWon(runner.current.setup, result);
    if (won) {
      const winners = celebrants(runner.current);
      const layer = this.renderer.battleLayer;
      if (layer) layer.cheering = new Set(winners);
      this.cheering = true;
      const standing = runner.current.troops.filter((t) => winners.includes(t.id));
      if (standing.length > 0) {
        this.victoryFocus = { x: standing.reduce((s, t) => s + t.x, 0) / standing.length, z: standing.reduce((s, t) => s + t.z, 0) / standing.length };
        this.renderer.rig.setView(0.5, 26);
      }
      this.toasts.show('Victory!', 'good', VICTORY_SECONDS);
      this.sound.play('cheer');
    }
    // Let the last explosions (and a win's cheers) play before the result card appears.
    window.setTimeout(async () => {
      let info: ResultInfo;
      try {
        info = await ticket.finish(result, inputs);
      } catch (error) {
        console.error(error);
        info = { title: 'The tide turned', tone: 'neutral', lines: ['The battle could not be saved. Your progress is unchanged.'], actions: [] };
      }
      const actions = info.actions.length ? info.actions : [{ label: 'Back to the sea', primary: true, run: () => this.leaveBattle() }];
      this.results.show({ ...info, actions });
    }, won ? VICTORY_SECONDS * 1000 : 1400);
  }

  /** Returns from a battle to the open sea. */
  leaveBattle(): void {
    this.results.hide();
    this.battleHud.hide();
    this.renderer.exitBattle();
    this.runner = null;
    this.ticket = null;
    this.mode = 'sail';
    this.keyboard.sailLevel = 0;
    this.keyboard.salt = false;
    this.keyboard.lock = 0;
    this.watchFight = false;
    this.sawLanding = false;
    this.cheering = false;
    this.victoryFocus = null;
    this.keyboard.onFoot = false;
    this.captainPlace = null;
    this.hud.setKeys('sail');
    this.hud.setVisible(true);
    this.labels.setVisible(true);
    this.captainBar.setVisible(this.session !== null);
    this.checkLocker();
  }

  /** Practice battles, for judges and for the title screen's shortcuts. `practice-fort-3` practises on the first fort of level 3. */
  startScenario(name: string): void {
    const fort = /^practice-fort(?:-([1-5]))?$/.exec(name);
    if (fort) {
      const level = Number(fort[1] ?? 0);
      const island = this.world.islands.find((i) => i.kind === 'haunted' && fortDifficulty(i) === level) ?? this.world.islands[1]!;
      const setup = fortSetup(island, PRACTICE_LOADOUT, hashSeed(`practice-${Math.floor(this.time * 1000)}`), PRACTICE_PARTY);
      this.startBattle({
        title: `Practice: the level ${fortDifficulty(island)} fort on ${island.name}`,
        objective: fortObjective(setup),
        setup,
        fortLevel: fortDifficulty(island),
        finish: (result) => this.practiceResult(result, name),
      });
    } else if (name === 'lineup' || name === 'lineup-cheer') {
      // Every character in a row on Last Light's beach, for looking at the art (cheering a win, with -cheer).
      this.renderer.showLineup(name === 'lineup-cheer');
    } else if (name === 'practice-kraken') {
      const home = this.world.islands[0]!;
      this.startBattle({
        title: 'Practice: the kraken rises off Last Light',
        objective: 'Cut every tentacle before they drag the lighthouse down. X uses your power.',
        setup: {
          seed: hashSeed(`kraken-${Math.floor(this.time * 1000)}`),
          mode: 'siege',
          island: { radius: WORLD.homeIslandRadius, living: true, level: 1, seed: home.seed, slotCount: 6, mineSlotCount: 3 },
          defenses: [
            { type: 'cannonTower', level: 1, slot: 0 },
            { type: 'spiritLantern', level: 1, slot: 2 },
            { type: 'cannonTower', level: 1, slot: 4 },
          ],
          loadout: { ...PRACTICE_LOADOUT, ability: 'blackSpot' },
          fleet: { count: 0, level: 1 },
          timeLimitSeconds: KRAKEN.timeLimitSeconds,
          garrison: { buccaneer: 2, deckhand: 1 },
          kraken: { level: 1 },
          captain: true,
        },
        finish: (result) => this.practiceResult(result, name),
      });
    } else if (name === 'practice-ambush') {
      this.startBattle({
        title: 'Practice: ambush in the fog',
        objective: 'Sink every ghost ship. X lights a Will-o-Wisp to draw their fire.',
        setup: ambushSetup(hashSeed(`ambush-${Math.floor(this.time * 1000)}`), { ...PRACTICE_LOADOUT, ability: 'wisp' }, { count: 2, level: 1 }),
        finish: (result) => this.practiceResult(result, name),
      });
    } else if (name === 'practice-siege') {
      this.startBattle({
        title: 'Practice: the ghost fleet comes for Last Light',
        objective: 'Sink every ghost ship before they destroy the lighthouse',
        setup: {
          seed: hashSeed(`siege-${Math.floor(this.time * 1000)}`),
          mode: 'siege',
          island: { radius: WORLD.homeIslandRadius, living: true, level: 1, seed: this.world.islands[0]!.seed, slotCount: 6, mineSlotCount: 3 },
          defenses: [
            { type: 'cannonTower', level: 1, slot: 0 },
            { type: 'spiritLantern', level: 1, slot: 2 },
            { type: 'cannonTower', level: 1, slot: 4 },
            { type: 'mine', level: 1, slot: 1 },
          ],
          loadout: PRACTICE_LOADOUT,
          fleet: { count: 3, level: 1 },
          timeLimitSeconds: 150,
          garrison: { buccaneer: 3, archer: 1, deckhand: 1 },
          boarders: 2,
          captain: true,
        },
        finish: (result) => this.practiceResult(result, name),
      });
    }
  }

  private practiceResult(result: BattleResult, scenario: string): ResultInfo {
    const siege = scenario === 'practice-siege';
    const again = { label: 'Try again', run: () => { this.leaveBattle(); this.startScenario(scenario); } };
    const back = { label: 'Back to the sea', primary: true, run: () => this.leaveBattle() };
    if (scenario === 'practice-kraken' || scenario === 'practice-ambush') {
      const kraken = scenario === 'practice-kraken';
      const won = result.reason === 'repelled';
      const title = kraken ? (won ? 'The kraken sinks back to the deep' : 'The kraken dragged Last Light down') : won ? 'The ghosts are sunk' : result.shipSunk ? 'Your ship went down' : 'You got away';
      return { title, tone: won ? 'win' : 'loss', lines: battleLines(result, kraken ? 'siege' : 'ambush'), actions: [back, again] };
    }
    const lines = battleLines(result, siege ? 'siege' : 'assault');
    if (siege) {
      const held = !result.keepDestroyed;
      return { title: held ? 'Last Light holds' : 'Last Light has fallen', tone: held ? 'win' : 'loss', lines, actions: [back, again] };
    }
    const won = result.keepDestroyed;
    return { title: won ? 'The fort is broken' : result.shipSunk ? 'Your ship went down' : 'The fort still stands', tone: won ? 'win' : 'loss', stars: result.stars, lines, actions: [back, again] };
  }

  /** Read-only stats for the smoke test. */
  debug() {
    return {
      ready: this.ready,
      mode: this.mode,
      stats: (): RenderStats => this.renderer.getStats(),
      ship: (): ShipState => ({ ...(this.runner ? this.runner.current.player.ship : this.current.ship) }),
      battle: () => {
        const s = this.runner?.current;
        if (!s) return null;
        return {
          mode: s.setup.mode,
          tick: s.tick,
          result: s.result,
          shotsFired: this.runner!.inputs.length,
          structuresStanding: s.structures.filter((x) => !x.destroyed && x.type !== 'mine').length,
          ghosts: s.ghosts.filter((g) => !g.sunk).length,
          hull: s.player.hp,
          islandRadius: s.setup.island.radius,
          lock: this.keyboard.lock,
          bonusTargets: s.structures.filter((x) => x.type === 'vault' || x.type === 'powder').length,
          troopsAshore: s.troops.filter((x) => x.side === 'player' && !x.dead).length,
          landed: s.landing?.done === true,
          defenders: s.troops.filter((x) => x.side === 'island' && !x.dead).length,
          boats: s.boats.filter((b) => !b.sunk).length,
          landingBoats: this.renderer.battleLayer?.landingBoats ?? [],
          escorts: s.escorts.filter((e) => !e.sunk).length,
          landing: s.landing,
          shipAt: { x: Math.round(s.player.ship.x), z: Math.round(s.player.ship.z) },
          shipSunk: s.player.sunk,
          // How far the hull line reaches in 32 directions from the keep (island-shapes), for the smoke test's autopilot.
          reach: Array.from({ length: 32 }, (_, k) => farReach(hullDiscs(s.setup.island.radius, s.setup.island.shape), (k / 32) * Math.PI * 2)),
          sailLevel: s.player.ship.sailLevel,
          captain: s.captain
            ? (() => {
                const me = captainTroop(s.captain, s.troops);
                return { place: s.captain.place, hp: me ? me.hp : s.captain.hp, x: me ? me.x : null, z: me ? me.z : null, struckAt: me ? me.struckAt : null };
              })()
            : null,
          enemiesFallen: s.troops.filter((x) => x.side === 'island' && x.dead).length,
          // A win's celebration (victory spec): whether it plays, and how many troops cheer.
          victory: { cheering: this.cheering, winners: this.renderer.battleLayer?.cheering.size ?? 0 },
          // Loot coins burst so far (combat 7). Drawn only.
          coins: this.renderer.battleLayer?.coinsBurst ?? 0,
          // The most Cannon Tower pumpkins in flight at once (pumpkins 3.1). Drawn only.
          pumpkinShots: this.renderer.battleLayer?.pumpkinShotsSeen ?? 0,
          // Last Light's castle in this siege (base-building 5.5): marked in the setup, and drawn.
          citadel: s.setup.citadel === true,
          citadelDrawn: this.renderer.battleLayer?.citadelDrawn ?? false,
        };
      },
      shore: () => (this.shoreWalk ? { place: this.shoreWalk.place, islandId: this.shoreWalk.islandId, x: this.shoreWalk.x, z: this.shoreWalk.z } : null),
      captainModel: () => this.renderer.captainReady,
      /** How far the camera is above the ground, and its view of what it follows above the ground between (captain-ashore 1.5). */
      view: () => this.renderer.viewClearance(),
      /** Where the camera is, and where the crew ashore are walking (base-building 3.5, landing-parties 8). */
      camera: () => {
        const p = this.renderer.rig.camera.position;
        return { x: p.x, y: p.y, z: p.z };
      },
      crew: () => this.renderer.crewSpots(),
      /** Where a spot of Last Light (metres from its keep) is on screen, and the placement marker's state. */
      screenOf: (x: number, z: number) => this.renderer.screenOfHome(x, z),
      placement: () => this.lastPlacement,
      placing: () => this.placing,
      citadel: () => this.renderer.citadelShown,
      pumpkins: () => this.renderer.homePumpkinCount,
      pumpkinClock: () => this.renderer.pumpkinClockLit,
      cauldron: () => this.renderer.cauldronShown,
      /** Bursts loot coins from the battle's standing towers, for screenshots only: the battle doesn't change. */
      previewCoins: () => {
        if (this.runner) this.renderer.battleLayer?.previewCoins(this.runner.current);
      },
      /** Draws Last Light with some plots, for screenshots only: the captain's land doesn't change. */
      previewLand: (plots: string[]) => this.renderer.setHomeShape(homeShape(plots)),
      resultShowing: () => this.results.visible,
      sea: () => this.events.debug(),
      powers: () => {
        const s = this.runner?.current;
        return s ? { ability: s.setup.loadout.ability ?? null, cooldown: s.abilityCooldown, wisp: s.wisp !== null, marked: s.marked, tentacles: s.tentacles.length, tentaclesUp: s.tentacles.filter((t) => s.tick >= t.riseTick && !t.cut).length, cut: s.tentacles.filter((t) => t.cut).length } : null;
      },
      costume: () => (this.session ? costumeOf(this.session.profile) : null),
      puzzle: () => this.puzzle.debugState(),
      moon: () => ({ red: this.bloodAmount, fleetComing: this.fleetEta !== null }),
      sound: () => this.sound.debug(),
      orders: () => ({ visible: this.ordersView.visible, current: currentOrder(this.ordersDone)?.number ?? null, done: [...this.ordersDone] }),
      captain: () => {
        const s = this.session;
        if (!s) return null;
        return {
          name: s.profile.name,
          username: s.profile.username ?? null,
          online: s.online,
          resources: { ...s.profile.resources },
          captured: [...s.profile.captured],
          defenses: s.profile.defenses.length,
          sunk: s.profile.sunk,
          crew: { gunner: s.profile.crew.gunner.state, navigator: s.profile.crew.navigator.state },
          land: [...(s.profile.land ?? [])],
          spots: s.profile.defenses.map((d) => ({ type: d.type, slot: d.slot, x: d.x ?? null, z: d.z ?? null })),
          homeLevel: s.profile.homeLevel,
          demo: s.profile.demo === true,
        };
      },
    };
  }
}

export interface GhostOutcome {
  readonly result: BattleResult;
  readonly taken: Resources;
  readonly rewards: { readonly cursedGold: number; readonly ectoplasm: number };
}

export interface RaidTarget {
  readonly id: string;
  readonly name: string;
  /** A real captain, a rival run by the game, or a demo island (guest-demo, shown to demo guests only). */
  readonly kind: 'captain' | 'rival' | 'demo';
  readonly homeLevel: number;
  readonly defenses: number;
  readonly infamy: number;
  readonly loot: { readonly gold: number; readonly ectoplasm: number };
  /** 1 to 5 stars. */
  readonly toughness: number;
  readonly protectedUntil?: number;
}

export interface RaidOutcome {
  readonly result: BattleResult;
  readonly loot: Resources;
  readonly targetName: string;
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly name: string;
  readonly infamy: number;
  readonly kind: 'captain' | 'rival';
  readonly you: boolean;
}

/** The server's answer when a capture finishes. Its `result` is the server's own replay. */
export interface CaptureOutcome {
  readonly won: boolean;
  readonly islandId: number;
  readonly result: BattleResult;
  readonly rewards: { readonly gold: number; readonly ectoplasm: number; readonly lines: readonly RewardLine[]; readonly full: boolean };
}

/** Plain-words summary lines for a finished battle. */
export function battleLines(result: BattleResult, mode: BattleMode): string[] {
  const lines: string[] = [];
  if (mode === 'ambush') {
    lines.push(`Ghost ships sunk: ${result.ghostsSunk} of ${result.ghostsTotal}`);
    if (result.reason === 'retreat') lines.push('You sailed clear.');
    if (result.reason === 'dawn') lines.push('Dawn came and the ghosts sank back into the fog.');
  } else if (mode === 'siege') {
    if (result.tentaclesTotal) lines.push(`Kraken tentacles cut: ${result.tentaclesCut ?? 0} of ${result.tentaclesTotal}`);
    if (result.ghostsTotal > 0 || !result.tentaclesTotal) lines.push(`Ghost ships sunk: ${result.ghostsSunk} of ${result.ghostsTotal}`);
    lines.push(`Your island damaged: ${Math.round(result.destruction * 100)}%`);
    if (result.reason === 'dawn') lines.push('Dawn came and the fleet withdrew.');
  } else {
    lines.push(`Island destroyed: ${Math.round(result.destruction * 100)}%`);
    lines.push(result.keepDestroyed ? 'The keep fell.' : 'The keep still stands.');
    if (result.ghostsTotal > 0) lines.push(`The island's ghost ships sunk: ${result.ghostsSunk} of ${result.ghostsTotal}`);
    if (result.reason === 'retreat') lines.push('You retreated.');
    if (result.reason === 'time') lines.push('Dawn came before the fort fell.');
  }
  lines.push(result.shipSunk ? 'Your ship sank.' : `Your hull: ${Math.ceil(result.hull)} of ${result.maxHull}`);
  const lost = [...troopWords(result.lost?.ship ?? {}), ...troopWords(result.lost?.island ?? {})];
  if (lost.length > 0) lines.push(`Crew lost: ${listInWords(lost)}. Recruit more at the Tavern.`);
  return lines;
}

/** "2 Cutlass Buccaneers", one entry per troop type. */
export function troopWords(counts: TroopCounts): string[] {
  return TROOP_TYPES.filter((t) => (counts[t] ?? 0) > 0).map((t) => `${counts[t]} ${TROOP_NAMES[t]}${counts[t] === 1 ? '' : 's'}`);
}

/**
 * What the player can lock in this battle: standing structures in an assault, and ghost ships.
 * When choosing a new lock only revealed ghosts count, since veiled ones can't be aimed at.
 */
export function lockable(state: BattleState, revealedOnly: boolean): { id: number; x: number; z: number }[] {
  const out: { id: number; x: number; z: number }[] = [];
  if (state.setup.mode === 'assault') {
    for (const s of state.structures) if (!s.destroyed && s.type !== 'mine') out.push({ id: s.id, x: s.x, z: s.z });
  }
  for (const g of state.ghosts) if (!g.sunk && (!revealedOnly || isRevealed(state, g))) out.push({ id: g.id, x: g.ship.x, z: g.ship.z });
  return out;
}

/** "a", "a and b", "a, b and c". */
function listInWords(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Seconds as m:ss. */
function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What defends a haunted island and what taking it pays, in words, from its fort level. */
export function fortDetail(island: Island): string {
  const level = fortDifficulty(island);
  const i = level - 1;
  const mines = FORTS.mines[i]!;
  const ghosts = FORTS.ghosts[i]!.count;
  const parts = [`${FORTS.towers[i]} towers`];
  if (mines > 0) parts.push(`${mines} ${mines === 1 ? 'mine' : 'mines'}`);
  if (ghosts > 0) parts.push(`${ghosts} ghost ${ghosts === 1 ? 'ship' : 'ships'}`);
  return `Fort level ${level} of ${FORTS.levels}: ${listInWords(parts)}. Break it within ${clockText(FORTS.timeLimitSeconds[i]!)} for ${REWARDS.captureGold[i]} gold and ${ECONOMY.tributePerMinute} gold a minute.`;
}

/** A haunted fort's full report, in words: what defends it, its treasure, its clock and every part of its reward. */
export function fortReport(island: Island): string[] {
  const level = fortDifficulty(island);
  const i = level - 1;
  const counts = new Map<string, number>();
  for (const d of fortLayout(island).defenses) {
    if (d.type !== 'mine') counts.set(DEFENSE_NAMES[d.type], (counts.get(DEFENSE_NAMES[d.type]) ?? 0) + 1);
  }
  const towers = [...counts].map(([name, n]) => `${n} ${name}${n === 1 ? '' : 's'}`);
  const mines = FORTS.mines[i]!;
  const ghosts = FORTS.ghosts[i]!.count;
  const vaults = FORTS.vaults[i]!;
  const powder = FORTS.powderStores[i]!;
  const base = REWARDS.captureGold[i]!;
  const lines = [`Toughness ${starText(fortToughness(level))} (${fortToughness(level)} of 5).`, `Defended by ${listInWords(towers)}${mines > 0 ? ` and ${mines} ${mines === 1 ? 'mine' : 'mines'}` : ''}.`];
  if (ghosts > 0) lines.push(`${ghosts} ghost ${ghosts === 1 ? 'ship rises' : 'ships rise'} from the island to hunt you.`);
  lines.push(
    `Treasure: ${vaults} ${vaults === 1 ? 'vault' : 'vaults'} worth ${FORTS.vaultGold[i]} gold each${powder > 0 ? `. Powder: ${powder} ${powder === 1 ? 'store that blows' : 'stores that blow'} up the towers beside ${powder === 1 ? 'it' : 'them'}` : ''}.`,
  );
  lines.push(`The fort must fall within ${clockText(FORTS.timeLimitSeconds[i]!)}.`);
  lines.push(
    `Pays ${base} gold and ${REWARDS.captureEctoplasm[i]} ectoplasm, plus ${REWARDS.towerBounty} gold per level of every tower destroyed, up to ${Math.floor(base * REWARDS.speedBonus)} for speed${ghosts > 0 ? `, ${REWARDS.islandGhostGold} gold and ${REWARDS.ghostShipEctoplasm} ectoplasm per ghost ship sunk,` : ''} and the vaults' gold.`,
  );
  return lines;
}

/** The battle's objective line for a fort assault. */
export function fortObjective(setup: BattleSetup): string {
  const ghosts = setup.fleet.count;
  return ghosts > 0
    ? `Destroy the ghost light at the island’s heart before dawn. Its ${ghosts === 1 ? 'ghost ship hunts' : `${ghosts} ghost ships hunt`} you: R loads Salt Shot.`
    : 'Destroy the ghost light at the island’s heart before dawn. Q and E fire your broadsides.';
}

/**
 * Where the fight ashore is: the middle of the troops the player can see fighting (theirs, or
 * the garrison in a siege), or null when nobody is ashore.
 */
export function fightCentre(state: BattleState): { x: number; z: number } | null {
  // While the boats row in, watch the beach they make for.
  if (state.landing && !state.landing.done) {
    // Follow the boats from the ship to the beach.
    const rowTicks = secondsToTicks(TROOPS.rowSeconds);
    const p = Math.min(1, Math.max(0, (state.tick - (state.landing.tick - rowTicks)) / rowTicks));
    const s = state.player.ship;
    return { x: s.x + (state.landing.x - s.x) * p, z: s.z + (state.landing.z - s.z) * p };
  }
  const siege = state.setup.mode === 'siege';
  const fighters = state.troops.filter((t) => !t.dead && (siege ? t.side !== 'player' : t.side === 'player'));
  if (fighters.length === 0) return null;
  let x = 0;
  let z = 0;
  for (const t of fighters) {
    x += t.x;
    z += t.z;
  }
  return { x: x / fighters.length, z: z / fighters.length };
}