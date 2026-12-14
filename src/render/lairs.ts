/**
 * Somewhere for every monster camp to be. The simulation says where each camp is and what lives
 * there; this builds the place, so a hero can tell what is ahead before seeing it: a fire and
 * lean-tos for brigands, a den under leaning boulders for wolves, leaning headstones for the dead,
 * webs between dead trunks for spiders, a ring of toadstools for the fae, a nest on a stack of
 * rock for harpies, a ring of ice for the wraiths, rooted-up earth where boars wallow.
 *
 * There are over two hundred, so none is built until the camera comes near it, one a frame, and
 * none is drawn from further off than a monster could be made out.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_R, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { drift, fireMaterial, lump, paint, shard } from './doorways';
import { flame, spot } from './nightLights';
import { crag, rough, sweep, taper } from './shapes';
import { surfaceMaterial } from './surfaces';
import { TERRAIN_SEGS, groundY } from './terrain';

export type LairKind = 'camp' | 'den' | 'wallow' | 'grave' | 'web' | 'fae' | 'eyrie' | 'ice';
export interface Camp { x: number; z: number; mob: string; realm: number }

/** What each kind of monster makes of the place it keeps. */
const KIND: Record<string, LairKind> = {
  brigand: 'camp', brigand_archer: 'camp', brigand_shieldman: 'camp', brigand_chief: 'camp', cultist: 'camp', ogre: 'camp',
  young_wolf: 'den', grey_wolf: 'den', ice_wolf: 'den', dire_wolf: 'den', bear: 'den', troll: 'den',
  rat: 'wallow', boar: 'wallow', shore_crab: 'wallow',
  wight: 'grave', skeleton: 'grave', ghoul: 'grave', grave_caller: 'grave', bone_piper: 'grave', fallen: 'grave',
  spider: 'web', ice_crawler: 'web',
  sprite: 'fae', wisp: 'fae', spriggan: 'fae', treant: 'fae',
  storm_harpy: 'eyrie', ice_wraith: 'ice', rime_shardling: 'ice',
  oathbreaker: 'grave', grove_warden: 'fae', rime_jotun: 'ice',
  mist_seer: 'camp', mist_sentinel: 'camp', mist_archer: 'camp',
  // the Shattered Isles (game/isleCamps.ts): wreckers and the drowned garrison round fires, the temple's keepers among old stones
  wrecker: 'camp', drowned_legionary: 'camp', basalt_guardian: 'grave',
};
export const lairKind = (mob: string): LairKind => KIND[mob] ?? 'den';

/** No tree, rock or log within this of a camp's middle; no grass within the lesser. */
export const LAIR_CLEAR = 5.5, LAIR_BARE = 2.3;
/** Nothing of a lair lies further than this from its camp. */
export const LAIR_REACH = 7;
/** A lair is built when the camera comes this near, and drawn only within the lesser distance. */
export const LAIR_BUILD = 230, LAIR_SEEN = 200;

/** The camps, sorted into squares so the planting of ten thousand trees can ask after them quickly. */
export class Clearings {
  private cells = new Map<number, Camp[]>();
  private static CELL = 32;
  /**
   * `yards` are the other clearings people have made: a farm's yard, with its own radius.
   * `trodden` is true on ground kept bare without clearing the trees: a town's paths and beds.
   */
  constructor(
    readonly camps: Camp[], readonly yards: { x: number; z: number; r: number }[] = [], readonly trodden: (x: number, z: number) => boolean = () => false,
    /** ground the trees keep off but the grass does not: where a ruin stands */
    readonly glades: { x: number; z: number; r: number }[] = [],
  ) {
    for (const c of camps) {
      const k = Clearings.key(Math.floor(c.x / Clearings.CELL), Math.floor(c.z / Clearings.CELL));
      const list = this.cells.get(k);
      if (list) list.push(c); else this.cells.set(k, [c]);
    }
  }
  private static key(i: number, j: number) { return (i + 512) * 4096 + (j + 512); }
  /** True inside a yard, or within `margin` of its edge. */
  yard(x: number, z: number, margin = 0) {
    for (const y of this.yards) { const dx = y.x - x, dz = y.z - z, r = y.r + margin; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
  /** True inside a glade, or within `margin` of its edge. */
  glade(x: number, z: number, margin = 0) {
    for (const y of this.glades) { const dx = y.x - x, dz = y.z - z, r = y.r + margin; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
  /** True within `r` metres of any camp (`r` under 32). */
  within(x: number, z: number, r: number) {
    const i = Math.floor(x / Clearings.CELL), j = Math.floor(z / Clearings.CELL);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = this.cells.get(Clearings.key(i + di, j + dj));
      if (!list) continue;
      for (const c of list) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz < r * r) return true; }
    }
    return false;
  }
}

const WOOD = '#7a5c3e', BARK = '#5d4630', CHAR = '#2b2420', BONE = '#e6dfc8', SOIL = '#4a3b2c', STRAW = '#9c8a52', DEAD = '#4d443c';
const STONE = ['#efe6d6', '#d9dabd', '#d3e0ec'];
const FOOT = ['#93a05c', '#6f9446', '#ffffff'];

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[]; fire: THREE.BufferGeometry[]; web: THREE.BufferGeometry[]; halo?: { y: number; color: string; size: number } }

