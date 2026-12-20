import { ABILITIES, CLASSES, type AbilityDef } from './data';
import { SAP_MUL, wearing } from './itemEffects';
import { lineOf, type LineDef } from './specs';
import type { Entity } from './types';
import type { World } from './world';

/** The least and most a normal roll gives, rounded as the game rounds what lands. */
export interface Span { low: number; high: number }

/** Over time: what each tick gives, how many ticks, and the whole. */
export interface Over { tick: Span; ticks: number; total: Span }

/**
 * What an ability would do for this hero as things stand: gear, buffs, level and lines, with no
 * critical hit and before the target's armour, level and resistances. Conditional extras (embers,
 * distortion, berserk, briars, a perfect guard) are left out. Fields that don't apply are absent.
 */
export interface AbilityEstimate {
  /** a normal hit */
  damage?: Span;
  /** a blast's damage is for each enemy in it */
  each?: boolean;
  /** a direct heal, before any overheal */
  heal?: Span;
  /** the bleed or burn a landed hit leaves */
  dot?: Over;
  /** a heal over time */
  hot?: Over;
  /** seconds to cast or draw, after haste */
  cast?: number;
  /** seconds a mesmerize holds a target without Determination; half that on an elite */
  mez?: number;
}

const span = (base: number, lo: number, hi: number): Span => ({ low: Math.max(1, Math.round(base * lo)), high: Math.max(1, Math.round(base * hi)) });
const over = (tick: Span, dur: number): Over => {
  // a tick falls each second from the first, the last on the second it ends
  const ticks = Math.floor(dur + 1e-6);
  return { tick, ticks, total: { low: tick.low * ticks, high: tick.high * ticks } };
};

/** The weapon hit under a style or shot, before its ±roll: World.swing for a style, World.resolve for the rest. */
function weaponBase(w: World, e: Entity, ab: AbilityDef) {
  const ranged = ab.kind !== 'style' && ab.school === 'ranged';
  let base = e.weapon.dps * e.weapon.speed * w.statMul(e, ranged ? 'dex' : 'str') * w.weaponSpec(e, ranged) * (1 + (ab.bonus ?? 0));
  if (ab.kind === 'style' && e.cls) base *= CLASSES[e.cls].melee;
  return base;
}

/** An estimate for `e` using `abId`. Asks without changing anything and rolls no dice. */
export function estimateAbility(w: World, e: Entity, abId: string): AbilityEstimate {
  const ab = ABILITIES[abId];
  const out: AbilityEstimate = {};
  if (!ab) return out;
  if (ab.kind === 'shot' || ab.kind === 'spell') out.cast = (ab.cast ?? 2) / (1 + w.buffSum(e, 'haste'));
  let hit: Span | undefined;
  if (ab.power && ab.heal) {
    const roll = span(w.spellBase(e, ab) * (wearing(w, e, 'sap') ? SAP_MUL : 1), 0.9, 1.1);
    const hot = ab.effects?.find((f) => f.type === 'hot');
    if (hot) out.hot = over(roll, hot.dur);
    else out.heal = roll;
  } else if (ab.power) {
    hit = span(w.spellBase(e, ab), 0.9, 1.1);
  } else if (ab.bonus !== undefined) {
    // a style rides the swing's wider roll
    hit = ab.kind === 'style' ? span(weaponBase(w, e, ab), 0.85, 1.15) : span(weaponBase(w, e, ab), 0.9, 1.1);
  }
  if (hit) {
    out.damage = hit;
    if (ab.target === 'pbaoe' || ab.target === 'enemyAoe') out.each = true;
    const dot = ab.effects?.find((f) => f.type === 'dot');
    if (dot && dot.type === 'dot') out.dot = over({ low: Math.max(1, Math.round(hit.low * dot.value)), high: Math.max(1, Math.round(hit.high * dot.value)) }, dot.dur);
  }
  const mez = ab.effects?.find((f) => f.type === 'mez');
  if (mez && mez.type === 'mez') out.mez = mez.dur + (mez.perLevel ?? 0) * w.powerLevel(e, ab);
  return out;
}

/** The hero with one line at another level, for asking what training would change. Nothing real is touched. */
export function withLine(e: Entity, line: string, level: number): Entity {
  return { ...e, specs: { ...(e.specs ?? {}), [line]: level } };
}

/** The next rank of an ability's line, if training could take it there, with what it costs. */
export interface NextRank {
  line: LineDef;
  level: number;
  cost: number;
  /** the estimate at that rank */
  then: AbilityEstimate;
}

/**
 * What the next point in this ability's line would make of it, or why there is none: a line can't
 * pass the hero's level. Null when the ability belongs to no line of theirs.
 */
export function nextRank(w: World, e: Entity, abId: string): NextRank | { line: LineDef; capped: true } | null {
  if (!e.cls) return null;
  const line = lineOf(e.cls, abId);
  if (!line) return null;
  const lv = e.specs?.[line.id] ?? 1;
  if (lv >= e.level) return { line, capped: true };
  return { line, level: lv + 1, cost: lv + 1, then: estimateAbility(w, withLine(e, line.id, lv + 1), abId) };
}

/** Do two estimates say the same, number for number? */
export function sameEstimate(a: AbilityEstimate, b: AbilityEstimate): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
