import * as THREE from 'three';

/**
 * The shapes of what grows on the ground: grass, seeding stalks, broad leaves, ferns, heather,
 * reeds and three flowers, each built once from a few bent strips and instanced by `grass.ts`.
 *
 * Every vertex carries, besides its colour:
 *  - `tint`: how far the instance colour reaches into it. 1 for grass, which takes the colour of
 *    the ground it stands on, and for petals; 0 for a stem, a seed head or a flower's eye, which
 *    keep their own colour.
 *  - `tip`: 0 at the root to 1 at the tip. The tips are what lean in a gust and light up with
 *    the sun behind them.
 * Triangles are wound once; the material draws both sides.
 */

type RGB = readonly [number, number, number];
type Vec = [number, number, number];

class Shape {
  pos: number[] = []; nor: number[] = []; col: number[] = []; tint: number[] = []; tip: number[] = [];

  vert(p: Vec, n: Vec, c: RGB, tint: number, tip: number, shade = 1) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.col.push(c[0] * shade, c[1] * shade, c[2] * shade);
    this.tint.push(tint);
    this.tip.push(tip);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(this.tip, 1));
    return g;
  }
}

/** A colour as you would pick it on screen, in the linear numbers vertex colours are kept in. */
const paint = (hex: string): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A repeatable stream of numbers in 0..1, so a shape is the same every time it is built. */
const dice = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

interface Strip {
  x: number; y?: number; z: number;
  /** compass bearing it leans toward */
  dir: number;
  /** length along the strip */
  length: number;
  /** half its width at the widest */
  width: number;
  /** how far it has bent from upright by the tip, radians; `start` is its bend at the root */
  lean: number; start?: number;
  segs: number;
  root: RGB; top: RGB;
  tintRoot?: number; tintTop?: number;
  tipRoot?: number; tipTop?: number;
  /** width along the strip, 0..1 of `width`; the default tapers to a point */
  profile?: (t: number) => number;
}

const taper = (t: number) => 1 - t ** 1.6;
/** Narrow at the stalk, broad in the middle, pointed: a leaf. */
const leaf = (t: number) => Math.sin(Math.PI * Math.min(1, t)) ** 0.8 + 0.2 * (1 - t);

/**
 * A strip rising from the ground and bending over the further it goes: a blade, a stem, a leaf.
 * It is lit mostly as the ground is, a little more where it leans toward the light, and one edge
 * is a shade darker than the other so it reads as folded along the middle.
 * Returns the points up its middle and the direction it is heading at each.
 */
function strip(s: Shape, o: Strip) {
  const dx = Math.cos(o.dir), dz = Math.sin(o.dir), sx = -dz, sz = dx;
  const start = o.start ?? 0.06, seg = o.length / o.segs, profile = o.profile ?? taper;
  const spine: { p: Vec; along: Vec }[] = [];
  let px = o.x, py = o.y ?? 0, pz = o.z;
  type Ring = { l: Vec; r: Vec; n: Vec; c: RGB; tint: number; tip: number; w: number };
  const rings: Ring[] = [];
  for (let k = 0; k <= o.segs; k++) {
    const t = k / o.segs;
    if (k > 0) {
      const mid = start + o.lean * (t - 0.5 / o.segs);
      px += Math.sin(mid) * seg * dx; py += Math.cos(mid) * seg; pz += Math.sin(mid) * seg * dz;
    }
    const th = start + o.lean * t, w = o.width * Math.max(0, profile(t));
    spine.push({ p: [px, py, pz], along: [Math.sin(th) * dx, Math.cos(th), Math.sin(th) * dz] });
    const tilt = 0.55 * (0.35 + t);
    rings.push({
      l: [px - sx * w, py, pz - sz * w], r: [px + sx * w, py, pz + sz * w], w,
      n: [dx * tilt, 1, dz * tilt], c: mix(o.root, o.top, t ** 0.8),
      tint: (o.tintRoot ?? 1) + ((o.tintTop ?? o.tintRoot ?? 1) - (o.tintRoot ?? 1)) * t,
      tip: (o.tipRoot ?? 0) + ((o.tipTop ?? 1) - (o.tipRoot ?? 0)) * t,
    });
  }
  const put = (r: Ring, side: 'l' | 'r') => s.vert(r[side], r.n, r.c, r.tint, r.tip, side === 'l' ? 0.88 : 1.06);
  for (let k = 0; k < o.segs; k++) {
    const a = rings[k], b = rings[k + 1];
    if (a.w < 1e-5 && b.w < 1e-5) continue;
    if (b.w < 1e-5) { put(a, 'l'); put(a, 'r'); put(b, 'l'); continue; }
    if (a.w < 1e-5) { put(a, 'l'); put(b, 'r'); put(b, 'l'); continue; }
    put(a, 'l'); put(a, 'r'); put(b, 'r');
    put(a, 'l'); put(b, 'r'); put(b, 'l');
  }
  return spine;
}

