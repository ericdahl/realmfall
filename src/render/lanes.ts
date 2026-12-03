/**
 * What living in a town does to the ground round it: a path worn from every door to the square, and
 * a kitchen garden dug behind most of the houses, kept in the manner of each realm. The worn earth
 * is painted on the ground like a farm's yard; what stands on it (stepping stones, duckboards,
 * fences, rows of greens) is one mesh a town. All of it follows the house list, so a seed shows
 * the same town every time.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITES, WATER_Y, roadDist, siteById, type Geo, type RealmId, type Site } from '../game/geo';
import { smoothstep, vnoise } from '../game/noise';
import { hash2 } from '../game/rng';
import { lump, paint } from './doorways';
import { fieldAt } from './fields';
import { box, rough } from './shapes';
import { groundY } from './terrain';
import { spar } from './wayside';

export interface House { x: number; z: number; w: number; d: number; rot: number; realm: RealmId }
interface At { x: number; z: number }

/** A path: how wide it is worn, and how far from the middle of the square it runs out on the paving. */
export const LANE = { wide: 1.5, meet: 20.5, seen: 24 };
/** A garden: the share of houses that keep one, its gap from the back wall, and the pitch of its rows. */
export const PLOT = { share: 0.72, gap: 1.5, row: 0.95, edge: 0.32 };
/** How far from a town's middle anything here reaches. */
export const TOWN_REACH = 60;
/** Past this the gardens are too small to see, and are not drawn. */
const GARDENS_SEEN = 240;

/** A point of a house's own frame in the world: x along its front, z out toward the square. */
export function fromHouse(h: House, lx: number, lz: number): At {
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  return { x: h.x + lx * cs - lz * sn, z: h.z + lx * sn + lz * cs };
}

/** How far the front and the back of a house stand from its middle. `structures.ts` builds them so. */
export function houseEnds(h: House) {
  if (h.realm === 0) return { front: h.d / 2, back: h.d / 2 };
  if (h.realm === 1) { const rad = Math.min(h.w, h.d) * 0.55; return { front: rad, back: rad + 1.9 }; }
  return { front: (h.d + 3) / 2, back: (h.d + 3) / 2 + 0.5 };
}

/** The threshold of a house's door. */
export function doorstep(h: House, i: number): At {
  const lx = h.realm === 0 && i % 3 === 1 ? -Math.min(1.2, h.w / 2 - 1.6) : 0;
  return fromHouse(h, lx, houseEnds(h).front);
}

export interface Lane { house: number; realm: RealmId; pts: At[]; length: number; mid: At; span: number }

/** A path from each door to the edge of the paving: straight out over the step, then wandering in. */
export function planLanes(houses: House[]): Lane[] {
  return houses.map((h, i) => {
    const town = siteById(`town${h.realm}`), door = doorstep(h, i), out = fromHouse(h, 0, 1);
    const ox = out.x - h.x, oz = out.z - h.z;
    const bearing = Math.atan2(door.z - town.z, door.x - town.x) + (hash2(i, 1, 941) - 0.5) * 0.2;
    const rx = Math.cos(bearing), rz = Math.sin(bearing);
    const end = { x: town.x + rx * LANE.meet, z: town.z + rz * LANE.meet };
    const far = Math.hypot(end.x - door.x, end.z - door.z), pull = Math.min(far * 0.4, 4.5);
    const sway = (hash2(i, 2, 941) - 0.5) * Math.min(5, far * 0.5);
    const c1 = { x: door.x + ox * pull, z: door.z + oz * pull };
    const c2 = { x: end.x + rx * pull - rz * sway, z: end.z + rz * pull + rx * sway };
    const n = Math.max(3, Math.ceil(far / 0.6)), pts: At[] = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      pts.push({ x: a * door.x + b * c1.x + c * c2.x + d * end.x, z: a * door.z + b * c1.z + c * c2.z + d * end.z });
    }
    let length = 0, span = 0;
    for (let k = 1; k < pts.length; k++) length += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
    const mid = { x: (door.x + end.x) / 2, z: (door.z + end.z) / 2 };
    for (const p of pts) span = Math.max(span, Math.hypot(p.x - mid.x, p.z - mid.z));
    return { house: i, realm: h.realm, pts, length, mid, span };
  });
}

