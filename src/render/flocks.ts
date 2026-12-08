/**
 * What a farm keeps. A flock grazes loose on the meadow round each realm's farm: ewes with their
 * heads down, a ram, a few lambs, some lying up. Valmora's are white with black faces, Eldwyn's
 * small and brown, and Hroth keeps shaggy grey goats. Hens peck about the yard. They are shy: heads
 * come up as the hero walks near, and run at they scatter and drift back afterwards.
 *
 * It is all for show. The simulation knows nothing of them, they stop nobody, and nothing hunts
 * them; so they may roll their own dice.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER_Y, roadDist, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { paint } from './doorways';
import { FARM, STEAD, fromFarm, type Farm } from './farms';
import { fieldAt } from './fields';
import { box, rough } from './shapes';
import { groundY } from './terrain';

export type BeastKind = 'ewe' | 'ram' | 'lamb' | 'hen';
/** One animal, and where it likes to be. `n` is its own number, 0..1, for whatever differs between two of a kind. */
export interface Beast { farm: number; realm: number; kind: BeastKind; x: number; z: number; turn: number; n: number; lying: boolean }

/** How many a farm keeps, and the ring of meadow round it they graze. */
export const FLOCK = { sheep: 13, lambs: 3, hens: 5, near: FARM.yard + 6, far: 60, spread: 10 };
/** How each sort behaves: how near the hero may come before it bolts or looks up, how fast it goes, and how far from home it strays. */
export const WAYS = {
  sheep: { scare: 6.5, wary: 15, run: 4.6, walk: 0.45, tether: 9 },
  hen: { scare: 2.6, wary: 5, run: 3.2, walk: 0.5, tether: 4.5 },
};
const waysOf = (kind: BeastKind) => (kind === 'hen' ? WAYS.hen : WAYS.sheep);
/** How big each stands beside a ewe. */
export const SIZE: Record<BeastKind, number> = { ewe: 1, ram: 1.16, lamb: 0.56, hen: 1.3 };
/** Where the hens scratch, in the farm's own frame: the open yard between the mill and the barn. */
const SCRATCH = { x: 3.5, z: 7 };
const MILL_FOOT = 5, BARN_FOOT = 5.6;

/** Whether a beast may stand here: dry, out of the crops, and not inside the mill or the barn. */
export function passable(geo: Geo, f: Farm, x: number, z: number) {
  if (geo.height(x, z) < WATER_Y + 0.6) return false;
  if (Math.hypot(x - f.x, z - f.z) < MILL_FOOT) return false;
  const barn = fromFarm(f, STEAD.barn.x, STEAD.barn.z);
  if (Math.hypot(x - barn.x, z - barn.z) < BARN_FOOT) return false;
  return fieldAt(geo, x, z) === null;
}

/**
 * Where every beast grazes. A flock keeps to two or three patches of gentle meadow in the ring
 * round its farm, off the fields, the roads and anything in `avoid`; the hens keep to the yard.
 * No dice of the world's are rolled, so it is the same every time.
 */