/** Two vectors square to `n` and to each other. */
function frame(n: Vec): [Vec, Vec] {
  const l = Math.hypot(n[0], n[1], n[2]);
  const k: Vec = [n[0] / l, n[1] / l, n[2] / l];
  const a: Vec = Math.abs(k[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u: Vec = [a[1] * k[2] - a[2] * k[1], a[2] * k[0] - a[0] * k[2], a[0] * k[1] - a[1] * k[0]];
  const ul = Math.hypot(u[0], u[1], u[2]);
  u[0] /= ul; u[1] /= ul; u[2] /= ul;
  return [u, [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]]];
}

const at = (c: Vec, u: Vec, v: Vec, n: Vec, a: number, r: number, lift = 0): Vec => [
  c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r + n[0] * lift,
  c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r + n[1] * lift,
  c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r + n[2] * lift,
];
const unit = (v: Vec): Vec => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** A body pointed at both ends lying along `axis`: a seed head, a bulrush's club. */
function spindle(s: Shape, base: Vec, axis: Vec, length: number, radius: number, sides: number, c: RGB, tip: number) {
  const n = unit(axis), [u, v] = frame(n);
  const top: Vec = [base[0] + n[0] * length, base[1] + n[1] * length, base[2] + n[2] * length];
  const mid: Vec = [base[0] + n[0] * length * 0.42, base[1] + n[1] * length * 0.42, base[2] + n[2] * length * 0.42];
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
    const p0 = at(mid, u, v, n, a0, radius), p1 = at(mid, u, v, n, a1, radius);
    // lit from above like everything else here, with a little of its own roundness
    const n0: Vec = [(p0[0] - mid[0]) / radius * 0.6, 1, (p0[2] - mid[2]) / radius * 0.6];
    const n1: Vec = [(p1[0] - mid[0]) / radius * 0.6, 1, (p1[2] - mid[2]) / radius * 0.6];
    s.vert(base, [0, 1, 0], c, 0, tip, 0.8); s.vert(p1, n1, c, 0, tip); s.vert(p0, n0, c, 0, tip);
    s.vert(p0, n0, c, 0, tip); s.vert(p1, n1, c, 0, tip); s.vert(top, [0, 1, 0], c, 0, tip, 1.15);
  }
}

const GREEN_ROOT: RGB = [0.5, 0.57, 0.5], GREEN_TOP: RGB = [1.16, 1.19, 0.84];
const STEM_ROOT = paint('#35591f'), STEM_TOP = paint('#5c8f35');

/** A tuft of sward: a few long blades arching out of a wide ring of short ones, so tufts close up into turf. */
export function swardGeometry() {
  const s = new Shape(), r = dice(11);
  for (let b = 0; b < 12; b++) {
    const long = b % 3 === 0;
    const dir = b * 2.39996 + r() * 0.6, out = long ? r() * 0.07 : 0.04 + r() * 0.2;
    // blades stand where they are rooted and lean any way, the outer ones mostly outward
    const bend = long ? dir + (r() - 0.5) : dir + (r() - 0.5) * 2.4;
    strip(s, {
      x: Math.cos(dir) * out, z: Math.sin(dir) * out, dir: bend,
      length: long ? 0.3 + r() * 0.2 : 0.13 + r() * 0.14, width: 0.017 + r() * 0.009,
      lean: 0.4 + r() * 0.8, start: 0.05 + r() * 0.25, segs: long ? 3 : 2,
      root: GREEN_ROOT, top: GREEN_TOP,
    });
  }
  return s.geometry();
}