/** How far a point is from a path's middle line, and how far along from the door that is. Null when nowhere near. */
export function toLane(l: Lane, x: number, z: number) {
  if (Math.abs(x - l.mid.x) > l.span + 3 || Math.abs(z - l.mid.z) > l.span + 3) return null;
  let d = Infinity, along = 0, run = 0;
  for (let k = 0; k + 1 < l.pts.length; k++) {
    const a = l.pts[k], b = l.pts[k + 1], ex = b.x - a.x, ez = b.z - a.z, len = Math.hypot(ex, ez);
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (len * len)));
    const off = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
    if (off < d) { d = off; along = run + len * t; }
    run += len;
  }
  return { d, along };
}

/** How worn the ground is by a path here, 0 to 1: trampled wider by the door, ragged at the edges. */
export function laneWear(l: Lane, x: number, z: number) {
  const hit = toLane(l, x, z);
  if (!hit) return 0;
  const half = LANE.wide / 2 + 0.55 * (1 - smoothstep(0.5, 3, hit.along));
  const ragged = vnoise(x * 0.8, z * 0.8, 941) - 0.5;
  return Math.max(0, Math.min(1, (half - hit.d + ragged * 0.6) / 0.5));
}

/** Where along a path, by distance from the door: the point and the way the path is heading. */
export function alongLane(l: Lane, along: number) {
  let run = 0;
  for (let k = 0; k + 1 < l.pts.length; k++) {
    const a = l.pts[k], b = l.pts[k + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (run + len >= along || k + 2 === l.pts.length) {
      const t = Math.max(0, Math.min(1, (along - run) / len));
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, hx: (b.x - a.x) / len, hz: (b.z - a.z) / len };
    }
    run += len;
  }
  throw new Error('a path has no length');
}

/** A garden's bed: its middle, lying in its house's frame (`w` along the house's front, `d` away from it). */
export interface Plot { house: number; realm: RealmId; x: number; z: number; rot: number; w: number; d: number }

const inFrame = (p: { x: number; z: number; rot: number }, x: number, z: number) => {
  const dx = x - p.x, dz = z - p.z, cs = Math.cos(p.rot), sn = Math.sin(p.rot);
  return { u: dx * cs + dz * sn, v: -dx * sn + dz * cs };
};
/** How far inside a bed a point is (negative outside). */
export function inPlot(p: Plot, x: number, z: number) {
  const { u, v } = inFrame(p, x, z);
  return Math.min(p.w / 2 - Math.abs(u), p.d / 2 - Math.abs(v));
}

/** The gardens: behind a house, on level dry ground that is nobody's field, road or wall. */
export function planPlots(geo: Geo, houses: House[]): Plot[] {
  const out: Plot[] = [];
  houses.forEach((h, i) => {
    if (hash2(i, 3, 941) > PLOT.share) return;
    const w = 5 + hash2(i, 4, 941) * 2.2, d = 4.1 + hash2(i, 5, 941) * 1.6, off = (hash2(i, 6, 941) - 0.5) * 2;
    const c = fromHouse(h, off, -(houseEnds(h).back + PLOT.gap + d / 2));
    const plot: Plot = { house: i, realm: h.realm, x: c.x, z: c.z, rot: h.rot, w, d };
    const town = siteById(`town${h.realm}`);
    let lo = Infinity, hi = -Infinity;
    for (const [su, sv] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = fromHouse({ ...h, x: c.x, z: c.z }, su * (w / 2 + 0.6), sv * (d / 2 + 0.6)), y = geo.height(p.x, p.z);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (roadDist(p.x, p.z) < 5 || fieldAt(geo, p.x, p.z) || Math.hypot(p.x - town.x, p.z - town.z) > TOWN_REACH - 2) return;
    }
    if (lo < WATER_Y + 1.5 || hi - lo > 0.35) return;
    // nor up against a neighbour
    const mine = Math.hypot(w, d) / 2 + 1;
    if (houses.some((o, j) => j !== i && Math.hypot(o.x - c.x, o.z - c.z) < mine + Math.hypot(o.w, o.d + 3) / 2 + 2)) return;
    out.push(plot);
  });
  return out;
}

