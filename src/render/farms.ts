/**
 * A farm for each realm's fields: a windmill on the best rise near them, its sails turning, with a
 * barn, ricks and a cart in its yard. Each realm builds its mill its own way: Valmora a whitewashed
 * stone tower with a gallery and canvas sails, Eldwyn an eight-sided timber mill under a thatched
 * cap with six narrow sails, Hroth a boarded box up on a trestle with shuttered sails and snow on
 * its roof. All three look into the wind the meadows lean from.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REALM_DEFS, SITES, WATER_Y, roadDist, siteById, type Geo, type RealmId } from '../game/geo';
import { hash2 } from '../game/rng';
import { ladder } from './battlefield';
import { drift, lump, paint } from './doorways';
import { fieldAt, fields, orchards } from './fields';
import { Kit, handcart, haycock, sack, stores, woodpile, type Bin } from './furniture';
import { REALM_LIGHT, glowing, type Lit } from './nightLights';
import { box, gable, lathe, pitched, rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundNet, groundY } from './terrain';
import { beam, spar } from './wayside';

export interface Farm {
  realm: RealmId;
  x: number;
  z: number;
  /** the bearing its mill looks: into the wind */
  face: number;
}

/** A farm's trodden yard, as a radius. The trees stand back from it by `YARD_TREES`. */
export const FARM = { yard: 17 };
/** Where the wind comes from: the gusts that cross the meadows run the other way (`blow` in the meadow's shader). */
export const WINDWARD = Math.atan2(0.4903, 0.8716);
/** Each realm's mill: where its windshaft comes out (ahead of its middle, and how high), and its sails. */
export const MILL = [
  { hub: { x: 3.3, y: 9.9 }, arms: 4, reach: 6.0, wide: 1.5 },
  { hub: { x: 3.35, y: 9.3 }, arms: 6, reach: 5.8, wide: 1.05 },
  { hub: { x: 3.05, y: 7.0 }, arms: 4, reach: 4.5, wide: 1.3 },
];
/** How far the windshaft is tipped up at the front, as every mill's is, so the sails clear its foot. */
export const SHAFT_TILT = 0.12;
/** Where the rest stands in a farm's own frame: +x the way the mill looks, +z to its right hand. */
export const STEAD = { barn: { x: -4.5, z: 12.4, turn: 0.3 }, ricks: [[-11, 2.5], [-12.6, 6.4], [-8.5, -9.5]], cart: { x: 6.5, z: 9.5, turn: 2.2 }, pile: { x: -1.5, z: -7.5, turn: 0.4 } };
/** The bearing each mill's door looks, in its own frame; Hroth's is at the back, up its ladder. */
export const DOOR = [0.5, -Math.PI / 4, Math.PI];

/** The place in the world of a point in a farm's frame. */
export function fromFarm(f: Farm, lx: number, lz: number) {
  const cs = Math.cos(f.face), sn = Math.sin(f.face);
  return { x: f.x + lx * cs - lz * sn, z: f.z + lx * sn + lz * cs };
}

/** How far round the sails have turned at time `t`: steadily, quicker as a gust comes through. */
export function sailTurn(t: number, realm: number) {
  const w = 0.11 + realm * 0.013;
  return (0.5 - realm * 0.05) * t - (0.2 / w) * Math.cos(w * t + realm * 2.1);
}

/**
 * Where each realm's farm stands: beside one of its fields, on the highest dry, gentle ground that
 * is clear of fields, orchards, roads and towns. The same every time: it rolls no dice.
 * `avoid` is whatever else stands in the country (camps, doorways, jetties).
 */
