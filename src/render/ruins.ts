/**
 * Ruins in the wild: what the people before left standing. A broken watchtower, a roofless chapel,
 * a run of aqueduct arches, a colonnade on its steps, and in the north a colossus thrown down in
 * the snow. A handful stand in each homeland and in the frontier, placed with the world's seed on
 * level dry ground away from everything that is still in use. They are scenery: built once of the
 * shared stone surface, one pair of meshes a ruin, and drawn only from near enough to see.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, type Geo, type RealmId } from '../game/geo';
import { hash2 } from '../game/rng';
import { drift, lump, paint } from './doorways';
import { fieldAt, orchards } from './fields';
import { box, rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

export type RuinKind = 'tower' | 'chapel' | 'aqueduct' | 'colonnade' | 'colossus';
/** A ruin: what it is, whose land it is on (-1 in the frontier), where, and which way it is turned. */
export interface Ruin { kind: RuinKind; realm: RealmId | -1; x: number; z: number; turn: number; seed: number }

/** How far a ruin of each kind reaches from its middle: trees keep off this much ground. */
export const RUIN_REACH: Record<RuinKind, number> = { tower: 8, chapel: 9.5, aqueduct: 13, colonnade: 10, colossus: 12 };
/** How many stand in each homeland and in the frontier, and how far apart at least. */
export const RUINS = { home: 5, frontier: 5, apart: 130, road: 26 };
/** A ruin is drawn from this near. */
export const RUINS_SEEN = 420;

/** What each land builds its ruins of, in the order a seed deals them out. */
const KINDS: Record<number, RuinKind[]> = {
  [-1]: ['colonnade', 'aqueduct', 'tower', 'colossus', 'chapel'],
  0: ['chapel', 'tower', 'aqueduct', 'colonnade', 'tower'],
  1: ['aqueduct', 'colonnade', 'chapel', 'tower', 'colonnade'],
  2: ['colossus', 'tower', 'colonnade', 'chapel', 'colossus'],
};

/**
 * Where the ruins stand. Each land is tried at a fixed run of seeded spots and keeps the first
 * that fit: dry, level across the ruin's whole reach, below the high crags, and clear of roads,
 * towns, gates, keeps, fields, orchards, each other and whatever `avoid` lists (camps, farms,
 * dungeon doors, jetties).
 */
export function planRuins(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): Ruin[] {
  const out: Ruin[] = [], groves = orchards();
  const fits = (x: number, z: number, reach: number) => {
    if (roadDist(x, z) < RUINS.road + reach) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + reach + 45) return false;
    for (const g of groves) if (Math.hypot(x - g.x, z - g.z) < reach + 34) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < reach + (a.r ?? 10)) return false;
    for (const o of out) if (Math.hypot(x - o.x, z - o.z) < RUINS.apart) return false;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 25; k++) {
      // the middle, a ring half way out, and a closer-set ring just past the edge
      const rad = k === 0 ? 0 : k < 9 ? reach * 0.5 : reach + 2, a = (k / (k < 9 ? 8 : 16)) * Math.PI * 2;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad, h = geo.height(px, pz);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      if (fieldAt(geo, px, pz) || geo.ridge(px, pz) > 0.16) return false;
    }
    return lo > WATER_Y + 1.1 && hi < 30 && hi - lo < 1.7;
  };
  const lands: { realm: RealmId | -1; want: number; at: (k: number) => [number, number] }[] = [
    ...REALM_DEFS.map((r) => ({
      realm: r.id, want: RUINS.home,
      at: (k: number): [number, number] => {
        const a = r.angle + (hash2(k, r.id, geo.seed + 811) - 0.5) * 1.9, rad = FRONTIER_R + 70 + hash2(k, r.id, geo.seed + 812) * (WORLD_R - 190 - FRONTIER_R);
        return [Math.cos(a) * rad, Math.sin(a) * rad];
      },
    })),
    {
      realm: -1 as const, want: RUINS.frontier,
      at: (k: number): [number, number] => {
        const a = hash2(k, 7, geo.seed + 813) * Math.PI * 2, rad = 90 + hash2(k, 7, geo.seed + 814) * (FRONTIER_R - 150);
        return [Math.cos(a) * rad, Math.sin(a) * rad];
      },
    },
  ];
  for (const land of lands) {
    let got = 0;
    for (let k = 0; k < 900 && got < land.want; k++) {
      const [x, z] = land.at(k), kind = KINDS[land.realm][got];
      if (!fits(x, z, RUIN_REACH[kind])) continue;
      out.push({ kind, realm: land.realm, x, z, turn: hash2(k, 3, geo.seed + 815) * Math.PI * 2, seed: 1000 + out.length * 37 });
      got++;
    }
  }
  return out;
}

