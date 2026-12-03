import { FRONTIER_R, sectorOf, type Geo } from '../game/geo';
import { fbm, smoothstep } from '../game/noise';

/** How high the density field the trees are planted by must stand for a wood to grow thick, by realm; and on the frontier. */
const THICK = [0.6, 0.45, 0.5], THICK_FRONTIER = 0.58;

/** How deep in a wood a place is: 0 in the open, 1 where the trees stand thick. From the field `plantProps` plants by. */
export function woodAt(geo: Geo, x: number, z: number) {
  const th = Math.hypot(x, z) > FRONTIER_R + 20 ? THICK[sectorOf(x, z)] : THICK_FRONTIER;
  const wood = smoothstep(th - 0.03, th + 0.07, fbm(x / 160, z / 160, geo.seed + 300));
  // the ridges keep their own thin pines, whatever the field says
  return wood > 0 ? wood * (1 - smoothstep(0.2, 0.32, geo.ridge(x, z))) : 0;
}
