/** The captain's own choices: their power, their ship's look, Blood Moon bargains and bounties. */
import { isAbility } from '../sim/abilities';
import { strikeBargain, BARGAIN_NAMES } from '../sim/bargains';
import { bountyBoard, claimBounty } from '../sim/bounties';
import { setCostume } from '../sim/costumes';
import { addReport, publicProfile, type Profile } from '../sim/profile';
import { saveProfile } from './players';
import { HttpError, route } from './router';

route('POST', '/captain/ability', true, async ({ ctx, body, profile }) => {
  if (!isAbility(body.ability)) throw new HttpError(400, 'There is no such power.');
  const next: Profile = { ...profile, ability: body.ability };
  await saveProfile(ctx, next);
  return { profile: publicProfile(next) };
});

route('POST', '/captain/costume', true, async ({ ctx, body, profile }) => {
  const result = setCostume(profile, body.slot, body.id);
  if (!result.ok) throw new HttpError(400, result.reason);
  await saveProfile(ctx, result.profile);
  return { profile: publicProfile(result.profile) };
});

route('POST', '/ghosts/bargain', true, async ({ ctx, body, profile }) => {
  const now = ctx.now();
  const result = strikeBargain(profile, body.choice, now);
  if (!result.ok) throw new HttpError(409, result.reason);
  const choice = result.profile.bargain!.choice;
  const next = addReport(result.profile, {
    at: now,
    title: `You struck a bargain: ${BARGAIN_NAMES[choice]}`,
    detail: choice === 'gunpowder' ? `You paid ${result.paid} gold for dry powder.` : choice === 'veil' ? 'The fleet passed Last Light by. Your next attack starts cursed.' : 'Double loot, double danger.',
    tone: 'neutral',
  });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), paid: result.paid, now };
});

route('GET', '/bounties', true, async ({ ctx, profile }) => {
  const now = ctx.now();
  return { bounties: bountyBoard(profile, now).map((b) => ({ id: b.bounty.id, text: b.bounty.text, goal: b.bounty.goal, progress: b.progress, done: b.done, claimed: b.claimed, gold: b.bounty.gold, ectoplasm: b.bounty.ectoplasm })), now };
});

route('POST', '/bounties/claim', true, async ({ ctx, body, profile }) => {
  const result = claimBounty(profile, body.id, ctx.now());
  if (!result.ok) throw new HttpError(400, result.reason);
  await saveProfile(ctx, result.profile);
  return { profile: publicProfile(result.profile), paid: result.paid };
});
