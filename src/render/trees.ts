/**
 * The trees themselves. Each kind is grown once from a seed into three meshes: bark (a trunk
 * with limbs), leaves (sprays cut from the leaf atlas, hung on the limbs) and a plain faceted
 * shape that stands in for both far away. `props.ts` plants them.
 */
import * as THREE from 'three';
import { vnoise } from '../game/noise';
import { Rng } from '../game/rng';
import { CELL, cellUV } from './leafTex';

export interface TreeModel {
  /** trunk and limbs, textured with bark */
  bark: THREE.BufferGeometry;
  /** leaf sprays, cut out by the atlas's alpha */
  leaves: THREE.BufferGeometry;
  /** the same tree for the distance: dark masses with a few big sprays standing off them, drawn with the leaves' own material */
  far: THREE.BufferGeometry;
  /** the same tree again toward the horizon, where it is a few dots high: see `distantShape` */
  distant?: THREE.BufferGeometry;
  birch?: boolean;
}

/** Sides of a distant tree's crown, and the slices its far shape is measured in. */
const DISTANT_SIDES = 5, DISTANT_BANDS = 8;

/**
 * A tree for the horizon: a three-sided trunk under a five-sided crown, fitted to the outline and
 * the colours of the tree's far shape. It has some two dozen triangles where the far shape has two
 * hundred, and past a few hundred metres, where a tree is a few dots high, the two look alike.
 */