export function planFlocks(geo: Geo, farms: Farm[], avoid: { x: number; z: number; r?: number }[] = []): Beast[] {
  const out: Beast[] = [];
  farms.forEach((f, fi) => {
    const seed = geo.seed + 4100 + fi * 37;
    const meadow = (x: number, z: number, margin: number) => {
      if (!passable(geo, f, x, z) || roadDist(x, z) < 5 + margin) return false;
      const h = geo.height(x, z);
      if (h < WATER_Y + 1.2) return false;
      // gentle, and clear of the crops by a body's length all round
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2, px = x + Math.cos(a) * (1.6 + margin), pz = z + Math.sin(a) * (1.6 + margin);
        if (Math.abs(geo.height(px, pz) - h) > 0.5 + margin * 0.22 || fieldAt(geo, px, pz)) return false;
      }
      for (const o of farms) if (Math.hypot(x - o.x, z - o.z) < FARM.yard + 2) return false;
      for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 3) + 3 + margin) return false;
      return true;
    };
    // the patches: open ground with room for a dozen sheep, apart from each other
    const patches: { x: number; z: number }[] = [];
    for (let k = 0; k < 240 && patches.length < 3; k++) {
      const a = hash2(k, 1, seed) * Math.PI * 2, r = FLOCK.near + 8 + hash2(k, 2, seed) * (FLOCK.far - FLOCK.near - 16);
      const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
      if (!meadow(x, z, 5) || patches.some((p) => Math.hypot(p.x - x, p.z - z) < 20)) continue;
      patches.push({ x, z });
    }
    const mine: Beast[] = [];
    const stand = (kind: BeastKind, x: number, z: number, k: number) => {
      const n = hash2(k, 5, seed);
      mine.push({ farm: fi, realm: f.realm, kind, x, z, turn: hash2(k, 6, seed) * Math.PI * 2, n, lying: kind === 'ewe' && hash2(k, 7, seed) < 0.24 });
    };
    for (let k = 0; k < 400 && mine.length < FLOCK.sheep && patches.length; k++) {
      // most of the flock is in the first patch, a few have wandered to the others
      const p = patches[hash2(k, 8, seed) < 0.55 ? 0 : 1 + Math.floor(hash2(k, 9, seed) * (patches.length - 1))] ?? patches[0];
      const a = hash2(k, 3, seed) * Math.PI * 2, r = 1 + Math.sqrt(hash2(k, 4, seed)) * FLOCK.spread;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (!meadow(x, z, 0) || mine.some((o) => Math.hypot(o.x - x, o.z - z) < 2.4)) continue;
      stand(mine.length === 0 ? 'ram' : mine.length > FLOCK.sheep - FLOCK.lambs - 1 ? 'lamb' : 'ewe', x, z, k);
    }
    const flock = mine.length;
    for (let k = 0; k < 120 && mine.length < flock + FLOCK.hens; k++) {
      const a = hash2(k, 13, seed) * Math.PI * 2, r = 0.6 + hash2(k, 14, seed) * 4.2;
      const at = fromFarm(f, SCRATCH.x + Math.cos(a) * r, SCRATCH.z + Math.sin(a) * r);
      if (!passable(geo, f, at.x, at.z) || mine.slice(flock).some((o) => Math.hypot(o.x - at.x, o.z - at.z) < 0.9)) continue;
      stand('hen', at.x, at.z, 500 + k);
    }
    out.push(...mine);
  });
  return out;
}

const DARK = ['#2b2724', '#3b2c22', '#2e2925'], WOOL = ['#e6e0d0', '#8d6d50', '#6f6156'], HORN = '#d6cbae';
const blob = (r: number, sx: number, sy: number, sz: number, seed: number, detail = 1) => rough(new THREE.IcosahedronGeometry(r, detail).scale(sx, sy, sz), r * 0.13, seed);
/** Where a sheep's neck leaves its shoulders, and a hen's. */
export const NECK = { sheep: new THREE.Vector3(0.4, 0.67, 0), hen: new THREE.Vector3(0.09, 0.25, 0) };

/** A sheep or a goat without its head, standing at the origin and looking along +x. */
export function sheepBody(realm: number): THREE.BufferGeometry {
  const goat = realm === 2, g: THREE.BufferGeometry[] = [];
  const leg = goat ? 0.44 : 0.36, up = leg + 0.22;
  // the fleece: a barrel, fuller over the rump and the shoulders
  g.push(paint(blob(0.3, goat ? 1.6 : 1.7, goat ? 0.86 : 0.98, goat ? 0.8 : 0.98, 3 + realm).translate(0, up, 0), WOOL[realm]));
  g.push(paint(blob(0.22, 1.1, 1, 1.05, 5 + realm, 0).translate(-0.3, up + 0.06, 0), WOOL[realm], 1.04));
  g.push(paint(blob(0.2, 1.1, 1, 1.05, 7 + realm, 0).translate(0.26, up + 0.07, 0), WOOL[realm], 0.97));
  if (goat) {
    // a goat's coat hangs in a skirt along its flanks
    for (const side of [-1, 1]) g.push(paint(box(0.78, 0.2, 0.05, -0.02, up - 0.2, side * 0.2), WOOL[realm], 0.86));
    g.push(paint(box(0.06, 0.1, 0.06, -0.5, up + 0.2, 0).rotateZ(0.5), WOOL[realm], 0.9));
  } else g.push(paint(box(0.08, 0.2, 0.08, -0.52, up, 0), WOOL[realm], 0.94));
  for (const fx of [0.3, -0.3]) for (const fz of [0.13, -0.13]) {
    g.push(paint(box(0.075, leg, 0.075, fx, leg / 2, fz), DARK[realm]));
    if (!goat) g.push(paint(box(0.11, 0.1, 0.11, fx, leg + 0.02, fz), WOOL[realm], 0.92));
  }
  return fuse(g);
}