/** True where feet or a spade keep the grass down: on a path, or in a bed. */
export function trodden(lanes: Lane[], plots: Plot[]) {
  const towns = SITES.filter((s) => s.kind === 'town');
  return (x: number, z: number) => {
    const town = towns.find((t) => Math.abs(x - t.x) < TOWN_REACH && Math.abs(z - t.z) < TOWN_REACH);
    if (!town) return false;
    return plots.some((p) => inPlot(p, x, z) > -PLOT.edge - 0.1) || lanes.some((l) => laneWear(l, x, z) > 0.3);
  };
}

const EARTH = ['#a08b62', '#7a6544', '#817b70'], DARK = ['#6d5c42', '#514431', '#59554e'], SOIL = ['#503e2d', '#41332a', '#47423c'];

/** How many rows a bed is dug in, and how far from its middle the first of them lies. */
export function plotRows(p: Plot) {
  const rows = Math.floor((p.d - 1.1) / PLOT.row) + 1;
  return { rows, first: -((rows - 1) * PLOT.row) / 2 };
}

/** Across a path, edge to edge: where each line of the strip runs, and how much of the earth shows there. */
const ACROSS = [-1, -0.7, -0.36, 0, 0.36, 0.7, 1], SHOWS = [0, 0.62, 0.94, 1, 0.94, 0.62, 0];

/**
 * The worn and the dug earth of one town, laid on the ground: a strip along each path, fraying at
 * its edges and fading out on the paving, and a sheet under each bed, ridged the way its rows run.
 */
