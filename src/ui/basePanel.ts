import { ABILITIES } from '../sim/balance';
import { ABILITY_IDS, ABILITY_NAMES, ABILITY_TEXT, abilityOf, type AbilityId } from '../sim/abilities';
import { COSTUME_SLOTS, COSTUME_SLOT_NAMES, costumeOf, costumeOptions, type CostumeSlot } from '../sim/costumes';
import { BLOOD_MOON, COSTS, CREW, ECONOMY, FLEET, TROOPS, WEAPONS, type Cost } from '../sim/balance';
import { fleetFor } from '../sim/bloodMoon';
import { CREW_NAMES, CREW_ROLES, crewEffect, type CrewRole } from '../sim/crew';
import { DEFENSE_NAMES, SHIP_PART_NAMES, SHIP_PARTS, TAVERN, crewOf, defenseCost, homeUpgradeCost, shipUpgradeCost, slotsFor, spaceFor, spentOn, type Post, type ShipPart } from '../sim/base';
import { canAfford, capsFor, describeCost } from '../sim/economy';
import { TOWER_TYPES, type DefenseType, type PlacedDefense } from '../sim/layout';
import type { PublicProfile } from '../sim/profile';
import { SHIP_CLASSES, fleetOf, type ShipClass } from '../sim/fleet';
import { TROOP_NAMES, troopSpace, type LivingTroop } from '../sim/troops';
import { el } from './dom';
import { LAND } from '../sim/balance';
import { landCost } from '../sim/base';
import type { PlotId } from '../sim/shape';

/** Which shore each headland is on. */
const PLOT_SIDE: Readonly<Record<string, string>> = { eastPoint: 'east', barracksPoint: 'north-east', westPoint: 'west', wreckersPoint: 'south-west' };

export interface BasePanelHandlers {
  build(type: DefenseType, slot: number): void;
  upgrade(type: DefenseType, slot: number): void;
  remove(type: DefenseType, slot: number): void;
  upgradeHome(): void;
  upgradeShip(part: ShipPart): void;
  cleanse(): void;
  keepCrew(role: CrewRole): void;
  hireCrew(role: CrewRole): void;
  recruit(type: LivingTroop, post: Post): void;
  moveTroop(type: LivingTroop, from: Post): void;
  dismissTroop(type: LivingTroop, from: Post): void;
  buyShip(shipClass: ShipClass): void;
  setFlagship(index: number): void;
  setEscort(index: number, sail: boolean): void;
  setAbility(ability: AbilityId): void;
  setCostume(slot: CostumeSlot, id: string): void;
  /** Choose a spot on Last Light for a new defense, or a new spot for one built (free-placement). */
  place(type: DefenseType): void;
  move(type: DefenseType, slot: number): void;
  /** Buy a plot of land for Last Light (island-shapes). */
  buyLand(plot: PlotId): void;
  close(): void;
}

const ROLES: Readonly<Record<DefenseType, string>> = {
  cannonTower: 'Fires pumpkins. Strong against living ships. Half damage to ghosts, and it can only aim at revealed ones.',
  spiritLantern: 'Reveals ghosts in the fog and burns them. Weak against living ships.',
  boneCatapult: 'Lobs bones over a wide area. Slow, so fast ships can dodge it.',
  mine: 'Floats off the shore and bursts under any hostile ship.',
};

function partDetail(part: ShipPart, level: number): string {
  if (level === 0) return 'Not unlocked yet.';
  const i = level - 1;
  switch (part) {
    case 'hull':
      return `${ECONOMY.hull[i]} health.`;
    case 'cannon':
      return `${WEAPONS.cannon.balls[i]} shots a side, ${WEAPONS.cannon.damage[i]} damage each.`;
    case 'salt':
      return `${WEAPONS.salt.damage[i]} damage to ghosts, slows them for ${WEAPONS.salt.slowSeconds[i]} s. Press R in battle.`;
    case 'barrel':
      return `Burns ${WEAPONS.barrel.radius[i]} m around it for ${WEAPONS.barrel.burnSeconds} s. Press F in battle.`;
    case 'bats':
      return `Reveals ghosts and mines for ${WEAPONS.bats.revealSeconds[i]} s. Press B in battle.`;
    case 'mortar':
      return `Lobs a burning pumpkin ${WEAPONS.mortar.minRange} to ${WEAPONS.mortar.range} m: ${WEAPONS.mortar.damage[i]} damage across ${WEAPONS.mortar.splash[i]} m, every ${WEAPONS.mortar.cooldownSeconds} s. Press G in battle; it aims at your locked target.`;
    case 'harpoon':
      return `One heavy bolt, ${WEAPONS.harpoon.damage[i]} damage, at your locked target or the nearest within ${WEAPONS.harpoon.range} m in any direction, every ${WEAPONS.harpoon.cooldownSeconds} s. Press H in battle.`;
    case 'rockets':
      return `${WEAPONS.rockets.rockets} rockets of ${WEAPONS.rockets.damage[i]} damage on an area ${WEAPONS.rockets.minRange} to ${WEAPONS.rockets.range} m off, troops and all, every ${WEAPONS.rockets.cooldownSeconds} s. Press V in battle.`;
    case 'boats':
      return `${level} gunboat${level === 1 ? '' : 's'} sail with you and fire grapeshot at troops on the beach (never at towers). With one afloat your party can land from ${TROOPS.boatLandReach} m out.`;
  }
}

