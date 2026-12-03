/**
 * What the war has left round the keeps. They are fought over all game long, and now it shows:
 * the turf is trodden to mud along the walls and before the gate, the besiegers' mantlets still
 * stand in their line stuck with arrows, a ram lies short of the gate with a wheel off, a ladder
 * is still up against the wall, an engine has burned where it stood, and off to one side is a row
 * of graves. Nothing here is in the sim: it is all there to be looked at and walked through.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KEEPS, KEEP_HALF, REALM_DEFS, WATER_Y, WORLD_R, roadDist, type Geo, type RealmId } from '../game/geo';
import { vnoise } from '../game/noise';
import { hash2 } from '../game/rng';
import { SIEGE, churned, fromKeep } from './churn';
import { drift, lump, paint } from './doorways';
import { rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { TERRAIN_SEGS, groundY } from './terrain';
import { beam, spar } from './wayside';

const H = KEEP_HALF;

export type PieceKind = 'mantlet' | 'ram' | 'ladder' | 'wreck' | 'trebuchet' | 'arrows' | 'shield' | 'spear' | 'standard' | 'grave' | 'fire' | 'shot';
export interface Piece {
  kind: PieceKind;
  /** which keep, as `KEEPS` numbers them */
  keep: number;
  x: number;
  z: number;
  /** where it is in the keep's own frame: `u` out through the gate, `v` along the front wall */
  u: number;
  v: number;
  /** the way its own +x looks, as an angle in that frame: 0 is out through the gate */
  face: number;
  /** whose it was: its paint, its fletchings, its cloth */
  realm: RealmId;
  /** its number among its keep's pieces, for its dice */
  n: number;
  /** a mantlet thrown down on its face */
  fallen?: boolean;
}

/** How much ground each thing needs to itself, as a radius. */
export const ROOM: Record<PieceKind, number> = { mantlet: 2.2, ram: 3.8, ladder: 1.1, wreck: 3, trebuchet: 5.2, arrows: 1.5, shield: 0.9, spear: 0.7, standard: 1.2, grave: 1.15, fire: 2.6, shot: 0.6 };
/** A scaling ladder: how far out from the wall line its foot stands, how far out its head rests, and how high. */
export const LADDER = { foot: 5.4, head: 1.7, top: 9.6 };
/** How far out from the wall line the stone ends: its batter and its buttresses. */
const WALL_FOOT = 2.4;
/** From how far a keep's field is built and shown. */
export const FIELD_BUILD = 350, FIELD_SEEN = 320;

/**
 * Where everything lies round every keep. It rolls no dice of the world's: the same field every
 * time. `avoid` is whatever else stands near (wayside stakes and posts, camps, doorways).
 */
