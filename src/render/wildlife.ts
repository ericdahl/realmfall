/**
 * Animals that are only there to be seen. Deer keep to the edge of the woods in small herds, a stag
 * with his hinds and now and then a fawn; in Hroth's snow they are pale reindeer. Hares sit in the
 * open, brown in the green realms and white in the north. Heads come up when the hero walks near,
 * and nearer still they are gone: a herd bounds off together and settles a long bowshot away, a
 * hare zigzags off and freezes. Left alone, they drift back to where they like to be.
 *
 * Like the farm's flocks it is all for show: the simulation knows nothing of them, they stop
 * nobody, nothing can be done to them, and so they may roll their own dice.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, KEEP_HALF, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, sectorOf, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { paint } from './doorways';
import { fieldAt } from './fields';
import { box, rough } from './shapes';
import { groundY } from './terrain';
import { woodAt } from './woods';

export type WildKind = 'stag' | 'hind' | 'fawn' | 'hare';
/** A herd of deer, or a hare or two, and the place they like to be. `land` is the realm, or -1 on the frontier. */
export interface WildHerd { deer: boolean; land: number; snow: boolean; x: number; z: number }
/** One animal and where it stands when nothing troubles it. `n` is its own number, 0..1. */
export interface Wild { herd: number; kind: WildKind; x: number; z: number; turn: number; n: number }
export interface WildPlan { herds: WildHerd[]; beasts: Wild[] }

/** How many there are, and how far their homes keep from roads, towns and each other. */
export const WILD = {
  herds: [4, 4, 4], frontierHerds: 2, hares: [10, 10, 10],
  wood: 25, road: 40, site: 80, apart: 90, hareRoad: 12, hareSite: 30, hareApart: 30,
};
/** How each sort behaves: how near the hero may come before heads go up and before they bolt, how fast they go, how far they flee and how far from their place they stray. */
export const WILD_WAYS = {
  deer: { wary: 45, scare: 28, run: 11, trot: 3.2, walk: 0.8, flee: [60, 80], tether: 9, settle: 25 },
  hare: { wary: 16, scare: 9, run: 9, trot: 2.6, walk: 0.7, flee: [22, 28], tether: 6, settle: 18 },
};
/** How big each stands beside a hind. */
export const WILD_SIZE: Record<WildKind, number> = { stag: 1.14, hind: 1, fawn: 0.6, hare: 1.25 };

const slopeAt = (geo: Geo, x: number, z: number, h: number) => Math.max(Math.abs(geo.height(x + 1.5, z) - h), Math.abs(geo.height(x - 1.5, z) - h), Math.abs(geo.height(x, z + 1.5) - h), Math.abs(geo.height(x, z - 1.5) - h)) / 1.5;

/** Whether a wild thing may set foot here: dry, not too steep, and outside every town and keep. */
export function roams(geo: Geo, x: number, z: number) {
  const h = geo.height(x, z);
  if (h < WATER_Y + 0.6 || Math.hypot(x, z) > WORLD_R - 60) return false;
  if (slopeAt(geo, x, z, h) > 0.6) return false;
  for (const s of SITES) {
    if (s.kind === 'gate') continue;
    if (Math.hypot(x - s.x, z - s.z) < (s.kind === 'town' ? s.flat + 6 : KEEP_HALF + 8)) return false;
  }
  return true;
}

/**
 * Where everything lives. Deer homes are open ground with thick wood within a few bounds of it;
 * hares take any gentle open ground. Both keep off the roads and the crops and well away from
 * towns, keeps and whatever is in `avoid`. None of the world's dice are rolled.
 */
