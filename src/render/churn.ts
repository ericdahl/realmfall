import { KEEPS, KEEP_HALF, WATER_Y, type Geo, type Site } from '../game/geo';
import { smoothstep, vnoise } from '../game/noise';

/**
 * The ground an army has stood on. Round every keep the turf is trodden to mud: in a band along
 * the foot of the walls, in a fan before the gate, and along the line where the besiegers set
 * their mantlets. The terrain colours itself by this, the grass stays out of it, and the
 * battlefield lays its mud and clods where it says.
 */

const H = KEEP_HALF;
/** How far before the front wall the siege line stands, and how far from a keep's middle any mud lies. */
export const SIEGE = { line: 24, reach: 56 };

/** Where a point lies in a keep's own frame: `u` out through the gate, `v` along the front wall. */
export function inKeep(s: Site, x: number, z: number) {
  const dx = x - s.x, dz = z - s.z, cs = Math.cos(s.facing), sn = Math.sin(s.facing);
  return { u: dx * cs + dz * sn, v: -dx * sn + dz * cs };
}
/** And back: the place in the world of a point in a keep's frame. */
export function fromKeep(s: Site, u: number, v: number) {
  const cs = Math.cos(s.facing), sn = Math.sin(s.facing);
  return { x: s.x + u * cs - v * sn, z: s.z + u * sn + v * cs };
}

/** How trodden the ground is here, 0 (turf) to 1 (mud). Nothing inside the walls: a yard is swept. */
export function churned(geo: Geo, x: number, z: number): number {
  for (const s of KEEPS) {
    const dx = x - s.x, dz = z - s.z;
    if (dx * dx + dz * dz > SIEGE.reach * SIEGE.reach) continue;
    const { u, v } = inKeep(s, x, z), au = Math.abs(u), av = Math.abs(v);
    if (au < H && av < H) return 0;
    const out = Math.hypot(Math.max(au - H, 0), Math.max(av - H, 0));
    // the edge of every patch wanders, so none of it is a ruled line
    const n = vnoise(x / 6, z / 6, geo.seed + 71) - 0.5, fine = vnoise(x / 2.1, z / 2.1, geo.seed + 72) - 0.5;
    const foot = 1 - smoothstep(5, 13, out + n * 8 + fine * 2);
    const fan = u > H ? 1 - smoothstep(0.6, 1, Math.hypot((u - H - 12) / 23, v / 16) + n * 0.45) : 0;
    const line = (1 - smoothstep(3.5, 8, Math.abs(u - H - SIEGE.line + av * 0.1) + n * 5)) * (1 - smoothstep(19, 26, av + fine * 3));
    const mud = Math.max(foot, fan, line * 0.9);
    // nor under water, where there is a strand already
    return mud <= 0 ? 0 : mud * smoothstep(WATER_Y + 0.3, WATER_Y + 1.1, geo.height(x, z));
  }
  return 0;
}