/** Its neck and head, from where the neck leaves the shoulders, looking along +x. A ram carries horns; so does every goat. */
export function sheepHead(realm: number, ram: boolean): THREE.BufferGeometry {
  const goat = realm === 2, g: THREE.BufferGeometry[] = [];
  g.push(paint(box(0.3, 0.19, 0.19, 0.12, 0, 0), WOOL[realm], 0.95));
  // the face narrows to the muzzle
  g.push(paint(new THREE.CylinderGeometry(0.05, 0.095, 0.27, 6).rotateZ(-Math.PI / 2).translate(0.37, -0.01, 0), goat ? WOOL[realm] : DARK[realm], goat ? 0.8 : 1));
  g.push(paint(box(0.04, 0.04, 0.07, 0.5, -0.02, 0), DARK[realm], 0.8));
  for (const side of [-1, 1]) g.push(paint(box(0.04, 0.05, 0.12, 0.25, 0.05, side * 0.13).rotateX(side * -0.35), DARK[realm], 1.1));
  if (!goat && realm === 0) g.push(paint(blob(0.09, 1.1, 0.8, 1, 9, 0).translate(0.24, 0.1, 0), WOOL[realm], 1.03));
  if (goat) {
    // horns swept back, longer on the billy, and a beard
    const long = ram ? 0.4 : 0.24;
    for (const side of [-1, 1]) g.push(paint(new THREE.CylinderGeometry(0.006, 0.03, long, 4).translate(0, long / 2, 0).rotateZ(0.95).rotateY(side * 0.3).translate(0.27, 0.08, side * 0.05), HORN, 0.9));
    g.push(paint(box(0.03, 0.12, 0.03, 0.42, -0.13, 0), WOOL[realm], 0.8));
  } else if (ram) {
    // horns that curl round beside the cheek
    for (const side of [-1, 1]) g.push(paint(new THREE.TorusGeometry(0.085, 0.03, 4, 7, Math.PI * 1.5).rotateZ(Math.PI * 0.65).rotateX(side * 0.25).translate(0.26, 0.0, side * 0.14), HORN));
  }
  return fuse(g);
}

export function henBody(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(paint(blob(0.11, 1.3, 1, 0.95, 21, 0).translate(0, 0.2, 0), '#ffffff'));
  // tail up, wings folded
  g.push(paint(box(0.1, 0.13, 0.04, -0.15, 0.3, 0).rotateZ(-0.25), '#ffffff', 0.8));
  for (const side of [-1, 1]) g.push(paint(box(0.15, 0.09, 0.02, -0.02, 0.21, side * 0.1), '#ffffff', 0.86));
  for (const side of [-1, 1]) g.push(paint(box(0.015, 0.11, 0.015, 0.0, 0.055, side * 0.04), '#d9a441'));
  return fuse(g);
}

export function henHead(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(paint(box(0.05, 0.11, 0.05, 0.01, 0.045, 0), '#ffffff', 0.95));
  g.push(paint(box(0.065, 0.06, 0.055, 0.03, 0.12, 0), '#ffffff'));
  g.push(paint(box(0.05, 0.03, 0.015, 0.03, 0.165, 0), '#c0392b'));
  g.push(paint(box(0.02, 0.035, 0.02, 0.055, 0.085, 0), '#c0392b', 0.9));
  g.push(paint(new THREE.ConeGeometry(0.014, 0.04, 4).rotateZ(-Math.PI / 2).translate(0.08, 0.115, 0), '#e0a93b'));
  return fuse(g);
}

function fuse(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

export type Mood = 'graze' | 'look' | 'walk' | 'run' | 'lie';
/** A beast as it is this moment. */
export interface Live {
  b: Beast; x: number; z: number; y: number; heading: number; goal: number; mood: Mood; timer: number;
  /** How far its head is lifted (radians at the neck), how far it has sunk to lie, and where it is in its stride. */
  pitch: number; sunk: number; stride: number; moved: boolean;
}

export function rouse(geo: Geo, b: Beast): Live {
  return { b, x: b.x, z: b.z, y: groundY(geo, b.x, b.z), heading: b.turn, goal: b.turn, mood: b.lying ? 'lie' : 'graze', timer: 1 + b.n * 7, pitch: -0.9, sunk: b.lying ? 1 : 0, stride: b.n * 6, moved: true };
}

const VEER = [0, 0.8, -0.8, 1.6, -1.6, 2.5, -2.5];
const turnTo = (from: number, to: number, by: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-by, Math.min(by, d));
};

/**
 * One beast for one frame: it bolts from a hero too close, looks up at one near, and otherwise
 * grazes, wanders a few steps, lies up, and comes home when it has strayed. `rand` gives 0..1.
 */