export function planFarms(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): Farm[] {
  const out: Farm[] = [], groves = orchards(), all = fields(geo);
  for (const realm of REALM_DEFS) {
    const town = siteById(`town${realm.id}`);
    let best: Farm | null = null, bestScore = -Infinity;
    const fits = (x: number, z: number) => {
      if (roadDist(x, z) < FARM.yard + 6) return -Infinity;
      for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + FARM.yard + 8) return -Infinity;
      for (const g of groves) if (Math.hypot(x - g.x, z - g.z) < FARM.yard + 30) return -Infinity;
      for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < FARM.yard + (a.r ?? 8)) return -Infinity;
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 25; k++) {
        const rad = k === 0 ? 0 : k < 9 ? FARM.yard * 0.5 : FARM.yard + 2, a = (k / (k < 9 ? 8 : 16)) * Math.PI * 2;
        const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad, h = geo.height(px, pz);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
        if (fieldAt(geo, px, pz)) return -Infinity;
      }
      // dry, below the snow line of the hills, and level enough to build on
      if (lo < WATER_Y + 2.2 || hi > 26 || hi - lo > 3.2 || geo.ridge(x, z) > 0.25) return -Infinity;
      // a mill wants height, and to be seen from the town
      return geo.height(x, z) - (hi - lo) * 1.5 - Math.hypot(x - town.x, z - town.z) * 0.02;
    };
    for (const f of all) {
      if (f.realm !== realm.id) continue;
      const reach = Math.hypot(f.w, f.d);
      for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, d = reach + FARM.yard + 4 + ring * 12;
        const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, score = fits(x, z);
        if (score > bestScore) { bestScore = score; best = { realm: realm.id, x, z, face: WINDWARD }; }
      }
    }
    if (best) out.push(best);
  }
  return out;
}

// --- building ----------------------------------------------------------------------------------

const WOOD = '#8a6c48', OLD_WOOD = '#6e5a44', DARK_WOOD = '#4c3a2a', IRON = '#55585c', DARK = '#17130f';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type BinName = 'stone' | 'plaster' | 'planks' | 'roof' | 'straw' | 'soft';
type Bins = Record<BinName, THREE.BufferGeometry[]>;
interface Stead { bins: Bins; sails: THREE.BufferGeometry[]; windows: { g: THREE.BufferGeometry; realm: RealmId }[]; lamp: THREE.Vector3 }

/** What each realm roofs with, and in what colour. */
const ROOF: { surface: 'tiles' | 'straw' | 'shingles'; colour: string }[] = [
  { surface: 'tiles', colour: '#e9cdbb' },
  { surface: 'straw', colour: '#ffffff' },
  { surface: 'shingles', colour: '#8b7f72' },
];
/** What the town's furniture is made of, in a farm's few surfaces. */
const KIT: Record<Bin, [BinName, string]> = {
  masonry: ['stone', '#a39c8d'], stone: ['stone', '#a39c8d'], darkStone: ['stone', '#6f6a62'], wood: ['soft', WOOD], darkWood: ['soft', DARK_WOOD],
  plank: ['planks', '#ffffff'], awning: ['soft', '#ffffff'], iron: ['soft', IRON], thatch: ['straw', '#ffffff'], roofsRed: ['roof', '#ffffff'], shingle: ['roof', '#ffffff'],
};

/** Ready to merge: its own corners, no UVs, and a colour (its own if it came with one). */
function ready(g: THREE.BufferGeometry, colour: string) {
  if (!g.attributes.color) return paint(g, colour);
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  if (!n.attributes.normal) n.computeVertexNormals();
  return n;
}

/** A door in a frame, standing on z = 0 and looking along +z, with a step before it. */
function door(b: Bins, w: number, h: number, place: (g: THREE.BufferGeometry) => THREE.BufferGeometry, frame = '#8f887a') {
  b.soft.push(place(paint(box(w, h, 0.1, 0, h / 2, 0.02), OLD_WOOD, 0.85)));
  for (const s of [-1, 1]) b.stone.push(place(paint(box(0.22, h + 0.2, 0.3, s * (w / 2 + 0.11), h / 2 + 0.1, 0), frame)));
  b.stone.push(place(paint(box(w + 0.6, 0.26, 0.34, 0, h + 0.13, 0), frame)));
  b.stone.push(place(paint(box(w + 0.5, 0.22, 0.8, 0, -0.08, 0.4), frame, 0.9)));
  for (const y of [h * 0.25, h * 0.75]) b.soft.push(place(paint(box(w - 0.1, 0.09, 0.03, 0, y, 0.09), IRON)));
}

/** A window standing on z = 0 and looking along +z: a dark opening by day, lit after dark. */
function windowAt(s: Stead, realm: RealmId, place: (g: THREE.BufferGeometry) => THREE.BufferGeometry, w = 0.55, h = 0.8) {
  s.windows.push({ g: place(box(w, h, 0.08, 0, 0, 0.03)), realm });
  s.bins.soft.push(place(paint(box(w + 0.2, 0.1, 0.16, 0, -h / 2 - 0.05, 0.05), OLD_WOOD)));
  s.bins.soft.push(place(paint(box(w + 0.2, 0.1, 0.16, 0, h / 2 + 0.05, 0.05), OLD_WOOD)));
}

