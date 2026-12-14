/**
 * The square of the world a map shows, and the one conversion between metres and map pixels that
 * the map (M), the minimap and their markers all use. The mainland's map is the whole realm; the
 * Shattered Isles' is their plan with a margin of sea, not the whole 960 m square they sit in, so
 * the island fills the chart.
 */
import { WORLD_R } from '../game/geo';
import { ISLES, ISLE_POINTS, inIsles } from '../game/isles';

export interface MapFrame {
  /** the centre, in world metres */
  x: number;
  z: number;
  /** half its width, in metres */
  half: number;
}

export const MAINLAND_FRAME: MapFrame = { x: 0, z: 0, half: WORLD_R };

/** sea shown round the isles' outermost places: enough for every shore, the islet and the boat home */
const ISLES_MARGIN = 95;

export const ISLES_CHART: MapFrame = (() => {
  const xs = ISLE_POINTS.map((p) => p.x), zs = ISLE_POINTS.map((p) => p.z);
  const x0 = Math.min(...xs) - ISLES_MARGIN, x1 = Math.max(...xs) + ISLES_MARGIN;
  const z0 = Math.min(...zs) - ISLES_MARGIN, z1 = Math.max(...zs) + ISLES_MARGIN;
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, half: Math.min(ISLES.half, Math.max(x1 - x0, z1 - z0) / 2) };
})();

/** World metres to pixels on a map `S` pixels square showing `f`. North (−z) is up. */
export function toChart(f: MapFrame, S: number, x: number, z: number): [number, number] {
  const k = S / (f.half * 2);
  return [(x - f.x + f.half) * k, (z - f.z + f.half) * k];
}

/** Pixels on the map back to world metres. */
export function fromChart(f: MapFrame, S: number, u: number, v: number): { x: number; z: number } {
  const k = S / (f.half * 2);
  return { x: u / k + f.x - f.half, z: v / k + f.z - f.half };
}

/** Draws the part of a ground picture, which covers `img`'s frame, that a map showing `f` takes in. */
export function drawGround(g: CanvasRenderingContext2D, pic: CanvasImageSource & { width: number }, img: MapFrame, f: MapFrame, S: number) {
  const n = pic.width / (img.half * 2);
  g.drawImage(pic, (f.x - f.half - img.x + img.half) * n, (f.z - f.half - img.z + img.half) * n, f.half * 2 * n, f.half * 2 * n, 0, 0, S, S);
}

/** The coordinates a player reads: metres east and north of the middle of the region they're in. */
export function readout(x: number, z: number): string {
  const c = inIsles(x, z) ? ISLES : MAINLAND_FRAME;
  return `${Math.round(x - c.x)}, ${Math.round(-(z - c.z))}`;
}