export function stepBeast(l: Live, dt: number, t: number, hero: { x: number; z: number } | null, geo: Geo, f: Farm, rand: () => number = Math.random) {
  const b = l.b, ways = waysOf(b.kind), hen = b.kind === 'hen';
  const d = hero ? Math.hypot(l.x - hero.x, l.z - hero.z) : Infinity;
  if (hero && d < ways.scare) {
    // away from the hero, each a little to its own side so a flock bursts apart
    l.mood = 'run';
    l.goal = Math.atan2(l.z - hero.z, l.x - hero.x) + (b.n - 0.5) * 1.1;
    l.timer = 0.5 + b.n * 0.8;
  } else if (l.mood === 'run') {
    l.timer -= dt;
    if (d > ways.scare * 2.3 && l.timer <= 0) { l.mood = 'look'; l.timer = 1.5 + rand() * 2.5; }
  } else if (hero && d < ways.wary && (l.mood === 'graze' || (l.mood === 'lie' && d < ways.wary * 0.6))) {
    l.mood = 'look';
    l.timer = 1 + rand() * 1.5;
  } else if ((l.timer -= dt) <= 0) {
    const strayed = Math.hypot(l.x - b.x, l.z - b.z);
    const r = rand();
    if (strayed > ways.tether) { l.mood = 'walk'; l.goal = Math.atan2(b.z - l.z, b.x - l.x) + (rand() - 0.5) * 0.7; l.timer = Math.min(9, strayed / ways.walk * 0.5); }
    else if (hero && d < ways.wary) { l.mood = 'look'; l.timer = 1 + rand() * 2; }
    else if (b.lying && r < 0.5) { l.mood = 'lie'; l.timer = 9 + rand() * 16; }
    else if (r < (hen ? 0.5 : 0.64)) { l.mood = 'graze'; l.timer = hen ? 1 + rand() * 2.5 : 3 + rand() * 7; }
    else if (r < 0.88) { l.mood = 'walk'; l.goal = l.heading + (rand() - 0.5) * 2.4; l.timer = hen ? 0.6 + rand() * 1.2 : 1.2 + rand() * 2.2; }
    else { l.mood = 'look'; l.timer = 1 + rand() * 2.2; }
  }
  const speed = l.mood === 'run' ? ways.run * (b.kind === 'lamb' ? 1.08 : 1) : l.mood === 'walk' ? ways.walk : 0;
  l.moved = false;
  if (speed > 0) {
    l.heading = turnTo(l.heading, l.goal, dt * (l.mood === 'run' ? 9 : 2.6));
    // straight on if the way is clear; if not, round whatever is in the way, to whichever side is open
    for (const veer of VEER) {
      const a = l.heading + veer, nx = l.x + Math.cos(a) * speed * dt, nz = l.z + Math.sin(a) * speed * dt;
      if (!passable(geo, f, nx, nz) || (hen && Math.hypot(nx - b.x, nz - b.z) > ways.tether * 2.2)) continue;
      l.x = nx; l.z = nz; l.y = groundY(geo, nx, nz); l.moved = true;
      l.stride += speed * dt * (hen ? 26 : 5.2 / SIZE[b.kind]);
      if (veer) { l.heading = turnTo(l.heading, a, dt * 9); if (l.mood !== 'run') l.goal = a; }
      break;
    }
  }
  // a hen pecks: its head goes down and up again a few times a second
  const peck = hen && l.mood === 'graze' ? -1.5 * Math.max(0, Math.sin(t * 7 + b.n * 40)) ** 3 : 0;
  const want = hen ? (l.mood === 'run' ? -0.5 : l.mood === 'walk' ? -0.25 + 0.3 * Math.sin(l.stride) : peck)
    : l.mood === 'graze' ? -1.05 + 0.08 * Math.sin(t * 2.3 + b.n * 20) : l.mood === 'lie' ? 0.05 : l.mood === 'walk' ? -0.2 : l.mood === 'run' ? 0.3 : 0.5;
  l.pitch += (want - l.pitch) * Math.min(1, dt * (hen ? 18 : 5));
  l.sunk += ((l.mood === 'lie' ? 1 : 0) - l.sunk) * Math.min(1, dt * 2.5);
}

const M = new THREE.Matrix4(), H = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();

