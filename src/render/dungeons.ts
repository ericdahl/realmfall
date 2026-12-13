/**
 * Dungeon interiors and their doors in the world, drawn from the rooms in game/dungeon.ts.
 *
 * Each dungeon is cut into a mass of dark rock: the rooms are rasterised onto a one-metre grid
 * (every room edge lies on whole metres), walls rise wherever floor meets rock, and the rock's
 * top fades into the dark around the plan. Floors and walls carry tileable textures from
 * dungeonTex.ts, with shading baked into vertex colours where walls meet floor. Torches,
 * crystals, mushrooms and braziers are the light: a small pool of point lights follows the
 * sources nearest the hero.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DUNGEON_FLOOR, WALL_H, floorAt, floorOf, headroomAt, layout, startOf, type DungeonDef, type Floor, type Theme } from '../game/dungeon';
import type { World } from '../game/world';
import { Rng } from '../game/rng';
import { dungeonTex, TILE, type DungeonTex } from './dungeonTex';
import { tombReliefView } from './tombRelief';
import { furnaceVent } from './furnace';
import { Exploration } from './explore';
import { buildDoorways, fireMaterial } from './doorways';
import { flame } from './nightLights';

interface Look {
  /** torch light */ light: string;
  /** hemisphere sky and ground, and how bright */ ambient: string; ground: string; hemi: number;
  fog: string;
  /** the rock the rooms are cut into, seen from above */ rock: string;
  /** pillars, frames, props */ stone: string; stone2: string;
  /** flames, crystals, caps: the colour of things that glow */ glow: string;
  /** crystals and ice, lit from within */ accent: string; accentGlow: string;
  floorRough: number; wallRough: number;
  motes: { color: string; vel: [number, number, number]; size: number; sway: number; opacity: number; count: number };
  /** the door in the world */ door: string; mound: string;
}

export const THEMES: Record<Theme, Look> = {
  crypt: {
    light: '#ff9a48', ambient: '#9a8670', ground: '#2a2016', hemi: 2.3, fog: '#050403',
    rock: '#5c554c', stone: '#8d8474', stone2: '#6a6256', glow: '#ffc46a', accent: '#c9a45a', accentGlow: '#000000',
    floorRough: 0.88, wallRough: 0.92,
    motes: { color: '#ffd9a8', vel: [0.15, 0.04, 0.1], size: 0.09, sway: 0.6, opacity: 0.35, count: 260 },
    door: '#a39f95', mound: '#5f7a3a',
  },
  cinder: {
    light: '#ff6a2a', ambient: '#9a5a4e', ground: '#2a140e', hemi: 3.0, fog: '#060303',
    rock: '#4a3e40', stone: '#5a4c50', stone2: '#2f2729', glow: '#ff9a3a', accent: '#ff6a1a', accentGlow: '#ff4a10',
    floorRough: 0.8, wallRough: 0.9,
    motes: { color: '#ff8a3a', vel: [0.1, 0.9, 0.05], size: 0.1, sway: 0.9, opacity: 0.9, count: 320 },
    door: '#766576', mound: '#51444a',
  },
  grove: {
    light: '#7dffc8', ambient: '#7a9a72', ground: '#1c2414', hemi: 3.0, fog: '#030503',
    rock: '#3e3a2a', stone: '#6a5236', stone2: '#4a3a24', glow: '#8affd8', accent: '#4f7a2e', accentGlow: '#000000',
    floorRough: 0.95, wallRough: 0.95,
    motes: { color: '#b4ff9a', vel: [0.1, 0.12, -0.08], size: 0.1, sway: 1.2, opacity: 0.85, count: 240 },
    door: '#6b5030', mound: '#3f6a2a',
  },
  ice: {
    light: '#82c8ff', ambient: '#86a6c4', ground: '#18222e', hemi: 1.9, fog: '#030509',
    rock: '#8aa4b8', stone: '#a8c6da', stone2: '#6f93ad', glow: '#a8e4ff', accent: '#a9d8f5', accentGlow: '#1d5a8c',
    floorRough: 0.32, wallRough: 0.4,
    motes: { color: '#e8f6ff', vel: [0.25, -0.7, 0.15], size: 0.08, sway: 0.8, opacity: 0.8, count: 420 },
    door: '#c8d8e0', mound: '#e8eef2',
  },
};

// --- geometry helpers ---------------------------------------------------------------------

const tmpColor = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
/** A primitive, unindexed, with a flat vertex colour (so everything merges into one mesh). */
function paint(g: THREE.BufferGeometry, color: string, shade = 1): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  tmpColor.set(color).multiplyScalar(shade);
  const n = out.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpColor.r; c[i * 3 + 1] = tmpColor.g; c[i * 3 + 2] = tmpColor.b; }
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return out;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** Place a geometry: turn it about y, then move it. */
const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => (ry && g.rotateY(ry), g.translate(x, y, z));