// --- building ----------------------------------------------------------------------------------

/** A piece of a ruin, shaped about its own foot, and where in the ruin that foot is. */
interface Piece { g: THREE.BufferGeometry; x: number; z: number; soft?: boolean; sink?: number }
/** How a land's ruins have weathered. The stone's colour tints the shared stone surface, so it is pale. */
interface Look {
  stone: string;
  /** what has crept up from the ground, and how high */
  foot: { colour: string; reach: number };
  /** what lies on the tops of things: a pad of moss, or snow */
  cap: (r: number, seed: number) => THREE.BufferGeometry;
  /** what hangs from an edge: ivy, or ice */
  hang: (len: number, seed: number) => THREE.BufferGeometry;
  /** how much of that there is, 0 to 1 */
  grown: number;
}

const moss = (c: string) => (r: number, seed: number) => paint(lump(r, seed, 0.3), c, 0.9 + hash2(seed, 1, 5) * 0.25);
/** Ivy over an edge: a clump where it has taken hold, and trails of different lengths hanging from it. */
const ivy = (c: string) => (len: number, seed: number) => {
  const out = [paint(lump(0.36, seed, 0.5).scale(1.5, 1, 0.55), c, 0.92)];
  for (let k = 0; k < 5; k++) {
    const l = len * (0.4 + hash2(seed, 10 + k, 5) * 0.65), w = 0.11 + hash2(seed, 20 + k, 5) * 0.11;
    const g = new THREE.ConeGeometry(w, l, 4, 2).rotateX(Math.PI).scale(1, 1, 0.35).translate((k - 2) * 0.19 + (hash2(seed, 30 + k, 5) - 0.5) * 0.1, -l / 2, 0);
    out.push(paint(rough(g, 0.03, seed + k), c, 0.72 + hash2(seed, 40 + k, 5) * 0.42));
  }
  return merged(out);
};

const LOOKS: Record<number, Look> = {
  [-1]: { stone: '#eadfc6', foot: { colour: '#a8996f', reach: 1.1 }, cap: moss('#6e6a44'), hang: ivy('#5f6338'), grown: 0.25 },
  0: { stone: '#f1e8d4', foot: { colour: '#a3ad6c', reach: 1.5 }, cap: moss('#5f7a3a'), hang: ivy('#4f7034'), grown: 0.6 },
  1: { stone: '#dde2c4', foot: { colour: '#7f9f56', reach: 2.4 }, cap: moss('#4c7a34'), hang: ivy('#3f6a2e'), grown: 1 },
  2: {
    stone: '#d2dfee', foot: { colour: '#ffffff', reach: 0.8 },
    cap: (r, seed) => paint(drift(r * 1.15, seed), '#f2f6f8'),
    hang: (len, seed) => paint(new THREE.ConeGeometry(0.06 + hash2(seed, 2, 5) * 0.05, len * 0.6, 5).rotateX(Math.PI).translate(0, -len * 0.3, 0), '#d8ecf4'),
    grown: 0.7,
  },
};

/** A dressed block standing on its foot: knocked about, and no two quite one shade. */
function block(look: Look, w: number, h: number, d: number, seed: number, y = 0, mossy = true) {
  const g = rough(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), Math.min(w, h, d) * 0.06, seed);
  if (y) g.translate(0, y, 0);
  return paint(g, look.stone, 0.86 + hash2(seed, 9, 41) * 0.24, mossy && y < look.foot.reach ? look.foot : undefined);
}

/** A drum of a column, or a round stump: `r1` at the top. */
function drum(look: Look, r0: number, r1: number, h: number, seed: number, y = 0) {
  const g = rough(new THREE.CylinderGeometry(r1, r0, h, 9, 1).translate(0, h / 2 + y, 0), 0.018, seed);
  return paint(g, look.stone, 0.9 + hash2(seed, 9, 43) * 0.2, y < look.foot.reach ? look.foot : undefined);
}

/**
 * The stones of an arch across x, sprung from `spring` high: `n` voussoirs round a half ellipse
 * `span` wide and `rise` high, each `thick` deep in the ring and `depth` through the wall. Only
 * those between `from` and `to` (0 to 1 round the arch) are laid, so an arch can be left broken.
 */