export function planWildlife(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): WildPlan {
  const herds: WildHerd[] = [], beasts: Wild[] = [];
  const open = (x: number, z: number) => {
    if (!roams(geo, x, z) || woodAt(geo, x, z) > 0.12 || fieldAt(geo, x, z) || geo.ridge(x, z) > 0.14) return false;
    const h = geo.height(x, z);
    return h > WATER_Y + 1.2 && h < 34 && slopeAt(geo, x, z, h) < 0.35;
  };
  const clear = (x: number, z: number, road: number, site: number, apart: number, deer: boolean) => {
    if (roadDist(x, z) < road) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + site) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 10) + (deer ? 12 : 4)) return false;
    for (const o of herds) if (o.deer === deer && Math.hypot(x - o.x, z - o.z) < apart) return false;
    return true;
  };
  const edge = (x: number, z: number) => {
    // thick wood near by, and room to graze round about
    let wood = false, room = 0;
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6;
      if (woodAt(geo, x + Math.cos(a) * WILD.wood, z + Math.sin(a) * WILD.wood) > 0.45) wood = true;
      if (k % 2 === 0 && open(x + Math.cos(a) * 8, z + Math.sin(a) * 8)) room++;
    }
    return wood && room >= 5;
  };
  const inRealm = (realm: number, salt: number) => (k: number): [number, number] => {
    const r = REALM_DEFS[realm];
    const a = r.angle + (hash2(k, realm, geo.seed + salt) - 0.5) * 1.9, rad = FRONTIER_R + 60 + hash2(k, realm, geo.seed + salt + 1) * (WORLD_R - 200 - FRONTIER_R);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  };
  const onFrontier = (k: number): [number, number] => {
    const a = hash2(k, 7, geo.seed + 933) * Math.PI * 2, rad = 100 + hash2(k, 7, geo.seed + 934) * (FRONTIER_R - 160);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  };
  const settle = (deer: boolean, land: number, want: number, at: (k: number) => [number, number], green = false) => {
    let got = 0;
    for (let k = 0; k < 2400 && got < want; k++) {
      const [x, z] = at(k), snow = sectorOf(x, z) === 2;
      if (green && snow) continue;
      if (!open(x, z)) continue;
      if (deer ? !clear(x, z, WILD.road, WILD.site, WILD.apart, true) || !edge(x, z) : !clear(x, z, WILD.hareRoad, WILD.hareSite, WILD.hareApart, false)) continue;
      const hi = herds.length, seed = geo.seed + 5200 + hi * 41, mine: Wild[] = [];
      const size = deer ? 3 + Math.floor(hash2(hi, 1, seed) * 3) : hash2(hi, 1, seed) < 0.3 ? 2 : 1;
      for (let j = 0; j < 200 && mine.length < size; j++) {
        const a = hash2(j, 2, seed) * Math.PI * 2, r = deer ? 1.5 + Math.sqrt(hash2(j, 3, seed)) * 7 : hash2(j, 3, seed) * 2.5;
        const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
        if (!roams(geo, bx, bz) || woodAt(geo, bx, bz) > 0.3 || fieldAt(geo, bx, bz) || mine.some((o) => Math.hypot(o.x - bx, o.z - bz) < (deer ? 2.6 : 0.9))) continue;
        const kind: WildKind = !deer ? 'hare' : mine.length === 0 ? 'stag' : mine.length >= 3 && hash2(j, 4, seed) < 0.6 ? 'fawn' : 'hind';
        mine.push({ herd: hi, kind, x: bx, z: bz, turn: hash2(j, 5, seed) * Math.PI * 2, n: hash2(j, 6, seed) });
      }
      if (mine.length < (deer ? 3 : 1)) continue;
      herds.push({ deer, land, snow, x, z });
      beasts.push(...mine);
      got++;
    }
  };
  REALM_DEFS.forEach((r) => settle(true, r.id, WILD.herds[r.id], inRealm(r.id, 921)));
  settle(true, -1, WILD.frontierHerds, onFrontier, true);
  REALM_DEFS.forEach((r) => settle(false, r.id, WILD.hares[r.id], inRealm(r.id, 941)));
  return { herds, beasts };
}

