/**
 * The open sea's events in the game: the flare, fog ambushes, drifters, treasure maps, the kraken,
 * trick-or-treat callers and Blood Moon bargains. Works out what to show from the simulation and
 * the captain's profile, and talks to the server through the host. Never changes the simulation.
 */
import type { Effect } from '../audio/synth';
import { SEA, VISITS } from '../sim/balance';
import { BARGAIN_IDS, BARGAIN_NAMES, BARGAIN_TEXT, bargainFor, moonKey } from '../sim/bargains';
import type { BattleResult, BattleSetup } from '../sim/battle';
import { krakenAt } from '../sim/kraken';
import { hasClaimed, type PublicProfile } from '../sim/profile';
import { ambushId, bankHoldsAmbush, digSpot, driftersAt, fogAt, fogBanksAt, markSpot, mapClue, seaWindow, type Drifter } from '../sim/sea';
import type { ShipState } from '../sim/ship';
import { visitorAt } from '../sim/visits';
import type { World } from '../sim/world';
import type { Session } from '../net/session';
import type { SeaView } from '../render/seaEvents';
import { ChoiceCard } from '../ui/choiceCard';
import { createNotice, type Notice } from '../ui/notice';
import type { PromptAction } from '../ui/prompt';
import type { ResultInfo } from '../ui/resultScreen';
import type { BattleTicket } from './app';

export interface EventHost {
  readonly world: World;
  session(): Session | null;
  /** Progress, ambushes and callers only happen in the standard sea. */
  readonly standardSea: boolean;
  /** No automatic fights (tests and recording). */
  readonly calm: boolean;
  /** True while sailing with nothing else on screen. */
  free(): boolean;
  ship(): ShipState;
  groundAt(islandId: number, x: number, z: number): number;
  guarded(action: () => Promise<void>): Promise<void>;
  startBattle(ticket: BattleTicket): void;
  toast(text: string, tone: 'good' | 'bad' | 'neutral', seconds?: number): void;
  play(effect: Effect): void;
  showResult(info: ResultInfo): void;
  /** True while the ghost fleet is on its way to Last Light. */
  fleetComing(): boolean;
  /** Calls the fleet off locally (the Veil). */
  stopFleet(): void;
  battleLines(result: BattleResult): string[];
}

/** Where a caller's ship anchors off Last Light. */
const VISITOR_ANGLE = 2.3;

export class SeaEventsController {
  private flare: { x: number; z: number; at: number } | null = null;
  private flareReady = 0;
  /** An ambush request is on its way, so the fog doesn't spring twice. */
  private springing = false;
  private readonly bargainCard: ChoiceCard;
  private readonly visitCard: ChoiceCard;
  private readonly krakenNotice: Notice;
  /** The Blood Moon whose bargain the captain waved away. */
  private declined: string | null = null;

  /**
   * `cards` is the foot of the right column (the bargain card), `column` the captain's column on the
   * left (the caller's card stacks under the orders there) and `notes` the notices over the bottom strip.
   */
  constructor(
    private readonly host: EventHost,
    cards: HTMLElement,
    column: HTMLElement,
    notes: HTMLElement,
  ) {
    this.bargainCard = new ChoiceCard(cards, 'cc-bargain');
    this.visitCard = new ChoiceCard(column, 'cc-visit');
    this.krakenNotice = createNotice(notes, 'notice-kraken');
  }

  private now(): number {
    return this.host.session()?.now() ?? Date.now();
  }

  private profile(): PublicProfile | null {
    return this.host.session()?.profile ?? null;
  }

  /** F at sea: fire a flare that lights the fog round the ship. */
  fireFlare(time: number): void {
    if (!this.host.free()) return;
    if (time < this.flareReady) {
      this.host.toast(`The next flare is ready in ${Math.ceil(this.flareReady - time)} s.`, 'neutral', 2);
      return;
    }
    const s = this.host.ship();
    this.flare = { x: s.x, z: s.z, at: time };
    this.flareReady = time + SEA.flare.cooldownSeconds;
    this.host.play('bell');
    this.host.toast('Flare up! Ghost-lights show which fog hides an ambush.', 'neutral', 3);
  }