function arch(look: Look, span: number, rise: number, spring: number, thick: number, depth: number, n: number, seed: number, from = 0, to = 1) {
  const out: THREE.BufferGeometry[] = [], rx = span / 2 + thick / 2, ry = rise + thick / 2;
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    if (t < from || t > to) continue;
    const a = Math.PI * (1 - t), x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    // lie along the curve: the tangent of the ellipse there
    const lean = Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx);
    const len = (Math.PI * Math.hypot(rx * Math.sin(a), ry * Math.cos(a))) / n + 0.03;
    const g = rough(new THREE.BoxGeometry(len, thick, depth), 0.02, seed + k).rotateZ(lean).translate(x, spring + y, 0);
    out.push(paint(g, look.stone, 0.84 + hash2(seed + k, 9, 47) * 0.26));
  }
  return out;
}

/** Stones that have come down: scattered over a ring, tumbled every way. */
function rubble(look: Look, n: number, r0: number, r1: number, seed: number, from = 0, sweep = Math.PI * 2): Piece[] {
  const out: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const a = from + hash2(k, 1, seed) * sweep, r = r0 + hash2(k, 2, seed) * (r1 - r0), s = 0.35 + hash2(k, 3, seed) * 0.55;
    const g = block(look, s * 1.5, s * 0.8, s, seed + k * 3).rotateZ((hash2(k, 4, seed) - 0.5) * 0.7).rotateY(hash2(k, 5, seed) * 6.3);
    out.push({ g, x: Math.cos(a) * r, z: Math.sin(a) * r, sink: s * 0.25 });
  }
  return out;
}

const merged = (list: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(list, false)!;
  for (const p of list) p.dispose();
  return g;
};

/**
 * A round watchtower, broken open: the wall climbs round from a gap a man can step through to its
 * old height, with a stair winding up inside it and the fallen stones lying on the low side.
 */