// Coats go on by instance, so the shapes are painted in greys: 1 is the coat, more is paler, less darker.
const COAT = '#ffffff', PALE = 1.5, DARK = 0.32;
const blob = (r: number, sx: number, sy: number, sz: number, seed: number, detail = 1) => rough(new THREE.IcosahedronGeometry(r, detail).scale(sx, sy, sz), r * 0.08, seed);
function fuse(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Pales a shape toward its underside: full coat at `hi` and above, `by` times as light at `lo` and below. */
function countershade<G extends THREE.BufferGeometry>(g: G, lo: number, hi: number, by = PALE): G {
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (by - 1) * Math.max(0, Math.min(1, (hi - p.getY(i)) / (hi - lo)));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** Where a deer's neck leaves its shoulders, where each leg hangs from, and how long a leg is. */
export const DEER = {
  neck: new THREE.Vector3(0.44, 1.0, 0), leg: 0.68,
  hips: [[0.36, 0.11], [0.36, -0.11], [-0.4, 0.12], [-0.4, -0.12]] as const,
};

/** A deer without its head or legs, standing at the origin and looking along +x. */
export function deerBody(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [], up = 0.9;
  g.push(countershade(paint(blob(0.23, 2.35, 1.0, 0.8, 31).translate(0, up, 0), COAT), up - 0.2, up - 0.02));
  g.push(countershade(paint(blob(0.21, 1.1, 1.2, 0.86, 33, 0).translate(0.36, up + 0.02, 0), COAT, 0.96), up - 0.2, up - 0.02, 1.3));
  g.push(countershade(paint(blob(0.22, 1.15, 1.12, 0.92, 35, 0).translate(-0.38, up + 0.03, 0), COAT, 1.03), up - 0.2, up - 0.02, 1.3));
  // the pale of the rump, with its short tail
  g.push(paint(box(0.07, 0.22, 0.26, -0.625, up + 0.02, 0), COAT, PALE * 1.2));
  g.push(paint(box(0.06, 0.13, 0.07, -0.68, up + 0.1, 0), COAT, 0.7));
  return fuse(g);
}

/** Its neck and head from where the neck leaves the shoulders, looking along +x. Antlers are drawn apart. */
export function deerHead(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(paint(new THREE.CylinderGeometry(0.068, 0.12, 0.5, 6).translate(0, 0.23, 0).rotateZ(-0.5), COAT, 0.98));
  // the throat is pale
  g.push(paint(box(0.04, 0.34, 0.1, 0.085, 0.2, 0).rotateZ(-0.5), COAT, PALE));
  g.push(paint(new THREE.CylinderGeometry(0.036, 0.082, 0.3, 6).rotateZ(-Math.PI / 2 - 0.22).translate(0.36, 0.42, 0), COAT, 0.94));
  g.push(paint(box(0.04, 0.045, 0.06, 0.5, 0.385, 0), COAT, DARK));
  for (const side of [-1, 1]) g.push(paint(new THREE.ConeGeometry(0.045, 0.16, 4).translate(0, 0.08, 0).rotateX(side * 0.95).rotateZ(0.35).translate(0.22, 0.47, side * 0.06), COAT, 1.12));
  return fuse(g);
}

/** A leg, an antler's beam or one of its tines: a stick hanging from the origin, one long and one thick, thinning to its tip. */
export function stick(): THREE.BufferGeometry {
  return paint(new THREE.CylinderGeometry(1, 0.5, 1, 5).translate(0, -0.5, 0), COAT);
}

/** A hare sitting at the origin, looking along +x. */
export function hareBody(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(countershade(paint(blob(0.1, 1.7, 1.0, 1.0, 41, 0).translate(0, 0.11, 0), COAT), 0.03, 0.12, 1.3));
  g.push(paint(blob(0.062, 1.2, 1.0, 0.95, 43, 0).translate(0.17, 0.2, 0), COAT, 1.04));
  for (const side of [-1, 1]) g.push(paint(box(0.035, 0.15, 0.02, 0, 0.075, 0).rotateZ(0.3).translate(0.15, 0.25, side * 0.03), COAT, 0.86));
  g.push(paint(box(0.05, 0.05, 0.06, -0.17, 0.12, 0), COAT, PALE));
  return fuse(g);
}

/** One side's antler in the head's frame, as sticks: [where it starts, which way it goes, how long, how thick]. */
const TINES: [number[], number[], number, number][] = [
  [[0.2, 0.5, 0.05], [-0.35, 1, 0.5], 0.36, 0.022],
  [[0.1, 0.78, 0.2], [0.55, 1, 0.25], 0.22, 0.016],
  [[0.1, 0.78, 0.2], [-0.6, 0.9, 0.1], 0.24, 0.016],
  [[0.22, 0.54, 0.07], [1, 0.45, 0.35], 0.17, 0.015],
];
const DOWN = new THREE.Vector3(0, -1, 0);
/** A stag's antlers as eight sticks in his head's frame. */
export const ANTLERS: THREE.Matrix4[] = [-1, 1].flatMap((side) => TINES.map(([from, way, long, thick]) => {
  const q = new THREE.Quaternion().setFromUnitVectors(DOWN, new THREE.Vector3(way[0], way[1], way[2] * side).normalize());
  return new THREE.Matrix4().compose(new THREE.Vector3(from[0], from[1], from[2] * side), q, new THREE.Vector3(thick, long, thick));
}));

export type WildMood = 'graze' | 'look' | 'walk' | 'run';
/** An animal as it is this moment. */
export interface WildLive {
  b: Wild; deer: boolean;
  /** where it stands in its herd, from the herd's place */
  ox: number; oz: number;
  x: number; z: number; y: number; heading: number; goal: number; mood: WildMood; timer: number;
  /** how far its head is lifted, where it is in its stride, how fast it is going, and how long it has run */
  pitch: number; stride: number; speed: number; ran: number; moved: boolean; trot: boolean;
}
/** A herd as it is this moment: where it has taken itself to, and how long since anything startled it. */
export interface LiveHerd { herd: WildHerd; live: WildLive[]; hx: number; hz: number; calm: number; fleeing: boolean }

export function rouseHerd(geo: Geo, herd: WildHerd, beasts: Wild[]): LiveHerd {
  return {
    herd, hx: herd.x, hz: herd.z, calm: 99, fleeing: false,
    live: beasts.map((b) => ({
      b, deer: herd.deer, ox: b.x - herd.x, oz: b.z - herd.z, x: b.x, z: b.z, y: groundY(geo, b.x, b.z), heading: b.turn, goal: b.turn,
      mood: 'graze' as WildMood, timer: 1 + b.n * 8, pitch: herd.deer ? -1.9 : 0, stride: b.n * 6, speed: 0, ran: 0, moved: false, trot: false,
    })),
  };
}

const VEER = [0, 0.7, -0.7, 1.4, -1.4, 2.3, -2.3];
const turnTo = (from: number, to: number, by: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-by, Math.min(by, d));
};

/**
 * A herd for one frame. A hero too near any one of them sends them all off together to a place
 * well away from him; one merely near brings their heads up. Otherwise each grazes, wanders and
 * keeps its place in the herd, and when they have been left alone a while they go home.
 */
export function stepHerd(h: LiveHerd, dt: number, t: number, hero: { x: number; z: number } | null, geo: Geo, rand: () => number = Math.random) {
  const ways = h.herd.deer ? WILD_WAYS.deer : WILD_WAYS.hare;
  let near = Infinity, cx = 0, cz = 0;
  for (const l of h.live) {
    cx += l.x / h.live.length; cz += l.z / h.live.length;
    if (hero) near = Math.min(near, Math.hypot(l.x - hero.x, l.z - hero.z));
  }
  h.calm += dt;
  if (hero && near < ways.scare && (!h.fleeing || h.calm > 1.5)) {
    const away = Math.atan2(cz - hero.z, cx - hero.x), far = ways.flee[0] + rand() * (ways.flee[1] - ways.flee[0]);
    // straight away from him if there is ground to stand on there; if not, not so far, or off to one side
    search: for (const veer of VEER) for (const reach of [1, 0.75, 0.55]) {
      const tx = cx + Math.cos(away + veer * 0.7) * far * reach, tz = cz + Math.sin(away + veer * 0.7) * far * reach;
      if (!roams(geo, tx, tz) || Math.hypot(tx - hero.x, tz - hero.z) < ways.scare * 1.3) continue;
      h.hx = tx; h.hz = tz;
      break search;
    }
    h.fleeing = true; h.calm = 0;
    for (const l of h.live) { l.mood = 'run'; l.ran = 0; }
  }
  if (h.fleeing && h.live.every((l) => l.mood !== 'run')) h.fleeing = false;
  const strayed = h.hx !== h.herd.x || h.hz !== h.herd.z;
  if (strayed && !h.fleeing && h.calm > ways.settle && (!hero || Math.hypot(hero.x - h.herd.x, hero.z - h.herd.z) > ways.wary * 1.6)) { h.hx = h.herd.x; h.hz = h.herd.z; }
  for (const l of h.live) stepWild(l, h, dt, t, hero, geo, rand);
}

function stepWild(l: WildLive, h: LiveHerd, dt: number, t: number, hero: { x: number; z: number } | null, geo: Geo, rand: () => number) {
  const ways = l.deer ? WILD_WAYS.deer : WILD_WAYS.hare;
  const sx = h.hx + l.ox, sz = h.hz + l.oz, toSlot = Math.hypot(sx - l.x, sz - l.z);
  const d = hero ? Math.hypot(l.x - hero.x, l.z - hero.z) : Infinity;
  const home = Math.atan2(sz - l.z, sx - l.x);
  if (l.mood === 'run') {
    l.ran += dt;
    // a hare jinks from side to side as it goes
    l.goal = home + (l.deer || toSlot < 5 ? 0 : Math.sin(l.ran * 7 + l.b.n * 6) * 0.9);
    if (toSlot < (l.deer ? 2.5 : 1.5) || l.ran > 14) { l.mood = 'look'; l.timer = l.deer ? 2 + rand() * 3 : 3 + rand() * 4; }
  } else if (hero && d < ways.wary && (l.mood === 'graze' || (l.mood === 'walk' && !l.trot))) {
    l.mood = 'look';
    l.timer = 1 + rand() * 1.5;
  } else if ((l.timer -= dt) <= 0) {
    const r = rand();
    if (toSlot > ways.tether) { l.mood = 'walk'; l.trot = toSlot > ways.tether * 2.5; l.goal = home + (rand() - 0.5) * 0.5; l.timer = Math.min(8, toSlot / (l.trot ? ways.trot : ways.walk) * 0.6); }
    else if (hero && d < ways.wary) { l.mood = 'look'; l.timer = 1 + rand() * 2; }
    else if (r < 0.6) { l.mood = 'graze'; l.timer = 3 + rand() * 7; }
    else if (r < 0.84) { l.mood = 'walk'; l.trot = false; l.goal = l.heading + (rand() - 0.5) * 2.4; l.timer = 1.5 + rand() * 2.5; }
    else { l.mood = 'look'; l.timer = 1 + rand() * 2.5; }
  }
  // watching: turn to face whoever it is
  if (l.mood === 'look' && hero && d < ways.wary * 1.2) l.heading = turnTo(l.heading, Math.atan2(hero.z - l.z, hero.x - l.x), dt * 3);
  const speed = l.mood === 'run' ? ways.run * (l.b.kind === 'fawn' ? 0.96 : 1) : l.mood === 'walk' ? (l.trot ? ways.trot : ways.walk) : 0;
  l.moved = false;
  if (speed > 0) {
    l.heading = turnTo(l.heading, l.goal, dt * (l.mood === 'run' ? 7 : 2.6));
    for (const veer of VEER) {
      const a = l.heading + veer, nx = l.x + Math.cos(a) * speed * dt, nz = l.z + Math.sin(a) * speed * dt;
      if (!roams(geo, nx, nz)) continue;
      l.x = nx; l.z = nz; l.y = groundY(geo, nx, nz); l.moved = true;
      l.stride += speed * dt * (l.mood === 'run' ? (l.deer ? 0.85 : 2.2) : (l.deer ? 3.2 : 5)) / WILD_SIZE[l.b.kind];
      if (veer) { l.heading = turnTo(l.heading, a, dt * 9); if (l.mood !== 'run') l.goal = a; }
      break;
    }
  }
  l.speed = l.moved ? speed : 0;
  const want = l.deer
    ? (l.mood === 'graze' ? -1.9 + 0.07 * Math.sin(t * 2.1 + l.b.n * 20) : l.mood === 'look' ? 0.28 : l.mood === 'run' ? 0.05 : -0.35)
    : (l.mood === 'look' ? 0.75 : l.mood === 'graze' ? 0.08 * Math.max(0, Math.sin(t * 5 + l.b.n * 30)) : 0);
  l.pitch += (want - l.pitch) * Math.min(1, dt * (l.mood === 'look' ? 9 : 4));
}

const E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), T = new THREE.Matrix4();
export const sizeOf = (b: Wild) => WILD_SIZE[b.kind] * (0.93 + b.n * 0.14);

