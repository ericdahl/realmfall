/**
 * The way into each dungeon, seen from outside. A passage of great stones runs back into a mound
 * that rises out of the ground it stands on, with a kerb at its foot, an avenue of standing stones
 * before it and fires either side. Each kind of dungeon builds the same plan from its own stuff:
 * a turfed barrow over the crypt, a root-bound hollow over the grove, a mouth of blue ice under a
 * snowdrift, and iron-bound black masonry in a heap of cinders over the vault.
 *
 * Nothing here can be walked into: the door itself is the same spot it always was.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Theme } from '../game/dungeon';
import type { Geo } from '../game/geo';
import { vnoise } from '../game/noise';
import { hash2 } from '../game/rng';
import { flame } from './nightLights';
import { crag, rough, sweep, taper } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundColor, groundY } from './terrain';

/** A door: where it is and which way it faces (out, toward whoever walks up to it). */
export interface Door { x: number; z: number; facing: number }
export interface DoorLook { door: string; mound: string; glow: string; light: string }

/** The mound: how far behind the door its middle lies, how wide it is and how high. */
export const MOUND = { back: 7.5, radius: 8.5, height: 5.2 };
/** The passage: half its width, its height, and how far in it runs before the dark. */
export const PASSAGE = { half: 1.5, height: 3.2, depth: 4.8 };

/** Where a point lies by a door: `u` metres out in front of it, `v` to its side. */
export function doorFrame(d: Door, x: number, z: number) {
  const dx = x - d.x, dz = z - d.z, cs = Math.cos(d.facing), sn = Math.sin(d.facing);
  return { u: dx * cs + dz * sn, v: -dx * sn + dz * cs };
}

/** True on a door's mound, in its passage and along its avenue: no tree, rock or log belongs there. */
export function doorClears(d: Door, x: number, z: number) {
  if (Math.abs(x - d.x) > 32 || Math.abs(z - d.z) > 32) return false;
  const { u, v } = doorFrame(d, x, z);
  return Math.hypot(u + MOUND.back, v) < MOUND.radius + 3 || (u > -2 && u < 15 && Math.abs(v) < 8.5);
}

/** True where grass would come up through stone or turf: on the mound and the passage floor. */
export function doorPaved(d: Door, x: number, z: number) {
  if (Math.abs(x - d.x) > 24 || Math.abs(z - d.z) > 24) return false;
  const { u, v } = doorFrame(d, x, z);
  return Math.hypot(u + MOUND.back, v) < MOUND.radius + 0.6 || (u > -PASSAGE.depth - 1 && u < 2.4 && Math.abs(v) < PASSAGE.half + 1.4);
}

/** How high the mound stands over the ground at a point in the door's frame; nothing in the passage. */
export function moundHeight(u: number, v: number, seed = 0) {
  if (u > -PASSAGE.depth - 0.4 && Math.abs(v) < PASSAGE.half + 0.5) return 0;
  const q = Math.hypot(u + MOUND.back, v) / MOUND.radius;
  if (q >= 1) return 0;
  const dome = 1 - Math.pow(q, 2.2);
  // no barrow is a perfect bowl: one shoulder slumps, and the turf is lumpy
  const lump = (vnoise(u / 3.1 + seed, v / 3.1, 77) - 0.5) * 1.1 + (vnoise(u / 1.3, v / 1.3 + seed, 78) - 0.5) * 0.35;
  return Math.max(0, MOUND.height * dome + lump * Math.min(1, dome * 2.2));
}

const tmp = new THREE.Color(), tmp2 = new THREE.Color();

/** Readies a shape to merge: its own corners, no UVs, one colour, and `foot` creeping up from the ground. */
export function paint(g: THREE.BufferGeometry, colour: THREE.ColorRepresentation, shade = 1, foot?: { colour: string; reach: number }) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  if (!out.attributes.normal) out.computeVertexNormals();
  const p = out.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    tmp.set(colour).multiplyScalar(shade);
    if (foot) {
      // moss, soot or rime climbs unevenly
      const up = p.getY(i) / foot.reach + (hash2(Math.round(p.getX(i) * 9), Math.round(p.getZ(i) * 9), 5) - 0.5) * 0.5;
      tmp.lerp(tmp2.set(foot.colour), Math.max(0, Math.min(1, 1 - up)) * 0.85);
    }
    tmp.toArray(c, i * 3);
  }
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

