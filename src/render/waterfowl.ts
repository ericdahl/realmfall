/**
 * Ducks on the lakes. They paddle about in small rafts near the bank, up-end to feed, and when
 * the hero runs at them they patter across the water, lift off together and come down on another
 * part of the same lake, where they stay until they are put up again.
 *
 * Like the deer and the flocks they are only there to be seen: the simulation knows nothing of
 * them. Where a bird is follows from the time and its own number, so nothing is stored for a
 * raft at rest, and only the rafts near the camera are drawn at all.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, SITES, WATER_Y, WORLD_R, sectorOf, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { paint } from './doorways';

export const FOWL = {
  /** rafts in all, how far apart, and how many birds in one */
  rafts: 14, apart: 150, birds: [3, 6],
  /** the water they like: this deep, clear water this far all round, and a bank no further off than this */
  depth: [-2.2, -0.35], room: 6, bank: 22,
  /** how far a raft keeps from a jetty and from a town or keep */
  jetty: 22, site: 20,
  /** how far a bird strays from the middle of its raft, and how far off its second water lies */
  wander: 5, other: [45, 110],
  /** how near the hero may run before they go, how near he may walk, and what counts as running */
  scare: 15, creep: 7, running: 3,
  /** how fast they fly, how high, how far the line bows out, and how long the patter across the water lasts */
  speed: 9, height: [7, 12], bow: 14, patter: 0.7,
  /** rafts further from the camera than this are not drawn */
  seen: 190,
  /** how much bigger than life they are drawn, to be seen at the camera's distance */
  scale: 1.6,
};

/** A raft: where it floats (`x`, `z`), the other water it flies to, and how many birds. */
export interface Raft { x: number; z: number; x2: number; z2: number; birds: number; seed: number }

type Avoid = { x: number; z: number; r?: number };

/** Whether ducks would sit here: shallow open water with a bank in sight. */
export function calmWater(geo: Geo, x: number, z: number) {
  const h = geo.height(x, z);
  if (h < WATER_Y + FOWL.depth[0] || h > WATER_Y + FOWL.depth[1] || Math.hypot(x, z) > WORLD_R - 110 || geo.onDeck(x, z)) return false;
  let bank = false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    if (geo.height(x + c * FOWL.room, z + s * FOWL.room) > WATER_Y - 0.3) return false;
    if (!bank) for (const d of [FOWL.bank * 0.5, FOWL.bank]) if (geo.height(x + c * d, z + s * d) > WATER_Y + 0.2) bank = true;
  }
  return bank;
}

/** Where the rafts are. None in Hroth, where the lakes carry ice. None of the world's dice are rolled. */
export function planWaterfowl(geo: Geo, avoid: Avoid[] = []): Raft[] {
  const out: Raft[] = [];
  const clear = (x: number, z: number) => {
    if (sectorOf(x, z) === 2 && Math.hypot(x, z) > FRONTIER_R) return false;
    for (const j of geo.jetties) if (Math.hypot(x - j.x, z - j.z) < FOWL.jetty) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + FOWL.site) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 10) + FOWL.wander) return false;
    return true;
  };
  for (let k = 0; k < 6000 && out.length < FOWL.rafts; k++) {
    const a = hash2(k, 1, geo.seed + 1501) * Math.PI * 2, rad = 60 + Math.sqrt(hash2(k, 2, geo.seed + 1502)) * (WORLD_R - 200);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!calmWater(geo, x, z) || !clear(x, z)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < FOWL.apart || Math.hypot(o.x2 - x, o.z2 - z) < FOWL.apart * 0.5)) continue;
    // the other water: the same lake, a short flight off, with nothing but water on the way
    let x2 = 0, z2 = 0, found = false;
    for (let j = 0; j < 40 && !found; j++) {
      const b = hash2(k, j, geo.seed + 1503) * Math.PI * 2, d = FOWL.other[0] + hash2(k, j, geo.seed + 1504) * (FOWL.other[1] - FOWL.other[0]);
      x2 = x + Math.cos(b) * d; z2 = z + Math.sin(b) * d;
      if (!calmWater(geo, x2, z2) || !clear(x2, z2)) continue;
      found = true;
      for (let s = 1; s < 8 && found; s++) if (geo.height(x + (x2 - x) * s / 8, z + (z2 - z) * s / 8) > WATER_Y + 2) found = false;
    }
    if (!found) continue;
    const seed = 7000 + out.length * 37;
    out.push({ x, z, x2, z2, birds: FOWL.birds[0] + Math.floor(hash2(seed, 1, 1505) * (FOWL.birds[1] - FOWL.birds[0] + 1)), seed });
  }
  return out;
}