/** The sails, about the end of the windshaft, turning in the xy plane with +z out in front. */
function sails(realm: RealmId) {
  const { arms, reach, wide } = MILL[realm], out: THREE.BufferGeometry[] = [];
  const cloth = realm === 0 ? '#ece5cf' : realm === 1 ? '#c9cfae' : '#7d6c5a';
  for (let k = 0; k < arms; k++) {
    const arm: THREE.BufferGeometry[] = [];
    arm.push(paint(box(0.17, reach + 0.2, 0.15, 0, reach / 2 + 0.1, 0), DARK_WOOD, 1.15));
    arm.push(paint(box(0.06, reach * 0.8, 0.05, wide, reach * 0.58, 0), WOOD, 0.9));
    for (let y = reach * 0.2; y < reach * 0.99; y += 0.62) arm.push(paint(box(wide, 0.05, 0.045, wide / 2, y, 0), WOOD, 0.8));
    if (realm === 2) {
      // Hroth: shutters of board, a few gone
      for (let y = reach * 0.2 + 0.31, i = 0; y < reach * 0.97; y += 0.62, i++) {
        if (hash2(k, i, 3301) < 0.16) continue;
        arm.push(paint(box(wide - 0.12, 0.52, 0.03, wide / 2 + 0.04, y, -0.04), cloth, 0.85 + hash2(k, i, 3302) * 0.3));
      }
    } else {
      // canvas laced to the frame, seen from both sides
      const y0 = reach * 0.2, y1 = reach * 0.97, x0 = 0.1, x1 = wide - 0.04, pos: number[] = [];
      const quad = (a: number[], c: number[], d: number[], e: number[]) => pos.push(...a, ...c, ...d, ...a, ...d, ...e, ...a, ...d, ...c, ...a, ...e, ...d);
      const rows = 4;
      for (let i = 0; i < rows; i++) {
        const ya = y0 + ((y1 - y0) * i) / rows, yb = y0 + ((y1 - y0) * (i + 1)) / rows, belly = (j: number) => -0.04 - Math.sin(((j + 0.0) / rows) * Math.PI) * 0.1;
        quad([x0, ya, belly(i)], [x1, ya, belly(i)], [x1, yb, belly(i + 1)], [x0, yb, belly(i + 1)]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      arm.push(paint(g, cloth, 0.95 + hash2(k, realm, 3303) * 0.1));
    }
    // each sail is set at a slant to the wind, and they stand evenly round the shaft
    for (const g of arm) out.push(g.rotateY(-0.2).rotateZ((k / arms) * Math.PI * 2));
  }
  out.push(paint(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 8).rotateX(Math.PI / 2), IRON, 1.1));
  out.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 2.6, 7).rotateX(Math.PI / 2).translate(0, 0, -1.4), DARK_WOOD));
  return out;
}

