/**
 * What buildings are made of, painted in code with no DOM so it can be tested. Each surface is a
 * square colour image that repeats without a seam; `surfaces.ts` lays them on by world position.
 * In every image x runs along the wall or the eave and y runs up it (up the slope, on a roof).
 */
import { periodic, type Tile } from './groundTex';

type RGB = readonly [number, number, number];

const rng = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const wrap = (i: number, n: number) => ((i % n) + n) % n;
/** A number in 0..1 for a cell of a grid that repeats every `nx` by `ny` cells. */
const cell = (i: number, j: number, nx: number, ny: number, seed: number) => {
  let h = Math.imul(wrap(i, nx) + 1, 374761393) ^ Math.imul(wrap(j, ny) + 1, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise that repeats every `px` cells across and `py` up: streaks when the two differ. */
function grain(px: number, py: number, seed: number) {
  const r = rng(seed);
  const lattice = Float32Array.from({ length: px * py }, () => r());
  const at = (x: number, y: number) => lattice[wrap(y, py) * px + wrap(x, px)];
  return (u: number, v: number) => {
    const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y), a = smooth(x - xi), b = smooth(y - yi);
    const p = at(xi, yi), q = at(xi + 1, yi), s = at(xi, yi + 1), t = at(xi + 1, yi + 1);
    return p + (q - p) * a + (s - p) * b + (p - q - s + t) * a * b;
  };
}

function paint(size: number, at: (u: number, v: number) => RGB): Tile {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = at((x + 0.5) / size, (y + 0.5) / size), o = (y * size + x) * 4;
    for (let k = 0; k < 3; k++) data[o + k] = Math.max(0, Math.min(255, Math.round(c[k])));
    data[o + 3] = 255;
  }
  return { data, size };
}
const scaled = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Clay pan tiles: courses lapped one over the next, every other course set half a tile along.
 * Each tile is a shallow barrel with a rounded lower edge, its own red, and some have gone sooty
 * or grown lichen.
 */
export function roofTiles(size = 256, cols = 6, rows = 6): Tile {
  const lichen = periodic(5, 71), grit = periodic(48, 72);
  return paint(size, (u, v) => {
    const y = v * rows;
    let j = Math.floor(y), fv = y - j;
    let x = u * cols + (wrap(j, 2) ? 0.5 : 0), i = Math.floor(x), fu = x - i;
    // the rounded lower edge leaves the corners open onto the course beneath, in its shadow
    let lapped = false;
    if (fv < 0.2 * Math.abs(2 * fu - 1) ** 2.6) {
      j -= 1; fv += 1; lapped = true;
      x = u * cols + (wrap(j, 2) ? 0.5 : 0); i = Math.floor(x); fu = x - i;
    }
    const id = cell(i, j, cols, rows, 1), id2 = cell(i, j, cols, rows, 2);
    let c = scaled(mix([176, 84, 50], [148, 62, 42], id), 0.86 + 0.28 * id2);
    if (id2 < 0.04) c = scaled(c, 0.76);
    const moss = smooth((lichen(u * 5, v * 5) - 0.62) / 0.14) * (0.25 + 0.45 * cell(i, j, cols, rows, 3));
    c = mix(c, [132, 134, 102], moss);
    let k = 0.8 + 0.26 * Math.cos((fu - 0.5) * Math.PI);
    k *= 0.6 + 0.4 * smooth(Math.min(fu, 1 - fu) / 0.07);
    k *= lapped ? 0.5 : 1 - 0.42 * smooth((fv - 0.8) / 0.2);
    if (!lapped && fv - 0.2 * Math.abs(2 * fu - 1) ** 2.6 < 0.07) k += 0.1;
    return scaled(c, k * (0.94 + 0.12 * grit(u * 48, v * 48)));
  });
}

/**
 * Split wooden shakes weathered grey-brown: uneven widths, ragged lower edges, the grain running
 * down the roof, and snow lodged in the lap under each course.
 */