  /** What the sea's events look like now, and how deep in fog the ship is. */
  view(time: number): { sea: SeaView; fogBoost: number } {
    const now = this.now();
    const profile = this.profile();
    const world = this.host.world;
    const round = seaWindow(now);
    const banks = fogBanksAt(world.seed, now);
    const armed = new Set<number>();
    if (this.host.standardSea && profile) for (const b of banks) if (bankHoldsAmbush(world.seed, b.index, round) && !hasClaimed(profile, ambushId(round, b.index))) armed.add(b.index);
    const drifters = this.host.standardSea && profile ? driftersAt(world, now).filter((d) => !hasClaimed(profile, d.id)) : [];
    const marks = (profile?.maps ?? []).flatMap((m) => {
      const island = world.islands[m.islandId];
      if (!island) return [];
      const p = markSpot(island, m.angle);
      return [{ x: p.x, z: p.z, y: this.host.groundAt(island.id, p.x, p.z) }];
    });
    const home = world.islands[0]!;
    const visitor = this.host.standardSea && profile && visitorAt(profile, now) ? { x: home.x + Math.sin(VISITOR_ANGLE) * (home.radius + 28), z: home.z + Math.cos(VISITOR_ANGLE) * (home.radius + 28), heading: VISITOR_ANGLE + Math.PI / 2 } : null;
    const s = this.host.ship();
    const fog = fogAt(banks, s.x, s.z);
    return {
      sea: { banks, armed, drifters, marks, flare: this.flare ? { x: this.flare.x, z: this.flare.z, age: time - this.flare.at } : null, visitor, ship: { x: s.x, z: s.z } },
      fogBoost: fog?.depth ?? 0,
    };
  }

  /** Once a frame while sailing: spring ambushes, and show the kraken, callers and bargains. */
  frame(view: SeaView): void {
    const profile = this.profile();
    const free = this.host.free();
    if (!profile || !this.host.standardSea || profile.sunk) {
      this.krakenNotice.show(null);
      this.visitCard.hide();
      this.bargainCard.hide();
      return;
    }
    // Deep in a fog bank that hides ghosts, they rise.
    const s = this.host.ship();
    if (free && !this.host.calm && !this.springing) {
      const fog = fogAt(view.banks, s.x, s.z);
      if (fog && fog.depth >= SEA.ambushDepth && view.armed.has(fog.bank.index)) void this.springAmbush(fog.bank.index);
    }
    // One event asks for the captain's attention at a time, the most urgent first: the ghost
    // fleet (with its bargain), then the kraken, then a trick-or-treat caller. The others wait.
    const now = this.now();
    const fleet = this.host.fleetComing();
    const kraken = krakenAt(now);
    const krakenUp = kraken.active && !hasClaimed(profile, `kraken:${kraken.index}`);
    if (krakenUp && free && !fleet) {
      const left = Math.max(0, Math.ceil((kraken.endsAt - now) / 1000));
      this.krakenNotice.show(`The kraken has risen off Last Light! Cut its tentacles before they drag your towers down. It sinks again in ${left} s.`, { label: 'Fight the kraken', run: () => void this.fightKraken() });
    } else this.krakenNotice.show(null);
    const visitor = visitorAt(profile, now);
    if (visitor && free && !fleet && !krakenUp) {
      const bounty = Math.round(visitor.demand * VISITS.trickBounty);
      this.visitCard.show(`${visitor.name} drops anchor at Last Light`, [`"Trick or treat!" They want ${visitor.demand} gold. A treat buys peace, and sometimes a treasure map.`, `Refuse, and their haunted crew attacks Last Light: win ${bounty} gold, or lose ${visitor.demand}.`], [
        { label: `Give a treat (${visitor.demand} gold)`, run: () => void this.treat() },
        { label: 'Refuse', detail: 'Fight their trick at Last Light', primary: true, run: () => void this.refuse() },
      ]);
    } else this.visitCard.hide();
    this.bargains(profile, now);
  }

  /** Offers the Blood Moon's bargains while the fleet is on its way. */
  private bargains(profile: PublicProfile, now: number): void {
    const key = moonKey(profile, now);
    if (!this.host.fleetComing() || !this.host.free() || bargainFor(profile, now) || this.declined === key) {
      this.bargainCard.hide();
      return;
    }
    this.bargainCard.show('Strike a bargain with the Blood Moon?', ['The ghost fleet is on its way. You may strike one bargain before it arrives.'], [
      ...BARGAIN_IDS.map((id) => ({ label: BARGAIN_NAMES[id], detail: BARGAIN_TEXT[id], run: () => void this.strike(id) })),
      { label: 'No bargain', detail: 'Fight the fleet as it comes', run: () => (this.declined = key) },
    ]);
  }

