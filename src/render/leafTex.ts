/**
 * The leaves and bark of the trees, painted in code: no DOM, so the tests can look at them too.
 *
 * `leafAtlas` is one RGBA image of leaf sprays, pine fronds and a patch of solid foliage. Sprays are
 * cut out by alpha, and each smaller mip keeps as much of every spray solid as the full-size image
 * has, so a crown doesn't thin out with distance.
 */
import { hash2 } from '../game/rng';

export interface Image { data: Uint8Array; width: number; height: number }

/** Atlas cells, left to right, top row first. */
export const CELL = { oak: 0, oakTwig: 1, birch: 2, bush: 3, frond: 4, snowFrond: 5, solid: 6, frondTip: 7 } as const;
export const ATLAS_COLS = 4, ATLAS_ROWS = 2;
/** Alpha at or above this is leaf. */
export const LEAF_CUT = 0.5;

/**
 * A cell's rectangle in UV space, inset a little so neighbours don't bleed in. `v0` is the edge a
 * spray's stem leaves from (the bottom of its painting) and `v1` the edge its tips reach.
 */
export function cellUV(cell: number, inset = 0.012) {
  const cx = cell % ATLAS_COLS, cy = Math.floor(cell / ATLAS_COLS);
  return {
    u0: (cx + inset) / ATLAS_COLS, u1: (cx + 1 - inset) / ATLAS_COLS,
    // the image is uploaded as painted: its first row is v = 0
    v0: (cy + 1 - inset) / ATLAS_ROWS, v1: (cy + inset) / ATLAS_ROWS,
  };
}

/** A float RGBA canvas to paint one cell on. Colours are linear. */
class Paint {
  readonly r: Float32Array; readonly g: Float32Array; readonly b: Float32Array; readonly a: Float32Array;
  constructor(readonly size: number, bg: [number, number, number]) {
    const n = size * size;
    this.r = new Float32Array(n).fill(bg[0]);
    this.g = new Float32Array(n).fill(bg[1]);
    this.b = new Float32Array(n).fill(bg[2]);
    this.a = new Float32Array(n);
  }

  private put(i: number, cov: number, r: number, g: number, b: number) {
    if (cov <= 0) return;
    // colour under an empty pixel is only a guess, so the first paint replaces it outright
    const k = this.a[i] <= 0 ? 1 : cov;
    this.r[i] += (r - this.r[i]) * k;
    this.g[i] += (g - this.g[i]) * k;
    this.b[i] += (b - this.b[i]) * k;
    this.a[i] = Math.max(this.a[i], cov);
  }

  /**
   * A leaf from its stem end at (x, y), `len` long toward `angle`, `half` wide at its widest.
   * `lobes` scallops the edge (an oak leaf); `shade` gives its colour from stem (0) to tip (1).
   */
  leaf(x: number, y: number, angle: number, len: number, half: number, lobes: number, shade: (u: number, v: number) => [number, number, number]) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    // the box around the leaf's own rectangle, however it is turned
    const hx = Math.abs(dy) * half + 1.5, hy = Math.abs(dx) * half + 1.5;
    const tx = x + dx * len, ty = y + dy * len;
    const x0 = Math.max(0, Math.floor(Math.min(x, tx) - hx)), x1 = Math.min(this.size - 1, Math.ceil(Math.max(x, tx) + hx));
    const y0 = Math.max(0, Math.floor(Math.min(y, ty) - hy)), y1 = Math.min(this.size - 1, Math.ceil(Math.max(y, ty) + hy));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const rx = px + 0.5 - x, ry = py + 0.5 - y;
        const u = (rx * dx + ry * dy) / len;
        if (u < -0.05 || u > 1.05) continue;
        const v = -rx * dy + ry * dx;
        // widest a third of the way along, pointed at the tip
        const uc = Math.min(1, Math.max(0, u));
        let w = half * Math.pow(Math.sin(Math.PI * Math.pow(uc, 0.72)), 0.8);
        if (lobes > 0) w *= 0.78 + 0.22 * Math.cos(uc * Math.PI * 2 * lobes);
        const cov = Math.min(1, Math.max(0, w - Math.abs(v) + 0.5)) * Math.min(1, Math.max(0, (u + 0.02) * len)) * Math.min(1, Math.max(0, (1.02 - u) * len));
        if (cov <= 0) continue;
        const c = shade(uc, w > 0 ? v / w : 0);
        this.put(py * this.size + px, cov, c[0], c[1], c[2]);
      }
    }
  }

  /** A twig or a needle: a straight stroke `width` thick. */
  line(xa: number, ya: number, xb: number, yb: number, width: number, r: number, g: number, b: number, taper = 0) {
    const half = width / 2;
    const x0 = Math.max(0, Math.floor(Math.min(xa, xb) - half - 1)), x1 = Math.min(this.size - 1, Math.ceil(Math.max(xa, xb) + half + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ya, yb) - half - 1)), y1 = Math.min(this.size - 1, Math.ceil(Math.max(ya, yb) + half + 1));
    const ex = xb - xa, ey = yb - ya, l2 = ex * ex + ey * ey || 1;
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const rx = px + 0.5 - xa, ry = py + 0.5 - ya;
        const t = Math.min(1, Math.max(0, (rx * ex + ry * ey) / l2));
        const d = Math.hypot(rx - ex * t, ry - ey * t);
        const cov = Math.min(1, Math.max(0, half * (1 - taper * t) - d + 0.5));
        if (cov > 0) this.put(py * this.size + px, cov, r, g, b);
      }
    }
  }

  /** A soft-edged blob, for snow lying on a frond. */
  blob(x: number, y: number, rx: number, ry: number, r: number, g: number, b: number) {
    const x0 = Math.max(0, Math.floor(x - rx - 1)), x1 = Math.min(this.size - 1, Math.ceil(x + rx + 1));
    const y0 = Math.max(0, Math.floor(y - ry - 1)), y1 = Math.min(this.size - 1, Math.ceil(y + ry + 1));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const d = Math.hypot((px + 0.5 - x) / rx, (py + 0.5 - y) / ry);
        const cov = Math.min(1, Math.max(0, (1 - d) * Math.min(rx, ry) + 0.5));
        if (cov > 0) this.put(py * this.size + px, cov, r, g, b);
      }
    }
  }
}

