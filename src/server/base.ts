import { buildDefense, buyLand, dismissTroop, moveDefense, moveTroop, placeDefense, recruitTroop, removeDefense, upgradeDefense, upgradeHome, upgradeShip, type CommandResult } from '../sim/base';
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

// With a spot (x, z) the defense goes there (free-placement); without one it takes the slot asked for, as before.
route('POST', '/base/build', true, async ({ ctx, body, profile }) =>
  commit(ctx, body.x !== undefined || body.z !== undefined ? placeDefense(profile, body.type, body.x, body.z) : buildDefense(profile, body.type, slotOf(body))),
);
route('POST', '/base/move', true, async ({ ctx, body, profile }) => commit(ctx, moveDefense(profile, body.type, slotOf(body), body.x, body.z)));
route('POST', '/base/land', true, async ({ ctx, body, profile }) => commit(ctx, buyLand(profile, body.plot)));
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
