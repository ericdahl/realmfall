/**
 * What stands beside the roads: milestones in each realm's own stone, fingerposts where roads
 * part with the name of the place each arm points to, lanterns down the road from town to gate,
 * posts and rails where a road runs between two waters, and on the war roads a broken cart and
 * the stakes driven in before a keep.
 *
 * `planWayside` decides where everything goes from the roads and the lie of the land alone, so
 * it is the same every time and the tests can ask it. Everything keeps to the shoulder: nothing
 * stands nearer the middle of a road than `SHOULDER`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { watchpost } from '../game/beacon';
import { REALM_DEFS, ROADS, SITES, WATER_Y, siteById, type Geo, type RealmId, type Site } from '../game/geo';
import { hash2 } from '../game/rng';
import { lump, paint } from './doorways';
import { GATE_STYLE } from './gates';
import { rough, taper } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

/** Nothing stands nearer the middle of a road than this: the ruts are 1.05 m out, the worn earth ends at 3.6 m. */
export const SHOULDER = 3.9;
/** Rails run this far out, milestones and fingerposts a little further, lanterns behind the rails. */
const RAIL_ASIDE = 4.1, STONE_ASIDE = 4.6, LAMP_ASIDE = 5.0;
/** Posts of a causeway rail stand this far apart. */
export const RAIL_STEP = 3.4;

export type StandKind = 'milestone' | 'fingerpost' | 'lantern' | 'rail' | 'cart' | 'stakes';
export interface Arm { name: string; dx: number; dz: number }
export interface Stand {
  kind: StandKind;
  x: number; z: number;
  /** the way the road runs past it */
  dx: number; dz: number;
  /** which shoulder: 1 is the right hand going the road's way */
  side: 1 | -1;
  /** whose country it stands in, which sets its make */
  realm: RealmId;
  /** which of `ROADS` it stands on, and how far along */
  road: number; along: number;
  /** a fingerpost's arms */
  arms?: Arm[];
  /** a rail post's next post, if the rail runs on to it */
  next?: { x: number; z: number };
}

interface Way { index: number; from: Site; to: Site; pts: { x: number; z: number }[]; length: number; home: boolean; realm: RealmId }

/** The roads with their ends named: the town road of each realm, then gate to keep and keep to Highcrown. */
export function ways(): Way[] {
  const siteAt = (p: { x: number; z: number }) => SITES.find((s) => s.x === p.x && s.z === p.z) ?? siteById('keepC');
  return ROADS.map((pts, index) => {
    const from = siteAt(pts[0]), to = siteAt(pts[pts.length - 1]);
    let length = 0;
    for (let k = 0; k + 1 < pts.length; k++) length += Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].z - pts[k].z);
    return { index, from, to, pts, length, home: from.kind === 'town', realm: (from.realm < 0 ? to.realm : from.realm) as RealmId };
  });
}

/** A point `s` metres along a road and the way it runs there. */
export function alongWay(way: { pts: { x: number; z: number }[] }, s: number) {
  const pts = way.pts;
  let left = Math.max(0, s);
  for (let k = 0; k + 1 < pts.length; k++) {
    const dx = pts[k + 1].x - pts[k].x, dz = pts[k + 1].z - pts[k].z, len = Math.hypot(dx, dz);
    if (left <= len || k + 2 === pts.length) {
      const f = Math.min(1, left / len);
      return { x: pts[k].x + dx * f, z: pts[k].z + dz * f, dx: dx / len, dz: dz / len };
    }
    left -= len;
  }
  throw new Error('a road of one point');
}

/** How far from the middle of a place its road is left bare: inside is the place's own ground. */
export const clearOf = (s: Site) => (s.kind === 'town' ? 60 : s.kind === 'gate' ? 30 : 44);