function tower(look: Look, seed: number): Piece[] {
  const R = 3.3, T = 0.75, SEGS = 20, PEAK = 12, wall: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  // How high the wall still stands at each joint round it: nothing at the breach (the first
  // wedge), tallest across from it and a little round, and ragged all the way.
  const edge = (b: number) => {
    const t = ((b % SEGS) + SEGS) % SEGS;
    if (t < 2) return 0.3 + t * 0.35;
    const up = Math.max(0, 1 - Math.abs(t - PEAK) / (t < PEAK ? PEAK - 1 : SEGS + 0.6 - PEAK));
    return 0.9 + Math.pow(up, 1.3) * 8.2 + (hash2(t, 1, seed) - 0.5) * 1.1;
  };
  const pts = (a: number, y: number, r: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  // the wall leans in a little as it climbs
  const out = (y: number) => R + 0.32 - 0.3 * Math.min(1, Math.max(0, y) / 8);
  for (let i = 0; i < SEGS; i++) {
    const a0 = (i / SEGS) * Math.PI * 2, a1 = ((i + 1) / SEGS) * Math.PI * 2, am = (a0 + a1) / 2;
    // a wedge of wall whose top runs from one joint's height to the next, or breaks off in a step
    const h0 = edge(i), h1 = hash2(i, 6, seed) < 0.4 ? h0 : edge(i + 1), h = Math.min(h0, h1), ri = R - T;
    const o0 = pts(a0, -1, out(-1)), o1 = pts(a1, -1, out(-1)), o2 = pts(a1, h1, out(h1)), o3 = pts(a0, h0, out(h0));
    const n0 = pts(a0, -1, ri), n1 = pts(a1, -1, ri), n2 = pts(a1, h1, ri), n3 = pts(a0, h0, ri);
    const quads = [[o1, o0, o3, o2], [n0, n1, n2, n3], [o3, n3, n2, o2], [o0, n0, n3, o3], [n1, o1, o2, n2]];
    const pos: number[] = [];
    for (const [a, b, c, d] of quads) for (const v of [a, b, c, a, c, d]) pos.push(v.x, v.y, v.z);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    wall.push(paint(g, look.stone, 0.88 + hash2(i, 2, seed) * 0.2, look.foot));
    // arrow slits in what still stands high enough to have had a floor behind it
    for (const y of [2.7, 5.7]) {
      if (h < y + 1.3 || i % 3 !== 1) continue;
      wall.push(paint(new THREE.BoxGeometry(0.1, 0.95, 0.17).translate(out(y) * Math.cos(Math.PI / SEGS), y, 0).rotateY(-am), '#2b2622'));
    }
    const hm = (h0 + h1) / 2, rm = R - T / 2 + 0.1;
    if (hash2(i, 3, seed) < look.grown && h > 1) soft.push(look.cap(0.5, seed + i).translate(Math.cos(am) * rm, hm - 0.02, Math.sin(am) * rm));
    if (hash2(i, 4, seed) < look.grown * 0.6 && h > 3) soft.push(look.hang(1 + hash2(i, 5, seed) * 1.6, seed + i).rotateY(-am + Math.PI / 2).translate(Math.cos(am) * (out(h) + 0.08), h - 0.1, Math.sin(am) * (out(h) + 0.08)));
  }
  // the stair inside, as far as it still goes, and a floor of flags
  for (let k = 0; k < 9; k++) {
    const a = ((k + 3.5) / SEGS) * Math.PI * 2;
    wall.push(block(look, 1.05, 0.26, 0.62, seed + 60 + k, 0.2 + k * 0.42, false).rotateY(-a).translate(Math.cos(a) * (R - T - 0.5), 0, Math.sin(a) * (R - T - 0.5)));
  }
  wall.push(paint(new THREE.CylinderGeometry(R - T, R - T, 0.12, 12).translate(0, 0.04, 0), look.stone, 0.7));
  const low = Math.PI * 2 * (0.5 / SEGS);
  return [
    { g: merged(wall), x: 0, z: 0, sink: 0.25 },
    ...(soft.length ? [{ g: merged(soft), x: 0, z: 0, sink: 0.25, soft: true }] : []),
    ...rubble(look, 11, R + 0.8, R + 4.4, seed + 100, low - 1.3, 2.6),
    ...rubble(look, 3, 0.4, R - T - 0.6, seed + 140),
  ];
}

/**
 * A run of aqueduct: three arches on their piers carrying the old water channel, and a fourth that
 * has fallen, leaving the stub of its ring in the air and its stones in the grass.
 */
function aqueduct(look: Look, seed: number): Piece[] {
  const GAP = 4.6, PIER = 1.35, SPRING = 3.3, RISE = GAP / 2, DEEP = 1.7, top = SPRING + RISE + 0.45;
  const stone: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  const pitch = GAP + PIER, x0 = -pitch * 2;
  for (let i = 0; i < 5; i++) {
    const x = x0 + i * pitch, fallen = i === 4;
    // the pier: a plinth, the shaft, and the impost the arches spring from
    const h = fallen ? 1.3 + hash2(i, 1, seed) * 0.9 : SPRING;
    stone.push(block(look, PIER + 0.3, 1.9, DEEP + 0.3, seed + i * 7, -1.5).translate(x, 0, 0));
    stone.push(block(look, PIER, h - 0.4, DEEP, seed + i * 7 + 1, 0.4, true).translate(x, 0, 0));
    if (!fallen) stone.push(block(look, PIER + 0.22, 0.24, DEEP + 0.16, seed + i * 7 + 2, SPRING - 0.24, false).translate(x, 0, 0));
    if (i === 4) continue;
    const cx = x + pitch / 2, broken = i === 3;
    stone.push(...arch(look, GAP, RISE, SPRING, 0.5, DEEP, 11, seed + 40 + i * 13, 0, broken ? 0.3 : 1).map((g) => g.translate(cx, 0, 0)));
    if (broken) continue;
    // the wall over the arch, and the channel on top of it
    stone.push(block(look, pitch + 0.02, 0.5, DEEP, seed + 90 + i, top - 0.5, false).translate(cx, 0, 0));
    for (const side of [-1, 1]) {
      stone.push(block(look, PIER * 0.9, RISE * 0.62, DEEP * 0.96, seed + 100 + i * 2 + side, SPRING, false).translate(x + (side < 0 ? 0 : pitch), 0, 0));
      stone.push(block(look, pitch, 0.42, 0.3, seed + 110 + i * 2 + side, top, false).translate(cx, 0, side * (DEEP / 2 - 0.15)));
    }
    for (let k = 0; k < 3; k++) {
      if (hash2(i, 10 + k, seed) > look.grown) continue;
      const hx = cx + (hash2(i, 20 + k, seed) - 0.5) * pitch * 0.9, side = hash2(i, 30 + k, seed) < 0.5 ? -1 : 1;
      soft.push(look.hang(0.9 + hash2(i, 40 + k, seed) * 1.7, seed + i * 5 + k).translate(hx, top - 0.3, side * (DEEP / 2 + 0.05)));
      soft.push(look.cap(0.6, seed + i * 5 + k + 50).translate(hx, top + 0.4, side * (DEEP / 2 - 0.15)));
    }
  }
  // the last standing arch ends raggedly where the next one tore away
  stone.push(block(look, 1.0, 0.5, DEEP, seed + 150, top - 0.5, false).rotateZ(-0.12).translate(x0 + 3 * pitch + 0.6, 0.1, 0));
  return [
    { g: merged(stone), x: 0, z: 0, sink: 0.2 },
    ...(soft.length ? [{ g: merged(soft), x: 0, z: 0, sink: 0.2, soft: true }] : []),
    ...rubble(look, 12, 0, 3.4, seed + 200).map((p) => ({ ...p, x: p.x * 1.2 + x0 + 3.5 * pitch, z: p.z })),
  ];
}

/**
 * A chapel with its roof long gone: the east gable still holds its pointed window, the side walls
 * stand in stumps with their buttresses, and inside are the stubs of the arcade and the altar.
 */
function chapel(look: Look, seed: number): Piece[] {
  const W = 6.6, L = 12, T = 0.7, stone: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  const hx = W / 2, hz = L / 2;
  // the east gable (at -z): two piers, the window between them, and what is left of the gable
  for (const s of [-1, 1]) stone.push(block(look, 2.05, 5.2, T, seed + (s > 0 ? 1 : 2), -0.6).translate(s * (hx - 1.02), 0, -hz));
  stone.push(block(look, 2.5, 1.5, T, seed + 3, -0.6).translate(0, 0, -hz));
  stone.push(...arch(look, 2.5, 2.3, 2.3, 0.42, T, 9, seed + 10).map((g) => g.translate(0, 0, -hz)));
  for (const s of [-1, 1]) stone.push(block(look, 0.22, 3.1, 0.3, seed + 20 + s, 0.9, false).translate(s * 0.42, 0, -hz));
  [[5.6, 0], [4.2, 0.2], [2.7, -0.3], [1.2, 0.5]].forEach(([w, off], k) => {
    if (k === 3 && hash2(seed, 1, 61) < 0.5) return;
    stone.push(block(look, w, 0.75, T, seed + 30 + k, 4.6 + k * 0.75, false).translate(off * (k > 1 ? 1 : 0), 0, -hz));
    if (hash2(seed, 40 + k, 61) < look.grown) soft.push(look.cap(0.6, seed + 40 + k).translate((hash2(seed, 50 + k, 61) - 0.5) * w * 0.7, 5.35 + k * 0.75, -hz));
  });
  // the side walls: four lengths a side, with the window gaps between, each broken at its own height
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const z = -hz + 1.3 + k * 3.05, h = 0.9 + hash2(k, s + 2, seed) * (k === 0 ? 3.6 : 2.6);
      stone.push(block(look, T, h + 0.6, 2.1, seed + 60 + k * 2 + s, -0.6).translate(s * hx, 0, z));
      stone.push(block(look, 0.6, Math.min(h, 2.2) + 0.6, 0.7, seed + 80 + k * 2 + s, -0.6).translate(s * (hx + 0.6), 0, z + 1.2));
      if (hash2(k, s + 5, seed) < look.grown) soft.push(look.cap(0.55, seed + 90 + k + s).translate(s * hx, h - 0.03, z));
      if (hash2(k, s + 8, seed) < look.grown * 0.7 && h > 1.6) soft.push(look.hang(0.8 + hash2(k, s + 9, seed), seed + 95 + k + s).rotateY(Math.PI / 2).translate(s * (hx + (s * T) / 2 + s * 0.05), h, z));
    }
    // sill courses running under the windows
    stone.push(block(look, T * 0.9, 0.7, L - 1, seed + 120 + s, -0.4).translate(s * hx, 0, 0.3));
  }
  // the west door: two jambs and its round head
  for (const s of [-1, 1]) stone.push(block(look, 1.5, 2.9, T, seed + 130 + s, -0.6).translate(s * (hx - 0.75), 0, hz));
  stone.push(...arch(look, 2.0, 1.0, 2.2, 0.38, T, 7, seed + 140, 0, hash2(seed, 2, 61) < 0.5 ? 1 : 0.62).map((g) => g.translate(0, 0, hz)));
  // inside: the arcade's stumps, the altar on its step, and what flags are left
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const z = -hz + 3.4 + k * 2.9, n = 1 + Math.floor(hash2(k, s + 12, seed) * 3.4);
    stone.push(block(look, 0.86, 0.22, 0.86, seed + 150 + k + s, 0, false).translate(s * 1.75, 0, z));
    for (let d = 0; d < n; d++) stone.push(drum(look, 0.31, 0.3, 0.72, seed + 160 + k * 5 + d + s, 0.22 + d * 0.72).translate(s * 1.75, 0, z));
  }
  stone.push(block(look, 3.4, 0.22, 2.0, seed + 180, 0, false).translate(0, 0, -hz + 1.7));
  stone.push(block(look, 1.7, 0.95, 0.85, seed + 181, 0.2, false).translate(0, 0, -hz + 1.5));
  stone.push(block(look, 1.95, 0.14, 1.05, seed + 182, 1.15, false).translate(0, 0, -hz + 1.5));
  for (let k = 0; k < 14; k++) {
    if (hash2(k, 20, seed) < 0.3) continue;
    const fx = ((k % 3) - 1) * 1.15 + (hash2(k, 21, seed) - 0.5) * 0.2, fz = -hz + 3.2 + Math.floor(k / 3) * 1.75;
    stone.push(paint(rough(box(1.05, 0.07, 1.6, fx, 0.04, fz), 0.02, seed + 190 + k), look.stone, 0.62 + hash2(k, 22, seed) * 0.16));
  }
  return [
    { g: merged(stone), x: 0, z: 0, sink: 0.12 },
    ...(soft.length ? [{ g: merged(soft), x: 0, z: 0, sink: 0.12, soft: true }] : []),
    ...rubble(look, 7, 0.5, 2.6, seed + 300).map((p) => ({ ...p, z: p.z + hz + 2 })),
    ...rubble(look, 6, hx + 1.2, hx + 3.6, seed + 320),
  ];
}