/** Darkens whatever lies back inside the passage, as daylight fails down a tunnel. */
function benight(g: THREE.BufferGeometry) {
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), inside = Math.abs(p.getZ(i)) < PASSAGE.half + 0.25 && p.getY(i) < PASSAGE.height + 0.32;
    if (!inside) continue;
    const t = Math.min(1, Math.max(0, (0.6 - u) / 3.6));
    const k = 1 - 0.93 * t * t * (3 - 2 * t);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** A standing stone, `w` by `d` at the foot and `h` high: undressed, narrowing, never quite upright. */
function menhir(w: number, h: number, d: number, seed: number, by = 0.4) {
  return taper(rough(new THREE.BoxGeometry(w, h, d, 2, 4, 2).translate(0, h / 2, 0), Math.min(w, d) * 0.13, seed), h, by, 1.7);
}
/** A block a mason squared, with only its arrises knocked off. */
function ashlar(w: number, h: number, d: number, seed: number) {
  return rough(new THREE.BoxGeometry(w, h, d, 1, 1, 1).translate(0, h / 2, 0), 0.035, seed);
}
/** A splinter of ice: a blade that comes to a point. */
export function shard(w: number, h: number, seed: number) {
  return taper(rough(new THREE.CylinderGeometry(w / 2, w / 2, h, 5, 3).translate(0, h / 2, 0), w * 0.1, seed), h, 0.93, 1.25);
}
/** A lump: a kerbstone, a clinker, a clod of snow, a pad of moss. */
/** Loose stones from this size up are cleaved (80 triangles); smaller ones are twenty-sided. */
export const LUMP_CLEFT = 0.45;
export function lump(r: number, seed: number, squash = 0.7) {
  // a stone big enough to show its faces is cleaved; a pebble is a pebble, and a low heap has no faces to show
  if (r >= LUMP_CLEFT && squash >= 0.35) return crag(r, seed, squash, 1).translate(0, r * squash * 0.55, 0);
  return rough(new THREE.IcosahedronGeometry(r, 0).scale(1, squash, 1).translate(0, r * squash * 0.55, 0), r * 0.22, seed);
}

/** A drift: a low smooth hump of snow. */
export function drift(r: number, seed: number) {
  return rough(new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.34, 0.8), r * 0.08, seed);
}

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[]; fire: THREE.BufferGeometry[]; halos: { x: number; y: number; z: number; color: string; size: number }[] }

/** What each kind of dungeon builds its door from. */
const STUFF: Record<Theme, { stone: string; foot: string; reach: number; earth: number; lit: number }> = {
  // grey sarsen, mossed at the foot, under turf
  crypt: { stone: '#f1ede2', foot: '#93a05c', reach: 1.1, earth: 0.3, lit: 1.5 },
  // dark, wet stone and living wood under moss
  grove: { stone: '#c9c5a8', foot: '#6f9446', reach: 2.2, earth: 0.55, lit: 1.6 },
  // blue ice under drifted snow
  ice: { stone: '#cfeaff', foot: '#ffffff', reach: 0.9, earth: 0.75, lit: 1.5 },
  // black masonry, sooted, in a heap of cinders
  cinder: { stone: '#a3939d', foot: '#4a3d42', reach: 1.6, earth: 0.85, lit: 1.7 },
};