/** The frame a deer's body is drawn in, its head's, and its four legs'. A runner bounds, gathering and stretching. */
export function poseDeer(l: WildLive, body: THREE.Matrix4, head: THREE.Matrix4, legs: THREE.Matrix4[]) {
  const size = sizeOf(l.b), running = l.mood === 'run' && l.moved, walking = l.mood === 'walk' && l.moved;
  const s = l.stride;
  const bound = running ? Math.abs(Math.sin(s)) * 0.26 * size : 0;
  const rock = running ? Math.cos(s * 2) * 0.13 : walking ? Math.sin(s * 2) * 0.015 : 0;
  E.set(0, -l.heading, rock, 'YZX');
  body.compose(P.set(l.x, l.y + bound, l.z), Q.setFromEuler(E), SC.setScalar(size));
  T.makeRotationZ(l.pitch).setPosition(DEER.neck);
  head.multiplyMatrices(body, T);
  DEER.hips.forEach(([hx, hz], i) => {
    const fore = i < 2, left = i % 2 === 0;
    // bounding: fore and hind pairs reach and gather against each other; walking: the corners go in turn
    const swing = running ? (fore ? 0.15 : -0.1) + Math.sin(s * 2 + (fore ? 0 : 2.6) + (left ? 0 : 0.3)) * 0.85
      : walking ? Math.sin(s + (fore === left ? 0 : Math.PI)) * (l.trot ? 0.5 : 0.3) : 0;
    T.makeRotationZ(swing).setPosition(hx, DEER.leg + 0.04, hz).scale(SC.set(fore ? 0.047 : 0.055, DEER.leg + 0.04, fore ? 0.047 : 0.055));
    legs[i].multiplyMatrices(body, T);
  });
}