/**
 * A colonnade on its steps: six columns of drums, some still carrying their beam, some snapped
 * off short, and one lying where it fell with its drums in a row.
 */
function colonnade(look: Look, seed: number): Piece[] {
  const N = 6, PITCH = 2.5, stone: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  const len = (N - 1) * PITCH, x0 = -len / 2, DRUM = 0.9, WHOLE = 5;
  [[len + 3.4, 3.8], [len + 2.6, 3.0], [len + 1.8, 2.2]].forEach(([w, d], k) => stone.push(block(look, w, 0.5 - (k ? 0.22 : 0), d, seed + k, k === 0 ? -0.22 : k * 0.28, k === 0)));
  const base = 0.84, tops: number[] = [], fell = 1 + Math.floor(hash2(seed, 1, 71) * (N - 2));
  for (let i = 0; i < N; i++) {
    const x = x0 + i * PITCH;
    stone.push(block(look, 1.2, 0.2, 1.2, seed + 10 + i, base, false).translate(x, 0, 0));
    const n = i === fell ? 0 : hash2(i, 2, seed) < 0.42 ? 1 + Math.floor(hash2(i, 3, seed) * 3) : WHOLE;
    tops.push(n);
    for (let d = 0; d < n; d++) stone.push(drum(look, 0.5 - d * 0.014, 0.486 - d * 0.014, DRUM, seed + 20 + i * 7 + d, base + 0.2 + d * DRUM).translate(x, 0, 0));
    const y = base + 0.2 + n * DRUM;
    if (n === WHOLE) {
      stone.push(drum(look, 0.44, 0.62, 0.22, seed + 70 + i, y).translate(x, 0, 0));
      stone.push(block(look, 1.3, 0.2, 1.3, seed + 80 + i, y + 0.22, false).translate(x, 0, 0));
    } else if (n > 0 && hash2(i, 4, seed) < look.grown) soft.push(look.cap(0.5, seed + 90 + i).translate(x, y - 0.04, 0));
  }
  // the beam, wherever two neighbours still stand to carry it
  const beamY = base + 0.2 + WHOLE * DRUM + 0.42;
  for (let i = 0; i < N - 1; i++) {
    if (tops[i] !== WHOLE || tops[i + 1] !== WHOLE) continue;
    const cx = x0 + (i + 0.5) * PITCH;
    stone.push(block(look, PITCH + 1.1, 0.56, 1.1, seed + 100 + i, beamY, false).translate(cx, 0, 0));
    stone.push(block(look, PITCH + 1.3, 0.22, 1.36, seed + 110 + i, beamY + 0.56, false).translate(cx, 0, 0));
    if (hash2(i, 5, seed) < look.grown) soft.push(look.cap(0.7, seed + 120 + i).translate(cx + (hash2(i, 6, seed) - 0.5), beamY + 0.76, 0));
    for (let k = 0; k < 2; k++) if (hash2(i, 7 + k, seed) < look.grown * 0.8) soft.push(look.hang(1 + hash2(i, 9 + k, seed) * 1.4, seed + 130 + i * 2 + k).translate(cx + (k - 0.5) * 1.2, beamY + 0.5, 0.6));
  }
  const pieces: Piece[] = [{ g: merged(stone), x: 0, z: 0, sink: 0.1 }, ...(soft.length ? [{ g: merged(soft), x: 0, z: 0, sink: 0.1, soft: true }] : [])];
  // the fallen one: its drums in a line off the steps, the capital rolled a little further
  const fx = x0 + fell * PITCH;
  for (let d = 0; d < WHOLE; d++) {
    const g = drum(look, 0.5, 0.49, DRUM, seed + 200 + d).translate(0, -DRUM / 2, 0).rotateX(Math.PI / 2).rotateY((hash2(d, 8, seed) - 0.5) * 0.3).translate(0, 0.45, 0);
    pieces.push({ g, x: fx + (hash2(d, 9, seed) - 0.5) * 0.5, z: 2.9 + d * (DRUM + 0.12), sink: 0.06 });
  }
  pieces.push({ g: block(look, 1.3, 0.2, 1.3, seed + 210).rotateZ(0.5).rotateY(0.6), x: fx + 0.7, z: 3.4 + WHOLE * (DRUM + 0.12), sink: 0.05 });
  return [...pieces, ...rubble(look, 6, 2.6, 6, seed + 220, Math.PI, Math.PI)];
}

