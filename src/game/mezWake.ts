import { ABILITIES, type AbilityDef } from './data';
import type { Entity } from './types';
import { cap, dist, nm, plural, type World } from './world';

/** Any damage wakes a sleeper, a bleed or burn too. A snare, root, stun, taunt or another sleep doesn't. */
export function harms(ab: AbilityDef): boolean {
  return (!!ab.power && !ab.heal) || ab.bonus !== undefined || !!ab.effects?.some((f) => f.type === 'dot');
}

/** Farther than any bolt can fly and its blast can spread: a sleeper beyond it can't be reached from here. */
export const WAKE_REACH = Math.max(...Object.values(ABILITIES).map((a) => (a.range ?? 0) + (a.radius ?? 0))) + 4;

/**
 * The mesmerized enemies this caster can see, nearest first: the only sleepers a forecast may count.
 * One sweep, shared by every slot of the hotbar. A sleeper out of sight or hidden is never named.
 */
export function sleepersSeen(w: World, e: Entity, reach = WAKE_REACH): Entity[] {
  const out: Entity[] = [];
  w.near(e.x, e.z, reach, (o) => {
    if (o !== e && !o.dead && w.hostile(e, o) && w.has(o, 'mez') && w.canSee(e, o) && w.los(e, o)) out.push(o);
  });
  return out.sort((a, b) => dist(e, a) - dist(e, b));
}

/** The bleed or burn ticking on a sleeper, whose next tick wakes it whatever anyone does. */
export function wakingWound(o: Entity) {
  return o.effects.find((f) => f.type === 'dot');
}

/** Whom an attack would wake: those it would newly wake, and those a bleed or burn already on them wakes anyway. */
export interface WakeForecast { wake: Entity[]; anyway: Entity[] }

/**
 * The sleepers an ability would wake if it went off now, where its caster and target stand: the
 * target of a bolt, shot or style, or every sleeper inside the real circle of a blast (measured as
 * World.resolve measures it, from the caster or the target, and through walls only where the blast
 * itself would reach). Only sleepers in `sleepers` count. Null when it would wake nobody.
 */
export function wakeForecast(
  w: World, e: Entity, abId: string, target: Entity | null | undefined, sleepers: Entity[] = sleepersSeen(w, e),
): WakeForecast | null {
  const ab = ABILITIES[abId];
  if (!ab || !sleepers.length || !harms(ab)) return null;
  let hit: Entity[] = [];
  if (ab.target === 'enemy') {
    if (target && sleepers.includes(target)) hit = [target];
  } else if (ab.target === 'enemyAoe' || ab.target === 'pbaoe') {
    const centre = ab.target === 'pbaoe' || ab.falloff ? e : target;
    if (!centre || (ab.target === 'enemyAoe' && !w.hostile(e, centre))) return null;
    const r = ab.radius ?? 8;
    hit = sleepers.filter((o) => dist(centre, o) <= r && (!ab.falloff || w.blastReaches(e, o)));
  }
  if (!hit.length) return null;
  const wake: Entity[] = [], anyway: Entity[] = [];
  for (const o of hit) (wakingWound(o) ? anyway : wake).push(o);
  return { wake, anyway };
}

/** "the brigand", "2 grave callers and Ser Varric": whom a warning names, alike kinds counted together. */
function whom(list: Entity[]): string {
  const groups = new Map<string, { e: Entity; n: number }>();
  for (const o of list) {
    const g = groups.get(nm(o));
    if (g) g.n++;
    else groups.set(nm(o), { e: o, n: 1 });
  }
  const shown = [...groups.values()].map(({ e, n }) => n === 1 ? nm(e) : e.kind === 'mob' && !e.named ? `${n} ${plural(e.name)}` : `${nm(e)} ×${n}`);
  if (shown.length > 3) shown.splice(2, shown.length - 2, `${shown.length - 2} more`);
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
}

/** "Will wake 2 mesmerized enemies: the brigand and the grey wolf.", and who wakes anyway. */
export function wakeText(f: WakeForecast): string {
  const out: string[] = [];
  if (f.wake.length) out.push(`Will wake ${f.wake.length} mesmerized ${f.wake.length === 1 ? 'enemy' : 'enemies'}: ${whom(f.wake)}.`);
  if (f.anyway.length) out.push(`${cap(whom(f.anyway))} will wake anyway: ${f.anyway.length === 1 ? 'it is' : 'they are'} bleeding.`);
  return out.join(' ');
}