/** The frame a hare is drawn in: sat up to look, stretched out and bounding to run. */
export function poseHare(l: WildLive, body: THREE.Matrix4) {
  const size = sizeOf(l.b), running = l.moved && l.mood === 'run', hopping = l.moved && l.mood === 'walk';
  const bound = running ? Math.abs(Math.sin(l.stride)) * 0.2 : hopping ? Math.abs(Math.sin(l.stride)) * 0.07 : 0;
  const rock = running ? Math.cos(l.stride * 2) * 0.3 : hopping ? Math.cos(l.stride * 2) * 0.15 : l.pitch;
  E.set(0, -l.heading, rock, 'YZX');
  body.compose(P.set(l.x, l.y + bound * size, l.z), Q.setFromEuler(E), SC.setScalar(size));
}

/** How near the camera a herd must be to be moved; beyond that it stands as it was. */
export const WILD_AWAKE = { deer: 170, hare: 90 };
const DEER_COATS = ['#8f6644', '#9c7048', '#825c3e'], REINDEER = ['#9a8572', '#aa9682', '#877463'], FAWN = '#a97a4e';
const HARE_COAT = '#b09a78', SNOW_HARE = '#f2f3f5', HORN = '#d9cdb0';
const LEGS = 4;

/**
 * Every wild animal in four draws: deer bodies, deer heads, sticks (their legs and the stags'
 * antlers) and hares.
 */