/** Grass gone to seed: a few short blades and three tall stalks, each ending in a straw-coloured ear. */
export function stalkGeometry() {
  const s = new Shape(), r = dice(23);
  const straw = paint('#c9b06a');
  for (let b = 0; b < 4; b++) {
    const dir = b * 1.7 + r();
    strip(s, { x: Math.cos(dir) * 0.03, z: Math.sin(dir) * 0.03, dir, length: 0.2 + r() * 0.16, width: 0.016, lean: 0.7 + r() * 0.6, start: 0.15, segs: 2, root: GREEN_ROOT, top: GREEN_TOP });
  }
  for (let b = 0; b < 3; b++) {
    const dir = b * 2.2 + r() * 0.8;
    const spine = strip(s, {
      x: Math.cos(dir) * 0.015, z: Math.sin(dir) * 0.015, dir,
      length: 0.52 + r() * 0.3, width: 0.006, lean: 0.25 + r() * 0.3, start: 0.03 + r() * 0.1, segs: 3,
      root: [0.7, 0.8, 0.6], top: straw, tintTop: 0.25, profile: t => 1 - 0.5 * t,
    });
    const end = spine[spine.length - 1];
    spindle(s, end.p, end.along, 0.1 + r() * 0.04, 0.014, 3, straw, 1);
  }
  return s.geometry();
}

/** A rosette of broad leaves lying low: dock, plantain. */
export function leafyGeometry() {
  const s = new Shape(), r = dice(37);
  for (let b = 0; b < 6; b++) {
    const dir = b * 1.05 + r() * 0.5;
    strip(s, {
      x: Math.cos(dir) * 0.01, z: Math.sin(dir) * 0.01, dir,
      length: 0.2 + r() * 0.12, width: 0.045 + r() * 0.02, lean: 0.5 + r() * 0.4, start: 0.55 + r() * 0.35, segs: 3,
      root: [0.6, 0.7, 0.55], top: [1.05, 1.15, 0.8], profile: leaf,
    });
  }
  return s.geometry();
}

/** A fern: arching fronds, each a midrib with leaflets down both sides, shortening to the tip. */
export function fernGeometry() {
  const s = new Shape(), r = dice(41);
  for (let f = 0; f < 6; f++) {
    const dir = f * 1.047 + r() * 0.5, length = 0.5 + r() * 0.25, segs = 5;
    const dx = Math.cos(dir), dz = Math.sin(dir), sx = -dz, sz = dx;
    const start = 0.3 + r() * 0.25, lean = 1.0 + r() * 0.5;
    let p: Vec = [dx * 0.02, 0, dz * 0.02];
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs, th = start + lean * (t0 + 0.5 / segs);
      const along: Vec = [Math.sin(th) * dx, Math.cos(th), Math.sin(th) * dz];
      const q: Vec = [p[0] + along[0] * length / segs, p[1] + along[1] * length / segs, p[2] + along[2] * length / segs];
      const w = 0.11 * Math.sin(Math.PI * (0.12 + 0.88 * t0)) ** 0.7 * (1 - 0.35 * t0);
      const n: Vec = [dx * 0.4, 1, dz * 0.4];
      const c0 = mix([0.5, 0.72, 0.42], [0.95, 1.2, 0.62], t0), c1 = mix([0.5, 0.72, 0.42], [0.95, 1.2, 0.62], t1);
      for (const side of [-1, 1]) {
        // a leaflet: out from the midrib, swept a little forward, drooping at its point
        const out: Vec = [p[0] + sx * w * side + along[0] * length / segs * 0.45, p[1] + along[1] * length / segs * 0.45 - w * 0.25, p[2] + sz * w * side + along[2] * length / segs * 0.45];
        s.vert(p, n, c0, 1, t0, 0.8); s.vert(out, n, c1, 1, t1, side < 0 ? 0.92 : 1.08); s.vert(q, n, c1, 1, t1, 0.8);
      }
      p = q;
    }
  }
  return s.geometry();
}

