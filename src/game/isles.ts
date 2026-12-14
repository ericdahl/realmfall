/**
 * The Shattered Isles: a volcanic island chain for heroes at the level cap, away from the realm war.
 * It lies in a square of its own far west of the mainland (`ISLES`); `inIsles` is the one test for
 * being there. Mainland is everything within the world's rim, dungeons are far east (dungeon.ts),
 * and nothing radial (the frontier, the reaches, the war) reaches out here.
 *
 * The plan is fixed: named points (`ISLE_POINTS`, stable ids for later work to build on) joined by
 * trails (`ISLE_TRAILS`). The seed only roughens the coast and the hills, never enough to cut a trail.
 * Pure functions of (x, z) and the seed; no DOM.
 */
import { fbm, smoothstep, clamp } from './noise';

/** Centre and half-width of the isles' square, in world metres. */
export const ISLES = { x: -3600, z: 0, half: 480 };
/** Level of the isles' zone: what lives here is a match for a party at the cap. */
export const ISLES_LEVEL = 19;
/** Water deeper than this (a bed lower than this) can't be waded: the isles' edge. */
export const ISLE_DEEP = -2;

/** Whether (x, z) is in the Shattered Isles. The single test every system uses. */
export function inIsles(x: number, z: number): boolean {
  return Math.abs(x - ISLES.x) <= ISLES.half && Math.abs(z - ISLES.z) <= ISLES.half;
}

// ---------- readiness ----------

/** Players reach the isles only once the launch ticket flips this. */
export const ISLES_LAUNCHED = false;
let preview = false;
/** Opens the isles before launch, for `?autostart&isles` and tests. */
export function previewIsles(on = true) { preview = on; }
/** Whether anyone may travel to the isles or stay there: the single readiness check. */
export function islesOpen(): boolean { return ISLES_LAUNCHED || preview; }

// ---------- the plan ----------

export type IslePointKind = 'landing' | 'summit' | 'cove' | 'forest' | 'fort' | 'temple' | 'cave' | 'headland' | 'islet' | 'clearing' | 'trail';

export interface IslePoint {
  /** stable: other work refers to points by id */
  id: string;
  name: string;
  kind: IslePointKind;
  x: number;
  z: number;
}

/** Plan coordinates are metres from the isles' centre: x east, z south. */
const PLAN: [string, string, IslePointKind, number, number][] = [
  ['landing', 'Ashfall Landing', 'landing', -168, 88],
  ['summit', 'Cinder Peak', 'summit', 40, -18],
  ['cove_north', 'Gullsmoke Cove', 'cove', -28, -142],
  ['cove_east', 'Saltglass Cove', 'cove', 168, 42],
  ['forest', 'Emberwood', 'forest', -80, 20],
  ['fort', 'Seawall Fort', 'fort', -205, -80],
  ['temple', 'Temple of the Drowned Flame', 'temple', 140, -62],
  ['cave', 'Smoke Hollow', 'cave', 70, 50],
  ['headland', 'Gannet Head', 'headland', 168, 128],
  ['islet', 'Skerry of Teeth', 'islet', 345, -45],
  ['clearing_west', 'Charred Glade', 'clearing', -115, -55],
  ['clearing_south', 'Pumice Flats', 'clearing', 15, 112],
  ['clearing_north', 'Fumarole Field', 'clearing', 85, -120],
  ['coast_west', 'Black Strand', 'trail', -222, 20],
  ['spit', 'Teeth Spit', 'trail', 228, -28],
];

export const ISLE_POINTS: IslePoint[] = PLAN.map(([id, name, kind, x, z]) => ({ id, name, kind, x: ISLES.x + x, z: ISLES.z + z }));
const BY_ID = new Map(ISLE_POINTS.map((p) => [p.id, p]));
export function islePoint(id: string): IslePoint {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`No isle point ${id}`);
  return p;
}

/**
 * Trails between points, each walkable end to end on every seed. The coast loop runs landing,
 * west strand, fort, north cove, fumaroles, temple, east cove, Gannet Head, Pumice Flats and back;
 * the interior way runs landing, Emberwood, Smoke Hollow; a climb leaves the temple for the peak,
 * and a spit carries the trail out to the skerry.
 */
export const ISLE_TRAILS: [string, string][] = [
  ['landing', 'coast_west'], ['coast_west', 'fort'], ['fort', 'cove_north'], ['cove_north', 'clearing_north'],
  ['clearing_north', 'temple'], ['temple', 'cove_east'], ['cove_east', 'headland'], ['headland', 'clearing_south'],
  ['clearing_south', 'landing'],
  ['landing', 'forest'], ['forest', 'cave'], ['cave', 'clearing_south'],
  ['forest', 'clearing_west'], ['clearing_west', 'fort'],
  ['temple', 'summit'],
  ['temple', 'spit'], ['spit', 'islet'],
];