export function shingles(size = 256, rows = 6, perRow = 7): Tile {
  const r = rng(301);
  // where each course is cut into shakes
  const cuts = Array.from({ length: rows }, () => {
    const w = Array.from({ length: perRow }, () => 0.6 + r() * 0.8), total = w.reduce((a, b) => a + b, 0), start = r();
    let acc = 0;
    return w.map(x => { const at = start + acc / total; acc += x; return at; });
  });
  const streak = grain(96, 4, 302), drift = periodic(4, 303), grit = periodic(64, 304);
  const find = (j: number, u: number) => {
    const row = cuts[wrap(j, rows)];
    // the shake whose left cut is the nearest one at or before u, going round the tile
    let best = 0, gap = 2;
    for (let k = 0; k < perRow; k++) { const d = wrap1(u - row[k]); if (d < gap) { gap = d; best = k; } }
    const width = wrap1(row[(best + 1) % perRow] - row[best]) || 1;
    return { k: best, from: gap, width };
  };
  return paint(size, (u, v) => {
    const y = v * rows;
    let j = Math.floor(y), fv = y - j, s = find(j, u), lapped = false;
    if (fv < cell(s.k, j, perRow, rows, 5) * 0.16) { j -= 1; fv += 1; s = find(j, u); lapped = true; }
    const id = cell(s.k, j, perRow, rows, 6);
    let c = scaled(mix([122, 106, 90], [96, 82, 70], id), 0.8 + 0.4 * cell(s.k, j, perRow, rows, 7));
    let k = 0.86 + 0.28 * streak(u, v) ;
    const edge = Math.min(s.from, s.width - s.from) * perRow;
    k *= 0.5 + 0.5 * smooth(edge / 0.07);
    k *= lapped ? 0.52 : 1 - 0.4 * smooth((fv - 0.84) / 0.16);
    c = scaled(c, k * (0.94 + 0.12 * grit(u * 64, v * 64)));
    // snow sits where one course steps down onto the next, deeper in some places than others
    const depth = 0.12 + 0.2 * smooth((drift(u * 4, v * 4) - 0.3) / 0.4);
    const snow = lapped ? 0 : smooth((fv - (1 - depth)) / 0.05) * smooth((drift(u * 4 + 1.7, v * 4) - 0.18) / 0.2);
    return mix(c, [232, 238, 246], snow * 0.92);
  });
}
const wrap1 = (x: number) => x - Math.floor(x);

/** Limewash over daub: mottled, rain-streaked, crazed with fine cracks, a patch or two fallen away. */
export function plaster(size = 256): Tile {
  const a = periodic(3, 401), b = periodic(7, 402), c = periodic(17, 403), streak = grain(28, 2, 404), fallen = periodic(3, 405), ragged = periodic(24, 406), speck = periodic(96, 407);
  // cracks: a few wandering lines, drawn into a mask first
  const mask = new Float32Array(size * size), r = rng(408);
  for (let n = 0; n < 7; n++) {
    let x = r() * size, y = r() * size, dir = r() * 6.28;
    for (let step = 0; step < size * 0.5; step++) {
      mask[wrap(Math.round(y), size) * size + wrap(Math.round(x), size)] = 1;
      dir += (r() - 0.5) * 0.7;
      x += Math.cos(dir); y += Math.sin(dir) * 0.6 + 0.3;
    }
  }
  return paint(size, (u, v) => {
    const mottle = a(u * 3, v * 3) * 0.5 + b(u * 7, v * 7) * 0.3 + c(u * 17, v * 17) * 0.2;
    let col = scaled([222, 210, 184], 0.88 + 0.22 * mottle);
    col = scaled(col, 1 - 0.09 * smooth((streak(u, v) - 0.6) / 0.25));
    // where the wash has come away the daub shows, darker, with a shadowed lip round it
    const gone = fallen(u * 3 + 0.4, v * 3) + (ragged(u * 24, v * 24) - 0.5) * 0.12;
    if (gone > 0.8) col = scaled([170, 140, 100], 0.85 + 0.3 * c(u * 17 + 5, v * 17));
    else col = scaled(col, 1 - 0.3 * smooth((gone - 0.765) / 0.035));
    if (mask[Math.floor(v * size) * size + Math.floor(u * size)]) col = scaled(col, 0.74);
    return scaled(col, 0.97 + 0.06 * speck(u * 96, v * 96));
  });
}