/** Quads with explicit normals, world-space UVs and vertex colours. */
class Mesher {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = [];
  /** for the roof and the rock around rooms: up to three rooms each quad belongs to */
  rooms: number[] = [];
  /** corners in order around the quad; uvs and shades per corner */
  quad(p: number[][], n: number[], uv: number[][], shade: number[], tint = [1, 1, 1], rooms?: number[]) {
    const a = p[0], b = p[1], c = p[2];
    const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const order = cx * n[0] + cy * n[1] + cz * n[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const { pos, nrm, col } = this;
    for (const i of order) {
      const q = p[i];
      pos.push(q[0], q[1], q[2]);
      nrm.push(n[0], n[1], n[2]);
      this.uv.push(uv[i][0], uv[i][1]);
      col.push(shade[i] * tint[0], shade[i] * tint[1], shade[i] * tint[2]);
      if (rooms) this.rooms.push(rooms[0], rooms[1], rooms[2]);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.rooms.length) g.setAttribute('rooms', new THREE.Float32BufferAttribute(this.rooms, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Two-pass chamfer distance (in cells) from every cell to the nearest seed cell. */
function chamfer(seed: (i: number) => boolean, W: number, H: number) {
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = seed(i) ? 0 : 1e9;
  const D = Math.SQRT2;
  for (let k = 0; k < H; k++)
    for (let i = 0; i < W; i++) {
      const j = k * W + i;
      let v = d[j];
      if (i > 0) v = Math.min(v, d[j - 1] + 1);
      if (k > 0) {
        v = Math.min(v, d[j - W] + 1);
        if (i > 0) v = Math.min(v, d[j - W - 1] + D);
        if (i < W - 1) v = Math.min(v, d[j - W + 1] + D);
      }
      d[j] = v;
    }
  for (let k = H - 1; k >= 0; k--)
    for (let i = W - 1; i >= 0; i--) {
      const j = k * W + i;
      let v = d[j];
      if (i < W - 1) v = Math.min(v, d[j + 1] + 1);
      if (k < H - 1) {
        v = Math.min(v, d[j + W] + 1);
        if (i < W - 1) v = Math.min(v, d[j + W + 1] + D);
        if (i > 0) v = Math.min(v, d[j + W - 1] + D);
      }
      d[j] = v;
    }
  return d;
}

/** The plan on a one-metre grid. */
class Grid {
  minX: number; minZ: number; W: number; H: number;
  floor: Uint8Array;
  /** for floor cells, how high the ceiling stands over the floor (see `DungeonDef.headroom`) */
  head: Float32Array;
  /** for rock cells, distance to the nearest floor; for floor cells, to the nearest rock */
  toFloor: Float32Array; toRock: Float32Array;
  /** for floor cells where floors differ in height, the rectangle whose floor it is (the highest over its centre) */
  under: Int32Array;
  constructor(private d: DungeonDef, pad: number) {
    this.minX = Math.floor(Math.min(...d.rects.map((r) => r.x0))) - pad;
    this.minZ = Math.floor(Math.min(...d.rects.map((r) => r.z0))) - pad;
    this.W = Math.ceil(Math.max(...d.rects.map((r) => r.x1))) + pad - this.minX;
    this.H = Math.ceil(Math.max(...d.rects.map((r) => r.z1))) + pad - this.minZ;
    this.floor = new Uint8Array(this.W * this.H);
    // a cell is floor when its centre lies inside a room
    for (const r of d.rects)
      for (let k = Math.round(r.z0 - this.minZ); k < Math.round(r.z1 - this.minZ); k++)
        for (let i = Math.round(r.x0 - this.minX); i < Math.round(r.x1 - this.minX); i++) this.floor[k * this.W + i] = 1;
    this.head = new Float32Array(this.W * this.H);
    for (let j = 0; j < this.W * this.H; j++)
      if (this.floor[j]) this.head[j] = d.headroom ? headroomAt(d, this.minX + (j % this.W) + 0.5, this.minZ + Math.floor(j / this.W) + 0.5) : WALL_H;
    this.toFloor = chamfer((i) => this.floor[i] === 1, this.W, this.H);
    this.toRock = chamfer((i) => this.floor[i] === 0, this.W, this.H);
    this.under = new Int32Array(this.W * this.H).fill(-1);
    const fl = d.floors;
    if (fl)
      for (let j = 0; j < this.W * this.H; j++) {
        if (!this.floor[j]) continue;
        const cx = this.minX + (j % this.W) + 0.5, cz = this.minZ + Math.floor(j / this.W) + 0.5;
        let y = -Infinity;
        d.rects.forEach((r, i) => {
          if (cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1 && floorOf(fl[i], cx, cz) > y) { y = floorOf(fl[i], cx, cz); this.under[j] = i; }
        });
      }
  }
  /**
   * How high a floor cell's floor stands at a point of it, corners included, above `Y0`: its own
   * floor's line, so the two sides of a drop each keep their own height at the edge between them.
   */
  lift(i: number, k: number, x: number, z: number) {
    const r = this.under[k * this.W + i];
    return r < 0 ? 0 : floorOf(this.d.floors![r], x, z);
  }
  /** The slope a floor cell lies on, if it does. */
  slope(i: number, k: number): Exclude<Floor, number> | null {
    const r = this.under[k * this.W + i];
    const f = r < 0 ? 0 : this.d.floors![r];
    return typeof f === 'number' || f.ya === f.yb ? null : f;
  }
  isFloor(i: number, k: number) {
    return i >= 0 && k >= 0 && i < this.W && k < this.H && this.floor[k * this.W + i] === 1;
  }
  at(x: number, z: number) {
    return this.isFloor(Math.floor(x - this.minX), Math.floor(z - this.minZ));
  }
  /** the headroom over a point of floor, 0 in the rock */
  headAt(x: number, z: number) {
    const i = Math.floor(x - this.minX), k = Math.floor(z - this.minZ);
    return this.isFloor(i, k) ? this.head[k * this.W + i] : 0;
  }
}

/** A straight stretch of wall facing into the floor along (nx, nz), `h` high, over a floor `f` above Y0 (dressed as if level with Y0, then lifted). */
interface Run { nx: number; nz: number; line: number; a: number; b: number; h: number; f: number }

/** Where along a run, and how far out from the wall, in world coordinates. */
function onRun(r: Run, t: number, out: number) {
  return r.nx !== 0 ? { x: r.line + r.nx * out, z: t } : { x: t, z: r.line + r.nz * out };
}
/** The turn that makes a model's +z face out of the wall. */
const faceOut = (r: Run) => Math.atan2(r.nx, r.nz);

/** A source of light: a pool light can sit here. */
interface Source {
  x: number; y: number; z: number; color: THREE.Color; power: number; phase: number;
  /** a centrepiece's light: always gets a pool light while the hero is within KEEP metres */
  keep?: boolean;
}
const KEEP = 60;

// --- the parts of a dungeon ---------------------------------------------------------------

const Y0 = DUNGEON_FLOOR, TOP = DUNGEON_FLOOR + WALL_H;

interface Parts {
  prop: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
  /** glowing parts that shine through the fog: the boss chamber's centrepiece, seen from its door */
  beacon: THREE.BufferGeometry[];
  halos: { x: number; y: number; z: number; color: string; size: number }[];
  sources: Source[];
  /** flames that lick and sway: of torches, braziers and candles */
  fire: THREE.BufferGeometry[];
  /** fires that throw sparks: where, in what colour, how many at a time and how high they climb */
  sparks: Spark[];
}

export interface Spark { x: number; y: number; z: number; color: string; many: number; rise: number }

/**
 * The colour a flame of this glow burns: the same hue at full strength and no paler than half,
 * since a flame is drawn several times as bright as its colour and a pale one burns out to white.
 */
export function burning(glow: string) {
  const hsl = tmpColor.set(glow).getHSL({ h: 0, s: 0, l: 0 });
  return '#' + tmpColor.setHSL(hsl.h, 1, Math.min(hsl.l, 0.5)).getHexString();
}

function torch(p: Parts, r: Run, t: number, th: Look, rng: Rng, kind: 'sconce' | 'cage') {
  const ry = faceOut(r);
  const at = (out: number) => onRun(r, t, out);
  const iron = '#2a2624';
  const plate = at(0.06), rod = at(0.28), cup = at(0.45);
  p.prop.push(paint(put(box(0.28, 0.5, 0.12), plate.x, Y0 + 2.45, plate.z, ry), iron));
  p.prop.push(paint(put(box(0.07, 0.07, 0.45).rotateX(-0.5), rod.x, Y0 + 2.55, rod.z, ry), iron));
  if (kind === 'cage') {
    for (const [dx, dz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]])
      p.prop.push(paint(put(box(0.03, 0.38, 0.03).translate(dx, 0, dz), cup.x, Y0 + 2.95, cup.z, ry), iron));
  }
  p.prop.push(paint(put(new THREE.CylinderGeometry(0.16, 0.08, 0.18, 7), cup.x, Y0 + 2.72, cup.z), iron));
  p.fire.push(...flame(cup.x, Y0 + 2.8, cup.z, 0.5 + rng.next() * 0.14, burning(th.glow)));
  p.sparks.push({ x: cup.x, y: Y0 + 3.0, z: cup.z, color: th.glow, many: 5, rise: 0.8 });
  p.halos.push({ x: cup.x, y: Y0 + 3.0, z: cup.z, color: th.light, size: 1.6 });
  const l = at(0.9);
  p.sources.push({ x: l.x, y: Y0 + 3.0, z: l.z, color: new THREE.Color(th.light), power: 40, phase: rng.next() * 100 });
}

function crystals(p: Parts, x: number, z: number, th: Look, rng: Rng, scale: number, light: boolean, lx = x, lz = z) {
  const n = 3 + rng.int(0, 3);
  for (let i = 0; i < n; i++) {
    const h = (0.8 + rng.next() * 1.6) * scale, w = (0.16 + rng.next() * 0.14) * scale;
    const g = new THREE.OctahedronGeometry(1, 0).scale(w, h, w)
      .rotateZ((rng.next() - 0.5) * 0.9).rotateX((rng.next() - 0.5) * 0.9);
    p.accent.push(paint(put(g, x + (rng.next() - 0.5) * 0.9 * scale, Y0 + h * 0.55, z + (rng.next() - 0.5) * 0.9 * scale, rng.next() * 3), th.accent, 0.85 + rng.next() * 0.3));
  }
  if (light) {
    p.halos.push({ x, y: Y0 + 0.9 * scale, z, color: th.light, size: 2.4 * scale });
    p.sources.push({ x: lx, y: Y0 + 1.8, z: lz, color: new THREE.Color(th.light), power: 20, phase: rng.next() * 100 });
  }
}

function mushrooms(p: Parts, x: number, z: number, th: Look, rng: Rng, light: boolean) {
  const n = 3 + rng.int(0, 4);
  for (let i = 0; i < n; i++) {
    const s = 0.45 + rng.next() * 0.9;
    const mx = x + (rng.next() - 0.5) * 1.4, mz = z + (rng.next() - 0.5) * 1.4;
    p.prop.push(paint(put(new THREE.CylinderGeometry(0.06 * s, 0.1 * s, 0.7 * s, 6), mx, Y0 + 0.35 * s, mz), '#d8d0b4'));
    p.glow.push(paint(put(new THREE.SphereGeometry(0.32 * s, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), mx, Y0 + 0.66 * s, mz), i % 3 ? th.glow : '#c8ff8a'));
  }
  if (light) {
    p.halos.push({ x, y: Y0 + 0.7, z, color: th.light, size: 2.6 });
    p.sources.push({ x, y: Y0 + 1.2, z, color: new THREE.Color(th.light), power: 30, phase: rng.next() * 100 });
  }
}

function brazier(p: Parts, x: number, z: number, th: Look, rng: Rng) {
  const iron = '#2b2523';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    p.prop.push(paint(put(box(0.08, 1.0, 0.08).rotateX(0.25).translate(0, 0.5, 0.25), x, Y0, z, a), iron));
  }
  p.prop.push(paint(put(new THREE.CylinderGeometry(0.62, 0.34, 0.36, 9, 1, true), x, Y0 + 1.1, z), iron));
  p.glow.push(paint(put(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 9), x, Y0 + 1.2, z), th.glow));
  for (let i = 0; i < 4; i++)
    p.fire.push(...flame(x + (rng.next() - 0.5) * 0.6, Y0 + 1.22, z + (rng.next() - 0.5) * 0.6, 0.6 + rng.next() * 0.35, burning(th.glow)));
  p.sparks.push({ x, y: Y0 + 1.5, z, color: th.glow, many: 12, rise: 1.3 });
  p.halos.push({ x, y: Y0 + 1.5, z, color: th.light, size: 3.2 });
  p.sources.push({ x, y: Y0 + 2.0, z, color: new THREE.Color(th.light), power: 40, phase: rng.next() * 100 });
}

/** A pillar from the floor up to a ceiling `H` metres overhead. */
function pillar(p: Parts, th: Theme, look: Look, x: number, z: number, rng: Rng, H = WALL_H) {
  const WALL_H = H, TOP = Y0 + H;
  if (th === 'grove') {
    // a root-bound trunk holding up the earth
    p.prop.push(paint(put(new THREE.CylinderGeometry(0.85, 1.2, WALL_H, 9, 3), x, Y0 + WALL_H / 2, z, rng.next() * 3), look.stone, 0.8));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng.next() * 0.5;
      const g = new THREE.ConeGeometry(0.4, 2.2, 6).rotateZ(-1.05).translate(1.1, 0.35, 0);
      p.prop.push(paint(put(g, x, Y0, z, a), look.stone, 0.7));
    }
    p.prop.push(paint(put(new THREE.CylinderGeometry(1.6, 0.9, 0.9, 9), x, TOP - 0.45, z), look.stone, 0.65));
  } else if (th === 'ice') {
    p.accent.push(paint(put(new THREE.CylinderGeometry(0.75, 0.95, WALL_H, 6), x, Y0 + WALL_H / 2, z, rng.next()), look.accent, 0.9));
    crystals(p, x + 0.9, z + 0.6, look, rng, 0.8, false);
  } else if (th === 'cinder') {
    p.prop.push(paint(put(new THREE.CylinderGeometry(0.95, 0.95, WALL_H, 6), x, Y0 + WALL_H / 2, z), look.stone, 0.9));
    p.prop.push(paint(put(new THREE.CylinderGeometry(1.3, 1.4, 0.5, 6), x, Y0 + 0.25, z), look.stone2));
    p.prop.push(paint(put(new THREE.CylinderGeometry(1.35, 1.1, 0.5, 6), x, TOP - 0.25, z), look.stone2));
  } else {
    p.prop.push(paint(put(box(1.9, 0.5, 1.9), x, Y0 + 0.25, z), look.stone2));
    p.prop.push(paint(put(box(1.5, 0.25, 1.5), x, Y0 + 0.62, z), look.stone));
    p.prop.push(paint(put(box(1.2, WALL_H - 1.4, 1.2), x, Y0 + 0.75 + (WALL_H - 1.4) / 2, z), look.stone));
    p.prop.push(paint(put(box(1.6, 0.3, 1.6), x, TOP - 0.5, z), look.stone));
    p.prop.push(paint(put(box(1.95, 0.35, 1.95), x, TOP - 0.18, z), look.stone2));
  }
}

function rubble(p: Parts, x: number, z: number, color: string, rng: Rng, n: number, spread: number) {
  for (let i = 0; i < n; i++) {
    const s = 0.12 + rng.next() * 0.3;
    p.prop.push(paint(put(new THREE.DodecahedronGeometry(s, 0).scale(1, 0.7, 1), x + (rng.next() - 0.5) * spread, Y0 + s * 0.4, z + (rng.next() - 0.5) * spread, rng.next() * 3), color, 0.7 + rng.next() * 0.4));
  }
}

function sarcophagus(p: Parts, x: number, z: number, ry: number, look: Look, rng: Rng) {
  p.prop.push(paint(put(box(1.15, 0.75, 2.4), x, Y0 + 0.375, z, ry), look.stone2));
  p.prop.push(paint(put(box(1.3, 0.18, 2.55), x, Y0 + 0.84, z, ry), look.stone));
  // the effigy on the lid
  const g = [
    box(0.5, 0.18, 1.3).translate(0, 1.0, 0.05),
    new THREE.SphereGeometry(0.17, 7, 5).translate(0, 1.04, -0.82),
    box(0.62, 0.1, 0.22).translate(0, 0.97, -0.55),
  ];
  for (const e of g) p.prop.push(paint(put(e, x, Y0, z, ry), look.stone, 1.1));
  if (rng.next() < 0.4) p.prop.push(paint(put(box(1.3, 0.18, 1.2).rotateZ(0.3), x + 0.7, Y0 + 0.4, z, ry), look.stone, 0.95));
}

function bones(p: Parts, x: number, z: number, rng: Rng) {
  for (let i = 0; i < 6; i++)
    p.prop.push(paint(put(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 4).rotateZ(Math.PI / 2), x + (rng.next() - 0.5) * 1.2, Y0 + 0.04, z + (rng.next() - 0.5) * 1.2, rng.next() * 6), '#d8cfb6'));
  p.prop.push(paint(put(new THREE.SphereGeometry(0.13, 7, 5).scale(1, 0.9, 1.15), x, Y0 + 0.12, z), '#e0d8c0'));
}

function candles(p: Parts, x: number, z: number, look: Look, rng: Rng) {
  const n = 3 + rng.int(0, 3);
  for (let i = 0; i < n; i++) {
    const h = 0.2 + rng.next() * 0.45, cx = x + (rng.next() - 0.5) * 0.7, cz = z + (rng.next() - 0.5) * 0.7;
    p.prop.push(paint(put(new THREE.CylinderGeometry(0.06, 0.07, h, 6), cx, Y0 + h / 2, cz), '#e8dcc0'));
    p.fire.push(...flame(cx, Y0 + h, cz, 0.16, burning(look.glow), true));
  }
  p.halos.push({ x, y: Y0 + 0.6, z, color: look.light, size: 1.4 });
}

function banner(p: Parts, r: Run, t: number, color: string, trim: string) {
  const ry = faceOut(r);
  const c = onRun(r, t, 0.08);
  p.prop.push(paint(put(box(1.5, 0.08, 0.08), c.x, TOP - 0.7, c.z, ry), '#3a2a1c'));
  const cloth = new THREE.PlaneGeometry(1.2, 2.4, 1, 4);
  // tattered hem and a slight sag
  const pos = cloth.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setZ(i, 0.03 + Math.sin((y + 1.2) * 1.3) * 0.03);
    if (y < -1.1) pos.setY(i, y + (pos.getX(i) > 0 ? 0.18 : -0.05));
  }
  cloth.computeVertexNormals();
  p.prop.push(paint(put(cloth, c.x, TOP - 1.95, c.z, ry), color));
  p.prop.push(paint(put(box(1.22, 0.1, 0.02).translate(0, 0, 0.06), c.x, TOP - 0.85, c.z, ry), trim));
  p.prop.push(paint(put(new THREE.CircleGeometry(0.28, 6).translate(0, 0, 0.065), c.x, TOP - 1.7, c.z, ry), trim));
}

