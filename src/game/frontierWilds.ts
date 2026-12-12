/**
 * The mistborn wilds: camps of the frontier's own people on the ground between the keeps. They are
 * something to fight while waiting for the next siege, and a second way to earn at the cap. They
 * stay out of the war: they notice only heroes, companions and adventurers, never soldiers, and
 * soldiers leave them be unless their band is following the hero.
 */
import { KEEPS, REALM_DEFS, roadDist, sectorOf, siteById } from './geo';
import { MOB_BY_ID, NAMED, REACHES_NAMED_RESPAWN } from './data';
import { Rng } from './rng';
import type { Entity } from './types';
import type { World } from './world';

export const WILDS = {
  camps: 18,
  /** between these distances from the centre */
  inner: 120,
  outer: 470,
  /** how far a camp keeps from every keep, any road, each realm gate and another camp */
  fromKeep: 120,
  fromRoad: 45,
  fromGate: 90,
  apart: 60,
  levels: [18, 21] as [number, number],
  respawn: [150, 240] as [number, number],
  /** a camp monster's chance of a Fine item */
  drop: 0.3,
  herald: 21,
};

const HERALD = NAMED.find((n) => n.frontier)!;

/** Where the mistborn camps are, by the seed alone. Their own `Rng`, so nothing else in the world moves. */
export function wildsSites(w: World): { x: number; z: number }[] {
  const rng = new Rng(w.seed * 7907 + 410);
  const gates = REALM_DEFS.map((r) => siteById(`gate${r.id}`));
  const out: { x: number; z: number }[] = [];
  for (let tries = 0; out.length < WILDS.camps && tries < 20000; tries++) {
    const a = rng.range(0, Math.PI * 2), rad = Math.sqrt(rng.range(WILDS.inner ** 2, WILDS.outer ** 2));
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (w.geo.ridge(x, z) > 0.12 || w.geo.height(x, z) < 0.6) continue;
    if (KEEPS.some((k) => Math.hypot(k.x - x, k.z - z) < WILDS.fromKeep)) continue;
    if (gates.some((g) => Math.hypot(g.x - x, g.z - z) < WILDS.fromGate)) continue;
    if (roadDist(x, z) < WILDS.fromRoad) continue;
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < WILDS.apart)) continue;
    out.push({ x, z });
  }
  return out;
}

/** Puts the mistborn in their camps: three each, always a seer, and the Herald at one camp. */
export function populateWilds(w: World) {
  const rng = new Rng(w.seed * 7907 + 411);
  const sites = wildsSites(w);
  const herald = rng.int(0, sites.length - 1);
  sites.forEach((c, n) => {
    w.camps.push({ x: c.x, z: c.z, mob: 'mist_seer', realm: sectorOf(c.x, c.z), frontier: true });
    const lvl = rng.int(WILDS.levels[0], WILDS.levels[1] - 1);
    const kinds = ['mist_seer', rng.pick(['mist_sentinel', 'mist_archer']), rng.pick(['mist_sentinel', 'mist_archer'])];
    kinds.forEach((id, i) => {
      const a = (i / kinds.length) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const level = Math.max(WILDS.levels[0], lvl - (i ? rng.int(0, 1) : 0));
      const m = w.makeMob(MOB_BY_ID[id], level, c.x + Math.cos(a) * 4, c.z + Math.sin(a) * 4);
      m.respawn = rng.range(...WILDS.respawn);
      w.add(m);
    });
    if (n === herald) {
      const m = w.makeMob(MOB_BY_ID[HERALD.mob], WILDS.herald, c.x, c.z, HERALD.name);
      m.respawn = REACHES_NAMED_RESPAWN;
      w.add(m);
    }
  });
}

/**
 * Whether the war leaves this pair alone: a mistborn and a soldier, guard or lord, unless the
 * soldier's band is following the hero (then they fight what the hero fights).
 */
export function outOfWar(w: World, a: Entity, b: Entity): boolean {
  const mob = a.mob?.frontier ? a : b.mob?.frontier ? b : undefined;
  if (!mob) return false;
  const o = mob === a ? b : a;
  if (o.kind === 'guard' || o.kind === 'lord') return true;
  if (o.kind !== 'soldier') return false;
  return w.war.band(o)?.follow === undefined;
}