/** Where everything beside the roads stands. The same every time: it rolls no dice. */
export function planWayside(geo: Geo): Stand[] {
  const out: Stand[] = [];
  const posts = REALM_DEFS.map((r) => watchpost(r.id));
  const dry = (x: number, z: number) => geo.height(x, z) > WATER_Y + 0.3;
  const free = (x: number, z: number, r: number) =>
    !posts.some((p) => Math.hypot(p.x - x, p.z - z) < r + 4.5) && !out.some((o) => o.kind !== 'rail' && Math.hypot(o.x - x, o.z - z) < r);
  for (const way of ways()) {
    const a0 = clearOf(way.from), a1 = way.length - clearOf(way.to);
    const bends = way.pts.slice(1, -1);
    const put = (kind: StandKind, along: number, side: 1 | -1, aside: number, more: Partial<Stand> = {}, room = 3) => {
      const p = alongWay(way, along);
      // the right hand of someone walking (dx, dz) is (-dz, dx)
      const x = p.x - p.dz * side * aside, z = p.z + p.dx * side * aside;
      if (!dry(x, z) || !free(x, z, room) || bends.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 12)) return false;
      out.push({ kind, x, z, dx: p.dx, dz: p.dz, side, realm: way.realm, road: way.index, along, ...more });
      return true;
    };
    const back = (p: { dx: number; dz: number }) => ({ dx: -p.dx, dz: -p.dz });

    // a fingerpost where the road leaves each place, and where the keep roads come in to Highcrown
    const first = alongWay(way, a0 + 4), last = alongWay(way, a1 - 4);
    put('fingerpost', a0 + 4, 1, STONE_ASIDE, { arms: [{ name: way.to.name, dx: first.dx, dz: first.dz }, { name: way.from.name, ...back(first) }] });
    if (way.to.id === 'keepC') put('fingerpost', a1 - 4, -1, STONE_ASIDE, { arms: [{ name: way.to.name, dx: last.dx, dz: last.dz }, { name: way.from.name, ...back(last) }] });

    // lanterns down the town road, one side then the other
    if (way.home) {
      let side: 1 | -1 = -1;
      for (let s = a0 + 22; s < a1 - 6; s += 34) { put('lantern', s, side, LAMP_ASIDE); side = -side as 1 | -1; }
    }

    // milestones, on the shoulder the last lantern or post left free
    const step = way.home ? 70 : 78;
    for (let s = a0 + step * 0.62, k = 0; s < a1 - 20; s += step, k++) put('milestone', s, k % 2 ? 1 : -1, STONE_ASIDE);

    // the war roads: a cart that went no further, and stakes before the keep at each end
    if (!way.home) {
      put('cart', way.length * (0.42 + 0.16 * hash2(way.index, 7, 911)), way.index % 2 ? 1 : -1, 6.6);
      for (const [site, s] of [[way.from, a0 + 9], [way.to, a1 - 9]] as const) {
        if (site.kind !== 'keep') continue;
        for (const side of [1, -1] as const) for (let k = 0; k < 3; k++) put('stakes', s, side, 5.4 + k * 2.6, {}, 1.2);
      }
    }

    // posts and rails wherever water lies close on that side
    for (const side of [1, -1] as const) {
      let prev: Stand | null = null;
      for (let s = a0; s <= a1; s += RAIL_STEP) {
        const p = alongWay(way, s);
        const wet = geo.height(p.x - p.dz * side * 10, p.z + p.dx * side * 10) < WATER_Y - 0.05 || geo.height(p.x - p.dz * side * 7, p.z + p.dx * side * 7) < WATER_Y - 0.05;
        const x = p.x - p.dz * side * RAIL_ASIDE, z = p.z + p.dx * side * RAIL_ASIDE;
        if (!wet || !dry(x, z)) { prev = null; continue; }
        const post: Stand = { kind: 'rail', x, z, dx: p.dx, dz: p.dz, side, realm: way.realm, road: way.index, along: s };
        if (prev) prev.next = { x, z };
        out.push(post);
        prev = post;
      }
    }
  }
  // a rail one post long is a stump in the grass
  return out.filter((s, i) => s.kind !== 'rail' || s.next || out.some((o, j) => j !== i && o.kind === 'rail' && o.next && o.next.x === s.x && o.next.z === s.z));
}