/** A chain hanging `len` metres from a ceiling at `top`. */
function chain(p: Parts, x: number, z: number, len: number, rng: Rng, top = TOP) {
  const links = Math.round(len / 0.16);
  for (let i = 0; i < links; i++) {
    const g = new THREE.TorusGeometry(0.07, 0.022, 4, 6);
    if (i % 2) g.rotateY(Math.PI / 2);
    p.prop.push(paint(put(g, x, top - 0.1 - i * 0.16, z), '#3a3434', 0.9 + rng.next() * 0.2));
  }
}

function anvil(p: Parts, x: number, z: number, ry: number) {
  const g = [box(0.5, 0.45, 0.4).translate(0, 0.22, 0), box(0.3, 0.25, 0.3).translate(0, 0.55, 0), box(0.45, 0.22, 1.0).translate(0, 0.78, 0.05), new THREE.ConeGeometry(0.15, 0.4, 4).rotateX(Math.PI / 2).translate(0, 0.8, 0.7)];
  for (const e of g) p.prop.push(paint(put(e, x, Y0, z, ry), '#3d3a3c'));
}

function lavaPool(p: Parts, x: number, z: number, look: Look, rng: Rng) {
  const rx = 1.6 + rng.next() * 1.4, rz = 1.2 + rng.next() * 1.2;
  p.glow.push(paint(put(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2).scale(rx, 1, rz), x, Y0 + 0.04, z), '#ff7a1a'));
  p.glow.push(paint(put(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2).scale(rx * 0.55, 1, rz * 0.55), x + 0.2, Y0 + 0.05, z), '#ffd070'));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    p.prop.push(paint(put(new THREE.DodecahedronGeometry(0.35 + rng.next() * 0.25, 0).scale(1, 0.5, 1), x + Math.cos(a) * rx, Y0 + 0.1, z + Math.sin(a) * rz, rng.next() * 3), look.stone2));
  }
  p.halos.push({ x, y: Y0 + 0.4, z, color: '#ff6a1a', size: 4.5 });
  p.sources.push({ x, y: Y0 + 1.6, z, color: new THREE.Color('#ff5a18'), power: 38, phase: rng.next() * 100 });
}

function tube(points: THREE.Vector3[], r: number) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 6, r, 4, false);
}

/** Things along the walls, by theme. */
function dressWall(p: Parts, th: Theme, look: Look, r: Run, rng: Rng, corridor: boolean) {
  const L = r.b - r.a;
  if (L < 2) return;
  // pilasters, icicles and roots run to the top of this stretch of wall; torches and banners keep to a person's height
  const WALL_H = r.h, TOP = Y0 + r.h;
  const ry = faceOut(r);
  if (th === 'crypt' || th === 'cinder') {
    // pilasters every few metres, a torch on every other one, banners or chains between
    const m = Math.max(1, Math.round(L / 4.5));
    for (let j = 0; j < m; j++) {
      const t = r.a + ((j + 0.5) * L) / m;
      if (L >= 3) {
        const c = onRun(r, t, 0.15);
        p.prop.push(paint(put(box(0.8, WALL_H, 0.3), c.x, Y0 + WALL_H / 2, c.z, ry), look.stone, 0.92));
        const b = onRun(r, t, 0.25);
        p.prop.push(paint(put(box(1.0, 0.45, 0.5), b.x, Y0 + 0.22, b.z, ry), look.stone2));
        p.prop.push(paint(put(box(1.0, 0.3, 0.5), b.x, TOP - 0.15, b.z, ry), look.stone2));
      }
      if (j % 2 === 0) torch(p, r, t, look, rng, th === 'cinder' ? 'cage' : 'sconce');
      if (j < m - 1 && L / m >= 3.5) {
        const mid = r.a + ((j + 1) * L) / m;
        const roll = rng.next();
        if (th === 'crypt' && roll < 0.3 && !corridor) banner(p, r, mid, '#6a1f1c', '#c9a45a');
        else if (th === 'cinder' && roll < 0.35) { const c = onRun(r, mid, 0.25); chain(p, c.x, c.z, 1.5 + rng.next() * 1.8, rng, TOP); }
        else if (th === 'cinder' && roll < 0.45 && !corridor) banner(p, r, mid, '#2a1a1c', '#ff7a2a');
      }
    }
    // rubble, bones and candles at the foot of the wall
    for (let t = r.a + 1; t < r.b - 1; t += 2.5) {
      const roll = rng.next();
      const c = onRun(r, t, 0.6 + rng.next() * 0.5);
      if (roll < 0.18) rubble(p, c.x, c.z, look.stone2, rng, 4, 1.2);
      else if (th === 'crypt' && roll < 0.26) bones(p, c.x, c.z, rng);
      else if (th === 'crypt' && roll < 0.32 && !corridor) candles(p, c.x, c.z, look, rng);
    }
  } else if (th === 'ice') {
    // icicles hanging off the lip, glowing crystal clusters, drifts of snow
    for (let t = r.a + 0.4; t < r.b - 0.3; t += 0.9 + rng.next() * 0.6) {
      if (rng.next() < 0.5) continue;
      const len = 0.4 + rng.next() * 1.3;
      const c = onRun(r, t, 0.12 + rng.next() * 0.1);
      p.accent.push(paint(put(new THREE.ConeGeometry(0.08 + len * 0.06, len, 5).rotateX(Math.PI), c.x, TOP - len / 2, c.z), look.accent, 0.9 + rng.next() * 0.2));
    }
    const m = Math.max(1, Math.round(L / 9));
    for (let j = 0; j < m; j++) {
      const t = r.a + ((j + 0.5) * L) / m;
      const c = onRun(r, t, 0.55), l = onRun(r, t, 1.8);
      crystals(p, c.x, c.z, look, rng, 0.85, L >= 3, l.x, l.z);
    }
    for (let t = r.a + 1; t < r.b - 1; t += 2 + rng.next() * 2) {
      const c = onRun(r, t, 0.3);
      if (rng.next() < 0.55) p.prop.push(paint(put(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.1 + rng.next(), 0.5 + rng.next() * 0.4, 0.75), c.x, Y0 - 0.05, c.z, ry), '#dfeef8'));
      else if (rng.next() < 0.3) rubble(p, c.x, c.z, look.stone2, rng, 3, 1);
    }
  } else {
    // roots creeping down from above, vines, moss, glowing mushrooms
    for (let t = r.a + 0.6; t < r.b - 0.4; t += 1.3 + rng.next() * 1.4) {
      const c = onRun(r, t, 0.12);
      const len = 1.2 + rng.next() * 2.8;
      const dx = r.nz !== 0 ? (rng.next() - 0.5) * 0.8 : 0, dz = r.nx !== 0 ? (rng.next() - 0.5) * 0.8 : 0;
      const ox = r.nx * 0.25, oz = r.nz * 0.25;
      const pts = [new THREE.Vector3(c.x, TOP + 0.1, c.z), new THREE.Vector3(c.x + dx * 0.5 + ox * 0.5, TOP - len * 0.45, c.z + dz * 0.5 + oz * 0.5), new THREE.Vector3(c.x + dx + ox, TOP - len, c.z + dz + oz)];
      if (rng.next() < 0.55) p.prop.push(paint(tube(pts, 0.05 + rng.next() * 0.05), rng.next() < 0.5 ? '#3c2a18' : '#4d6a28'));
    }
    const m = Math.max(1, Math.round(L / 8));
    for (let j = 0; j < m; j++) {
      const t = r.a + ((j + 0.5) * L) / m;
      const c = onRun(r, t, 0.9);
      mushrooms(p, c.x, c.z, look, rng, L >= 3);
    }
    for (let t = r.a + 1; t < r.b - 1; t += 2.5 + rng.next() * 2) {
      const c = onRun(r, t, 0.35);
      const roll = rng.next();
      if (roll < 0.4) p.prop.push(paint(put(new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1 + rng.next(), 0.3 + rng.next() * 0.3, 0.7), c.x, Y0, c.z, ry), '#4a6a2a', 0.8 + rng.next() * 0.3));
      else if (roll < 0.6) {
        // a thick root arching out of the wall
        const a = onRun(r, t - 0.8, 0), b = onRun(r, t + 0.6, 1.6);
        p.prop.push(paint(tube([new THREE.Vector3(a.x, Y0 + 1.2, a.z), new THREE.Vector3((a.x + b.x) / 2, Y0 + 0.5, (a.z + b.z) / 2), new THREE.Vector3(b.x, Y0 - 0.1, b.z)], 0.16), '#3a2814'));
      }
    }
  }
}

/** Furnishing in the open rooms. */
/** The solid pieces the simulation placed (pillars and large furniture), each in the dungeon's style. */
function dressPieces(p: Parts, th: Theme, look: Look, d: DungeonDef, rng: Rng) {
  d.pieces.forEach((q, i) => {
    if (q.kind === 'pillar') pillar(p, th, look, q.x, q.z, rng, headroomAt(d, q.x, q.z));
    else if (th === 'crypt') sarcophagus(p, q.x, q.z, q.ry, look, rng);
    else if (th === 'cinder') { if (i % 2) anvil(p, q.x, q.z, q.ry + (rng.next() - 0.5) * 0.4); else brazier(p, q.x, q.z, look, rng); }
    else if (th === 'ice') crystals(p, q.x, q.z, look, rng, 1.3, true);
    else stump(p, q.x, q.z, look, rng);
  });
}

/** A broken root stump, glowing caps growing from it. */
function stump(p: Parts, x: number, z: number, look: Look, rng: Rng) {
  p.prop.push(paint(put(new THREE.CylinderGeometry(0.75, 1.0, 1.3, 8), x, Y0 + 0.65, z, rng.next() * 3), look.stone, 0.75));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng.next() * 0.6;
    p.prop.push(paint(put(new THREE.ConeGeometry(0.28, 1.3, 5).rotateZ(-1.15).translate(0.85, 0.2, 0), x, Y0, z, a), look.stone, 0.65));
  }
  for (let i = 0; i < 4; i++) {
    const a = rng.next() * Math.PI * 2, s = 0.5 + rng.next() * 0.5;
    p.glow.push(paint(put(new THREE.SphereGeometry(0.3 * s, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), x + Math.cos(a) * 0.45, Y0 + 1.3, z + Math.sin(a) * 0.45), i % 2 ? look.glow : '#c8ff8a'));
  }
  p.halos.push({ x, y: Y0 + 1.5, z, color: look.light, size: 2.8 });
  p.sources.push({ x, y: Y0 + 2, z, color: new THREE.Color(look.light), power: 30, phase: rng.next() * 100 });
}

/**
 * The boss chamber's centrepiece, against its back wall (see `seat` in game/dungeon.ts). Built in
 * local space, +z facing out into the chamber, then turned and placed; decoration only.
 */