/** A small repeatable generator for the painters: the atlas is the same on every machine. */
function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grey = (l: number): [number, number, number] => [l, l, l];

/** Leaf colour as a brightness: darker at the stem and down the midrib, catching light at the tip. */
function leafShade(bright: number) {
  return (u: number, v: number) => grey(bright * (0.78 + 0.22 * u) * (Math.abs(v) < 0.14 ? 0.88 : 1) * (v > 0 ? 1 : 0.94));
}

/**
 * A spray seen end on: a few twig ends, each a whorl of leaves, the last painted lying on top.
 * `whorls` counts the twig ends; one sits in the middle and the rest ring it.
 */
function rosette(size: number, seed: number, o: { whorls: number; leaves: number; len: [number, number]; width: number; lobes: number }) {
  const p = new Paint(size, [0.62, 0.62, 0.62]);
  const r = rand(seed), c = size / 2;
  const ends: [number, number][] = [];
  for (let i = 0; i < o.whorls; i++) {
    const a = i * 2.39996 + r() * 0.6, d = i === 0 ? 0 : size * (0.2 + 0.13 * r());
    ends.push([c + Math.cos(a) * d, c + Math.sin(a) * d]);
  }
  for (const [x, y] of ends) p.line(c, c, x, y, size * 0.014, 0.3, 0.26, 0.2, 0.5);
  // outer whorls first, so the middle one overlaps them
  for (let w = ends.length - 1; w >= 0; w--) {
    const [x, y] = ends[w];
    // room to the edge of the card: no leaf is cut off by it
    const room = Math.min(x, y, size - x, size - y) - size * 0.015;
    for (let i = 0; i < o.leaves; i++) {
      const a = i * 2.39996 + r() * 0.8;
      const d = size * 0.02 * r();
      const len = Math.min(room - d, size * (o.len[0] + (o.len[1] - o.len[0]) * r()));
      if (len < size * 0.04) continue;
      p.leaf(x + Math.cos(a) * d, y + Math.sin(a) * d, a + (r() - 0.5) * 0.5, len, len * o.width, o.lobes, leafShade(0.72 + r() * 0.28));
    }
  }
  return p;
}

