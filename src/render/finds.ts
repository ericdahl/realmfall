/**
 * More to stumble on in the wild. A ship lies wrecked on a lake shore here and there, heeled over
 * with half her planks gone and her ribs showing, the mast snapped across her. A ring of standing
 * stones crowns a hilltop in each homeland and two in the frontier: mossed on the north side in
 * Eldwyn, cut with runes in Hroth. And in the frontier the war has left farmsteads burnt out: wall
 * stubs, a chimney still standing, black timbers leaning in.
 *
 * Like the ruins they are scenery, placed with the world's seed away from everything still in use,
 * one mesh each, and drawn only from near enough to see.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, sectorOf, type Geo, type RealmId } from '../game/geo';
import { hash2 } from '../game/rng';
import { lump, paint } from './doorways';
import { fieldAt } from './fields';
import { rough, taper } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

export type FindKind = 'wreck' | 'circle' | 'burnt';
/** A find: what it is, the land it lies in (-1 in the frontier), whose weather it has had, where, and which way it is turned. */
export interface Find { kind: FindKind; realm: RealmId | -1; sector: RealmId; x: number; z: number; turn: number; seed: number }

/** How far each kind reaches from its middle: trees keep off this much ground. */
export const FIND_REACH: Record<FindKind, number> = { wreck: 12.5, circle: 9.5, burnt: 8 };
/** How far the trees keep off each kind: wider than its reach where a crown overhead would hide it. */
export const FIND_GLADE: Record<FindKind, number> = { wreck: 12.5, circle: 15, burnt: 12 };
/** How many there are, and how far each keeps from roads, from its own kind and from the jetties. */
export const FINDS = {
  wrecks: 2, circles: 1, frontierCircles: 2, burnt: 4,
  wreckApart: 150, wreckJetty: 60, shore: [-0.2, 0.6],
  circleApart: 220, circleRoad: 30, ring: 7, burntApart: 150, burntRoad: 14,
};
/** A find is drawn from this near. */
export const FINDS_SEEN = 420;

type Avoid = { x: number; z: number; r?: number };

/**
 * Where the finds lie. Wrecks go where a shore shelves gently into a lake, two to each realm's
 * third of the world; a circle takes the top of a rise in each homeland and two in the frontier;
 * the burnt farmsteads stand on level frontier ground. All keep clear of roads, towns, gates,
 * keeps, fields, each other and whatever `avoid` lists (camps, doors, farms, jetties, ruins).
 */