/** Upright boards: each its own brown, grain running up it, a few knots, dark joints between. */
export function planks(size = 256, boards = 8): Tile {
  const r = rng(501);
  const edges = Array.from({ length: boards }, (_, k) => (k + (r() - 0.5) * 0.3) / boards);
  const fibre = grain(128, 3, 502), wave = grain(16, 5, 503), grit = periodic(64, 504);
  const knots = Array.from({ length: 6 }, () => ({ x: r(), y: r(), rx: 0.012 + r() * 0.014, ry: 0.02 + r() * 0.025 }));
  return paint(size, (u, v) => {
    let k = 0, from = 2;
    for (let b = 0; b < boards; b++) { const d = wrap1(u - edges[b]); if (d < from) { from = d; k = b; } }
    const width = wrap1(edges[(k + 1) % boards] - edges[k]) || 1;
    let c = scaled(mix([124, 92, 64], [98, 74, 54], cell(k, 0, boards, 1, 8)), 0.82 + 0.36 * cell(k, 0, boards, 1, 9));
    let shade = 0.84 + 0.3 * fibre(u + wave(u, v) * 0.012, v + k * 0.37);
    for (const n of knots) {
      const dx = Math.abs(wrap1(u - n.x + 0.5) - 0.5) / n.rx, dy = Math.abs(wrap1(v - n.y + 0.5) - 0.5) / n.ry, d = Math.hypot(dx, dy);
      if (d < 1) shade *= 0.5 + 0.3 * d;
      else if (d < 2) shade *= 0.86 + 0.14 * (d - 1) + 0.08 * Math.sin(d * 14);
    }
    const edge = Math.min(from, width - from) * boards;
    shade *= 0.38 + 0.62 * smooth(edge / 0.06);
    if (edge > 0.06 && edge < 0.12 && from < width / 2) shade *= 1.12;
    c = scaled(c, shade * (0.95 + 0.1 * grit(u * 64, v * 64)));
    return c;
  });
}

/**
 * Roofing slates: thin, square-cut, lapped course over course, and pale, so that whoever holds
 * the roof can colour it and the colour still reads from across a field.
 */
export function slates(size = 256, rows = 8, perRow = 8): Tile {
  const tone = periodic(5, 901), grit = periodic(64, 902);
  return paint(size, (u, v) => {
    const r = Math.floor(v * rows), fv = v * rows - r;
    const x = u * perRow + (r % 2) * 0.5, c = Math.floor(x), fx = x - c;
    let k = 0.8 + 0.2 * cell(c, r, perRow, rows, 903);
    // the course above throws a shadow on the head of each slate; its own lower edge catches the light
    k *= 1 - 0.36 * smooth((fv - 0.8) / 0.2);
    if (fv < 0.08) k *= 1.07;
    if (fx < 0.045 || fx > 0.955) k *= 0.82;
    k *= (0.93 + 0.14 * tone(u * 5, v * 5)) * (0.96 + 0.08 * grit(u * 64, v * 64));
    return [236 * k, 236 * k, 230 * k];
  });
}

/** Rough-dressed stone: mottled grey, faintly bedded, pitted, with lichen in places. */
export function roughStone(size = 256): Tile {
  const a = periodic(4, 601), b = periodic(11, 602), c = periodic(37, 603), bed = grain(5, 22, 604), lichen = periodic(4, 605), speck = periodic(128, 606);
  return paint(size, (u, v) => {
    const mottle = a(u * 4, v * 4) * 0.45 + b(u * 11, v * 11) * 0.35 + c(u * 37, v * 37) * 0.2;
    let col = scaled([168, 164, 154], 0.82 + 0.34 * mottle);
    col = scaled(col, 1 - 0.1 * smooth((bed(u, v) - 0.62) / 0.2));
    const s = speck(u * 128, v * 128);
    if (s > 0.86) col = scaled(col, 0.72);
    else if (s < 0.1) col = scaled(col, 1.1);
    return mix(col, [184, 186, 142], smooth((lichen(u * 4 + 2.3, v * 4) - 0.66) / 0.12) * 0.4);
  });
}

/** Worked timber and cloth: a quiet, even mottle near white, to be tinted by whatever wears it. */
export function weathered(size = 128): Tile {
  const a = periodic(5, 701), b = periodic(19, 702), c = periodic(64, 703);
  return paint(size, (u, v) => {
    const k = 0.8 + 0.2 * (a(u * 5, v * 5) * 0.5 + b(u * 19, v * 19) * 0.3 + c(u * 64, v * 64) * 0.2) * 2;
    return [232 * k, 232 * k, 232 * k];
  });
}

/** Straw thatch: long stalks lying down the roof, laid in courses with a shadow under each. */
export function straw(size = 256, courses = 3): Tile {
  const stalk = grain(110, 3, 801), tone = periodic(6, 802), grit = periodic(64, 803);
  return paint(size, (u, v) => {
    const fv = wrap1(v * courses);
    let k = 0.78 + 0.4 * stalk(u, v) + 0.12 * (tone(u * 6, v * 6) - 0.5);
    k *= 1 - 0.38 * smooth((fv - 0.8) / 0.2);
    if (fv < 0.07) k *= 1.12;
    return scaled([176, 144, 84], k * (0.95 + 0.1 * grit(u * 64, v * 64)));
  });
}