/** A leafy twig growing up the card from the bottom edge, leaves paired along it. */
function twigSpray(size: number, seed: number, o: { pairs: number; len: number; width: number; lobes: number; spread: [number, number] }) {
  const p = new Paint(size, [0.62, 0.62, 0.62]);
  const r = rand(seed);
  const stems = [{ x: size * 0.5, bend: 0 }, { x: size * 0.33, bend: -0.25 }, { x: size * 0.67, bend: 0.25 }];
  for (const s of stems) {
    const top = size * (0.16 + r() * 0.1), bottom = size * 0.97;
    const at = (t: number) => ({ x: s.x + s.bend * size * t * t + Math.sin(t * 5 + s.x) * size * 0.012, y: bottom + (top - bottom) * t });
    for (let k = 0; k < 10; k++) {
      const a = at(k / 10), b = at((k + 1) / 10);
      p.line(a.x, a.y, b.x, b.y, size * 0.017 * (1 - k / 13), 0.3, 0.26, 0.2);
    }
    for (let i = 0; i < o.pairs; i++) {
      const t = 0.14 + 0.86 * (i + r() * 0.5) / o.pairs;
      const q = at(Math.min(1, t));
      for (const side of [-1, 1]) {
        // out to the side and a little along the twig; a narrow spread lies close to it
        const a = -Math.PI / 2 + side * (o.spread[0] + r() * o.spread[1]) + s.bend * 0.6;
        let len = size * o.len * (0.75 + r() * 0.5) * (1 - t * 0.25);
        // a leaf that would cross the card's edge is a shorter leaf
        const room = Math.cos(a) > 0 ? (size * 0.985 - q.x) / Math.cos(a) : Math.cos(a) < 0 ? (size * 0.015 - q.x) / Math.cos(a) : len;
        const head = Math.sin(a) < 0 ? (size * 0.015 - q.y) / Math.sin(a) : len;
        len = Math.min(len, room, head);
        if (len < size * 0.03) continue;
        p.leaf(q.x, q.y, a, len, len * o.width, o.lobes, leafShade(0.68 + r() * 0.32));
      }
    }
    // one leaf at the tip
    const tip = at(1);
    p.leaf(tip.x, tip.y, -Math.PI / 2 + s.bend, size * o.len, size * o.len * o.width, o.lobes, leafShade(0.95));
  }
  return p;
}

/** A pine bough seen from above: the branch runs up the card and needles sweep forward off its twigs. */
function frond(size: number, seed: number, o: { snow: boolean; stubby: boolean }) {
  const needle: [number, number, number] = o.snow ? [0.105, 0.2, 0.16] : [0.7, 0.7, 0.7];
  const p = new Paint(size, o.snow ? [0.3, 0.38, 0.36] : [0.6, 0.6, 0.6]);
  const r = rand(seed);
  const bottom = size * 0.985, top = size * (o.stubby ? 0.1 : 0.04), mid = size / 2;
  const wood: [number, number, number] = o.snow ? [0.09, 0.07, 0.05] : [0.34, 0.3, 0.25];
  const needles = (x0: number, y0: number, x1: number, y1: number, len: number, n: number) => {
    const ex = x1 - x0, ey = y1 - y0, l = Math.hypot(ex, ey) || 1, ux = ex / l, uy = ey / l;
    for (let i = 0; i < n; i++) {
      const t = (i + r()) / n;
      const bx = x0 + ex * t, by = y0 + ey * t;
      const side = i % 2 ? 1 : -1;
      // forward along the twig and out to one side
      const sweep = 0.55 + r() * 0.5;
      const nx = ux * Math.cos(sweep) - side * uy * Math.sin(sweep), ny = uy * Math.cos(sweep) + side * ux * Math.sin(sweep);
      const nl = len * (0.7 + r() * 0.5) * (1 - t * 0.35);
      const l0 = 0.62 + r() * 0.42;
      p.line(bx, by, bx + nx * nl, by + ny * nl, Math.max(1.8, size * 0.011), needle[0] * l0, needle[1] * l0, needle[2] * l0, 0.5);
    }
  };
  const side = o.stubby ? 6 : 10;
  const twigs: [number, number, number, number][] = [];
  for (let i = 0; i < side; i++) {
    const t = 0.1 + 0.8 * (i + r() * 0.4) / side;
    const y = bottom + (top - bottom) * t;
    for (const s of [-1, 1]) {
      const reach = size * (o.stubby ? 0.4 : 0.44) * (1 - t * 0.72) * (0.8 + r() * 0.3);
      twigs.push([mid, y, mid + s * reach, y - reach * (0.55 + r() * 0.3)]);
    }
  }
  // the shaded mass of each spray first, then its needles standing out of it
  const deep = (l: number): [number, number, number] => [needle[0] * l, needle[1] * l, needle[2] * l];
  for (const [x0, y0, x1, y1] of twigs) {
    const l = Math.hypot(x1 - x0, y1 - y0);
    p.leaf(x0, y0, Math.atan2(y1 - y0, x1 - x0), l * 1.08, Math.max(size * 0.03, l * 0.2), 0, () => deep(0.5));
  }
  p.leaf(mid, bottom, -Math.PI / 2, bottom - top, size * 0.085, 0, () => deep(0.5));
  for (const [x0, y0, x1, y1] of twigs) needles(x0, y0, x1, y1, size * 0.085, o.stubby ? 22 : 30);
  needles(mid, bottom, mid, top, size * 0.09, 60);
  for (const [x0, y0, x1, y1] of twigs) p.line(x0, y0, x1, y1, size * 0.012, wood[0], wood[1], wood[2], 0.7);
  p.line(mid, bottom, mid, top, size * 0.024, wood[0], wood[1], wood[2], 0.75);
  if (o.snow) {
    // snow lies along the branch and out on the twigs, leaving the needle tips dark
    const lay = (x: number, y: number, rx: number, ry: number) => {
      const l = 0.86 + r() * 0.14;
      p.blob(x, y, rx, ry, l * 0.93, l * 0.97, l);
    };
    for (let i = 0; i < 16; i++) {
      const t = (i + r()) / 16;
      lay(mid + (r() - 0.5) * size * 0.05, bottom + (top - bottom) * t, size * (0.075 - 0.045 * t) * (0.8 + r() * 0.5), size * 0.05);
    }
    for (const [x0, y0, x1, y1] of twigs) {
      for (let k = 0; k < 4; k++) {
        const t = 0.15 + 0.7 * (k + r()) / 4;
        lay(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, size * 0.04 * (1.2 - t), size * 0.034 * (1.2 - t));
      }
    }
  }
  return p;
}