export function planFinds(geo: Geo, avoid: Avoid[] = [], jetties: { x: number; z: number }[] = geo.jetties): Find[] {
  const out: Find[] = [];
  const clear = (x: number, z: number, reach: number, road: number, site: number) => {
    if (roadDist(x, z) < road + reach) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + reach + site) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < reach + (a.r ?? 10)) return false;
    return true;
  };
  const apart = (x: number, z: number, kind: FindKind, d: number) => out.every((o) => Math.hypot(o.x - x, o.z - z) > (o.kind === kind ? d : 70));
  const add = (kind: FindKind, realm: RealmId | -1, x: number, z: number, turn: number) => out.push({ kind, realm, sector: sectorOf(x, z), x, z, turn, seed: 3000 + out.length * 53 });

  // wrecks: on the waterline, water to one side and the bank to the other
  for (const r of REALM_DEFS) {
    let got = 0;
    for (let k = 0; k < 9000 && got < FINDS.wrecks; k++) {
      const a = r.angle + (hash2(k, r.id, geo.seed + 961) - 0.5) * 2.05, rad = 110 + hash2(k, r.id, geo.seed + 962) * (WORLD_R - 300);
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad, h = geo.height(x, z);
      if (h < WATER_Y + FINDS.shore[0] || h > WATER_Y + FINDS.shore[1]) continue;
      // which way the lake lies: the lowest of the ground a ship's length off
      let low = Infinity, lake = 0;
      for (let j = 0; j < 12; j++) { const b = j * Math.PI / 6, hh = geo.height(x + Math.cos(b) * 9, z + Math.sin(b) * 9); if (hh < low) { low = hh; lake = b; } }
      const bank = geo.height(x - Math.cos(lake) * 7, z - Math.sin(lake) * 7);
      if (low > WATER_Y - 0.5 || bank < WATER_Y + 0.5 || bank > WATER_Y + 3) continue;
      // open water beyond, not a puddle
      if (geo.height(x + Math.cos(lake) * 22, z + Math.sin(lake) * 22) > WATER_Y - 0.4) continue;
      if (!clear(x, z, FIND_REACH.wreck, 8, 30) || !apart(x, z, 'wreck', FINDS.wreckApart)) continue;
      if (jetties.some((j) => Math.hypot(j.x - x, j.z - z) < FINDS.wreckJetty)) continue;
      // she lies along the shore, more or less, bow a little up the bank
      add('wreck', Math.hypot(x, z) < FRONTIER_R ? -1 : r.id, x, z, -(lake + Math.PI / 2 + (hash2(k, 5, geo.seed + 963) - 0.5) * 0.7));
      got++;
    }
  }

  // circles: the top of a rise, level enough across the ring to stand stones on
  const crown = (x: number, z: number) => {
    const h = geo.height(x, z);
    if (h < WATER_Y + 4 || h > 42 || geo.ridge(x, z) > 0.14 || fieldAt(geo, x, z)) return false;
    for (let j = 0; j < 8; j++) {
      const b = j * Math.PI / 4;
      if (geo.height(x + Math.cos(b) * 25, z + Math.sin(b) * 25) > h - 0.8) return false;
      if (Math.abs(geo.height(x + Math.cos(b) * (FINDS.ring + 1), z + Math.sin(b) * (FINDS.ring + 1)) - h) > 1.2) return false;
    }
    return true;
  };
  /** Walk uphill from a seeded spot to the top of whatever rise it is on. */
  const climb = (x: number, z: number): [number, number] => {
    for (let step = 0; step < 40; step++) {
      let bx = x, bz = z, bh = geo.height(x, z);
      for (let j = 0; j < 8; j++) { const b = j * Math.PI / 4, px = x + Math.cos(b) * 6, pz = z + Math.sin(b) * 6, hh = geo.height(px, pz); if (hh > bh) { bh = hh; bx = px; bz = pz; } }
      if (bx === x && bz === z) break;
      x = bx; z = bz;
    }
    return [x, z];
  };
  const circles = (realm: RealmId | -1, want: number, at: (k: number) => [number, number], inLand: (x: number, z: number) => boolean) => {
    let got = 0;
    for (let k = 0; k < 1500 && got < want; k++) {
      const [x, z] = climb(...at(k));
      if (!inLand(x, z) || !crown(x, z)) continue;
      if (!clear(x, z, FIND_REACH.circle, FINDS.circleRoad, 60) || !apart(x, z, 'circle', FINDS.circleApart)) continue;
      add('circle', realm, x, z, hash2(k, 3, geo.seed + 973) * Math.PI * 2);
      got++;
    }
  };
  for (const r of REALM_DEFS) {
    circles(r.id, FINDS.circles, (k) => {
      const a = r.angle + (hash2(k, r.id, geo.seed + 971) - 0.5) * 1.8, rad = FRONTIER_R + 80 + hash2(k, r.id, geo.seed + 972) * (WORLD_R - 260 - FRONTIER_R);
      return [Math.cos(a) * rad, Math.sin(a) * rad];
    }, (x, z) => Math.hypot(x, z) > FRONTIER_R + 60 && Math.hypot(x, z) < WORLD_R - 170 && sectorOf(x, z) === r.id);
  }
  const frontier = (salt: number) => (k: number): [number, number] => {
    const a = hash2(k, 7, geo.seed + salt) * Math.PI * 2, rad = 100 + hash2(k, 7, geo.seed + salt + 1) * (FRONTIER_R - 170);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  };
  circles(-1, FINDS.frontierCircles, frontier(975), (x, z) => Math.hypot(x, z) > 80 && Math.hypot(x, z) < FRONTIER_R - 50);

  // burnt farmsteads: level dry ground in the frontier
  let burnt = 0;
  const at = frontier(981);
  for (let k = 0; k < 1500 && burnt < FINDS.burnt; k++) {
    const [x, z] = at(k);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < 17; j++) {
      const rad = j === 0 ? 0 : j < 9 ? FIND_REACH.burnt * 0.5 : FIND_REACH.burnt, b = j * Math.PI / 4;
      const px = x + Math.cos(b) * rad, pz = z + Math.sin(b) * rad, h = geo.height(px, pz);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      if (fieldAt(geo, px, pz) || geo.ridge(px, pz) > 0.14) { hi = Infinity; break; }
    }
    if (lo < WATER_Y + 1.1 || hi > 30 || hi - lo > 1.3) continue;
    if (!clear(x, z, FIND_REACH.burnt, FINDS.burntRoad, 45) || !apart(x, z, 'burnt', FINDS.burntApart)) continue;
    add('burnt', -1, x, z, hash2(k, 3, geo.seed + 983) * Math.PI * 2);
    burnt++;
  }
  return out;
}