export function wornGround(geo: Geo, town: Site, lanes: Lane[], plots: Plot[]) {
  const realm = town.realm as RealmId, earth = new THREE.Color(EARTH[realm]), dark = new THREE.Color(DARK[realm]), soil = new THREE.Color(SOIL[realm]), c = new THREE.Color();
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const corner = (x: number, z: number, a: number) => { pos.push(x, groundY(geo, x, z) + 0.035, z); col.push(c.r, c.g, c.b, a); };
  // wound so that its upper side is its front, whichever way its lines were laid
  const sheet = (first: number, rows: number, across: number) => {
    const at = (q: number, k: number) => pos[q * 3 + k], a = first, b = first + across + 1, d = first + 1;
    const up = (at(b, 2) - at(a, 2)) * (at(d, 0) - at(a, 0)) - (at(b, 0) - at(a, 0)) * (at(d, 2) - at(a, 2)) > 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < across; j++) {
      const q = first + i * (across + 1) + j;
      if (up) idx.push(q, q + across + 1, q + 1, q + 1, q + across + 1, q + across + 2);
      else idx.push(q, q + 1, q + across + 1, q + 1, q + across + 2, q + across + 1);
    }
  };
  for (const l of lanes) {
    const first = pos.length / 3, rows = Math.max(2, Math.ceil(l.length / 0.45));
    for (let i = 0; i <= rows; i++) {
      const along = (i / rows) * l.length, p = alongLane(l, along), door = 0.55 * (1 - smoothstep(0.5, 3, along));
      ACROSS.forEach((s, j) => {
        const half = LANE.wide / 2 + 0.32 + door + (vnoise(along * 0.7, l.house * 7.3 + (s < 0 ? 0 : 50), 941) - 0.5) * 0.55;
        const x = p.x - p.hz * s * half, z = p.z + p.hx * s * half, grain = hash2(Math.round(x * 3), Math.round(z * 3), 733);
        c.copy(dark).lerp(earth, SHOWS[j] * (0.55 + grain * 0.45));
        corner(x, z, SHOWS[j] * (0.8 + grain * 0.14) * smoothstep(LANE.meet, LANE.meet + 3, Math.hypot(x - town.x, z - town.z)));
      });
    }
    sheet(first, rows, ACROSS.length - 1);
  }
  for (const p of plots) {
    const first = pos.length / 3, hu = p.w / 2 + 0.5, hv = p.d / 2 + 0.5, half = PLOT.row / 2, dug = plotRows(p);
    // a line along the top of every ridge and the bottom of every furrow
    const k0 = Math.floor((-hv - dug.first) / half), k1 = Math.ceil((hv - dug.first) / half), nu = Math.ceil((hu * 2) / 0.45);
    for (let k = k0; k <= k1; k++) {
      const v = Math.max(-hv, Math.min(hv, dug.first + k * half)), ridge = k % 2 === 0 && Math.abs(v) < p.d / 2;
      for (let j = 0; j <= nu; j++) {
        const u = -hu + (j / nu) * hu * 2, w = fromHouse(p, u, v), grain = hash2(Math.round(w.x * 3), Math.round(w.z * 3), 733);
        const inside = Math.min(p.w / 2 - Math.abs(u), p.d / 2 - Math.abs(v));
        c.copy(soil).multiplyScalar((ridge ? 1.16 : 0.8) + grain * 0.16);
        corner(w.x, w.z, Math.max(0, Math.min(1, (inside + 0.5) / 0.38)) * 0.96);
      }
    }
    sheet(first, k1 - k0, nu);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

type Crop = 'cabbage' | 'leek' | 'beans' | 'pumpkin' | 'sunflower' | 'herb' | 'kale' | 'turnip';
/** What each realm grows; the first is the tall row at the back, when there is one. */
const GROWS: Crop[][] = [
  ['beans', 'sunflower', 'cabbage', 'leek', 'pumpkin', 'cabbage'],
  ['beans', 'herb', 'herb', 'cabbage', 'herb', 'leek'],
  ['kale', 'kale', 'turnip', 'leek', 'turnip', 'cabbage'],
];
const GAP: Record<Crop, number> = { cabbage: 0.7, leek: 0.36, beans: 1.25, pumpkin: 1.05, sunflower: 0.85, herb: 0.58, kale: 0.62, turnip: 0.46 };
const BLOOM = ['#8c6fb0', '#d8c24a', '#e6e2d4', '#c96a8a'];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A small rough knob: a heart, a bloom, a root. */
const nub = (r: number, seed: number, squash = 0.8) => rough(new THREE.OctahedronGeometry(r, 0).scale(1, squash, 1).translate(0, r * squash * 0.6, 0), r * 0.2, seed);
/** A blade or a leaf standing up. */
const blade = (r: number, tall: number) => new THREE.ConeGeometry(r, tall, 4, 1, true).translate(0, tall / 2, 0);

/** One plant, standing at the origin; `dim` darkens it for a realm with thin light and hard weather. */
export function crop(kind: Crop, seed: number, dim = 1): THREE.BufferGeometry[] {
  const r = (k: number) => hash2(seed, k, 947), s = 0.8 + r(1) * 0.4, shade = dim * (0.88 + r(2) * 0.24);
  if (kind === 'cabbage') return [
    paint(lump(0.3 * s, seed, 0.34), '#47733f', shade),
    paint(nub(0.2 * s, seed + 1, 0.9).translate(0, 0.04, 0), '#86b266', shade),
  ];
  if (kind === 'leek') return [0, 1, 2].map((k) => paint(blade(0.04, 0.42 * s).rotateZ((k - 1) * 0.3).rotateY(r(3) * 6 + k * 2.1), '#6e9c7c', shade));
  if (kind === 'beans') {
    const top = 1.55 + r(3) * 0.3, out: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const a = r(4) * 6 + (k / 3) * Math.PI * 2, foot = V(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4), tip = V(-Math.cos(a) * 0.07, top + 0.2, -Math.sin(a) * 0.07);
      out.push(paint(spar(foot, tip, 0.022, 4), '#8a7450', shade));
      const at = foot.clone().lerp(tip, 0.3 + r(10 + k) * 0.25);
      out.push(paint(lump(0.27 + r(20 + k) * 0.07, seed + k * 7, 1.7).translate(at.x * 0.8, at.y - 0.34, at.z * 0.8), k % 2 ? '#4f7f42' : '#44713b', shade));
      const fl = foot.clone().lerp(tip, 0.45 + r(30 + k) * 0.3);
      out.push(paint(new THREE.TetrahedronGeometry(0.07).translate(fl.x * 1.6, fl.y, fl.z * 1.6), '#c8452f'));
    }
    out.push(paint(lump(0.27, seed + 50, 1.6).translate(0, top - 0.62, 0), '#4a7a40', shade));
    return out;
  }
  if (kind === 'pumpkin') return [
    paint(nub(0.4 * s, seed, 0.2).translate(0.22, 0, 0.12), '#4e7d3f', shade),
    paint(lump(0.2 * s, seed + 1, 0.78), r(3) < 0.25 ? '#b9a13a' : '#cf7d2a', shade),
  ];
  if (kind === 'sunflower') {
    const tall = 1.25 + r(3) * 0.55, face = r(4) * 0.8 - 0.4;
    return [
      paint(spar(V(0, 0, 0), V(0, tall, 0), 0.025, 4), '#5c8a44', shade),
      paint(nub(0.18, seed, 0.3).translate(0.12, tall * 0.45, 0), '#4f8140', shade),
      paint(nub(0.17, seed + 1, 0.3).translate(-0.11, tall * 0.68, 0.04), '#4f8140', shade),
      paint(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 8).rotateX(1.15).translate(0, tall, 0.06).rotateY(face), '#e6b92c', shade),
      paint(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 6).rotateX(1.15).translate(0, tall + 0.008, 0.075).rotateY(face), '#4a3320'),
    ];
  }
  if (kind === 'herb') {
    const out = [paint(lump(0.21 * s, seed, 0.8), r(3) < 0.5 ? '#7d9b73' : '#5f8a55', shade)];
    if (r(4) < 0.7) out.push(paint(nub(0.15 * s, seed + 1, 0.7).translate(0, 0.16 * s, 0), BLOOM[Math.floor(r(5) * BLOOM.length)], shade));
    return out;
  }
  if (kind === 'kale') return [
    paint(lump(0.2 * s, seed, 1.5), '#34564a', shade),
    paint(nub(0.17 * s, seed + 1, 0.8).translate(0, 0.3 * s, 0), '#476e5b', shade),
  ];
  return [
    paint(nub(0.12 * s, seed, 0.9).translate(0, -0.03, 0), '#d2bfd0', shade),
    ...[0, 1, 2].map((k) => paint(blade(0.055, 0.3 * s).translate(0, 0.05, 0).rotateZ((k - 1) * 0.5).rotateY(r(3) * 6 + k * 2.1), '#55803f', shade)),
  ];
}