const WOOD = '#8a6c48', OLD_WOOD = '#6e5a44', DARK_WOOD = '#4c3a2a';
/** Every name a fingerpost can carry, in the order of their rows in the painted sheet. */
const NAMES = SITES.map((s) => s.name);

let sheet: THREE.Texture | null = null;
/** One painted board for every name, each on its own row: carved letters, dark in weathered wood. */
function nameSheet(): THREE.Texture | null {
  if (sheet || typeof document === 'undefined') return sheet;
  const W = 512, ROW = 96;
  const c = document.createElement('canvas');
  c.width = W; c.height = ROW * NAMES.length;
  const g = c.getContext('2d')!;
  let seed = 977;
  const rand = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  NAMES.forEach((name, row) => {
    const y = row * ROW;
    g.fillStyle = '#b89a6c';
    g.fillRect(0, y, W, ROW);
    // grain along the board
    for (let k = 0; k < 60; k++) {
      g.fillStyle = `rgba(${rand() < 0.5 ? '70,48,24' : '236,214,170'},${0.05 + rand() * 0.1})`;
      g.fillRect(0, y + rand() * ROW, W, 1 + rand() * 2);
    }
    g.font = '600 60px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const wide = Math.min(W - 40, g.measureText(name).width);
    // cut letters: a light lower lip, then the dark of the cut
    g.fillStyle = 'rgba(250,236,200,0.55)';
    g.fillText(name, W / 2 + 1, y + ROW / 2 + 3, wide);
    g.fillStyle = '#2c1c10';
    g.fillText(name, W / 2, y + ROW / 2 + 1, wide);
  });
  sheet = new THREE.CanvasTexture(c);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 8;
  return sheet;
}

/** A fingerboard along +x from the post, pointed at its far end, its name readable from both faces. */
function fingerboard(name: string, length = 2.2, tall = 0.4) {
  const row = Math.max(0, NAMES.indexOf(name)), v0 = 1 - (row + 1) / NAMES.length, v1 = 1 - row / NAMES.length;
  const x0 = -0.25, x1 = x0 + length, tip = x1 + 0.26, t = 0.035;
  const pos: number[] = [], uv: number[] = [];
  const face = (z: number, flip: boolean) => {
    const pts: [number, number][] = [[x0, 0], [x1, 0], [tip, tall / 2], [x1, tall], [x0, tall]];
    const at = ([x, y]: [number, number]) => {
      pos.push(x, y, z);
      const u = (x - x0) / (x1 - x0);
      uv.push(flip ? 1 - u : u, v0 + (y / tall) * (v1 - v0));
    };
    for (let k = 1; k + 1 < pts.length; k++) { const tri = flip ? [pts[0], pts[k + 1], pts[k]] : [pts[0], pts[k], pts[k + 1]]; tri.forEach(at); }
  };
  face(t, false);
  face(-t, true);
  // the edge: a strip of plain wood from the margin of the row
  const rim: [number, number][] = [[x0, 0], [x1, 0], [tip, tall / 2], [x1, tall], [x0, tall], [x0, 0]];
  for (let k = 0; k + 1 < rim.length; k++) {
    const [ax, ay] = rim[k], [bx, by] = rim[k + 1];
    pos.push(ax, ay, -t, bx, by, -t, bx, by, t, ax, ay, -t, bx, by, t, ax, ay, t);
    for (let q = 0; q < 6; q++) uv.push(0.01, v0 + 0.04 * (v1 - v0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export const beam = (w: number, h: number, d: number, seed: number) => rough(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), Math.min(w, d) * 0.08, seed);
/** A pole from one point to another. */
export function spar(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 5) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides, 1).rotateX(Math.PI / 2);
  g.lookAt(b.clone().sub(a));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** A cart wheel standing in the xy plane: felloe, hub and six spokes. */
function wheel(r: number) {
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(r, 0.05, 4, 10), new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6).rotateX(Math.PI / 2)];
  for (let k = 0; k < 3; k++) parts.push(new THREE.BoxGeometry(r * 2, 0.045, 0.045).rotateZ((k / 3) * Math.PI));
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false)!;
}

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; boards: THREE.BufferGeometry[] }

