// Monster behaviours that each ask something new of the player, one new monster apiece:
// the brigand shieldman (shielded), the bone piper (a summoner), the trapdoor spider (a burrower) and the
// rime shardling (a splitter).
import type { Entity } from './types';
import { watched } from './bestiary';
import { angDiff, angleTo, dist, type World } from './world';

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

/**
 * A trapdoor spider waits buried until the hero is within `wakes` metres, then bursts out: its first bite
 * does `pounce` times the damage and roots for `root` seconds. Kept out of reach for `after` seconds (kited,
 * or rooted), it digs in where it stands: `under` seconds out of reach of everything, `heal` of its health
 * back, and up again beside its prey.
 */
export const BURROW = { wakes: 6, pounce: 2, root: 2, after: 8, under: 3, heal: 0.15 };

/** It bursts out of hiding at its prey: the first bite will be a hard one. */
export function burst(w: World, e: Entity) {
  w.unhide(e);
  e.cds['burrow:pounce'] = 1;
  e.cds['burrow:reach'] = w.t;
  if (w.player && dist(w.player, e) < 40) w.log(`A ${e.name} bursts out of the ground!`, 'hit-in');
  watched(w, e, 'burrows');
}

/** A burrower's first bite after bursting out: double, and its prey held fast. Returns the damage to deal. */
export function pounce(w: World, a: Entity, d: Entity, amount: number) {
  if (!a.cds['burrow:pounce']) return amount;
  delete a.cds['burrow:pounce'];
  w.addEffect(d, a, { type: 'root', dur: BURROW.root });
  return Math.round(amount * BURROW.pounce);
}

/**
 * A burrower in a fight, each think: underground it waits, then comes up beside its prey; above ground it
 * notes when it last had its prey in reach, and digs in when that was too long ago. True while it is under.
 */
export function burrowTick(w: World, e: Entity, t: Entity): boolean {
  // drawn into a fight some other way (a blast that found it, say): out it comes
  if (e.stealthed && !e.burrowed) burst(w, e);
  const up = e.cds['burrow:up'];
  if (up !== undefined) {
    if (w.t < up) return true;
    const a = angleTo(t, e);
    const r = t.radius + e.radius + 0.6;
    e.x = t.x + Math.cos(a) * r;
    e.z = t.z + Math.sin(a) * r;
    e.facing = angleTo(e, t);
    delete e.cds['burrow:up'];
    e.burrowed = false;
    e.invulnerable = false;
    e.stealthed = false;
    e.cds['burrow:reach'] = w.t;
    if (w.player && dist(w.player, e) < 40) w.log(`The ${e.name} bursts up out of the ground!`, 'hit-in');
    watched(w, e, 'burrows');
    return false;
  }
  const reach = e.weapon.range + e.radius + t.radius + 0.5;
  if (dist(e, t) <= reach && !w.has(e, 'root')) e.cds['burrow:reach'] = w.t;
  else if (w.t - (e.cds['burrow:reach'] ??= w.t) >= BURROW.after) {
    // dig in where it stands
    e.cds['burrow:up'] = w.t + BURROW.under;
    e.burrowed = true;
    e.invulnerable = true;
    e.stealthed = true;
    e.attacking = false;
    if (e.cast) w.interrupt(e, '');
    e.effects = e.effects.filter((f) => f.type !== 'root' && f.type !== 'snare');
    e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * BURROW.heal));
    for (const o of w.list) if (o.target === e.id && o !== w.player) { o.target = null; o.attacking = false; }
    if (w.player?.target === e.id) { w.player.target = null; w.player.attacking = false; }
    if (w.player && dist(w.player, e) < 40) w.log(`The ${e.name} digs into the ground!`, 'hit-in');
    return true;
  }
  return false;
}

/** Home again after giving up a fight: buried and waiting, as it was. */
export function rebury(e: Entity) {
  for (const k of ['burrow:up', 'burrow:reach', 'burrow:pounce']) delete e.cds[k];
  e.burrowed = false;
  e.invulnerable = false;
  e.stealthed = true;
}

/**
 * A rime shardling breaks in two when it dies: half-sized shards with `hp` of its health and `dmg` of its
 * damage each, which do not split again. It pays `parent` of a monster of its level, each shard `shard`.
 */
export const SPLIT = { hp: 0.4, dmg: 0.6, scale: 0.5, parent: 0.5, shard: 0.25 };

/** The share of a monster's experience and loot this one pays: all of it, unless it is a splitter or a shard of one. */
export const splitShare = (e: Entity) => (e.shard ? SPLIT.shard : e.mob?.splits ? SPLIT.parent : 1);

/** One line for the target frame on what this kind of monster does that others don't. */
export function mobTrait(e: Entity): string {
  if (e.restless) return 'Restless: hold its grave shut';
  if (e.spiteful) return 'Spiteful: step out where it falls';
  if (e.mob?.shielded) return 'Shielded: blocks from the front';
  if (e.abilities.includes('raise_bones')) return 'Summoner: raises skeletons; interrupt it';
  if (e.mob?.burrows) return 'Burrower: its first bite roots; don’t kite it';
  if (e.shard) return 'Shard: breaks no further';
  if (e.mob?.splits) return 'Splitter: breaks in two when it dies';
  if (e.summoner !== undefined) return 'Raised: falls with its piper';
  return '';
}
