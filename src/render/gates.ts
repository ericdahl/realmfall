/**
 * The three realm gates. Each is a ring of standing stones with the realm's marks cut into them,
 * a ward ring let into the paving, and an arch with the way through hanging in it like a veil.
 * The plan is the same in every realm and the building is not: Valmora's masons turned a round
 * arch in dressed stone, Eldwyn raised a pointed one of rough pillars bound in roots, and Hroth
 * stood up two great stones and laid a third across them, under snow and hung with ice.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REALM_DEFS, SITES, type Geo, type Site } from '../game/geo';
import { hash2 } from '../game/rng';
import { drift, lump, paint, shard } from './doorways';
import type { Lit } from './nightLights';
import { rough, sweep, taper } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

/** The ring: how far out its stones stand, and how many places there are round it (two are left open for the road). */
export const RING = { radius: 14, places: 10 };
/** The arch: how far behind the middle of the ring it stands, and half the width of its opening. */
export const ARCH = { back: 6.5, half: 3, depth: 1.4 };
/** The ward ring let into the paving. */
export const WARD = 10.7;

export type ArchKind = 'round' | 'pointed' | 'lintel';
interface Style { arch: ArchKind; stone: string; foot: string; reach: number; rise: number }
/** What each realm builds its gate from. `rise` is where the arch springs from, or the lintel lies. */
export const GATE_STYLE: Style[] = [
  // pale dressed limestone, a little moss at the foot
  { arch: 'round', stone: '#fff6e4', foot: '#a9b472', reach: 0.9, rise: 5.2 },
  // green-grey stone the wood has half taken back
  { arch: 'pointed', stone: '#e6e6c6', foot: '#86a85c', reach: 1.9, rise: 4.4 },
  // blue-grey stone, rimed from the ground up
  { arch: 'lintel', stone: '#d6e6f6', foot: '#ffffff', reach: 1.2, rise: 6.6 },
];