  private async strike(choice: string): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { paid } = await session.request<{ paid: number }>('POST', '/ghosts/bargain', { choice });
      this.bargainCard.hide();
      this.host.play(choice === 'veil' ? 'lit' : 'coin');
      if (choice === 'veil') {
        this.host.stopFleet();
        this.host.toast('The Veil falls. The fleet passes Last Light by, but your next attack starts cursed.', 'neutral', 5);
      } else if (choice === 'gunpowder') this.host.toast(`Dry powder for ${paid} gold: your towers reload faster this siege.`, 'good', 4);
      else this.host.toast('Double loot, double danger. The fleet hits twice as hard.', 'bad', 4);
    });
  }

  /** Prompt actions for a drifter or a dig spot near the ship, or null. */
  prompt(): { title: string; lines: string[]; actions: PromptAction[] } | null {
    const profile = this.profile();
    if (!profile || !this.host.standardSea || profile.sunk) return null;
    const s = this.host.ship();
    const near = this.nearestDrifter(s);
    if (near) {
      return {
        title: 'A ship drifting with nobody at the helm',
        lines: ['No lights, no crew. Something may still be aboard: loot, a map, or worse.'],
        actions: [{ code: 'Digit1', key: '1', label: 'Board her', run: () => void this.board(near) }],
      };
    }
    for (const map of profile.maps ?? []) {
      const island = this.host.world.islands[map.islandId];
      if (!island) continue;
      const spot = digSpot(island, map.angle);
      if (Math.hypot(spot.x - s.x, spot.z - s.z) > SEA.digReach) continue;
      return {
        title: `X marks the spot on ${island.name}`,
        lines: ['The chest is buried here. Its ghost guardians will rise when you dig.'],
        actions: [{ code: 'Digit2', key: '2', label: 'Dig for the treasure', run: () => void this.dig(map.id) }],
      };
    }
    return null;
  }

  private nearestDrifter(s: ShipState): Drifter | null {
    const profile = this.profile();
    if (!profile) return null;
    let best: Drifter | null = null;
    let bestD: number = SEA.boardReach;
    for (const d of driftersAt(this.host.world, this.now())) {
      if (hasClaimed(profile, d.id)) continue;
      const away = Math.hypot(d.x - s.x, d.z - s.z);
      if (away <= bestD) {
        best = d;
        bestD = away;
      }
    }
    return best;
  }

  /** The maps held, as riddles, for the Captain's Log. */
  maps(): Array<{ id: string; lines: string[] }> {
    return (this.profile()?.maps ?? []).map((m) => ({ id: m.id, lines: mapClue(this.host.world, m) }));
  }

  private async springAmbush(bank: number): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    this.springing = true;
    this.host.toast('Ghost ships rise from the fog!', 'bad', 3);
    this.host.play('bell');
    await this.host.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup } }>('POST', '/sea/ambush', { bank });
      this.ambush(ticket, 'Ambush in the fog', 'Sink every ghost ship. Fight or flee: Retreat sails clear.');
    });
    this.springing = false;
  }

  /** Starts an ambush battle that the server settles at /sea/finish. */
  private ambush(ticket: { id: string; setup: BattleSetup }, title: string, objective: string, treasure = false): void {
    const session = this.host.session()!;
    this.host.startBattle({
      title,
      objective,
      setup: ticket.setup,
      finish: async (_live, inputs) => {
        const { outcome } = await session.request<{ outcome: { result: BattleResult; won: boolean; treasure: boolean; rewards: { gold: number; cursedGold: number; ectoplasm: number } } }>('POST', '/sea/finish', { id: ticket.id, inputs });
        const lines = this.host.battleLines(outcome.result);
        const r = outcome.rewards;
        if (r.gold + r.cursedGold + r.ectoplasm > 0) lines.push(`+${r.gold} gold, +${r.cursedGold} cursed gold, +${r.ectoplasm} ectoplasm`);
        if (treasure && !outcome.won) lines.push('The map is still yours: come back and dig again.');
        return { title: outcome.won ? (treasure ? 'The treasure is yours' : 'The ghosts are sunk') : outcome.result.shipSunk ? 'Your ship went down' : 'You got away', tone: outcome.won ? 'win' : 'loss', lines, actions: [] };
      },
    });
  }

  private async board(d: Drifter): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { outcome, ticket } = await session.request<{ outcome: { find: 'loot' | 'map' | 'trap'; log: string; gold?: number; ectoplasm?: number; clue?: string[] | null }; ticket?: { id: string; setup: BattleSetup } }>('POST', '/sea/board', { id: d.id });
      const log = `The last line in her log: "${outcome.log}"`;
      if (outcome.find === 'trap' && ticket) {
        this.host.toast('Her crew never left. The dead rise from the deck!', 'bad', 4);
        this.ambush(ticket, 'The drifter was never empty', 'Sink the ghost crew before they sink you.');
        return;
      }
      this.host.play('coin');
      const lines = [log];
      if (outcome.find === 'map') lines.push('Tucked in the log: a torn treasure map.', ...(outcome.clue ?? []), 'Your maps are in the Captain’s Log (L).');
      else lines.push(`Nobody aboard. You took ${outcome.gold ?? 0} gold and ${outcome.ectoplasm ?? 0} ectoplasm.`);
      this.host.showResult({ title: outcome.find === 'map' ? 'A treasure map!' : 'You searched the drifter', tone: 'win', lines, actions: [] });
    });
  }

  private async dig(mapId: string): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { ticket, islandName } = await session.request<{ ticket: { id: string; setup: BattleSetup }; islandName: string }>('POST', '/maps/dig', { mapId });
      this.ambush(ticket, `Buried treasure on ${islandName}`, 'The guardians rise as you dig. Sink them all to take the chest.', true);
    });
  }

  /** The kraken off Last Light, fought for real. */
  async fightKraken(): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup } }>('POST', '/kraken/fight', {});
      this.host.startBattle({
        title: 'The kraken rises off Last Light',
        objective: 'Cut every tentacle before they drag the lighthouse down.',
        setup: ticket.setup,
        finish: async (_live, inputs) => {
          const { outcome } = await session.request<{ outcome: { result: BattleResult; won: boolean; rewards: { gold: number; ectoplasm: number } } }>('POST', '/kraken/finish', { id: ticket.id, inputs });
          const lines = this.host.battleLines(outcome.result);
          if (outcome.won) lines.push(`+${outcome.rewards.gold} gold, +${outcome.rewards.ectoplasm} ectoplasm. The kraken figurehead and sails are yours to wear.`);
          return { title: outcome.won ? 'The kraken sinks back to the deep' : 'The kraken dragged Last Light down', tone: outcome.won ? 'win' : 'loss', lines, actions: [] };
        },
      });
    });
  }

  private async treat(): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { outcome } = await session.request<{ outcome: { paid: number; clue: string[] | null } }>('POST', '/visits/treat', {});
      this.visitCard.hide();
      this.host.play('coin');
      this.host.toast(outcome.clue ? `You paid ${outcome.paid} gold. In thanks they leave a torn treasure map (see the Log).` : `You paid ${outcome.paid} gold and they sail off in peace.`, 'good', 5);
    });
  }

  private async refuse(): Promise<void> {
    const session = this.host.session();
    if (!session) return;
    await this.host.guarded(async () => {
      const { ticket } = await session.request<{ ticket: { id: string; setup: BattleSetup; name: string; demand: number } }>('POST', '/visits/refuse', {});
      this.visitCard.hide();
      this.host.startBattle({
        title: `${ticket.name}'s trick`,
        objective: `Their haunted crew comes for Last Light. Sink both ships for ${Math.round(ticket.demand * VISITS.trickBounty)} gold.`,
        setup: ticket.setup,
        finish: async (_live, inputs) => {
          const { outcome } = await session.request<{ outcome: { result: BattleResult; held: boolean; rewards: { gold: number }; taken: number; name: string } }>('POST', '/visits/finish', { id: ticket.id, inputs });
          const lines = this.host.battleLines(outcome.result);
          lines.push(outcome.held ? `+${outcome.rewards.gold} gold for seeing off the trick.` : `They took ${outcome.taken} gold.`);
          return { title: outcome.held ? 'Trick foiled' : `${outcome.name}'s trick worked`, tone: outcome.held ? 'win' : 'loss', lines, actions: [] };
        },
      });
    });
  }

  /** Hides everything, for battles and menus. */
  hide(): void {
    this.krakenNotice.show(null);
    this.visitCard.hide();
    this.bargainCard.hide();
  }

  debug() {
    const profile = this.profile();
    const now = this.now();
    return {
      flare: this.flare !== null,
      banks: fogBanksAt(this.host.world.seed, now).length,
      drifters: driftersAt(this.host.world, now).length,
      maps: profile?.maps?.length ?? 0,
      kraken: krakenAt(now).active,
      visitor: profile ? visitorAt(profile, now) !== null : false,
      bargainShowing: this.bargainCard.visible,
      visitShowing: this.visitCard.visible,
      firstDrifter: driftersAt(this.host.world, now).map((d) => ({ id: d.id, x: d.x, z: d.z }))[0] ?? null,
    };
  }
}
