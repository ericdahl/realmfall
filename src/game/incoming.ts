/**
 * Heals on their way: the direct heals being cast on the hero and their companions, so a bar can
 * show what will fill it before it does. Only a heal whose size is known when it lands counts:
 * one target, no heal over time, no group heal, nothing instant. Rolls nothing and changes nothing.
 */
import { ABILITIES } from './data';
import { dist, type World } from './world';
import type { Entity } from './types';

/** A heal of one target that lands all at once at the end of a cast. */
export function directHeal(abId: string): boolean {
  const ab = ABILITIES[abId];
  return !!ab && !!ab.heal && !!ab.power && !!ab.cast && ab.target === 'ally' && !ab.effects?.some((f) => f.type === 'hot');
}

/** How far from a recipient a caster's heal can still land: the longest direct heal's range, with the slack finishCast allows. */
const REACH = Math.max(...Object.keys(ABILITIES).filter(directHeal).map((id) => ABILITIES[id].range ?? 30)) + 6;

export interface Incoming {
  /** the sum of the heals' estimates, never more than the health the recipient is missing */
  amount: number;
  /** how many casts it is */
  casts: number;
}

/**
 * The direct heals being cast on `t` that would land if they finished now: by finishCast's own
 * rules, a living target within the spell's range of its caster, or the caster themself. Null when
 * there are none, or nothing to fill.
 */
export function incomingHeal(w: World, t: Entity): Incoming | null {
  if (t.dead) return null;
  const missing = Math.max(0, t.maxHp - t.hp);
  let sum = 0, casts = 0;
  w.near(t.x, t.z, REACH, (e) => {
    const c = e.cast;
    if (!c || c.target !== t.id || e.dead || !directHeal(c.ab)) return;
    const ab = ABILITIES[c.ab];
    if (e !== t && (!w.friendly(e, t) || dist(e, t) > (ab.range ?? 30) + 6)) return;
    sum += w.healEstimate(e, ab, t);
    casts++;
  });
  if (!casts || missing <= 0) return null;
  return { amount: Math.round(Math.min(missing, sum)), casts };
}