/** Plain words for what is missing to afford a cost. */
function shortfall(profile: PublicProfile, cost: Cost): string {
  const r = profile.resources;
  const parts: string[] = [];
  const gold = cost.gold - (r.gold + r.cursedGold);
  if (gold > 0) parts.push(`${gold} more gold`);
  const ecto = cost.ectoplasm - r.ectoplasm;
  if (ecto > 0) parts.push(`${ecto} more ectoplasm`);
  return `Needs ${parts.join(' and ')}`;
}

/** What each troop is for, in a sentence. */
const TROOP_ROLES: Readonly<Record<LivingTroop, string>> = {
  deckhand: 'Patches the hull from aboard; ashore, mends damaged towers. Never fights.',
  buccaneer: 'Cheap and quick; goes for whatever is nearest.',
  shieldbearer: 'Slow and tough; every enemy close by has to fight it.',
  archer: `Shoots troops first, from ${TROOPS.types.archer.range} m, even over walls.`,
  powderMonkey: 'Runs at the gate (or a tower) and blows it, and himself, up.',
  brute: 'Smashes towers, the gate and the keep; ignores troops.',
  surgeon: 'Heals the most hurt ally near her. Never fights.',
};
/** A ship class in a sentence. */
function classDetail(shipClass: ShipClass): string {
  const c = FLEET.classes[shipClass];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const shots = c.balls === 0 ? 'standard broadside' : `${c.balls > 0 ? '+' : ''}${c.balls} shots a side`;
  return `Hull ${pct(c.hull)}, speed ${pct(c.speed)}, turning ${pct(c.turn)}, ${shots}, ${c.space >= 0 ? '+' : ''}${c.space} room for troops.`;
}
/** Last Light's defenses and the shipwright, side by side with the island in view. */
export class BasePanel {
  private readonly root: HTMLElement;
  private tab: 'defenses' | 'ship' | 'tavern' | 'captain' = 'defenses';
  private profile: PublicProfile | null = null;
  private now = Date.now();