/** The frame a beast's body is drawn in, and its head's. A runner bounds; one lying has its legs under the turf. */
export function pose(l: Live, body: THREE.Matrix4, head: THREE.Matrix4) {
  const hen = l.b.kind === 'hen', size = SIZE[l.b.kind] * (hen ? 0.9 + l.b.n * 0.25 : 0.94 + l.b.n * 0.12);
  const running = l.mood === 'run' && l.moved;
  const bound = running ? Math.abs(Math.sin(l.stride)) * (hen ? 0.05 : 0.11) * size : 0;
  const rock = running ? Math.sin(l.stride * 2) * (hen ? 0.2 : 0.09) : l.mood === 'walk' && l.moved ? Math.sin(l.stride * 2) * 0.03 : 0;
  E.set(0, -l.heading, rock, 'YZX');
  body.compose(P.set(l.x, l.y + bound - l.sunk * (hen ? 0.07 : l.b.realm === 2 ? 0.41 : 0.33) * size, l.z), Q.setFromEuler(E), SC.setScalar(size));
  const neck = hen ? NECK.hen : l.b.realm === 2 ? P.copy(NECK.sheep).setY(NECK.sheep.y + 0.08) : NECK.sheep;
  H.makeRotationZ(l.pitch).setPosition(neck.x, neck.y, neck.z);
  head.multiplyMatrices(body, H);
}

/** How near the camera must be for a flock to be moved, and how near to be drawn at all. */
export const FLOCK_AWAKE = 170, FLOCK_SEEN = 420;
const HEN_COATS = ['#b5651d', '#e8e2d2', '#7a4a2a', '#c9a36a', '#2f2a28'];

interface Herd { farm: Farm; live: Live[]; body: THREE.InstancedMesh; head: THREE.InstancedMesh }

/** Every farm's animals: bodies and heads as instanced meshes, a pair for the flock, one for its ram and one for the hens. */
export class Flocks {
  readonly group = new THREE.Group();
  readonly herds: Herd[] = [];
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private tint = new THREE.Color();

  constructor(private geo: Geo, farms: Farm[], plan: Beast[]) {
    farms.forEach((f, fi) => {
      const mine = plan.filter((b) => b.farm === fi);
      const sorts: [string, Beast[], THREE.BufferGeometry, THREE.BufferGeometry][] = [
        ['flock', mine.filter((b) => b.kind === 'ewe' || b.kind === 'lamb'), sheepBody(f.realm), sheepHead(f.realm, false)],
        ['ram', mine.filter((b) => b.kind === 'ram'), sheepBody(f.realm), sheepHead(f.realm, true)],
        ['hens', mine.filter((b) => b.kind === 'hen'), henBody(), henHead()],
      ];
      for (const [name, beasts, bodyGeo, headGeo] of sorts) {
        if (!beasts.length) { bodyGeo.dispose(); headGeo.dispose(); continue; }
        const body = new THREE.InstancedMesh(bodyGeo, this.mat, beasts.length), head = new THREE.InstancedMesh(headGeo, this.mat, beasts.length);
        body.name = `${name} bodies`; head.name = `${name} heads`;
        body.castShadow = true;
        // they wander: one generous sphere a herd, so nothing is culled while it is in view
        const reach = new THREE.Sphere(new THREE.Vector3(f.x, groundY(geo, f.x, f.z), f.z), FLOCK.far + 45);
        body.boundingSphere = reach; head.boundingSphere = reach.clone();
        beasts.forEach((b, i) => {
          if (b.kind === 'hen') this.tint.set(HEN_COATS[Math.floor(b.n * HEN_COATS.length) % HEN_COATS.length]);
          else this.tint.setScalar(0.86 + b.n * 0.18);
          body.setColorAt(i, this.tint); head.setColorAt(i, this.tint);
        });
        const herd: Herd = { farm: f, live: beasts.map((b) => rouse(geo, b)), body, head };
        this.herds.push(herd);
        this.place(herd);
        this.group.add(body, head);
      }
    });
  }

  private place(h: Herd) {
    h.live.forEach((l, i) => { pose(l, M, H2); h.body.setMatrixAt(i, M); h.head.setMatrixAt(i, H2); });
    h.body.instanceMatrix.needsUpdate = true; h.head.instanceMatrix.needsUpdate = true;
  }

  /**
   * Each frame: the herds near the camera live; the rest stand as they were, and far ones are not
   * drawn. A plundered farm's (the realm `quiet`) are gone: driven off by the raiders.
   */
  update(dt: number, t: number, hero: { x: number; z: number } | null, camX: number, camZ: number, rand: () => number = Math.random, quiet = -1) {
    const step = Math.min(dt, 0.1);
    for (const h of this.herds) {
      const away = Math.hypot(h.farm.x - camX, h.farm.z - camZ);
      h.body.visible = h.head.visible = away < FLOCK_SEEN && h.farm.realm !== quiet;
      if (h.farm.realm === quiet) continue;
      if (away > FLOCK_AWAKE) continue;
      for (const l of h.live) stepBeast(l, step, t, hero, this.geo, h.farm, rand);
      this.place(h);
    }
  }
}
const H2 = new THREE.Matrix4();