/** Solid mottled foliage, for the heart of a crown where no sky shows. */
function solid(size: number, seed: number) {
  const p = new Paint(size, [0.7, 0.7, 0.7]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const l = 0.6 + 0.3 * tile(x / size * 9, y / size * 9, 9, seed) + 0.12 * tile(x / size * 31, y / size * 31, 31, seed + 5);
    p.r[i] = p.g[i] = p.b[i] = l;
    p.a[i] = 1;
  }
  return p;
}

/** Value noise that repeats every `px` cells across and `py` down, for textures that tile. */
function tile(x: number, y: number, px: number, seed: number, py = px) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i: number, j: number) => hash2(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Share of a cell's pixels that are leaf. */
function coverage(a: Float32Array, scale = 1) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] * scale >= LEAF_CUT) n++;
  return n / a.length;
}

/** Halves a cell. Colour is averaged by how much leaf each pixel holds, so no background leaks in. */
function halve(p: Paint): Paint {
  const s = p.size >> 1, o = new Paint(s, [0, 0, 0]);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let r = 0, g = 0, b = 0, a = 0, pr = 0, pg = 0, pb = 0;
    for (let k = 0; k < 4; k++) {
      const i = (y * 2 + (k >> 1)) * p.size + x * 2 + (k & 1);
      const w = p.a[i];
      r += p.r[i] * w; g += p.g[i] * w; b += p.b[i] * w; a += w;
      pr += p.r[i]; pg += p.g[i]; pb += p.b[i];
    }
    const i = y * s + x;
    o.r[i] = a > 1e-4 ? r / a : pr / 4;
    o.g[i] = a > 1e-4 ? g / a : pg / 4;
    o.b[i] = a > 1e-4 ? b / a : pb / 4;
    o.a[i] = a / 4;
  }
  return o;
}

/** Scales a mip's alpha until as much of it passes the cut as the full-size cell does. */
function keepCoverage(p: Paint, want: number) {
  let lo = 0.5, hi = 8;
  for (let k = 0; k < 14; k++) {
    const mid = (lo + hi) / 2;
    if (coverage(p.a, mid) < want) lo = mid; else hi = mid;
  }
  for (let i = 0; i < p.a.length; i++) p.a[i] = Math.min(1, p.a[i] * hi);
}

let atlas: Image[] | null = null;

