import { ABILITIES, CLASSES, wieldersText } from './data';
import { estimateAbility, type AbilityEstimate, type Span } from './estimate';
import { NAMED_ITEMS } from './itemEffects';
import { canWear, canWield, wearLevel, type Item, type Slot } from './items';
import type { Entity } from './types';
import type { World } from './world';

/** The hero as they would be wearing `gear`: a copy with the same buffs, lines and level. The real hero is untouched. */
export function heroWearing(w: World, e: Entity, gear: Partial<Record<Slot, Item>>): Entity {
  return { ...e, ...w.derivedFor(e, gear) };
}

/** The blow the armour row is measured against: this much, from a foe of the hero's own level. */
export const REFERENCE_BLOW = 100;

/** What a plain blow of REFERENCE_BLOW from a foe of the hero's level would leave after their armour, as World.mitigate takes it off. */
export function blowTaken(w: World, e: Entity): number {
  const af = e.af * (1 + w.buffSum(e, 'armor'));
  const absorb = Math.min(0.75, af / (af + 10 + 2 * e.level));
  return Math.round(REFERENCE_BLOW * (1 - absorb));
}

/** Seconds between the hero's own attacks, after haste, as World sets swingAt. */
export function swingInterval(w: World, e: Entity): number {
  return e.weapon.speed / (1 + w.buffSum(e, 'haste'));
}

/** A plain attack's normal hit, before the target's armour and level: World.swing without a style. */
export function swingHit(w: World, e: Entity): Span {
  const ranged = !!e.weapon.ranged;
  let base = e.weapon.dps * e.weapon.speed * w.statMul(e, ranged ? 'dex' : 'str') * w.weaponSpec(e, ranged);
  if (!ranged && e.cls) base *= CLASSES[e.cls].melee;
  return { low: Math.max(1, Math.round(base * 0.85)), high: Math.max(1, Math.round(base * 1.15)) };
}

/** One line of a comparison: what it is now, what it would be, and whether that is a gain (null: no change). */
export interface GearRow { label: string; now: string; then: string; change: string; gain: boolean | null }

export interface GearPreview {
  /** why the hero can't put it on, when they can't: then there are no rows */
  why?: string;
  rows: GearRow[];
  /** named effects, which the rows leave out: the one it brings and the one it would take away */
  brings?: string;
  loses?: string;
}

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
const range = (s: Span) => (s.low === s.high ? `${s.low}` : `${s.low}–${s.high}`);
const mid = (s: Span) => (s.low + s.high) / 2;
const signed = (n: number, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}${unit}`;

function row(label: string, a: number, b: number, show: (n: number) => string, diff: (d: number) => string, higherIsBetter = true): GearRow {
  const d = b - a;
  const same = Math.abs(d) < 1e-9;
  return { label, now: show(a), then: show(b), change: same ? '' : diff(d), gain: same ? null : (d > 0) === higherIsBetter };
}

/** The first ability on the hotbar, then of those known, whose numbers the gear moves; else the first with numbers at all. */
function skillFor(w: World, e: Entity, now: Entity, then: Entity, hotbar: (string | null)[]): { id: string; a: AbilityEstimate; b: AbilityEstimate } | null {
  const ids = [...hotbar.filter((id): id is string => !!id), ...e.abilities].filter((id, i, all) => all.indexOf(id) === i && ABILITIES[id]);
  let first: { id: string; a: AbilityEstimate; b: AbilityEstimate } | null = null;
  for (const id of ids) {
    const a = estimateAbility(w, now, id);
    const span = a.damage ?? a.heal ?? a.hot?.tick;
    if (!span) continue;
    const b = estimateAbility(w, then, id);
    const pick = { id, a, b };
    if (JSON.stringify(a) !== JSON.stringify(b)) return pick;
    first ??= pick;
  }
  return first;
}

/**
 * What putting `it` on would change for this hero, in the units the fight is fought in: health,
 * power, what a reference blow leaves after armour, the chance to block, parry or evade, the time
 * between attacks and what one lands, and one of their skills. Both sides are worked out the same
 * way from the same buffs and lines; nothing is equipped, rolled or spent.
 */
export function gearPreview(w: World, e: Entity, equip: Partial<Record<Slot, Item>>, hotbar: (string | null)[], it: Item): GearPreview {
  if (!e.cls) return { rows: [] };
  if (!canWear(it, e.level)) return { why: `You can wear it from level ${wearLevel(it)}.`, rows: [] };
  if (!canWield(it, e.cls) && it.weapon) return { why: `Only ${wieldersText(it.weapon)} can fight with this.`, rows: [] };
  const was = equip[it.slot];
  const now = heroWearing(w, e, equip);
  const then = heroWearing(w, e, { ...equip, [it.slot]: it });
  const rows: GearRow[] = [
    row('Health', now.maxHp, then.maxHp, String, (d) => signed(d)),
  ];
  if (now.maxPower || then.maxPower) rows.push(row('Power', now.maxPower, then.maxPower, String, (d) => signed(d)));
  rows.push(row(`A ${REFERENCE_BLOW}-point blow lands for`, blowTaken(w, now), blowTaken(w, then), String, (d) => signed(d), false));
  for (const [k, name] of [['block', 'Block'], ['parry', 'Parry'], ['evade', 'Evade']] as const) {
    if (now[k] || then[k]) rows.push(row(name, now[k], then[k], pct, (d) => signed(Math.round(d * 1000) / 10, '%')));
  }
  const ia = swingInterval(w, now), ib = swingInterval(w, then);
  rows.push(row('Attacks every', ia, ib, (n) => `${n.toFixed(1)}s`, (d) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}s`, false));
  const ha = swingHit(w, now), hb = swingHit(w, then);
  const hit = row('An attack hits for', mid(ha), mid(hb), String, (d) => signed(Math.round(d)));
  rows.push({ ...hit, now: range(ha), then: range(hb) });
  // damage a second from plain attacks: the hit over the time between them
  rows.push(row('Attack damage a second', Math.round(mid(ha) / ia), Math.round(mid(hb) / ib), String, (d) => signed(d)));
  const skill = skillFor(w, e, now, then, hotbar);
  if (skill) {
    const pick = (x: AbilityEstimate) => x.damage ?? x.heal ?? x.hot!.tick;
    const sa = pick(skill.a), sb = pick(skill.b);
    const verb = skill.a.damage ? 'hits for' : skill.a.hot ? 'heals a second for' : 'heals for';
    const r = row(`${ABILITIES[skill.id].name} ${verb}`, mid(sa), mid(sb), String, (d) => signed(Math.round(d)));
    rows.push({ ...r, now: range(sa), then: range(sb) });
  }
  const out: GearPreview = { rows };
  if (it.effect) out.brings = NAMED_ITEMS[it.effect].text;
  if (was?.effect && was.effect !== it.effect) out.loses = NAMED_ITEMS[was.effect].text;
  return out;
}