export function planBattlefield(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): Piece[] {
  const out: Piece[] = [];
  KEEPS.forEach((s, k) => {
    const mine: Piece[] = [];
    const near = avoid.filter((a) => Math.hypot(a.x - s.x, a.z - s.z) < SIEGE.reach + 20);
    const r = (i: number) => hash2(k * 211 + i, 17, 9241);
    const pm = (i: number) => (r(i) < 0.5 ? -1 : 1);
    const foes = ([0, 1, 2] as RealmId[]).filter((x) => x !== s.realm);
    const foe = (i: number) => foes[Math.floor(r(i) * foes.length) % foes.length];
    const any = (i: number) => (Math.floor(r(i) * 3) % 3) as RealmId;
    const fits = (kind: PieceKind, u: number, v: number) => {
      const room = ROOM[kind], p = fromKeep(s, u, v);
      if (Math.max(Math.abs(u), Math.abs(v)) - H < WALL_FOOT + room * 0.5) return false;
      if (Math.hypot(u, v) + room > s.flat + 4) return false;
      if (roadDist(p.x, p.z) < 3.6 + room * 0.45) return false;
      for (const [du, dv] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) {
        const q = fromKeep(s, u + du, v + dv);
        if (geo.height(q.x, q.z) < WATER_Y + 0.8) return false;
      }
      if (near.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < room + (a.r ?? 2.5))) return false;
      return !mine.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < (room + ROOM[m.kind]) * 0.85);
    };
    /** Sets a thing down at the first of `spots` that will take it. */
    const place = (kind: PieceKind, spots: number[][], face: number | ((u: number, v: number) => number), realm: RealmId, more: Partial<Piece> = {}) => {
      for (const [u, v] of spots) {
        if (!fits(kind, u, v)) continue;
        const piece: Piece = { kind, keep: k, ...fromKeep(s, u, v), u, v, face: typeof face === 'number' ? face : face(u, v), realm, n: mine.length, ...more };
        mine.push(piece);
        return piece;
      }
      return null;
    };
    /** The way to the wall from a place on a flank. */
    const toWall = (_u: number, v: number) => (v > 0 ? -Math.PI / 2 : Math.PI / 2);

    // the engine they burned, out on one flank; the graves on the other
    const tv = pm(1), far = H + 20.5;
    const engine = place('trebuchet', [[7, tv * far], [7, -tv * far], [-8, tv * far], [-8, -tv * far]], toWall, foe(2));
    const gv = engine ? -Math.sign(engine.v) : -tv;
    // the ram, left short of the gate with a wheel off, still looking at it
    const rs = pm(3);
    place('ram', [[H + 9.5, rs * 8.6], [H + 9.5, -rs * 8.6], [H + 13, rs * 12], [H + 13, -rs * 12]], (u, v) => Math.atan2(-v * 0.75, H - u) + (r(4) - 0.5) * 0.2, foe(5));
    // the line: mantlets facing the wall, and one that was carried forward and thrown down
    const line = H + SIEGE.line;
    [-20.5, -13.6, 13.6, 20.5].forEach((v, i) => {
      const u = line - Math.abs(v) * 0.1 + (r(10 + i) - 0.5) * 2, out = Math.sign(v);
      place('mantlet', [[u, v], [u + 2.5, v + out * 2.5], [u - 3.5, v + out * 1.5], [u - 3, v - out * 3]], Math.PI + (r(14 + i) - 0.5) * 0.35, foe(18 + i));
    });
    place('mantlet', [[H + 14, -rs * (9 + r(22) * 3)], [H + 15, rs * 14]], Math.PI + (r(23) - 0.5), foe(24), { fallen: true });
    // a ladder still up against the front wall, between the gate's towers and the corner's, and one against a side wall
    const fv = pm(30) * (13.4 + r(31) * 1.8);
    place('ladder', [[H + LADDER.foot, fv], [H + LADDER.foot, -fv]], Math.PI, foe(32));
    const sv = pm(33), su = -5 + r(34) * 12;
    place('ladder', [[su, sv * (H + LADDER.foot)], [su, -sv * (H + LADDER.foot)], [su - 8, sv * (H + LADDER.foot)]], toWall, foe(35));
    // and one that came down, in two pieces
    place('wreck', [[-6 + r(36) * 10, -sv * (H + 7.5)], [-6 + r(36) * 10, sv * (H + 10)], [H + 6, -fv]], r(37) * 6.283, foe(38));
    // the dead, in a row, heads away from the walls
    for (let i = 0; i < 6; i++) {
      const u = -4 + i * 2.35;
      place('grave', [[u, gv * (H + 15)], [u, gv * (H + 19)], [u, -gv * (H + 24)]], (_u, v) => Math.sign(v) * Math.PI / 2 + (r(40 + i) - 0.5) * 0.2, any(46 + i));
    }
    // their standards where they were planted, each besieger's own
    foes.forEach((f, i) => {
      const side = i % 2 ? -1 : 1;
      place('standard', [[H + 18 + r(52 + i) * 3, side * (7.6 + r(55 + i) * 2)], [H + 17, -side * 9], [6 * (i - 1), side * (H + 12)], [6 * (i - 1), -side * (H + 12)]], (u, v) => Math.atan2(-v, -u) + (r(58 + i) - 0.5), f);
    });
    // where fires burned: before the gate, under a wall where pitch came down, and on the line
    place('fire', [[H + 6, -rs * 7], [H + 7, rs * 15]], r(60) * 6.283, any(61));
    place('fire', [[-12 + r(62) * 8, sv * (H + 6)], [10, -sv * (H + 6)]], r(63) * 6.283, any(64));
    place('fire', [[line - 4, pm(65) * 17], [line - 4, -pm(65) * 17]], r(66) * 6.283, any(67));

    // and what a fight drops, thickest before the front wall
    const scatter = (kind: PieceKind, count: number, at: number) => {
      for (let i = 0; i < count; i++) {
        const a = at + i * 5, zone = r(a);
        let u: number, v: number;
        if (zone < 0.58) { u = H + 3.4 + r(a + 1) * 19; v = (r(a + 2) - 0.5) * 46; }
        else if (zone < 0.9) { u = -19 + r(a + 1) * 40; v = pm(a + 3) * (H + 3.4 + r(a + 2) * 9); }
        else { u = -(H + 3.4 + r(a + 1) * 6); v = (r(a + 2) - 0.5) * 38; }
        // arrows lean the way they flew: out from the walls
        const face = kind === 'arrows' ? Math.atan2(v, u) + (r(a + 4) - 0.5) * 0.7 : r(a + 4) * 6.283;
        place(kind, [[u, v]], face, any(a + 3));
      }
    };
    scatter('shot', 6, 100);
    scatter('shield', 9, 140);
    scatter('spear', 7, 200);
    scatter('arrows', 24, 260);
    out.push(...mine);
  });
  return out;
}

// --- the things themselves, each made about its own foot with +x the way it looks -------------

const WOOD = '#8a6c48', OLD_WOOD = '#6e5a44', DARK_WOOD = '#4c3a2a', CHAR = '#2c2723', ASH = '#8f8c85';
const IRON = '#565a60', STEEL = '#a9b0b7', SHAFT = '#dcd2b6', EARTH = '#5d4b37', PALE = '#e8dfc8', SHOT = '#a09c94';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mark = (realm: RealmId) => new THREE.Color(REALM_DEFS[realm].color);
const UP = V(0, 1, 0);

/** An arrow from its head (in the ground, in the wood) to its nock: an ell of pale shaft, fletched in a realm's colour. */
function arrow(tip: THREE.Vector3, tail: THREE.Vector3, realm: RealmId): THREE.BufferGeometry[] {
  const way = tail.clone().sub(tip), at = tip.clone().lerp(tail, 0.86);
  const fletch = (w: number, h: number) => {
    const g = new THREE.BoxGeometry(w, h, 0.22);
    g.lookAt(way);
    return paint(g.translate(at.x, at.y, at.z), mark(realm), 0.95);
  };
  return [paint(spar(tip, tail, 0.019, 3), SHAFT), fletch(0.012, 0.13), fletch(0.13, 0.012)];
}