/** Valmora's: a whitewashed stone tower narrowing to a tiled cap, with a gallery to reef the sails from. */
function towerMill(s: Stead) {
  const b = s.bins, wash = '#ece6d6';
  const at = (y: number) => 3.3 - 1.05 * Math.max(0, (y - 0.7) / 8);
  b.stone.push(paint(new THREE.CylinderGeometry(3.45, 3.55, 2.2, 14).translate(0, -0.4, 0), '#a59d8c', 0.95, { colour: '#6f6a58', reach: 0.6 }));
  b.plaster.push(paint(lathe([[3.3, 0.7], [at(3), 3], [at(6), 6], [at(8.7), 8.7]], 14), wash, 1, { colour: '#a59c84', reach: 2.4 }));
  b.stone.push(paint(new THREE.CylinderGeometry(at(8.7) + 0.12, at(8.7) + 0.12, 0.3, 14).translate(0, 8.7, 0), '#a59d8c'));
  // the cap, turned to face the wind, and the windshaft out of its brow
  b.roof.push(paint(new THREE.ConeGeometry(2.75, 2.6, 14).translate(0, 10.15, 0), ROOF[0].colour));
  b.soft.push(paint(new THREE.ConeGeometry(0.14, 0.9, 5).translate(0, 11.8, 0), IRON));
  // the gallery: a deck on struts, railed
  const deck = 2.5, out = 4.4;
  b.planks.push(paint(new THREE.CylinderGeometry(out, out, 0.14, 14).translate(0, deck, 0), '#a48a62'));
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    if (k % 2 === 0) b.soft.push(paint(spar(V(c * (at(1.2) - 0.05), 1.2, sn * (at(1.2) - 0.05)), V(c * (out - 0.3), deck - 0.05, sn * (out - 0.3)), 0.07, 4), DARK_WOOD, 1.1));
    b.soft.push(paint(box(0.08, 0.95, 0.08, c * (out - 0.1), deck + 0.5, sn * (out - 0.1)), WOOD, 0.85));
    b.soft.push(paint(spar(V(c * (out - 0.1), deck + 0.95, sn * (out - 0.1)), V(Math.cos(a1) * (out - 0.1), deck + 0.95, Math.sin(a1) * (out - 0.1)), 0.04, 4), WOOD, 0.95));
  }
  // the tail pole the cap is hauled round by, down to the gallery
  b.soft.push(paint(spar(V(-2.2, 9.5, 0), V(-4.2, deck + 0.2, 0), 0.08), DARK_WOOD, 1.1));
  for (const z of [-1, 1]) b.soft.push(paint(spar(V(-1.2, 9.2, z * 1.9), V(-3.6, 4.2, z * 0.2), 0.05, 4), DARK_WOOD, 1.1));
  const face = (a: number, y: number) => (g: THREE.BufferGeometry) => g.translate(0, y, at(y) - 0.04).rotateY(a);
  door(b, 1.15, 2.1, (g) => g.translate(0, 0.7, at(0.9) - 0.02).rotateY(DOOR[0]));
  windowAt(s, 0, face(DOOR[0] + 3.1, 2.0));
  windowAt(s, 0, face(DOOR[0] - 0.9, 4.9));
  windowAt(s, 0, face(DOOR[0] + 1.5, 6.9), 0.5, 0.7);
}

/** Eldwyn's: eight-sided, boarded and mossed, under a thatched cap. */
function smockMill(s: Stead) {
  const b = s.bins, at = (y: number) => 3.1 - 1.1 * Math.max(0, (y - 0.9) / 7.6), flat = Math.cos(Math.PI / 8);
  b.stone.push(paint(new THREE.CylinderGeometry(3.3, 3.45, 2.4, 8).translate(0, -0.3, 0), '#8c917d', 0.95, { colour: '#5f7440', reach: 1.0 }));
  b.planks.push(paint(new THREE.CylinderGeometry(at(8.5), 3.1, 7.6, 8).translate(0, 4.7, 0), '#b9ae88', 1, { colour: '#6f8f47', reach: 3.2 }));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8, c = Math.cos(a), sn = Math.sin(a);
    b.soft.push(paint(spar(V(c * 3.12, 0.9, sn * 3.12), V(c * (at(8.5) + 0.02), 8.5, sn * (at(8.5) + 0.02)), 0.09, 4), DARK_WOOD, 1.2));
  }
  b.soft.push(paint(new THREE.CylinderGeometry(at(8.5) + 0.2, at(8.5) + 0.2, 0.22, 8).translate(0, 8.5, 0), DARK_WOOD, 1.25));
  b.straw.push(paint(rough(new THREE.SphereGeometry(2.45, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(0, 8.6, 0), 0.06, 41), '#ffffff'));
  b.soft.push(paint(lump(0.5, 42, 0.7).translate(-0.6, 10.5, 0.4), '#6f9a4c'));
  b.soft.push(paint(spar(V(-2.0, 9.2, 0), V(-5.6, 0.5, 0), 0.08), DARK_WOOD, 1.1));
  for (const z of [-1, 1]) b.soft.push(paint(spar(V(-1.0, 9.0, z * 1.7), V(-4.3, 3.6, z * 0.15), 0.05, 4), DARK_WOOD, 1.1));
  // set in the flats of the eight sides
  const face = (side: number, y: number) => (g: THREE.BufferGeometry) => g.rotateX(-0.143).translate(0, y, at(y) * flat - 0.03).rotateY(-(side / 8) * Math.PI * 2 + Math.PI / 2);
  door(b, 1.1, 2.0, (g) => g.rotateX(-0.143).translate(0, 0.9, at(1.9) * flat + 0.12).rotateY(-(3 / 8) * Math.PI * 2 + Math.PI / 2), '#7d8270');
  windowAt(s, 1, face(7, 3.0));
  windowAt(s, 1, face(1, 5.4), 0.5, 0.7);
  windowAt(s, 1, face(5, 6.6), 0.5, 0.7);
}