/** A row's ridge of drawn-up soil, `long` metres of it lying along x. */
const ridge = (long: number, realm: number, seed: number) =>
  paint(rough(new THREE.CylinderGeometry(0.3, 0.3, long, 5, Math.max(2, Math.round(long / 1.2)), true, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.36, 1), 0.035, seed), SOIL[realm], 1.18);

/** A spade left standing in the bed. */
function spade() {
  return [
    paint(spar(V(0, 0.2, 0), V(0.07, 1.02, 0), 0.02, 4), '#8a6f4a'),
    paint(box(0.15, 0.035, 0.035, 0.07, 1.02, 0), '#7a6040'),
    paint(box(0.19, 0.3, 0.02, 0, 0.1, 0), '#6c6f72'),
  ];
}

/** A bird-scarer in somebody's old coat. */
function scarecrow(seed: number, coat: string) {
  const lean = (hash2(seed, 1, 953) - 0.5) * 0.16;
  const parts = [
    paint(spar(V(0, 0, 0), V(0, 1.72, 0), 0.035, 4), '#6f5a3e'),
    paint(spar(V(-0.72, 1.36, 0), V(0.72, 1.3, 0), 0.028, 4), '#6f5a3e'),
    paint(rough(box(0.46, 0.66, 0.2, 0, 1.06, 0), 0.03, seed), coat),
    paint(rough(box(0.4, 0.22, 0.16, -0.46, 1.27, 0), 0.03, seed + 1), coat, 0.9),
    paint(rough(box(0.4, 0.22, 0.16, 0.46, 1.24, 0), 0.03, seed + 2), coat, 0.9),
    paint(lump(0.17, seed, 1.05).translate(0, 1.48, 0), '#c9b48a'),
    paint(new THREE.CylinderGeometry(0.3, 0.32, 0.03, 8).translate(0, 1.77, 0), '#b89a4e'),
    paint(new THREE.ConeGeometry(0.17, 0.2, 7).translate(0, 1.88, 0), '#a88a42'),
  ];
  for (const p of parts) p.rotateZ(lean);
  return parts;
}