/** Where a party arrives, and the way it faces: up the beach, inland. */
export const ISLE_ARRIVAL = (() => {
  const p = islePoint('landing');
  return { x: p.x, z: p.z, facing: Math.atan2(-35, 50) };
})();

// ---------- the ground ----------

/** An ellipse of land (or, with `sea`, a bay cut out of it), in plan coordinates. */
interface Blob { x: number; z: number; rx: number; rz: number; turn: number; sea?: boolean }

const LAND: Blob[] = [
  { x: 0, z: 0, rx: 240, rz: 178, turn: 0.18 },
  { x: -205, z: -82, rx: 62, rz: 40, turn: -0.5 }, // the fort's headland
  { x: 165, z: 138, rx: 72, rz: 34, turn: 0.6 }, // Gannet Head
  { x: 345, z: -45, rx: 62, rz: 50, turn: 0.3 }, // the skerry
];
const BAYS: Blob[] = [
  { x: -172, z: 150, rx: 62, rz: 44, turn: 0.25, sea: true }, // the landing's sheltered bay
  { x: -30, z: -188, rx: 44, rz: 32, turn: 0, sea: true }, // Gullsmoke Cove
  { x: 218, z: 56, rx: 40, rz: 28, turn: -0.2, sea: true }, // Saltglass Cove
];
/** The spit to the skerry: a low causeway of shingle, never roughened. */
const SPIT = { ax: 200, az: -25, bx: 300, bz: -42, r: 9 };
const PEAK = { x: 40, z: -40, height: 92, reach: 190, crater: 16 };

/** Signed distance, roughly in metres, to a blob's edge: negative inside. */
function blobDist(b: Blob, x: number, z: number) {
  const c = Math.cos(b.turn), s = Math.sin(b.turn);
  const dx = x - b.x, dz = z - b.z;
  const u = (dx * c + dz * s) / b.rx, v = (-dx * s + dz * c) / b.rz;
  return (Math.hypot(u, v) - 1) * Math.min(b.rx, b.rz);
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const sx = bx - ax, sz = bz - az;
  const t = clamp(((px - ax) * sx + (pz - az) * sz) / (sx * sx + sz * sz), 0, 1);
  return Math.hypot(px - ax - sx * t, pz - az - sz * t);
}

/** Signed distance to the coast in plan coordinates: negative on land. */
export function coastDist(u: number, v: number, seed: number): number {
  let land = Infinity;
  for (const b of LAND) land = Math.min(land, blobDist(b, u, v));
  let bay = Infinity;
  for (const b of BAYS) bay = Math.min(bay, blobDist(b, u, v));
  // the coast frays: headlands, inlets and stacks, by the seed
  const fray = (fbm(u / 48 + 3.3, v / 48 - 1.7, seed + 401, 3) - 0.5) * 22;
  const shore = Math.max(land, -bay) + fray;
  return Math.min(shore, segDist(u, v, SPIT.ax, SPIT.az, SPIT.bx, SPIT.bz) - SPIT.r);
}

/** Height of the isles' ground (or sea bed) at a world point. */
export function isleHeight(x: number, z: number, seed: number): number {
  const u = x - ISLES.x, v = z - ISLES.z;
  const s = coastDist(u, v, seed);
  if (s >= 0) return 0.8 - 10 * smoothstep(0, 40, s); // shelving sand, then the deep
  const d = -s;
  const inland = smoothstep(0, 70, d);
  // the trails are worn smooth: the hills' roughness dies away along them
  const worn = 0.3 + 0.7 * smoothstep(3, 14, trailDist(x, z));
  let h = 0.8 + 9 * inland + (fbm(u / 60 - 4.1, v / 60 + 2.9, seed + 409, 3) - 0.5) * 10 * smoothstep(10, 60, d) * worn;
  // the volcano rises from the middle of the main island, with a crater at its top
  const dv = Math.hypot(u - PEAK.x, v - PEAK.z);
  if (dv < PEAK.reach) {
    const cone = PEAK.height * Math.pow(1 - dv / PEAK.reach, 1.5) * smoothstep(0, 90, d);
    // old flows and the gullies between them run down its flanks, everywhere but on the trails
    const gullies = (fbm(u / 22 + 7.3, v / 22 - 5.1, seed + 415, 3) - 0.5) * 9 * smoothstep(15, 45, cone) * worn;
    h += cone + gullies - 16 * (1 - smoothstep(4, PEAK.crater, dv));
  }
  return h;
}