export interface Pose { x: number; y: number; z: number; heading: number; pitch: number; roll: number; flap: number }

const r01 = (raft: Raft, i: number, k: number) => hash2(raft.seed + i * 13, k, 1506);

/** Where bird `i` of a raft floats at time `t`, about the middle `(cx, cz)`: a slow figure of its own, nose first, bobbing, now and then tail-up. */
export function afloat(raft: Raft, i: number, t: number, cx: number, cz: number, out: Pose): Pose {
  const r = FOWL.wander * (0.3 + 0.55 * r01(raft, i, 1)), w = 0.05 + 0.05 * r01(raft, i, 2), p = r01(raft, i, 3) * 6.283, q = r01(raft, i, 4) * 6.283;
  const a = t * w + p, b = t * w * 0.63 + q;
  out.x = cx + Math.cos(a) * r * 0.75 + Math.sin(b) * r * 0.25;
  out.z = cz + Math.sin(a * 0.81 + q) * r * 0.75 + Math.cos(b) * r * 0.25;
  // nose along the way it is going
  const vx = -Math.sin(a) * r * 0.75 * w + Math.cos(b) * r * 0.25 * w * 0.63, vz = Math.cos(a * 0.81 + q) * r * 0.75 * w * 0.81 - Math.sin(b) * r * 0.25 * w * 0.63;
  out.heading = Math.atan2(vz, vx);
  out.y = WATER_Y + Math.sin(t * 1.7 + p) * 0.015;
  // every so often it tips up to feed
  const feed = ((t + r01(raft, i, 5) * 40) / (17 + 10 * r01(raft, i, 6))) % 1;
  out.pitch = feed < 0.09 ? -Math.sqrt(Math.sin(Math.PI * feed / 0.09)) * 1.35 : 0;
  out.roll = 0;
  out.flap = -1;
  return out;
}

const ease = (s: number) => s * s * (3 - 2 * s);

/** How long a raft takes to fly from one water to the other. */
export const flightTime = (raft: Raft) => Math.hypot(raft.x2 - raft.x, raft.z2 - raft.z) / FOWL.speed + 2.5;

/**
 * Bird `i` on the wing, `since` seconds after the raft went up at time `t0`, flying from the
 * middle `(ax, az)` to `(bx, bz)`: a patter across the water, a climb, a bowed line and a glide
 * down. Before its turn to go and after it lands it is simply afloat.
 */