/** A straw bee skep on its stand. */
function skep() {
  const parts = [paint(box(0.62, 0.05, 0.5, 0, 0.42, 0), '#7a6446')];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(paint(box(0.06, 0.42, 0.06, sx * 0.25, 0.21, sz * 0.19), '#6a563c'));
  [0.27, 0.26, 0.22, 0.16, 0.08].forEach((r, k) => parts.push(paint(new THREE.CylinderGeometry(r * 0.86, r, 0.1, 8).translate(0, 0.5 + k * 0.095, 0), '#c7a858', k % 2 ? 0.9 : 1.02)));
  parts.push(paint(box(0.09, 0.05, 0.03, 0, 0.5, 0.265), '#2a2118'));
  return parts;
}

/** Everything standing in one garden, in the world. */
export function plotThings(geo: Geo, p: Plot): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], i = p.house, r = (k: number) => hash2(i, k, 959);
  // bed-local: u along the house's back wall, v toward the house; `turn` swings a piece about its foot
  const set = (parts: THREE.BufferGeometry[], u: number, v: number, turn = 0, lift = 0) => {
    const w = fromHouse(p, u, v), y = groundY(geo, w.x, w.z) + lift;
    for (const g of parts) out.push(g.rotateY(turn - p.rot).translate(w.x, y, w.z));
  };
  // the rows, the tall one at the back
  const grows = GROWS[p.realm], { rows, first: v0 } = plotRows(p);
  for (let row = 0; row < rows; row++) {
    const v = v0 + row * PLOT.row;
    const kind = row === 0 && r(10) < 0.75 ? grows[r(11) < 0.6 ? 0 : 1] : grows[2 + Math.floor(r(12 + row) * (grows.length - 2))];
    const long = p.w - 0.9;
    set([ridge(long, p.realm, i * 31 + row)], 0, v, 0, -0.02);
    const gap = GAP[kind], n = Math.floor(long / gap), u0 = -((n - 1) * gap) / 2;
    for (let k = 0; k < n; k++) {
      const seed = i * 977 + row * 53 + k;
      // a plant or two has not come up
      if (hash2(seed, 1, 961) < 0.07) continue;
      set(crop(kind, seed, p.realm === 2 ? 0.74 : 1), u0 + k * gap + (hash2(seed, 2, 961) - 0.5) * 0.1, v + (hash2(seed, 3, 961) - 0.5) * 0.08, hash2(seed, 4, 961) * 6.28, 0.06);
    }
  }
  // round the bed, with a way in on the side by the house
  const hu = p.w / 2 + PLOT.edge, hv = p.d / 2 + PLOT.edge, gate = (r(20) - 0.5) * (p.w - 2.4);
  const sides: [number, number, number, number][] = [[-hu, hv, hu, hv], [hu, hv, hu, -hv], [hu, -hv, -hu, -hv], [-hu, -hv, -hu, hv]];
  sides.forEach(([au, av, bu, bv], side) => {
    const long = Math.hypot(bu - au, bv - av), turn = Math.atan2(-(bv - av), bu - au);
    const open = (t: number) => side === 0 && Math.abs(au + (bu - au) * t - gate) < 0.62;
    if (p.realm === 0) {
      // Valmora: wattle hurdles between stakes
      const n = Math.round(long / 1.3);
      for (let k = 0; k <= n; k++) {
        const t = k / n, seed = i * 61 + side * 17 + k;
        if (k < n || side === 3) set([paint(rough(box(0.07, 0.72 + hash2(seed, 1, 963) * 0.1, 0.07, 0, 0.36, 0), 0.012, seed), '#6a5236')], au + (bu - au) * t, av + (bv - av) * t, turn);
        if (k === n || open(t + 0.5 / n)) continue;
        const mu = au + (bu - au) * (t + 0.5 / n), mv = av + (bv - av) * (t + 0.5 / n);
        for (let rail = 0; rail < 2; rail++) set([paint(box(long / n, 0.2, 0.045, 0, 0.2 + rail * 0.25, ((k + rail) % 2 ? 1 : -1) * 0.03), rail % 2 ? '#86694a' : '#775c3e', 0.92 + hash2(seed, 2 + rail, 963) * 0.16)], mu, mv, turn);
      }
    } else if (p.realm === 1) {
      // Eldwyn: mossed stones set round the edge
      const n = Math.round(long / 0.55);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, seed = i * 67 + side * 19 + k;
        if (open(t)) continue;
        set([paint(lump(0.17 + hash2(seed, 1, 965) * 0.1, seed, 0.72), '#8c9182', 0.86 + hash2(seed, 2, 965) * 0.26, { colour: '#5d7a48', reach: 0.16 })], au + (bu - au) * t, av + (bv - av) * t, hash2(seed, 3, 965) * 6.28, -0.03);
      }
    } else {
      // Hroth: a low drystone wall against the wind
      const n = Math.round(long / 0.52);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, seed = i * 71 + side * 23 + k;
        if (open(t)) continue;
        const tall = 0.26 + hash2(seed, 1, 967) * 0.1, u = au + (bu - au) * t, v = av + (bv - av) * t;
        set([paint(rough(box(long / n - 0.03, tall, 0.36, 0, tall / 2, 0), 0.05, seed), '#8a8780', 0.8 + hash2(seed, 2, 967) * 0.3)], u, v, turn, -0.03);
        if (hash2(seed, 3, 967) < 0.62) set([paint(rough(box(long / n * 0.78, 0.17, 0.27, (hash2(seed, 4, 967) - 0.5) * 0.2, tall + 0.07, 0), 0.05, seed + 9), '#93908a', 0.8 + hash2(seed, 5, 967) * 0.3)], u, v, turn, -0.03);
      }
    }
  });
  // and what the gardener left about
  const corner = r(21) < 0.5 ? -1 : 1;
  if (r(22) < 0.7) set(spade(), corner * (p.w / 2 - 0.25), p.d / 2 - 0.05, 0.4 + r(23), -0.02);
  if (p.realm === 1 ? r(24) < 0.75 : r(24) < 0.6) {
    const u = -corner * (hu + 0.9), v = (r(25) - 0.5) * (p.d - 1.5);
    if (p.realm === 1) set(skep(), u, v, -corner * Math.PI / 2);
    else set(scarecrow(i, p.realm === 0 ? (r(26) < 0.5 ? '#7d4b3a' : '#4d5d6c') : '#5a5248'), (r(25) - 0.5) * (p.w - 2), -PLOT.row * 0.5, (r(27) - 0.5) * 0.8 + Math.PI);
  }
  return out;
}

