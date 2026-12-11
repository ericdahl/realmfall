// Monster behaviours that each ask something new of the player, one new monster apiece:
// the brigand shieldman (shielded) and the bone piper (a summoner) so far.
import type { Entity } from './types';
import { angDiff, angleTo, type World } from './world';

/** A shieldman turns this share of melee and ranged attacks that come from its front... */
export const SHIELD_BLOCK = 0.7;
/** ...that is, from within this of where it faces, either side (60 degrees) */
export const SHIELD_ARC = Math.PI / 3;

/** Does the shield take a blow from `a`? Only from the front, and not while the shieldman is stunned (checked by the caller). */
export const shieldFaces = (d: Entity, a: Entity) => Math.abs(angDiff(angleTo(d, a), d.facing)) <= SHIELD_ARC;

/** A bone piper raises a skeleton every 12 seconds (its `raise_bones` cast, 3 seconds), never more than two at a time, at its own level with half health. */
export const PIPER = { every: 12, max: 2, hp: 0.5, reach: 3 };

/** The skeletons this piper has raised that still stand. */
export const bonesOf = (w: World, e: Entity) => w.list.filter((o) => o.summoner === e.id && !o.dead);

/** One line for the target frame on what this kind of monster does that others don't. */
export function mobTrait(e: Entity): string {
  if (e.mob?.shielded) return 'Shielded: blocks from the front';
  if (e.abilities.includes('raise_bones')) return 'Summoner: raises skeletons; interrupt it';
  if (e.summoner !== undefined) return 'Raised: falls with its piper';
  return '';
}