/** Hroth's: the whole mill is a boarded box that turns on one post, held up by a trestle. */
function postMill(s: Stead) {
  const b = s.bins, foot = 2.8, top = 7.7, long = 4.4, across = 3.3;
  // the trestle: cross-trees on stone piers, quarter bars up to the post
  b.soft.push(paint(new THREE.CylinderGeometry(0.34, 0.4, foot + 0.6, 8).translate(0, (foot + 0.6) / 2, 0), DARK_WOOD, 1.2));
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    b.soft.push(paint(beam(5.6, 0.34, 0.34, 51).translate(0, 0.25, 0).rotateY(turn), DARK_WOOD, 1.1));
    for (const e of [-1, 1]) {
      const c = Math.cos(turn) * e, sn = -Math.sin(turn) * e;
      b.soft.push(paint(spar(V(c * 2.5, 0.5, sn * 2.5), V(c * 0.2, foot - 0.3, sn * 0.2), 0.13, 5), DARK_WOOD, 1.05));
      b.stone.push(paint(rough(box(0.9, 1.9, 0.9, c * 2.6, -0.65, sn * 2.6), 0.05, 52), '#787c82', 0.9, { colour: '#eef2f5', reach: 0.5 }));
    }
  }
  // the buck: weatherboarded, a steep roof over it, snow on the roof
  b.planks.push(paint(box(long, top - foot, across, 0, (top + foot) / 2, 0), '#a39384'));
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.soft.push(paint(box(0.16, top - foot, 0.16, x * (long / 2), (top + foot) / 2, z * (across / 2)), DARK_WOOD, 1.1));
  for (const x of [-1, 1]) b.planks.push(paint(gable(across, 0.14, 1.9).rotateY(Math.PI / 2).translate(x * (long / 2 - 0.07), top, 0), '#a39384'));
  b.roof.push(paint(pitched(across + 0.6, long + 0.7, 1.9).rotateY(Math.PI / 2).translate(0, top, 0), ROOF[2].colour));
  b.soft.push(paint(pitched(across + 0.3, long + 0.5, 1.9, 0.14).rotateY(Math.PI / 2).translate(0, top + 0.2, 0), '#f1f5f8'));
  b.soft.push(paint(drift(1.5, 53).scale(1.4, 0.8, 0.5).translate(0, top + 1.85, 0), '#f4f7fa'));
  // the door is at the back, up a ladder; the tail pole comes down beside it
  const back = (g: THREE.BufferGeometry) => g.rotateY(-Math.PI / 2);
  b.soft.push(back(paint(box(0.95, 1.9, 0.08, 0, foot + 1.0, long / 2 + 0.02), OLD_WOOD, 0.8)));
  b.soft.push(back(paint(box(1.6, 0.1, 1.0, 0, foot, long / 2 + 0.5), WOOD, 0.9)));
  for (const g of ladder(4.4, 54)) { g.lookAt(V(0, foot + 0.1, -2.6)); b.soft.push(back(g.translate(0, 0, long / 2 + 3.5))); }
  b.soft.push(paint(spar(V(-long / 2, foot + 0.3, 0.9), V(-6.4, 0.7, 1.3), 0.09), DARK_WOOD, 1.1));
  const face = (a: number, y: number, out: number) => (g: THREE.BufferGeometry) => g.translate(0, y, out).rotateY(a);
  windowAt(s, 2, face(0, 5.4, across / 2), 0.5, 0.6);
  windowAt(s, 2, face(Math.PI, 4.6, across / 2), 0.5, 0.6);
  windowAt(s, 2, face(Math.PI, 6.4, across / 2), 0.5, 0.6);
}