/**
 * A cushion of heather: a low, ragged mound of dark woody green bristling with short sprigs, each
 * purple at its tip, so that a cushion is green close to and dusky purple from a little way off.
 * The mound takes the instance's colour; the bloom keeps its own. Lit as the ground is, so
 * cushions close up into one moor.
 */
export function heathGeometry() {
  const s = new Shape(), r = dice(53);
  const SIDES = 8, R = 0.3, SHOULDER = 0.19, HIGH = 0.1;
  const skirt: RGB = [0.4, 0.44, 0.35], body: RGB = [0.66, 0.7, 0.55], cap: RGB = [0.8, 0.76, 0.7];
  const BLOOM = [paint('#8d5088'), paint('#a86aa0'), paint('#7b4a86'), paint('#bd95b8')];
  const crown: Vec = [0.02, HIGH, -0.015];
  const wob = Array.from({ length: SIDES }, () => 0.72 + r() * 0.5);
  const ring = (k: number, rad: number, y: number): Vec => {
    const a = ((k % SIDES) / SIDES) * Math.PI * 2, w = wob[k % SIDES];
    return [Math.cos(a) * rad * w, y * (0.7 + 0.4 * w), Math.sin(a) * rad * w];
  };
  const out = (p: Vec, up: number): Vec => [p[0] * 1.3, up, p[2] * 1.3];
  for (let k = 0; k < SIDES; k++) {
    const s0 = ring(k, SHOULDER, HIGH * 0.78), s1 = ring(k + 1, SHOULDER, HIGH * 0.78);
    const f0 = ring(k, R, 0), f1 = ring(k + 1, R, 0);
    s.vert(crown, [0, 1, 0], cap, 0.8, 0.3); s.vert(s1, out(s1, 1), body, 1, 0.2); s.vert(s0, out(s0, 1), body, 1, 0.2);
    s.vert(s0, out(s0, 1), body, 1, 0.2); s.vert(s1, out(s1, 1), body, 1, 0.2); s.vert(f1, out(f1, 0.7), skirt, 1, 0);
    s.vert(s0, out(s0, 1), body, 1, 0.2); s.vert(f1, out(f1, 0.7), skirt, 1, 0); s.vert(f0, out(f0, 0.7), skirt, 1, 0);
  }
  for (let b = 0; b < 44; b++) {
    // sprigs all over the mound, upright at the crown and splayed at the skirt
    const dir = b * 2.39996 + r() * 0.5, far = Math.sqrt((b + 0.5) / 44), at = far * 0.27;
    strip(s, {
      x: Math.cos(dir) * at, y: HIGH * (1 - far * far) * 0.8, z: Math.sin(dir) * at, dir: dir + (r() - 0.5),
      length: 0.07 + r() * 0.06, width: 0.019 + r() * 0.011, lean: 0.1 + r() * 0.3, start: 0.05 + far * 0.75, segs: 1,
      root: mix([0.6, 0.64, 0.5], BLOOM[b % BLOOM.length], 0.45), top: BLOOM[b % BLOOM.length], tintRoot: 0.45, tintTop: 0, tipRoot: 0.25,
    });
  }
  return s.geometry();
}

/** A stand of reeds: tall stems with long leaves hanging off them, some carrying a brown club. */
export function reedGeometry() {
  const s = new Shape(), r = dice(67);
  const root: RGB = [0.55, 0.62, 0.5], top: RGB = [1.25, 1.18, 0.72];
  for (let b = 0; b < 6; b++) {
    const dir = b * 2.39996 + r(), out = 0.03 + r() * 0.1, length = 1.15 + r() * 0.75;
    const x = Math.cos(dir) * out, z = Math.sin(dir) * out, lean = 0.1 + r() * 0.25, start = 0.02 + r() * 0.08;
    const club = b % 2 === 0;
    const spine = strip(s, { x, z, dir, length, width: 0.011, lean, start, segs: 3, root, top: club ? [0.9, 0.9, 0.6] : top, profile: t => 1 - 0.6 * t });
    for (let l = 0; l < 2; l++) {
      // a leaf leaves the stem partway up and arches away from it
      const from = spine[1 + l].p, ld = dir + 1.4 + l * 2.6 + r();
      strip(s, { x: from[0], y: from[1], z: from[2], dir: ld, length: 0.5 + r() * 0.35, width: 0.017, lean: 1.0 + r() * 0.7, start: 0.25, segs: 2, root: [0.8, 0.86, 0.6], top, tipRoot: 0.4 + 0.25 * l });
    }
    if (club) {
      const end = spine[spine.length - 1];
      spindle(s, end.p, end.along, 0.17 + r() * 0.05, 0.024, 4, paint('#5e3d20'), 1);
    }
  }
  return s.geometry();
}