/** Plan-space distance from a point to the nearest trail, and that trail. */
export function trailDist(x: number, z: number): number {
  let best = Infinity;
  for (const [a, b] of ISLE_TRAILS) {
    const p = BY_ID.get(a)!, q = BY_ID.get(b)!;
    best = Math.min(best, segDist(x, z, p.x, p.z, q.x, q.z));
  }
  return best;
}

/** The isles' place name at a point: the nearest named place within reach, else the isles. */
export function isleArea(x: number, z: number): string {
  let best = 'The Shattered Isles', d = 70;
  for (const p of ISLE_POINTS) {
    if (p.kind === 'trail') continue;
    const r = Math.hypot(p.x - x, p.z - z);
    if (r < d) { d = r; best = p.name; }
  }
  return best;
}

// ---------- movement ----------

/** Whether ground of this height can be stood on: anything but deep water. */
export const wadeable = (h: number) => h >= ISLE_DEEP;

/**
 * Where a step from (x, z) toward (nx, nz) ends in the isles: never into deep water (sliding along
 * the shelf instead), never out of the isles' square. Someone already out in deep water may move to
 * shallower.
 */
export function isleStep(height: (x: number, z: number) => number, x: number, z: number, nx: number, nz: number) {
  const lim = ISLES.half - 2;
  nx = clamp(nx, ISLES.x - lim, ISLES.x + lim);
  nz = clamp(nz, ISLES.z - lim, ISLES.z + lim);
  const h0 = height(x, z);
  const ok = (px: number, pz: number) => { const h = height(px, pz); return wadeable(h) || h > h0; };
  if (ok(nx, nz)) return { x: nx, z: nz };
  if (ok(nx, z)) return { x: nx, z };
  if (ok(x, nz)) return { x, z: nz };
  return { x, z };
}

/** Whether a straight walk from a to b stays out of deep water. */
export function clearWalk(height: (x: number, z: number) => number, ax: number, az: number, bx: number, bz: number, step = 3): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (!wadeable(height(ax + (bx - ax) * t, az + (bz - az) * t))) return false;
  }
  return true;
}

const LINKS = (() => {
  const out = new Map<string, string[]>();
  for (const [a, b] of ISLE_TRAILS) {
    out.set(a, [...(out.get(a) ?? []), b]);
    out.set(b, [...(out.get(b) ?? []), a]);
  }
  return out;
})();

/**
 * The next waypoint from (x, z) toward (tx, tz) in the isles: straight there if no deep water lies
 * between, otherwise along the trails, joining them at a nearby point that can be walked to and
 * leaving them at one near the goal that can walk to it.
 */
export function isleRoute(height: (x: number, z: number) => number, x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  if (clearWalk(height, x, z, tx, tz)) return { x: tx, z: tz };
  const near = (px: number, pz: number) => ISLE_POINTS
    .map((p) => ({ p, d: Math.hypot(p.x - px, p.z - pz) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  const ends = new Map(near(tx, tz).filter(({ p }) => clearWalk(height, p.x, p.z, tx, tz)).map(({ p, d }) => [p.id, d]));
  if (!ends.size) return { x: tx, z: tz };
  // Dijkstra over the trails from every point that can be walked to from here
  const cost = new Map<string, number>(), prev = new Map<string, string>(), open: string[] = [];
  for (const { p, d } of near(x, z)) {
    if (!clearWalk(height, x, z, p.x, p.z)) continue;
    cost.set(p.id, d);
    open.push(p.id);
  }
  let best: string | null = null, bestCost = Infinity;
  while (open.length) {
    open.sort((a, b) => cost.get(a)! - cost.get(b)!);
    const id = open.shift()!, here = cost.get(id)!;
    if (here >= bestCost) break;
    const end = ends.get(id);
    if (end !== undefined && here + end < bestCost) { bestCost = here + end; best = id; }
    const p = BY_ID.get(id)!;
    for (const nb of LINKS.get(id) ?? []) {
      const q = BY_ID.get(nb)!, c = here + Math.hypot(q.x - p.x, q.z - p.z);
      if (c < (cost.get(nb) ?? Infinity)) { cost.set(nb, c); prev.set(nb, id); open.push(nb); }
    }
  }
  if (!best) return { x: tx, z: tz };
  const path = [best];
  while (prev.has(path[0])) path.unshift(prev.get(path[0])!);
  // the first point of the way not yet reached; past the last, the goal itself
  for (const id of path) {
    const p = BY_ID.get(id)!;
    if (Math.hypot(p.x - x, p.z - z) > 3) return { x: p.x, z: p.z };
  }
  return { x: tx, z: tz };
}