export class Wildlife {
  readonly group = new THREE.Group();
  readonly herds: LiveHerd[];
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private sticks: THREE.InstancedMesh;
  private hares: THREE.InstancedMesh;
  /** where each herd's animals begin in the deer meshes or the hare mesh, and each stag's antlers in the sticks */
  private first: number[] = [];
  private antlers = new Map<WildLive, number>();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  constructor(private geo: Geo, plan: WildPlan) {
    this.herds = plan.herds.map((herd, hi) => rouseHerd(geo, herd, plan.beasts.filter((b) => b.herd === hi)));
    const deer = this.herds.filter((h) => h.herd.deer).flatMap((h) => h.live), hares = this.herds.filter((h) => !h.herd.deer).flatMap((h) => h.live);
    const stags = deer.filter((l) => l.b.kind === 'stag');
    this.bodies = new THREE.InstancedMesh(deerBody(), this.mat, Math.max(1, deer.length));
    this.heads = new THREE.InstancedMesh(deerHead(), this.mat, Math.max(1, deer.length));
    this.sticks = new THREE.InstancedMesh(stick(), this.mat, Math.max(1, deer.length * LEGS + stags.length * ANTLERS.length));
    this.hares = new THREE.InstancedMesh(hareBody(), this.mat, Math.max(1, hares.length));
    this.bodies.name = 'deer bodies'; this.heads.name = 'deer heads'; this.sticks.name = 'deer legs and antlers'; this.hares.name = 'hares';
    this.bodies.count = this.heads.count = deer.length; this.hares.count = hares.length;
    this.sticks.count = deer.length * LEGS + stags.length * ANTLERS.length;
    this.bodies.castShadow = true;
    // they are scattered over the whole world, and few enough that nothing is gained by culling them
    for (const m of [this.bodies, this.heads, this.sticks, this.hares]) m.frustumCulled = false;
    const tint = new THREE.Color(), dark = new THREE.Color();
    let di = 0, hi = 0, ai = deer.length * LEGS;
    for (const h of this.herds) {
      this.first.push(h.herd.deer ? di : hi);
      for (const l of h.live) {
        const shade = 0.9 + l.b.n * 0.2;
        if (!h.herd.deer) {
          this.hares.setColorAt(hi++, tint.set(h.herd.snow ? SNOW_HARE : HARE_COAT).multiplyScalar(shade));
          continue;
        }
        const coats = h.herd.snow ? REINDEER : DEER_COATS;
        tint.set(l.b.kind === 'fawn' && !h.herd.snow ? FAWN : coats[Math.floor(l.b.n * coats.length) % coats.length]).multiplyScalar(shade);
        this.bodies.setColorAt(di, tint); this.heads.setColorAt(di, tint);
        dark.copy(tint).multiplyScalar(0.72);
        for (let k = 0; k < LEGS; k++) this.sticks.setColorAt(di * LEGS + k, dark);
        if (l.b.kind === 'stag') {
          this.antlers.set(l, ai);
          for (let k = 0; k < ANTLERS.length; k++) this.sticks.setColorAt(ai + k, tint.set(HORN));
          ai += ANTLERS.length;
        }
        di++;
      }
    }
    this.herds.forEach((h, i) => this.place(h, this.first[i]));
    this.flush();
    this.group.add(this.bodies, this.heads, this.sticks, this.hares);
  }

