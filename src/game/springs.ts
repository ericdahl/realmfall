/**
 * Hroth's hot springs: a handful of small pools that never freeze, each in its own ring of melted
 * ground. The simulation only says where they are, so that everything else planned on the land
 * (farms, ruins, what the renderer scatters) can keep off them and the ground can be painted
 * round them; nothing happens at one yet.
 *
 * It rolls no dice of its own: the same land and the same things to keep clear of give the same springs.
 */
import { fieldAt } from './farmland';
import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, sectorOf, type Geo, type Spring } from './geo';
import { fbm } from './noise';
import { hash2 } from './rng';
import { woodAt } from './woods';

/**
 * How many springs there are at most, how far apart they keep, how far from roads and places and
 * how far off whatever else is listed (camps, doors, jetties: there are many), the highest ground one rises on, how much the ground may rise or fall
 * within `flat` metres of one, how deep in a wood one may lie, and how far from the pool's lip the
 * snow has drawn back.
 */
export const SPRINGS = { most: 8, apart: 150, clear: 60, off: 26, top: 30, level: 0.3, flat: 5, wood: 0.2, melt: 6.5 };
/** The realm the springs are in. */
const HROTH = 2;

/** Where the springs rise: on level, open ground in Hroth's homeland, the first few in a snow patch if the land has them. */
export function planSprings(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): Spring[] {
  const out: Spring[] = [];
  const realm = REALM_DEFS[HROTH];
  const suits = (x: number, z: number) => {
    if (sectorOf(x, z) !== HROTH) return false;
    const h = geo.height(x, z);
    if (h < WATER_Y + 1.5 || h > SPRINGS.top || geo.ridge(x, z) > 0.14 || woodAt(geo, x, z) >= SPRINGS.wood) return false;
    for (let j = 0; j < 8; j++) {
      const b = j * Math.PI / 4, dx = Math.cos(b), dz = Math.sin(b);
      if (Math.abs(geo.height(x + dx * SPRINGS.flat, z + dz * SPRINGS.flat) - h) > SPRINGS.level) return false;
      if (Math.abs(geo.height(x + dx * SPRINGS.flat * 2, z + dz * SPRINGS.flat * 2) - h) > SPRINGS.level * 2.5) return false;
      if (fieldAt(geo, x + dx * 14, z + dz * 14)) return false;
    }
    if (roadDist(x, z) < SPRINGS.clear) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + SPRINGS.clear) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 0) + SPRINGS.off) return false;
    return out.every((o) => Math.hypot(o.x - x, o.z - z) >= SPRINGS.apart);
  };
  // twice over the same dice: first for the springs that rise through a snow patch, then for any ground that suits
  for (const snowy of [true, false]) {
    for (let k = 0; k < 5000 && out.length < SPRINGS.most; k++) {
      const a = realm.angle + (hash2(k, 1, geo.seed + 1301) - 0.5) * 2.05, rad = FRONTIER_R + 80 + hash2(k, 2, geo.seed + 1301) * (WORLD_R - FRONTIER_R - 160);
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      // (the field the ground paints its low snow by: `groundColor` in the renderer)
      if (snowy && fbm(x / 35, z / 35, geo.seed + 91) < 0.66) continue;
      if (!suits(x, z)) continue;
      out.push({ x, z, r: 2.5 + hash2(k, 3, geo.seed + 1301) * 1.5, seed: 5200 + out.length * 37 });
    }
  }
  return out;
}