/** Builds everything `planWayside` placed except the lanterns, which the towns' own lamp-maker makes. One set of meshes a realm. */
export function buildWayside(geo: Geo, plan: Stand[] = planWayside(geo)): THREE.Group {
  const group = new THREE.Group();
  group.name = 'wayside';
  const parts: Parts[] = REALM_DEFS.map(() => ({ stone: [], soft: [], boards: [] }));
  plan.forEach((s, n) => {
    const P = parts[s.realm], y = groundY(geo, s.x, s.z), seed = 3000 + n * 7;
    const r = (k: number) => hash2(n, k, 5519);
    // local +x runs the road's way, local +z to the road's right hand
    const turn = Math.atan2(-s.dz, s.dx);
    const set = (g: THREE.BufferGeometry, spin = 0, sink = 0.12) => g.rotateY(turn + spin).translate(s.x, y - sink, s.z);
    const stand = set;
    const style = GATE_STYLE[s.realm], foot = { colour: style.foot, reach: 0.5 };
    const mark = new THREE.Color(REALM_DEFS[s.realm].color);

    if (s.kind === 'milestone') {
      // faces the road: local z points away from it on the right shoulder, toward it on the left
      const face = s.side > 0 ? Math.PI : 0;
      // a little over life size, to be read from the saddle
      const stand = (g: THREE.BufferGeometry, spin = 0, sink = 0.12) => set(g.scale(1.35, 1.35, 1.35), spin, sink);
      if (s.realm === 0) {
        // Valmora: a dressed stone with a rounded head and a band of the realm's colour
        P.stone.push(stand(paint(taper(rough(new THREE.BoxGeometry(0.5, 1.05, 0.3, 2, 3, 1).translate(0, 0.525, 0), 0.03, seed), 1.05, 0.35, 5), style.stone, 0.95, foot), face + (r(1) - 0.5) * 0.2));
        P.soft.push(stand(paint(new THREE.BoxGeometry(0.46, 0.1, 0.33).translate(0, 0.72, 0), mark, 0.9), face, 0.12));
      } else if (s.realm === 1) {
        // Eldwyn: an undressed stone, leaning, mossed, with a ring cut in it
        P.stone.push(stand(paint(taper(rough(new THREE.BoxGeometry(0.46, 1.25, 0.34, 2, 4, 2).translate(0, 0.625, 0), 0.07, seed), 1.25, 0.5, 1.6).rotateZ((r(2) - 0.5) * 0.24), style.stone, 0.88, { colour: style.foot, reach: 1.0 }), face + (r(1) - 0.5) * 0.5));
        P.soft.push(stand(paint(lump(0.3, seed + 1, 0.5), '#6f9a4c', 0.95), face, 0.05));
        P.soft.push(stand(paint(new THREE.TorusGeometry(0.1, 0.022, 4, 8).translate(0, 0.78, 0.15), mark, 1.1), face, 0.12));
      } else {
        // Hroth: a slab on end with a notch of the realm's colour, snow on its head and at its foot
        P.stone.push(stand(paint(taper(rough(new THREE.BoxGeometry(0.62, 1.2, 0.24, 2, 3, 1).translate(0, 0.6, 0), 0.05, seed), 1.2, 0.22, 2.2).rotateX((r(2) - 0.5) * 0.2), style.stone, 0.86, { colour: '#ffffff', reach: 0.4 }), face + (r(1) - 0.5) * 0.3));
        P.soft.push(stand(paint(new THREE.BoxGeometry(0.07, 0.5, 0.27).translate(0, 0.6, 0), mark, 0.95), face, 0.12));
        P.soft.push(stand(paint(lump(0.34, seed + 1, 0.42).translate(0, 1.08, 0), '#f4f7fa'), face, 0.12));
        P.soft.push(stand(paint(lump(0.5, seed + 2, 0.3), '#eef2f6'), face, 0.05));
      }
    } else if (s.kind === 'fingerpost') {
      const high = 3.35;
      P.soft.push(stand(paint(taper(beam(0.21, high, 0.21, seed), high, 0.25, 1), s.realm === 1 ? OLD_WOOD : WOOD, 0.9, foot), r(1) * 0.4, 0.3));
      // its cap in the realm's colour, and a kerb of stones holding its foot
      P.soft.push(stand(paint(new THREE.ConeGeometry(0.2, 0.3, 4).rotateY(Math.PI / 4).translate(0, high - 0.15, 0), mark, 0.95), r(1) * 0.4, 0));
      for (let k = 0; k < 4; k++) P.stone.push(stand(paint(lump(0.17 + r(10 + k) * 0.06, seed + k, 0.7).translate(Math.cos(k * 1.7 + r(3)) * 0.28, 0, Math.sin(k * 1.7 + r(3)) * 0.28), style.stone, 0.8 + r(20 + k) * 0.15, foot), 0, 0.06));
      if (s.realm === 2) P.soft.push(stand(paint(lump(0.2, seed + 9, 0.5).translate(0, high - 0.1, 0), '#f4f7fa'), 0, 0));
      (s.arms ?? []).forEach((arm, k) => {
        // each board points where its place lies, one above the other
        const board = fingerboard(arm.name).translate(0, 2.55 - k * 0.5, (k ? -1 : 1) * 0.12).rotateY(Math.atan2(-arm.dz, arm.dx) + (r(30 + k) - 0.5) * 0.12).translate(s.x, y - 0.12, s.z);
        P.boards.push(board);
      });
    } else if (s.kind === 'rail') {
      const lean = (r(1) - 0.5) * 0.1;
      P.soft.push(stand(paint(taper(beam(0.17, 1.3, 0.17, seed).rotateZ(lean), 1.3, 0.12, 1), OLD_WOOD, 0.78 + r(2) * 0.2, { colour: '#5c5a48', reach: 0.4 }), 0, 0.2));
      if (s.next) {
        const y1 = groundY(geo, s.next.x, s.next.z);
        [[0.98, 0.055], [0.55, 0.05]].forEach(([h, w], k) => {
          const a = new THREE.Vector3(s.x, y + h - 0.2 + (r(3 + k) - 0.5) * 0.05, s.z), b = new THREE.Vector3(s.next!.x, y1 + h - 0.2 + (r(5 + k) - 0.5) * 0.05, s.next!.z);
          P.soft.push(paint(spar(a, b, w, 4), OLD_WOOD, 0.86 + r(7 + k) * 0.14));
        });
      }
    } else if (s.kind === 'cart') {
      // a two-wheeled cart down on one side: its bed tipped, one wheel still on, the other lying off in the grass
      const spin = (r(1) - 0.5) * 0.8, tip = 0.3, S = 1.3;
      const stand = (g: THREE.BufferGeometry, turned = 0, sink = 0.12) => set(g.scale(S, S, S), turned, sink);
      const tipped = (g: THREE.BufferGeometry) => stand(g.rotateX(tip), spin, 0);
      P.soft.push(tipped(paint(beam(2.2, 0.1, 1.2, seed).translate(0, 0.62, 0), WOOD, 0.85)));
      for (const sz of [-1, 1]) P.soft.push(tipped(paint(beam(2.2, 0.36, 0.06, seed + sz).translate(0, 0.7, sz * 0.6), WOOD, 0.75 + r(5 + sz) * 0.15)));
      P.soft.push(tipped(paint(beam(0.06, 0.36, 1.2, seed + 3).translate(-1.1, 0.7, 0), WOOD, 0.8)));
      for (const sz of [-1, 1]) P.soft.push(tipped(paint(spar(new THREE.Vector3(1.1, 0.62, sz * 0.45), new THREE.Vector3(2.7, 0.25, sz * 0.4), 0.045), DARK_WOOD)));
      P.soft.push(tipped(paint(spar(new THREE.Vector3(0, 0.5, -0.75), new THREE.Vector3(0, 0.5, 0.75), 0.05), DARK_WOOD)));
      P.soft.push(tipped(paint(wheel(0.62).translate(0, 0.5, -0.74), DARK_WOOD, 1.1)));
      P.soft.push(stand(paint(wheel(0.62).rotateX(Math.PI / 2 - 0.12).translate(0.5, 0.1, 1.7), DARK_WOOD, 1.1), spin, 0));
      // what it carried
      P.soft.push(stand(paint(beam(0.5, 0.5, 0.5, seed + 5).translate(-0.4, 0, 1.25), WOOD, 0.95), spin + 0.4, 0.04));
      P.soft.push(stand(paint(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 7).rotateZ(Math.PI / 2).translate(-1.5, 0.24, 1.0), OLD_WOOD), spin + 0.9, 0.02));
      P.soft.push(stand(paint(lump(0.34, seed + 6, 0.55).translate(0.2, 0.66, 0.1), '#b8a888'), spin, 0));
      // and why it stopped
      for (let k = 0; k < 3; k++) {
        const ax = -0.6 + k * 0.55, az = -0.2 + r(40 + k) * 0.5;
        P.soft.push(stand(paint(spar(new THREE.Vector3(ax, 0.75, az), new THREE.Vector3(ax + 0.12, 1.4, az - 0.1), 0.014, 3), '#d8cfb8'), spin, 0));
        P.soft.push(stand(paint(new THREE.BoxGeometry(0.02, 0.16, 0.09).translate(ax + 0.11, 1.34, az - 0.09), mark, 0.9), spin, 0));
      }
    } else if (s.kind === 'stakes') {
      // sharpened and driven in leaning out from the keep, toward whoever comes up the road
      const out = s.along < 150 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        // a log as thick as an arm, its point cut pale
        const lean = -out * (0.72 + r(k) * 0.22), ox = (k - 1) * 0.85 * out + r(5 + k) * 0.3, oz = (r(8 + k) - 0.5) * 1.1, spin = (r(15 + k) - 0.5) * 0.3;
        const set = (g: THREE.BufferGeometry) => stand(g.rotateZ(lean).translate(ox, 0, oz), spin, 0.3);
        P.soft.push(set(paint(new THREE.CylinderGeometry(0.1, 0.13, 1.9, 5).translate(0, 0.95, 0), WOOD, 0.62 + r(12 + k) * 0.2)));
        P.soft.push(set(paint(new THREE.ConeGeometry(0.1, 0.5, 5).translate(0, 2.15, 0), '#dccba0', 0.95)));
      }
    }
  });

  const stone = surfaceMaterial('stone', '#ffffff', true);
  const soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  const boards = new THREE.MeshLambertMaterial({ map: nameSheet(), color: nameSheet() ? '#ffffff' : '#b89a6c' });
  parts.forEach((P, realm) => {
    const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false)!;
      for (const g of list) g.dispose();
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === stone) merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = name;
      mesh.userData.realm = realm;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    add(P.stone, stone, 'wayside stone');
    add(P.soft, soft, 'wayside wood');
    add(P.boards, boards, 'wayside boards');
  });
  return group;
}