/** A shield standing in the xy plane on its point, face to +z: each realm's own shape. */
function shield(realm: RealmId): THREE.BufferGeometry[] {
  if (realm === 0) {
    // Valmora: a kite, with a pale cross
    const sh = new THREE.Shape();
    [[-0.36, 1], [0.36, 1], [0.36, 0.55], [0, 0], [-0.36, 0.55]].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    sh.closePath();
    return [
      paint(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }).scale(1.1, 1.07, 1).translate(0, -0.035, -0.02), DARK_WOOD, 1.1),
      paint(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }).translate(0, 0, 0.02), mark(0), 0.66),
      paint(new THREE.BoxGeometry(0.1, 0.84, 0.02).translate(0, 0.56, 0.065), PALE, 0.85),
      paint(new THREE.BoxGeometry(0.7, 0.1, 0.02).translate(0, 0.74, 0.065), PALE, 0.85),
    ];
  }
  if (realm === 1) {
    // Eldwyn: a long leaf with a gilded rib
    return [
      paint(new THREE.CylinderGeometry(0.39, 0.39, 0.04, 10).rotateX(Math.PI / 2).scale(1, 1.42, 1).translate(0, 0.52, 0), DARK_WOOD, 1.1),
      paint(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 10).rotateX(Math.PI / 2).scale(1, 1.45, 1).translate(0, 0.52, 0.03), mark(1), 0.62),
      paint(new THREE.BoxGeometry(0.07, 0.94, 0.05).translate(0, 0.52, 0.06), '#c9a65a', 0.9),
    ];
  }
  // Hroth: a round board with an iron boss and a pale bar
  return [
    paint(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 12).rotateX(Math.PI / 2).translate(0, 0.46, 0), DARK_WOOD, 1.1),
    paint(new THREE.CylinderGeometry(0.41, 0.41, 0.04, 12).rotateX(Math.PI / 2).translate(0, 0.46, 0.03), mark(2), 0.66),
    paint(new THREE.BoxGeometry(0.8, 0.11, 0.02).translate(0, 0.46, 0.055), '#dfe6ea', 0.85),
    paint(new THREE.BoxGeometry(0.11, 0.8, 0.02).translate(0, 0.46, 0.055), '#dfe6ea', 0.85),
    paint(new THREE.IcosahedronGeometry(0.12, 0).scale(1, 1, 0.6).translate(0, 0.46, 0.08), IRON, 1.3),
  ];
}

/** A helm: a dome with a bar down the nose. */
function helm(): THREE.BufferGeometry[] {
  return [
    paint(new THREE.LatheGeometry([[0.175, 0], [0.17, 0.09], [0.13, 0.2], [0.05, 0.29], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y)), 7), STEEL, 0.62),
    paint(new THREE.BoxGeometry(0.04, 0.2, 0.03).translate(0, -0.04, 0.17), IRON, 1.1),
    paint(new THREE.CylinderGeometry(0.182, 0.182, 0.04, 7, 1, true).translate(0, 0.02, 0), IRON, 1.2),
  ];
}

/** A ladder lying along +z from its foot: two rails and a rung every span of a hand and a half. */
function ladder(len: number, seed: number, missing = 0): THREE.BufferGeometry[] {
  const out = [-0.32, 0.32].map((x, i) => paint(rough(new THREE.BoxGeometry(0.085, 0.065, len).translate(x, 0, len / 2), 0.012, seed + i), WOOD, 0.8 + i * 0.1));
  for (let z = 0.38, k = 0; z < len - 0.2; z += 0.42, k++) {
    if (missing && hash2(k, seed, 77) < missing) continue;
    out.push(paint(new THREE.BoxGeometry(0.64, 0.045, 0.05).translate(0, 0, z), WOOD, 0.9 + hash2(k, seed, 78) * 0.25));
  }
  return out;
}

/** Cloth hung from a bar at (`y`, `z` from -w/2 to w/2), `drop` long, in a realm's colour: torn at the foot and holed. Seen from both sides. */
function rag(realm: RealmId, w: number, drop: number, y: number, seed: number) {
  const cols = 5, rows = 7, pos: number[] = [], col: number[] = [];
  const c = new THREE.Color(), base = mark(realm), pale = new THREE.Color(PALE), soot = new THREE.Color('#3a3027');
  const at = (i: number, j: number) => {
    const t = j / rows, torn = j === rows ? hash2(i, seed, 81) * 0.42 : j === rows - 1 ? hash2(i, seed, 81) * 0.16 : 0;
    return V(0.05 + Math.sin(j * 0.9 + i * 0.7 + seed) * 0.07 * t, y - drop * (t - torn), (i / cols - 0.5) * w * (1 - t * 0.08));
  };
  const tint = (j: number) => {
    const t = j / rows;
    c.copy(base).multiplyScalar(0.92);
    // a pale band across it, and the foot of it fouled
    if (j === 2 || j === 3) c.lerp(pale, 0.8);
    return c.lerp(soot, Math.max(0, t - 0.45) * 1.1).clone();
  };
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cd: THREE.Color) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cd.r, cd.g, cd.b);
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    // holes, more of them lower down
    if (j > 2 && hash2(i * 7 + j, seed, 82) < 0.07 + (j / rows) * 0.2) continue;
    const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1), c0 = tint(j), c1 = tint(j + 1);
    tri(a, d, b, c0, c1, c0); tri(b, d, e, c0, c1, c1);
    tri(a, b, d, c0, c0, c1); tri(b, e, d, c0, c1, c1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; marks: { x: number; z: number; r: number; seed: number; pool?: boolean }[] }