/** A boulder: `r` across, squashed, knocked about. */
function boulder(r: number, seed: number, squash = 0.8) {
  return crag(r, seed, squash);
}
/** A log lying along x. */
function log(r: number, len: number, seed: number) {
  return rough(new THREE.CylinderGeometry(r, r * 0.9, len, 6).rotateZ(Math.PI / 2), r * 0.12, seed);
}
/** A pole standing on its foot. */
function pole(r: number, h: number) {
  return new THREE.CylinderGeometry(r * 0.75, r, h, 5).translate(0, h / 2, 0);
}
/** A long bone lying along x, knuckled at each end. */
function bone(len: number, seed: number): THREE.BufferGeometry[] {
  const k = 0.07 + hash2(seed, 1, 3) * 0.02;
  return [new THREE.CylinderGeometry(0.035, 0.035, len, 5).rotateZ(Math.PI / 2), new THREE.IcosahedronGeometry(k, 0).translate(len / 2, 0, 0), new THREE.IcosahedronGeometry(k, 0).translate(-len / 2, 0, 0)];
}
/** A cloth of two slopes over a ridge along x, sagging between ridge and ground: both faces of each, so it shows from inside and out. */
function tentCloth(len: number, wide: number, high: number) {
  const pts: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pts.push(...a, ...b, ...c, ...a, ...c, ...d, ...c, ...b, ...a, ...d, ...c, ...a);
  const x0 = -len / 2, x1 = len / 2, xm = 0;
  for (const s of [-1, 1]) {
    // halfway down, the cloth hangs in a hand's breadth from the straight line, and more in the middle of its length
    const mid = (x: number, sag: number) => [x, high * 0.5 - sag, s * (wide / 4 - sag * 0.6)];
    const foot = (x: number) => [x + Math.sign(x) * 0.1, 0, s * wide / 2];
    quad([x0, high, 0], [xm, high - 0.05, 0], mid(xm, 0.16), mid(x0, 0.06));
    quad([xm, high - 0.05, 0], [x1, high, 0], mid(x1, 0.06), mid(xm, 0.16));
    quad(mid(x0, 0.06), mid(xm, 0.16), foot(xm), foot(x0));
    quad(mid(xm, 0.16), mid(x1, 0.06), foot(x1), foot(xm));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return g;
}
/** A flat sheet between two points at two heights, both faces, with the corners of a square for its web to be drawn by. */
function sheet(a: THREE.Vector3, b: THREE.Vector3, low: number, high: number) {
  const p = [a.x, low, a.z, b.x, low, b.z, b.x, high, b.z, a.x, high + 0.3, a.z];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p.slice(0, 9), ...p.slice(0, 3), ...p.slice(6, 12)], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
}

/** The drawn ground's height, for one lair: the same flat triangles `groundY` reads, with their corners looked up once. */
function groundUnder(geo: Geo) {
  const cell = (WORLD_R * 2) / TERRAIN_SEGS, memo = new Map<number, number>();
  const at = (i: number, j: number) => {
    const k = i * 8192 + j;
    let h = memo.get(k);
    if (h === undefined) memo.set(k, (h = geo.height(-WORLD_R + i * cell, -WORLD_R + j * cell)));
    return h;
  };
  return (x: number, z: number) => {
    const gx = (x + WORLD_R) / cell, gz = (z + WORLD_R) / cell, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
    if (u + v <= 1) { const a = at(ix, iz); return a + (at(ix + 1, iz) - a) * u + (at(ix, iz + 1) - a) * v; }
    const c = at(ix + 1, iz + 1);
    return c + (at(ix, iz + 1) - c) * (1 - u) + (at(ix + 1, iz) - c) * (1 - v);
  };
}

/** What a wallow is made of, from the water in the middle out to the ground it lies in. */
export interface Mire { pool: string; mud: string; lip: string; earth: string; ground: string }
/** How far out each ring of a wallow lies (1 is the lip's foot), how high, and what it is. The skirt beyond is ragged. */
export const MIRE_RINGS: readonly (readonly [number, number, keyof Mire])[] = [
  [0.3, 0.05, 'pool'], [0.4, 0.055, 'mud'], [0.66, 0.085, 'mud'], [0.86, 0.15, 'lip'], [1, 0.07, 'earth'], [1.3, 0.03, 'ground'],
];
const MIRE_SPOKES = 14;

/**
 * A wallow: standing water in the middle, wet mud round it, a lip of earth pushed up by whatever
 * lies in it, and a ragged skirt of trodden earth that breaks up into the ground about it. Made
 * about the origin on level ground, `radius` metres to the foot of the lip, and smooth-shaded, so
 * it has no facets. Comes ready to merge: its own corners, a colour at each.
 */