/** Builds one door's parts, in place in the world. */
function door(geo: Geo, d: Door, theme: Theme, look: DoorLook, n: number): Parts {
  const parts: Parts = { stone: [], soft: [], glow: [], fire: [], halos: [] };
  const stuff = STUFF[theme], seed = 300 + n * 37;
  const cs = Math.cos(d.facing), sn = Math.sin(d.facing);
  const P = (u: number, v: number) => ({ x: d.x + u * cs - v * sn, z: d.z + u * sn + v * cs });
  const y0 = groundY(geo, d.x, d.z);
  const foot = { colour: stuff.foot, reach: stuff.reach };
  /** A shape made about its own foot, stood on the ground `u` out and `v` across. */
  const stand = (g: THREE.BufferGeometry, u: number, v: number, turn = 0, sink = 0.15) => {
    const p = P(u, v);
    return g.rotateY(-d.facing + turn).translate(p.x, groundY(geo, p.x, p.z) - sink, p.z);
  };
  /** A shape made in the door's own frame (x out, z across, y up from the sill), moved into the world. */
  const fix = (g: THREE.BufferGeometry) => g.rotateY(-d.facing).translate(d.x, y0, d.z);
  const lean = (g: THREE.BufferGeometry, x: number, z: number) => g.rotateX(x).rotateZ(z);
  const r = (k: number) => hash2(n * 13 + 1, k, 9173);
  const half = PASSAGE.half, high = PASSAGE.height;

  // --- the porch: jambs, a lintel, the passage walls and their capstones -------------------
  const squared = theme === 'cinder', icy = theme === 'ice', wooden = theme === 'grove';
  const upright = (w: number, h: number, dd: number, k: number) => (squared ? ashlar(w, h, dd, seed + k) : menhir(w, h, dd, seed + k, 0.14));
  for (const side of [-1, 1]) {
    // the jambs stand proud of the walls, and lean a hand's breadth toward each other
    const jamb = paint(lean(upright(1.5, high + 0.3, 1.35, side + 2), side * (squared ? 0 : 0.03), 0), stuff.stone, 1.04, foot);
    jamb.translate(0.1, -0.2, side * (half + 0.66));
    parts.stone.push(fix(benight(jamb)));
    // behind them the passage wall: three great slabs a side, each a little lower than the last
    for (let k = 0; k < 3; k++) {
      const slab = paint(upright(1.75, high + 0.35 - k * 0.12, 1.1, 10 + k * 2 + side), stuff.stone, 0.9 - k * 0.04, foot);
      slab.translate(-1.45 - k * 1.55, -0.2, side * (half + 0.5 + r(k + side * 5) * 0.1));
      parts.stone.push(fix(benight(slab)));
    }
    if (squared) {
      // iron bands where the courses meet
      for (const y of [1.25, 2.6]) parts.soft.push(fix(paint(new THREE.BoxGeometry(1.62, 0.16, 1.47).translate(0.1, y, side * (half + 0.62)), '#2a2528')));
    }
  }
  // the lintel: one stone to span the door, thicker at one end
  const lintel = squared
    ? ashlar(1.7, 1.05, half * 2 + 3.9, seed + 40)
    : rough(new THREE.BoxGeometry(1.75, 1.05, half * 2 + 3.7, 2, 1, 5).translate(0, 0.525, 0), 0.16, seed + 40);
  parts.stone.push(fix(benight(paint(lintel.rotateX(squared ? 0 : 0.03).translate(0.05, high, 0), stuff.stone, 1.1))));
  if (squared) parts.stone.push(fix(paint(ashlar(2.0, 0.34, half * 2 + 4.4, seed + 41).translate(0.05, high + 1.05, 0), stuff.stone, 0.92)));
  // capstones roof the passage back into the mound
  for (let k = 0; k < 3; k++) {
    const cap = rough(new THREE.BoxGeometry(1.8, 0.7, half * 2 + 2.9 - k * 0.3, 2, 1, 3).translate(0, 0.35, 0), squared ? 0.04 : 0.14, seed + 50 + k);
    parts.stone.push(fix(benight(paint(cap.rotateY((r(60 + k) - 0.5) * 0.14).translate(-1.75 - k * 1.5, high + 0.12 - k * 0.1, 0), stuff.stone, 0.95 - k * 0.05))));
  }
  // a sill and a worn floor going in
  const floor = new THREE.BoxGeometry(PASSAGE.depth + 2.2, 0.3, half * 2 + 0.3, 6, 1, 2).translate((2.2 - PASSAGE.depth) / 2, -0.06, 0);
  parts.stone.push(fix(benight(paint(rough(floor, 0.05, seed + 70), stuff.stone, 0.78))));
  // what is down there: black, and its own light coming up the stair
  const back = new THREE.PlaneGeometry(half * 2 + 0.4, high + 0.3, 1, 6).rotateY(Math.PI / 2).translate(-PASSAGE.depth + 0.25, (high + 0.3) / 2, 0).toNonIndexed();
  back.deleteAttribute('uv');
  const bc = new Float32Array(back.attributes.position.count * 3);
  for (let i = 0; i < back.attributes.position.count; i++) {
    const up = back.attributes.position.getY(i) / high;
    tmp.set(look.light).multiplyScalar(0.3 * Math.pow(Math.max(0, 1 - up * 2.1), 2)).add(tmp2.set('#030202'));
    tmp.toArray(bc, i * 3);
  }
  back.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  parts.glow.push(fix(back));
  // the first steps down, lit from below
  for (let k = 0; k < 3; k++) {
    const step = new THREE.BoxGeometry(0.5, 0.12, half * 2 - 0.2).translate(-PASSAGE.depth + 0.6 + k * 0.5, 0.14 + k * 0.02, 0);
    parts.glow.push(fix(paint(step, look.light, 0.2 - k * 0.06)));
  }
  const deep = P(-PASSAGE.depth + 1.2, 0);
  parts.halos.push({ x: deep.x, y: y0 + 1.1, z: deep.z, color: look.light, size: 4.5 });

  // --- the mound -------------------------------------------------------------------------
  // the grid's lines fall inside the passage walls, so the turf never shows in the passage
  const STEP = 0.8, NV = 2 * Math.ceil((MOUND.radius + STEP) / STEP), NU = NV + 1;
  const U0 = -MOUND.back - MOUND.radius - STEP, V0 = (-NV / 2) * STEP;
  const pos: number[] = [], col: number[] = [], idx: number[] = [], ups: number[] = [];
  const earth = new THREE.Color();
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
    const u = U0 + i * STEP, v = V0 + j * STEP, p = P(u, v);
    const up = moundHeight(u, v, n * 3.7), gy = groundY(geo, p.x, p.z);
    // the rim dives under the turf it grew from
    pos.push(p.x, gy + (up > 0 ? up : -0.4), p.z);
    ups.push(up);
    groundColor(geo, p.x, p.z, geo.height(p.x, p.z), 0, earth);
    const bare = Math.min(1, up / 1.4) * stuff.earth * (0.75 + 0.5 * vnoise(u / 2.3, v / 2.3, 81 + n));
    earth.lerp(tmp.set(look.mound), bare).multiplyScalar(0.9 + 0.2 * vnoise(u / 0.9, v / 0.9, 82));
    col.push(earth.r, earth.g, earth.b);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, e = c + 1;
    // nothing to draw where all four corners are under the ground
    if (ups[a] + ups[b] + ups[c] + ups[e] <= 0) continue;
    idx.push(a, b, c, b, e, c);
  }
  const mound = new THREE.BufferGeometry();
  mound.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mound.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  mound.setIndex(idx);
  mound.computeVertexNormals();
  const turf = mound.toNonIndexed();
  mound.dispose();
  parts.soft.push(turf);

  // --- the kerb: stones set round the mound's foot, but for the porch -------------------
  const KERB = Math.round((MOUND.radius * 2 * Math.PI) / 1.55);
  for (let k = 0; k < KERB; k++) {
    const a = (k / KERB) * Math.PI * 2 + r(100 + k) * 0.08;
    const u = -MOUND.back + Math.cos(a) * (MOUND.radius + 0.15), v = Math.sin(a) * (MOUND.radius + 0.15);
    if (u > -3.6) continue;
    const size = 0.5 + r(130 + k) * 0.38;
    const g = icy ? shard(size * 1.1, size * (1.6 + r(160 + k) * 1.8), seed + 200 + k) : lump(size, seed + 200 + k, squared ? 0.6 : 0.8);
    parts.stone.push(stand(paint(g, squared ? '#6a5c63' : stuff.stone, 0.82 + r(190 + k) * 0.3, foot), u, v, a * 3));
  }

  // --- the façade: the kerb rises toward the door, its stones taller the nearer they stand ---
  [3.75, 5.0, 6.2, 7.3].forEach((av, k) => {
    for (const side of [-1, 1]) {
      const h = 3.5 - k * 0.72 + (r(220 + k + side) - 0.5) * 0.4, w = 1.25 - k * 0.1;
      const g = squared ? ashlar(w, h * 0.92, w * 0.85, seed + 230 + k + side) : icy ? shard(w * 1.15, h * 1.25, seed + 230 + k + side) : menhir(w, h, 0.8, seed + 230 + k + side, 0.3);
      lean(g, (r(240 + k + side) - 0.5) * 0.1, -side * 0.03 * k);
      parts.stone.push(stand(paint(g, stuff.stone, 0.96 - k * 0.03 + r(250 + k + side) * 0.1, foot), 0.45 - MOUND.back + Math.sqrt(MOUND.radius * MOUND.radius - av * av), side * av, -side * 0.2 * (k + 1), 0.3));
    }
  });

  // --- the avenue: stones leading the eye (and the feet) to the door ---------------------
  const avenue: [number, number, number][] = [[4.6, 4.5, 3.1], [8.6, 5.3, 2.5], [12.6, 6.3, 1.7]];
  avenue.forEach(([u, v, h], k) => {
    // the vault's doors open on Highcrown's paved court, where there is room for one pair only
    if (squared && k > 0) return;
    for (const side of [-1, 1]) {
      const hh = h * (0.85 + r(300 + k + side) * 0.35);
      if (wooden && k === 1) {
        // a stump among the stones
        const stump = rough(new THREE.CylinderGeometry(0.5, 0.72, 1.1, 8, 2).translate(0, 0.55, 0), 0.07, seed + 310 + side);
        parts.soft.push(stand(paint(stump, '#5d4630', 0.95, { colour: '#3f5c2a', reach: 0.8 }), u, side * v, k));
        continue;
      }
      const g = squared
        ? taper(rough(new THREE.BoxGeometry(0.95, hh * 1.25, 0.95, 1, 4, 1).translate(0, hh * 0.625, 0), 0.04, seed + 320 + k + side), hh * 1.25, k === 2 ? 0.1 : 0.42, 3)
        : icy ? shard(1.0, hh * 1.3, seed + 320 + k + side) : menhir(1.05 - k * 0.1, hh, 0.75, seed + 320 + k + side, 0.45);
      lean(g, (r(330 + k + side) - 0.5) * 0.16, (r(340 + k + side) - 0.5) * 0.16);
      parts.stone.push(stand(paint(g, stuff.stone, 0.9 + r(350 + k + side) * 0.18, foot), u, side * v, r(360 + k + side) * 3, 0.3));
    }
  });
  // flags trodden into the ground between them
  for (let k = 0; k < (squared ? 0 : 9); k++) {
    const u = 2.3 + k * 1.25 + r(400 + k) * 0.4, v = (r(410 + k) - 0.5) * 2.4;
    const flag = rough(new THREE.BoxGeometry(1.0 + r(420 + k) * 0.6, 0.16, 0.85 + r(430 + k) * 0.5, 2, 1, 2).translate(0, 0.08, 0), 0.06, seed + 440 + k);
    parts.stone.push(stand(paint(flag, stuff.stone, 0.72 + r(450 + k) * 0.12, { colour: stuff.foot, reach: 0.12 }), u, v, r(460 + k) * 3, 0.07));
  }

  // --- fires either side of the door ------------------------------------------------------
  for (const side of [-1, 1]) {
    const p = P(1.9, side * 3.05), gy = groundY(geo, p.x, p.z);
    const iron = '#2f2a2c';
    const stem = squared || wooden ? new THREE.CylinderGeometry(0.11, 0.2, 1.25, 6).translate(0, 0.62, 0) : menhir(0.55, 1.15, 0.55, seed + 500 + side, 0.25);
    (squared || wooden ? parts.soft : parts.stone).push(stand(paint(stem, squared || wooden ? iron : stuff.stone, 0.9, squared || wooden ? undefined : foot), 1.9, side * 3.05, side));
    const bowl = new THREE.LatheGeometry([[0.12, 0], [0.52, 0.2], [0.6, 0.42], [0.5, 0.42], [0.1, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 9).translate(p.x, gy + 1.0, p.z);
    parts.soft.push(paint(bowl, iron, 1.1));
    parts.glow.push(paint(new THREE.CylinderGeometry(0.47, 0.47, 0.05, 9).translate(p.x, gy + 1.4, p.z), look.light, 0.9));
    parts.fire.push(...flame(p.x, gy + 1.38, p.z, 1.15, look.light));
    parts.halos.push({ x: p.x, y: gy + 1.9, z: p.z, color: look.light, size: 3.4 });
  }

  // --- and what only this kind of place has ----------------------------------------------
  if (theme === 'crypt') {
    // marks cut in the lintel, that have not quite gone out
    for (let k = 0; k < 7; k++) {
      const z = (k - 3) * 0.62, tall = k % 2 ? 0.34 : 0.2;
      parts.glow.push(fix(paint(new THREE.BoxGeometry(0.14, tall, 0.08).translate(1.0, high + 0.55, z), look.glow, 0.6)));
      if (k % 3 === 0) parts.glow.push(fix(paint(new THREE.BoxGeometry(0.14, 0.08, 0.26).translate(1.0, high + 0.55, z), look.glow, 0.6)));
    }
    // a skull-stone niche either side would be too much; the barrow keeps one small cairn
    for (let k = 0; k < 5; k++) parts.stone.push(stand(paint(lump(0.34 - k * 0.04, seed + 600 + k, 0.75), stuff.stone, 0.9), 3.1 + (k % 2) * 0.12, -4.9 + (k % 3) * 0.1, k, -k * 0.24));
  } else if (theme === 'grove') {
    // roots have taken the porch: two rise over the lintel and meet, others crawl out over the court
    for (const side of [-1, 1]) {
      const path = [[0.95, -0.2, side * 3.0], [0.9, 1.4, side * 2.65], [0.75, 3.0, side * 2.45], [0.55, 4.45, side * 1.6], [0.5, 4.85, side * 0.3], [0.45, 4.6, -side * 1.1]]
        .map(([x, y, z]) => new THREE.Vector3(x, y, z));
      parts.soft.push(fix(paint(sweep(path, [0.42, 0.36, 0.3, 0.24, 0.17, 0.08], 6), '#5a4530', 1, { colour: '#3f5c2a', reach: 1.4 })));
      for (let k = 0; k < 3; k++) {
        const a = side * (0.5 + k * 0.55), len = 4.5 - k * 0.7;
        const root = [0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(0.9 + Math.cos(a) * len * t, 0.32 * (1 - t) * (1 - t) + 0.05 + 0.12 * Math.sin(t * 7 + k), side * 2.9 + Math.sin(a) * len * t));
        parts.soft.push(fix(paint(sweep(root, [0.3, 0.2, 0.13, 0.05], 5), '#56422e', 0.95)));
      }
    }
    // moss on the lintel and capstones, and leaves over all
    for (let k = 0; k < 9; k++) {
      const z = (r(700 + k) - 0.5) * 6.4, x = 0.3 - r(710 + k) * 3.6;
      parts.soft.push(fix(paint(lump(0.5 + r(720 + k) * 0.45, seed + 730 + k, 0.5).translate(x, high + 0.95 - Math.max(0, -x - 1) * 0.07, z), k % 3 ? '#4f7a2e' : '#6f9a3a', 0.85 + r(740 + k) * 0.3)));
    }
    // caps that glow in the lee of the stones
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1, u = 0.9 + r(750 + k) * 9, v = side * (2.4 + r(760 + k) * 4.2), s = 0.1 + r(770 + k) * 0.13;
      const p = P(u, v), gy = groundY(geo, p.x, p.z);
      parts.soft.push(paint(new THREE.CylinderGeometry(s * 0.22, s * 0.3, s * 2.2, 5).translate(p.x, gy + s * 1.1, p.z), '#d8d2bc'));
      parts.glow.push(paint(new THREE.ConeGeometry(s * 1.25, s * 0.9, 7).translate(p.x, gy + s * 2.5, p.z), look.glow, 0.8));
      if (k % 5 === 0) parts.halos.push({ x: p.x, y: gy + 0.5, z: p.z, color: look.glow, size: 1.6 });
    }
  } else if (theme === 'ice') {
    // icicles under the lintel, longest in the middle
    for (let k = 0; k < 11; k++) {
      const z = (k - 5) * 0.31 + (r(800 + k) - 0.5) * 0.1, len = 0.35 + (1 - Math.abs(k - 5) / 6) * 0.75 * (0.6 + r(810 + k) * 0.6);
      parts.stone.push(fix(paint(new THREE.ConeGeometry(0.09, len, 5).rotateX(Math.PI).translate(0.55 + r(820 + k) * 0.5, high - len / 2 + 0.04, z), '#e6f5ff', 1.1)));
    }
    // drifts against everything, and clear blue crystal growing out of the porch
    for (let k = 0; k < 12; k++) {
      const side = k % 2 ? 1 : -1, u = 0.4 + r(830 + k) * 11, v = side * (2.6 + r(840 + k) * 4.6);
      parts.soft.push(stand(paint(drift(0.9 + r(850 + k) * 1.1, seed + 860 + k), '#f4f8fb', 0.97 + r(870 + k) * 0.06), u, v, k, 0.06));
    }
    for (let k = 0; k < 6; k++) {
      const side = k % 2 ? 1 : -1, g = shard(0.34, 1.0 + r(880 + k) * 1.3, seed + 890 + k);
      lean(g, (r(900 + k) - 0.5) * 0.9, side * (0.25 + r(910 + k) * 0.5));
      const p = P(1.0 + r(920 + k) * 0.5, side * (2.35 + (k >> 1) * 0.42));
      parts.glow.push(paint(g, look.glow, 0.72).translate(p.x, groundY(geo, p.x, p.z) - 0.1, p.z));
    }
    // snow lying on the lintel and the capstones
    for (let k = 0; k < 7; k++) parts.soft.push(fix(paint(drift(1.0 + r(930 + k) * 0.6, seed + 940 + k).translate(0.1 - (k % 4) * 1.35, high + 1.0 - (k % 4) * 0.08, (r(950 + k) - 0.5) * 5.2), '#f6fafc')));
  } else {
    // a grate of black iron over the mouth's upper third, and chains would be gilding it: bars will do
    for (let k = 0; k < 5; k++) parts.soft.push(fix(paint(new THREE.BoxGeometry(0.09, 1.0, 0.09).translate(0.5, high - 0.5, (k - 2) * 0.6), '#2a2528')));
    parts.soft.push(fix(paint(new THREE.BoxGeometry(0.1, 0.1, half * 2).translate(0.5, high - 1.0, 0), '#2a2528')));
    // clinker spilled down the mound and across the court, some of it still alight
    for (let k = 0; k < 26; k++) {
      const a = r(960 + k) * Math.PI * 2, far = 2 + r(970 + k) * 9;
      const u = k < 10 ? 1 + r(980 + k) * 5 : -MOUND.back + Math.cos(a) * far, v = k < 10 ? (r(990 + k) - 0.5) * 9 : Math.sin(a) * far;
      if (u > -PASSAGE.depth - 1 && u < 2 && Math.abs(v) < half + 1.5) continue;
      const p = P(u, v), up = moundHeight(u, v, n * 3.7), s = 0.16 + r(1000 + k) * 0.3;
      const hot = k % 3 === 0;
      const g = lump(s, seed + 1010 + k, 0.7).translate(p.x, groundY(geo, p.x, p.z) + up - 0.05, p.z);
      (hot ? parts.glow : parts.stone).push(paint(g, hot ? look.glow : '#6a5c63', hot ? 0.55 + r(1020 + k) * 0.4 : 0.8 + r(1030 + k) * 0.3));
      if (hot && k % 2 === 0) parts.halos.push({ x: p.x, y: groundY(geo, p.x, p.z) + up + 0.3, z: p.z, color: look.glow, size: 1.3 });
    }
  }
  return parts;
}