function centrepiece(p: Parts, th: Theme, look: Look, d: DungeonDef, rng: Rng) {
  const { x: sx, z: sz, ry } = d.seat;
  // what reaches up into the roof (roots, a trunk, icicles, a chimney) reaches this chamber's
  const H = headroomAt(d, sx, sz) || WALL_H;
  const cs = Math.cos(ry), sn = Math.sin(ry);
  /** a local point to world */
  const W = (lx: number, lz: number) => ({ x: sx + lx * cs + lz * sn, z: sz - lx * sn + lz * cs });
  const at = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number) => put(g.translate(lx, ly, lz), sx, Y0, sz, ry);
  const light = (lx: number, ly: number, lz: number, color: string, power: number, halo = 3.5) => {
    const w = W(lx, lz);
    p.halos.push({ x: w.x, y: Y0 + ly, z: w.z, color, size: halo });
    p.sources.push({ x: w.x, y: Y0 + ly + 0.5, z: w.z, color: new THREE.Color(color), power, phase: rng.next() * 100, keep: true });
  };
  if (th === 'crypt') {
    // the Barrow King's throne on a stepped dais, burial urns either side, a tomb broken open
    [[7, 5.4, -0.9], [5.6, 4.2, -1.4], [4.2, 3.0, -1.9]].forEach(([w, dd, z], i) => p.prop.push(paint(at(box(w, 0.25, dd), 0, 0.125 + i * 0.25, z), i % 2 ? look.stone : look.stone2)));
    p.prop.push(paint(at(box(1.9, 0.6, 1.4), 0, 1.05, -2.0), look.stone));
    p.prop.push(paint(at(box(1.9, 3.2, 0.4), 0, 2.35, -2.65), look.stone, 0.9));
    for (const s of [-1, 1]) p.prop.push(paint(at(box(0.3, 0.55, 1.4), s * 0.95, 1.6, -2.0), look.stone2));
    p.prop.push(paint(at(box(2.2, 0.3, 0.55), 0, 4.05, -2.65), look.stone2));
    for (const s of [-0.7, 0, 0.7]) p.prop.push(paint(at(new THREE.ConeGeometry(0.16, s ? 0.5 : 0.8, 4), s, s ? 4.45 : 4.6, -2.65), '#c9a45a'));
    p.prop.push(paint(at(box(1.5, 0.08, 0.6), 0, 1.4, -1.9), '#5a1a18'));
    p.beacon.push(paint(at(new THREE.OctahedronGeometry(0.22, 0), 0, 4.0, -2.35), '#ffd77a'));
    // fire bowls on tall stands either side of the throne
    for (const s of [-1, 1]) {
      p.prop.push(paint(at(new THREE.CylinderGeometry(0.12, 0.2, 2.2, 6), s * 2.1, 1.1, -1.6), '#2b2523'));
      p.prop.push(paint(at(new THREE.CylinderGeometry(0.55, 0.3, 0.35, 8, 1, true), s * 2.1, 2.35, -1.6), '#2b2523'));
      for (let i = 0; i < 3; i++) p.beacon.push(paint(at(new THREE.ConeGeometry(0.2, 0.7 + rng.next() * 0.4, 5), s * 2.1 + (rng.next() - 0.5) * 0.4, 2.8, -1.6 + (rng.next() - 0.5) * 0.4), i ? look.glow : '#ffe6a0'));
      const f = W(s * 2.1, -1.6);
      p.halos.push({ x: f.x, y: Y0 + 2.9, z: f.z, color: look.light, size: 3.5 });
    }
    const urn = new THREE.LatheGeometry([[0, 0], [0.42, 0.05], [0.62, 0.55], [0.55, 1.3], [0.32, 1.65], [0.4, 1.85], [0, 1.9]].map(([a, b]) => new THREE.Vector2(a, b)), 10);
    for (const s of [-1, 1]) {
      p.prop.push(paint(at(urn.clone(), s * 3.3, 0, -1.3), look.stone, 1.05));
      candles(p, W(s * 3.3, 0.1).x, W(s * 3.3, 0.1).z, look, rng);
    }
    urn.dispose();
    const t = W(-5.2, -0.6);
    sarcophagus(p, t.x, t.z, ry + Math.PI / 2, look, rng);
    rubble(p, W(-4.4, 1).x, W(-4.4, 1).z, look.stone2, rng, 6, 1.6);
    light(0, 3.2, 0.5, look.light, 50, 6);
  } else if (th === 'grove') {
    // the heart of the hollow: roots wrench up into the roof round a split trunk, heartwood glowing within
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.15 + (0.7 * i) / 6) + (rng.next() - 0.5) * 0.2;
      const r0 = 3.2 + rng.next() * 1.4;
      const pts = [
        new THREE.Vector3(Math.cos(a) * r0, -0.1, -1.6 - Math.sin(a) * r0 * 0.5),
        new THREE.Vector3(Math.cos(a) * r0 * 0.5, 1.6, -1.8 - Math.sin(a) * 0.6),
        new THREE.Vector3(Math.cos(a) * 1.1, 3.4, -2.2),
        new THREE.Vector3(Math.cos(a) * (1.4 + rng.next()), H + 0.3, -2.6 - rng.next()),
      ];
      p.prop.push(paint(at(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.32 + rng.next() * 0.22, 6, false), 0, 0, 0), look.stone, 0.7 + rng.next() * 0.2));
    }
    const half = (a: number) => new THREE.CylinderGeometry(1.1, 1.5, H + 0.2, 10, 1, true, a, Math.PI * 0.8);
    p.prop.push(paint(at(half(0.25), 0, (H + 0.2) / 2, -2.2), look.stone, 0.85));
    p.prop.push(paint(at(half(Math.PI + 0.25), 0, (H + 0.2) / 2, -2.2), look.stone, 0.8));
    p.beacon.push(paint(at(new THREE.CylinderGeometry(0.55, 0.7, WALL_H - 0.4, 8), 0, (WALL_H - 0.4) / 2, -2.2), '#ffcf6a'));
    p.beacon.push(paint(at(new THREE.CylinderGeometry(0.3, 0.4, WALL_H, 6), 0, WALL_H / 2, -2.2), '#fff0b0'));
    for (let i = 0; i < 5; i++) {
      const lx = (rng.next() - 0.5) * 6, lz = -0.5 + rng.next() * 1.5;
      mushrooms(p, W(lx, lz).x, W(lx, lz).z, look, rng, false);
    }
    light(0, 2.4, -0.6, '#ffc46a', 50, 7);
  } else if (th === 'ice') {
    // the frost giant's bed of packed ice under a fur, a frozen hoard, icicles the size of spears
    p.accent.push(paint(at(box(9, 0.9, 4), 0, 0.45, -1.8), look.accent, 0.95));
    p.accent.push(paint(at(box(2, 0.7, 3.4), -3.6, 1.2, -1.8), look.accent, 1.1));
    p.prop.push(paint(at(box(6.6, 0.22, 3.7), 0.9, 1.0, -1.75).rotateZ(0), '#6b5238'));
    p.prop.push(paint(at(box(6.8, 0.12, 0.5), 0.9, 1.05, 0.15), '#7d6244'));
    for (let i = 0; i < 26; i++) {
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 1.6;
      p.prop.push(paint(at(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 8).rotateX((rng.next() - 0.5) * 1.2), 6.4 + Math.cos(a) * r, 0.05 + (1.6 - r) * 0.25 + rng.next() * 0.1, -1.0 + Math.sin(a) * r), '#d8b04a', 0.9 + rng.next() * 0.3));
    }
    p.prop.push(paint(at(new THREE.SphereGeometry(1.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), 6.4, 0, -1.0), '#c9a03e'));
    for (const [lx, lz, a] of [[5.2, -2.6, 0.2], [7.6, -2.4, -0.3]]) {
      p.prop.push(paint(at(box(1.2, 0.8, 0.8).rotateY(a), lx, 0.4, lz), '#5a3c22'));
      p.prop.push(paint(at(box(1.25, 0.12, 0.85).rotateY(a), lx, 0.85, lz), '#c9a45a'));
    }
    for (let lx = -6; lx <= 8; lx += 1.1 + rng.next() * 0.8) {
      const len = 1.8 + rng.next() * 2.2;
      p.accent.push(paint(at(new THREE.ConeGeometry(0.22 + len * 0.06, len, 6).rotateX(Math.PI), lx, H - len / 2, -3.6 + rng.next() * 0.8), look.accent, 0.9 + rng.next() * 0.2));
    }
    // a great frost crystal at the bed's head, lit from within
    for (let i = 0; i < 5; i++) {
      const h = 1.8 + rng.next() * 1.6;
      p.beacon.push(paint(at(new THREE.OctahedronGeometry(1, 0).scale(0.3, h, 0.3).rotateZ((rng.next() - 0.5) * 0.7).rotateX((rng.next() - 0.5) * 0.5), -5.4 + (rng.next() - 0.5), h * 0.55, -2.6 + (rng.next() - 0.5) * 0.8), i % 2 ? '#bfe9ff' : '#8fd6ff'));
    }
    light(-5.4, 2.2, -1.6, look.light, 44, 7);
  } else {
    // the Forge Regent's furnace: a brick hearth with a roaring mouth, its chimney up through the rock, a great anvil before it
    p.prop.push(paint(at(box(7, 4.2, 3.4), 0, 2.1, -2.3), look.stone2));
    p.prop.push(paint(at(box(7.4, 0.5, 3.8), 0, 4.45, -2.3), look.stone));
    p.prop.push(paint(at(box(2.4, H - 4.7 + 0.3, 2.4), 0, 4.7 + (H - 4.7 + 0.3) / 2, -2.6), look.stone2, 0.9));
    for (const s of [-1, 1]) p.prop.push(paint(at(box(0.6, 2.6, 0.5), s * 1.95, 1.3, -0.5), look.stone));
    p.prop.push(paint(at(box(4.5, 0.6, 0.55), 0, 2.85, -0.5), look.stone));
    p.beacon.push(paint(at(box(3.3, 2.3, 0.1), 0, 1.25, -0.62), '#ff7a1a'));
    p.beacon.push(paint(at(box(2.4, 1.5, 0.12), 0, 1.0, -0.55), '#ffd070'));
    for (let i = 0; i < 10; i++) p.glow.push(paint(at(new THREE.DodecahedronGeometry(0.22 + rng.next() * 0.2, 0), (rng.next() - 0.5) * 3, 0.15, 0.1 + rng.next() * 0.6), i % 3 ? '#ff6a1a' : '#ffb040'));
    const an = W(0, 3.2);
    anvil(p, an.x, an.z, ry + Math.PI / 2);
    const tongs = W(1.1, 3.2);
    p.prop.push(paint(put(box(0.06, 0.06, 1.1).rotateX(0.3), tongs.x, Y0 + 1.2, tongs.z, ry), '#2a2624'));
    for (const s of [-1, 1]) { const c = W(s * 4.6, -0.8); chain(p, c.x, c.z, 2.8, rng); }
    light(0, 1.6, 0.6, '#ff6a1a', 60, 7);
  }
}

/** Rooms this much higher than the rock get ribs across their vault. */
const VAULTED = WALL_H + 4;

/**
 * The upper reaches of a high room, so its height reads from below: ribs arching across from wall
 * to wall every few metres, springing from halfway up, with chains, roots or icicles hanging from
 * their crowns. One rib per stride of the longer side; nothing below head height.
 */
function vaults(p: Parts, th: Theme, look: Look, d: DungeonDef, rng: Rng) {
  d.rects.forEach((r, i) => {
    const h = d.headroom?.[i] ?? WALL_H;
    const wd = r.x1 - r.x0, dp = r.z1 - r.z0;
    if (h < VAULTED || Math.min(wd, dp) < 10) return;
    // across the narrower way, along the longer
    const acrossX = wd <= dp, span = acrossX ? wd : dp, length = acrossX ? dp : wd;
    const spring = h * 0.5, rise = h - 0.6 - spring;
    const n = Math.max(1, Math.round(length / 6.5));
    const color = th === 'grove' ? '#3a2814' : th === 'ice' ? look.accent : look.stone;
    const target = th === 'ice' ? p.accent : p.prop;
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const cx = acrossX ? (r.x0 + r.x1) / 2 : r.x0 + wd * t, cz = acrossX ? r.z0 + dp * t : (r.z0 + r.z1) / 2;
      const rib = new THREE.TorusGeometry(span / 2 - 0.25, th === 'grove' ? 0.38 : 0.32, 6, 18, Math.PI).scale(1, rise / (span / 2 - 0.25), 1);
      if (!acrossX) rib.rotateY(Math.PI / 2);
      target.push(paint(rib.translate(cx, Y0 + spring, cz), color, 0.8 + rng.next() * 0.15));
      // a corbel under each foot
      for (const s of [-1, 1]) {
        const fx = acrossX ? cx + s * (span / 2 - 0.4) : cx, fz = acrossX ? cz : cz + s * (span / 2 - 0.4);
        target.push(paint(put(box(0.9, 0.5, 0.9), fx, Y0 + spring - 0.25, fz), color, 0.7));
      }
      // from the crown: a chain, a root or icicles
      const top = Y0 + spring + rise;
      if (th === 'crypt' || th === 'cinder') chain(p, cx, cz, 2.5 + rng.next() * 3, rng, top);
      else if (th === 'grove') {
        const len = 3 + rng.next() * 3;
        p.prop.push(paint(tube([new THREE.Vector3(cx, top, cz), new THREE.Vector3(cx + 0.3, top - len * 0.5, cz - 0.2), new THREE.Vector3(cx - 0.2, top - len, cz + 0.3)], 0.12), '#3c2a18'));
      } else for (let k = 0; k < 3; k++) {
        const len = 1 + rng.next() * 2;
        p.accent.push(paint(put(new THREE.ConeGeometry(0.12 + len * 0.05, len, 5).rotateX(Math.PI), cx + (rng.next() - 0.5) * 2, top - 0.2 - len / 2, cz + (rng.next() - 0.5) * 2), look.accent, 0.9));
      }
    }
  });
}