  constructor(
    parent: HTMLElement,
    private readonly handlers: BasePanelHandlers,
  ) {
    this.root = el('aside', 'base-panel');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Last Light base');
    parent.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  open(profile: PublicProfile, now: number): void {
    this.root.hidden = false;
    this.update(profile, now);
  }

  close(): void {
    this.root.hidden = true;
  }

  update(profile: PublicProfile, now = Date.now()): void {
    this.profile = profile;
    this.now = now;
    if (this.root.hidden) return;
    const caps = capsFor(profile.homeLevel);
    const r = profile.resources;
    const slots = slotsFor(profile.homeLevel, profile.land);

    const head = el('div', 'bp-head');
    head.append(el('h2', 'bp-title', `Last Light · level ${profile.homeLevel}`));
    head.append(el('p', 'bp-storage', `Storage: ${r.gold + r.cursedGold} of ${caps.gold} gold, ${r.ectoplasm} of ${caps.ectoplasm} ectoplasm`));
    const homeCost = homeUpgradeCost(profile);
    if (homeCost) {
      const next = slotsFor(profile.homeLevel + 1, profile.land);
      const nextCaps = capsFor(profile.homeLevel + 1);
      head.append(
        this.button(
          `Upgrade Last Light: ${describeCost(homeCost)}`,
          `${next.towers} tower spots, ${next.mines} mine spots, storage for ${nextCaps.gold} gold.`,
          canAfford(r, homeCost) ? null : shortfall(profile, homeCost),
          () => this.handlers.upgradeHome(),
          'bp-home',
        ),
      );
    } else {
      head.append(el('p', 'bp-note', 'Last Light is at its highest level.'));
    }
    // The demo is for guest accounts only (guest-demo): say so, so nobody takes it for the normal start.
    if (profile.demo && !profile.username) head.append(el('p', 'bp-note bp-demo', 'Demo base for guests: Last Light starts built up so you can see everything at once. Captains who sign up start small and build their own.'));

    const tabs = el('div', 'bp-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const [id, label] of [['defenses', 'Defenses'], ['ship', 'Shipwright'], ['tavern', 'Tavern'], ['captain', 'Captain']] as const) {
      const t = el('button', `bp-tab${this.tab === id ? ' bp-tab-on' : ''}`, label);
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(this.tab === id));
      t.addEventListener('click', () => {
        this.tab = id;
        if (this.profile) this.update(this.profile, this.now);
      });
      tabs.append(t);
    }

    const body = el('div', 'bp-body');
    if (this.tab === 'defenses') {
      body.append(this.chapelRow(profile));
      this.defenses(profile, body, slots);
      this.landRows(profile, body);
    } else if (this.tab === 'tavern') {
      this.tavern(profile, body);
    } else if (this.tab === 'captain') {
      this.captain(profile, body);
    } else {
      const trial = profile.trialBattles ?? 0;
    if (trial > 0) body.append(el('p', 'bp-note', `Your trial: every weapon sails with you at level 1 for ${trial} more ${trial === 1 ? 'battle' : 'battles'}. Refit a weapon here to keep it after that.`));
    for (const part of SHIP_PARTS) body.append(this.partRow(profile, part));
      this.fleetRows(profile, body);
      body.append(el('h3', 'bp-section', 'Crew'));
      for (const role of CREW_ROLES) body.append(this.crewRow(profile, role));
    }

    const close = el('button', 'ghost-button bp-close', 'Close (Tab)');
    close.type = 'button';
    close.addEventListener('click', () => this.handlers.close());
    this.root.replaceChildren(head, tabs, body, close);
  }