/** The outline of the way through, as [across, up] points from the sill round and back to it. */
export function archOutline(kind: ArchKind, half: number, rise: number): [number, number][] {
  const out: [number, number][] = [];
  const line = (z0: number, y0: number, z1: number, y1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(z1 - z0, y1 - y0) / 0.7));
    for (let i = 0; i < n; i++) out.push([z0 + ((z1 - z0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  line(half, 0, half, rise);
  if (kind === 'round') {
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI; out.push([half * Math.cos(t), rise + half * Math.sin(t)]); }
  } else if (kind === 'pointed') {
    const { c, r, top } = ogive(half);
    for (let i = 0; i < 8; i++) { const t = (i / 8) * top; out.push([-c + r * Math.cos(t), rise + r * Math.sin(t)]); }
    for (let i = 0; i < 8; i++) { const t = top - (i / 8) * top; out.push([c - r * Math.cos(t), rise + r * Math.sin(t)]); }
  } else {
    line(half, rise, -half, rise);
  }
  line(-half, rise, -half, 0);
  line(-half, 0, half, 0);
  return out;
}

/** A pointed arch is two arcs struck from beyond the middle: how far beyond, their radius, and the angle they meet at. */
function ogive(half: number) {
  const c = half * 0.35, r = half + c;
  return { c, r, top: Math.acos(c / r), peak: Math.sqrt(r * r - c * c) };
}

/** How high the way through stands at its middle. */
export function archHeight(kind: ArchKind, half: number, rise: number) {
  return kind === 'round' ? rise + half : kind === 'pointed' ? rise + ogive(half).peak : rise;
}

/** A standing stone, its broad face to +z: undressed, narrowing, none like another. */
function standing(w: number, h: number, d: number, seed: number, by = 0.34, power = 1.7) {
  return taper(rough(new THREE.BoxGeometry(w, h, d, 2, 4, 2).translate(0, h / 2, 0), Math.min(w, d) * 0.085, seed), h, by, power);
}
/** A squared block with its arrises knocked off, standing on its bed. */
function block(w: number, h: number, d: number, seed: number) {
  return rough(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), 0.04, seed);
}
/** One stone of an arch: the piece of a ring between two angles, `depth` through. Angles turn from +z up through +y. */
function voussoir(cz: number, cy: number, r0: number, r1: number, t0: number, t1: number, depth: number, seed: number) {
  const g = new THREE.BoxGeometry(depth, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = r0 + (r1 - r0) * (p.getY(i) + 0.5), t = t1 + (t0 - t1) * (p.getZ(i) + 0.5);
    p.setXYZ(i, p.getX(i), cy + r * Math.sin(t), cz + r * Math.cos(t));
  }
  return rough(g, 0.035, seed);
}

/** Marks to cut in a stone: strokes as [x0, y0, x1, y1] on a face a stride wide and a stride and a half high. */
const RUNES: number[][][] = [
  [[0, 0, 0, 1.5], [0, 1.5, 0.4, 1.1], [0, 0.85, 0.4, 0.45]],
  [[-0.32, 0, 0.32, 1.5], [0.32, 0, -0.32, 1.5]],
  [[0, 0, 0, 1.5], [-0.38, 1.08, 0, 1.5], [0.38, 1.08, 0, 1.5]],
  [[-0.3, 0, -0.3, 1.5], [0.3, 0, 0.3, 1.5], [-0.3, 1.1, 0.3, 0.4]],
  [[0, 0, 0, 1.5], [0, 1.5, 0.36, 1.12], [0.36, 1.12, 0, 0.75]],
  [[-0.34, 0.75, 0, 1.5], [0, 1.5, 0.34, 0.75], [0.34, 0.75, 0, 0], [0, 0, -0.34, 0.75]],
  [[0, 0, 0, 1.5], [-0.36, 0.38, 0.36, 1.12], [-0.36, 1.12, 0.36, 0.38]],
];
/** A mark as bars lying in the plane z = 0, its foot at the origin. */
function rune(n: number, size = 1): THREE.BufferGeometry[] {
  return RUNES[n % RUNES.length].map(([x0, y0, x1, y1]) => {
    const len = Math.hypot(x1 - x0, y1 - y0) * size + 0.09;
    return new THREE.BoxGeometry(0.1, len, 0.2).rotateZ(Math.atan2(x0 - x1, y1 - y0)).translate(((x0 + x1) / 2) * size, ((y0 + y1) / 2) * size, 0);
  });
}

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[]; veil: THREE.BufferGeometry }