/** A barn, its ridge along x and its doors open in the +x gable: hay inside, a loft door above. */
function barn(s: Stead, realm: RealmId, sink: number) {
  const b = s.bins, w = 8.6, d = 6.2, h = 3.1, rise = 2.9, boards = realm === 0 ? '#d2b78c' : realm === 1 ? '#bcb18b' : '#a39384';
  b.stone.push(paint(box(w + 0.3, 0.6 + sink, d + 0.3, 0, 0.3 - sink / 2, 0), realm === 0 ? '#a59d8c' : realm === 1 ? '#8c917d' : '#787c82', 0.92));
  for (const z of [-1, 1]) b.planks.push(paint(box(w, h, 0.2, 0, 0.6 + h / 2, z * (d / 2 - 0.1)), boards));
  b.planks.push(paint(box(0.2, h, d, -w / 2 + 0.1, 0.6 + h / 2, 0), boards));
  // the doorway end: a panel each side of the opening and a beam over it
  const gap = 3.0;
  for (const z of [-1, 1]) b.planks.push(paint(box(0.2, h, (d - gap) / 2, w / 2 - 0.1, 0.6 + h / 2, z * (gap / 2 + (d - gap) / 4)), boards));
  b.soft.push(paint(box(0.3, 0.3, gap + 0.4, w / 2 - 0.1, 0.6 + h - 0.15, 0), DARK_WOOD, 1.2));
  for (const x of [-1, 1]) b.planks.push(paint(gable(d, 0.2, rise).rotateY(Math.PI / 2).translate(x * (w / 2 - 0.1), 0.6 + h, 0), boards, 0.95));
  b.soft.push(paint(box(0.06, 1.0, 0.9, w / 2 + 0.02, 0.6 + h + 0.9, 0), OLD_WOOD, 0.8));
  // inside: the dark, and the hay it is full of
  b.soft.push(paint(box(0.1, h - 0.1, gap, w / 2 - 2.6, 0.6 + h / 2, 0), DARK));
  b.soft.push(paint(box(2.4, 0.06, gap, w / 2 - 1.3, 0.63, 0), '#5b4a36'));
  b.straw.push(paint(rough(new THREE.SphereGeometry(1.5, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 0.95).translate(w / 2 - 1.9, 0.6, 0.1), 0.1, 61), '#ffffff'));
  // the leaves of the door, thrown back against the wall
  for (const z of [-1, 1]) {
    b.soft.push(paint(box(0.08, h - 0.4, gap / 2, 0, 0, 0).rotateY(z * 1.25).translate(w / 2 + 0.55, 0.6 + (h - 0.4) / 2, z * (gap / 2 + 0.62)), OLD_WOOD, 0.9));
    b.soft.push(paint(box(0.1, 0.1, gap / 2 - 0.1, 0, 0, 0).rotateX(z * 0.9).rotateY(z * 1.25).translate(w / 2 + 0.6, 0.6 + (h - 0.4) / 2, z * (gap / 2 + 0.62)), DARK_WOOD, 1.2));
  }
  const roof = pitched(d + 1.0, w + 0.9, rise, 0.24).rotateY(Math.PI / 2).translate(0, 0.6 + h, 0);
  (realm === 1 ? b.straw : b.roof).push(paint(roof, ROOF[realm].colour));
  if (realm === 2) b.soft.push(paint(pitched(d + 0.6, w + 0.6, rise, 0.14).rotateY(Math.PI / 2).translate(0, 0.6 + h + 0.24, 0), '#f1f5f8'));
}