// --- building ----------------------------------------------------------------------------------

/** A piece of a find, shaped about its own foot, and where in the find that foot is. */
interface Piece { g: THREE.BufferGeometry; x: number; z: number; sink?: number }
const merged = (list: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(list, false)!;
  for (const p of list) p.dispose();
  return g;
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
/** Tints the faces of a painted shape that look a given way: moss on the north side, snow on top. */
function tintFacing<G extends THREE.BufferGeometry>(g: G, way: THREE.Vector3, colour: string, from: number, strength: number, above = -Infinity): G {
  g.computeVertexNormals();
  const n = g.attributes.normal, c = g.attributes.color, p = g.attributes.position;
  tmp2.set(colour);
  for (let i = 0; i < n.count; i++) {
    const d = n.getX(i) * way.x + n.getY(i) * way.y + n.getZ(i) * way.z;
    if (d < from || p.getY(i) < above) continue;
    tmp.fromBufferAttribute(c as THREE.BufferAttribute, i).lerp(tmp2, Math.min(1, (d - from) / (1 - from) + 0.35) * strength);
    c.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  return g;
}

/** What each land's stone looks like, pale because it tints the shared stone surface, and what has crept up it. */
const STONE: Record<number, { stone: string; foot: { colour: string; reach: number } }> = {
  [-1]: { stone: '#e6dcc6', foot: { colour: '#a8996f', reach: 0.9 } },
  0: { stone: '#f3ecdd', foot: { colour: '#b9bd84', reach: 0.8 } },
  1: { stone: '#e2e6cc', foot: { colour: '#8aa65e', reach: 1.3 } },
  2: { stone: '#d2dfee', foot: { colour: '#ffffff', reach: 0.7 } },
};
const NORTH = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);

/** A standing stone on its foot: a rough slab drawn in toward its top. */
function menhir(w: number, h: number, d: number, seed: number) {
  const g = rough(taper(new THREE.BoxGeometry(w, h, d, 2, 4, 2).translate(0, h / 2, 0), h, 0.28 + hash2(seed, 1, 61) * 0.2, 1.3), Math.min(w, d) * 0.1, seed);
  return g;
}

/**
 * A ring of standing stones round a flat altar. Most stand, leaning a little; two have fallen
 * inward. Eldwyn's are mossed on the north, Hroth's are cut with a line of runes and carry snow.
 */
function circle(f: Find): Piece[] {
  const look = STONE[f.sector], seed = f.seed, pieces: Piece[] = [];
  const n = 9 + Math.floor(hash2(seed, 1, 63) * 5), fallen = [Math.floor(hash2(seed, 2, 63) * n), (Math.floor(hash2(seed, 2, 63) * n) + 3 + Math.floor(hash2(seed, 3, 63) * 3)) % n];
  for (let k = 0; k < n; k++) {
    const a = (k + (hash2(seed, 10 + k, 63) - 0.5) * 0.25) * Math.PI * 2 / n, s = seed + k * 7;
    const h = 2.7 + hash2(s, 1, 65) * 1.7, w = 0.95 + hash2(s, 2, 65) * 0.6, d = 0.5 + hash2(s, 3, 65) * 0.28;
    const down = fallen.includes(k);
    let g: THREE.BufferGeometry = paint(menhir(w, h, d, s), look.stone, 0.94 + hash2(s, 4, 65) * 0.2, down ? undefined : look.foot);
    if (f.sector === 2 && !down && k % 2 === 0) {
      // runes down the inner face: short strokes, cut dark
      const strokes: THREE.BufferGeometry[] = [g];
      for (let j = 0; j < 5; j++) {
        const y = h * (0.3 + j * 0.1), slant = (hash2(s, 20 + j, 65) - 0.5) * 1.6;
        for (const dx of hash2(s, 30 + j, 65) < 0.5 ? [0] : [-0.07, 0.07]) {
          strokes.push(paint(new THREE.BoxGeometry(0.035, 0.17, 0.03).rotateZ(slant).translate(dx, y, d / 2 * (1 - 0.3 * (y / h)) + 0.004), '#6f8298', 0.8));
        }
      }
      g = merged(strokes);
    }
    // broad face to the middle
    if (down) g.rotateX(Math.PI / 2 - 0.12).rotateY(hash2(s, 5, 65) * 0.5 - 0.25).translate(0, d * 0.4, 0);
    else g.rotateX((hash2(s, 6, 65) - 0.5) * 0.16).rotateZ((hash2(s, 7, 65) - 0.5) * 0.14);
    g.rotateY(-a - Math.PI / 2);
    const r = FINDS.ring + (down ? 0.4 : (hash2(s, 8, 65) - 0.5) * 0.5);
    pieces.push({ g, x: Math.cos(a) * r, z: Math.sin(a) * r, sink: down ? 0.12 : 0.3 });
  }
  // the altar: a slab on two low stones
  const slab = [
    paint(rough(new THREE.BoxGeometry(2.8, 0.46, 1.5, 3, 1, 2).translate(0, 0.85, 0), 0.05, seed + 90), look.stone, 0.95),
    paint(rough(new THREE.BoxGeometry(0.55, 0.68, 1.15, 1, 2, 2).translate(-0.9, 0.34, 0), 0.04, seed + 91), look.stone, 0.82, look.foot),
    paint(rough(new THREE.BoxGeometry(0.55, 0.68, 1.15, 1, 2, 2).translate(0.9, 0.34, 0), 0.04, seed + 92), look.stone, 0.86, look.foot),
  ];
  pieces.push({ g: merged(slab).rotateY(hash2(seed, 4, 63) * 3), x: 0, z: 0, sink: 0.08 });
  // a few small stones lying about
  for (let k = 0; k < 6; k++) {
    const a = hash2(seed, 40 + k, 63) * Math.PI * 2, r = 2.5 + hash2(seed, 50 + k, 63) * 6, s = 0.25 + hash2(seed, 60 + k, 63) * 0.3;
    pieces.push({ g: paint(lump(s, seed + 200 + k, 0.6), look.stone, 0.8 + hash2(seed, 70 + k, 63) * 0.2), x: Math.cos(a) * r, z: Math.sin(a) * r, sink: s * 0.2 });
  }
  return pieces;
}

const CHAR = ['#241d19', '#2e231b', '#1b1715', '#33271d'];
/** Fire has licked the top of a wall black: darker toward the broken edge, unevenly. */
function scorch<G extends THREE.BufferGeometry>(g: G, h: number, seed: number): G {
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = Math.max(0, Math.min(1, (p.getY(i) / h - 0.45) / 0.55)) * (0.45 + 0.45 * hash2(Math.round(p.getX(i) * 5), seed, 81));
    c.setXYZ(i, c.getX(i) * (1 - k * 0.8), c.getY(i) * (1 - k * 0.82), c.getZ(i) * (1 - k * 0.84));
  }
  return g;
}
/** A burnt timber lying along x from its foot, charred and a little bowed. */
function timber(len: number, thick: number, seed: number) {
  const g = rough(new THREE.BoxGeometry(len, thick, thick * (0.8 + hash2(seed, 1, 71) * 0.4), 4, 1, 1).translate(len / 2, 0, 0), thick * 0.14, seed);
  return paint(g, CHAR[Math.floor(hash2(seed, 2, 71) * CHAR.length)], 0.85 + hash2(seed, 3, 71) * 0.5);
}