/** Small clutter you can walk through, kept clear of the solid pieces and of doorways. */
function dressRoom(p: Parts, th: Theme, look: Look, d: DungeonDef, ri: number, rng: Rng, grid: Grid) {
  const r = d.rects[ri];
  const wd = r.x1 - r.x0, dp = r.z1 - r.z0;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const spot = () => {
    for (let i = 0; i < 12; i++) {
      const side = rng.int(0, 3);
      const x = side < 2 ? r.x0 + 4 + rng.next() * (wd - 8) : side === 2 ? r.x0 + 2.2 : r.x1 - 2.2;
      const z = side >= 2 ? r.z0 + 4 + rng.next() * (dp - 8) : side === 0 ? r.z0 + 2.2 : r.z1 - 2.2;
      // against a wall, so never in a doorway, and not under a piece
      if (grid.toRock[Math.floor(z - grid.minZ) * grid.W + Math.floor(x - grid.minX)] <= 3.01 && d.pieces.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + 2)) return { x, z };
    }
    return null;
  };
  if (th === 'crypt') {
    for (let k = 0; k < 3; k++) { const s = spot(); if (s) { bones(p, s.x, s.z, rng); if (rng.next() < 0.6) candles(p, s.x + 0.8, s.z + 0.5, look, rng); } }
    if (wd > 25 && dp > 25) {
      // an inlaid slab in the floor, candles at its corners
      p.prop.push(paint(put(box(6, 0.05, 4), cx, Y0 + 0.025, cz), look.stone2));
      for (const [ox, oz] of [[-2.6, -1.6], [2.6, 1.6]]) candles(p, cx + ox, cz + oz, look, rng);
    }
  } else if (th === 'cinder') {
    if (wd > 25) { const s = spot(); if (s) lavaPool(p, s.x, s.z, look, rng); }
    for (let k = 0; k < 2; k++) { const s = spot(); if (s) rubble(p, s.x, s.z, look.stone2, rng, 4, 1.4); }
  } else if (th === 'ice') {
    for (let k = 0; k < 2; k++) { const s = spot(); if (s) rubble(p, s.x, s.z, look.stone2, rng, 5, 2); }
  } else {
    for (let k = 0; k < 2; k++) { const s = spot(); if (s) mushrooms(p, s.x, s.z, look, rng, true); }
  }
}

/** Frames over the openings between rooms and corridors (not between the parts of one room). */
function doorways(p: Parts, th: Theme, look: Look, d: DungeonDef, grid: Grid) {
  const seen = new Set<string>();
  const room = layout(d).room;
  for (const [i, a] of d.rects.entries())
    for (const [j, b] of d.rects.entries()) {
      if (room[i] === room[j]) continue;
      // as high as the lower of the two: a passage into a vault keeps its own height, under a lintel
      const H = Math.min(d.headroom?.[i] ?? WALL_H, d.headroom?.[j] ?? WALL_H), HT = Y0 + H;
      const o = { x0: Math.max(a.x0, b.x0), z0: Math.max(a.z0, b.z0), x1: Math.min(a.x1, b.x1), z1: Math.min(a.z1, b.z1) };
      if (o.x0 >= o.x1 || o.z0 >= o.z1) continue;
      for (const [axis, line] of [['x', a.x0], ['x', a.x1], ['z', a.z0], ['z', a.z1]] as const) {
        const straddle = axis === 'x' ? b.x0 < line && line < b.x1 : b.z0 < line && line < b.z1;
        if (!straddle) continue;
        const lo = axis === 'x' ? o.z0 : o.x0, hi = axis === 'x' ? o.z1 : o.x1;
        const at = (s: number, t: number) => (axis === 'x' ? grid.at(s, t) : grid.at(t, s));
        // a doorway has rock on both sides of the line just past each end of the opening
        if (at(line - 0.5, lo - 0.5) && at(line + 0.5, lo - 0.5)) continue;
        if (at(line - 0.5, hi + 0.5) && at(line + 0.5, hi + 0.5)) continue;
        const key = `${axis}${line}:${lo}:${hi}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const P = (along: number, y: number, g: THREE.BufferGeometry) => (axis === 'x' ? g.translate(line, y, along) : g.rotateY(Math.PI / 2).translate(along, y, line));
        const span = hi - lo;
        if (th === 'grove') {
          const g = new THREE.TorusGeometry(span / 2 + 0.2, 0.32, 6, 12, Math.PI).scale(1, (H - 0.2) / (span / 2 + 0.2), 1).rotateY(Math.PI / 2);
          p.prop.push(paint(P((lo + hi) / 2, Y0, g), '#3a2814'));
          continue;
        }
        const target = th === 'ice' ? p.accent : p.prop;
        const col = th === 'ice' ? look.accent : look.stone;
        for (const e of [lo, hi]) {
          target.push(paint(P(e, Y0 + H / 2, box(1.0, H, 1.2).rotateY(Math.PI / 2)), col, 0.95));
          target.push(paint(P(e, Y0 + 0.3, box(1.3, 0.6, 1.5).rotateY(Math.PI / 2)), th === 'ice' ? look.accent : look.stone2, 0.85));
        }
        target.push(paint(P((lo + hi) / 2, HT - 0.4, box(1.1, 0.8, span + 1.4)), col, 0.9));
        if (th !== 'ice') p.prop.push(paint(P((lo + hi) / 2, HT - 0.55, box(1.0, 0.9, 0.7)), look.stone2, 1.05));
      }
    }
}

/** The way out: steps up to an arch on the entrance hall's back wall, filled with light. */
function exitPortal(p: Parts, look: Look, d: DungeonDef, grid: Grid, rng: Rng) {
  const s = startOf(d);
  const px = s.x - 4, pz = s.z;
  // the back wall of the hall, west of the portal
  let wx = Math.floor(px);
  while (grid.at(wx - 0.5, pz)) wx--;
  p.glow.push(paint(new THREE.TorusGeometry(1.5, 0.1, 6, 32).rotateX(-Math.PI / 2).translate(px + 1, Y0 + 0.04, pz), look.glow));
  p.glow.push(paint(new THREE.TorusGeometry(1.1, 0.04, 4, 32).rotateX(-Math.PI / 2).translate(px + 1, Y0 + 0.04, pz), look.glow));
  for (let i = 0; i < 3; i++) p.prop.push(paint(box(0.4, 0.22 * (i + 1), 4.4).translate(wx + 1.2 - i * 0.4, Y0 + 0.11 * (i + 1), pz), look.stone2, 0.9 + i * 0.05));
  for (const v of [-2.6, 2.6]) {
    p.prop.push(paint(box(0.9, WALL_H - 0.3, 0.9).translate(wx + 0.3, Y0 + (WALL_H - 0.3) / 2, pz + v), look.stone));
    p.prop.push(paint(box(1.2, 0.5, 1.2).translate(wx + 0.3, Y0 + 0.25, pz + v), look.stone2));
  }
  p.prop.push(paint(box(1.1, 0.7, 6.4).translate(wx + 0.3, TOP - 0.5, pz), look.stone));
  p.prop.push(paint(box(1.0, 0.95, 0.8).translate(wx + 0.45, TOP - 0.6, pz), look.stone2, 1.1));
  p.halos.push({ x: px + 1, y: Y0 + 0.6, z: pz, color: look.light, size: 5 });
  p.sources.push({ x: wx + 2.5, y: Y0 + 2.4, z: pz, color: new THREE.Color(look.glow), power: 40, phase: rng.next() * 100 });
}

/** The veil of light in the exit arch, drawn additively and stirring. */
function veilMaterial(color: string) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float time; uniform vec3 color; varying vec2 vUv;
      void main(){
        float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(1.0, 0.7, vUv.y);
        float w = 0.55 + 0.25 * sin(vUv.y * 9.0 - time * 2.0 + sin(vUv.x * 7.0 + time) * 1.5) + 0.2 * sin(vUv.x * 13.0 + time * 1.3);
        gl_FragColor = vec4(color * w * edge * 1.1, 1.0);
      }`,
  });
}

// --- glow and drifting motes, as point sprites ---------------------------------------------

const haloMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { time: { value: 0 }, vh: { value: 800 } },
  vertexShader: `attribute vec3 tint; attribute float size; attribute float phase; uniform float time; uniform float vh;
    varying vec3 vC; varying float vF;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vF = 0.82 + 0.12 * sin(time * 8.7 + phase) + 0.06 * sin(time * 21.3 + phase * 2.7);
      vC = tint;
      gl_PointSize = size * vF * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z);
    }`,
  fragmentShader: `varying vec3 vC; varying float vF;
    void main(){
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(max(0.0, 1.0 - d), 2.4);
      gl_FragColor = vec4(vC, a * 0.55 * vF);
    }`,
});

function halos(list: Parts['halos']) {
  const n = list.length;
  const pos = new Float32Array(n * 3), tint = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n);
  list.forEach((h, i) => {
    pos.set([h.x, h.y, h.z], i * 3);
    tmpColor.set(h.color);
    tint.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
    size[i] = h.size;
    phase[i] = i * 7.31;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  g.computeBoundingSphere();
  const pts = new THREE.Points(g, haloMaterial());
  pts.renderOrder = 3;
  return pts;
}

/** The clock every flame underground licks and sways by, in seconds. */
export const flameClock = { value: 0 };
let flameMat: THREE.Material | null = null;
const flames = () => (flameMat ??= fireMaterial(flameClock));

/** A number from a name, the same every time. */
function hashOf(name: string) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The sparks every fire in a dungeon throws, as one cloud of points: each climbs from its fire,
 * wanders, and goes out, over and over, out of step with the rest.
 */
export function sparkPoints(list: readonly Spark[], rng: Rng) {
  const n = list.reduce((sum, s) => sum + s.many, 0);
  const pos = new Float32Array(n * 3), tint = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  let i = 0;
  for (const s of list) {
    tmpColor.set(s.color).lerp(WHITE, 0.35);
    for (let k = 0; k < s.many; k++, i++) {
      pos.set([s.x, s.y, s.z], i * 3);
      tint.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
      seed.set([rng.next(), rng.next(), rng.next(), s.rise], i * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  g.computeBoundingSphere();
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, vh: { value: 800 } },
    vertexShader: `attribute vec3 tint; attribute vec4 seed; uniform float time; uniform float vh;
      varying vec3 vC; varying float vA;
      void main(){
        // each spark lives a second or two, then the next leaves the fire
        float life = fract(time * (0.35 + 0.3 * seed.x) + seed.y * 7.0);
        vec3 p = position;
        p.y += seed.w * life * (0.6 + 0.4 * seed.z);
        // it leaves to one side and wanders as it climbs
        float a = seed.z * 6.283 + seed.x * 40.0;
        p.x += (cos(a) * 0.1 + 0.12 * sin(time * 3.0 + seed.z * 40.0)) * life;
        p.z += (sin(a) * 0.1 + 0.12 * cos(time * 2.3 + seed.y * 40.0)) * life;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // bright as it leaves, out before it gets where it is going; a few flare
        vA = smoothstep(0.0, 0.08, life) * (1.0 - life) * (0.6 + 0.4 * sin(time * 17.0 + seed.y * 90.0));
        vC = tint;
        gl_PointSize = max(1.5, (0.035 + 0.035 * seed.y) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z));
      }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vC * 1.6, (1.0 - smoothstep(0.3, 1.0, d)) * vA);
      }`,
  }));
  pts.name = 'sparks';
  pts.renderOrder = 3;
  return pts;
}