export function aloft(raft: Raft, i: number, t0: number, since: number, ax: number, az: number, bx: number, bz: number, out: Pose): Pose {
  const wait = r01(raft, i, 7) * 0.5, T = flightTime(raft), s = (since - wait) / T;
  if (s <= 0) return afloat(raft, i, t0, ax, az, out);
  if (s >= 1) return afloat(raft, i, t0 + wait + T, bx, bz, out);
  const from = afloat(raft, i, t0, ax, az, P0), to = afloat(raft, i, t0 + wait + T, bx, bz, P1);
  const at = (u: number, o: { x: number; y: number; z: number }) => {
    const e = ease(u), dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1;
    const side = (r01(raft, i, 8) - 0.5) * 2 * FOWL.bow * Math.sin(Math.PI * u);
    o.x = from.x + dx * e - (dz / l) * side;
    o.z = from.z + dz * e + (dx / l) * side;
    // across the water first, then up; down in a long glide
    const lift = Math.max(0, (u * T - FOWL.patter) / (T - FOWL.patter));
    o.y = WATER_Y + (FOWL.height[0] + (FOWL.height[1] - FOWL.height[0]) * r01(raft, i, 9)) * Math.sin(Math.PI * Math.min(1, lift)) ** 0.8;
  };
  at(s, out);
  at(Math.min(1, s + 0.01), AHEAD);
  const dx = AHEAD.x - out.x, dz = AHEAD.z - out.z, run = Math.hypot(dx, dz) || 1e-6;
  out.heading = Math.atan2(dz, dx);
  out.pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(AHEAD.y - out.y, run)));
  out.roll = 0;
  out.flap = (since * 6 + r01(raft, i, 10)) % 1;
  return out;
}
const P0 = {} as Pose, P1 = {} as Pose, AHEAD = { x: 0, y: 0, z: 0 };

/** A duck, nose along +x, afloat at y = 0. A drake has a green head and a grey back; a duck is brown all over. */
export function duckShape(drake: boolean) {
  const body = drake ? '#a9a59b' : '#8b6a47', breast = drake ? '#5a3524' : '#7a5c3d', head = drake ? '#1d5b3a' : '#7d6142', bill = drake ? '#d8b23a' : '#b77b30', tail = drake ? '#23221f' : '#6a5237';
  const parts = [
    paint(new THREE.OctahedronGeometry(1, 1).scale(0.2, 0.085, 0.105).translate(0, 0.035, 0), body),
    paint(new THREE.OctahedronGeometry(1, 0).scale(0.09, 0.08, 0.085).translate(0.13, 0.03, 0), breast),
    paint(new THREE.BoxGeometry(0.05, 0.11, 0.05).rotateZ(-0.35).translate(0.165, 0.11, 0), head, 0.9),
    paint(new THREE.OctahedronGeometry(1, 0).scale(0.06, 0.05, 0.048).translate(0.195, 0.18, 0), head),
    paint(new THREE.ConeGeometry(0.022, 0.07, 4).rotateZ(-Math.PI / 2).scale(1, 0.55, 1.3).translate(0.275, 0.17, 0), bill),
    paint(new THREE.ConeGeometry(0.05, 0.12, 4).rotateZ(Math.PI / 2 - 0.5).scale(1, 0.6, 1).translate(-0.215, 0.085, 0), tail),
  ];
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g.scale(FOWL.scale, FOWL.scale, FOWL.scale);
}

/** One wing, hinged along the bird's back at the origin and reaching out along +z. */
export function wingShape() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.09, 0, 0, -0.1, 0, 0, 0.03, 0, 0.17, -0.1, 0, 0, -0.07, 0, 0.3, 0.03, 0, 0.17], 3));
  g.computeVertexNormals();
  return g.scale(FOWL.scale, FOWL.scale, FOWL.scale);
}

interface RaftState { raft: Raft; at: 0 | 1; flying: boolean; t0: number }

export class Waterfowl {
  readonly group = new THREE.Group();
  readonly drakes: THREE.InstancedMesh;
  readonly ducks: THREE.InstancedMesh;
  readonly wings: THREE.InstancedMesh;
  readonly states: RaftState[];
  private last: { x: number; z: number } | null = null;
  private pose = {} as Pose;

  constructor(readonly rafts: Raft[], private spray: (x: number, z: number) => void = () => {}) {
    const n = Math.max(1, rafts.reduce((s, r) => s + r.birds, 0));
    const skin = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.drakes = new THREE.InstancedMesh(duckShape(true), skin, n);
    this.ducks = new THREE.InstancedMesh(duckShape(false), skin, n);
    this.wings = new THREE.InstancedMesh(wingShape(), new THREE.MeshLambertMaterial({ color: '#75604a', flatShading: true, side: THREE.DoubleSide }), n * 2);
    this.drakes.name = 'drakes'; this.ducks.name = 'ducks'; this.wings.name = 'duck wings';
    for (const m of [this.drakes, this.ducks, this.wings]) { m.count = 0; m.frustumCulled = false; }
    this.group.name = 'waterfowl';
    this.group.add(this.drakes, this.ducks, this.wings);
    this.states = rafts.map((raft) => ({ raft, at: 0, flying: false, t0: 0 }));
  }

