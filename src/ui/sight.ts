/**
 * What the camera may not look through. The simulation knows what is solid (keep walls and
 * towers, houses); the tall ones carry a height, and the camera stays on the hero's side of any
 * that the line back from the hero's head would pass through below its top. No DOM and no
 * three.js here, so the tests can ask the same question the camera does.
 */
import { REALM_DEFS, TOWN_WELL_R, siteById, townWell } from '../game/geo';
import type { Circle, Segment } from '../game/world';

export interface Blocks { circles: Circle[]; segments: Segment[] }

/**
 * The tall parts of what stands at the heart of each town's square, as [radius, height]. Nobody
 * walks through the whole of a heart, but a camera can stand over the low parts of it: the
 * fountain is a low basin round a column and a lamp, the moot stones a ring of lesser stones round
 * a tall one, and the long fire burns low.
 */
const HEARTS: [number, number][][] = [[[1.5, 3.8]], [[3.6, 2.7], [1.0, 5]], []];
const WELL_H = 2.8;

/** The towns' share of what blocks the camera: the tall parts of each heart, and the wells. */
export function townBlocks(): Circle[] {
  const out: Circle[] = [];
  for (const def of REALM_DEFS) {
    const town = siteById(`town${def.id}`), well = townWell(town);
    for (const [r, h] of HEARTS[def.id]) out.push({ x: town.x, z: town.z, r, h });
    out.push({ x: well.x, z: well.z, r: TOWN_WELL_R, h: WELL_H });
  }
  return out;
}

/** The camera stops this far short of what blocks it, and never comes closer to the hero than `CLOSEST`. */
const SHORT = 0.35, CLOSEST = 0.5;

/**
 * How far back the camera may stand. It looks at (fx, fy, fz) from `d` metres behind along `yaw`,
 * raised by `pitch`; the answer is `d` when nothing is in the way, and otherwise the distance that
 * puts it just short of the first thing its line passes through below the top. A camera high
 * enough to see over a roof is left where it is.
 */
export function clearDistance(blocks: Blocks, ground: (x: number, z: number) => number, fx: number, fy: number, fz: number, yaw: number, pitch: number, d: number): number {
  const cp = Math.cos(pitch), run = cp * d;
  if (run < 1e-3) return d;
  const dx = -Math.cos(yaw), dz = -Math.sin(yaw), rise = Math.tan(pitch);
  let best = run;
  // `s` is how far along the line the thing is met; `back` how much sooner its near face is
  const hit = (s: number, x: number, z: number, h: number, back = 0) => {
    if (s <= 0 || s - back >= best) return;
    if (fy + s * rise >= ground(x, z) + h) return;
    best = Math.max(0, s - back);
  };
  for (const c of blocks.circles) {
    if (c.h == null) continue;
    const ox = c.x - fx, oz = c.z - fz, along = ox * dx + oz * dz;
    if (along <= 0 || along - c.r >= best) continue;
    const off2 = ox * ox + oz * oz - along * along;
    if (off2 >= c.r * c.r) continue;
    // (a hero standing inside the ring already has nothing to stay in front of: `hit` drops s <= 0)
    hit(along - Math.sqrt(c.r * c.r - off2), c.x, c.z, c.h);
  }
  for (const g of blocks.segments) {
    if (g.h == null) continue;
    const ex = g.bx - g.ax, ez = g.bz - g.az, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = g.ax - fx, az = g.az - fz;
    const s = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
    if (u < 0 || u > 1) continue;
    // a wall has two faces: stop at the near one, however slantwise the line meets it
    const square = Math.abs(den) / Math.hypot(ex, ez);
    hit(s, fx + dx * s, fz + dz * s, g.h, Math.min(s, (g.t ?? 0) / Math.max(0.2, square)));
  }
  return best < run ? Math.max(CLOSEST, best - SHORT) / cp : d;
}