const MOTE_BOX = new THREE.Vector3(44, 5.5, 44);
function motes(look: Look) {
  const m = look.motes;
  const seed = new Float32Array(m.count * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 }, vh: { value: 800 }, focus: { value: new THREE.Vector3() }, box: { value: MOTE_BOX },
      vel: { value: new THREE.Vector3(...m.vel) }, size: { value: m.size }, sway: { value: m.sway },
      color: { value: new THREE.Color(m.color) }, opacity: { value: m.opacity },
    },
    vertexShader: `attribute vec3 seed; uniform float time; uniform float vh; uniform vec3 focus; uniform vec3 box; uniform vec3 vel; uniform float size; uniform float sway;
      varying float vA;
      void main(){
        vec3 p = seed * box + vel * time;
        p.x += sin(time * 0.7 + seed.y * 40.0) * sway;
        p.z += cos(time * 0.55 + seed.x * 40.0) * sway;
        p.y += sin(time * 0.9 + seed.z * 30.0) * sway * 0.3;
        vec3 rel = mod(p - focus + box * 0.5, box) - box * 0.5;
        vec4 mv = modelViewMatrix * vec4(focus + rel, 1.0);
        gl_Position = projectionMatrix * mv;
        vec3 q = abs(rel) / box;
        float edge = (1.0 - smoothstep(0.36, 0.5, q.x)) * (1.0 - smoothstep(0.36, 0.5, q.z)) * (1.0 - smoothstep(0.3, 0.5, q.y));
        vA = edge * (0.55 + 0.45 * sin(time * 2.3 + seed.z * 50.0));
        gl_PointSize = size * (0.6 + 0.8 * seed.z) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z);
        gl_PointSize = max(gl_PointSize, 1.5);
      }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(color, a * a * vA * opacity);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return pts;
}

// --- materials ---------------------------------------------------------------------------

const mats = new Map<string, THREE.Material>();
/** The rock texture is the same for every theme: baked once, shared by each theme's material. */
let rock: DungeonTex | undefined;
const rockUsers: THREE.MeshStandardMaterial[] = [];
const applyRock = (m: THREE.MeshStandardMaterial) => { if (rock) { m.map = rock.map; m.normalMap = rock.normal; } };

function themeMat(th: Theme, part: 'floor' | 'wall' | 'rock' | 'roof' | 'prop' | 'accent' | 'glow' | 'beacon'): THREE.Material {
  const key = th + part;
  let m = mats.get(key);
  if (m) return m;
  const look = THEMES[th];
  if (part === 'floor' || part === 'wall') {
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: part === 'floor' ? look.floorRough : look.wallRough, metalness: 0 });
    const glow = th === 'cinder' && part === 'floor';
    if (glow) { sm.emissive = new THREE.Color('#ffffff'); sm.emissiveIntensity = 1.6; }
    const apply = (t: DungeonTex) => { sm.map = t.map; sm.normalMap = t.normal; if (t.emissive) sm.emissiveMap = t.emissive; };
    apply(dungeonTex(th, part, glow, apply));
    m = sm;
  } else if (part === 'rock' || part === 'roof') {
    const sm = new THREE.MeshStandardMaterial({ color: look.rock, vertexColors: true, roughness: 0.95 });
    rockUsers.push(sm);
    rock ??= dungeonTex(th, 'rock', false, (t) => { rock = t; for (const u of rockUsers) applyRock(u); });
    applyRock(sm);
    m = sm;
  } else if (part === 'prop') {
    m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
  } else if (part === 'accent') {
    m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: th === 'ice' ? 0.15 : 0.6, metalness: 0.05, emissive: look.accentGlow, emissiveIntensity: 0.3, transparent: th === 'ice', opacity: 0.88 });
  } else {
    m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: part !== 'beacon' });
  }
  if (part === 'wall' || part === 'rock' || part === 'roof' || part === 'prop' || part === 'accent') cutaway(m as THREE.MeshStandardMaterial, part === 'roof' ? 'roof' : part === 'rock' ? 'rim' : 'none');
  mats.set(key, m);
  return m;
}

/**
 * Whatever stands between the camera and the hero (wall, rock, pillar, lintel) dissolves in a
 * dithered cylinder around the line of sight, so the hero is never lost behind the stone. It is
 * cut in the shader: nothing to sort, and shadows are untouched.
 */
const CUT = { cutCam: { value: new THREE.Vector3() }, cutHero: { value: new THREE.Vector3() }, cutOn: { value: 0 } };
/**
 * The roof over rooms not yet seen this visit: each roof cell names up to three rooms that cover
 * it (-1 for none), and dissolves as the most open of them is revealed.
 */
const MAX_ROOMS = 64;
const ROOF = { roofOpen: { value: new Float32Array(MAX_ROOMS) } };
/** How bright the roof is, and how dim the rock around an unseen room, until it is seen. */
const COVERED_ROOF = 0.1, COVERED_RIM = 0.07;
/** 'roof' dissolves as its rooms open; 'rim' (the rock round the rooms) brightens as they open. */
function cutaway(m: THREE.MeshStandardMaterial, rooms: 'none' | 'roof' | 'rim' = 'none') {
  const tracked = rooms !== 'none';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, CUT, tracked ? ROOF : {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCutWorld;
        ${tracked ? `attribute vec3 rooms; uniform float roofOpen[${MAX_ROOMS}]; varying float vOpen;` : ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        ${tracked ? `vOpen = 0.0;
        for (int j = 0; j < 3; j++) { float r = rooms[j]; if (r > -0.5) vOpen = max(vOpen, roofOpen[int(r + 0.5)]); }` : ''}
        ${rooms === 'rim' ? `vColor.rgb *= mix(${COVERED_RIM.toFixed(2)}, 1.0, vOpen);` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCutWorld;
        uniform vec3 cutCam; uniform vec3 cutHero; uniform float cutOn;
        ${tracked ? 'varying float vOpen;' : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.98 + 0.01;
        ${rooms === 'roof' ? 'if (vOpen > ign) discard;' : ''}
        if (cutOn > 0.5) {
          vec3 ray = cutHero - cutCam;
          float t = dot(vCutWorld - cutCam, ray) / max(dot(ray, ray), 1e-4);
          float off = distance(vCutWorld, cutCam + ray * clamp(t, 0.0, 1.0));
          float k = step(0.02, t) * (1.0 - smoothstep(0.9, 0.98, t)) * (1.0 - smoothstep(1.4, 3.0, off));
          if (k > ign) discard;
        }`);
  };
  m.customProgramCacheKey = () => `dungeon-${rooms}`;
}

// --- building one dungeon -----------------------------------------------------------------

const ROCK_FADE = 7;

interface Built {
  def: DungeonDef;
  group: THREE.Group;
  sources: Source[];
  halo: THREE.Points;
  sparks: THREE.Points;
  veil: THREE.Mesh;
  motes: THREE.Points;
}

/** How high each step of a flight stands, about: a slope's rise is shared out in steps near this. */
const RISER = 0.25;

/**
 * A floor cell on a flight of steps: level treads at the heights the slope rounds to, a riser
 * wherever it steps, so the steps people see stay within half a riser of the slope they walk.
 * A riser that falls on the cell's near edge is drawn here, never by the cell before.
 */
function treads(m: Mesher, x: number, z: number, f: Exclude<Floor, number>, shade: number[]) {
  const n = Math.max(1, Math.round(Math.abs(f.yb - f.ya) / RISER)), rise = (f.yb - f.ya) / n;
  const along = f.along === 'x', u0 = along ? x : z, v0 = along ? z : x;
  const P = (u: number, v: number, y: number) => (along ? [u, Y0 + y, v] : [v, Y0 + y, u]);
  // the height of the tread over a point along the slope
  const step = (u: number) => f.ya + rise * Math.round((floorOf(f, along ? u : 0, along ? 0 : u) - f.ya) / rise);
  // where the treads change, inside this cell
  const cuts = [u0];
  for (let j = 0; j < n; j++) {
    const u = f.a + ((j + 0.5) / n) * (f.b - f.a);
    if (u > u0 + 1e-6 && u < u0 + 1 - 1e-6) cuts.push(u);
  }
  cuts.sort((p, q) => p - q);
  cuts.push(u0 + 1);
  // the cell's corner shades, along the slope at either side
  const side = (t: number, s: 0 | 1) => (along ? (s ? shade[3] + (shade[2] - shade[3]) * t : shade[0] + (shade[1] - shade[0]) * t)
    : (s ? shade[1] + (shade[2] - shade[1]) * t : shade[0] + (shade[3] - shade[0]) * t));
  const uv = (u: number, v: number) => (along ? [u / TILE, -v / TILE] : [v / TILE, -u / TILE]);
  let prev = step(u0 - 1e-4);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const a = cuts[c], b = cuts[c + 1], y = step((a + b) / 2);
    const ta = a - u0, tb = b - u0;
    m.quad([P(a, v0, y), P(b, v0, y), P(b, v0 + 1, y), P(a, v0 + 1, y)], [0, 1, 0],
      [uv(a, v0), uv(b, v0), uv(b, v0 + 1), uv(a, v0 + 1)], [side(ta, 0), side(tb, 0), side(tb, 1), side(ta, 1)]);
    if (Math.abs(y - prev) > 1e-6) {
      // the riser, faced down the flight
      const lo = Math.min(y, prev), hi = Math.max(y, prev), out = y > prev ? -1 : 1;
      const n3 = along ? [out, 0, 0] : [0, 0, out];
      const s0 = side(ta, 0) * 0.7, s1 = side(ta, 1) * 0.7;
      m.quad([P(a, v0, lo), P(a, v0 + 1, lo), P(a, v0 + 1, hi), P(a, v0, hi)], n3,
        [[v0 / TILE, lo / TILE], [(v0 + 1) / TILE, lo / TILE], [(v0 + 1) / TILE, hi / TILE], [v0 / TILE, hi / TILE]], [s0 * 0.8, s1 * 0.8, s1, s0]);
    }
    prev = y;
  }
}

/**
 * Set everything dressed as if on a level floor onto the floor under it: each piece as a whole, by
 * the floor under its middle, so nothing is sheared across a slope or split at a drop.
 */
