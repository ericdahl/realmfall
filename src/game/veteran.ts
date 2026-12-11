// Veteran monsters: a hero's own switch for a harder game against monsters, worth more.
// Monsters exist before a hero is chosen, so nothing about them changes when they are made:
// the difference is applied where fights are worked out, and only between monsters and the
// hero's party. Soldiers, guards, lords, gates and other heroes fight as before, so the war is untouched.
import { dungeonAt } from './dungeon';
import { siteById } from './geo';
import type { Entity } from './types';
import { dist, type World } from './world';

/** a monster's damage to the hero or a companion */
export const VET_HIT = 1.3;
/** the party's damage to a monster: half as much health again, in effect */
export const VET_TAKEN = 0.67;
/** how far a monster notices the party */
export const VET_AGGRO = 1.2;
/** how far social monsters call for help against the party */
export const VET_CALL = 1.25;
/** a boss's wait before its first move and between the rest */
export const VET_BOSS = 0.75;
export const VET_XP = 1.25, VET_COPPER = 1.25;
/** the chance of an item from an ordinary monster */
export const VET_DROP = 1.3;
/** the switch can be flipped within this of the hero's own town, out of combat */
export const VET_TOWN_R = 80;

export const veteran = (w: World) => !!w.char?.veteran;

/** Is this one the hero or one of their companions? */
const ours = (w: World, e: Entity) => e === w.player || (e.kind === 'companion' && e.leader === w.player?.id);

/** What a blow from `a` to `d` is multiplied by. */
export function vetDamage(w: World, d: Entity, a: Entity): number {
  if (!veteran(w) || a === d) return 1;
  if (a.kind === 'mob' && ours(w, d)) return VET_HIT;
  if (d.kind === 'mob' && ours(w, a)) return VET_TAKEN;
  return 1;
}

/** How far a monster calls for help against `target`. */
export const vetReach = (w: World, reach: number, target: Entity | undefined) => (target && veteran(w) && ours(w, target) ? reach * VET_CALL : reach);

/** Why the switch cannot be flipped now, or null when it can. */
export function vetBlocked(w: World): string | null {
  const p = w.player, ch = w.char;
  if (!p || !ch) return 'There is no hero to change.';
  if (dungeonAt(p.x, p.z) || dist(p, siteById(`town${ch.realm}`)) > VET_TOWN_R) return 'You can change this only in your home town.';
  if (p.dead || w.t - p.lastCombat < 8) return 'You can’t change this in the middle of a fight.';
  return null;
}

/** Flips the switch, when it can be flipped. Returns why not, or null. */
export function setVeteran(w: World, on: boolean): string | null {
  const why = vetBlocked(w);
  if (why) return why;
  if (veteran(w) === on) return null;
  w.char!.veteran = on;
  w.log(on ? 'Veteran monsters: the wilds grow crueller, and pay better for it.' : 'Monsters return to their usual strength.', 'system');
  return null;
}
