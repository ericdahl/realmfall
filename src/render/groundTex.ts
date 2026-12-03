/**
 * What the ground is made of up close, painted in code with no DOM so it can be tested.
 * Two tiling images. `groundDetail` packs four grey surfaces into one: grass grain, bedded rock,
 * packed earth with pebbles, and a soft noise the ground shader uses to tear the edge between
 * one surface and the next. `paving` is a floor of fitted stones: how light each stone is, where
 * the joints run, and a number per stone for telling them apart.
 */

export interface Tile { data: Uint8Array; size: number }

const rng = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Value noise that repeats every `period` cells, so a texture built from it tiles. */
export function periodic(period: number, seed: number) {
  const r = rng(seed);
  const lattice = Float32Array.from({ length: period * period }, () => r());
  const at = (x: number, y: number) => lattice[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/** Grass grain: speckle, short blades and soft blotches around a mean just under 1. */
function grass(size: number): Float32Array {
  const v = new Float32Array(size * size);
  const rand = rng(12345);
  for (let i = 0; i < v.length; i++) v[i] = 0.9 + (rand() - 0.5) * 0.1;
  for (let k = 0; k < 40; k++) {
    const cx = rand() * size, cy = rand() * size, r = 10 + rand() * 30, f = 0.94 + rand() * 0.1;
    for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
      const d = Math.hypot(x, y) / r;
      if (d >= 1) continue;
      const i = (((cy + y) | 0) & (size - 1)) * size + (((cx + x) | 0) & (size - 1));
      v[i] *= 1 + (f - 1) * (1 - d * d);
    }
  }
  for (let k = 0; k < 5000; k++) {
    const x0 = rand() * size, y0 = rand() * size, len = 3 + rand() * 6, lean = (rand() - 0.5) * 0.8;
    const shade = rand() < 0.5 ? 0.78 : 1.04;
    for (let t = 0; t < len; t++) {
      const i = (((y0 - t) | 0) & (size - 1)) * size + (((x0 + lean * t) | 0) & (size - 1));
      v[i] += (shade - v[i]) * 0.55;
    }
  }
  return v;
}

/**
 * Bedded rock: beds of differing thickness and tone stacked up the image, their edges wavering,
 * a dark undercut beneath each ledge and a light lip on top of it, split by a few steep cracks.
 */
function rock(size: number): Float32Array {
  const v = new Float32Array(size * size);
  const rand = rng(777);
  const wob = periodic(6, 31), fine = periodic(32, 32), grit = periodic(64, 33);
  // beds from the bottom up; the last one closes the tile
  const beds: { top: number; tone: number }[] = [];
  for (let y = 0; y < 1;) {
    y += 0.05 + rand() * 0.12;
    beds.push({ top: Math.min(1, y), tone: 0.74 + rand() * 0.26 });
  }
  beds[beds.length - 1].top = 1;
  const cracks = Array.from({ length: 7 }, () => ({ x: rand(), lean: (rand() - 0.5) * 0.5, from: rand(), len: 0.15 + rand() * 0.35 }));
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const u = px / size, w = py / size;
    // the beds dip and rise along the face
    const y = (((w + (wob(u * 6, w * 6) - 0.5) * 0.09 + (fine(u * 32, w * 32) - 0.5) * 0.012) % 1) + 1) % 1;
    let k = 0;
    while (beds[k].top < y) k++;
    const below = k ? beds[k - 1].top : 0;
    const into = (y - below) / (beds[k].top - below);
    let t = beds[k].tone * (0.93 + 0.14 * grit(u * 64, w * 64));
    // lit lip at the top of a bed, shadow tucked under the bed above it
    t *= 1 + 0.16 * smooth(clamp01((into - 0.82) / 0.18)) - 0.42 * smooth(clamp01(1 - into / 0.1));
    for (const c of cracks) {
      const along = (((w - c.from) % 1) + 1) % 1;
      if (along > c.len) continue;
      const off = u - (c.x + c.lean * along + (fine(along * 32, c.x * 32) - 0.5) * 0.03);
      const dx = Math.abs(off - Math.round(off));
      const width = 0.006 * (1 - along / c.len) + 0.002;
      if (dx < width) t *= 0.55 + 0.45 * (dx / width);
    }
    v[py * size + px] = t;
  }
  return v;
}