export function mire(radius: number, seed: number, of: Mire) {
  const pos: number[] = [0, MIRE_RINGS[0][1], 0], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color(), next = new THREE.Color();
  c.set(of.pool).toArray(col, 0);
  const h = (k: number, q: number) => hash2(seed + k, q, 6151);
  for (let k = 0; k < MIRE_SPOKES; k++) {
    const a = (k / MIRE_SPOKES) * Math.PI * 2;
    // no wallow is round: each spoke is its own length, and neighbours are not far apart
    const wob = 0.86 + 0.28 * (0.5 + 0.5 * Math.sin(a * 2 + h(0, 1) * 6.28) * Math.cos(a * 3 + h(0, 2) * 6.28)) + (h(k, 3) - 0.5) * 0.1;
    MIRE_RINGS.forEach(([t, y, what], ring) => {
      const last = ring === MIRE_RINGS.length - 1;
      // the skirt runs out in tongues; the pool is nearly round and dead level
      const reach = what === 'pool' ? 1 + (wob - 1) * 0.3 : last ? wob * (k % 2 ? 0.9 : 1.08 + h(k, 4) * 0.16) : wob;
      const up = what === 'lip' ? y * (0.6 + 0.8 * h(k, 5)) : y;
      pos.push(Math.cos(a) * radius * t * reach, up, Math.sin(a) * radius * t * reach);
      c.set(of[what]);
      // each ring shades toward the next, unevenly, so the bands do not read as rings
      if (!last && what !== 'pool') c.lerp(next.set(of[MIRE_RINGS[ring + 1][2]]), h(k, 6 + ring) * 0.45);
      if (what !== 'pool') c.multiplyScalar(0.9 + h(k, 20 + ring) * 0.2);
      c.toArray(col, col.length);
    });
  }
  const R = MIRE_RINGS.length, at = (k: number, ring: number) => 1 + (k % MIRE_SPOKES) * R + ring;
  for (let k = 0; k < MIRE_SPOKES; k++) {
    idx.push(0, at(k + 1, 0), at(k, 0));
    for (let ring = 0; ring < R - 1; ring++) idx.push(at(k, ring), at(k + 1, ring), at(k + 1, ring + 1), at(k, ring), at(k + 1, ring + 1), at(k, ring + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** Builds one lair's parts about its camp, each piece set on the ground where it stands. */
export function lairParts(geo: Geo, camp: Camp, n: number): Parts {
  const parts: Parts = { stone: [], soft: [], glow: [], fire: [], web: [] };
  const kind = lairKind(camp.mob), seed = 1000 + n * 13;
  const r = (k: number) => hash2(n, k, 7717);
  const realm = Math.max(0, Math.min(2, camp.realm));
  const gy = groundUnder(geo);
  /** Lays a shape made on level ground onto the ground as it is: every corner goes up or down with what is under it. */
  const drape = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + gy(p.getX(i), p.getZ(i)));
    return g;
  };
  const stone = STONE[realm], foot = { colour: FOOT[realm], reach: realm === 1 ? 1.2 : 0.7 }, snowy = realm === 2;
  const spin = r(0) * Math.PI * 2;
  /** Where a spot `d` out from the middle at angle `a` is in the world. */
  const P = (d: number, a: number) => ({ x: camp.x + Math.cos(a + spin) * d, z: camp.z + Math.sin(a + spin) * d });
  /** Sets a shape made about its own foot on the ground `d` out at angle `a`, turned by `turn` (its +x then points along `-turn`). */
  const stand = (g: THREE.BufferGeometry, d: number, a: number, turn = 0, sink = 0.08) => {
    const p = P(d, a);
    return drape(g.rotateY(turn).translate(p.x, -sink, p.z));
  };
  const y0 = gy(camp.x, camp.z);
  const bones = (count: number, from: number, to: number, k0: number) => {
    for (let k = 0; k < count; k++) {
      const d = from + r(k0 + k) * (to - from), a = r(k0 + k + 40) * 6.283, len = 0.35 + r(k0 + k + 80) * 0.4;
      for (const g of bone(len, seed + k0 + k)) parts.soft.push(stand(paint(g.rotateY(r(k0 + k + 120) * 3).translate(0, 0.06, 0), BONE, 0.85 + r(k0 + k + 160) * 0.2), d, a, 0, 0));
    }
  };
  const skull = (d: number, a: number, size = 0.17) => {
    parts.soft.push(stand(paint(lump(size, seed + 77, 0.85), BONE), d, a, r(77) * 6, 0.02));
    parts.soft.push(stand(paint(new THREE.BoxGeometry(size * 0.9, size * 0.5, size * 0.7).translate(0, size * 0.2, size * 0.7), BONE, 0.9), d, a, r(77) * 6, 0.02));
  };
  const snow = (rad: number, d: number, a: number, k: number) => { if (snowy) parts.soft.push(stand(paint(drift(rad, seed + k), '#f4f8ff'), d, a, r(k) * 6, 0.02)); };

  if (kind === 'camp') {
    const ogre = camp.mob === 'ogre', cult = camp.mob === 'cultist', big = ogre ? 1.5 : 1;
    // the isles' wreckers sleep under salvaged sailcloth; the drowned garrison under weed-dark canvas
    const wreck = camp.mob === 'wrecker', drowned = camp.mob === 'drowned_legionary';
    const rag = cult ? '#a58bd6' : ogre ? '#6a5a3a' : wreck ? '#4a6a7a' : drowned ? '#3a4a3a' : '#8a2f2f';
    const cloth = cult ? '#5a4a78' : ogre ? '#8a6a4a' : wreck ? '#d8ccb0' : drowned ? '#4a5a48' : '#a08c66';
    const fireColor = cult ? '#b58cff' : undefined;
    // the fire: a ring of stones, charred logs, and a flame that never goes out
    for (let k = 0; k < 8; k++) parts.stone.push(stand(paint(lump(0.2 * big + r(k) * 0.06, seed + k, 0.7), stone, 0.75 + r(k + 10) * 0.2), 0.62 * big, (k / 8) * 6.283, r(k + 20) * 6));
    for (let k = 0; k < 3; k++) parts.soft.push(stand(paint(log(0.09 * big, 0.95 * big, seed + 30 + k).rotateZ(0.22).translate(0, 0.2, 0), CHAR, 0.9 + k * 0.15), 0.02, 0, k * 2.1));
    for (let k = 0; k < 4; k++) parts.glow.push(stand(paint(lump(0.11 * big, seed + 40 + k, 0.7), cult ? '#c9a2ff' : '#ff7a1c', 1.4 + (k % 2) * 0.5), 0.16 * big, k * 1.7, 0, 0));
    parts.fire.push(...flame(camp.x, y0 + 0.12, camp.z, 1.05 * big, fireColor), ...flame(camp.x + 0.14, y0 + 0.12, camp.z - 0.1, 0.7 * big, fireColor));
    parts.halo = { y: 0.9 * big, color: cult ? '#a070ff' : '#ff9a3c', size: 4.2 * big };
    // somewhere to sit
    parts.soft.push(stand(paint(log(0.2 * big, 1.5 * big, seed + 50).translate(0, 0.17 * big, 0), BARK, 1.05), 1.75 * big, 0.4, 2.0));
    // lean-tos facing the fire: two crossed poles at each end, a ridge, and cloth or hide over it
    const tents = ogre ? 1 : 1 + (r(60) < 0.6 ? 1 : 0);
    for (let t = 0; t < tents; t++) {
      const a = 2.4 + t * 2.1 + r(61 + t) * 0.4, d = ogre ? 4.4 : 3.5, len = 2.4 * big, wide = 2.3 * big, high = 1.5 * big;
      // its ridge points at the fire, so the open end looks onto it
      const turn = -(a + spin);
      const set = (g: THREE.BufferGeometry) => { const p = P(d, a); return drape(g.rotateY(turn).translate(p.x, -0.05, p.z)); };
      parts.soft.push(set(paint(tentCloth(len, wide, high), cloth, 0.8 + r(64 + t) * 0.25)));
      parts.soft.push(set(paint(new THREE.CylinderGeometry(0.045, 0.045, len + 0.5, 5).rotateZ(Math.PI / 2).translate(0, high + 0.02, 0), WOOD, 0.85)));
      for (const e of [-1, 1]) for (const s of [-1, 1]) {
        parts.soft.push(set(paint(pole(0.05, high * 1.28).rotateX(s * Math.atan2(wide / 2, high)).translate(e * (len / 2 + 0.06), 0, -s * wide / 2), WOOD, 0.8)));
      }
      // a bedroll inside
      parts.soft.push(set(paint(log(0.16, 1.5, seed + 66 + t).translate(0, 0.14, 0.1), ogre ? '#6a5a3a' : '#7a6a8a', 0.9)));
    }
    // their rag on a pole
    parts.soft.push(stand(paint(pole(0.05, 3.3 * big), WOOD, 0.8), 2.6 * big, 5.2));
    {
      const p = P(2.6 * big, 5.2), h = 3.2 * big, w = 0.95 * big;
      const pts = [0, 0, 0, 0, -0.7, 0, w, -0.5, 0.1, 0, 0, 0, w, -0.5, 0.1, w * 0.9, -0.1, 0.05];
      const both = [...pts, ...[pts.slice(6, 9), pts.slice(3, 6), pts.slice(0, 3), pts.slice(15, 18), pts.slice(12, 15), pts.slice(9, 12)].flat()];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(both, 3));
      g.computeVertexNormals();
      parts.soft.push(paint(g.rotateY(r(69) * 6).translate(p.x, gy(p.x, p.z) + h, p.z), rag));
    }
    if (ogre) {
      // a haunch on a spit over the fire, and what was left of the last ones
      for (const s of [-1, 1]) parts.soft.push(stand(paint(pole(0.07, 1.5), WOOD, 0.8), 1.15, s > 0 ? 1.57 : 4.71));
      parts.soft.push(stand(paint(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 5).rotateX(Math.PI / 2).translate(0, 1.4, 0), CHAR, 1.4), 0, 0, -spin));
      parts.soft.push(stand(paint(lump(0.34, seed + 70, 0.75).translate(0, 1.2, 0), '#8a4a34'), 0, 0));
      bones(9, 2.2, 5, 200);
      skull(3.0, 1.2, 0.2);
      parts.soft.push(stand(paint(taper(pole(0.16, 1.7), 1.7, -0.6).rotateZ(0.3), BARK, 0.9), 2.4, 3.4));
    } else {
      // a crate and a barrel of what they took
      parts.soft.push(stand(paint(rough(new THREE.BoxGeometry(0.7, 0.6, 0.7).translate(0, 0.3, 0), 0.02, seed + 71), WOOD, 0.95), 2.9, 1.3, r(71) * 3));
      parts.soft.push(stand(paint(new THREE.CylinderGeometry(0.3, 0.27, 0.8, 8).translate(0, 0.4, 0), BARK, 1.15), 3.3, 1.55));
      if (cult) for (let k = 0; k < 5; k++) {
        // the mistcallers set small stones round their fire, and mark them
        const a = (k / 5) * 6.283 + 0.3;
        parts.stone.push(stand(paint(taper(rough(new THREE.BoxGeometry(0.4, 1.1 + r(72 + k) * 0.4, 0.3, 1, 2, 1).translate(0, 0.6, 0), 0.04, seed + 72 + k), 1.3, 0.35), stone, 0.85, foot), 4.9, a, -(a + spin) + Math.PI / 2));
        parts.glow.push(stand(paint(new THREE.BoxGeometry(0.07, 0.3, 0.07).translate(0, 0.85, 0), '#c9a2ff', 1.3), 4.72, a, 0, 0));
      }
    }
    snow(1.3, 4.6, 0.9, 90);
  } else if (kind === 'den') {
    const ice = camp.mob === 'troll' || camp.mob === 'ice_wolf', bearish = camp.mob === 'bear' || camp.mob === 'troll';
    const size = bearish ? 1.3 : 1;
    // two boulders with a slab leant across them, and the dark under it
    parts.stone.push(stand(paint(boulder(1.5 * size, seed, 0.85).translate(0, 0.75 * size, 0), stone, 0.95, foot), 1.9 * size, 2.3, r(1) * 6, 0.3));
    parts.stone.push(stand(paint(boulder(1.25 * size, seed + 1, 0.9).translate(0, 0.7 * size, 0), stone, 0.88, foot), 1.8 * size, 4.1, r(2) * 6, 0.3));
    parts.stone.push(stand(paint(boulder(0.8 * size, seed + 2, 0.7).translate(0, 0.3 * size, 0), stone, 0.9, foot), 3.0 * size, 3.2, r(3) * 6, 0.2));
    parts.stone.push(stand(paint(rough(new THREE.BoxGeometry(3.4 * size, 0.55 * size, 2.3 * size, 3, 1, 2), 0.14, seed + 3).rotateZ(0.16).translate(0, 1.75 * size, 0), stone, 1.04), 1.75 * size, 3.2, -(3.2 + spin) + Math.PI / 2, 0));
    parts.soft.push(stand(paint(new THREE.SphereGeometry(1.0 * size, 7, 5).scale(1.15, 0.95, 1).translate(0, 0.55 * size, 0), '#15110f'), 1.75 * size, 3.2, 0, 0.1));
    // bedding trodden flat at the mouth
    parts.soft.push(stand(paint(drift(1.5 * size, seed + 4).scale(1, 0.35, 1), ice ? '#dfe8ee' : STRAW, 0.85), 0.5, 3.2, r(4) * 6, 0.02));
    // what they ate
    bones(bearish ? 9 : 7, 0.8, 4.6, 200);
    skull(2.3, 0.7);
    // a ribcage: four hoops in a row
    for (let k = 0; k < 4; k++) parts.soft.push(stand(paint(new THREE.TorusGeometry(0.26 - k * 0.02, 0.025, 4, 7, Math.PI).translate(0, 0.02, 0).rotateY(Math.PI / 2).translate(k * 0.16, 0, 0), BONE, 0.9), 2.9, 0.1, 0.8, 0));
    parts.soft.push(stand(paint(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 4).rotateZ(Math.PI / 2).translate(0.24, 0.05, 0), BONE, 0.85), 2.9, 0.1, 0.8, 0));
    if (ice) for (let k = 0; k < 4; k++) parts.stone.push(stand(paint(shard(0.35 + r(50 + k) * 0.2, 1.2 + r(54 + k) * 1.3, seed + 50 + k).rotateZ((r(58 + k) - 0.5) * 0.5), '#cfeaff', 1.1), 3.3 + r(62 + k), 1.6 + k * 1.1, r(66 + k) * 6, 0.2));
    snow(1.6, 2.6, 5.0, 90);
    snow(1.1, 3.4, 1.6, 91);
  } else if (kind === 'wallow') {
    const crab = camp.mob === 'shore_crab';
    // a wallow of churned mud, earth rooted up round it, and a stump they have been at
    // the skirt is the colour of what it is trodden into: turf, or in the north dirty snow
    const ground = new THREE.Color(crab ? '#a39474' : '#5a4936').lerp(new THREE.Color(crab ? '#b9a878' : snowy ? '#b9c2c8' : FOOT[realm]), crab ? 0.6 : snowy ? 0.4 : 0.5).getStyle();
    parts.soft.push(stand(mire(2.4, seed, crab
      ? { pool: '#6d8088', mud: '#7d6f52', lip: '#9a8a66', earth: '#a39474', ground }
      : { pool: '#4c5861', mud: '#33281d', lip: '#4d3d2c', earth: '#5a4936', ground }), 0, 0, r(1) * 6, 0));
    for (let k = 0; k < 9; k++) parts.soft.push(stand(paint(lump(0.22 + r(k) * 0.22, seed + k, 0.6), crab ? '#9a8a66' : SOIL, 0.8 + r(k + 10) * 0.4), 1.9 + r(k + 20) * 1.6, (k / 9) * 6.283 + r(k + 30), r(k + 40) * 6));
    parts.soft.push(stand(paint(taper(rough(new THREE.CylinderGeometry(0.42, 0.55, 0.8, 7, 2).translate(0, 0.4, 0), 0.05, seed + 50), 0.8, 0.12), BARK, 0.95), 3.1, 1.1, r(50) * 6));
    parts.soft.push(stand(paint(log(0.2, 2.1, seed + 51).translate(0, 0.16, 0), crab ? '#a79a86' : BARK, 0.85), 3.0, 3.9, r(51) * 6));
    for (let k = 0; k < 4; k++) parts.stone.push(stand(paint(boulder(0.35 + r(60 + k) * 0.3, seed + 60 + k, 0.7).translate(0, 0.15, 0), stone, 0.88, foot), 2.6 + r(64 + k) * 1.6, 2 + k * 1.3, r(68 + k) * 6, 0.12));
    if (camp.mob === 'rat') for (let k = 0; k < 3; k++) parts.soft.push(stand(paint(drift(0.6, seed + 70 + k).scale(1, 1.3, 1), STRAW, 0.8 + k * 0.1), 1.4 + k * 0.5, 4.6 + k * 0.5, 0, 0.02));
    if (crab) for (let k = 0; k < 5; k++) parts.soft.push(stand(paint(lump(0.13, seed + 80 + k, 0.5), '#e9dcc8', 1.05), 1 + r(80 + k) * 3, k * 1.25 + 0.5, 0, 0.02));
    snow(1.2, 3.8, 5.2, 90);
  } else if (kind === 'grave') {
    const caller = camp.mob === 'grave_caller', knight = camp.mob === 'fallen';
    // headstones, no two leaning the same way, and one fallen
    const count = 6 + Math.floor(r(1) * 3);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + r(k + 2) * 0.5, d = 2.2 + r(k + 12) * 2.6, h = 0.8 + r(k + 22) * 0.6;
      const slab = taper(rough(new THREE.BoxGeometry(0.62, h, 0.17, 2, 2, 1).translate(0, h / 2, 0), 0.03, seed + k), h, 0.18);
      const fallen = k === 2;
      slab.rotateX(fallen ? 1.45 : (r(k + 32) - 0.5) * 0.4).rotateZ((r(k + 42) - 0.5) * 0.3);
      parts.stone.push(stand(paint(slab, stone, 0.8 + r(k + 52) * 0.2, foot), d, a, r(k + 62) * 6, fallen ? -0.05 : 0.15));
    }
    // a cairn over someone who mattered, and a blade left standing in it
    for (let k = 0; k < 7; k++) parts.stone.push(stand(paint(lump(0.34 - (k > 4 ? 0.1 : 0), seed + 80 + k, 0.7).translate(0, k > 4 ? 0.42 : 0, 0), stone, 0.8 + r(80 + k) * 0.2, foot), k > 4 ? 0.1 : 0.42, k * 1.26, r(88 + k) * 6));
    parts.soft.push(stand(paint(new THREE.BoxGeometry(0.07, 1.1, 0.02).translate(0, 1.0, 0).rotateZ(0.12), knight ? '#8f8f96' : '#5a4f48'), 0, 0));
    parts.soft.push(stand(paint(new THREE.BoxGeometry(0.34, 0.05, 0.05).translate(0, 1.32, 0).rotateZ(0.12), '#3d3632'), 0, 0));
    // an open grave and the earth out of it
    parts.soft.push(stand(paint(new THREE.BoxGeometry(0.9, 0.06, 1.9), '#120f0d'), 3.0, 1.0, 0.4, -0.04));
    parts.soft.push(stand(paint(drift(1.0, seed + 100).scale(0.8, 1.2, 1.3), SOIL, 0.9), 3.9, 1.25, 0.4, 0.02));
    // a dead tree: a trunk and three bare limbs
    {
      const p = P(4.4, 3.6), base = gy(p.x, p.z), lean = (r(110) - 0.5) * 0.5;
      const V = (x: number, y: number, z: number) => new THREE.Vector3(p.x + x, base + y, p.z + z);
      parts.soft.push(paint(sweep([V(0, -0.3, 0), V(lean * 0.4, 1.5, 0.1), V(lean, 3.1, -0.1), V(lean * 1.3, 4.4, 0.2)], [0.26, 0.2, 0.13, 0.04], 5), DEAD));
      parts.soft.push(paint(sweep([V(lean * 0.6, 2.2, 0), V(lean + 0.9, 2.9, 0.5), V(lean + 1.5, 3.9, 0.8)], [0.11, 0.07, 0.02], 4), DEAD, 0.9));
      parts.soft.push(paint(sweep([V(lean * 0.8, 2.7, 0), V(lean - 0.8, 3.3, -0.5), V(lean - 1.1, 4.2, -1.0)], [0.1, 0.06, 0.02], 4), DEAD, 1.1));
      parts.soft.push(paint(sweep([V(lean, 3.2, 0), V(lean + 0.2, 3.8, -0.8), V(lean + 0.7, 4.6, -1.2)], [0.08, 0.05, 0.02], 4), DEAD));
    }
    bones(4, 1, 4, 200);
    if (caller) for (let k = 0; k < 4; k++) parts.glow.push(stand(paint(new THREE.ConeGeometry(0.06, 0.2, 5).translate(0, 0.45, 0), '#b58cff', 1.5), 0.55, k * 1.57 + 0.4, 0, 0));
    snow(1.2, 4.8, 5.6, 90);
  } else if (kind === 'web') {
    const ice = camp.mob === 'ice_crawler';
    // dead trunks, or blades of ice, with webs strung from one to the next
    const posts: THREE.Vector3[] = [];
    const count = 4;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + r(k) * 0.5, d = 2.6 + r(k + 10) * 1.2, h = 2.6 + r(k + 20) * 1.4;
      const p = P(d, a);
      posts.push(new THREE.Vector3(p.x, gy(p.x, p.z), p.z));
      const g = ice ? shard(0.55, h, seed + k) : taper(rough(new THREE.CylinderGeometry(0.2, 0.28, h, 6, 3).translate(0, h / 2, 0), 0.05, seed + k), h, 0.45);
      (ice ? parts.stone : parts.soft).push(stand(paint(g.rotateZ((r(k + 30) - 0.5) * 0.25), ice ? '#cfeaff' : DEAD, ice ? 1.1 : 0.9 + r(k + 40) * 0.2), d, a, r(k + 50) * 6, 0.25));
    }
    for (let k = 0; k < count; k++) {
      const a = posts[k], b = posts[(k + 1) % count];
      parts.web.push(sheet(a, b, Math.max(a.y, b.y) + 0.25, Math.max(a.y, b.y) + 2.2));
    }
    // egg sacs at the feet, and something wrapped and hung up for later
    for (let k = 0; k < 6; k++) parts.soft.push(stand(paint(lump(0.2 + r(60 + k) * 0.12, seed + 60 + k, 0.9), ice ? '#dff1fb' : '#ece8dc', 1.05), 0.8 + r(66 + k) * 2.2, k * 1.1, 0, 0.03));
    parts.soft.push(stand(paint(new THREE.SphereGeometry(0.3, 6, 5).scale(1, 2.1, 1).translate(0, 1.5, 0), '#e4e0d4'), 1.2, 0.8, 0, 0));
    parts.soft.push(stand(paint(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 3).translate(0, 2.6, 0), '#e4e0d4'), 1.2, 0.8, 0, 0));
    bones(4, 1, 3.5, 200);
    snow(1.3, 3.9, 2.2, 90);
  } else if (kind === 'fae') {
    const glowing = camp.mob === 'sprite' || camp.mob === 'wisp';
    const capColor = camp.mob === 'wisp' ? '#c8ecff' : camp.mob === 'sprite' ? '#6fe3c1' : '#b5482f';
    // an old stump, mossed, its roots still gripping
    parts.soft.push(stand(paint(taper(rough(new THREE.CylinderGeometry(0.75, 0.95, 0.9, 8, 2).translate(0, 0.45, 0), 0.06, seed), 0.9, 0.1), BARK, 0.9), 0, 0, 0, 0.1));
    parts.soft.push(stand(paint(lump(0.6, seed + 1, 0.4).translate(0, 0.78, 0), '#5f8f3c', 1.05), 0.05, 0, 0, 0));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * 6.283 + r(k) * 0.6 + spin, c = Math.cos(a), s = Math.sin(a);
      const V = (d: number, y: number) => { const x = camp.x + c * d, z = camp.z + s * d; return new THREE.Vector3(x, gy(x, z) + y, z); };
      parts.soft.push(paint(sweep([V(0.6, 0.5), V(1.1, 0.12), V(1.9 + r(k + 5) * 0.6, -0.15)], [0.17, 0.12, 0.04], 5), BARK, 0.8 + r(k + 10) * 0.2));
    }
    // a ring of toadstools round it
    const count = 11;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + r(k + 20) * 0.2, d = 2.7 + (r(k + 32) - 0.5) * 0.3, h = 0.22 + r(k + 44) * 0.3, cap = 0.16 + r(k + 56) * 0.14;
      parts.soft.push(stand(paint(new THREE.CylinderGeometry(cap * 0.28, cap * 0.36, h, 5).translate(0, h / 2, 0), '#e8e0cc'), d, a, 0, 0.02));
      const top = new THREE.SphereGeometry(cap, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1).translate(0, h - 0.02, 0);
      (glowing ? parts.glow : parts.soft).push(stand(paint(top, capColor, glowing ? 1.15 : 0.9 + r(k + 68) * 0.3), d, a, 0, 0.02));
    }
    if (camp.mob === 'treant' || camp.mob === 'spriggan') {
      // thorn canes arching out of the ground
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + r(80 + k) + spin, c = Math.cos(a), s = Math.sin(a), d = 3.6 + r(85 + k);
        const V = (t: number, y: number) => { const x = camp.x + c * d + -s * t, z = camp.z + s * d + c * t; return new THREE.Vector3(x, gy(x, z) + y, z); };
        parts.soft.push(paint(sweep([V(-0.9, -0.1), V(-0.5, 0.8), V(0.2, 1.1), V(0.9, 0.5), V(1.2, -0.1)], [0.06, 0.05, 0.045, 0.035, 0.02], 4), '#4a3526', 0.9 + r(90 + k) * 0.3));
      }
    }
    if (glowing) parts.halo = { y: 0.5, color: capColor, size: 5 };
    snow(1.0, 3.6, 4.0, 90);
  } else if (kind === 'eyrie') {
    // a stack of rock, a nest of sticks on top of it, and what fell out
    let top = 0;
    for (let k = 0; k < 3; k++) {
      const rad = 1.5 - k * 0.3;
      parts.stone.push(stand(paint(boulder(rad, seed + k, 0.7).translate((r(k) - 0.5) * 0.3, top + rad * 0.55, (r(k + 5) - 0.5) * 0.3), stone, 0.86 + k * 0.08, k ? undefined : foot), 0, 0, r(k + 10) * 6, 0.25));
      top += rad * 1.05;
    }
    parts.soft.push(stand(paint(new THREE.TorusGeometry(0.72, 0.2, 5, 9).rotateX(Math.PI / 2).translate(0, top + 0.02, 0), BARK, 0.9), 0, 0, 0, 0.25));
    for (let k = 0; k < 9; k++) parts.soft.push(stand(paint(new THREE.CylinderGeometry(0.025, 0.025, 1.1 + r(20 + k) * 0.5, 4).rotateZ(Math.PI / 2 + (r(30 + k) - 0.5) * 0.5).rotateY(k * 0.7).translate(0, top + 0.1 + r(40 + k) * 0.15, 0), k % 2 ? WOOD : BARK, 0.9), 0, 0, 0, 0.25));
    for (let k = 0; k < 2; k++) parts.soft.push(stand(paint(new THREE.SphereGeometry(0.15, 6, 5).scale(1, 1.3, 1).translate(k * 0.3 - 0.15, top + 0.18, 0.05), '#e9e4d2'), 0, 0, 0, 0.25));
    for (let k = 0; k < 4; k++) parts.stone.push(stand(paint(boulder(0.4 + r(50 + k) * 0.3, seed + 50 + k, 0.7).translate(0, 0.15, 0), stone, 0.86, foot), 2.3 + r(54 + k) * 1.5, k * 1.6 + 0.4, r(58 + k) * 6, 0.12));
    bones(8, 1.8, 4.8, 200);
    skull(2.6, 2.2);
    snow(1.2, 3.2, 4.4, 90);
  } else {
    // a ring of ice blades leaning out, and the cold light in the middle of it
    const count = 7;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + r(k) * 0.3, h = 1.3 + r(k + 10) * 1.8;
      parts.stone.push(stand(paint(shard(0.5 + r(k + 20) * 0.25, h, seed + k).rotateZ(-0.3 - r(k + 30) * 0.25), '#cfeaff', 1.1), 2.5 + r(k + 40) * 0.5, a, -(a + spin), 0.2));
    }
    for (let k = 0; k < 3; k++) parts.glow.push(stand(paint(shard(0.22, 0.6 + k * 0.25, seed + 50 + k).rotateZ((k - 1) * 0.3), '#bfe6ff', 1.25), 0.25, k * 2.1, 0, 0.05));
    parts.soft.push(stand(paint(drift(2.2, seed + 60).scale(1, 0.5, 1), '#f4f8ff'), 0, 0, 0, 0.03));
    parts.halo = { y: 0.7, color: '#9fd4ff', size: 5 };
    bones(3, 1, 3, 200);
  }
  return parts;
}