/**
 * A farmhouse the war burnt out: the foot of its four walls, broken down unevenly with a gap where
 * the door was, the chimney still standing at one gable, roof timbers fallen in black, and ash
 * over the floor.
 */
function burntStead(f: Find): Piece[] {
  const look = STONE[f.sector], seed = f.seed, pieces: Piece[] = [];
  const W = 6, L = 9, T = 0.46, soot = { colour: '#7d7166', reach: 1.0 };
  const wall = (x0: number, z0: number, x1: number, z1: number, salt: number, gap?: [number, number]) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 1.1), along = Math.atan2(z1 - z0, x1 - x0);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      if (gap && t > gap[0] && t < gap[1]) continue;
      const s = seed + salt + k * 5, end = Math.min(t, 1 - t) < 0.14;
      // corners stand highest; the middle of a wall has come down furthest
      const h = (end ? 1.9 : 0.5) + hash2(s, 1, 73) * (end ? 1.0 : 1.1);
      const g = rough(new THREE.BoxGeometry(len / n + 0.04, h, T, 2, 2, 1).translate(0, h / 2, 0), 0.05, s);
      pieces.push({ g: scorch(paint(g, look.stone, 0.86 + hash2(s, 2, 73) * 0.2, soot), h, s).rotateY(-along), x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, sink: 0.25 });
    }
  };
  wall(-L / 2, -W / 2, L / 2, -W / 2, 0, [0.38, 0.54]);
  wall(-L / 2, W / 2, L / 2, W / 2, 100);
  wall(-L / 2, -W / 2, -L / 2, W / 2, 200);
  wall(L / 2, -W / 2, L / 2, W / 2, 300, [0.3, 0.7]);
  // the chimney fills the gap in the far gable: breast, hearth and stack
  const stack: THREE.BufferGeometry[] = [];
  let y = 0;
  for (const [w, h, d] of [[2.3, 1.5, 1.1], [1.9, 0.9, 1.0], [1.2, 1.0, 0.9], [1.0, 0.9, 0.8], [0.95, 0.5, 0.78]]) {
    stack.push(paint(rough(new THREE.BoxGeometry(d, h, w, 1, 2, 2).translate(0, y + h / 2, 0), 0.045, seed + 400 + y * 10), look.stone, 0.84 + hash2(seed, 410 + y * 10, 73) * 0.18, y < 1 ? soot : undefined));
    y += h - 0.02;
  }
  // the hearth's mouth, black, and the lintel over it
  stack.push(paint(new THREE.BoxGeometry(0.2, 0.95, 1.2).translate(-0.5, 0.5, 0), '#15110f'));
  stack.push(paint(rough(new THREE.BoxGeometry(0.3, 0.22, 1.7, 1, 1, 2).translate(-0.5, 1.1, 0), 0.03, seed + 430), look.stone, 0.6));
  pieces.push({ g: merged(stack), x: L / 2 - 0.1, z: 0, sink: 0.3 });
  // roof timbers: rafters leaning in from the walls, a purlin down the middle, the rest on the floor
  for (let k = 0; k < 4; k++) {
    // a foot on the floor, the other end still up on the wall it sprang from
    const s = seed + 500 + k * 9, side = k % 2 ? 1 : -1, x = -L / 2 + 1.3 + k * 1.7 + (hash2(s, 1, 75) - 0.5) * 0.7;
    const g = timber(3.1 + hash2(s, 2, 75) * 0.7, 0.2, s).rotateZ(0.4 + hash2(s, 3, 75) * 0.16).rotateY(-side * Math.PI / 2 + (hash2(s, 4, 75) - 0.5) * 0.4);
    pieces.push({ g, x, z: side * 0.45, sink: -0.06 });
  }
  pieces.push({ g: timber(6.2, 0.24, seed + 560).rotateZ(0.2).rotateY(Math.PI + 0.06), x: 1.6, z: 0.5, sink: -0.08 });
  for (let k = 0; k < 5; k++) {
    const s = seed + 600 + k * 9;
    pieces.push({ g: timber(1.4 + hash2(s, 1, 77) * 1.6, 0.17, s).rotateY(hash2(s, 2, 77) * 6.3), x: (hash2(s, 3, 77) - 0.5) * (L - 2.4), z: (hash2(s, 4, 77) - 0.5) * (W - 1.8), sink: -0.06 });
  }
  // the door's one standing post, and a charred stump of the other
  pieces.push({ g: timber(2.0, 0.2, seed + 700).rotateZ(Math.PI / 2 - 0.08), x: -L / 2 + L * 0.385, z: -W / 2, sink: 0.1 });
  pieces.push({ g: timber(0.7, 0.2, seed + 710).rotateZ(Math.PI / 2 + 0.2), x: -L / 2 + L * 0.535, z: -W / 2, sink: 0.1 });
  // ash and cinders over the floor, in heaps
  for (let k = 0; k < 9; k++) {
    const s = seed + 800 + k * 3, r = 0.7 + hash2(s, 1, 79) * 1.1;
    pieces.push({ g: paint(lump(r, s, 0.16), k % 3 ? '#3b3632' : '#6d665e', 0.7 + hash2(s, 2, 79) * 0.5), x: (hash2(s, 3, 79) - 0.5) * (L - 1.8), z: (hash2(s, 4, 79) - 0.5) * (W - 1.6), sink: 0.02 });
  }
  // fallen stones outside the walls
  for (let k = 0; k < 7; k++) {
    const a = hash2(seed, 900 + k, 79) * Math.PI * 2, r = 5 + hash2(seed, 910 + k, 79) * 2.4, s = 0.3 + hash2(seed, 920 + k, 79) * 0.35;
    pieces.push({ g: paint(rough(new THREE.BoxGeometry(s * 1.5, s * 0.8, s).translate(0, s * 0.4, 0), 0.03, seed + 930 + k).rotateY(a * 3), look.stone, 0.75 + hash2(seed, 940 + k, 79) * 0.25), x: Math.cos(a) * r * 1.05, z: Math.sin(a) * r * 0.8, sink: s * 0.2 });
  }
  return pieces;
}