function liftOntoFloors(p: Parts, d: DungeonDef) {
  for (const g of new Set([...p.prop, ...p.accent, ...p.glow, ...p.beacon, ...p.fire])) {
    g.computeBoundingBox();
    const b = g.boundingBox!, y = floorAt(d, (b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
    if (y !== 0) g.translate(0, y, 0);
  }
  for (const list of [p.halos, p.sources, p.sparks]) for (const q of list) q.y += floorAt(d, q.x, q.z);
}

/** Build a dungeon all at once. */
export function buildOne(d: DungeonDef): Built {
  const steps = buildSteps(d);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** Build a dungeon in a few steps, so it can be spread over frames while the hero nears its door. */
function* buildSteps(d: DungeonDef): Generator<void, Built> {
  const th = d.theme, look = THEMES[th];
  const rng = new Rng(d.ox + 17);
  const grid = new Grid(d, ROCK_FADE + 2);
  const { minX, minZ, W, H } = grid;
  const floor = new Mesher(), wall = new Mesher(), rock = new Mesher();
  const cell = (i: number, k: number) => k * W + i;
  yield;

  // shading at grid corners: darker where floor meets wall, rock fading out into the dark
  const floorShade = (i: number, k: number) => {
    let m = 1e9;
    for (const [di, dk] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const a = i + di, b = k + dk;
      if (!grid.isFloor(a, b)) return 0.32;
      m = Math.min(m, grid.toRock[cell(a, b)]);
    }
    return 0.32 + 0.68 * smooth(0, 3.2, m - 0.5);
  };
  const rockShade = (i: number, k: number) => {
    let m = 1e9;
    for (const [di, dk] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const a = i + di, b = k + dk;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      if (grid.isFloor(a, b)) return 1;
      m = Math.min(m, grid.toFloor[cell(a, b)]);
    }
    return 1.5 * Math.pow(1 - smooth(0.5, ROCK_FADE, m), 1.8);
  };
  const memo = (f: (i: number, k: number) => number) => {
    const c = new Float32Array((W + 1) * (H + 1)).fill(-1);
    return (i: number, k: number) => {
      const j = k * (W + 1) + i;
      return c[j] >= 0 ? c[j] : (c[j] = f(i, k));
    };
  };
  const fShade = memo(floorShade), rShade = memo(rockShade);
  // the rooms over a point (up to three), and for each rock cell the floor cell nearest it, so the
  // rock around a room stays dark until that room is seen
  const plan = layout(d);
  const roomsAt = (cx: number, cz: number) => {
    const over = [...new Set(d.rects.map((r, j) => (cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1 ? plan.room[j] : -1)).filter((j) => j >= 0))];
    if (over.length > 3) throw new Error(`${d.name}: more than three rooms overlap at ${cx - d.ox}, ${cz - d.oz}`);
    return [over[0] ?? -1, over[1] ?? -1, over[2] ?? -1];
  };
  const nearest = new Int32Array(W * H).fill(-1);
  const queue: number[] = [];
  for (let j = 0; j < W * H; j++) if (grid.floor[j]) { nearest[j] = j; queue.push(j); }
  for (let q = 0; q < queue.length; q++) {
    const j = queue[q], i = j % W, k = Math.floor(j / W);
    for (const [di, dk] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const a = i + di, b = k + dk;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const n = b * W + a;
      if (nearest[n] >= 0 || grid.toFloor[n] > ROCK_FADE + 1) continue;
      nearest[n] = nearest[j];
      queue.push(n);
    }
  }
  const runs = new Map<string, number[]>();
  for (let k = 0; k < H; k++)
    for (let i = 0; i < W; i++) {
      const x = minX + i, z = minZ + k;
      if (grid.isFloor(i, k)) {
        const c = [fShade(i, k), fShade(i + 1, k), fShade(i + 1, k + 1), fShade(i, k + 1)];
        const slope = grid.slope(i, k);
        if (slope && !slope.smooth) treads(floor, x, z, slope, c);
        else {
          const y = (vx: number, vz: number) => Y0 + grid.lift(i, k, vx, vz);
          floor.quad([[x, y(x, z), z], [x + 1, y(x + 1, z), z], [x + 1, y(x + 1, z + 1), z + 1], [x, y(x, z + 1), z + 1]], [0, 1, 0],
            [[x / TILE, -z / TILE], [(x + 1) / TILE, -z / TILE], [(x + 1) / TILE, -(z + 1) / TILE], [x / TILE, -(z + 1) / TILE]], c);
        }
        // a wall wherever this floor touches rock, up to this cell's ceiling
        const h = grid.head[cell(i, k)];
        for (const [di, dk] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const beside = grid.isFloor(i + di, k + dk);
          const nh = beside ? grid.head[cell(i + di, k + dk)] : 0;
          const nx = -di, nz = -dk;
          // the face's two vertical edges, and whether each is an inside corner
          const fx = di < 0 ? x : di > 0 ? x + 1 : null, fz = dk < 0 ? z : dk > 0 ? z + 1 : null;
          const e0 = fx !== null ? [fx, z] : [x, fz!], e1 = fx !== null ? [fx, z + 1] : [x + 1, fz!];
          const along0 = fx !== null ? e0[1] : e0[0], along1 = along0 + 1;
          // a face from `lo` to `hi` above Y0, given at each of its two edges, and its uvs
          const up = (lo: number[], hi: number[]) => [[e0[0], Y0 + lo[0], e0[1]], [e1[0], Y0 + lo[1], e1[1]], [e1[0], Y0 + hi[1], e1[1]], [e0[0], Y0 + hi[0], e0[1]]];
          const uvs = (lo: number[], hi: number[], s = TILE) => [[along0 / s, lo[0] / s], [along1 / s, lo[1] / s], [along1 / s, hi[1] / s], [along0 / s, hi[0] / s]];
          const fa = [grid.lift(i, k, e0[0], e0[1]), grid.lift(i, k, e1[0], e1[1])];
          const ca = [fa[0] + h, fa[1] + h];
          if (beside) {
            const fb = [grid.lift(i + di, k + dk, e0[0], e0[1]), grid.lift(i + di, k + dk, e1[0], e1[1])];
            // floor on both sides, the other higher: the face of the drop, seen from below
            if (fb[0] > fa[0] + 0.01 || fb[1] > fa[1] + 0.01) {
              const hi = [Math.max(fa[0], fb[0]), Math.max(fa[1], fb[1])];
              wall.quad(up(fa, hi), [nx, 0, nz], uvs(fa, hi), [0.42, 0.42, 0.78, 0.78]);
            }
            // this ceiling the higher: the lintel over the way through, faced into this room, and
            // behind it the rock above the lower ceiling
            const cb = [fb[0] + nh, fb[1] + nh];
            if (cb[0] < ca[0] - 0.01 || cb[1] < ca[1] - 0.01) {
              const lo = [Math.min(ca[0], Math.max(cb[0], fa[0])), Math.min(ca[1], Math.max(cb[1], fa[1]))];
              wall.quad(up(lo, ca), [nx, 0, nz], uvs(lo, ca), [0.62, 0.62, 0.5, 0.5]);
              rock.quad(up(lo, ca), [-nx, 0, -nz], uvs(lo, ca, 6), [0.55, 0.55, 0.45, 0.45], undefined, roomsAt(x + 0.5, z + 0.5));
            }
            continue;
          }
          const c0 = fx !== null ? !grid.isFloor(i, k - 1) : !grid.isFloor(i - 1, k);
          const c1 = fx !== null ? !grid.isFloor(i, k + 1) : !grid.isFloor(i + 1, k);
          // a taller wall keeps the usual bands at its foot and darkens over its upper reaches; on
          // a flight of steps its foot reaches down under the treads
          const ys = h === WALL_H ? [0, 0.6, 2.2, WALL_H] : [0, 0.6, 2.2, h - 2.3, h];
          const sh = h === WALL_H ? [0.42, 0.85, 1.0, 0.62] : [0.42, 0.85, 1.0, 0.82, 0.5];
          for (let s = 0; s < ys.length - 1; s++) {
            const k0 = c0 ? 0.62 : 1, k1 = c1 ? 0.62 : 1;
            const foot = s === 0 && slope ? RISER : 0;
            const lo = [fa[0] + ys[s] - foot, fa[1] + ys[s] - foot], hi = [fa[0] + ys[s + 1], fa[1] + ys[s + 1]];
            wall.quad(up(lo, hi), [nx, 0, nz], uvs(lo, hi),
              [sh[s] * k0, sh[s] * k1, sh[s + 1] * k1, sh[s + 1] * k0]);
          }
          // above the rock's level, the outside of a tall wall: a shell that hides the room until it is seen
          if (ca[0] > WALL_H + 0.01 || ca[1] > WALL_H + 0.01) {
            const lo = [WALL_H, WALL_H], hi = [Math.max(WALL_H, ca[0]), Math.max(WALL_H, ca[1])];
            rock.quad(up(lo, hi), [-nx, 0, -nz], uvs(lo, hi, 6), [0.55, 0.55, 0.45, 0.45], undefined, roomsAt(x + 0.5, z + 0.5));
          }
          // below it, over a sunken ceiling: the rock between it and the rock's level, faced into the room's shaft
          if (ca[0] < WALL_H - 0.01 || ca[1] < WALL_H - 0.01) {
            const lo = [Math.min(WALL_H, ca[0]), Math.min(WALL_H, ca[1])], hi = [WALL_H, WALL_H];
            rock.quad(up(lo, hi), [nx, 0, nz], uvs(lo, hi, 6), [0.45, 0.45, 0.55, 0.55], undefined, roomsAt(x + 0.5, z + 0.5));
          }
          // torches and dressing only on level floors (each is set on the floor in one piece)
          if (slope) continue;
          const key = `${nx},${nz},${fx ?? fz},${h},${fa[0]}`;
          let l = runs.get(key);
          if (!l) runs.set(key, (l = []));
          l.push(along0);
        }
      } else if (grid.toFloor[cell(i, k)] <= ROCK_FADE + 1) {
        const c = [rShade(i, k), rShade(i + 1, k), rShade(i + 1, k + 1), rShade(i, k + 1)];
        const f = nearest[cell(i, k)];
        rock.quad([[x, TOP, z], [x + 1, TOP, z], [x + 1, TOP, z + 1], [x, TOP, z + 1]], [0, 1, 0],
          [[x / 6, -z / 6], [(x + 1) / 6, -z / 6], [(x + 1) / 6, -(z + 1) / 6], [x / 6, -(z + 1) / 6]], c, undefined,
          f >= 0 ? roomsAt(minX + (f % W) + 0.5, minZ + Math.floor(f / W) + 0.5) : [-1, -1, -1]);
      }
    }

  yield;
  // the roof over every room, opened room by room as the hero sees into them
  if (plan.rooms > MAX_ROOMS) throw new Error(`${d.name} has more rooms than the roof can track`);
  const roofPos: number[] = [], roofRooms: number[] = [], roofUv: number[] = [], roofCol: number[] = [];
  for (let k = 0; k < H; k++)
    for (let i = 0; i < W; i++) {
      if (!grid.isFloor(i, k)) continue;
      const x = minX + i, z = minZ + k, cx = x + 0.5, cz = z + 0.5;
      const ids = roomsAt(cx, cz), top = Y0 + grid.head[cell(i, k)] + 0.01;
      for (const [vx, vz] of [[x, z], [x, z + 1], [x + 1, z + 1], [x, z], [x + 1, z + 1], [x + 1, z]]) {
        roofPos.push(vx, top + grid.lift(i, k, vx, vz), vz);
        roofRooms.push(...ids);
        roofUv.push(vx / 6, -vz / 6);
        roofCol.push(COVERED_ROOF, COVERED_ROOF, COVERED_ROOF);
      }
    }
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  roofGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roofPos.map((_, j) => (j % 3 === 1 ? 1 : 0)), 3));
  roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUv, 2));
  roofGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
  roofGeo.setAttribute('rooms', new THREE.Float32BufferAttribute(roofRooms, 3));
  roofGeo.computeBoundingSphere();

  yield;
  // contiguous stretches of wall, for torches and dressing
  const wallRuns: Run[] = [];
  for (const [key, list] of runs) {
    const [nx, nz, line, h, f] = key.split(',').map(Number);
    list.sort((a, b) => a - b);
    let a = list[0], prev = list[0];
    for (let j = 1; j <= list.length; j++) {
      if (j < list.length && list[j] === prev + 1) { prev = list[j]; continue; }
      wallRuns.push({ nx, nz, line, a, b: prev + 1, h, f });
      if (j < list.length) a = prev = list[j];
    }
  }
  wallRuns.sort((p, q) => p.line - q.line || p.a - q.a || p.nx - q.nx || p.nz - q.nz || p.h - q.h || p.f - q.f);

  const parts: Parts = { prop: [], accent: [], glow: [], beacon: [], halos: [], sources: [], fire: [], sparks: [] };
  const corridorAt = (x: number, z: number) => d.rects.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && Math.min(r.x1 - r.x0, r.z1 - r.z0) <= 8)
    && !d.rects.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && Math.min(r.x1 - r.x0, r.z1 - r.z0) > 8);
  for (const r of wallRuns) {
    const mid = onRun(r, (r.a + r.b) / 2, 1);
    dressWall(parts, th, look, r, rng, corridorAt(mid.x, mid.z));
  }
  d.rects.forEach((r, i) => {
    const wd = r.x1 - r.x0, dp = r.z1 - r.z0;
    if (wd > 18 && dp > 18) dressRoom(parts, th, look, d, i, rng, grid);
    else if (th === 'crypt' && Math.min(wd, dp) <= 8 && plan.members[plan.room[i]].length === 1 && typeof (d.floors?.[i] ?? 0) === 'number') {
      // a worn runner down the corridor (one of a single rectangle: a bending one would be patchy)
      const along = wd > dp;
      const len = (along ? wd : dp) - 6, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      const g = along ? box(len, 0.03, 2.2) : box(2.2, 0.03, len);
      parts.prop.push(paint(g.translate(cx, Y0 + 0.015, cz), '#5a1a18'));
      const t = along ? box(len, 0.035, 0.14) : box(0.14, 0.035, len);
      for (const o of [-1.05, 1.05]) parts.prop.push(paint(t.clone().translate(cx + (along ? 0 : o), Y0 + 0.018, cz + (along ? o : 0)), '#b08a42'));
      t.dispose();
    }
  });
  yield;
  dressPieces(parts, th, look, d, rng);
  centrepiece(parts, th, look, d, rng);
  if (d.headroom) vaults(parts, th, look, d, new Rng(d.ox + 29));
  doorways(parts, th, look, d, grid);
  exitPortal(parts, look, d, grid, rng);
  if (d.floors) liftOntoFloors(parts, d);

  yield;
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    group.add(mesh);
  };
  add(floor.build(), themeMat(th, 'floor'), false);
  add(wall.build(), themeMat(th, 'wall'), true);
  add(rock.build(), themeMat(th, 'rock'), false);
  // the roof neither casts nor takes shadows: once open it must not darken the room below
  group.add(new THREE.Mesh(roofGeo, themeMat(th, 'roof')));
  if (parts.prop.length) add(mergeGeometries(parts.prop, false)!, themeMat(th, 'prop'), true);
  if (parts.accent.length) add(mergeGeometries(parts.accent, false)!, themeMat(th, 'accent'), true);
  if (parts.glow.length) add(mergeGeometries(parts.glow, false)!, themeMat(th, 'glow'), false);
  if (parts.beacon.length) add(mergeGeometries(parts.beacon, false)!, themeMat(th, 'beacon'), false);
  if (parts.fire.length) {
    const fire = new THREE.Mesh(mergeGeometries(parts.fire, false)!, flames());
    fire.name = 'flames';
    group.add(fire);
  }
  for (const g of [...parts.prop, ...parts.accent, ...parts.glow, ...parts.beacon, ...parts.fire]) g.dispose();
  const halo = halos(parts.halos);
  group.add(halo);
  const sparks = sparkPoints(parts.sparks, new Rng(hashOf(d.id) + 77));
  group.add(sparks);
  // the veil in the exit arch
  const s = startOf(d);
  let wx = Math.floor(s.x - 4);
  while (grid.at(wx - 0.5, s.z)) wx--;
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(4.3, WALL_H - 1.05).rotateY(Math.PI / 2).translate(wx + 0.06, Y0 + (WALL_H - 1.05) / 2, s.z), veilMaterial(look.glow));
  group.add(veil);
  return { def: d, group, sources: parts.sources, halo, sparks, veil, motes: motes(look) };
}