/** The leaf atlas and its mips, largest first. Painted once. */
export function leafAtlas(cell = 256): Image[] {
  if (atlas && atlas[0].width === cell * ATLAS_COLS) return atlas;
  const cells: Paint[] = [];
  cells[CELL.oak] = rosette(cell, 11, { whorls: 7, leaves: 9, len: [0.13, 0.2], width: 0.34, lobes: 3 });
  cells[CELL.oakTwig] = twigSpray(cell, 23, { pairs: 9, len: 0.17, width: 0.34, lobes: 3, spread: [0.75, 0.5] });
  cells[CELL.birch] = twigSpray(cell, 37, { pairs: 8, len: 0.14, width: 0.45, lobes: 0, spread: [0.3, 0.6] });
  cells[CELL.bush] = rosette(cell, 41, { whorls: 9, leaves: 8, len: [0.09, 0.14], width: 0.4, lobes: 0 });
  cells[CELL.frond] = frond(cell, 53, { snow: false, stubby: false });
  cells[CELL.snowFrond] = frond(cell, 53, { snow: true, stubby: false });
  cells[CELL.solid] = solid(cell, 61);
  cells[CELL.frondTip] = frond(cell, 67, { snow: false, stubby: true });
  const out: Image[] = [];
  const want = cells.map((c) => coverage(c.a));
  let level = cells;
  for (let size = cell; size >= 1; size >>= 1) {
    const w = size * ATLAS_COLS, h = size * ATLAS_ROWS;
    const data = new Uint8Array(w * h * 4);
    level.forEach((c, n) => {
      const ox = (n % ATLAS_COLS) * size, oy = Math.floor(n / ATLAS_COLS) * size;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = y * size + x, o = ((oy + y) * w + ox + x) * 4;
        data[o] = Math.min(255, c.r[i] * 255); data[o + 1] = Math.min(255, c.g[i] * 255); data[o + 2] = Math.min(255, c.b[i] * 255);
        data[o + 3] = Math.round(Math.min(1, c.a[i]) * 255);
      }
    });
    out.push({ data, width: w, height: h });
    if (size > 1) {
      level = level.map((c, n) => {
        const half = halve(c);
        if (want[n] < 0.999) keepCoverage(half, want[n]);
        return half;
      });
    }
  }
  // below one pixel a cell the sprays run together: plain foliage, mostly there
  for (let w = ATLAS_COLS >> 1, h = Math.max(1, ATLAS_ROWS >> 1); ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([150, 150, 150, 170], i * 4);
    out.push({ data, width: w, height: h });
    if (w === 1 && h === 1) break;
  }
  return (atlas = out);
}

/**
 * Bark that tiles: plates and furrows for most trees, or a birch's white paper with dark scars.
 * The furrowed kind is worked out as a height first (plates standing proud of the furrows between
 * them, cracked across), then lit from one side, so a ridge has a bright edge and a dark one.
 */
export function barkImage(kind: 'furrow' | 'birch', w = kind === 'furrow' ? 128 : 64, h = w * 2): Image {
  const data = new Uint8Array(w * h * 4);
  if (kind === 'furrow') {
    const high = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      // furrows wander as they climb, and fork where two of them meet
      const wob = tile(u * 4, v * 4, 4, 7) * 0.9 + tile(u * 8, v * 10, 8, 17, 10) * 0.3;
      const deep = Math.abs(tile(u * 11 + wob, v * 3, 11, 3, 3) * 2 - 1);
      // a ridge is rounded on top and falls away steeply into the furrow beside it
      const t = Math.min(1, Math.max(0, (deep - 0.07) / 0.3));
      let plate = t * t * (3 - 2 * t) * (0.8 + 0.2 * Math.min(1, deep / 0.75));
      // finer cracks run up the ridges
      const fine = Math.abs(tile(u * 24 + wob * 2.1, v * 9, 24, 23, 9) * 2 - 1);
      plate *= 0.78 + 0.22 * Math.min(1, fine / 0.2);
      high[y * w + x] = plate;
    }
    const at = (x: number, y: number) => high[((y + h) % h) * w + (x + w) % w];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = at(x, y);
      // lit from the left and a little from above
      const lit = (at(x + 1, y) - at(x - 1, y)) * 0.42 + (at(x, y + 1) - at(x, y - 1)) * 0.16;
      const grain = (tile(x / w * 64, y / h * 64, 64, 9) - 0.5) * 0.12 + (tile(x / w * 21, y / h * 21, 21, 31) - 0.5) * 0.1;
      const l = 0.4 + 0.52 * p - lit + grain;
      const b = Math.max(0, Math.min(255, Math.round(l * 255)));
      data.set([b, b, b, 255], (y * w + x) * 4);
    }
    return { data, width: w, height: h };
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let l = 0.9 + (tile(x / w * 16, y / h * 40, 16, 4, 40) - 0.5) * 0.16;
    // short dark scars across the stem, and the odd black knot
    const band = tile(x / w * 3, y / h * 22, 3, 5, 22);
    if (band > 0.72) l *= 0.32 + 0.4 * tile(x / w * 9, y / h * 22, 9, 6, 22);
    if (tile(x / w * 3, y / h * 5, 3, 8, 5) > 0.86) l *= 0.3;
    const b = Math.max(0, Math.min(255, Math.round(l * 255)));
    data.set([b, b, b, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}