/**
 * A colossus thrown down: the feet and broken shins still stand on the plinth, the trunk lies
 * where it broke, and the helmed head has rolled clear and looks at the sky.
 */
/** A leg of the colossus from the ankle up, as [radius, height]: the calf, and the knee where the taller one broke. */
const LEG: [number, number][] = [[0.46, 0], [0.5, 0.5], [0.68, 1.4], [0.56, 2.3], [0.64, 2.9], [0.52, 3.3]];

function colossus(look: Look, seed: number): Piece[] {
  const stone: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  stone.push(block(look, 5.2, 1.5, 4.0, seed + 1, -0.7));
  stone.push(block(look, 4.5, 0.6, 3.3, seed + 2, 0.8, false));
  const py = 1.4;
  for (const s of [-1, 1]) {
    // a foot in its boot, and the greaved leg: one broken at the knee, the other above the ankle
    stone.push(block(look, 1.2, 0.55, 2.3, seed + 10 + s, py, false).translate(s * 1.0, 0, 0.3));
    const leg = s < 0 ? LEG : LEG.slice(0, 4), [r, h] = leg[leg.length - 1];
    const shin = rough(new THREE.LatheGeometry(leg.map(([lr, ly]) => new THREE.Vector2(lr, ly)), 9), 0.04, seed + 20 + s);
    stone.push(paint(shin, look.stone, 0.94).translate(s * 1.0, py + 0.5, -0.3));
    stone.push(paint(rough(new THREE.CylinderGeometry(r * 0.8, r, 0.2, 9, 1), 0.07, seed + 24 + s), look.stone, 0.78).translate(s * 1.0, py + 0.5 + h + 0.08, -0.3));
    if (look.grown > 0.5) soft.push(look.cap(0.45, seed + 30 + s).translate(s * 1.0, py + 0.5 + h + 0.12, -0.3));
  }
  soft.push(look.cap(1.1, seed + 40).translate(1.4, py - 0.02, 1.0), look.cap(0.9, seed + 41).translate(-1.6, py - 0.02, -1.0));
  const pieces: Piece[] = [{ g: merged(stone), x: 0, z: 0, sink: 0.15 }, { g: merged(soft), x: 0, z: 0, sink: 0.15, soft: true }];
  // the trunk, on its back where it broke, shoulders away from the plinth: the breastplate
  // narrowing to its belt, the pauldrons, the stump of the neck and of one arm
  const lie = <G extends THREE.BufferGeometry>(g: G) => g.rotateX(-Math.PI / 2) as G;
  const trunk = [
    paint(rough(lie(new THREE.CylinderGeometry(1.1, 1.6, 3.8, 10, 2).scale(1, 1, 0.6)), 0.05, seed + 50), look.stone, 0.95).translate(0, 0.5, 0),
    paint(lie(new THREE.CylinderGeometry(1.2, 1.2, 0.42, 10, 1).scale(1, 1, 0.62)), look.stone, 0.8).translate(0, 0.5, -1.7),
    ...[-1, 1].map((sd) => paint(rough(new THREE.SphereGeometry(0.78, 8, 6), 0.04, seed + 53 + sd), look.stone, 0.88).translate(sd * 1.55, 0.6, 1.55)),
    paint(lie(new THREE.CylinderGeometry(0.45, 0.5, 0.6, 8, 1)), look.stone, 0.85).translate(0, 0.55, 2.1),
    paint(rough(new THREE.CylinderGeometry(0.46, 0.54, 2.2, 8, 1).rotateZ(Math.PI / 2 - 0.3).translate(2.6, 0.5, 1.2), 0.04, seed + 52), look.stone, 0.9),
  ].map((g) => g.rotateZ(0.1).rotateY(0.45));
  pieces.push({ g: merged(trunk), x: 0.6, z: 6.2, sink: 0.25 });
  // the head, on its side: a helm with a ridge and a nasal, and the slits of the eyes
  const head = [
    paint(rough(new THREE.SphereGeometry(1.25, 9, 7).scale(0.92, 1.12, 1), 0.05, seed + 60), look.stone, 0.98),
    paint(new THREE.SphereGeometry(1.34, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.94, 1.1, 1.02).translate(0, 0.14, 0), look.stone, 0.8),
    paint(box(0.14, 1.5, 2.5, 0, 0.95, 0), look.stone, 0.72),
    paint(box(0.2, 1.05, 0.22, 0, -0.1, 1.2), look.stone, 0.74),
    paint(box(0.42, 0.13, 0.1, -0.42, 0.06, 1.16), '#221f1c'),
    paint(box(0.42, 0.13, 0.1, 0.42, 0.06, 1.16), '#221f1c'),
    paint(rough(box(1.5, 0.5, 1.0, 0, -1.2, 0.3), 0.06, seed + 61), look.stone, 0.88),
  ].map((g) => g.rotateX(-1.05).rotateZ(0.3).translate(0, 0.75, 0));
  pieces.push({ g: merged(head), x: -4.6, z: 5.4, sink: 0.2 });
  pieces.push({ g: look.cap(1.5, seed + 70), x: -4.2, z: 6.6, soft: true }, { g: look.cap(1.7, seed + 71), x: 2.4, z: 7.6, soft: true });
  // a hand, palm up, the fingers curled
  const hand = [block(look, 1.1, 0.42, 1.3, seed + 80), ...[0, 1, 2, 3].map((k) => block(look, 0.22, 0.6, 0.26, seed + 81 + k, 0.3, false).rotateX(-0.5).translate(-0.4 + k * 0.27, 0, 0.62))];
  pieces.push({ g: merged(hand).rotateY(1.1), x: 5.4, z: 3.2, sink: 0.08 });
  // the sword it leaned on, flat in the grass with the blade snapped short
  const sword = [
    paint(rough(box(0.5, 0.16, 4.4, 0, 0.1, 0), 0.03, seed + 90), look.stone, 0.9),
    paint(box(1.7, 0.22, 0.34, 0, 0.12, -2.3), look.stone, 0.8),
    paint(box(0.26, 0.22, 1.0, 0, 0.12, -2.9), look.stone, 0.86),
  ].map((g) => g.rotateZ(0.06).rotateY(-0.5));
  pieces.push({ g: merged(sword), x: 5.6, z: 5.4, sink: 0.05 });
  return [...pieces, ...rubble(look, 8, 3.2, 7.5, seed + 100)];
}