export function distantShape(far: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = far.attributes.position, col = far.attributes.color;
  let top = 0;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
  const reach: number[][] = Array.from({ length: DISTANT_BANDS }, () => []);
  const sum = Array.from({ length: DISTANT_BANDS }, () => [0, 0, 0]);
  for (let i = 0; i < pos.count; i++) {
    const b = Math.min(DISTANT_BANDS - 1, Math.max(0, Math.floor((pos.getY(i) / top) * DISTANT_BANDS)));
    reach[b].push(Math.hypot(pos.getX(i), pos.getZ(i)));
    sum[b][0] += col.getX(i); sum[b][1] += col.getY(i); sum[b][2] += col.getZ(i);
  }
  // how far out each slice goes (leaving out the few longest sprays) and its colour
  const radius = reach.map((list) => (list.length ? list.sort((a, b) => a - b)[Math.floor(list.length * 0.7)] : 0));
  const colourOf = (from: number, to: number, shade = 1) => {
    const c = [0, 0, 0];
    let n = 0;
    for (let b = Math.max(0, from); b <= Math.min(DISTANT_BANDS - 1, to); b++) {
      n += reach[b].length;
      for (let k = 0; k < 3; k++) c[k] += sum[b][k];
    }
    return new THREE.Color(c[0] / Math.max(1, n), c[1] / Math.max(1, n), c[2] / Math.max(1, n)).multiplyScalar(shade);
  };
  const radiusAt = (y: number) => {
    const f = Math.min(DISTANT_BANDS - 1.001, Math.max(0, (y / top) * DISTANT_BANDS - 0.5));
    const b = Math.floor(f);
    return radius[b] + (radius[Math.min(DISTANT_BANDS - 1, b + 1)] - radius[b]) * (f - b);
  };
  const widest = Math.max(...radius);
  // the crown begins at the first slice that is wide; whatever stands under it is trunk
  let base = 0;
  while (base < DISTANT_BANDS - 2 && radius[base] < widest * 0.4) base++;
  const y0 = (base / DISTANT_BANDS) * top, tall = top - y0;
  const P: number[] = [], C: number[] = [], I: number[] = [];
  const vert = (x: number, y: number, z: number, c: THREE.Color) => { P.push(x, y, z); C.push(c.r, c.g, c.b); return P.length / 3 - 1; };
  if (base > 0) {
    const bark = colourOf(0, base - 1), r = Math.max(0.1, radius.slice(0, base).reduce((a, b) => a + b, 0) / base) * 0.8;
    const foot: number[] = [], head: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      foot.push(vert(Math.cos(a) * r, 0, Math.sin(a) * r, bark));
      head.push(vert(Math.cos(a) * r * 0.8, y0 + tall * 0.2, Math.sin(a) * r * 0.8, bark));
    }
    for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3;
      I.push(foot[k], head[k], foot[n], foot[n], head[k], head[n]);
    }
  }
  // the crown: a point underneath, two rings and a point on top
  const mid = Math.floor((base + DISTANT_BANDS) / 2);
  const levels = [0.3, 0.68].map((t, k) => ({
    y: y0 + tall * t, r: radiusAt(y0 + tall * t) * 0.92, c: k === 0 ? colourOf(base, mid - 1, 0.9) : colourOf(mid, DISTANT_BANDS - 1),
  }));
  const under = vert(0, y0, 0, colourOf(base, mid - 1, 0.68));
  const tip = vert(0, top * 0.97, 0, colourOf(DISTANT_BANDS - 2, DISTANT_BANDS - 1, 1.05));
  const rings = levels.map((l, j) => Array.from({ length: DISTANT_SIDES }, (_, k) => {
    const a = ((k + j * 0.5) / DISTANT_SIDES) * Math.PI * 2;
    return vert(Math.cos(a) * l.r, l.y, Math.sin(a) * l.r, l.c);
  }));
  for (let k = 0; k < DISTANT_SIDES; k++) {
    const n = (k + 1) % DISTANT_SIDES;
    I.push(under, rings[0][k], rings[0][n]);
    I.push(rings[0][k], rings[1][k], rings[0][n], rings[0][n], rings[1][k], rings[1][n]);
    I.push(rings[1][k], tip, rings[1][n]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** Collects an indexed mesh with colours, UVs and how much each vertex flutters in the wind. */
class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; flut: number[] = []; idx: number[] = [];

  vert(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, u: number, v: number, flutter = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.flut.push(flutter);
    return this.pos.length / 3 - 1;
  }

  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('flutter', new THREE.Float32BufferAttribute(this.flut, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/**
 * A round, tapering tube along `path`, bark running up it. `shade` darkens by distance along;
 * the texture wraps `around` times and repeats every `tile` metres.
 */
function tube(b: Builder, path: THREE.Vector3[], radii: number[], sides: number, colour: (t: number, p: THREE.Vector3) => THREE.Color, around = 1, tile = 1.6,
  tint?: (c: THREE.Color, n: THREE.Vector3, p: THREE.Vector3) => THREE.Color) {
  const n = v3(), side = v3(), fwd = v3(), p = v3(), ref = v3();
  let along = 0;
  const rings: number[][] = [];
  for (let i = 0; i < path.length; i++) {
    fwd.copy(path[Math.min(path.length - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    // any direction across the tube will do, as long as it doesn't flip from ring to ring
    ref.set(1, 0, 0);
    if (Math.abs(fwd.x) > 0.9) ref.set(0, 0, 1);
    side.crossVectors(fwd, ref).normalize();
    const other = v3().crossVectors(fwd, side);
    if (i > 0) along += path[i].distanceTo(path[i - 1]);
    const ring: number[] = [];
    const c = colour(i / (path.length - 1), path[i]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
      p.copy(path[i]).addScaledVector(n, radii[i]);
      ring.push(b.vert(p, n, tint ? tint(c.clone(), n, p) : c, (s / sides) * around, along / tile));
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let s = 0; s < sides; s++) b.quad(rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]);
  }
}

/** One root: the compass angle it leaves the trunk at, how far past the trunk it runs at the ground (in trunk radii), and how wide it is (radians). */
export interface Root { at: number; reach: number; wide: number }

/** The roots a trunk stands on: `count` of them, spaced unevenly round it, no two alike. */
export function growRoots(rng: Rng, count: number, reach: number): Root[] {
  const turn = rng.range(0, Math.PI * 2);
  return Array.from({ length: count }, (_v, i) => ({
    at: turn + (i + rng.range(-0.28, 0.28)) * Math.PI * 2 / count,
    reach: reach * rng.range(0.6, 1.25),
    wide: rng.range(0.24, 0.34) * Math.min(1, 5 / count),
  }));
}

/**
 * How far the foot of a trunk stands out at compass angle `a`, in trunk radii: 1 between the roots
 * and at the top of the flare (`k` 0), a ridge along each root at the ground (`k` 1). A root is
 * narrower the nearer the ground, the way a buttress draws in to a spine as it runs out.
 */
export function rootSwell(roots: readonly Root[], a: number, k: number) {
  let out = 0;
  for (const r of roots) {
    let d = (a - r.at) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    const w = r.wide * (1.5 - 0.5 * Math.min(1, k));
    out = Math.max(out, r.reach * Math.exp(-(d * d) / (w * w)));
  }
  return 1 + out * k;
}

/** How the roots draw in on the way up: the rings of the shell as (share of its height, share of the roots' reach); the first is under the ground. */
export const ROOT_RINGS: readonly (readonly [number, number])[] = [[-1, 1.25], [0, 0.85], [0.1, 0.62], [0.36, 0.26], [1, 0]];

/**
 * The compass angles the shell has a spoke at: one along the spine of each root, one on each of
 * its shoulders, and one in the fold between it and the next, so every root is a rounded ridge
 * however few spokes there are.
 */
export function rootSpokes(roots: readonly Root[]) {
  const by = [...roots].sort((a, b) => a.at - b.at), out: number[] = [];
  const gapAfter = (i: number) => by[(i + 1) % by.length].at - by[i].at + (i + 1 === by.length ? Math.PI * 2 : 0);
  by.forEach((r, i) => {
    // (two roots that leave the trunk side by side share the fold between them)
    const before = gapAfter((i + by.length - 1) % by.length), after = gapAfter(i);
    out.push(r.at - Math.min(r.wide * 0.85, before * 0.34), r.at, r.at + Math.min(r.wide * 0.85, after * 0.34), r.at + after / 2);
  });
  return out;
}

/** Moss, on the bark's own grey-brown scale (the bark texture darkens it). */
const MOSS = new THREE.Color('#7f9a3c');
/**
 * Where moss has taken on a trunk: low down, on the side `toward` (a compass angle), and on
 * whatever faces the sky. 0 to 1 for a point `y` above the ground whose surface faces `n`.
 */
export function mossOn(n: THREE.Vector3, p: THREE.Vector3, toward: number, high: number) {
  const low = 1 - THREE.MathUtils.smoothstep(p.y, high * 0.25, high);
  const side = THREE.MathUtils.smoothstep(n.x * Math.cos(toward) + n.z * Math.sin(toward), -0.15, 0.75);
  const sky = THREE.MathUtils.smoothstep(n.y, 0.35, 0.8) * (1 - THREE.MathUtils.smoothstep(p.y, high * 0.2, high * 0.6));
  // it grows in patches, not as a coat of paint
  const patch = THREE.MathUtils.smoothstep(vnoise(p.x * 2.6 + 7, p.y * 2.1 + p.z * 2.6, 77), 0.25, 0.7);
  return Math.min(1, Math.max(side * low, sky * 0.6) * (0.25 + 0.75 * patch));
}

/**
 * A skirt of roots round the foot of a trunk: one shell from under the ground up to where the
 * flare ends, standing out along each root and lying on the trunk between them and at its top.
 * @param depth how far under the ground the shell goes, and `high` where it closes onto the trunk
 */
function rootSkirt(b: Builder, roots: readonly Root[], spine: (y: number) => THREE.Vector3, girthAt: (y: number) => number, high: number, depth: number,
  colour: (p: THREE.Vector3, n: THREE.Vector3, swell: number) => THREE.Color, around: number, tile: number) {
  const rows = ROOT_RINGS.length, spokes = rootSpokes(roots), cols = spokes.length;
  const P: THREE.Vector3[][] = [], W: number[][] = [];
  for (let i = 0; i < rows; i++) {
    const [t, k] = ROOT_RINGS[i];
    const y = t < 0 ? -depth : t * high, c = spine(y), r = girthAt(Math.max(0, y)) * 1.015;
    P.push([]); W.push([]);
    for (let s = 0; s < cols; s++) {
      const a = spokes[s], w = rootSwell(roots, a, k);
      P[i].push(v3(c.x + Math.cos(a) * r * w, y, c.z + Math.sin(a) * r * w));
      W[i].push(w);
    }
  }
  const du = v3(), dv = v3(), n = v3(), radial = v3();
  const ids: number[][] = [];
  // the bark runs down the trunk and out along each root: measure it along the surface, from the top
  const along: number[] = new Array(cols).fill(0);
  for (let i = rows - 1; i >= 0; i--) {
    ids[i] = [];
    for (let s = 0; s <= cols; s++) {
      const q = s % cols;
      if (i < rows - 1 && s < cols) along[q] += P[i][q].distanceTo(P[i + 1][q]);
      du.copy(P[i][(q + 1) % cols]).sub(P[i][(q + cols - 1) % cols]);
      dv.copy(P[Math.min(rows - 1, i + 1)][q]).sub(P[Math.max(0, i - 1)][q]);
      n.crossVectors(dv, du).normalize();
      radial.set(Math.cos(spokes[q]), 0, Math.sin(spokes[q]));
      if (n.dot(radial) < 0) n.negate();
      // (the trunk is lit as a plain round post, so the shell is too where it lies on it: no edge shows where they meet)
      n.lerp(radial, 1 - Math.min(1, ROOT_RINGS[i][1] * 1.6)).normalize();
      const turn = ((spokes[q] - spokes[0]) / (Math.PI * 2) + (s === cols ? 1 : 0));
      ids[i].push(b.vert(P[i][q], n, colour(P[i][q], n, W[i][q]), turn * around, (high + 0.5 - along[q]) / tile));
    }
  }
  for (let i = 0; i + 1 < rows; i++) for (let s = 0; s < cols; s++) b.quad(ids[i][s], ids[i][s + 1], ids[i + 1][s + 1], ids[i + 1][s]);
}

/** The stub of a limb that broke off long ago: a short stump of bark with pale wood at its end. */
function stub(b: Builder, from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, colour: THREE.Color) {
  const path = [from, from.clone().addScaledVector(dir, len * 0.6), from.clone().addScaledVector(dir, len)];
  tube(b, path, [r * 1.5, r, r * 0.74], 6, () => colour, 1, 1.2);
  // the broken end
  const wood = new THREE.Color('#c2a67c'), end = path[2], n = dir.clone().normalize();
  const side = v3().crossVectors(n, Math.abs(n.y) > 0.9 ? v3(1, 0, 0) : UP).normalize(), other = v3().crossVectors(n, side);
  const mid = b.vert(end.clone().addScaledVector(n, r * 0.12), n, wood, 0.5, 0.5);
  const rim: number[] = [];
  for (let s = 0; s <= 6; s++) {
    const a = (s / 6) * Math.PI * 2;
    rim.push(b.vert(end.clone().addScaledVector(side, Math.cos(a) * r * 0.74).addScaledVector(other, Math.sin(a) * r * 0.74), n, wood.clone().multiplyScalar(0.8), 0.5 + Math.cos(a) * 0.1, 0.5 + Math.sin(a) * 0.1));
  }
  for (let s = 0; s < 6; s++) b.idx.push(mid, rim[s], rim[s + 1]);
}

/** Points along a curve that leaves `a` toward `ctrl` and arrives at `b`. */
function curve(a: THREE.Vector3, ctrl: THREE.Vector3, b: THREE.Vector3, segs: number) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, k = 1 - t;
    out.push(v3().addScaledVector(a, k * k).addScaledVector(ctrl, 2 * k * t).addScaledVector(b, t * t));
  }
  return out;
}

interface Card {
  /** middle of the card */
  at: THREE.Vector3;
  /** which way the spray grows, and the card's width direction */
  tip: THREE.Vector3; right: THREE.Vector3;
  w: number; h: number;
  cell: number;
  flip: boolean;
}

/** One spray on a flat card. Lit by `normalAt`, not by the way the card happens to face. */
function card(b: Builder, c: Card, normalAt: (p: THREE.Vector3) => THREE.Vector3, colourAt: (p: THREE.Vector3) => THREE.Color, flutter: number) {
  const { u0, u1, v0, v1 } = cellUV(c.cell);
  const ua = c.flip ? u1 : u0, ub = c.flip ? u0 : u1;
  const p = v3();
  const corner = (sx: number, sy: number, u: number, v: number) => {
    p.copy(c.at).addScaledVector(c.right, sx * c.w / 2).addScaledVector(c.tip, sy * c.h / 2);
    // the stem end is held by the twig; the tip is free to move
    return b.vert(p, normalAt(p), colourAt(p), u, v, flutter * (sy > 0 ? 1 : 0.35));
  };
  b.quad(corner(-1, -1, ua, v0), corner(1, -1, ub, v0), corner(1, 1, ub, v1), corner(-1, 1, ua, v1));
}

/** A lumpy ball of faces, each one colour: a far crown, or the shaded heart of a near one. */
function lump(centre: THREE.Vector3, r: number, squash: number, seed: number, colourAt: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color, detail = 0) {
  const g = new THREE.IcosahedronGeometry(r, detail).scale(1, squash, 1);
  const pos = g.attributes.position;
  const p = v3(), d = v3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const k = vnoise(p.x * 1.7 + p.y * 0.9, p.z * 1.7 - p.y * 0.6, seed) - 0.5;
    d.copy(p).normalize();
    p.addScaledVector(d, k * r * 0.44).add(centre);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const a = v3(), bb = v3(), n = v3();
  // icosahedra come unindexed, three vertices a face
  for (let f = 0; f < pos.count; f += 3) {
    p.fromBufferAttribute(pos, f).add(a.fromBufferAttribute(pos, f + 1)).add(bb.fromBufferAttribute(pos, f + 2)).divideScalar(3);
    n.fromBufferAttribute(nor, f);
    const c = colourAt(p, n);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * The shaded inside of a leaf mass: three big dark sprays crossed through its middle, so the far
 * side of the crown doesn't show through the gaps and no hard shape shows either.
 */
function heart(b: Builder, centre: THREE.Vector3, r: number, squash: number, cell: number, colour: THREE.Color, turn: number) {
  const axes: [THREE.Vector3, THREE.Vector3][] = [
    [v3(Math.cos(turn), 0, Math.sin(turn)), v3(0, 1, 0)],
    [v3(-Math.sin(turn), 0, Math.cos(turn)), v3(0, 1, 0)],
    [v3(Math.cos(turn + 0.8), 0, Math.sin(turn + 0.8)), v3(-Math.sin(turn + 0.8), 0, Math.cos(turn + 0.8))],
  ];
  for (const [right, tip] of axes) {
    card(b, { at: centre, tip, right, w: r * 2, h: r * 2 * (tip.y ? squash : 1), cell, flip: false }, (p) => v3().copy(p).sub(centre).add(v3(0, r * 0.5, 0)).normalize(), () => colour, 0.15);
  }
}

/** Copies a plain shape into a builder so it can share the leaves' mesh, pointed at the solid foliage cell. */
function addSolid(b: Builder, g: THREE.BufferGeometry) {
  const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
  const { u0, u1, v0, v1 } = cellUV(CELL.solid, 0.1);
  const p = v3(), n = v3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const ids: number[] = [];
    for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(pos, i + k); n.fromBufferAttribute(nor, i + k); c.fromBufferAttribute(col, i + k);
      ids.push(b.vert(p, n, c, k === 1 ? u1 : u0, k === 2 ? v1 : v0, 0));
    }
    b.idx.push(ids[0], ids[1], ids[2]);
  }
}

/**
 * Copies a lump into a far tree as the dark inside of its crown, lit as part of the round crown
 * about `centre` and not face by face, so it shades softly and shows no facets.
 */
function addCore(b: Builder, g: THREE.BufferGeometry, centre: THREE.Vector3) {
  const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
  const { u0, u1, v0, v1 } = cellUV(CELL.solid, 0.1);
  const p = v3(), n = v3(), f = v3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const ids: number[] = [];
    for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(pos, i + k); f.fromBufferAttribute(nor, i + k); c.fromBufferAttribute(col, i + k);
      n.copy(p).sub(centre).normalize().multiplyScalar(0.7).addScaledVector(f, 0.3).addScaledVector(UP, 0.2).normalize();
      ids.push(b.vert(p, n, c, k === 1 ? u1 : u0, k === 2 ? v1 : v0, 0));
    }
    b.idx.push(ids[0], ids[1], ids[2]);
  }
}

/**
 * A far crown's leaves: a few big sprays standing off a mass at `c`, mostly on the side that
 * faces out of the crown and on top, where the outline is. Lit and coloured as the near sprays are.
 */
function farSprays(b: Builder, rng: Rng, c: THREE.Vector3, r: number, squash: number, centre: THREE.Vector3, cells: number[],
  colourAt: (p: THREE.Vector3, ny: number) => THREE.Color, count: number, weep = 0, size = 1.9) {
  const out = v3().copy(c).sub(centre);
  out.y *= 0.5;
  if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
  out.normalize();
  const turn = rng.range(0, Math.PI * 2);
  for (let s = 0; s < count; s++) {
    const yy = 0.85 - (s / Math.max(1, count - 1)) * 1.2;
    const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
    const th = s * 2.39996 + turn;
    const dir = v3(Math.cos(th) * rr, yy, Math.sin(th) * rr).addScaledVector(out, 0.7).normalize();
    const at = c.clone().add(v3(dir.x * r * 0.62, dir.y * r * 0.62 * squash, dir.z * r * 0.62));
    const n = dir.clone().multiplyScalar(0.8).addScaledVector(v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), 0.6).normalize();
    const tip = dir.clone().addScaledVector(UP, 0.45 - weep * 1.6);
    tip.addScaledVector(n, -tip.dot(n));
    if (tip.lengthSq() < 0.02) tip.copy(UP).addScaledVector(n, -UP.dot(n));
    tip.normalize();
    const right = v3().crossVectors(tip, n).normalize();
    const w = r * size * rng.range(0.85, 1.15), tone = rng.range(0.92, 1.08);
    card(b, { at, tip, right, w, h: w * (weep ? 1.25 : 1), cell: rng.pick(cells), flip: rng.chance(0.5) },
      (p) => v3().copy(p).sub(centre).normalize().multiplyScalar(0.62).addScaledVector(dir, 0.38).addScaledVector(UP, 0.22).normalize(),
      (p) => colourAt(p, dir.y).multiplyScalar(tone), 0);
  }
}

/** A far tree's trunk: open at both ends, a handful of faces. */
function farTrunk(h: number, rad: number, col: THREE.Color, lean = v3()) {
  const g = new THREE.CylinderGeometry(rad * 0.6, rad * 1.15, h, 5, 1, true).translate(0, h / 2 - 0.4, 0).toNonIndexed();
  const pos = g.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / h);
    pos.setX(i, pos.getX(i) + lean.x * t);
    pos.setZ(i, pos.getZ(i) + lean.z * t);
    const k = 0.7 + 0.3 * t;
    colours.set([col.r * k, col.g * k, col.b * k], i * 3);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

/** Plain faceted parts as a far shape that wears the leaves' material (a pine's tiers keep their facets). */
function finishFar(parts: THREE.BufferGeometry[], sprays?: (b: Builder) => void) {
  const b = new Builder();
  for (const p of parts) addSolid(b, p.index ? p.toNonIndexed() : p);
  sprays?.(b);
  return b.build();
}

interface Clump { c: THREE.Vector3; r: number; end: boolean }

export interface BroadleafOptions {
  /** overall scale: 1 is a village oak */
  size: number;
  /** height of the first fork, and trunk radius at the ground */
  bole: number; girth: number;
  limbs: number;
  /** how far limbs reach sideways and climb, in sizes */
  reach: number; rise: number;
  /** leaf masses: their radius and how many sprays each carries */
  clump: number; sprays: number; spraySize: number;
  /** vertical squash of each leaf mass */
  squash: number;
  leaf: [string, string];
  bark: string;
  cells: number[];
  /** sprays hang down (a birch) instead of reaching outward */
  weep?: number;
  birch?: boolean;
  /** how far the trunk runs on above the first fork, in sizes (2.7 unless given; a birch's is 5.4) */
  height?: number;
  /** how many roots it stands on and how far they run at the ground, in trunk radii (5 and 1.1 unless given) */
  roots?: [number, number];
  /** a poplar: limbs leave the trunk all the way up and climb beside it, so the crown is a column */
  column?: boolean;
  /** a willow: this many curtains of leaves hang from each outer mass */
  drape?: number;
  /** the leaves inside the crown, where they differ from the outside (green under a tree in blossom) */
  inner?: string;
}

/** Light from above and outside: darker low down and toward the crown's heart, sun on the top. */
function crownShade(lo: THREE.Color, hi: THREE.Color, centre: THREE.Vector3, radius: number) {
  const out = new THREE.Color();
  return (p: THREE.Vector3, ny: number) => {
    const up = THREE.MathUtils.clamp((p.y - centre.y) / radius * 0.5 + 0.5, 0, 1);
    const outward = THREE.MathUtils.clamp(p.distanceTo(centre) / radius, 0, 1.2);
    return out.copy(lo).lerp(hi, up * 0.8 + Math.max(0, ny) * 0.2).multiplyScalar(0.7 + 0.34 * outward);
  };
}

/** An oak, a great oak or a birch: a trunk that forks into limbs, each ending in masses of leaf sprays. */
export function broadleaf(rng: Rng, o: BroadleafOptions): TreeModel {
  const S = o.size;
  const bark = new Builder(), leaves = new Builder();
  const barkCol = new THREE.Color(o.bark);
  const shadeBark = (y: number) => 0.72 + 0.28 * Math.min(1, Math.max(0, y) / (o.bole * 0.8));
  const tmpC = new THREE.Color();
  const barkAt = (_t: number, p: THREE.Vector3) => tmpC.copy(barkCol).multiplyScalar(shadeBark(p.y) * rng.range(0.94, 1.06)).clone();

  // the trunk leans a little and wanders on the way up
  const leanA = rng.range(0, Math.PI * 2), lean = rng.range(0.05, 0.16) * S * (o.birch ? 1.6 : 1);
  const top = o.bole + (o.height ?? (o.birch ? 5.4 : 2.7)) * S;
  const spine = (y: number) => {
    const t = THREE.MathUtils.clamp(y / top, 0, 1);
    return v3(Math.cos(leanA) * lean * t * t * 3 + Math.sin(y * 1.1 + leanA) * 0.05 * S, y, Math.sin(leanA) * lean * t * t * 3 + Math.cos(y * 0.9 + leanA) * 0.05 * S);
  };
  const girthAt = (y: number) => {
    const t = THREE.MathUtils.clamp(y / top, 0, 1);
    // flaring into roots at the ground, thinning to a twig at the top
    return o.girth * (1 - 0.92 * Math.pow(t, o.birch ? 0.9 : 1.25)) * (1 + 0.75 * Math.exp(-Math.max(0, y + 0.2) * (o.birch ? 5 : 2.6) / S));
  };
  const trunkPath: THREE.Vector3[] = [], trunkR: number[] = [];
  const rings = o.birch ? 9 : 8;
  for (let i = 0; i <= rings; i++) {
    // more rings low down, where the flare is
    const y = -0.5 + (top + 0.5) * Math.pow(i / rings, 1.35);
    trunkPath.push(spine(y));
    trunkR.push(girthAt(y));
  }
  // (what the foot of the tree is made of has its own dice, so the crown grows as it always did)
  const foot = new Rng(Math.round(o.girth * 9973 + o.size * 613 + o.limbs * 37 + top * 101));
  const mossSide = foot.range(0, Math.PI * 2), mossHigh = (o.birch ? 0.9 : 1.7) * Math.max(0.8, S), mossy = o.birch ? 0.35 : 0.6;
  const moss = (c: THREE.Color, n: THREE.Vector3, p: THREE.Vector3) => c.lerp(MOSS, mossOn(n, p, mossSide, mossHigh) * mossy);
  tube(bark, trunkPath, trunkR, o.birch ? 6 : 8, barkAt, o.birch ? 1 : 3, o.birch ? 1.1 : 2.6, moss);
  const [rootCount, rootReach] = o.roots ?? [5, 1.1];
  const roots = growRoots(foot, rootCount, rootReach);
  const flare = (o.birch ? 0.55 : 1.15) * S, ground = girthAt(0);
  rootSkirt(bark, roots, spine, girthAt, flare, 0.5 + ground * (1 + rootReach) * 0.45,
    // dark in the folds between the roots, mossy along their backs
    (p, n, swell) => moss(tmpC.copy(barkCol).multiplyScalar(shadeBark(p.y) * (0.74 + 0.26 * Math.min(1, (swell - 1) / 0.3 + Math.max(0, p.y) / flare))).clone(), n, p),
    o.birch ? 2 : 4, o.birch ? 1.1 : 2.6);
  if (!o.birch && !o.column) {
    // an old limb or two, long since broken off below the fork
    const stubs = foot.chance(0.3) ? 2 : 1;
    for (let i = 0; i < stubs; i++) {
      const y = o.bole * foot.range(0.42, 0.8), a = foot.range(0, Math.PI * 2), r = girthAt(y);
      const dir = v3(Math.cos(a), foot.range(0.45, 0.9), Math.sin(a)).normalize();
      stub(bark, spine(y).addScaledVector(dir, r * 0.7), dir, r * foot.range(1.1, 1.7), r * foot.range(0.13, 0.19), barkCol.clone().multiplyScalar(0.86));
    }
  }

  const clumps: Clump[] = [];
  const turn = rng.range(0, Math.PI * 2);
  for (let i = 0; i < o.limbs; i++) {
    // limbs leave the trunk in a spiral, the lowest ones longest
    const k = o.limbs > 1 ? i / (o.limbs - 1) : 0;
    const y0 = o.bole * rng.range(0.92, 1.02) + (top - o.bole) * (o.birch ? 0.8 : o.column ? 0.88 : 0.62) * k;
    const a = turn + i * 2.4 + rng.range(-0.35, 0.35);
    const len = o.reach * S * (1 - 0.42 * k) * rng.range(0.85, 1.15);
    const from = spine(y0);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    const end = from.clone().addScaledVector(dir, len).add(v3(0, len * o.rise * rng.range(0.8, 1.2), 0));
    const ctrl = from.clone().addScaledVector(dir, len * 0.62).add(v3(0, len * o.rise * 0.12, 0));
    const r0 = girthAt(y0) * 0.62;
    const path = curve(from, ctrl, end, 5);
    // a collar where it leaves the trunk
    tube(bark, path, path.map((_p, j) => r0 * (j ? 1 - 0.86 * j / 5 : 1.35)), 5, barkAt, 2, 2.2);
    clumps.push({ c: end.clone().add(v3(0, o.clump * S * 0.25, 0)), r: o.clump * S * rng.range(0.9, 1.15), end: true });
    // a side branch halfway out, and leaves over the limb's middle
    const mid = path[3];
    const sa = a + (i % 2 ? 1 : -1) * rng.range(0.7, 1.2);
    const sl = len * rng.range(0.45, 0.62);
    const send = mid.clone().add(v3(Math.cos(sa) * sl, sl * (o.rise + 0.25), Math.sin(sa) * sl));
    const sp = curve(mid, mid.clone().lerp(send, 0.5).add(v3(0, -sl * 0.12, 0)), send, 3);
    tube(bark, sp, sp.map((_p, j) => r0 * 0.42 * (1 - 0.85 * j / 3)), 4, barkAt, 1, 2);
    clumps.push({ c: send.clone().add(v3(0, o.clump * S * 0.2, 0)), r: o.clump * S * rng.range(0.72, 0.92), end: false });
    clumps.push({ c: path[3].clone().lerp(path[4], 0.3).add(v3(0, o.clump * S * 0.55, 0)), r: o.clump * S * rng.range(0.7, 0.88), end: false });
  }
  const tipTop = spine(top);
  clumps.push({ c: tipTop.clone().add(v3(0, -o.clump * S * 0.35, 0)), r: o.clump * S * rng.range(1.1, 1.3), end: true });

  // the crown as a whole, for shading
  const centre = v3();
  for (const c of clumps) centre.add(c.c);
  centre.divideScalar(clumps.length);
  let radius = 0;
  for (const c of clumps) radius = Math.max(radius, c.c.distanceTo(centre) + c.r);
  const lo = new THREE.Color(o.leaf[0]), hi = new THREE.Color(o.leaf[1]);
  const shade = crownShade(lo, hi, centre, radius);
  // what shows between the sprays: the same leaves in shadow, or a blossom tree's green
  const inner = o.inner ? new THREE.Color(o.inner) : null;
  const within = (p: THREE.Vector3, ny: number, k: number) => inner ? shade(p, ny).clone().lerp(inner, 0.85).multiplyScalar(k * 1.25) : shade(p, ny).clone().multiplyScalar(k);

  const dir = v3(), n = v3(), tip = v3(), right = v3(), rnd = v3();
  const far = new Builder(), farRng = new Rng(4099);
  addSolid(far, farTrunk(o.bole + 1.2 * S, o.girth * 0.95, barkCol.clone().multiplyScalar(0.85), v3(Math.cos(leanA) * lean, 0, Math.sin(leanA) * lean)));
  const farLeaf = (p: THREE.Vector3, ny: number) => shade(p, ny).clone().lerp(hi, 0.08).multiplyScalar(1.16);
  clumps.forEach((cl, ci) => {
    const squash = o.squash;
    heart(leaves, cl.c, cl.r * 0.95, squash, CELL.bush, within(cl.c, 0, 0.62), ci * 1.3);
    const count = Math.round(o.sprays * (cl.r / (o.clump * S)) ** 2);
    for (let s = 0; s < count; s++) {
      // spread evenly over the mass, more of them on top where the light is
      const yy = 1 - (s + 0.5) / count * 1.75;
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const th = s * 2.39996 + rng.range(-0.3, 0.3);
      dir.set(Math.cos(th) * rr, yy, Math.sin(th) * rr).normalize();
      const depth = rng.range(0.68, 1.02);
      const at = cl.c.clone().add(v3(dir.x * cl.r * depth, dir.y * cl.r * depth * squash, dir.z * cl.r * depth));
      // the card faces mostly outward, turned at random so no two catch the light alike
      rnd.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      n.copy(dir).multiplyScalar(0.75).addScaledVector(rnd, 0.85).normalize();
      // sprays grow outward and up; a weeping tree's hang
      tip.copy(dir).addScaledVector(UP, 0.45 - (o.weep ?? 0) * 1.6);
      tip.addScaledVector(n, -tip.dot(n));
      if (tip.lengthSq() < 0.02) tip.copy(UP).addScaledVector(n, -UP.dot(n));
      tip.normalize();
      right.crossVectors(tip, n).normalize();
      const size = o.spraySize * S * rng.range(0.8, 1.25);
      const tone = rng.range(1.1, 1.38) * (0.78 + 0.22 * (depth - 0.68) / 0.34);
      const warm = rng.range(0, 0.16);
      const cardN = dir.clone();
      card(leaves, { at, tip: tip.clone(), right: right.clone(), w: size, h: size * (o.weep ? 1.25 : 1), cell: rng.pick(o.cells), flip: rng.chance(0.5) },
        // lit as part of the round crown, with a little of its own mass
        (p) => v3().copy(p).sub(centre).normalize().multiplyScalar(0.62).addScaledVector(cardN, 0.38).addScaledVector(UP, 0.22).normalize(),
        (p) => shade(p, cardN.y).clone().lerp(hi, warm).multiplyScalar(tone),
        0.5 + rng.range(0, 0.5));
    }
    // far away: only the big masses, each a dark lump with a few big sprays standing off it
    if (cl.end) {
      // (a column's one tall core stands in for all of its masses)
      if (!o.column) addCore(far, lump(cl.c, cl.r * 0.98, squash, ci * 31 + 7, (p, fn) => within(p, fn.y, 0.68 * rng.range(0.93, 1.07))), centre);
      farSprays(far, farRng, cl.c, cl.r, squash, centre, o.cells, farLeaf, 5, o.weep ?? 0);
    }
    // a willow's curtains: long sprays hanging from the rim of each outer mass, on the side away from the trunk
    if (o.drape && cl.end && ci < clumps.length - 1) {
      const away = Math.atan2(cl.c.z - centre.z, cl.c.x - centre.x);
      const hang = (b: Builder, th: number, w: number, len: number, tone: number, flutter: number) => {
        const top = cl.c.y - cl.r * squash * 0.15;
        const h = Math.min(len, top - 0.7 * S);
        const at = v3(cl.c.x + Math.cos(th) * cl.r * 0.82, top - h / 2, cl.c.z + Math.sin(th) * cl.r * 0.82);
        const out = v3(Math.cos(th), 0, Math.sin(th));
        card(b, { at, tip: v3(out.x * 0.12, -1, out.z * 0.12).normalize(), right: v3(-Math.sin(th), 0, Math.cos(th)), w, h, cell: CELL.birch, flip: farRng.chance(0.5) },
          () => v3().copy(out).multiplyScalar(0.7).addScaledVector(UP, 0.6).normalize(),
          (p) => shade(p, 0.3).clone().lerp(hi, 0.25).multiplyScalar(tone * (0.8 + 0.2 * THREE.MathUtils.clamp((p.y - (top - h)) / h, 0, 1))), flutter);
      };
      for (let d = 0; d < o.drape; d++) {
        const th = away + ((d + 0.5) / o.drape - 0.5) * 3.6 + farRng.range(-0.2, 0.2);
        hang(leaves, th, 1.25 * S * farRng.range(0.85, 1.15), farRng.range(2.4, 3.6) * S, farRng.range(1.15, 1.4), 1);
      }
      for (let d = 0; d < 2; d++) hang(far, away + (d - 0.5) * 1.5 + farRng.range(-0.2, 0.2), 2.3 * S, farRng.range(2.6, 3.4) * S, 1.2, 0);
    }
  });
  // and one for the middle of the crown, so the far tree is as full as the near one
  if (o.column) {
    // a column's middle is a column: as wide as the limbs reach, as tall as they climb
    let wide = 0, low = Infinity, high = -Infinity;
    for (const c of clumps) { wide = Math.max(wide, Math.hypot(c.c.x - centre.x, c.c.z - centre.z) + c.r * 0.6); low = Math.min(low, c.c.y); high = Math.max(high, c.c.y); }
    addCore(far, lump(centre, wide * 0.8, (high - low) / 2 / (wide * 0.8), 5, (p, fn) => within(p, fn.y, 0.64 * rng.range(0.93, 1.07)), 1), centre);
  } else {
    addCore(far, lump(centre.clone().add(v3(0, radius * 0.04, 0)), radius * 0.68, o.squash * 1.12, 5, (p, fn) => within(p, fn.y, 0.64 * rng.range(0.93, 1.07))), centre);
  }
  return { bark: bark.build(), leaves: leaves.build(), far: far.build(), birch: o.birch };
}

export interface PineOptions {
  height: number;
  /** widest reach of the lowest boughs */
  spread: number;
  snow: boolean;
  /** bare trunk below the first boughs */
  skirt: number;
}

/** A spruce: a straight pole with whorls of drooping boughs, each a pair of crossed fronds. */
export function pine(rng: Rng, o: PineOptions): TreeModel {
  const bark = new Builder(), leaves = new Builder();
  const barkCol = new THREE.Color('#8a6044');
  const H = o.height;
  const lean = v3(rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25));
  const spine = (y: number) => v3(lean.x * (y / H) ** 2, y, lean.z * (y / H) ** 2);
  const path: THREE.Vector3[] = [], radii: number[] = [];
  for (let i = 0; i <= 6; i++) {
    const y = -0.5 + (H + 0.3) * (i / 6) ** 1.2;
    path.push(spine(y));
    radii.push(0.3 * (1 - 0.93 * Math.max(0, y) / H) * (1 + 0.5 * Math.exp(-Math.max(0, y + 0.2) * 2.5)));
  }
  const tmpC = new THREE.Color();
  tube(bark, path, radii, 6, (_t, p) => tmpC.copy(barkCol).multiplyScalar((0.6 + 0.4 * Math.min(1, Math.max(0, p.y) / 2)) * rng.range(0.94, 1.06)).clone(), 2, 2.4);
  // a spruce's roots are shallow and run out over the ground (their own dice: the boughs grow as they did)
  const foot = new Rng(Math.round(H * 977 + o.spread * 331 + (o.snow ? 5 : 0)));
  const girthAt = (y: number) => 0.3 * (1 - 0.93 * Math.max(0, y) / H) * (1 + 0.5 * Math.exp(-Math.max(0, y + 0.2) * 2.5));
  rootSkirt(bark, growRoots(foot, 4, 0.9), spine, girthAt, 0.7, 0.75,
    (p, _n, swell) => tmpC.copy(barkCol).multiplyScalar(0.6 * (0.8 + 0.2 * Math.min(1, (swell - 1) / 0.3 + Math.max(0, p.y) / 0.7))).clone(), 3, 2.4);

  const needles = new THREE.Color(o.snow ? '#3c6a58' : '#2f6a48'), tips = new THREE.Color(o.snow ? '#7ea58a' : '#86b86a');
  const white = new THREE.Color('#f4f8fa');
  // widest a little above the lowest boughs, drawing in to a point: the outline of a spruce
  const profile = (t: number) => o.spread * Math.pow(1 - t, 0.9) * (0.7 + 0.3 * Math.min(1, t * 7)) + 0.15;
  const whorls = Math.round((H - o.skirt) / 0.5);
  let turn = rng.range(0, Math.PI * 2);
  const out = v3(), side = v3(), nrm = v3();
  const colour = new THREE.Color();
  for (let w = 0; w < whorls; w++) {
    const t = w / whorls;
    const y = o.skirt + (H - o.skirt) * t;
    const reach = profile(t);
    const boughs = t > 0.8 ? 4 : 5;
    turn += 0.9 + rng.range(0, 0.5);
    for (let b = 0; b < boughs; b++) {
      const a = turn + (b + rng.range(-0.3, 0.3)) * Math.PI * 2 / boughs;
      out.set(Math.cos(a), 0, Math.sin(a));
      // each bough rolls a little to one side, so the tiers don't stack like shingles
      const roll = rng.range(-0.35, 0.35);
      side.set(-out.z * Math.cos(roll), Math.sin(roll), out.x * Math.cos(roll));
      // long and short boughs alternate
      const len = reach * (b % 2 ? rng.range(0.68, 0.86) : rng.range(0.92, 1.14));
      // lower boughs droop under their own weight; the top ones still reach up
      const droop = THREE.MathUtils.lerp(0.62, -0.5, Math.pow(t, 0.8)) + rng.range(-0.12, 0.12) + (o.snow ? 0.12 : 0);
      const from = spine(y + rng.range(-0.12, 0.12));
      const width = Math.max(0.6, len * 0.7);
      const tone = rng.range(0.9, 1.1);
      const shadeAt = (k: number) => {
        // dark against the trunk and low on the tree, light at the tips and the top
        colour.copy(needles).lerp(tips, 0.15 + 0.7 * k * (0.45 + 0.55 * t)).multiplyScalar((0.55 + 0.5 * k) * (0.78 + 0.3 * t) * tone);
        return colour.clone();
      };
      const cell = o.snow ? CELL.snowFrond : t > 0.72 ? CELL.frondTip : CELL.frond;
      const { u0, u1, v0, v1 } = cellUV(cell);
      // a snowy frond is painted in its own colours, so it is only shaded: bluish near the trunk, bright at the tip
      const snowAt = (k: number) => white.clone().multiplyScalar((0.72 + 0.42 * k) * (0.9 + 0.2 * t) * tone).lerp(new THREE.Color('#9fb6d6'), 0.25 * (1 - k));
      // the frond lies along the bough: out, sagging, and lifting again at the tip
      const bend = (k: number) => v3().copy(from).addScaledVector(out, len * k).add(v3(0, len * (0.16 * k - droop * k * k + 0.1 * droop * k * k * k), 0));
      let prev: [number, number] | null = null;
      for (let sgm = 0; sgm <= 3; sgm++) {
        const k = sgm / 3;
        const c = bend(k);
        // lit from above and from outside the tree
        nrm.copy(out).multiplyScalar(0.4 + 0.35 * k).addScaledVector(UP, 0.85).normalize();
        const col = o.snow ? snowAt(k) : shadeAt(k);
        const l = leaves.vert(c.clone().addScaledVector(side, -width / 2), nrm, col, u0, v0 + (v1 - v0) * k, k * 0.7);
        const r = leaves.vert(c.clone().addScaledVector(side, width / 2), nrm, col, u1, v0 + (v1 - v0) * k, k * 0.7);
        if (prev) leaves.quad(prev[0], prev[1], r, l);
        prev = [l, r];
      }
      // and a second frond hanging through it on edge, so a bough has depth from the side
      if (t < 0.9) {
        const hang = Math.max(0.5, len * 0.42);
        nrm.copy(side).multiplyScalar(b % 2 ? 0.5 : -0.5).addScaledVector(out, 0.5).addScaledVector(UP, 0.6).normalize();
        const a0 = bend(0.1), a1 = bend(1);
        const c0 = shadeAt(0.2).multiplyScalar(0.78), c1 = shadeAt(0.9).multiplyScalar(0.8);
        const cu = cellUV(o.snow ? CELL.frond : cell);
        const i0 = leaves.vert(a0.clone().add(v3(0, -hang * 0.75, 0)), nrm, c0, cu.u0, cu.v0, 0.2);
        const i1 = leaves.vert(a0.clone().add(v3(0, hang * 0.25, 0)), nrm, c0, cu.u1, cu.v0, 0.2);
        const i2 = leaves.vert(a1.clone().add(v3(0, hang * 0.2, 0)), nrm, c1, cu.u1, cu.v1, 0.7);
        const i3 = leaves.vert(a1.clone().add(v3(0, -hang * 0.8, 0)), nrm, c1, cu.u0, cu.v1, 0.7);
        leaves.quad(i0, i1, i2, i3);
      }
    }
  }
  // the leader: a tuft of upright fronds
  const top = spine(H);
  for (let i = 0; i < 3; i++) {
    const a = turn + i * Math.PI / 3;
    const right = v3(Math.cos(a), 0, Math.sin(a));
    const lit = v3(-right.z, 0.6, right.x).normalize();
    card(leaves, { at: top.clone().add(v3(0, 0.25, 0)), tip: UP.clone(), right, w: 0.9, h: 1.5, cell: o.snow ? CELL.snowFrond : CELL.frondTip, flip: false },
      () => lit, () => (o.snow ? white.clone() : needles.clone().lerp(tips, 0.45)), 0.5);
  }
  // a dark core up the middle, so the trunk isn't a bare pole seen through the boughs
  const coreCol = needles.clone().multiplyScalar(0.36);
  const core = new THREE.ConeGeometry(o.spread * 0.22, (H - o.skirt) * 0.9, 6, 1, true).translate(0, o.skirt + (H - o.skirt) * 0.46, 0).toNonIndexed();
  core.computeVertexNormals();
  const coreRGB = coreCol.toArray();
  core.setAttribute('color', new THREE.BufferAttribute(new Float32Array(core.attributes.position.count * 3).map((_v, i) => coreRGB[i % 3]), 3));
  addSolid(leaves, core);

  return { bark: bark.build(), leaves: leaves.build(), far: farPine(rng, o) };
}