/** Her lines are drawn at two thirds of her size and scaled up: a ship of some thirteen metres. */
const HULL = { len: 9, beam: 1.3, depth: 1.05, scale: 1.5 };
/** Timber gone grey in the weather, and what the lake has done to it. */
const OLD = ['#927f66', '#7d6c57', '#a3927a', '#6e604e'], WET = '#57533f', WEED = '#5f7038';
/** A ship's side at each station from stern to stem: how wide she is, where the keel rides and how high the sheer. */
const stations = (n: number) => Array.from({ length: n }, (_, i) => {
  const u = i / (n - 1) - 0.5, end = Math.abs(u) * 2;
  return { x: u * HULL.len, half: HULL.beam * (1 - Math.pow(end, 2.3)) + 0.03, top: HULL.depth * (1 + 0.75 * Math.pow(end, 2.6)), keel: 0.2 * Math.pow(end, 3) };
});
/** Across a station, keel to gunwale on one side: how far out, how far up. */
const RING: [number, number][] = [[0, 0], [0.34, 0.06], [0.64, 0.22], [0.86, 0.46], [0.96, 0.73], [1, 1]];

/**
 * A clinker-built ship cast up on the shore, heeled over. The side she lies on still has most of
 * its planking; the side in the air has lost most of it, and the ribs stand bare. Her mast has
 * snapped off short and lies across her; loose planks are strewn along the bank.
 */
