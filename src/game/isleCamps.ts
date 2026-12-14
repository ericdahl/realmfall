/**
 * The Shattered Isles' camps (isles.ts): three families of elites, two camps each, for a party of
 * level 18 to 20 to choose between.
 *
 * - Wreckers on the two coves, the gentler fights by the shore (level 18): two blades round a fire
 *   and a lookout with a bow a little uphill, who sees a party coming from further off.
 * - The drowned garrison of Seawall Fort and its outpost on the Charred Glade (level 19): two
 *   shield-bearers who turn blows from the front, and an ash priest behind them who mends them.
 * - The temple's keepers, inland (19 and 20): a slow basalt guardian that hits very hard and
 *   stuns, with two cinder acolytes casting from the side.
 *
 * Each camp stands off its trail point, far enough from the path that a party walks past without
 * being noticed unless it turns aside, and far enough from the next camp that one pull never brings
 * two. Nothing camps near the landing, the boat home, the cave mouth, the spit, the islet or the
 * summit (the ridge path is kept clear for the roaming boss of #513).
 *
 * The camps are placed by the seed alone, from their own `Rng`, and the monsters are made the first
 * time a party lands (`World.toIsles`), so a mainland world is the same as it ever was. Once made
 * they stay: a party that sails home and back finds the camps it cleared still empty until each
 * monster's own respawn timer (`ISLE_CAMPS.respawn`) runs out. They leash as any monster does, 48 m
 * from where they stand.
 */
import { WATER_Y } from './geo';
import { isleHeight, islePoint, trailDist, ISLE_ARRIVAL, ISLES } from './isles';
import { Rng } from './rng';
import { MOB_BY_ID } from './data';
import type { World } from './world';

export type IsleFamily = 'wreckers' | 'garrison' | 'temple';

export interface IsleCampSpec {
  /** stable, for tests, the map and any later quest */
  id: string;
  name: string;
  family: IsleFamily;
  /** the plan point (isles.ts) it camps beside */
  near: string;
  level: number;
}

export const ISLE_CAMP_SPECS: IsleCampSpec[] = [
  { id: 'wreck_gullsmoke', name: 'Gullsmoke wreckers', family: 'wreckers', near: 'cove_north', level: 18 },
  { id: 'wreck_saltglass', name: 'Saltglass wreckers', family: 'wreckers', near: 'cove_east', level: 18 },
  { id: 'garrison_fort', name: 'Seawall garrison', family: 'garrison', near: 'fort', level: 19 },
  { id: 'garrison_glade', name: 'Charred Glade outpost', family: 'garrison', near: 'clearing_west', level: 19 },
  { id: 'temple_steps', name: 'Temple steps', family: 'temple', near: 'temple', level: 20 },
  { id: 'temple_fumaroles', name: 'Fumarole keepers', family: 'temple', near: 'clearing_north', level: 19 },
];

/** Who stands in each family's camps, first the one the camp is drawn for (lairs.ts). */
export const ISLE_FAMILY: Record<IsleFamily, string[]> = {
  wreckers: ['wrecker', 'wrecker', 'wreck_lookout'],
  garrison: ['drowned_legionary', 'drowned_legionary', 'ash_priest'],
  temple: ['basalt_guardian', 'cinder_acolyte', 'cinder_acolyte'],
};

export const ISLE_CAMPS = {
  /** how far from its trail point a camp may stand, and how near the trail it may come */
  from: [16, 44] as [number, number],
  offTrail: 15,
  /** how far apart two camps keep, so a pull brings one */
  apart: 60,
  /** what no camp comes near: where parties land and leave, the cave, the narrow ways, the summit */
  keepClear: [
    { at: 'landing', r: 80 },
    { at: 'cave', r: 45 },
    { at: 'spit', r: 40 },
    { at: 'islet', r: 45 },
    { at: 'summit', r: 50 },
  ],
  /** a monster's seconds before it comes back, a little slower than the reaches' (data.ts) */
  respawn: [240, 360] as [number, number],
  /** an island elite's chance of an item, and that it is Superior rather than Fine */
  drop: 0.35,
  superior: 0.15,
};

export interface IsleCamp extends IsleCampSpec {
  x: number;
  z: number;
  /** the mob the lair is drawn for (lairs.ts), and the realm whose stone it borrows */
  mob: string;
  realm: number;
}

/** Whether a camp could stand here: dry, level enough, off the path, clear of every protected place. */
export function campable(seed: number, x: number, z: number): boolean {
  const h = isleHeight(x, z, seed);
  if (h < WATER_Y + 1.5 || h > 60) return false;
  for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (Math.abs(isleHeight(x + dx, z + dz, seed) - h) > 2.2) return false;
  if (trailDist(x, z) < ISLE_CAMPS.offTrail) return false;
  if (Math.hypot(x - ISLE_ARRIVAL.x, z - ISLE_ARRIVAL.z) < 80) return false;
  for (const k of ISLE_CAMPS.keepClear) {
    const p = islePoint(k.at);
    if (Math.hypot(x - p.x, z - p.z) < k.r) return false;
  }
  return Math.abs(x - ISLES.x) < ISLES.half - 20 && Math.abs(z - ISLES.z) < ISLES.half - 20;
}

/** Where each camp stands on this seed: beside its trail point, by the seed alone. */
export function planIsleCamps(seed: number): IsleCamp[] {
  const rng = new Rng(seed * 6151 + 512);
  const out: IsleCamp[] = [];
  for (const spec of ISLE_CAMP_SPECS) {
    const p = islePoint(spec.near);
    const turn = rng.range(0, Math.PI * 2);
    let at: { x: number; z: number } | null = null;
    // rings outward from the point, each tried all the way round from the seed's own bearing
    for (let d = ISLE_CAMPS.from[0]; d <= ISLE_CAMPS.from[1] && !at; d += 4) {
      for (let k = 0; k < 16 && !at; k++) {
        const a = turn + (k / 16) * Math.PI * 2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (!campable(seed, x, z) || out.some((c) => Math.hypot(c.x - x, c.z - z) < ISLE_CAMPS.apart)) continue;
        at = { x, z };
      }
    }
    if (!at) continue;
    out.push({ ...spec, ...at, mob: ISLE_FAMILY[spec.family][0], realm: 0 });
  }
  return out;
}

/**
 * Makes the isles' monsters, once: every camp's three elites, standing round it. Their own `Rng`,
 * so nothing on the mainland rolls differently for it.
 */
export function populateIsles(w: World) {
  if (w.isleCamps.length) return;
  const rng = new Rng(w.seed * 6151 + 513);
  w.isleCamps = planIsleCamps(w.seed);
  for (const c of w.isleCamps) {
    ISLE_FAMILY[c.family].forEach((id, i) => {
      // the lookout stands back from the fire, further up the slope; the others close round it
      const a = (i / 3) * Math.PI * 2 + rng.range(-0.4, 0.4), r = id === 'wreck_lookout' ? 7 : 3.5;
      const level = Math.max(18, c.level - (i && rng.chance(0.5) ? 1 : 0));
      const m = w.makeMob(MOB_BY_ID[id], level, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, undefined, { rank: 'elite' });
      m.respawn = rng.range(...ISLE_CAMPS.respawn);
      w.add(m);
    });
  }
}