const BUILD: Record<RuinKind, (look: Look, seed: number) => Piece[]> = { tower, chapel, aqueduct, colonnade, colossus };

/** One ruin's stone and its growth, each merged and standing in the world on the ground as it lies. */
export function buildRuin(geo: Geo, r: Ruin): { stone: THREE.BufferGeometry; soft: THREE.BufferGeometry | null } {
  const cs = Math.cos(r.turn), sn = Math.sin(r.turn), stone: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
  // the big pieces all stand on one level, the lowest ground under the ruin, so nothing hangs in the air
  for (const p of BUILD[r.kind](LOOKS[r.realm], r.seed)) {
    const x = r.x + p.x * cs + p.z * sn, z = r.z - p.x * sn + p.z * cs;
    p.g.rotateY(r.turn).translate(x, groundY(geo, x, z) - (p.sink ?? 0), z);
    (p.soft ? soft : stone).push(p.g);
  }
  const s = merged(stone);
  // the stone's surface is laid by the way each face looks: a face must look one way all over
  s.computeVertexNormals();
  return { stone: s, soft: soft.length ? merged(soft) : null };
}

export class Ruins {
  group = new THREE.Group();
  /** Each ruin's meshes, and where it stands. */
  readonly things: { ruin: Ruin; meshes: THREE.Mesh[] }[] = [];

  constructor(geo: Geo, readonly sites: Ruin[]) {
    this.group.name = 'ruins';
    const stone = surfaceMaterial('stone', '#ffffff', true), soft = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const ruin of sites) {
      const built = buildRuin(geo, ruin), meshes: THREE.Mesh[] = [];
      const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
        const mesh = new THREE.Mesh(g, m);
        mesh.name = name;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.kind = ruin.kind;
        this.group.add(mesh);
        meshes.push(mesh);
      };
      add(built.stone, stone, 'ruin');
      if (built.soft) add(built.soft, soft, 'ruin growth');
      this.things.push({ ruin, meshes });
    }
  }

  /** A ruin is a landmark, but not from the far side of the realm. */
  update(camX: number, camZ: number) {
    for (const t of this.things) {
      const seen = Math.hypot(camX - t.ruin.x, camZ - t.ruin.z) < RUINS_SEEN;
      for (const m of t.meshes) m.visible = seen;
    }
  }
}