/** Builds one piece into `parts`, standing on the ground as it is drawn. */
function buildPiece(geo: Geo, p: Piece, parts: Parts) {
  const s = KEEPS[p.keep], seed = 7000 + p.keep * 500 + p.n * 7;
  // the ground is only level close under the walls: further out a thing sits as the slope has it
  const d = Math.max(0.8, ROOM[p.kind]), east = groundY(geo, p.x + d, p.z), west = groundY(geo, p.x - d, p.z), south = groundY(geo, p.x, p.z + d), north = groundY(geo, p.x, p.z - d);
  const y = (east + west + south + north + groundY(geo, p.x, p.z) * 2) / 6;
  const slope = new THREE.Matrix4();
  if (p.kind !== 'ladder') slope.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, V((west - east) / (2 * d), 1, (north - south) / (2 * d)).normalize()));
  const r = (i: number) => hash2(p.keep * 97 + p.n, i, 4421);
  // a turn that sets local +x looking along `face` in the keep's frame
  const turn = -(s.facing + p.face);
  const set = (g: THREE.BufferGeometry, sink = 0) => g.rotateY(turn).applyMatrix4(slope).translate(p.x, y - sink, p.z);
  const soft = (g: THREE.BufferGeometry | THREE.BufferGeometry[], sink = 0) => { for (const one of Array.isArray(g) ? g : [g]) parts.soft.push(set(one, sink)); };
  const stone = (g: THREE.BufferGeometry, sink = 0) => parts.stone.push(set(g, sink));
  const muddy = { colour: '#5a4936', reach: 0.45 };

  if (p.kind === 'arrows') {
    // a flight that fell short together: heads in the turf, nocks up and back the way they came
    const count = 4 + Math.floor(r(1) * 5);
    for (let i = 0; i < count; i++) {
      const ox = (r(10 + i) - 0.5) * 2.6, oz = (r(20 + i) - 0.5) * 2.6, up = 0.9 + r(30 + i) * 0.45, skew = (r(40 + i) - 0.5) * 0.5;
      const tip = V(ox, -0.12, oz), len = 0.92;
      const tail = V(ox - Math.cos(up) * Math.cos(skew) * len, -0.12 + Math.sin(up) * len, oz + Math.cos(up) * Math.sin(skew) * len);
      soft(arrow(tip, tail, p.realm));
    }
  } else if (p.kind === 'shield') {
    const big = (g: THREE.BufferGeometry) => g.scale(1.1, 1.1, 1.1);
    // they lie where they were dropped, face up: most flat in the mud, a few with one edge up on a clod
    const propped = r(1) < 0.35, tilt = propped ? 0.3 + r(2) * 0.2 : (r(2) - 0.5) * 0.2;
    for (const g of shield(p.realm)) soft(big(g).translate(0, -0.55, 0).rotateX(-Math.PI / 2 + tilt).translate(0, propped ? 0.2 : 0.06, 0));
    if (propped) soft(paint(lump(0.26, seed, 0.6).translate(0, 0, -0.38), EARTH, 0.8));
  } else if (p.kind === 'spear') {
    const lean = (g: THREE.BufferGeometry) => g.rotateZ((r(1) - 0.5) * 0.5).rotateX((r(2) - 0.5) * 0.4);
    soft(lean(paint(new THREE.CylinderGeometry(0.028, 0.032, 2.6, 5).translate(0, 1.1, 0), OLD_WOOD, 0.95)));
    soft(lean(paint(new THREE.ConeGeometry(0.06, 0.36, 4).translate(0, 2.56, 0), STEEL, 0.9)));
    if (r(3) < 0.6) soft(lean(rag(p.realm, 0.55, 0.5, 2.3, seed).rotateY(Math.PI / 2).translate(0.3, 0, 0)));
  } else if (p.kind === 'shot') {
    // a stone the engine threw, bedded where it stopped
    const rad = 0.3 + r(1) * 0.14;
    stone(paint(rough(new THREE.IcosahedronGeometry(rad, 1).translate(0, rad, 0), rad * 0.07, seed), SHOT, 0.85 + r(2) * 0.2, muddy), rad * 0.3);
  } else if (p.kind === 'mantlet') {
    // a wall of boards a man can crouch behind, on two props, its face to the keep
    const back = p.fallen ? -Math.PI / 2 + 0.07 : 0.22;
    const up = (g: THREE.BufferGeometry) => (p.fallen ? g.rotateZ(back).translate(0.2, 0.12, 0) : g.rotateZ(back));
    for (let i = 0; i < 5; i++) {
      if (p.fallen && i === 1) continue;
      const tall = 2.15 + (r(i) - 0.5) * 0.3;
      soft(up(paint(rough(new THREE.BoxGeometry(0.07, tall, 0.5).translate(0, tall / 2, (i - 2) * 0.53), 0.012, seed + i), r(50 + i) < 0.25 ? OLD_WOOD : WOOD, 0.74 + r(5 + i) * 0.22, p.fallen ? undefined : muddy)));
    }
    for (const h of [0.55, 1.62]) soft(up(paint(new THREE.BoxGeometry(0.06, 0.13, 2.66).translate(-0.065, h, 0), DARK_WOOD, 1.1)));
    // a daub of their colour across it
    soft(up(paint(new THREE.BoxGeometry(0.012, 0.34, 2.6).translate(0.042, 1.3, 0), mark(p.realm), 0.82)));
    if (!p.fallen) {
      for (const z of [-0.95, 0.95]) soft(paint(spar(V(-0.42, 1.75, z), V(-1.75, -0.1, z * 1.1), 0.05), DARK_WOOD, 1.15));
      // and what the walls sent down at it
      const count = 3 + Math.floor(r(20) * 4);
      for (let i = 0; i < count; i++) {
        const h = 0.5 + r(21 + i) * 1.5, z = (r(31 + i) - 0.5) * 2.3;
        const tip = V(0.02 - Math.sin(back) * h, Math.cos(back) * h, z);
        soft(arrow(tip, tip.clone().add(V(0.62, 0.42 + r(41 + i) * 0.25, (r(51 + i) - 0.5) * 0.3)), s.realm < 0 ? p.realm : (s.realm as RealmId)));
      }
    }
  } else if (p.kind === 'ladder') {
    // still where it was thrown up: its foot in the mud, its head against the parapet
    const reach = LADDER.foot - LADDER.head, len = Math.hypot(reach, LADDER.top) + 0.5;
    for (const g of ladder(len, seed, 0.06)) {
      g.translate(0, 0, -0.2);
      g.lookAt(V(reach, LADDER.top, (r(1) - 0.5) * 0.5));
      soft(g, 0.1);
    }
  } else if (p.kind === 'wreck') {
    // one that came down: in two lengths, a rail snapped
    const lie = (g: THREE.BufferGeometry, x: number, z: number, spin: number) => g.rotateX(0.02).rotateY(Math.PI / 2 + spin).translate(x, 0.07, z);
    for (const g of ladder(4.8, seed, 0.2)) soft(lie(g, -2.6, 0, 0));
    for (const g of ladder(3.1, seed + 9, 0.3)) soft(lie(g, 1.3, 0.9, -0.55));
    soft(paint(spar(V(2.4, 0.06, -0.5), V(3.7, 0.05, -1.5), 0.04, 4), WOOD, 0.8));
  } else if (p.kind === 'ram') {
    // a ram in its penthouse on four wheels, one of them off, so it sits down on that corner
    const tip = (g: THREE.BufferGeometry) => g.rotateX(0.1).rotateZ(0.055);
    const wood = (g: THREE.BufferGeometry, colour = WOOD, shade = 0.85) => soft(tip(paint(g, colour, shade)), 0.02);
    for (const z of [-1, 1]) wood(beam(5.2, 0.22, 0.22, seed + z).translate(0, 0.5, z), DARK_WOOD, 1.2);
    for (const x of [-2.4, 0, 2.4]) wood(beam(0.2, 0.2, 2.2, seed + x).translate(x, 0.5, 0), DARK_WOOD, 1.1);
    const wheel = () => new THREE.CylinderGeometry(0.56, 0.56, 0.15, 10).rotateX(Math.PI / 2);
    for (const [x, z] of [[1.8, 1.22], [1.8, -1.22], [-1.8, -1.22]]) wood(wheel().translate(x, 0.56, z), OLD_WOOD, 0.9);
    soft(paint(wheel().rotateX(Math.PI / 2 - 0.14).translate(-2.9, 0.12, 2.5), OLD_WOOD, 0.85));
    // the frame: four legs leaning in to a ridge
    for (const x of [-2.1, 2.1]) for (const z of [-1, 1]) wood(spar(V(x, 0.7, z), V(x, 2.55, z * 0.2), 0.085), WOOD, 0.75);
    wood(spar(V(-2.5, 2.58, 0), V(2.5, 2.58, 0), 0.09), DARK_WOOD, 1.1);
    // what is left of its roof: hides on boards, burnt through in places
    const pitch = Math.atan2(1.3, 1.1);
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      if (r(10 + i + (side > 0 ? 7 : 0)) < (side > 0 ? 0.22 : 0.6)) continue;
      const burnt = r(30 + i) < 0.35;
      wood(new THREE.BoxGeometry(0.66, 0.05, 1.72).rotateX(side * pitch).translate(-2.1 + i * 0.7, 1.93, side * 0.72), burnt ? CHAR : '#7b5d44', burnt ? 1.3 : 0.8 + r(40 + i) * 0.25);
    }
    // the log itself, slung under the ridge, shod with iron
    wood(new THREE.CylinderGeometry(0.25, 0.3, 5.8, 8).rotateZ(-Math.PI / 2).translate(0.5, 1.25, 0), OLD_WOOD, 1.0);
    wood(new THREE.CylinderGeometry(0.33, 0.33, 0.55, 8).rotateZ(-Math.PI / 2).translate(3.3, 1.25, 0), IRON, 1.0);
    wood(new THREE.ConeGeometry(0.31, 0.5, 8).rotateZ(-Math.PI / 2).translate(3.82, 1.25, 0), IRON, 1.15);
    for (const x of [-1.4, 1.7]) wood(spar(V(x, 2.5, 0), V(x, 1.5, 0), 0.028, 4), CHAR, 1.4);
    for (let i = 0; i < 5; i++) {
      const x = -1.8 + r(50 + i) * 3.6, down = 0.25 + r(55 + i) * 0.8, side = r(60 + i) < 0.5 ? -1 : 1;
      const tip0 = V(x, 2.55 - down * Math.sin(pitch), side * down * Math.cos(pitch));
      for (const g of arrow(tip0, tip0.clone().add(V(0.3, 0.75, side * 0.2)), s.realm < 0 ? p.realm : (s.realm as RealmId))) soft(tip(g), 0.02);
    }
  } else if (p.kind === 'trebuchet') {
    // an engine that was fired where it stood: one trestle still up, the other down, the arm fallen across them
    const burnt = (g: THREE.BufferGeometry, k: number) => soft(paint(g, r(k) < 0.3 ? DARK_WOOD : CHAR, 0.95 + r(k + 50) * 0.55, { colour: ASH, reach: 0.3 }), 0.04);
    for (const z of [-1.3, 1.3]) burnt(beam(6.4, 0.3, 0.3, seed + z).translate(0, 0, z), 1);
    [-2.8, 0, 2.8].forEach((x, i) => burnt(beam(0.3, 0.28, 2.9, seed + x).translate(x, 0.02, 0), 2 + i));
    burnt(spar(V(-1.9, 0.3, -1.3), V(0, 4.3, -1.15), 0.13, 6), 6);
    burnt(spar(V(1.9, 0.3, -1.3), V(0, 4.3, -1.15), 0.13, 6), 7);
    burnt(spar(V(-1.0, 2.2, -1.22), V(1.0, 2.2, -1.22), 0.08), 8);
    burnt(spar(V(-2.0, 0.42, 1.35), V(1.3, 0.5, 2.8), 0.13, 6), 9);
    burnt(spar(V(2.0, 0.36, 1.3), V(3.7, 0.16, 3.3), 0.13, 6), 10);
    // the axle down at one end, and the throwing arm lying over it
    burnt(spar(V(0, 4.28, -1.15), V(0.4, 0.5, 1.7), 0.11, 6), 11);
    burnt(spar(V(-4.9, 0.2, 1.2), V(2.3, 3.35, -0.55), 0.15, 6), 12);
    burnt(spar(V(-4.9, 0.25, 1.2), V(-6.2, 0.08, 0.2), 0.03, 4), 13);
    // its weight box burst, and the stones out of it
    burnt(rough(new THREE.BoxGeometry(1.3, 1.1, 1.3).translate(0, 0.55, 0), 0.05, seed + 20).rotateZ(0.28).translate(2.7, 0, 0.2), 14);
    for (let i = 0; i < 7; i++) {
      const rad = 0.2 + r(60 + i) * 0.2;
      stone(paint(lump(rad, seed + 30 + i, 0.75).translate(3.3 + r(70 + i) * 1.6, 0, -0.6 + r(80 + i) * 2.2), SHOT, 0.7 + r(90 + i) * 0.3, { colour: '#3a332c', reach: 0.3 }), 0.05);
    }
    // and the shot it never threw
    [[0, 0], [0.7, 0.1], [0.3, 0.62], [0.36, 0.25]].forEach(([dx, dz], i) => {
      stone(paint(rough(new THREE.IcosahedronGeometry(0.34, 1), 0.02, seed + 40 + i).translate(-3.6 + dx, i === 3 ? 0.86 : 0.3, -2.6 + dz), SHOT, 0.9 + r(95 + i) * 0.15, i === 3 ? undefined : muddy), 0);
    });
    for (let i = 0; i < 4; i++) soft(paint(drift(0.7 + r(100 + i) * 0.5, seed + 50 + i).scale(1, 0.3, 1).translate((r(104 + i) - 0.5) * 6, 0, (r(108 + i) - 0.5) * 4), ASH, 0.85 + r(112 + i) * 0.2), 0.02);
    parts.marks.push({ x: p.x, z: p.z, r: 6.8, seed });
  } else if (p.kind === 'standard') {
    // a pole driven in and left: its cloth in ribbons, still in their colour
    const lean = (g: THREE.BufferGeometry) => g.rotateZ((r(1) - 0.5) * 0.4).rotateX((r(2) - 0.5) * 0.3);
    soft(lean(paint(new THREE.CylinderGeometry(0.05, 0.065, 4.9, 5).translate(0, 2.15, 0), OLD_WOOD, 0.9, muddy)), 0);
    soft(lean(paint(new THREE.BoxGeometry(0.07, 0.07, 1.3).translate(0, 4.2, 0), DARK_WOOD, 1.2)));
    soft(lean(paint(new THREE.ConeGeometry(0.08, 0.3, 4).translate(0, 4.75, 0), STEEL, 0.9)));
    soft(lean(rag(p.realm, 1.14, 2.25, 4.17, seed)));
    for (let i = 0; i < 3; i++) stone(paint(lump(0.18 + r(10 + i) * 0.08, seed + i, 0.7).translate(Math.cos(i * 2.1 + r(3)) * 0.3, 0, Math.sin(i * 2.1 + r(3)) * 0.3), SHOT, 0.75, muddy), 0.05);
  } else if (p.kind === 'grave') {
    // a mound the length of a man, and at its head whatever was his
    soft(paint(drift(1.05, seed).scale(1.08, 1.05, 0.78), EARTH, 0.9 + r(1) * 0.25), 0.03);
    for (let i = 0; i < 3; i++) stone(paint(lump(0.14 + r(10 + i) * 0.08, seed + i, 0.7).translate(-0.7 + i * 0.6 + r(13 + i) * 0.2, 0.1, (r(16 + i) < 0.5 ? -1 : 1) * 0.72), SHOT, 0.8, muddy), 0.02);
    const head = (g: THREE.BufferGeometry) => g.rotateZ((r(2) - 0.5) * 0.24).rotateX((r(3) - 0.5) * 0.24).translate(1.2, 0, 0);
    const kind = Math.floor(r(4) * 4);
    if (kind === 0) {
      // his sword
      soft(head(paint(new THREE.BoxGeometry(0.025, 1.0, 0.085).translate(0, 0.5, 0), STEEL, 0.95)));
      soft(head(paint(new THREE.BoxGeometry(0.05, 0.055, 0.4).translate(0, 1.0, 0), IRON, 1.1)));
      soft(head(paint(new THREE.BoxGeometry(0.045, 0.24, 0.045).translate(0, 1.14, 0), DARK_WOOD)));
    } else if (kind === 1) {
      // his spear, and his helm on it
      soft(head(paint(new THREE.CylinderGeometry(0.03, 0.035, 2.0, 5).translate(0, 0.9, 0), OLD_WOOD)));
      soft(head(paint(new THREE.ConeGeometry(0.055, 0.32, 4).translate(0, 2.05, 0), STEEL, 0.9)));
      for (const g of helm()) soft(head(g.rotateY(-Math.PI / 2).rotateZ(0.25).translate(0.02, 1.22, 0)));
    } else if (kind === 2) {
      // his shield against a stake
      soft(head(paint(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 5).translate(0, 0.5, 0), OLD_WOOD)));
      for (const g of shield(p.realm)) soft(head(g.rotateY(-Math.PI / 2).rotateZ(-0.2).translate(-0.12, 0.02, 0)));
    } else {
      // two laths tied, and a rag of his colours
      soft(head(paint(new THREE.BoxGeometry(0.06, 1.3, 0.1).translate(0, 0.6, 0), WOOD, 0.85)));
      soft(head(paint(new THREE.BoxGeometry(0.05, 0.1, 0.66).translate(0.02, 0.92, 0), WOOD, 0.95)));
      soft(head(rag(p.realm, 0.3, 0.5, 0.9, seed).translate(0.03, 0, 0.14)));
    }
  } else if (p.kind === 'fire') {
    // burnt ground, the ends of what burned, and ash
    const rad = 2.3 + r(1) * 1.1;
    parts.marks.push({ x: p.x, z: p.z, r: rad, seed });
    for (let i = 0; i < 4; i++) {
      const a = r(10 + i) * 3.14, len = 0.9 + r(14 + i) * 0.9, d = r(18 + i) * 0.6;
      soft(paint(new THREE.CylinderGeometry(0.08, 0.1, len, 5).rotateZ(Math.PI / 2 + (r(22 + i) - 0.5) * 0.3).rotateY(a).translate(Math.cos(a * 2) * d, 0.1, Math.sin(a * 2) * d), CHAR, 0.9 + r(26 + i) * 0.7), 0);
    }
    soft(paint(drift(0.9, seed).scale(1, 0.25, 1.1), ASH, 0.9), 0.02);
    for (let i = 0; i < 5; i++) stone(paint(lump(0.16 + r(30 + i) * 0.1, seed + i, 0.7).translate(Math.cos(i * 1.3 + r(2)) * (1.0 + r(35 + i) * 0.3), 0, Math.sin(i * 1.3 + r(2)) * (1.0 + r(35 + i) * 0.3)), '#6a655e', 0.6 + r(40 + i) * 0.3), 0.05);
  }
}