/** A stem with one leaf at its foot; returns where the flower sits and which way it faces. */
function stem(s: Shape, r: () => number, length: number, lean: number) {
  const dir = r() * 6.28;
  const spine = strip(s, { x: 0, z: 0, dir, length, width: 0.007, lean, start: 0.05, segs: 3, root: STEM_ROOT, top: STEM_TOP, tintRoot: 0, profile: t => 1 - 0.4 * t, tipTop: 0.8 });
  strip(s, { x: 0, z: 0, dir: dir + 2.2, length: 0.11, width: 0.022, lean: 0.6, start: 0.7, segs: 2, root: STEM_ROOT, top: STEM_TOP, tintRoot: 0, profile: leaf, tipTop: 0.3 });
  return { spine, dir };
}

/** A daisy: a ring of narrow petals round a yellow eye, turned a little to one side. */
export function daisyGeometry() {
  const s = new Shape(), r = dice(71);
  const { spine, dir } = stem(s, r, 0.27, 0.3);
  const c = spine[spine.length - 1].p;
  const n = unit([Math.cos(dir) * 0.45, 1, Math.sin(dir) * 0.45]), [u, v] = frame(n);
  const white: RGB = [1, 1, 1];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const inner = at(c, u, v, n, a, 0.014), l = at(c, u, v, n, a - 0.23, 0.05, 0.006), rr = at(c, u, v, n, a + 0.23, 0.05, 0.006), end = at(c, u, v, n, a, 0.078, 0.012);
    const pn = unit([n[0] + (end[0] - c[0]) * 3, n[1] + 0.2, n[2] + (end[2] - c[2]) * 3]);
    s.vert(inner, pn, white, 1, 1, 0.72); s.vert(rr, pn, white, 1, 1); s.vert(l, pn, white, 1, 1, 0.93);
    s.vert(l, pn, white, 1, 1, 0.93); s.vert(rr, pn, white, 1, 1); s.vert(end, pn, white, 1, 1, 1.06);
  }
  const eye = paint('#f2c21e'), dome = at(c, u, v, n, 0, 0, 0.016);
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * Math.PI * 2, a1 = ((k + 1) / 6) * Math.PI * 2;
    s.vert(dome, n, eye, 0, 1, 1.1); s.vert(at(c, u, v, n, a0, 0.021, 0.004), n, eye, 0, 1, 0.85); s.vert(at(c, u, v, n, a1, 0.021, 0.004), n, eye, 0, 1, 0.85);
  }
  return s.geometry();
}

/** A bellflower: a stem bowed over under a row of hanging bells. */
export function bellGeometry() {
  const s = new Shape(), r = dice(83);
  const dir = r() * 6.28;
  const spine = strip(s, { x: 0, z: 0, dir, length: 0.4, width: 0.007, lean: 1.5, start: 0.02, segs: 5, root: STEM_ROOT, top: STEM_TOP, tintRoot: 0, profile: t => 1 - 0.4 * t, tipTop: 0.8 });
  for (let l = 0; l < 2; l++) strip(s, { x: 0, z: 0, dir: dir + 1.6 + l * 2.4, length: 0.2, width: 0.013, lean: 0.9, start: 0.3, segs: 2, root: STEM_ROOT, top: STEM_TOP, tintRoot: 0, tipTop: 0.3 });
  const petal: RGB = [1, 1, 1];
  for (let b = 2; b <= 5; b++) {
    const top = spine[b].p, size = 1.1 - (b - 2) * 0.12;
    // each bell hangs mouth down, swung a little out from the stem
    const axis = unit([Math.cos(dir + b) * 0.3, -1, Math.sin(dir + b) * 0.3]), [u, v] = frame(axis);
    const mouth: Vec = [top[0] + axis[0] * 0.062 * size, top[1] + axis[1] * 0.062 * size, top[2] + axis[2] * 0.062 * size];
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2;
      const p0 = at(mouth, u, v, axis, a0, 0.03 * size), p1 = at(mouth, u, v, axis, a1, 0.03 * size);
      const n0: Vec = [(p0[0] - mouth[0]) * 20, 1, (p0[2] - mouth[2]) * 20], n1: Vec = [(p1[0] - mouth[0]) * 20, 1, (p1[2] - mouth[2]) * 20];
      s.vert(top, [0, 1, 0], petal, 1, 1, 0.78); s.vert(p0, n0, petal, 1, 1, 1.08); s.vert(p1, n1, petal, 1, 1, 1.08);
    }
  }
  return s.geometry();
}

