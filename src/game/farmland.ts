import { REALM_DEFS, SITES, WATER_Y, roadDist, siteById, type Geo, type RealmId } from './geo';
import { Rng } from './rng';
import { woodAt } from './woods';
/** Valmora grows wheat, Eldwyn flax in blue flower, Hroth cuts hay. */
export type Crop = 'wheat' | 'flax' | 'hay';
const CROPS: Crop[] = ['wheat', 'flax', 'hay'];

export interface Field {
  realm: RealmId;
  crop: Crop;
  /** already harvested: stubble with the sheaves stood up in stooks to dry */
  cut: boolean;
  x: number; z: number;
  /** the bearing of the field's depth; its rows run across it */
  turn: number;
  /** half its width along the rows, and half its depth */
  w: number; d: number;
}

/** How many fields a town keeps, at most, and how close the nearest comes to its edge. */
const PER_TOWN = 4, OFF = 26;
/** Where Valmora's two orchards stand, and the bearing of their rows. */
export function orchards() {
  const town = siteById('town0');
  return [1.95, -2.15].map((bearing) => {
    const turn = town.facing + bearing;
    return { x: town.x + Math.cos(turn) * (town.flat + 46), z: town.z + Math.sin(turn) * (town.flat + 46), turn };
  });
}

const laid = new Map<number, Field[]>();

/** Every field in the world. Found once for a seed: on dry, gentle ground, clear of roads, orchards and each other. */
export function fields(geo: Geo): Field[] {
  const known = laid.get(geo.seed);
  if (known) return known;
  const out: Field[] = [];
  const groves = orchards();
  for (const realm of REALM_DEFS) {
    const town = siteById(`town${realm.id}`);
    const rng = new Rng(geo.seed * 23 + 11 + realm.id);
    let mine = 0;
    for (let tries = 0; tries < 160 && mine < PER_TOWN; tries++) {
      const th = rng.range(0, Math.PI * 2), w = rng.range(17, 27), d = rng.range(13, 20);
      const r = town.flat + OFF + d + rng.range(0, 70);
      const f: Field = { realm: realm.id, crop: CROPS[realm.id], cut: mine % 2 === 1, x: town.x + Math.cos(th) * r, z: town.z + Math.sin(th) * r, turn: th + rng.range(-0.25, 0.25), w, d };
      if (fits(geo, f, out, groves)) { out.push(f); mine++; }
    }
  }
  laid.set(geo.seed, out);
  return out;
}

/** A point of a field from its own coordinates: `u` along the rows, `v` across them. */
export function fieldPoint(f: Field, u: number, v: number) {
  const c = Math.cos(f.turn), s = Math.sin(f.turn);
  return { x: f.x + c * v - s * u, z: f.z + s * v + c * u };
}

function fits(geo: Geo, f: Field, others: Field[], groves: { x: number; z: number }[]) {
  let lo = Infinity, hi = -Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const p = fieldPoint(f, (i / 2) * (f.w + 3), (j / 2) * (f.d + 3));
    const h = geo.height(p.x, p.z);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
    // out in the open: a field is not cut from the middle of a wood
    if (roadDist(p.x, p.z) < 8 || geo.ridge(p.x, p.z) > 0.25 || woodAt(geo, p.x, p.z) > 0.3) return false;
    for (const s of SITES) if (Math.hypot(p.x - s.x, p.z - s.z) < s.flat + 8) return false;
  }
  // dry, below the snow, and no steeper than a cart can cross
  if (lo < 2 || hi > 24 || hi - lo > (f.w + f.d) * 0.16) return false;
  const reach = Math.hypot(f.w, f.d);
  for (const o of others) if (Math.hypot(o.x - f.x, o.z - f.z) < reach + Math.hypot(o.w, o.d) + 5) return false;
  for (const g of groves) if (Math.hypot(g.x - f.x, g.z - f.z) < reach + 30) return false;
  return true;
}

/** The field a place lies in, where in it, and how far inside its fence; null in open country. */
export function fieldAt(geo: Geo, x: number, z: number) {
  for (const f of fields(geo)) {
    const dx = x - f.x, dz = z - f.z;
    if (Math.abs(dx) > f.w + f.d || Math.abs(dz) > f.w + f.d) continue;
    const c = Math.cos(f.turn), s = Math.sin(f.turn);
    const v = dx * c + dz * s, u = -dx * s + dz * c;
    const edge = Math.min(f.w - Math.abs(u), f.d - Math.abs(v));
    if (edge > 0) return { field: f, u, v, edge };
  }
  return null;
}

export interface Farm {
  realm: RealmId;
  x: number;
  z: number;
  /** the bearing its mill looks: into the wind */
  face: number;
}

/** Where things stand in a farm's own frame (the mill at its origin), and the barn's size: x along its length, its door at +x. */
export const STEAD = { barn: { x: -4.5, z: 12.4, turn: 0.3 }, ricks: [[-11, 2.5], [-12.6, 6.4], [-8.5, -9.5]], cart: { x: 6.5, z: 9.5, turn: 2.2 }, pile: { x: -1.5, z: -7.5, turn: 0.4 } };
export const BARN = { w: 8.6, d: 6.2, door: 3.0 };
/** Each realm's mill at its foot: Valmora's tower, Eldwyn's smock and Hroth's post mill on its trestle. */
export const MILL_FOOT = [3.3, 3.1, 2.8];

/** The place in the world of a point in a farm's frame. */
export function fromFarm(f: Farm, lx: number, lz: number) {
  const cs = Math.cos(f.face), sn = Math.sin(f.face);
  return { x: f.x + lx * cs - lz * sn, z: f.z + lx * sn + lz * cs };
}

/** A farm's trodden yard, as a radius. The trees stand back from it by `YARD_TREES`. */
export const FARM = { yard: 17 };
/** Where the wind comes from: the gusts that cross the meadows run the other way (`blow` in the meadow's shader). */
export const WINDWARD = Math.atan2(0.4903, 0.8716);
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