const SUB = 2;
/**
 * The mud and the burns, laid on the ground exactly: a net as fine as half a square of the drawn
 * terrain and split the same way, so no corner of it stands off or cuts under.
 */
function groundMarks(geo: Geo, keep: number, marks: Parts['marks']): THREE.BufferGeometry | null {
  const s = KEEPS[keep], cell = (WORLD_R * 2) / TERRAIN_SEGS / SUB;
  const pos: number[] = [], col: number[] = [];
  const i0 = Math.floor((s.x - SIEGE.reach + WORLD_R) / cell), i1 = Math.ceil((s.x + SIEGE.reach + WORLD_R) / cell);
  const j0 = Math.floor((s.z - SIEGE.reach + WORLD_R) / cell), j1 = Math.ceil((s.z + SIEGE.reach + WORLD_R) / cell);
  const wide = i1 - i0 + 1, mud = new Float32Array(wide * (j1 - j0 + 1)), high = new Float32Array(mud.length);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = -WORLD_R + i * cell, z = -WORLD_R + j * cell, k = (j - j0) * wide + (i - i0);
    mud[k] = churned(geo, x, z);
    // the terrain's own corners are every other one of these; the rest lie on its edges
    high[k] = groundY(geo, x, z);
  }
  const wet = new THREE.Color('#33281c'), dry = new THREE.Color('#5a442c'), c = new THREE.Color();
  const corner = (i: number, j: number) => {
    const k = (j - j0) * wide + (i - i0), x = -WORLD_R + i * cell, z = -WORLD_R + j * cell;
    const n = vnoise(x / 3.1, z / 3.1, geo.seed + 75);
    c.copy(dry).lerp(wet, n);
    pos.push(x, high[k] + 0.035, z);
    col.push(c.r, c.g, c.b, Math.min(1, mud[k]) * (0.42 + n * 0.4));
  };
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const k = (j - j0) * wide + (i - i0);
    if (Math.max(mud[k], mud[k + 1], mud[k + wide], mud[k + wide + 1]) <= 0) continue;
    corner(i, j); corner(i, j + 1); corner(i + 1, j);
    corner(i + 1, j + 1); corner(i + 1, j); corner(i, j + 1);
  }
  // a burn: black at the heart, ragged and thin at the rim
  for (const m of marks) {
    // (or a puddle: the sky's grey lying in a hollow of the mud)
    const rings = m.pool ? [0, 0.55, 0.85, 1] : [0, 0.4, 0.75, 1], fade = m.pool ? [0.8, 0.8, 0.7, 0] : [0.82, 0.78, 0.5, 0], spokes = m.pool ? 9 : 12;
    const { r: cr, g: cg, b: cb } = c.set(m.pool ? '#51626c' : '#17120f');
    const at = (ring: number, k: number) => {
      const a = (k / spokes) * Math.PI * 2, rr = m.r * rings[ring] * (0.82 + hash2(k % spokes, ring, m.seed) * 0.36);
      const x = m.x + Math.cos(a) * rr, z = m.z + Math.sin(a) * rr;
      pos.push(x, groundY(geo, x, z) + (m.pool ? 0.045 : 0.06), z);
      col.push(cr, cg, cb, fade[ring]);
    };
    for (let ring = 0; ring + 1 < rings.length; ring++) for (let k = 0; k < spokes; k++) {
      if (ring) { at(ring, k); at(ring, k + 1); at(ring + 1, k); }
      at(ring + 1, k); at(ring, k + 1); at(ring + 1, k + 1);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.computeVertexNormals();
  return g;
}

/** Everything round one keep, as the lists of shapes each material takes. */
export function fieldParts(geo: Geo, plan: Piece[], keep: number) {
  const parts: Parts = { stone: [], soft: [], marks: [] };
  for (const p of plan) if (p.keep === keep) buildPiece(geo, p, parts);
  // clods turned up where the mud is deepest
  const s = KEEPS[keep];
  for (let i = 0; i < 110; i++) {
    const a = hash2(keep, i, 611) * Math.PI * 2, d = H + hash2(keep, i, 612) * (SIEGE.reach - H - 6);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (churned(geo, x, z) < 0.55 || roadDist(x, z) < 3) continue;
    const rad = 0.13 + hash2(keep, i, 613) * 0.17;
    parts.soft.push(paint(lump(rad, 9000 + keep * 100 + i, 0.55), EARTH, 0.62 + hash2(keep, i, 614) * 0.3).translate(x, groundY(geo, x, z) - rad * 0.2, z));
  }
  // and water standing in it
  for (let i = 0; i < 26; i++) {
    const a = hash2(keep, i, 621) * Math.PI * 2, d = H + 3 + hash2(keep, i, 622) * (SIEGE.reach - H - 14);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (churned(geo, x, z) < 0.8 || roadDist(x, z) < 4) continue;
    parts.marks.push({ x, z, r: 0.7 + hash2(keep, i, 623) * 1.1, seed: 300 + i, pool: true });
  }
  return { stone: parts.stone, soft: parts.soft, ground: groundMarks(geo, keep, parts.marks) };
}

/** The fields of all seven keeps, each built when the camera first comes near it and hidden when it is far. */
export class Battlefield {
  readonly group = new THREE.Group();
  /** how many have been built so far */
  built = 0;
  private slots: (THREE.Group | null)[] = KEEPS.map(() => null);
  private stone = surfaceMaterial('stone', '#ffffff', true);
  private soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  private mud = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  constructor(private geo: Geo, readonly plan: Piece[] = planBattlefield(geo)) {
    this.group.name = 'battlefield';
  }

  /** Builds the field of keep `k` now, wherever the camera is. */
  build(k: number): THREE.Group {
    const have = this.slots[k];
    if (have) return have;
    const parts = fieldParts(this.geo, this.plan, k), field = new THREE.Group();
    field.name = `field ${KEEPS[k].id}`;
    const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false)!;
      for (const g of list) g.dispose();
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === this.stone) merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      field.add(mesh);
    };
    add(parts.stone, this.stone, 'field stone');
    add(parts.soft, this.soft, 'field gear');
    if (parts.ground) {
      const mesh = new THREE.Mesh(parts.ground, this.mud);
      mesh.name = 'field mud';
      mesh.receiveShadow = true;
      mesh.renderOrder = -1;
      field.add(mesh);
    }
    this.slots[k] = field;
    this.built++;
    this.group.add(field);
    return field;
  }

  /** Shows the fields near the camera, and builds at most one more that has come into range. */
  update(x: number, z: number) {
    let next = -1, nearest = FIELD_BUILD * FIELD_BUILD;
    KEEPS.forEach((s, k) => {
      const d2 = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z), field = this.slots[k];
      if (field) field.visible = d2 < FIELD_SEEN * FIELD_SEEN;
      else if (d2 < nearest) { nearest = d2; next = k; }
    });
    if (next >= 0) this.build(next);
  }
}
