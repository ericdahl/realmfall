/**
 * The Taskmaster's bounties: a price on one named monster of the hero's homeland, near the hero's
 * level, with only a rough word of where it was last seen. Its death at the hands of the hero's
 * party settles it; the Taskmaster pays a cull's purse and more, and a piece of Fine gear.
 */
import { MOB_BY_ID, NAMED, REACHES_NAMED_RESPAWN, mobXp } from './data';
import { FRONTIER_R, sectorOf } from './geo';
import { Rng } from './rng';
import type { Bounty, Entity } from './types';
import { dist, type World } from './world';

/** From this level the Taskmaster has bounties to offer. */
export const BOUNTY_FROM = 5;
/** How far from the hero's level the quarry may be: a little below, a little more above. */
export const BOUNTY_LEVELS: readonly [number, number] = [-3, 3];
/** The share of visits a bounty is on offer, when there is a quarry to name. */
export const BOUNTY_CHANCE = 0.5;
/** How far the word of where it was seen can be off, and how wide a ring the map draws round it. */
export const BOUNTY_OFF = 45, BOUNTY_AREA = 90;
/** A landmark this near the sighting names it; further, the country's own name does. */
const NEAR_LANDMARK = 220;
/** A bounty pays this many times what a cull of the same level does. */
export const BOUNTY_SHARE = 1.5;
const CULL_KILLS = 6.5;

/** What a bounty of this level pays, before the Fine item. */
export function bountyPay(level: number) {
  return { xp: Math.round(mobXp(level) * CULL_KILLS * 0.8 * BOUNTY_SHARE), copper: Math.round((level * 40 + 60) * 2) };
}

/** A monster a price could be put on: one of the named, at large or to be raised at a camp of its kind. */
export interface Quarry { name: string; mob: string; level: number; lair: { x: number; z: number } }

/** How near a camp's middle its monsters stand. */
const CAMP = 9;
/** A named monster raised for a bounty comes back after this long if someone else kills it. */
const RESPAWN = 600;

/**
 * Who a bounty could be on now, in the hero's homeland and near their level. First, the named
 * monsters at large there. Then, for a named monster of the homeland not yet in the world, each camp
 * of its kind where it would stand at the right level: word has reached town that it has come
 * down to there. The lords of the reaches are always at large, so they come in by the first way.
 */
export function quarries(w: World): Quarry[] {
  const ch = w.char;
  if (!ch) return [];
  const [lo, hi] = BOUNTY_LEVELS;
  const fits = (level: number) => level >= ch.level + lo && level <= ch.level + hi;
  const home = (x: number, z: number) => Math.hypot(x, z) > FRONTIER_R && sectorOf(x, z) === ch.realm;
  const out: Quarry[] = w.list
    .filter((e) => e.kind === 'mob' && e.named && !e.night && !e.boss && !e.dungeon && !e.dead && fits(e.level) && home(e.spawn.x, e.spawn.z))
    .map((e) => ({ name: e.name, mob: e.mob!.id, level: e.level, lair: { ...e.spawn } }));
  for (const n of NAMED) {
    if (n.reaches || n.night || n.frontier || (n.realm !== undefined && n.realm !== ch.realm)) continue;
    if (w.list.some((e) => e.name === n.name) || w.war.returning(n.name)) continue;
    for (const c of w.camps) {
      if (c.mob !== n.mob || c.realm !== ch.realm || !home(c.x, c.z)) continue;
      let top = 0;
      for (const e of w.list) if (e.kind === 'mob' && e.mob?.id === n.mob && !e.named && Math.hypot(e.spawn.x - c.x, e.spawn.z - c.z) < CAMP) top = Math.max(top, e.level);
      const level = Math.min(21, top + 2);
      if (top && fits(level)) out.push({ name: n.name, mob: n.mob, level, lair: { x: c.x, z: c.z } });
    }
  }
  return out;
}

/** Where a quarry was last seen, by the word that reaches town: a spot near its lair, and a name for it. */
function sighting(w: World, q: Quarry, rng: Rng) {
  const a = rng.range(0, Math.PI * 2), off = rng.range(0.3, 1) * BOUNTY_OFF;
  const x = q.lair.x + Math.cos(a) * off, z = q.lair.z + Math.sin(a) * off;
  let place = `in ${w.geo.zoneAt(q.lair.x, q.lair.z).name}`, best = NEAR_LANDMARK;
  for (const l of w.landmarks) {
    const d = Math.hypot(l.x - q.lair.x, l.z - q.lair.z);
    if (d < best) { best = d; place = `near ${l.name}`; }
  }
  return { x, z, place };
}

/**
 * A bounty for the hero as they are now, on some visits and not others, or nothing: below
 * `BOUNTY_FROM`, or with no named monster to be had near their level in their homeland.
 */
export function offerBounty(w: World): Bounty | null {
  const ch = w.char;
  if (!ch || ch.level < BOUNTY_FROM) return null;
  const rng = new Rng(w.seed + ch.kills * 13 + ch.level * 7 + 29);
  if (!rng.chance(BOUNTY_CHANCE)) return null;
  const all = quarries(w);
  if (!all.length) return null;
  const q = rng.pick(all);
  return { kind: 'bounty', target: q.name, mob: q.mob, mobName: MOB_BY_ID[q.mob].name, level: q.level, lair: q.lair, ...sighting(w, q, rng), done: false, ...bountyPay(ch.level) };
}

/**
 * Makes sure a bounty's quarry is out there to be hunted: at large, or coming back from a death at
 * someone else's hands. If not (the bounty raised it, or the world was loaded afresh), it is raised
 * at its lair.
 */
export function ensureQuarry(w: World) {
  const t = bountyTask(w);
  if (!t || t.done) return;
  if (w.list.some((e) => e.name === t.target && !e.dead) || w.war.returning(t.target)) return;
  const def = MOB_BY_ID[t.mob];
  if (!def) return;
  const m = w.makeMob(def, t.level, t.lair.x, t.lair.z, t.target);
  m.respawn = NAMED.find((n) => n.name === t.target)?.reaches ? REACHES_NAMED_RESPAWN : RESPAWN;
  w.add(m);
}

/** What the Taskmaster says of the quarry. */
export function bountyClue(t: Bounty) {
  return `There's a price on ${t.target}, a ${t.mobName} of level ${t.level}, last seen ${t.place}.`;
}

/** The hero's bounty, if that is their task. */
export function bountyTask(w: World): Bounty | null {
  const t = w.char?.task;
  return t?.kind === 'bounty' ? t : null;
}

/** A death the hero's party had a hand in: the bounty on it, if any, is earned. */
export function bountyKill(w: World, d: Entity) {
  const t = bountyTask(w);
  if (!t || t.done || !d.named || d.name !== t.target) return;
  t.done = true;
  w.log(`${d.name} is dead. Return to the Taskmaster for the bounty.`, 'system');
  w.taskMet();
}

export function bountyTracker(w: World) {
  const p = w.player, t = bountyTask(w);
  if (!p || !t) return '';
  if (t.done) return `Bounty on ${t.target}: done.<br><i>Return to the Taskmaster.</i>`;
  return `Hunt ${t.target} (level ${t.level}), last seen ${t.place} · ${Math.round(dist(p, t))} m`;
}