/** Packed earth: fine grit, scuffs, and pebbles each with a lit top and a shadow under it. */
function earth(size: number): Float32Array {
  const v = new Float32Array(size * size);
  const rand = rng(4242);
  const scuff = periodic(8, 41), grit = periodic(64, 42);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    v[y * size + x] = 0.84 + (scuff(x / size * 8, y / size * 8) - 0.5) * 0.14 + (grit(x / size * 64, y / size * 64) - 0.5) * 0.1 + (rand() - 0.5) * 0.06;
  }
  for (let k = 0; k < 520; k++) {
    const cx = rand() * size, cy = rand() * size, r = 1 + rand() * rand() * 3.2, tone = 0.95 + rand() * 0.22;
    for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
      const i = (((cy + y) | 0) & (size - 1)) * size + (((cx + x) | 0) & (size - 1));
      const d = Math.hypot(x, y) / r;
      if (d < 1) v[i] = tone * (0.86 + 0.2 * clamp01(0.5 - (x + y) / (r * 2.4)));
      else if (Math.hypot(x - 0.8, y - 0.9) / r < 1.05) v[i] *= 0.74;
    }
  }
  return v;
}

/** Four grey surfaces in one image: R grass, G rock, B earth, A the noise that tears edges. */
export function groundDetail(size = 256): Tile {
  const g = grass(size), r = rock(size), e = earth(size);
  const a = periodic(4, 51), b = periodic(8, 52), c = periodic(16, 53), d = periodic(32, 54);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = x / size, w = y / size;
    const tear = a(u * 4, w * 4) * 0.4 + b(u * 8, w * 8) * 0.3 + c(u * 16, w * 16) * 0.18 + d(u * 32, w * 32) * 0.12;
    data[i * 4] = Math.round(clamp01(g[i]) * 255);
    data[i * 4 + 1] = Math.round(clamp01(r[i]) * 255);
    data[i * 4 + 2] = Math.round(clamp01(e[i]) * 255);
    data[i * 4 + 3] = Math.round(clamp01((tear - 0.5) * 1.5 + 0.5) * 255);
  }
  return { data, size };
}

/**
 * A floor of fitted stones. R is how light the stone is there (each stone its own tone, domed a
 * little, worn and speckled), G is 1 in the joints between stones, B is a number per stone.
 */
export function paving(size = 512, cells = 12): Tile {
  const rand = rng(909);
  // one stone to a cell of a grid, pushed off centre; rows run long and short like laid flags
  const sx = new Float32Array(cells * cells), sy = new Float32Array(cells * cells), tone = new Float32Array(cells * cells), id = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const k = j * cells + i;
    sx[k] = i + 0.5 + (rand() - 0.5) * 0.78 + (j % 2) * 0.5;
    sy[k] = j + 0.5 + (rand() - 0.5) * 0.5;
    tone[k] = 0.8 + rand() * 0.34;
    id[k] = rand();
  }
  const grit = periodic(64, 61), wear = periodic(16, 62);
  const data = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = (px + 0.5) / size * cells, y = (py + 0.5) / size * cells;
    const ci = Math.floor(x), cj = Math.floor(y);
    let f1 = 1e9, f2 = 1e9, near = 0, nx = 0, ny = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -2; di <= 2; di++) {
      const i = ((ci + di) % cells + cells) % cells, j = ((cj + dj) % cells + cells) % cells, k = j * cells + i;
      // the stone as it lies nearest this point, across the tile's edge if need be
      let ox = sx[k] - x, oy = sy[k] - y;
      ox -= Math.round(ox / cells) * cells;
      oy -= Math.round(oy / cells) * cells;
      // squarer than round: flags, not pebbles
      const ax = Math.abs(ox), ay = Math.abs(oy) * 1.25;
      const dist = ax * ax * ax + ay * ay * ay;
      if (dist < f1) { f2 = f1; f1 = dist; near = k; nx = ox; ny = oy; } else if (dist < f2) f2 = dist;
    }
    const edge = Math.cbrt(f2) - Math.cbrt(f1);
    const joint = 1 - smooth(clamp01((edge - 0.035) / 0.07));
    const dome = smooth(clamp01(edge / 0.4));
    // lit from the upper left: the near edge of a stone catches it, the far edge falls away
    const bevel = (1 - dome) * clamp01(0.5 + (nx + ny) * 0.9) * 0.16 - (1 - dome) * 0.07;
    const u = px / size, w = py / size;
    const shade = tone[near] * (0.88 + 0.12 * dome) + bevel + (grit(u * 64, w * 64) - 0.5) * 0.09 + (wear(u * 16, w * 16) - 0.5) * 0.08;
    const o = (py * size + px) * 4;
    data[o] = Math.round(clamp01(shade * 0.78) * 255);
    data[o + 1] = Math.round(joint * 255);
    data[o + 2] = Math.round(id[near] * 255);
    data[o + 3] = 255;
  }
  return { data, size };
}

