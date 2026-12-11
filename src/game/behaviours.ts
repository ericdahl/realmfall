// Monster behaviours that each ask something new of the player, one new monster apiece:
// the brigand shieldman (shielded) so far.
import type { Entity } from './types';
import { angDiff, angleTo } from './world';

/** A shieldman turns this share of melee and ranged attacks that come from its front... */
export const SHIELD_BLOCK = 0.7;
/** ...that is, from within this of where it faces, either side (60 degrees) */
export const SHIELD_ARC = Math.PI / 3;

/** Does the shield take a blow from `a`? Only from the front, and not while the shieldman is stunned (checked by the caller). */
export const shieldFaces = (d: Entity, a: Entity) => Math.abs(angDiff(angleTo(d, a), d.facing)) <= SHIELD_ARC;

/** One line for the target frame on what this kind of monster does that others don't. */
export function mobTrait(e: Entity): string {
  if (e.mob?.shielded) return 'Shielded: blocks from the front';
  return '';
}