/** What is set down on a path: Valmoran doorstones, Eldwyn stepping stones, Hroth duckboards. */
export function laneThings(geo: Geo, l: Lane): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], town = siteById(`town${l.realm}`);
  const lay = (g: THREE.BufferGeometry, along: number, side: number, lift: number, turn = 0) => {
    const p = alongLane(l, along), x = p.x - p.hz * side, z = p.z + p.hx * side;
    // it lies across the path, and stops where the paving takes over
    if (Math.hypot(x - town.x, z - town.z) < LANE.meet + 1.6) { g.dispose(); return; }
    out.push(g.rotateY(Math.atan2(-p.hz, p.hx) + turn).translate(x, groundY(geo, x, z) + lift, z));
  };
  if (l.realm === 0) {
    for (let k = 0; k < 3; k++) {
      const seed = l.house * 13 + k;
      lay(paint(rough(box(0.5 + hash2(seed, 1, 971) * 0.16, 0.07, 0.8 + hash2(seed, 2, 971) * 0.3, 0, 0.012, 0), 0.02, seed), '#b3a996', 0.85 + hash2(seed, 3, 971) * 0.25), 0.75 + k * 0.72, (hash2(seed, 4, 971) - 0.5) * 0.14, 0);
    }
  } else if (l.realm === 1) {
    for (let k = 0, along = 0.7; along < l.length; k++, along += 0.78 + hash2(l.house, k, 973) * 0.14) {
      const seed = l.house * 17 + k, r = 0.27 + hash2(seed, 1, 973) * 0.1;
      lay(paint(rough(new THREE.CylinderGeometry(r * 0.9, r, 0.08, 7).scale(1, 1, 0.8 + hash2(seed, 2, 973) * 0.3), 0.03, seed), '#8f9486', 0.85 + hash2(seed, 3, 973) * 0.25), along, (k % 2 ? 1 : -1) * (0.1 + hash2(seed, 4, 973) * 0.12), 0.012, hash2(seed, 5, 973) * 6.28);
    }
  } else {
    const end = Math.min(l.length - 0.5, 4.2 + hash2(l.house, 1, 975) * 2.6);
    for (let k = 0, along = 0.5; along < end; k++, along += 0.33) {
      const seed = l.house * 19 + k;
      lay(paint(rough(box(0.27, 0.055, 1.2 + hash2(seed, 1, 975) * 0.2, 0, 0.03, 0), 0.012, seed), '#8f8271', 0.8 + hash2(seed, 2, 975) * 0.32), along, (hash2(seed, 3, 975) - 0.5) * 0.12, 0, (hash2(seed, 4, 975) - 0.5) * 0.07);
    }
  }
  return out;
}