  /** Where bird `i` of a raft is at time `t`. */
  poseOf(s: RaftState, i: number, t: number, out: Pose) {
    const r = s.raft, ax = s.at ? r.x2 : r.x, az = s.at ? r.z2 : r.z;
    return s.flying ? aloft(r, i, s.t0, t - s.t0, ax, az, s.at ? r.x : r.x2, s.at ? r.z : r.z2, out) : afloat(r, i, t, ax, az, out);
  }

  update(dt: number, t: number, hero: { x: number; z: number } | null, camX: number, camZ: number) {
    // how fast the hero is going, from where he was last frame
    let speed = 0;
    if (hero && this.last && dt > 0) speed = Math.hypot(hero.x - this.last.x, hero.z - this.last.z) / dt;
    this.last = hero ? { x: hero.x, z: hero.z } : null;
    if (speed > 40) speed = 0; // a jump across the map is not a charge
    let drakes = 0, ducks = 0, wings = 0;
    for (const s of this.states) {
      const r = s.raft;
      if (s.flying && t - s.t0 > flightTime(r) + 0.6) {
        // down again, on the other water
        s.flying = false; s.at = s.at ? 0 : 1;
        for (let i = 0; i < r.birds; i++) { const p = this.poseOf(s, i, t, this.pose); this.spray(p.x, p.z); }
      }
      const ax = s.at ? r.x2 : r.x, az = s.at ? r.z2 : r.z;
      const far = Math.min(Math.hypot(ax - camX, az - camZ), s.flying ? Math.hypot((s.at ? r.x : r.x2) - camX, (s.at ? r.z : r.z2) - camZ) : Infinity);
      if (far > FOWL.seen) continue;
      if (!s.flying && hero) {
        const d = Math.hypot(hero.x - ax, hero.z - az) - FOWL.wander * 0.6;
        if (d < (speed > FOWL.running ? FOWL.scare : FOWL.creep)) {
          s.flying = true; s.t0 = t;
          for (let i = 0; i < r.birds; i++) { const p = this.poseOf(s, i, t, this.pose); this.spray(p.x, p.z); }
        }
      }
      for (let i = 0; i < r.birds; i++) {
        const p = this.poseOf(s, i, t, this.pose);
        ROT.set(0, -p.heading, p.pitch, 'YZX');
        Q.setFromEuler(ROT);
        M.compose(V.set(p.x, p.y, p.z), Q, ONE);
        if (i % 2 === 0) this.drakes.setMatrixAt(drakes++, M); else this.ducks.setMatrixAt(ducks++, M);
        if (p.flap >= 0) {
          // two wings, beating together about the line of the back
          const beat = Math.sin(p.flap * Math.PI * 2) * 0.95 + 0.1;
          for (const side of [1, -1]) {
            W.makeRotationX(-side * beat).premultiply(T.makeTranslation(0, 0.1 * FOWL.scale, side * 0.05 * FOWL.scale));
            if (side < 0) W.multiply(FLIP);
            this.wings.setMatrixAt(wings++, W.premultiply(M));
          }
        }
      }
    }
    this.drakes.count = drakes; this.ducks.count = ducks; this.wings.count = wings;
    if (drakes) this.drakes.instanceMatrix.needsUpdate = true;
    if (ducks) this.ducks.instanceMatrix.needsUpdate = true;
    if (wings) this.wings.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.drakes, this.ducks, this.wings]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
  }
}
const M = new THREE.Matrix4(), W = new THREE.Matrix4(), T = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(1, 1, -1);
const Q = new THREE.Quaternion(), ROT = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