  private place(h: LiveHerd, first: number) {
    h.live.forEach((l, k) => {
      const i = first + k;
      if (!h.herd.deer) { poseHare(l, M); this.hares.setMatrixAt(i, M); return; }
      poseDeer(l, M, H, L);
      this.bodies.setMatrixAt(i, M); this.heads.setMatrixAt(i, H);
      for (let j = 0; j < LEGS; j++) this.sticks.setMatrixAt(i * LEGS + j, L[j]);
      const at = this.antlers.get(l);
      if (at !== undefined) ANTLERS.forEach((a, j) => this.sticks.setMatrixAt(at + j, T2.multiplyMatrices(H, a)));
    });
  }

  private flush() {
    for (const m of [this.bodies, this.heads, this.sticks, this.hares]) m.instanceMatrix.needsUpdate = true;
  }

  /** Each frame: the herds near the camera live; the rest stand as they were. */
  update(dt: number, t: number, hero: { x: number; z: number } | null, camX: number, camZ: number, rand: () => number = Math.random) {
    const step = Math.min(dt, 0.1);
    let moved = false;
    this.herds.forEach((h, i) => {
      if (Math.hypot(h.hx - camX, h.hz - camZ) > (h.herd.deer ? WILD_AWAKE.deer : WILD_AWAKE.hare)) return;
      stepHerd(h, step, t, hero, this.geo, rand);
      this.place(h, this.first[i]);
      moved = true;
    });
    if (moved) this.flush();
  }
}
const M = new THREE.Matrix4(), H = new THREE.Matrix4(), T2 = new THREE.Matrix4(), L = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