/** A poppy: four broad petals in a cup, dark at the heart. */
export function poppyGeometry() {
  const s = new Shape(), r = dice(97);
  const { spine, dir } = stem(s, r, 0.34, 0.35);
  const c = spine[spine.length - 1].p;
  const n = unit([Math.cos(dir) * 0.3, 1, Math.sin(dir) * 0.3]), [u, v] = frame(n);
  const petal: RGB = [1, 1, 1];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.3, lift = k % 2 ? 0.03 : 0.045;
    const l = at(c, u, v, n, a - 0.75, 0.05, lift * 0.55), tl = at(c, u, v, n, a - 0.3, 0.078, lift), tr = at(c, u, v, n, a + 0.3, 0.078, lift), rr = at(c, u, v, n, a + 0.75, 0.05, lift * 0.55);
    const pn = unit([n[0] - (tl[0] + tr[0] - 2 * c[0]) * 2, n[1], n[2] - (tl[2] + tr[2] - 2 * c[2]) * 2]);
    s.vert(c, pn, petal, 1, 1, 0.22); s.vert(l, pn, petal, 1, 1, 0.9); s.vert(tl, pn, petal, 1, 1, 1.08);
    s.vert(c, pn, petal, 1, 1, 0.22); s.vert(tl, pn, petal, 1, 1, 1.08); s.vert(tr, pn, petal, 1, 1, 1.08);
    s.vert(c, pn, petal, 1, 1, 0.22); s.vert(tr, pn, petal, 1, 1, 1.08); s.vert(rr, pn, petal, 1, 1, 0.9);
  }
  spindle(s, [c[0], c[1] + 0.002, c[2]], n, 0.03, 0.011, 4, paint('#2f3a18'), 1);
  return s.geometry();
}

/** Grass at meadow distance: a broad clump, one triangle to a blade. */
export function clumpGeometry() {
  const s = new Shape();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a), radius = 0.16 + 0.08 * (i % 4);
    const x = dx * radius, z = dz * radius, n: Vec = [0, 1, 0];
    s.vert([x - dz * 0.1, 0, z + dx * 0.1], n, GREEN_ROOT, 1, 0, 1.18);
    s.vert([x + dz * 0.1, 0, z - dx * 0.1], n, GREEN_ROOT, 1, 0, 1.3);
    s.vert([x + dx * 0.16, 0.38 + (i % 3) * 0.09, z + dz * 0.16], n, GREEN_TOP, 1, 1, 0.9);
  }
  return s.geometry();
}

/** A flower at meadow distance: a spot of colour on a stem. */
export function dotGeometry() {
  const s = new Shape(), n: Vec = [0, 1, 0];
  s.vert([-0.014, 0, 0], n, STEM_TOP, 0, 0); s.vert([0.014, 0, 0], n, STEM_TOP, 0, 0); s.vert([0, 0.3, 0], n, STEM_TOP, 0, 0.6);
  // a polyhedron comes without an index: every face has its own corners already
  const head = new THREE.OctahedronGeometry(0.095, 0).scale(1, 0.5, 1).translate(0, 0.3, 0);
  const p = head.attributes.position;
  for (let i = 0; i < p.count; i++) s.vert([p.getX(i), p.getY(i), p.getZ(i)], n, [1, 1, 1], 1, 1);
  return s.geometry();
}