/** Everything of one farm, in the world, as the lists of shapes each surface takes. */
export function farmParts(geo: Geo, f: Farm): Stead {
  const s: Stead = { bins: { stone: [], plaster: [], planks: [], roof: [], straw: [], soft: [] }, sails: [], windows: [], lamp: V(0, 0, 0) };
  const local: Stead = { bins: { stone: [], plaster: [], planks: [], roof: [], straw: [], soft: [] }, sails: [], windows: [], lamp: s.lamp };
  const names = Object.keys(s.bins) as BinName[];
  /** The lowest and highest ground under a footprint `rad` round a point of the farm's frame. */
  const under = (lx: number, lz: number, rad: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : rad, p = fromFarm(f, lx + Math.cos(a) * r, lz + Math.sin(a) * r), y = groundY(geo, p.x, p.z);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return { lo, hi };
  };
  /** Moves what was built in `local` about its own foot to (`lx`, `lz`) of the farm, turned, at height `y`. */
  const settle = (lx: number, lz: number, turn: number, y: number) => {
    const p = fromFarm(f, lx, lz), place = (g: THREE.BufferGeometry) => g.rotateY(turn - f.face).translate(p.x, y, p.z);
    for (const n of names) { for (const g of local.bins[n]) s.bins[n].push(place(g)); local.bins[n] = []; }
    for (const w of local.windows) s.windows.push({ g: place(w.g), realm: w.realm });
    local.windows = [];
  };
  const kit = (k: Kit, lx: number, lz: number, turn = 0) => {
    for (const part of k.solids) { const [bin, colour] = KIT[part.bin]; local.bins[bin].push(ready(part.g, colour)); }
    const p = fromFarm(f, lx, lz);
    settle(lx, lz, turn, groundY(geo, p.x, p.z) - 0.03);
  };

  // the mill stands on the high side of its footprint, its footing going down past the low side
  const mill = under(0, 0, 3.6), y0 = mill.hi - 0.25;
  if (f.realm === 0) towerMill(local); else if (f.realm === 1) smockMill(local); else postMill(local);
  settle(0, 0, 0, y0);
  // sacks waiting at its door, and a lantern over it
  // (a door at bearing `a` looks along (sin a, cos a) of the farm's frame)
  const da = DOOR[f.realm], out = { x: Math.sin(da), z: Math.cos(da) }, side = { x: out.z, z: -out.x };
  const sacks = f.realm === 2 ? { x: -6.4, z: -1.7 } : { x: out.x * 4.3 + side.x * 1.5, z: out.z * 4.3 + side.z * 1.5 };
  [[0, 0, 0.3], [0.7, 0.25, 1.4], [0.3, 0.75, 2.5]].forEach(([dx, dz, turn], i) => kit(sack(70 + f.realm * 5 + i), sacks.x + dx, sacks.z + dz, turn));
  const lampAt = f.realm === 2 ? { x: -2.35, y: 5.7, z: 0.9 } : { x: out.x * 3.3 - side.x * 0.95, y: 3.2, z: out.z * 3.3 - side.z * 0.95 };
  const lp = fromFarm(f, lampAt.x, lampAt.z);
  s.lamp.set(lp.x, y0 + lampAt.y, lp.z);
  s.bins.soft.push(paint(box(0.3, 0.06, 0.3, 0, 0.2, 0), IRON).translate(lp.x, y0 + lampAt.y, lp.z));

  // the barn, on a footing that takes up whatever slope it stands across
  const B = STEAD.barn, bg = under(B.x, B.z, 5);
  barn(local, f.realm, bg.hi - bg.lo + 0.4);
  settle(B.x, B.z, B.turn, bg.hi - 0.35);
  // ricks, the cart, firewood and stores against the barn
  STEAD.ricks.forEach(([lx, lz], i) => kit(haycock(80 + f.realm * 7 + i), lx, lz, i));
  kit(handcart(90 + f.realm), STEAD.cart.x, STEAD.cart.z, STEAD.cart.turn);
  kit(woodpile(95 + f.realm), STEAD.pile.x, STEAD.pile.z, STEAD.pile.turn);
  kit(stores(97 + f.realm), B.x + 5.6, B.z - 4.0, 0.6);
  // a trough
  local.bins.planks.push(paint(box(2.2, 0.5, 0.7, 0, 0.35, 0), '#8a7658'));
  local.bins.soft.push(paint(box(2.0, 0.04, 0.5, 0, 0.56, 0), '#3d4f55'));
  for (const x of [-0.8, 0.8]) local.bins.soft.push(paint(box(0.16, 0.3, 0.8, x, 0.05, 0), DARK_WOOD));
  const tp = fromFarm(f, 4.5, -8.5);
  settle(4.5, -8.5, 0.5, groundY(geo, tp.x, tp.z));

  s.sails = sails(f.realm);
  return s;
}