/** One whorl of swept boughs. Recessed corners leave sky between the hanging tips. */
function pineWhorl(radius: number, height: number, y: number, turn: number, rng: Rng) {
  const edge: THREE.Vector3[] = [], shoulder: THREE.Vector3[] = [];
  const boughs = 6;
  for (let i = 0; i < boughs * 2; i++) {
    const tip = i % 2 === 0;
    const angle = turn + (i + rng.range(-0.15, 0.15)) * Math.PI / boughs;
    const reach = radius * (tip ? rng.range(0.92, 1.09) : rng.range(0.46, 0.64));
    const dx = Math.cos(angle), dz = Math.sin(angle);
    edge.push(v3(dx * reach, y + height * (tip ? -0.12 : 0.12), dz * reach));
    shoulder.push(v3(dx * reach * 0.69, y + height * (tip ? 0.19 : 0.31), dz * reach * 0.69));
  }
  const top = v3(radius * 0.08 * Math.cos(turn), y + height, radius * 0.08 * Math.sin(turn));
  const vertices: number[] = [];
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    face(edge[i], shoulder[i], edge[j]);
    face(edge[j], shoulder[i], shoulder[j]);
    face(shoulder[i], top, shoulder[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return g;
}

/**
 * The same spruce for the distance: five tiers of swept, faceted boughs, open underneath (they are
 * drawn from both sides), each with a few fronds reaching past its edge so the outline is needles.
 */
function farPine(rng: Rng, o: PineOptions) {
  const parts = [farTrunk(o.skirt + 1.2, 0.3, new THREE.Color('#5b3d26').multiplyScalar(0.85))];
  const fronds: { card: Card; lit: THREE.Vector3; c: THREE.Color }[] = [];
  const needles = new THREE.Color(o.snow ? '#23483e' : '#204b36'), tips = new THREE.Color(o.snow ? '#50715c' : '#629054');
  const powder = new THREE.Color('#e7f0f2');
  const tiers = 5;
  let y = o.skirt * 0.85, radius = o.spread * 1.04, turn = rng.range(0, Math.PI * 2);
  // tiers shrink so the last one ends at the tree's height
  const shrink = 0.76, lift = 0.5;
  let total = 0, rr = 1;
  for (let t = 0; t < tiers; t++) { total += (t === tiers - 1 ? 1 : lift) * rr; rr *= shrink; }
  const unit = (o.height + 0.3 - y) / total;
  for (let t = 0; t < tiers; t++) {
    const height = unit * Math.pow(shrink, t);
    const g = pineWhorl(radius, height, y, turn, rng);
    g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const centre = v3(0, y + height * 0.35, 0);
    const shade = crownShade(needles, tips, centre, radius);
    const p = v3(), a = v3(), b = v3();
    for (let f = 0; f < pos.count; f += 3) {
      p.fromBufferAttribute(pos, f).add(a.fromBufferAttribute(pos, f + 1)).add(b.fromBufferAttribute(pos, f + 2)).divideScalar(3);
      const ny = nor.getY(f);
      const c = shade(p, ny).multiplyScalar(rng.range(0.955, 1.045));
      if (o.snow && ny > 0.22 && p.y > y + height * 0.14) c.lerp(powder, 0.82 + 0.15 * ny);
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
    const tone = 0.8 + 0.3 * (t / tiers);
    for (let k = 0; k < 5; k++) {
      const a = turn + (k + 0.5) * Math.PI * 2 / 5 + rng.range(-0.2, 0.2);
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const lit = v3(out.x * 0.5, 0.85, out.z * 0.5).normalize();
      const c = o.snow ? powder.clone().multiplyScalar(0.92 * rng.range(0.94, 1.04)) : needles.clone().lerp(tips, 0.5).multiplyScalar(tone * rng.range(0.92, 1.08));
      fronds.push({ card: { at: v3(out.x * radius * 0.74, y + height * 0.14, out.z * radius * 0.74), tip: v3(out.x, -0.3, out.z).normalize(), right: v3(-out.z, 0, out.x),
        w: radius * 0.95, h: radius * 0.95, cell: o.snow ? CELL.snowFrond : CELL.frond, flip: k % 2 === 0 }, lit, c });
    }
    y += height * lift;
    radius *= shrink;
    turn += 2.4;
  }
  return finishFar(parts, (b) => { for (const f of fronds) card(b, f.card, () => f.lit, () => f.c, 0); });
}

/** A leafy mound: a few sprays around a dark middle. */
export function bush(rng: Rng, leaf: [string, string] = ['#335d2a', '#7aa84c']): TreeModel {
  const leaves = new Builder();
  const lo = new THREE.Color(leaf[0]), hi = new THREE.Color(leaf[1]);
  const centre = v3(0, 0.45, 0);
  const shade = crownShade(lo, hi, centre, 1.1);
  const far = new Builder(), farRng = new Rng(4211);
  const dir = v3(), n = v3(), tip = v3(), right = v3(), rnd = v3();
  for (let c = 0; c < 3; c++) {
    const a = c * 2.2 + rng.range(-0.3, 0.3);
    const mid = v3(Math.cos(a) * 0.42, 0.42 + (c === 0 ? 0.22 : 0), Math.sin(a) * 0.42);
    const r = c === 0 ? 0.78 : 0.62;
    heart(leaves, mid, r * 0.9, 0.85, CELL.bush, shade(mid, 0).clone().multiplyScalar(0.6), c * 1.3);
    addCore(far, lump(mid, r * 1.05, 0.9, c * 11 + 2, (p, fn) => shade(p, fn.y).clone().multiplyScalar(0.72 * rng.range(0.92, 1.08))), centre);
    farSprays(far, farRng, mid, r, 0.9, centre, [CELL.bush, CELL.bush, CELL.oakTwig], (p, ny) => shade(p, ny).clone(), 4, 0, 1.7);
    for (let s = 0; s < 9; s++) {
      const yy = 1 - (s + 0.5) / 9 * 1.25;
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const th = s * 2.39996 + c;
      dir.set(Math.cos(th) * rr, yy, Math.sin(th) * rr).normalize();
      const at = mid.clone().addScaledVector(dir, r * rng.range(0.75, 1));
      rnd.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      n.copy(dir).multiplyScalar(0.8).addScaledVector(rnd, 0.7).normalize();
      tip.copy(dir).addScaledVector(UP, 0.5);
      tip.addScaledVector(n, -tip.dot(n));
      if (tip.lengthSq() < 0.02) tip.copy(UP).addScaledVector(n, -UP.dot(n));
      tip.normalize();
      right.crossVectors(tip, n).normalize();
      const size = rng.range(0.6, 0.85);
      const tone = rng.range(0.88, 1.1);
      const cardN = dir.clone();
      card(leaves, { at, tip: tip.clone(), right: right.clone(), w: size, h: size, cell: rng.chance(0.7) ? CELL.bush : CELL.oakTwig, flip: rng.chance(0.5) },
        (p) => v3().copy(p).sub(centre).normalize().multiplyScalar(0.6).addScaledVector(cardN, 0.4).addScaledVector(UP, 0.25).normalize(),
        (p) => shade(p, cardN.y).clone().multiplyScalar(tone), 0.8);
    }
  }
  return { bark: new Builder().build(), leaves: leaves.build(), far: far.build() };
}

export type TreeKind = 'pine' | 'pine2' | 'pine3' | 'snowPine' | 'snowPine2' | 'snowPine3' | 'oak' | 'oak2' | 'oak3' | 'bigOak' | 'bigOak2' | 'birch' | 'birch2' | 'bush' | 'bush2'
  | 'willow' | 'willow2' | 'poplar' | 'poplar2' | 'blossom' | 'blossom2' | 'maple' | 'maple2';

/** Every kind of tree, each grown from its own seed so adding a kind leaves the others as they were. */
export function treeModels(): Record<TreeKind, TreeModel> {
  const seed = (n: number) => new Rng(7000 + n * 131);
  const oak = (n: number, size: number, limbs: number, leaf: [string, string], more: Partial<BroadleafOptions> = {}) => broadleaf(seed(n), {
    size, bole: 2.5 * size, girth: 0.4 * size, limbs, reach: 2.25, rise: 0.5, clump: 1.32, sprays: 13, spraySize: 1.5, squash: 0.82,
    leaf, bark: '#8b6a4a', cells: [CELL.oak, CELL.oak, CELL.oakTwig], ...more,
  });
  // wide and low, pale, every spray hanging and curtains under the outer boughs
  const willow = (n: number, limbs: number) => broadleaf(seed(n), {
    size: 1.12, bole: 2.1, girth: 0.52, limbs, reach: 2.5, rise: 0.4, clump: 1.3, sprays: 12, spraySize: 1.6, squash: 0.85,
    leaf: ['#587f38', '#b3cc6c'], bark: '#75634c', cells: [CELL.birch, CELL.birch, CELL.oakTwig], weep: 0.85, drape: 5, roots: [6, 1.1],
  });
  // tall and narrow: the limbs climb beside the trunk
  const poplar = (n: number, limbs: number, height: number) => broadleaf(seed(n), {
    size: 1, bole: 1.5, girth: 0.34, limbs, reach: 0.8, rise: 1.7, clump: 0.96, sprays: 10, spraySize: 1.3, squash: 1.5,
    leaf: ['#3a702c', '#8fb84e'], bark: '#8f8672', cells: [CELL.birch, CELL.oak, CELL.bush], height, column: true, roots: [3, 0.7],
  });
  const great = (n: number, limbs: number) => broadleaf(seed(n), {
    size: 1.5, bole: 3.3, girth: 0.78, limbs, reach: 2.5, rise: 0.42, clump: 1.36, sprays: 13, spraySize: 1.45, squash: 0.8,
    leaf: ['#2a5c27', '#679c40'], bark: '#7a5c40', cells: [CELL.oak, CELL.oak, CELL.oakTwig], roots: [5, 1.2],
  });
  const birch = (n: number, limbs: number) => broadleaf(seed(n), {
    size: 0.85, bole: 2.3, girth: 0.17, limbs, reach: 1.2, rise: 0.7, clump: 1.12, sprays: 12, spraySize: 1.3, squash: 1.3,
    leaf: ['#6a9636', '#bcd46a'], bark: '#f1ede4', cells: [CELL.birch, CELL.birch, CELL.bush], weep: 0.5, birch: true, roots: [4, 0.8],
  });
  return {
    pine: pine(seed(1), { height: 9.4, spread: 2.9, snow: false, skirt: 1.3 }),
    pine2: pine(seed(2), { height: 11, spread: 2.7, snow: false, skirt: 1.9 }),
    pine3: pine(seed(3), { height: 7.6, spread: 2.7, snow: false, skirt: 1.0 }),
    snowPine: pine(seed(4), { height: 9.4, spread: 2.8, snow: true, skirt: 1.3 }),
    snowPine2: pine(seed(5), { height: 11, spread: 2.6, snow: true, skirt: 1.9 }),
    snowPine3: pine(seed(6), { height: 7.6, spread: 2.7, snow: true, skirt: 1.0 }),
    oak: oak(7, 1, 4, ['#2f6a2a', '#74aa48']),
    oak2: oak(8, 0.92, 3, ['#356f2c', '#80b24e']),
    oak3: oak(9, 1.08, 5, ['#2c6428', '#6ea444']),
    bigOak: great(10, 5),
    bigOak2: great(11, 6),
    birch: birch(12, 5),
    birch2: birch(13, 4),
    bush: bush(seed(14)),
    bush2: bush(seed(15), ['#2f5a2c', '#6f9c46']),
    willow: willow(16, 5),
    willow2: willow(17, 4),
    poplar: poplar(18, 8, 10.5),
    poplar2: poplar(19, 7, 9),
    // small orchard trees, pink and white over green
    blossom: oak(20, 0.7, 4, ['#c9778f', '#f7cfdb'], { inner: '#4c7a34', bark: '#6b5444', cells: [CELL.bush, CELL.oak, CELL.bush] }),
    blossom2: oak(21, 0.64, 3, ['#cfc4bd', '#fff3ee'], { inner: '#4c7a34', bark: '#6b5444', cells: [CELL.bush, CELL.oak, CELL.bush] }),
    // the frontier's maples, red and gold
    maple: oak(22, 0.98, 4, ['#7f2c1c', '#d5642f']),
    maple2: oak(23, 0.94, 4, ['#a06c1a', '#efc23e']),
  };
}