  /** The captain's power in battle, and the wardrobe: how the ship looks. */
  private captain(profile: PublicProfile, body: HTMLElement): void {
    const chosen = abilityOf(profile);
    body.append(el('h3', 'bp-section', "Captain's power (X in battle)"));
    body.append(el('p', 'bp-note', `One power, used with X, then ${ABILITIES.cooldownSeconds} s to recharge. Changing it is free.`));
    for (const id of ABILITY_IDS) {
      const row = el('div', `bp-slot${id === chosen ? ' bp-slot-on' : ''}`);
      row.append(el('div', 'bp-slot-name', `${ABILITY_NAMES[id]}${id === chosen ? ' (chosen)' : ''}`), el('p', 'bp-role', ABILITY_TEXT[id]));
      if (id !== chosen) row.append(this.button(`Take ${ABILITY_NAMES[id]}`, '', null, () => this.handlers.setAbility(id)));
      body.append(row);
    }
    body.append(el('h3', 'bp-section', 'Wardrobe'));
    body.append(el('p', 'bp-note', 'Dress your ship for the night. Looks only: no costume changes a battle. Play more to unlock more.'));
    const worn = costumeOf(profile);
    for (const slot of COSTUME_SLOTS) {
      const row = el('div', 'bp-slot bp-wardrobe');
      row.append(el('div', 'bp-slot-name', COSTUME_SLOT_NAMES[slot]));
      const options = el('div', 'bp-swatches');
      for (const o of costumeOptions(profile, slot)) {
        const on = o.id === worn[slot];
        const b = el('button', `bp-swatch${on ? ' bp-swatch-on' : ''}${o.unlocked ? '' : ' bp-swatch-locked'}`, o.unlocked ? o.name : `${o.name} (locked)`);
        b.type = 'button';
        b.title = o.unlocked ? `Wear ${o.name}` : o.hint;
        b.disabled = !o.unlocked || on;
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => this.handlers.setCostume(slot, o.id));
        options.append(b);
        if (!o.unlocked) options.append(el('span', 'bp-swatch-hint', o.hint));
      }
      row.append(options);
      body.append(row);
    }
  }


  /** The Tavern: who is aboard and ashore, and recruits for either. */
  private tavern(profile: PublicProfile, body: HTMLElement): void {
    const crew = crewOf(profile);
    const space = spaceFor(profile);
    const used = { ship: troopSpace(crew.ship), island: troopSpace(crew.island) };
    body.append(
      el('p', 'bp-note', `Aboard: ${used.ship} of ${space.ship} space (your landing party; press L near a shore in battle). Ashore: ${used.island} of ${space.island} space (Last Light's garrison against ghost boarders). A bigger hull and a higher Last Light hold more.`),
    );
    for (const type of TAVERN) {
      const stats = TROOPS.types[type];
      const row = el('div', 'bp-slot');
      const counts = `${crew.ship[type] ?? 0} aboard, ${crew.island[type] ?? 0} ashore`;
      row.append(el('div', 'bp-slot-name', `${TROOP_NAMES[type]}: ${counts}`), el('p', 'bp-role', `${TROOP_ROLES[type]} ${stats.hp} health, ${stats.space} space.`));
      const locked = profile.homeLevel < stats.minHome ? `Needs Last Light at level ${stats.minHome}` : null;
      for (const post of ['ship', 'island'] as const) {
        const full = space[post] - used[post] < stats.space ? (post === 'ship' ? 'No room aboard' : 'No room ashore') : null;
        const blocked = locked ?? full ?? (canAfford(profile.resources, stats.cost) ? null : shortfall(profile, stats.cost));
        row.append(this.button(`Recruit ${post === 'ship' ? 'aboard' : 'ashore'}: ${describeCost(stats.cost)}`, '', blocked, () => this.handlers.recruit(type, post)));
      }
      for (const from of ['ship', 'island'] as const) {
        if ((crew[from][type] ?? 0) < 1) continue;
        const to = from === 'ship' ? 'island' : 'ship';
        const full = space[to] - used[to] < stats.space ? 'No room there' : null;
        row.append(this.button(from === 'ship' ? 'Send one ashore' : 'Take one aboard', '', full, () => this.handlers.moveTroop(type, from)));
        row.append(this.button(from === 'ship' ? 'Dismiss one from aboard' : 'Dismiss one from ashore', 'No refund', null, () => this.handlers.dismissTroop(type, from), 'bp-remove'));
      }
      body.append(row);
    }
  }
  /** The fleet: each ship's class and role, and ships to buy. */
  private fleetRows(profile: PublicProfile, body: HTMLElement): void {
    const fleet = fleetOf(profile);
    body.append(el('h3', 'bp-section', 'Your fleet'));
    body.append(el('p', 'bp-note', `Sail one flagship and up to ${FLEET.maxEscorts} escorts. Escorts fight beside you and are back after a battle even if they sink.`));
    fleet.ships.forEach((shipClass, i) => {
      const c = FLEET.classes[shipClass];
      const role = i === fleet.flagship ? 'your flagship' : fleet.escorts.includes(i) ? 'sails with you' : 'in port';
      const row = el('div', 'bp-slot');
      row.append(el('div', 'bp-slot-name', `${c.name} ${i + 1}: ${role}`), el('p', 'bp-role', classDetail(shipClass)));
      if (i !== fleet.flagship) {
        row.append(this.button('Make flagship', 'Steer this ship in battle.', null, () => this.handlers.setFlagship(i)));
        const sailing = fleet.escorts.includes(i);
        const full = !sailing && fleet.escorts.length >= FLEET.maxEscorts ? `At most ${FLEET.maxEscorts} escorts` : null;
        row.append(this.button(sailing ? 'Keep in port' : 'Sail with me', sailing ? '' : 'Fights beside your flagship.', full, () => this.handlers.setEscort(i, !sailing)));
      }
      body.append(row);
    });
    if (fleet.ships.length < FLEET.maxShips) {
      const row = el('div', 'bp-slot');
      row.append(el('div', 'bp-slot-name', 'Build a ship'));
      for (const shipClass of SHIP_CLASSES) {
        const c = FLEET.classes[shipClass];
        row.append(this.button(`${c.name}: ${describeCost(c.cost)}`, classDetail(shipClass), canAfford(profile.resources, c.cost) ? null : shortfall(profile, c.cost), () => this.handlers.buyShip(shipClass)));
      }
      body.append(row);
    }
  }

  private button(label: string, detail: string, blocked: string | null, run: () => void, className = ''): HTMLButtonElement {
    const b = el('button', `bp-action ${className}`.trim());
    b.type = 'button';
    b.append(el('span', 'bp-action-label', label));
    if (detail) b.append(el('span', 'bp-action-detail', detail));
    if (blocked) {
      b.disabled = true;
      b.append(el('span', 'bp-action-blocked', blocked));
    } else {
      b.addEventListener('click', run);
    }
    return b;
  }

  /** Place defenses anywhere on Last Light, and upgrade, move or remove what's built (free-placement). */
  private defenses(profile: PublicProfile, body: HTMLElement, slots: { towers: number; mines: number }): void {
    const bySlot = (a: PlacedDefense, b: PlacedDefense) => a.slot - b.slot;
    const towers = profile.defenses.filter((d) => d.type !== 'mine').sort(bySlot);
    const mines = profile.defenses.filter((d) => d.type === 'mine').sort(bySlot);
    body.append(el('h3', 'bp-section', `Towers: ${towers.length} of ${slots.towers} spots`));
    body.append(el('p', 'bp-note', 'Choose Place, then click a spot on Last Light. The ring shows how far it reaches. To move a defense, click it on the island.'));
    const place = el('div', 'bp-slot-actions bp-place');
    for (const type of TOWER_TYPES) place.append(this.placeButton(profile, type, towers.length >= slots.towers));
    body.append(place);
    for (const d of towers) body.append(this.defenseRow(profile, d));
    body.append(el('h3', 'bp-section', `Mines in the water: ${mines.length} of ${slots.mines} spots`));
    const placeMine = el('div', 'bp-slot-actions bp-place');
    placeMine.append(this.placeButton(profile, 'mine', mines.length >= slots.mines));
    body.append(placeMine);
    for (const d of mines) body.append(this.defenseRow(profile, d));
  }

  private placeButton(profile: PublicProfile, type: DefenseType, full: boolean): HTMLElement {
    const cost = defenseCost(type, 1);
    const unlock = COSTS.unlockLevel[type];
    const blocked = full ? 'Every spot is taken. Raise Last Light or buy land for more.' : profile.homeLevel < unlock ? `Needs Last Light at level ${unlock}` : canAfford(profile.resources, cost) ? null : shortfall(profile, cost);
    return this.button(`Place a ${DEFENSE_NAMES[type]}: ${describeCost(cost)}`, ROLES[type], blocked, () => this.handlers.place(type));
  }

  private defenseRow(profile: PublicProfile, d: PlacedDefense): HTMLElement {
    const row = el('div', 'bp-slot');
    row.append(el('div', 'bp-slot-name', `${DEFENSE_NAMES[d.type]}, level ${d.level}`), el('p', 'bp-role', ROLES[d.type]));
    const actions = el('div', 'bp-slot-actions');
    if (d.level < 3) {
      const cost = defenseCost(d.type, d.level + 1);
      actions.append(this.button(`Upgrade: ${describeCost(cost)}`, '', canAfford(profile.resources, cost) ? null : shortfall(profile, cost), () => this.handlers.upgrade(d.type, d.slot)));
    }
    actions.append(this.button('Move (free)', 'Click a new spot on Last Light.', null, () => this.handlers.move(d.type, d.slot)));
    const spent = spentOn(d.type, d.level);
    const refund = { gold: Math.floor(spent.gold * COSTS.refund), ectoplasm: Math.floor(spent.ectoplasm * COSTS.refund) };
    actions.append(this.button(`Remove: get back ${describeCost(refund)}`, '', null, () => this.handlers.remove(d.type, d.slot), 'bp-remove'));
    row.append(actions);
    return row;
  }

  /** Land Last Light can buy (island-shapes). */
  private landRows(profile: PublicProfile, body: HTMLElement): void {
    body.append(el('h3', 'bp-section', 'Grow Last Light'));
    body.append(el('p', 'bp-note', 'Buy land to widen the island: more ground to build on, and more spots. Raiders and the ghost fleet fight the island as it is.'));
    const owned = new Set<string>(profile.land ?? []);
    for (const plot of LAND.plots) {
      const row = el('div', `bp-slot${owned.has(plot.id) ? ' bp-slot-on' : ''}`);
      const adds = plot.id === 'islet' ? `A second hill to the north, joined by a sandy causeway. +${LAND.isletTowers} tower spots, +${LAND.isletMines} mine spot.` : `A headland on the ${PLOT_SIDE[plot.id]} shore. +${LAND.headlandTowers} tower spot.`;
      row.append(el('div', 'bp-slot-name', `${plot.name}${owned.has(plot.id) ? ' (yours)' : ''}`), el('p', 'bp-role', adds));
      if (!owned.has(plot.id)) {
        const cost = landCost(profile, plot.id);
        const blocked = plot.id === 'islet' && profile.homeLevel < LAND.isletLevel ? `Needs Last Light at level ${LAND.isletLevel}` : canAfford(profile.resources, cost) ? null : shortfall(profile, cost);
        row.append(this.button(`Buy: ${describeCost(cost)}`, '', blocked, () => this.handlers.buyLand(plot.id)));
      }
      body.append(row);
    }
  }

  private crewRow(profile: PublicProfile, role: CrewRole): HTMLElement {
    const slot = profile.crew[role];
    const row = el('div', 'bp-slot');
    const state = slot.state === 'ghost' ? `a ghost, ${slot.battlesLeft} ${slot.battlesLeft === 1 ? 'battle' : 'battles'} left` : slot.state === 'living' ? 'alive' : 'gone';
    row.append(el('div', 'bp-slot-name', `${CREW_NAMES[role]}: ${state}`), el('p', 'bp-role', crewEffect(role, slot.state)));
    if (slot.state === 'ghost') {
      const cost = CREW.keepGhostCost;
      row.append(this.button(`Keep for ${CREW.ghostBattles} more battles: ${describeCost(cost)}`, 'Ghosts fade when their battles run out.', canAfford(profile.resources, cost) ? null : shortfall(profile, cost), () => this.handlers.keepCrew(role)));
    } else if (slot.state === 'none') {
      const cost = CREW.hireCost;
      row.append(this.button(`Hire a new ${CREW_NAMES[role]}: ${describeCost(cost)}`, crewEffect(role, 'living'), canAfford(profile.resources, cost) ? null : shortfall(profile, cost), () => this.handlers.hireCrew(role)));
    }
    return row;
  }

  /** The next ghost fleet, and the chapel where cursed gold is cleansed. */
  private chapelRow(profile: PublicProfile): HTMLElement {
    const row = el('div', 'bp-slot bp-chapel');
    const fleet = fleetFor(profile);
    row.append(
      el('div', 'bp-slot-name', `Next ghost fleet: ${fleet.count} ${fleet.count === 1 ? 'ship' : 'ships'} at level ${fleet.level}`),
      el('p', 'bp-role', `Every ${BLOOD_MOON.cursedGoldPerExtraShip} cursed gold you hold adds a ship. Spirit Lanterns reveal ghosts; Cannon Towers can't see them in the fog.`),
    );
    const cleanse = profile.cleanse;
    if (cleanse) {
      const minutes = Math.max(0, Math.ceil((cleanse.readyAt - this.now) / 60_000));
      row.append(el('p', 'bp-note', minutes > 0 ? `The chapel is cleansing ${cleanse.amount} cursed gold: ready in ${minutes} min.` : `${cleanse.amount} gold is cleansed and arrives with your next tribute.`));
    } else if (profile.resources.cursedGold > 0) {
      row.append(
        this.button(
          `Cleanse ${profile.resources.cursedGold} cursed gold at the chapel`,
          `It comes back as plain gold in ${Math.round(BLOOD_MOON.cleanseSeconds / 60)} minutes, and stops drawing ghosts at once.`,
          null,
          () => this.handlers.cleanse(),
        ),
      );
    }
    return row;
  }

  private partRow(profile: PublicProfile, part: ShipPart): HTMLElement {
    // Captains saved before a part existed don't have it yet.
    const level = profile.weapons[part] ?? 0;
    const row = el('div', 'bp-slot');
    // Support boats stop at two; every other part has three levels.
    const most = part === 'boats' ? TROOPS.maxBoats : 3;
    const status = level === 0 ? 'locked' : part === 'boats' ? `${level} of ${most}` : `level ${level} of ${most}`;
    row.append(el('div', 'bp-slot-name', `${SHIP_PART_NAMES[part]}: ${status}`), el('p', 'bp-role', partDetail(part, level)));
    const cost = shipUpgradeCost(profile, part);
    if (cost) {
      const verb = level === 0 ? 'Unlock' : 'Upgrade';
      row.append(this.button(`${verb}: ${describeCost(cost)}`, partDetail(part, level + 1), canAfford(profile.resources, cost) ? null : shortfall(profile, cost), () => this.handlers.upgradeShip(part)));
    }
    return row;
  }
}