/** The paths and gardens of every town. */
export class Lanes {
  group = new THREE.Group();
  /** A town's standing things, and where its middle is. */
  readonly things: { mesh: THREE.Mesh; x: number; z: number }[] = [];

  constructor(geo: Geo, readonly lanes: Lane[], readonly plots: Plot[]) {
    this.group.name = 'lanes';
    const earth = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const town of SITES) {
      if (town.kind !== 'town') continue;
      const mine = lanes.filter((l) => l.realm === town.realm), beds = plots.filter((p) => p.realm === town.realm);
      const worn = wornGround(geo, town, mine, beds);
      if (worn) {
        const mesh = new THREE.Mesh(worn, earth);
        mesh.name = 'town paths';
        mesh.receiveShadow = true;
        mesh.renderOrder = -1;
        this.group.add(mesh);
      }
      const parts = [...mine.flatMap((l) => laneThings(geo, l)), ...beds.flatMap((p) => plotThings(geo, p))];
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, solid);
      for (const g of parts) g.dispose();
      mesh.name = 'town gardens';
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.things.push({ mesh, x: town.x, z: town.z });
    }
  }

  /** The rows of greens are only drawn from near enough to see them. */
  update(camX: number, camZ: number) {
    for (const t of this.things) t.mesh.visible = Math.hypot(camX - t.x, camZ - t.z) < GARDENS_SEEN;
  }
}