/**
 * A floor of flags laid in courses: rows of different heights run right across, the stones in a
 * row are of different lengths, and no upright joint carries on into the next row. The channels
 * are `paving`'s: R how light the stone is, G the joints (and a crack here and there), B a number
 * per stone. `span` is how many metres one copy covers; a joint is two centimetres whatever it is.
 */
export function flags(size = 1024, span = 6): Tile {
  const rand = rng(4177);
  // the courses, bottom to top, then stretched to fill the tile exactly
  const rows: { y0: number; y1: number; shift: number; ends: number[]; tone: number[]; id: number[]; chip: number[]; crack: number[] }[] = [];
  const fill = (least: number, most: number) => {
    const out: number[] = [];
    let sum = 0;
    while (sum < span - least * 0.5) { const d = least + rand() * (most - least); out.push(d); sum += d; }
    return out.map((d) => (d * span) / sum);
  };
  let y = 0;
  for (const h of fill(0.34, 0.6)) {
    const ends: number[] = [], tone: number[] = [], id: number[] = [], chip: number[] = [], crack: number[] = [];
    let x = 0;
    // a tall course takes longer stones
    for (const d of fill(h * 1.15, h * 2.5)) {
      x += d;
      ends.push(x);
      tone.push(0.8 + rand() * 0.32);
      id.push(rand());
      // one flag in six has lost a corner, one in nine is cracked across
      chip.push(rand() < 0.17 ? Math.floor(rand() * 4) : -1);
      crack.push(rand() < 0.11 ? rand() : -1);
    }
    rows.push({ y0: y, y1: y + h, shift: rand() * span, ends, tone, id, chip, crack });
    y += h;
  }
  // the tile's own edge falls in the middle of a course, so no bed joint is cut in two by it
  const lift = (rows[0].y1 - rows[0].y0) / 2;
  const wobble = periodic(24, 63), wobble2 = periodic(24, 64), grit = periodic(128, 65), wear = periodic(16, 66), stain = periodic(8, 67);
  const wrap = (v: number) => ((v % span) + span) % span;
  const data = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const u = (px + 0.5) / size, w = (py + 0.5) / size;
    // nothing is cut to a ruled line
    const xm = u * span + (wobble(u * 24, w * 24) - 0.5) * 0.022, ym = wrap(w * span + lift + (wobble2(u * 24, w * 24) - 0.5) * 0.022);
    let r = 0;
    while (r < rows.length - 1 && ym >= rows[r].y1) r++;
    const row = rows[r], xs = wrap(xm - row.shift);
    let k = 0;
    while (k < row.ends.length - 1 && xs >= row.ends[k]) k++;
    const x0 = k ? row.ends[k - 1] : 0, x1 = row.ends[k];
    const left = xs - x0, right = x1 - xs, below = ym - row.y0, above = row.y1 - ym;
    const dx = Math.min(left, right), dy = Math.min(below, above);
    // corners are knocked round, and a chipped one much more
    const corner = (left < right ? 0 : 1) + (below < above ? 0 : 2);
    const round = row.chip[k] === corner ? 0.085 + row.id[k] * 0.05 : 0.022;
    const edge = dx < round && dy < round ? round - Math.hypot(round - dx, round - dy) : Math.min(dx, dy);
    let joint = 1 - smooth(clamp01((edge - 0.004) / 0.011));
    const worn = smooth(clamp01(edge / 0.07));
    // lit from the upper left, as the fitted stones are
    const lit = dx < dy ? (left < right ? 1 : -1) : (below < above ? 1 : -1);
    let shade = row.tone[k] * (0.9 + 0.1 * worn) + (1 - worn) * (lit > 0 ? 0.07 : -0.09)
      + (grit(u * 128, w * 128) - 0.5) * 0.08 + (wear(u * 16, w * 16) - 0.5) * 0.1 + (stain(u * 8, w * 8) - 0.5) * 0.06;
    if (row.crack[k] >= 0) {
      // a crack runs across the short way, a little aslant and never straight
      const c = row.crack[k], at = x0 + (x1 - x0) * (0.3 + c * 0.4) + (below / (row.y1 - row.y0) - 0.5) * (c - 0.5) * 0.3 + (wobble(u * 24 + 7, w * 24 + 3) - 0.5) * 0.06;
      const off = Math.abs(xs - at);
      joint = Math.max(joint, 0.75 * (1 - smooth(clamp01((off - 0.002) / 0.007))));
      shade -= 0.05 * (1 - smooth(clamp01(off / 0.03))) * (xs < at ? 1 : -0.6);
    }
    const o = (py * size + px) * 4;
    data[o] = Math.round(clamp01(shade * 0.78) * 255);
    data[o + 1] = Math.round(joint * 255);
    data[o + 2] = Math.round(row.id[k] * 255);
    data[o + 3] = 255;
  }
  return { data, size };
}