/** The doors' flames lick and sway by this clock. */
export function fireMaterial(time: { value: number }) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 flame; uniform float time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = flame.x * 3.1 + flame.z * 1.7, lift = flame.w - 1.0;
        vec3 off = transformed - flame.xyz;
        off.y *= 0.88 + 0.22 * lift * sin(time * 11.0 + ph);
        off.xz += lift * lift * off.y * 0.22 * vec2(sin(time * 9.0 + ph), cos(time * 7.3 + ph * 1.3));
        transformed = flame.xyz + off;`);
  };
  m.customProgramCacheKey = () => 'door-fire';
  return m;
}

export interface Doorways {
  group: THREE.Group;
  /** soft glows to hang in the air: at each fire, and down each stair */
  halos: Parts['halos'];
  /** the clock the flames move by, in seconds */
  time: { value: number };
}

/** Every dungeon's door, built where it stands. */
export function buildDoorways(geo: Geo, doors: (Door & { theme: Theme })[], looks: Record<Theme, DoorLook>): Doorways {
  const group = new THREE.Group(), time = { value: 0 }, halos: Parts['halos'] = [];
  group.name = 'doorways';
  const stone = surfaceMaterial('stone', '#ffffff', true);
  const soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const fire = fireMaterial(time);
  doors.forEach((d, n) => {
    const parts = door(geo, d, d.theme, looks[d.theme], n);
    const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string, shadows: boolean) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false)!;
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === stone) merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      for (const g of list) g.dispose();
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadows;
      mesh.userData.theme = d.theme;
      group.add(mesh);
    };
    add(parts.stone, stone, 'door stone', true);
    add(parts.soft, soft, 'door earth', true);
    add(parts.glow, glow, 'door glow', false);
    add(parts.fire, fire, 'door fire', false);
    halos.push(...parts.halos);
  });
  return { group, halos, time };
}