function wreck(f: Find): Piece[] {
  const seed = f.seed, st = stations(13), parts: THREE.BufferGeometry[] = [];
  const at = (s: ReturnType<typeof stations>[number], j: number, side: number, inset = 0) => new THREE.Vector3(s.x, s.keel + (s.top - s.keel) * RING[j][1], side * (s.half * RING[j][0] - inset));
  const pos: number[] = [], col: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: THREE.Color, flip: boolean) => {
    for (const v of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { pos.push(v.x, v.y, v.z); col.push(colour.r, colour.g, colour.b); }
  };
  for (const side of [-1, 1]) for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j + 1 < RING.length; j++) {
    // the upper side (-1 once she is heeled) has shed its planks, most of all high up and amidships
    const gone = side < 0 ? 0.4 + 0.12 * j : j >= 4 ? 0.3 : 0.06;
    if (hash2(i * 7 + j, side + 3, seed + 11) < gone) continue;
    const c = tmp.set(OLD[Math.floor(hash2(i, j + side * 9, seed + 12) * OLD.length)]).multiplyScalar(0.86 + 0.26 * hash2(j, i, seed + 13)).clone();
    // each strake laps the one below: its lower edge stands a finger proud
    const lap = 0.035;
    const a = at(st[i], j, side, -lap), b = at(st[i + 1], j, side, -lap), c2 = at(st[i + 1], j + 1, side), d = at(st[i], j + 1, side);
    quad(a, b, c2, d, c, side > 0);
    quad(a, b, c2, d, c.clone().multiplyScalar(0.7), side < 0);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  shell.computeVertexNormals();
  parts.push(shell);
  // ribs: at every station a run of timbers following her side from keel to sheer
  for (let i = 1; i + 1 < st.length; i++) for (const side of [-1, 1]) {
    for (let j = 0; j + 1 < RING.length; j++) {
      const a = at(st[i], j, side, 0.05), b = at(st[i], j + 1, side, 0.05), len = a.distanceTo(b);
      // a rib or two has broken off short
      if (side < 0 && j >= 3 && hash2(i, j, seed + 21) < 0.22) break;
      const g = new THREE.BoxGeometry(0.11, len + 0.05, 0.1).translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize())).translate(a.x, a.y, a.z);
      parts.push(paint(g, OLD[(i + j) % OLD.length], 0.78 + 0.2 * hash2(i, j, seed + 22)));
    }
  }
  // keel, stem and sternpost
  parts.push(paint(new THREE.BoxGeometry(HULL.len * 0.8, 0.2, 0.16).translate(0, 0.02, 0), OLD[3], 0.8));
  for (const end of [-1, 1]) {
    const s = st[end < 0 ? 0 : st.length - 1], h = s.top - s.keel + 0.5;
    parts.push(paint(new THREE.BoxGeometry(0.16, h, 0.16).translate(0, h / 2, 0).rotateZ(-end * 0.3).translate(s.x - end * 0.12, s.keel - 0.05, 0), OLD[3], 0.82));
  }
  // thwarts that have held, and the stump of the mast in its step
  for (const i of [3, 5, 8, 10]) if (hash2(i, 1, seed + 31) < 0.75) parts.push(paint(new THREE.BoxGeometry(0.26, 0.06, st[i].half * 1.86).translate(st[i].x, st[i].top * 0.72, 0), OLD[1], 0.7));
  parts.push(paint(new THREE.CylinderGeometry(0.11, 0.14, 1.5, 6).translate(0.3, 0.75, 0), OLD[0], 0.7));
  const heel = (0.44 + hash2(seed, 2, 33) * 0.26);
  const K = HULL.scale, hull = merged(parts).rotateX(heel).scale(K, K, K);
  // she rests on the turn of her bilge
  hull.computeBoundingBox();
  hull.translate(0, -hull.boundingBox!.min.y, 0);
  // weed and wet where the water reaches
  const p = hull.attributes.position, c = hull.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const wet = Math.max(0, Math.min(1, (0.8 - p.getY(i)) / 0.7));
    if (!wet) continue;
    tmp.fromBufferAttribute(c as THREE.BufferAttribute, i).lerp(tmp2.set(hash2(i >> 3, 1, seed + 41) < 0.4 ? WEED : WET), wet * 0.55);
    c.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  const pieces: Piece[] = [{ g: hull, x: 0, z: 0, sink: 0.42 }];
  // the mast: fallen across her and onto the bank, with the yard still lashed to it
  const mast = merged([
    paint(new THREE.CylinderGeometry(0.07, 0.11, 6.5, 6).rotateZ(Math.PI / 2).translate(3.25, 0, 0), OLD[0], 0.72),
    paint(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 5).rotateX(Math.PI / 2).translate(5, 0.06, 0), OLD[2], 0.66),
  ]).scale(K, K, K).rotateZ(-0.1).rotateY(-1.25);
  pieces.push({ g: mast, x: 0.6, z: 0.75, sink: -1.4 });
  // planks along the bank
  for (let k = 0; k < 7; k++) {
    const s = seed + 50 + k * 3, len = 1.5 + hash2(s, 1, 43) * 1.8;
    const g = rough(new THREE.BoxGeometry(len, 0.055, 0.3, 2, 1, 1).translate(0, 0.035, 0), 0.012, s).rotateZ((hash2(s, 2, 43) - 0.5) * 0.2).rotateY(hash2(s, 3, 43) * 6.3);
    pieces.push({ g: paint(g, OLD[k % OLD.length], 0.7 + hash2(s, 4, 43) * 0.25), x: (hash2(s, 5, 43) - 0.5) * 14, z: 4 + hash2(s, 6, 43) * 4, sink: 0 });
  }
  return pieces;
}