/** A spider's web: spokes from the middle and sagging threads between them, in a square to stretch between two trunks. */
function webTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const spokes = 11;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.52;
    const rad = Math.hypot(u, v), ang = Math.atan2(v, u);
    const t = ((ang / (Math.PI * 2)) * spokes + spokes) % 1;
    // a thread across two spokes sags toward the middle
    const ring = (rad * (1 + 0.16 * Math.sin(t * Math.PI))) * 13;
    const onRing = Math.abs(ring - Math.round(ring)) / 13 < 0.006 && rad > 0.03;
    const onSpoke = Math.min(t, 1 - t) / spokes * Math.PI * 2 * rad < 0.006;
    const a = onRing || onSpoke ? 235 : 14;
    data.set([255, 255, 255, a], (y * size + x) * 4);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Every camp's lair, built as the camera comes to it. */
export class Lairs {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  /** how many have been built so far */
  built = 0;
  private slots: (THREE.Group | null)[];
  private stone = surfaceMaterial('stone', '#ffffff', true);
  private soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private fire = fireMaterial(this.time);
  private web?: THREE.MeshBasicMaterial;
  private soot?: THREE.Texture;
  private pool?: THREE.MeshBasicMaterial;
  /** 0 by day, 1 when it is fully dark: how strongly a fire lights the ground round it */
  readonly night = { value: 0 };