/** The veil in the arch: a fan from its middle out to the outline, each corner knowing how near the rim it is. */
function veil(kind: ArchKind, half: number, rise: number) {
  const outline = archOutline(kind, half, rise), mid = archHeight(kind, half, rise) / 2;
  const pos: number[] = [], at: number[] = [];
  const put = (z: number, y: number, edge: number) => { pos.push(0, y, z); at.push(z / half, (y - mid) / half, edge); };
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    put(0, mid, 0); put(a[0], a[1], 1); put(b[0], b[1], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('veil', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

/** Builds one gate's parts, in place in the world. */
function gate(geo: Geo, s: Site, lit: Lit): Parts {
  const realm = s.realm as number, style = GATE_STYLE[realm], seed = 500 + realm * 53;
  const parts: Parts = { stone: [], soft: [], glow: [], veil: new THREE.BufferGeometry() };
  const cs = Math.cos(s.facing), sn = Math.sin(s.facing);
  const P = (u: number, v: number) => ({ x: s.x + u * cs - v * sn, z: s.z + u * sn + v * cs });
  const y0 = groundY(geo, s.x, s.z);
  const foot = { colour: style.foot, reach: style.reach };
  const r = (k: number) => hash2(realm * 17 + 3, k, 4421);
  const mark = new THREE.Color(REALM_DEFS[realm].color).lerp(new THREE.Color('#ffffff'), 0.3).multiplyScalar(1.25);
  const dimMark = mark.clone().multiplyScalar(0.62);
  /** A shape made in the gate's own frame (x toward the frontier, z across, y up from the paving), moved into the world. */
  const fix = (g: THREE.BufferGeometry) => g.rotateY(-s.facing).translate(s.x, y0, s.z);

  // --- the ring ---------------------------------------------------------------------------
  for (let i = 0; i < RING.places; i++) {
    // the road runs through the ring: no stone stands in it
    if (i % (RING.places / 2) === 0) continue;
    const turn = (i / RING.places) * Math.PI * 2, a = s.facing + turn;
    const x = s.x + Math.cos(a) * RING.radius, z = s.z + Math.sin(a) * RING.radius;
    const w = 1.75 + r(i) * 0.7, h = 5.3 + r(i + 20) * 1.9, d = 1.15 + r(i + 40) * 0.35, by = 0.3 + r(i + 60) * 0.14;
    const leanX = (r(i + 80) - 0.5) * 0.09, leanZ = (r(i + 100) - 0.5) * 0.09;
    // its broad face to the middle of the ring
    const face = Math.atan2(-Math.cos(a), -Math.sin(a));
    const y = groundY(geo, x, z) - 0.3;
    const set = (g: THREE.BufferGeometry) => g.rotateX(leanX).rotateZ(leanZ).rotateY(face).translate(x, y, z);
    parts.stone.push(set(paint(standing(w, h, d, seed + i, by), style.stone, 1.0 + r(i + 120) * 0.14, foot)));
    // the mark, cut where the face is broad and lying back with it as the stone narrows
    const inAt = (yy: number) => (d / 2) * (1 - by * Math.pow(yy / h, 1.7));
    const low = 1.95, high = low + 1.5, tilt = Math.atan2(inAt(low) - inAt(high), high - low);
    for (const bar of rune(i + realm * 3)) parts.glow.push(set(paint(bar.rotateX(-tilt).translate(0, low, inAt(low) - 0.02), mark)));
    if (style.arch === 'lintel') parts.soft.push(set(paint(drift(w * 0.42, seed + i + 9).translate(0, h - 0.12, 0), '#f4f8ff')));
    if (style.arch === 'pointed') {
      parts.soft.push(set(paint(lump(w * 0.3, seed + i + 9, 0.5).translate((r(i + 140) - 0.5) * 0.3, h - 0.2, 0), '#5f8f3c', 0.9 + r(i + 141) * 0.3)));
      // a root comes up out of the ground and takes hold of it
      const side = r(i + 150) < 0.5 ? -1 : 1, hw = w / 2 + 0.12;
      const path = [[side * (hw + 0.9), -0.3, 0.5], [side * (hw + 0.1), 0.5, 0.35], [side * hw * 0.5, 1.3, d / 2 + 0.08], [-side * hw * 0.4, 2.0 + r(i + 151) * 0.5, d / 2 - 0.05]];
      parts.soft.push(set(paint(sweep(path.map(([px, py, pz]) => new THREE.Vector3(px, py, pz)), [0.2, 0.16, 0.11, 0.04], 5), '#5a4a35', 0.9)));
    }
    // kerbstones between this stone and the next, save across the road
    const next = (i + 1) % RING.places;
    if (next % (RING.places / 2) !== 0) {
      for (let k = 1; k <= 3; k++) {
        const ka = a + (k / 4) * ((Math.PI * 2) / RING.places), kr = RING.radius + (r(i * 7 + k) - 0.5) * 0.5;
        const kx = s.x + Math.cos(ka) * kr, kz = s.z + Math.sin(ka) * kr;
        parts.stone.push(paint(lump(0.5 + r(i * 7 + k + 200) * 0.3, seed + i * 7 + k, 0.62), style.stone, 0.86 + r(i * 7 + k + 300) * 0.14, foot)
          .rotateY(r(i * 7 + k + 400) * 6).translate(kx, groundY(geo, kx, kz) - 0.12, kz));
      }
    }
  }

  // --- the ward ring: a line of light let into the paving, and a tick where each stone looks in ---
  {
    const ring = new THREE.RingGeometry(WARD - 0.09, WARD + 0.09, 72, 1).rotateX(-Math.PI / 2);
    const p = ring.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + s.x, groundY(geo, p.getX(i) + s.x, p.getZ(i) + s.z) + 0.045, p.getZ(i) + s.z);
    parts.glow.push(paint(ring, dimMark));
    for (let i = 0; i < RING.places; i++) {
      const a = s.facing + (i / RING.places) * Math.PI * 2, x = s.x + Math.cos(a) * (WARD - 0.55), z = s.z + Math.sin(a) * (WARD - 0.55);
      parts.glow.push(paint(new THREE.BoxGeometry(0.9, 0.02, 0.16).rotateY(-a).translate(x, groundY(geo, x, z) + 0.05, z), dimMark));
    }
  }

  // --- the arch -----------------------------------------------------------------------------
  const A = ARCH.half, H = style.rise, D = ARCH.depth, X = -ARCH.back;
  const top = archHeight(style.arch, A, H);
  if (style.arch === 'round') {
    for (const side of [-1, 1]) {
      const z = side * (A + 0.72);
      // a plinth, four courses and an impost for the arch to spring from
      parts.stone.push(fix(paint(block(1.95, 0.5, 1.95, seed + 60 + side).translate(X, -0.05, z), style.stone, 0.88, foot)));
      const course = (H - 0.75) / 4;
      for (let k = 0; k < 4; k++) {
        parts.stone.push(fix(paint(block(1.5 + r(k + side * 9 + 500) * 0.06, course, 1.5, seed + 70 + k * 2 + side).rotateY((r(k + side * 9 + 510) - 0.5) * 0.05).translate(X, 0.45 + k * course, z), style.stone, 0.96 + r(k + side * 9 + 520) * 0.1, foot)));
      }
      parts.stone.push(fix(paint(block(1.8, 0.32, 1.8, seed + 80 + side).translate(X, H - 0.3, z), style.stone, 1.06)));
      // a low mounting stone outside each pier, to stop a cart's wheel
      parts.stone.push(fix(paint(taper(block(0.9, 1.1, 0.9, seed + 84 + side), 1.1, 0.35).translate(X, -0.05, side * (A + 2.15)), style.stone, 0.9, foot)));
    }
    const n = 11;
    for (let k = 0; k < n; k++) {
      const key = k === (n - 1) / 2;
      const v = voussoir(0, H, A, A + (key ? 1.5 : 1.15), (k / n) * Math.PI + 0.012, ((k + 1) / n) * Math.PI - 0.012, D + (key ? 0.26 : 0) + (k % 2) * 0.05, seed + 90 + k);
      parts.stone.push(fix(paint(v.translate(X, 0, 0), style.stone, key ? 1.1 : 0.94 + r(k + 530) * 0.12)));
    }
    // the realm's mark on the keystone, on both faces
    for (const side of [-1, 1]) for (const bar of rune(2, 0.5)) parts.glow.push(fix(paint(bar.rotateY(Math.PI / 2).translate(X + side * (D / 2 + 0.1), H + A + 0.4, 0), mark)));
  } else if (style.arch === 'pointed') {
    const { c, r: R, top: meet, peak } = ogive(A);
    for (const side of [-1, 1]) {
      const z = side * (A + 0.72);
      // each pier is one rough pillar, and the wood has hold of it
      parts.stone.push(fix(paint(standing(1.6, H + 0.25, 1.6, seed + 60 + side, 0.1).translate(X, -0.25, z), style.stone, 1, foot)));
      for (const turn of [0, 1]) {
        const path: THREE.Vector3[] = [];
        for (let k = 0; k <= 7; k++) {
          const t = k / 7, ang = turn * Math.PI + side * t * 4.4 + r(side + turn * 3 + 600) * 2, rad = 0.86 - t * 0.14 + (k === 0 ? 0.7 : 0);
          path.push(new THREE.Vector3(X + Math.cos(ang) * rad, -0.3 + t * (H + 0.6), z + Math.sin(ang) * rad));
        }
        parts.soft.push(fix(paint(sweep(path, [0.2, 0.17, 0.15, 0.13, 0.11, 0.09, 0.07, 0.035], 5), '#5a4a35', 0.85 + turn * 0.15)));
      }
      parts.soft.push(fix(paint(lump(0.75, seed + 64 + side, 0.5).translate(X + 0.3, 0, z + side * 0.95), '#5f8f3c', 1.05)));
      // the arc on this side, struck from beyond the middle
      const n = 5;
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * meet + 0.014, t1 = ((k + 1) / n) * meet - 0.014;
        const v = side > 0 ? voussoir(-c, H, R, R + 1.05, t0, t1, D + (k % 2) * 0.06, seed + 90 + k) : voussoir(c, H, R, R + 1.05, Math.PI - t1, Math.PI - t0, D + (k % 2) * 0.06, seed + 100 + k);
        parts.stone.push(fix(paint(v.translate(X, 0, 0), style.stone, 0.92 + r(k + side * 7 + 530) * 0.14)));
      }
    }
    // where the arcs meet: a stone set on its point, and the mark under it
    parts.stone.push(fix(paint(rough(new THREE.BoxGeometry(D + 0.3, 1.25, 1.25), 0.05, seed + 120).rotateX(Math.PI / 4).translate(X, H + peak + 0.72, 0), style.stone, 1.08)));
    parts.soft.push(fix(paint(lump(0.5, seed + 121, 0.5).translate(X, H + peak + 1.45, 0), '#5f8f3c', 1.1)));
    for (const side of [-1, 1]) for (const bar of rune(5, 0.42)) parts.glow.push(fix(paint(bar.rotateY(Math.PI / 2).translate(X + side * (D / 2 + 0.25), H + peak + 0.42, 0), mark)));
  } else {
    for (const side of [-1, 1]) {
      const z = side * (A + 0.95);
      parts.stone.push(fix(paint(standing(1.9, H + 0.35, 2.0, seed + 60 + side, 0.13, 1.4).rotateZ(-0.012).translate(X, -0.3, z), style.stone, 1, foot)));
      parts.soft.push(fix(paint(drift(1.5, seed + 62 + side).translate(X + 0.5, -0.05, z + side * 1.2), '#f4f8ff')));
    }
    // the stone across the top, thicker at one end, and what the winter has left on and under it
    const span = A * 2 + 4.9;
    parts.stone.push(fix(paint(rough(new THREE.BoxGeometry(1.7, 1.35, span, 2, 1, 5).translate(0, 0.675, 0), 0.12, seed + 70).rotateX(0.02).translate(X, H, 0), style.stone, 1.08)));
    parts.soft.push(fix(paint(drift(2.0, seed + 71).scale(0.55, 1, 2.1).translate(X, H + 1.27, 0), '#f4f8ff')));
    for (let k = 0; k < 9; k++) {
      const z = (k / 8 - 0.5) * (span - 0.7), long = 0.5 + r(k + 700) * 0.9;
      // none hangs low enough in the way through to catch a spear
      if (Math.abs(z) < A - 0.2 && long > 0.8) continue;
      parts.soft.push(fix(paint(shard(0.2 + r(k + 710) * 0.1, long, seed + 72 + k).rotateX(Math.PI).translate(X + (r(k + 720) - 0.5) * 1.1, H + 0.06, z), '#d6efff', 1.15)));
    }
    for (const side of [-1, 1]) for (const bar of rune(0, 0.5)) parts.glow.push(fix(paint(bar.rotateY(Math.PI / 2).translate(X + side * 0.97, H + 0.3, 0), mark)));
  }
  // the sill: a threshold stone the veil stands on
  parts.stone.push(fix(paint(block(D + 0.9, 0.22, A * 2 + 0.2, seed + 130).translate(X, -0.1, 0), style.stone, 0.82, foot)));

  parts.veil = fix(veil(style.arch, A + 0.08, H + 0.04).translate(X, 0.1, 0));

  // --- its light after dark -----------------------------------------------------------------
  const colour = REALM_DEFS[realm].color;
  for (const side of [-1, 1]) {
    const p = P(X + side * 1.6, 0);
    lit.halos.push({ x: p.x, y: y0 + top * 0.5, z: p.z, color: colour, size: 10 });
    lit.pools.push({ x: P(X + side * 4, 0).x, y: y0, z: P(X + side * 4, 0).z, color: colour, radius: 9 });
  }
  const before = P(X + 2.2, 0);
  lit.sources.push({ x: before.x, y: y0 + top * 0.5, z: before.z, color: colour, power: 30 });
  return parts;
}

/** The veil's own stuff: the realm's colour drawn round and inward like water down a drain, bright at the rim. */
function veilMaterial(color: string, time: { value: number }) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 veil; varying vec3 vVeil;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVeil = veil;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vVeil;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float vr = length(vVeil.xy * vec2(1.0, 0.72));
        float va = atan(vVeil.y, vVeil.x);
        float s1 = sin(va * 3.0 + vr * 4.6 - time * 1.25);
        float s2 = sin(va * -5.0 + vr * 8.5 + time * 0.85 + s1 * 1.7);
        float s3 = sin(vVeil.y * 6.5 - time * 2.2 + s2 * 2.0 + vVeil.x * 2.3);
        float flow = 0.5 + 0.26 * s1 + 0.15 * s2 + 0.09 * s3;
        float rim = pow(vVeil.z, 5.0);
        float core = exp(-vr * vr * 1.5);
        diffuseColor.rgb = diffuseColor.rgb * (0.5 + 0.95 * flow) + vec3(1.0) * (0.5 * rim + 0.16 * core * flow + 0.24 * pow(flow, 5.0));
        diffuseColor.a = clamp(0.64 + 0.36 * rim + 0.22 * flow, 0.0, 0.97);`);
  };
  m.customProgramCacheKey = () => 'gate-veil';
  return m;
}

export interface Gates {
  group: THREE.Group;
  /** the clock the veils move by, in seconds */
  time: { value: number };
}

/** Every realm's gate, built where it stands. What it lights after dark goes into `lit`. */
export function buildGates(geo: Geo, lit: Lit): Gates {
  const group = new THREE.Group(), time = { value: 0 };
  group.name = 'gates';
  const stone = surfaceMaterial('stone', '#ffffff', true);
  const soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  // the ward ring lies on the paving: it must win against it at any distance
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const s of SITES) {
    if (s.kind !== 'gate') continue;
    const parts = gate(geo, s, lit);
    const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string, shadows: boolean) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false)!;
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === stone) merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      for (const g of list) g.dispose();
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadows;
      mesh.userData.realm = s.realm;
      group.add(mesh);
    };
    add(parts.stone, stone, 'gate stone', true);
    add(parts.soft, soft, 'gate soft', true);
    add(parts.glow, glow, 'gate glow', false);
    const veilMesh = new THREE.Mesh(parts.veil, veilMaterial(REALM_DEFS[s.realm as number].color, time));
    veilMesh.name = 'gate veil';
    veilMesh.userData.realm = s.realm;
    veilMesh.renderOrder = 1;
    group.add(veilMesh);
  }
  return { group, time };
}