/** The trodden earth of a farm's yard, laid on the ground. */
function yardGround(geo: Geo, f: Farm) {
  const earth = new THREE.Color(f.realm === 2 ? '#7f786c' : '#8a7654'), dark = new THREE.Color('#5f4f3a');
  const net = groundNet(geo, f.x, f.z, FARM.yard + 3, (x, z, out) => {
    const d = Math.hypot(x - f.x, z - f.z), n = hash2(Math.round(x * 2), Math.round(z * 2), 733);
    out.copy(earth).lerp(dark, n * 0.5);
    return Math.max(0, Math.min(1, (FARM.yard - 1 - d + (n - 0.5) * 5) / 6)) * (0.5 + n * 0.3);
  });
  if (!net.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(net.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(net.col, 4));
  g.computeVertexNormals();
  return g;
}

/** Every farm: its buildings, its yard, and its sails, which `update` turns. */
export class Farms {
  readonly group = new THREE.Group();
  readonly sails: THREE.Mesh[] = [];

  constructor(geo: Geo, lit: Lit, readonly farms: Farm[] = planFarms(geo)) {
    this.group.name = 'farms';
    const soft = new THREE.MeshLambertMaterial({ vertexColors: true });
    const surfaces: Record<Exclude<BinName, 'soft' | 'roof'>, THREE.Material> = {
      stone: surfaceMaterial('stone', '#ffffff', true), plaster: surfaceMaterial('plaster', '#ffffff', true),
      planks: surfaceMaterial('planks', '#ffffff', true), straw: surfaceMaterial('straw', '#ffffff', true),
    };
    const roofs = ROOF.map((r) => (r.surface === 'straw' ? surfaces.straw : surfaceMaterial(r.surface, '#ffffff', true)));
    const earth = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const f of farms) {
      const parts = farmParts(geo, f), stead = new THREE.Group();
      stead.name = `farm ${REALM_DEFS[f.realm].name}`;
      stead.userData.realm = f.realm;
      const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string) => {
        if (!list.length) return;
        const merged = mergeGeometries(list, false)!;
        for (const g of list) g.dispose();
        // a surface is laid by the way each face looks: a face must look one way all over
        if (material !== soft) merged.computeVertexNormals();
        const mesh = new THREE.Mesh(merged, material);
        mesh.name = name;
        mesh.castShadow = mesh.receiveShadow = true;
        stead.add(mesh);
      };
      add(parts.bins.stone, surfaces.stone, 'farm stone');
      add(parts.bins.plaster, surfaces.plaster, 'farm plaster');
      add(parts.bins.planks, surfaces.planks, 'farm boards');
      add(parts.bins.straw, surfaces.straw, 'farm thatch');
      add(parts.bins.roof, roofs[f.realm], 'farm roof');
      add(parts.bins.soft, soft, 'farm gear');
      const yard = yardGround(geo, f);
      if (yard) {
        const mesh = new THREE.Mesh(yard, earth);
        mesh.name = 'farm yard';
        mesh.receiveShadow = true;
        mesh.renderOrder = -1;
        stead.add(mesh);
      }
      // the sails are their own mesh, hung on the end of the windshaft
      const m = MILL[f.realm], hub = fromFarm(f, m.hub.x, 0);
      const sail = new THREE.Mesh(mergeGeometries(parts.sails, false)!, soft);
      for (const g of parts.sails) g.dispose();
      sail.name = 'sails';
      sail.userData.realm = f.realm;
      sail.castShadow = true;
      sail.position.set(hub.x, millFoot(geo, f) + m.hub.y, hub.z);
      sail.rotation.set(-SHAFT_TILT, Math.PI / 2 - f.face, 0, 'YXZ');
      stead.add(sail);
      this.sails.push(sail);
      this.group.add(stead);
      // windows lit after dark, and the lantern over the door
      const light = REALM_LIGHT[f.realm];
      for (const w of parts.windows) lit.glow.push(glowing(w.g, light, '#1b1713', 1.8));
      const lamp = parts.lamp;
      lit.glow.push(glowing(new THREE.BoxGeometry(0.2, 0.28, 0.2).translate(lamp.x, lamp.y, lamp.z), light, '#b9b29a'));
      lit.halos.push({ x: lamp.x, y: lamp.y, z: lamp.z, color: light, size: 3.6 });
      lit.pools.push({ x: lamp.x, y: groundY(geo, lamp.x, lamp.z) + 0.08, z: lamp.z, color: light, radius: 7 });
      lit.sources.push({ x: lamp.x, y: lamp.y, z: lamp.z, color: light, power: 18 });
    }
  }

  /** Turns the sails. */
  update(t: number) {
    for (const s of this.sails) s.rotation.z = sailTurn(t, s.userData.realm);
  }
}

/** The height a farm's mill is built up from: the high side of the ground under it. */
export function millFoot(geo: Geo, f: Farm) {
  let hi = -Infinity;
  for (let k = 0; k < 9; k++) {
    const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : 3.6, p = fromFarm(f, Math.cos(a) * r, Math.sin(a) * r);
    hi = Math.max(hi, groundY(geo, p.x, p.z));
  }
  return hi - 0.25;
}