  constructor(private geo: Geo, readonly camps: Camp[]) {
    this.group.name = 'lairs';
    this.slots = camps.map(() => null);
  }

  /** Builds the lair of camp `n` now, whether or not the camera is near. */
  build(n: number): THREE.Group {
    const have = this.slots[n];
    if (have) return have;
    const camp = this.camps[n], parts = lairParts(this.geo, camp, n);
    const lair = new THREE.Group();
    lair.name = `lair ${lairKind(camp.mob)}`;
    lair.userData.camp = n;
    const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string, shadows: boolean) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false)!;
      for (const g of list) g.dispose();
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === this.stone) merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadows;
      lair.add(mesh);
    };
    add(parts.stone, this.stone, 'lair stone', true);
    add(parts.soft, this.soft, 'lair soft', true);
    add(parts.glow, this.glow, 'lair glow', false);
    add(parts.fire, this.fire, 'lair fire', false);
    if (parts.web.length) {
      this.web ??= new THREE.MeshBasicMaterial({ map: webTexture(), color: '#f1f4f6', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      add(parts.web, this.web, 'lair web', false);
    }
    if (parts.halo) {
      this.soot ??= spot();
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.soot, color: parts.halo.color, opacity: 0.45, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.name = 'lair halo';
      halo.position.set(camp.x, groundY(this.geo, camp.x, camp.z) + parts.halo.y, camp.z);
      halo.scale.setScalar(parts.halo.size);
      lair.add(halo);
      // and after dark its light lies on the ground round it
      const reach = parts.halo.size * 1.25;
      const g = new THREE.PlaneGeometry(reach * 2, reach * 2, 4, 4).rotateX(-Math.PI / 2).translate(camp.x, 0, camp.z);
      const p = g.attributes.position, tint = new THREE.Color(parts.halo.color), col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        p.setY(i, groundY(this.geo, p.getX(i), p.getZ(i)) + 0.1);
        tint.toArray(col, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!this.pool) {
        const night = this.night;
        this.pool = new THREE.MeshBasicMaterial({
          map: this.soot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        this.pool.onBeforeCompile = (sh) => {
          sh.uniforms.night = night;
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
              uniform float night;`)
            // light added to the ground thins with the haze instead of taking its colour
            .replace('#include <fog_fragment>', `gl_FragColor.rgb *= night * 0.6;
              #ifdef USE_FOG
                gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
              #endif`);
        };
        this.pool.customProgramCacheKey = () => 'lair-pool';
      }
      const pool = new THREE.Mesh(g, this.pool);
      pool.name = 'lair pool';
      pool.renderOrder = 1;
      lair.add(pool);
    }
    this.slots[n] = lair;
    this.built++;
    this.group.add(lair);
    return lair;
  }

  /** Shows the lairs near the camera, and builds at most one more that has come into range. */
  update(x: number, z: number, t: number, night = 0) {
    this.time.value = t;
    this.night.value = night;
    let next = -1, nearest = LAIR_BUILD * LAIR_BUILD;
    for (let n = 0; n < this.camps.length; n++) {
      const c = this.camps[n], d2 = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z);
      const lair = this.slots[n];
      if (lair) lair.visible = d2 < LAIR_SEEN * LAIR_SEEN;
      else if (d2 < nearest) { nearest = d2; next = n; }
    }
    if (next >= 0) this.build(next);
  }
}