// --- the view -----------------------------------------------------------------------------

const POOL = 10;

/** All dungeons, and the lights that follow the hero through the one they are in. */
export class DungeonView {
  readonly group = new THREE.Group();
  private built = new Map<DungeonDef, Built>();
  /** dungeons being built a step a frame while the hero is near their door */
  private pending = new Map<DungeonDef, Generator<void, Built>>();
  /** Called once a dungeon is built ahead of time, to compile its shaders before anyone goes in. */
  onPrepared: (() => void) | null = null;
  private lights: THREE.PointLight[] = [];
  private hero = new THREE.PointLight('#ffe2b8', 0, 16, 2);
  private halosOut: THREE.Points[] = [];
  /** the clock the fires at the doors burn by */
  private fire = { value: 0 };
  private current: Built | null = null;
  private order: number[] = [];
  /** what the hero has seen of the dungeon they are in, this visit */
  explore: Exploration | null = null;
  private lastT = 0;

  private doors: { x: number; z: number; dungeon: DungeonDef }[] = [];
  private baking = new Set<Theme>();

  private relief?: ReturnType<typeof tombReliefView>;
  private furnace = furnaceVent();

  constructor(private w: World) {
    this.group.add(this.furnace.group);
    // a dungeon's textures are baked once the hero nears its door, and its rooms built on entry
    this.doors = w.entrances.map((e) => ({ x: e.x, z: e.z, dungeon: e.dungeon }));
    const outside = buildDoorways(w.geo, w.entrances.map((e) => ({ x: e.x, z: e.z, facing: e.facing, theme: e.dungeon.theme })), THEMES);
    this.group.add(outside.group);
    this.fire = outside.time;
    if (outside.halos.length) {
      const glow = halos(outside.halos);
      this.group.add(glow);
      this.halosOut.push(glow);
    }
    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 20, 2);
      l.visible = false;
      this.lights.push(l);
      this.group.add(l);
    }
    this.hero.visible = false;
    this.group.add(this.hero);
  }

  private get(d: DungeonDef) {
    let b = this.built.get(d);
    if (!b) {
      // finish a build already under way, or do it all now
      const steps = this.pending.get(d);
      this.pending.delete(d);
      if (steps) for (let r = steps.next(); ; r = steps.next()) { if (r.done) { b = r.value; break; } }
      else b = buildOne(d);
      this.add(b);
    }
    return b;
  }

  private add(b: Built) {
    if (b.def.id === 'barrowdeep') {
      this.relief = tombReliefView();
      b.group.add(this.relief.group);
    }
    this.built.set(b.def, b);
    // only the dungeon the hero is in is drawn; the rest would cost draws from far away
    b.group.visible = false;
    this.group.add(b.group);
    b.motes.visible = false;
    this.group.add(b.motes);
  }

  /** Near a door: bake the dungeon's textures, then build it a step a frame and warm its shaders. */
  private prepare(focus: THREE.Vector3) {
    for (const door of this.doors) {
      const far = Math.hypot(door.x - focus.x, door.z - focus.z);
      const d = door.dungeon;
      if (far < 120 && !this.baking.has(d.theme)) {
        this.baking.add(d.theme);
        for (const part of ['floor', 'wall', 'rock'] as const) themeMat(d.theme, part);
      }
      if (far < 70 && !this.built.has(d) && !this.pending.has(d)) this.pending.set(d, buildSteps(d));
    }
    // one step of one build per frame
    for (const [d, steps] of this.pending) {
      const r = steps.next();
      if (r.done) {
        this.pending.delete(d);
        this.add(r.value);
        this.onPrepared?.();
      }
      break;
    }
  }

  /** Run `f` as if underground, with the dungeon's lights on, so shaders compile for them. */
  asUnderground(f: () => void) {
    const was = this.lights.map((l) => l.visible);
    for (const l of this.lights) l.visible = true;
    this.hero.visible = true;
    for (const b of this.built.values()) b.group.visible = true;
    try { f(); } finally {
      this.lights.forEach((l, i) => { l.visible = was[i]; });
      this.hero.visible = !!this.current;
      for (const b of this.built.values()) b.group.visible = b === this.current;
    }
  }

  /** Is this point in a room the hero hasn't seen yet this visit? (Monsters there stay hidden.) */
  covered(x: number, z: number) {
    return !!this.explore && !this.explore.seenAt(x, z);
  }

  /** Each frame: light the dungeon the focus is in (if any) from its nearest sources. */
  update(d: DungeonDef | undefined, focus: THREE.Vector3, time: number, vh: number, camera: THREE.Vector3) {
    if (d?.id === 'barrowdeep') this.relief?.update(this.w.tombRelief, time);
    this.furnace.update(d ? this.w.vent : null, time);
    if (!d) this.prepare(focus);
    const b = d ? this.get(d) : null;
    CUT.cutOn.value = b ? 1 : 0;
    CUT.cutCam.value.copy(camera);
    CUT.cutHero.value.set(focus.x, focus.y + 1.3, focus.z);
    if (b !== this.current) {
      if (this.current) this.current.motes.visible = this.current.group.visible = false;
      this.current = b;
      if (b) b.group.visible = true;
      this.explore = d && b ? new Exploration(d, focus.x, focus.z) : null;
      if (b) b.motes.visible = true;
      for (const l of this.lights) l.visible = !!b;
      this.hero.visible = !!b;
    }
    const t = time % 600;
    this.fire.value = flameClock.value = t;
    for (const x of this.built.values()) {
      const hm = x.halo.material as THREE.ShaderMaterial;
      hm.uniforms.time.value = t;
      hm.uniforms.vh.value = vh;
      const sm = x.sparks.material as THREE.ShaderMaterial;
      sm.uniforms.time.value = t;
      sm.uniforms.vh.value = vh;
    }
    for (const h of this.halosOut) {
      const hm = h.material as THREE.ShaderMaterial;
      hm.uniforms.time.value = t;
      hm.uniforms.vh.value = vh;
    }
    const dt = Math.min(0.1, Math.max(0, time - this.lastT));
    this.lastT = time;
    if (!b) return;
    if (this.explore) {
      this.explore.update(focus.x, focus.z, dt);
      ROOF.roofOpen.value.set(this.explore.open);
    }
    (b.veil.material as THREE.ShaderMaterial).uniforms.time.value = t;
    const mu = (b.motes.material as THREE.ShaderMaterial).uniforms;
    mu.time.value = t;
    mu.vh.value = vh;
    mu.focus.value.set(focus.x, DUNGEON_FLOOR + floorAt(b.def, focus.x, focus.z) + MOTE_BOX.y / 2, focus.z);
    // the nearest sources get the pool's lights; the farthest of them fades as the next one nears
    const src = b.sources;
    if (this.order.length !== src.length) this.order = src.map((_, i) => i);
    const d2 = (i: number) => (src[i].x - focus.x) ** 2 + (src[i].z - focus.z) ** 2;
    // a centrepiece in sight range jumps the queue, so it is lit from its chamber's door
    const kept = (i: number) => !!src[i].keep && d2(i) < KEEP * KEEP;
    const rank = (i: number) => (kept(i) ? -1 : d2(i));
    this.order.sort((p, q) => rank(p) - rank(q));
    const cut = src.length > POOL ? Math.sqrt(d2(this.order[POOL])) : Infinity;
    for (let j = 0; j < POOL; j++) {
      const l = this.lights[j];
      if (j >= src.length) { l.intensity = 0; continue; }
      const s = src[this.order[j]];
      const dist = Math.sqrt(d2(this.order[j]));
      const fade = kept(this.order[j]) ? Math.min(1, (KEEP - dist) / 8) : Math.min(1, (cut - dist) / 6);
      const flicker = 0.84 + 0.1 * Math.sin(time * 8.7 + s.phase) + 0.06 * Math.sin(time * 21.3 + s.phase * 2.7);
      l.position.set(s.x, s.y, s.z);
      l.color.copy(s.color);
      l.intensity = s.power * flicker * fade;
    }
    this.hero.position.set(focus.x, focus.y + 3.2, focus.z);
    this.hero.intensity = 14;
  }
}
