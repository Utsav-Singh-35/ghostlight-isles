import { buildDefense, dismissTroop, moveTroop, recruitTroop, removeDefense, upgradeDefense, upgradeHome, upgradeShip, type CommandResult } from '../sim/base';
import { buyShip, setEscort, setFlagship } from '../sim/fleet';
import { publicProfile, type Profile } from '../sim/profile';
import { saveProfile } from './players';
import { HttpError, route, type ServerContext } from './router';

/** Saves a successful command, or answers 400 with the reason it was refused. */
async function commit(ctx: ServerContext, result: CommandResult): Promise<{ profile: ReturnType<typeof publicProfile> }> {
  if (!result.ok) throw new HttpError(400, result.reason);
  const profile: Profile = result.profile;
  await saveProfile(ctx, profile);
  return { profile: publicProfile(profile) };
}

const slotOf = (body: Record<string, unknown>) => (typeof body.slot === 'number' ? body.slot : Number.NaN);

route('POST', '/base/build', true, async ({ ctx, body, profile }) => commit(ctx, buildDefense(profile, body.type, slotOf(body))));
route('POST', '/base/upgrade', true, async ({ ctx, body, profile }) => commit(ctx, upgradeDefense(profile, body.type, slotOf(body))));
route('POST', '/base/remove', true, async ({ ctx, body, profile }) => commit(ctx, removeDefense(profile, body.type, slotOf(body))));
route('POST', '/base/home', true, async ({ ctx, profile }) => commit(ctx, upgradeHome(profile)));
route('POST', '/ship/upgrade', true, async ({ ctx, body, profile }) => commit(ctx, upgradeShip(profile, body.part)));

// The Tavern.
route('POST', '/troops/recruit', true, async ({ ctx, body, profile }) => commit(ctx, recruitTroop(profile, body.type, body.post)));
route('POST', '/troops/move', true, async ({ ctx, body, profile }) => commit(ctx, moveTroop(profile, body.type, body.from)));
route('POST', '/troops/dismiss', true, async ({ ctx, body, profile }) => commit(ctx, dismissTroop(profile, body.type, body.from)));

// The fleet.
route('POST', '/fleet/buy', true, async ({ ctx, body, profile }) => commit(ctx, buyShip(profile, body.shipClass)));
route('POST', '/fleet/flagship', true, async ({ ctx, body, profile }) => commit(ctx, setFlagship(profile, body.index)));
route('POST', '/fleet/escort', true, async ({ ctx, body, profile }) => commit(ctx, setEscort(profile, body.index, body.sail)));