const BUILD: Record<FindKind, (f: Find) => Piece[]> = { wreck, circle, burnt: burntStead };

/** One find, merged and standing in the world on the ground as it lies. A wreck never sinks below the waterline. */
export function buildFind(geo: Geo, f: Find): THREE.BufferGeometry {
  const cs = Math.cos(f.turn), sn = Math.sin(f.turn), all: THREE.BufferGeometry[] = [];
  for (const p of BUILD[f.kind](f)) {
    const x = f.x + p.x * cs + p.z * sn, z = f.z - p.x * sn + p.z * cs;
    const ground = f.kind === 'wreck' ? Math.max(groundY(geo, x, z), WATER_Y - 0.25) : groundY(geo, x, z);
    p.g.rotateY(f.turn).translate(x, ground - (p.sink ?? 0), z);
    all.push(p.g);
  }
  const g = merged(all);
  // moss keeps to the north of Eldwyn's stones; Hroth's carry snow
  if (f.kind === 'circle' && f.sector === 1) tintFacing(g, NORTH, '#8aa55a', 0.35, 0.75);
  if (f.sector === 2) tintFacing(g, UP, f.kind === 'wreck' ? '#f1f4f6' : '#ffffff', 0.55, f.kind === 'wreck' ? 0.75 : 0.9, WATER_Y + 0.6);
  // the surfaces are laid by the way each face looks: a face must look one way all over
  g.computeVertexNormals();
  return g;
}

export class Finds {
  group = new THREE.Group();
  /** Each find's mesh, and where it lies. */
  readonly things: { find: Find; mesh: THREE.Mesh }[] = [];

  constructor(geo: Geo, readonly sites: Find[]) {
    this.group.name = 'finds';
    const stone = surfaceMaterial('stone', '#ffffff', true), wood = surfaceMaterial('weathered', '#ffffff', true);
    for (const find of sites) {
      const mesh = new THREE.Mesh(buildFind(geo, find), find.kind === 'wreck' ? wood : stone);
      mesh.name = find.kind;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.things.push({ find, mesh });
    }
  }

  update(camX: number, camZ: number) {
    for (const t of this.things) t.mesh.visible = Math.hypot(camX - t.find.x, camZ - t.find.z) < FINDS_SEEN;
  }
}
