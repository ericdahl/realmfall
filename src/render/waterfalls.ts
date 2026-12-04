import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, type Geo, SITES, WATER_Y, WORLD_R, roadDist, sectorOf } from '../game/geo';
import { hash2 } from '../game/rng';
import { paint } from './doorways';
import { crag } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

/**
 * Waterfalls: where a mountain drops straight into a lake or the sea, meltwater comes down the
 * face in a white ribbon, breaks on the water in a fan of foam and sends up mist. In Hroth's home
 * ground, under the snow, it stands frozen instead: a curtain of blue ice, hung with icicles, silent.
 *
 * Nothing here is in the simulation. The plan follows from the shape of the land alone, so it
 * is the same on every visit; the water is one draw for every fall together, the mist another
 * and the rocks a third.
 */
export const FALLS = {
  /** how many at most, and how far apart their feet are */
  max: 10, apart: 140,
  /** the scan: grid step, how far inside the world's edge, how far from the water a lip may stand, and how steep the face must be */
  scan: 16, edge: 140, reach: [20, 32, 46, 60], slope: 0.55,
  /** the lip stands this high over the water; a fall drops at least `drop` and runs at most `run` over the ground */
  lip: [26, 60], drop: 16, run: 90,
  /** a step of the path, the share of steps that must be steep, and how steep that is */
  step: 1.5, steepShare: 0.6, steep: 0.45,
  /** the water's width half-way down, and how far it stands off the rock */
  width: [3.6, 5.6], lift: 0.3,
  /** mist motes a fall (the last `spray` of them hang on the face), how long one lives, and how far off the mist is drawn */
  motes: 14, spray: 4, mistLife: 4.5, seen: 1100,
  /** how far off a fall is heard */
  hear: 120,
  /** how far out from the frontier Hroth's falls freeze (where its snow line comes down, in `groundColor`) */
  frozen: 20,
  /** the icicles under each swelling of a frozen fall */
  icicles: 3,
  /** ice builds out sideways as it freezes: how much wider a frozen fall is than a running one */
  spread: 1.4,
};

/** The wind the mist leans with (the same the grass and the smoke lean with). */
const WIND = { x: 0.92, z: 0.38 };

export interface Waterfall {
  /** where it meets the water */
  x: number; z: number;
  /** the way it runs over the ground, lip to foot */
  dir: number;
  /** the line it takes down the drawn ground, lip first */
  path: { x: number; y: number; z: number }[];
  /** how far the lip stands over the water */
  drop: number;
  width: number;
  seed: number;
  /** standing ice, in Hroth: no foam, no mist, no sound */
  frozen: boolean;
}

type Avoid = { x: number; z: number; r?: number };

/** The line water takes from `(lx, lz)` down the drawn ground to the water, or null where it would pool or wander. */
function descend(geo: Geo, lx: number, lz: number): Waterfall['path'] | null {
  const gy = (x: number, z: number) => groundY(geo, x, z);
  const e = 1.5, step = FALLS.step;
  let x = lx, z = lz, y = gy(x, z), steepSteps = 0;
  const path = [{ x, y, z }];
  while (y > WATER_Y - 0.25) {
    if (path.length * step > FALLS.run) return null;
    const gx = (gy(x + e, z) - gy(x - e, z)) / (2 * e), gz = (gy(x, z + e) - gy(x, z - e)) / (2 * e), g = Math.hypot(gx, gz);
    // a ledge: the water would stand on it
    if (g < 0.08) return null;
    x -= (gx / g) * step; z -= (gz / g) * step;
    const ny = gy(x, z);
    if (ny > y + 0.05) return null;
    if ((y - ny) / step > FALLS.steep) steepSteps++;
    y = ny;
    path.push({ x, y, z });
  }
  if (steepSteps < (path.length - 1) * FALLS.steepShare) return null;
  // take the kinks out of it (the drawn ground is flat triangles, and the line turns at each edge)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < path.length - 1; i++) {
      path[i].x = path[i].x * 0.5 + (path[i - 1].x + path[i + 1].x) * 0.25;
      path[i].z = path[i].z * 0.5 + (path[i - 1].z + path[i + 1].z) * 0.25;
    }
  }
  for (const p of path) p.y = gy(p.x, p.z);
  return path;
}

/** Where the falls are: the steepest faces over open water, well apart, away from anything built. */
export function planWaterfalls(geo: Geo, avoid: Avoid[] = []): Waterfall[] {
  const cands: { x: number; z: number; a: number; score: number }[] = [];
  const R = WORLD_R - FALLS.edge;
  for (let x = -R; x <= R; x += FALLS.scan) {
    for (let z = -R; z <= R; z += FALLS.scan) {
      if (x * x + z * z > R * R || geo.height(x, z) > WATER_Y - 0.3) continue;
      let best = 0, at = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + hash2(x, z, geo.seed + 1401) * 0.7;
        for (const d of FALLS.reach) {
          const h = geo.height(x + Math.cos(a) * d, z + Math.sin(a) * d);
          if (h < FALLS.lip[0]) continue;
          const s = (h / d) * Math.min(h, 60);
          if (h / d > FALLS.slope && s > best) { best = s; at = a; }
        }
      }
      if (best > 0) cands.push({ x, z, a: at, score: best });
    }
  }
  cands.sort((p, q) => q.score - p.score || p.x - q.x || p.z - q.z);
  const clear = (x: number, z: number) => {
    if (roadDist(x, z) < 16) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + 30) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 10) + 6) return false;
    return true;
  };
  const out: Waterfall[] = [];
  for (const c of cands) {
    if (out.length >= FALLS.max) break;
    if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < FALLS.apart + 40)) continue;
    // the lip: the first ground of the wanted height, going up the face from the water
    const seed = 5000 + out.length * 71;
    const want = FALLS.lip[0] + hash2(c.x, c.z, geo.seed + 1402) * (FALLS.lip[1] - FALLS.lip[0]);
    let lx = 0, lz = 0, top = -Infinity;
    for (let d = 6; d <= 74; d += 2) {
      const px = c.x + Math.cos(c.a) * d, pz = c.z + Math.sin(c.a) * d, h = groundY(geo, px, pz);
      if (h > top) { top = h; lx = px; lz = pz; }
      if (h >= want) break;
    }
    if (top < FALLS.lip[0]) continue;
    const path = descend(geo, lx, lz);
    if (!path || path[0].y - WATER_Y < FALLS.drop) continue;
    // its foot: where the line crosses the water's level
    const n = path.length, a = path[n - 2], b = path[n - 1], t = (a.y - WATER_Y) / Math.max(0.001, a.y - b.y);
    const fx = a.x + (b.x - a.x) * t, fz = a.z + (b.z - a.z) * t;
    const dir = Math.atan2(fz - path[0].z, fx - path[0].x);
    // open water beyond, not a puddle
    if (geo.height(fx + Math.cos(dir) * 14, fz + Math.sin(dir) * 14) > WATER_Y - 0.4) continue;
    if (!clear(fx, fz) || !clear(path[0].x, path[0].z)) continue;
    if (out.some((o) => Math.hypot(o.x - fx, o.z - fz) < FALLS.apart)) continue;
    out.push({ x: fx, z: fz, dir, path, drop: path[0].y - WATER_Y, width: FALLS.width[0] + hash2(seed, 1, 1403) * (FALLS.width[1] - FALLS.width[0]), seed, frozen: sectorOf(fx, fz) === 2 && Math.hypot(fx, fz) > FRONTIER_R + FALLS.frozen });
  }
  return out;
}

/** Ground the trees and the reeds keep off: the line of each fall and the water at its foot. */
export function fallGlades(falls: Waterfall[]) {
  const out: { x: number; z: number; r: number }[] = [];
  for (const f of falls) {
    for (let i = 0; i < f.path.length; i += 4) out.push({ x: f.path[i].x, z: f.path[i].z, r: f.width + 3.5 });
    out.push({ x: f.x, z: f.z, r: f.width * 2.5 + 3 });
  }
  return out;
}

/** How wide the water (or the ice) is, `t` of the way from lip (0) to foot (1): a thread where it starts, spreading as it comes down. */
export const fallWidth = (f: Waterfall, t: number) => f.width * (0.45 + 1.0 * t) * (f.frozen ? FALLS.spread : 1);

/** How much of the mesh's width is water; the rest is the wet rock either side of it. */
const SHEET = 0.7;
const FAN = 16;

/**
 * Every fall's water as one mesh: a ribbon three corners wide down each path, and a fan of foam
 * on the lake at its foot (a frozen one has no fan). `aux` is the fall's own number (0..1, and 2
 * more if it is frozen), which part this is (0 ribbon, 1 fan),
 * how far down the fall it is (0..1) and the ribbon's width there in metres.
 */
export function fallsGeometry(geo: Geo, falls: Waterfall[]) {
  const pos: number[] = [], uv: number[] = [], aux: number[] = [], index: number[] = [];
  for (const f of falls) {
    const n = f.path.length, phase = hash2(f.seed, 2, 1404) + (f.frozen ? 2 : 0), base = pos.length / 3;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const p = f.path[i], a = f.path[Math.max(0, i - 1)], b = f.path[Math.min(n - 1, i + 1)];
      if (i > 0) run += Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / l, sz = (b.x - a.x) / l;
      const t = i / (n - 1), wide = fallWidth(f, t) / SHEET, half = wide / 2;
      for (let k = -1; k <= 1; k++) {
        const x = p.x + sx * half * k, z = p.z + sz * half * k;
        // the middle of the sheet stands off the rock; its edges run out into it
        pos.push(x, Math.max(groundY(geo, x, z), WATER_Y - 0.1) + (k === 0 ? FALLS.lift : 0.1), z);
        uv.push((k + 1) / 2, run);
        aux.push(phase, 0, t, wide);
      }
      if (i > 0) for (let k = 0; k < 2; k++) { const q = base + (i - 1) * 3 + k; index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
    if (f.frozen) continue;
    // the fan: foam driven out over the lake from where the water lands
    const reach = fallWidth(f, 1) * 2.4, cx = f.x + Math.cos(f.dir) * reach * 0.5, cz = f.z + Math.sin(f.dir) * reach * 0.5, c = pos.length / 3;
    pos.push(cx, WATER_Y + 0.06, cz); uv.push(0, 0); aux.push(phase, 1, 1, reach);
    for (let k = 0; k < FAN; k++) {
      const a = (k / FAN) * Math.PI * 2;
      pos.push(cx + Math.cos(a) * reach, WATER_Y + 0.06, cz + Math.sin(a) * reach); uv.push(Math.cos(a), Math.sin(a)); aux.push(phase, 1, 1, reach);
      index.push(c, c + 1 + ((k + 1) % FAN), c + 1 + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4));
  g.setIndex(index);
  return g;
}

/** The rocks of every fall as one shape: the ones in the lake that the water breaks on. */
export function fallRocks(geo: Geo, falls: Waterfall[]) {
  const list: THREE.BufferGeometry[] = [];
  for (const f of falls) {
    if (f.frozen) continue;
    const r = (k: number) => hash2(f.seed, k, 1405);
    const put = (g: THREE.BufferGeometry, x: number, z: number, y: number, k: number, tone: string, shade: number) =>
      list.push(paint(g.rotateY(r(k + 40) * 6.283), tone, shade).translate(x, y, z));
    // wet ones in the lake, where it lands
    for (let k = 0; k < 5; k++) {
      const size = 0.7 + r(k + 50) * 0.8, a = f.dir + (k - 2) * 0.8 + (r(k + 60) - 0.5) * 0.5, d = fallWidth(f, 1) * (0.8 + r(k + 70) * 0.9);
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      // (in the lake, not on the face beside it)
      if (groundY(geo, x, z) > WATER_Y + 0.2) continue;
      put(crag(size, f.seed + 9 + k, 0.6 + r(k + 80) * 0.2), x, z, Math.max(groundY(geo, x, z), WATER_Y - size * 0.7) - size * 0.1, k + 4, '#5b5f60', 0.8 + r(k + 90) * 0.3);
    }
  }
  return list.length ? mergeGeometries(list, false)! : new THREE.BufferGeometry();
}

const ICE = '#dcebf7';

/**
 * The ice of every frozen fall as one shape: swellings down the curtain where the water froze as it
 * ran, icicles under each where the face is steep enough to hang them, and a heap at the foot.
 */
export function fallIce(geo: Geo, falls: Waterfall[]) {
  const list: THREE.BufferGeometry[] = [];
  for (const f of falls) {
    if (!f.frozen) continue;
    const r = (k: number) => hash2(f.seed, k, 1407);
    const n = f.path.length;
    for (let i = Math.ceil(n * 0.12), k = 0; i < n - 1; i++, k += 30) {
      const p = f.path[i], q = f.path[i + 1], t = i / (n - 1);
      const run = Math.hypot(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / run, dz = (q.z - p.z) / run, len = Math.hypot(run, p.y - q.y);
      const wide = fallWidth(f, t), down = Math.atan2(p.y - q.y, run), turn = Math.PI / 2 - Math.atan2(dz, dx);
      // two long columns lying down the face side by side, out of step, each running into the next; heavier toward the foot
      let x = 0, y = 0, z = 0, sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < 2; c++) {
        const side = (c ? 1 : -1) * wide * (0.13 + r(k + c) * 0.1), mx = p.x + (q.x - p.x) * c * 0.5, mz = p.z + (q.z - p.z) * c * 0.5;
        x = mx - dz * side; z = mz + dx * side; y = groundY(geo, x, z);
        sx = wide * (0.2 + r(k + 2 + c) * 0.1); sy = 0.3 + r(k + 4 + c) * 0.3 + t * 0.35; sz = len * (0.75 + r(k + 6 + c) * 0.35);
        list.push(paint(crag(1, f.seed + 300 + k + c, 1, 1).scale(sx, sy, sz).rotateX(down).rotateY(turn), ICE, 0.93 + r(k + 8 + c) * 0.12).translate(x, y + 0.05, z));
      }
      // icicles from its lower lip, as long as the face under it lets them hang
      const lip = sz * 0.8, lx = x + dx * Math.cos(down) * lip, lz = z + dz * Math.cos(down) * lip, ly = y - Math.sin(down) * lip + sy * 0.45;
      for (let c = 0; c < FALLS.icicles; c++) {
        const off = ((c + 0.5) / FALLS.icicles - 0.5) * sx * 1.7 + (r(k + 15 + c) - 0.5) * 0.3;
        const ix = lx - dz * off, iz = lz + dx * off;
        const hang = Math.min(0.7 + r(k + 18 + c) * 1.8, ly - groundY(geo, ix, iz) + 0.15);
        if (hang < 0.4) continue;
        list.push(paint(new THREE.ConeGeometry(0.08 + hang * 0.05, hang, 4).rotateX(Math.PI).rotateY(r(k + 15 + c) * 3), '#eef6fc', 1).translate(ix, ly - hang / 2, iz));
      }
    }
    // the heap at its foot, where it froze into the lake
    for (let k = 0; k < 4; k++) {
      const size = fallWidth(f, 1) * (k === 0 ? 0.62 : 0.24 + r(k + 900) * 0.2), a = f.dir + (k === 0 ? 0 : (k - 2) * 0.9 + (r(k + 910) - 0.5) * 0.4), d = k === 0 ? size * 0.35 : fallWidth(f, 1) * (0.7 + r(k + 920) * 0.5);
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      list.push(paint(crag(size, f.seed + 700 + k, 0.4 + r(k + 930) * 0.15).rotateY(r(k + 940) * 6.283), ICE, 0.96 + r(k + 950) * 0.1).translate(x, Math.max(groundY(geo, x, z), WATER_Y) - size * 0.08, z));
    }
  }
  return list.length ? mergeGeometries(list, false)! : new THREE.BufferGeometry();
}

const f2 = (n: number) => n.toFixed(2);
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>';

export class Waterfalls {
  readonly group = new THREE.Group();
  readonly water: THREE.Mesh;
  readonly mist: THREE.Points;
  /** ice takes the light as snow does, and holds a little of it in its shadows */
  private iceMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0, flatShading: true, emissive: '#7fa9cc', emissiveIntensity: 0.4 });
  private u = { time: { value: 0 }, vh: { value: 800 }, light: { value: new THREE.Color(1, 1, 1) } };

  constructor(geo: Geo, readonly falls: Waterfall[]) {
    this.group.name = 'waterfalls';
    const shared = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u };
    this.water = new THREE.Mesh(fallsGeometry(geo, falls), new THREE.ShaderMaterial({
      uniforms: shared, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec4 aux; varying vec2 vUv; varying vec4 vAux; varying vec3 vSeen;
        void main() {
          vUv = uv; vAux = aux;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vSeen = mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform float time; uniform vec3 light; varying vec2 vUv; varying vec4 vAux; varying vec3 vSeen;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float s = fract(vAux.x) * 37.0, a;
          vec3 c;
          if (vAux.x > 1.5) {
            // frozen as it fell: long columns of ice, blue in their hollows and white on their backs, that do not move
            float across = abs(vUv.x * 2.0 - 1.0) / ${f2(SHEET)}, u = vUv.x * vAux.w;
            float columns = vnoise(vec2(u * 1.5 + s, vUv.y * 0.07));
            float flutes = vnoise(vec2(u * 4.5 + s * 2.0, vUv.y * 0.16));
            float rime = vnoise(vec2(u * 9.0 + s, vUv.y * 2.2));
            float ice = columns * 0.55 + flutes * 0.3 + rime * 0.15;
            // its sides end in a fringe of columns, some longer than others
            float sheet = 1.0 - smoothstep(0.62, 1.02, across + (columns - 0.5) * 0.7);
            c = mix(vec3(0.44, 0.64, 0.84), vec3(0.92, 0.97, 1.0), smoothstep(0.34, 0.74, ice));
            // dark seams between the columns
            c *= 0.84 + 0.16 * smoothstep(0.02, 0.2, abs(flutes - 0.5));
            vec3 look = vSeen / max(length(vSeen), 0.001);
            vec2 cell = floor(vec2(u * 7.0, vUv.y * 7.0));
            float pick = hash(cell + s);
            float glint = step(0.7, pick) * pow(fract(pick * 17.0 + look.x * 9.0 + look.y * 6.0 + look.z * 4.0), 24.0) * (1.0 - smoothstep(10.0, 60.0, length(vSeen)));
            c += glint * 0.6;
            a = sheet * (0.86 + 0.14 * ice) * smoothstep(0.0, 0.1, vAux.z);
          } else if (vAux.y < 0.5) {
            float across = abs(vUv.x * 2.0 - 1.0) / ${f2(SHEET)}, u = vUv.x * vAux.w;
            // long ropes of water sliding down, quicker threads over them, and a fine fizz on top
            float ropes = vnoise(vec2(u * 1.2 + s, vUv.y * 0.2 - time * 1.4));
            float threads = vnoise(vec2(u * 3.0 + s * 2.0, vUv.y * 0.55 - time * 2.5));
            float fizz = vnoise(vec2(u * 7.0 + s, vUv.y * 1.5 - time * 4.0));
            float white = ropes * 0.5 + threads * 0.32 + fizz * 0.18;
            // at its sides the sheet breaks into threads
            float sheet = 1.0 - smoothstep(0.5, 1.0, across + (white - 0.5) * 0.8);
            float body = smoothstep(0.26, 0.6, white);
            // glassy where it runs thin, white where it tumbles; whiter the further it has fallen
            c = mix(vec3(0.5, 0.66, 0.78), vec3(0.95, 0.98, 1.0), clamp(body + smoothstep(0.55, 1.0, vAux.z) * 0.45, 0.0, 1.0));
            float wash = sheet * (0.62 + 0.38 * body);
            // the rock either side of it is wet and dark
            float stain = (1.0 - smoothstep(0.75, 1.0 / ${f2(SHEET)}, across + (ropes - 0.5) * 0.3)) * 0.42;
            c = mix(vec3(0.07, 0.085, 0.1), c, wash / max(wash + stain * (1.0 - wash), 0.001));
            // it seeps out of the face before it runs
            a = max(wash, stain) * smoothstep(0.0, 0.12, vAux.z);
          } else {
            float r = length(vUv), ang = atan(vUv.y, vUv.x);
            float churn = vnoise(vec2(ang * 2.5 + s, r * 5.0 - time * 1.2));
            // rings driven out from where it lands, torn by the churn
            float rings = 0.5 + 0.5 * sin(r * 15.0 - time * 3.2 + churn * 4.0);
            a = (1.0 - smoothstep(0.2, 1.0, r + (churn - 0.5) * 0.5)) * (0.5 + 0.5 * rings) * 0.9;
            c = vec3(0.93, 0.97, 1.0);
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(c * light * 0.95, a);
          ${OUT}
        }`,
    }));
    this.water.name = 'waterfall water';
    this.water.frustumCulled = false;
    this.water.renderOrder = 1;

    // mist: most of it off the lake at the foot, a little hanging on the face where the water strikes a ledge
    const running = falls.filter((f) => !f.frozen);
    const n = running.length * FALLS.motes, pos = new Float32Array(n * 3), mote = new Float32Array(n * 4), drift = new Float32Array(n * 2);
    running.forEach((f, i) => {
      for (let k = 0; k < FALLS.motes; k++) {
        const j = i * FALLS.motes + k, r = (q: number) => hash2(f.seed + k, q, 1406);
        const onFace = k >= FALLS.motes - FALLS.spray;
        if (onFace) {
          const p = f.path[Math.floor((0.4 + r(1) * 0.5) * (f.path.length - 1))];
          pos.set([p.x, p.y + 0.6, p.z], j * 3);
        } else {
          const side = (r(1) - 0.5) * fallWidth(f, 1) * 1.3, out = r(2) * 2.5;
          pos.set([f.x - Math.sin(f.dir) * side + Math.cos(f.dir) * out, WATER_Y + 0.3, f.z + Math.cos(f.dir) * side + Math.sin(f.dir) * out], j * 3);
        }
        mote.set([r(3), onFace ? 0.25 : 0.6 + r(4) * 0.6, r(5), onFace ? 0.55 : 1], j * 4);
        drift.set([Math.cos(f.dir), Math.sin(f.dir)], j * 2);
      }
    });
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    mg.setAttribute('mote', new THREE.BufferAttribute(mote, 4));
    mg.setAttribute('drift', new THREE.BufferAttribute(drift, 2));
    this.mist = new THREE.Points(mg, new THREE.ShaderMaterial({
      uniforms: shared, fog: true, transparent: true, depthWrite: false,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec4 mote; attribute vec2 drift; uniform float time; uniform float vh; varying float vA;
        void main() {
          float age = fract(time / ${f2(FALLS.mistLife)} + mote.x);
          vec3 p = position;
          // thrown up off the water, then carried out over the lake and away on the wind
          p.y += 8.0 * mote.y * age * (1.4 - 0.4 * age);
          p.xz += drift * 5.0 * age * mote.w + vec2(${f2(WIND.x)}, ${f2(WIND.z)}) * 5.0 * age * age;
          p.xz += vec2(sin(time * 0.7 + mote.z * 40.0), cos(time * 0.6 + mote.z * 31.0)) * 0.7 * age;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float far = -mvPosition.z;
          float size = (3.5 + 8.0 * age) * (0.75 + 0.5 * mote.z) * mote.w;
          gl_PointSize = min(size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, far), vh * 0.3);
          vA = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.4, 1.0, age)) * 0.3
            * (1.0 - smoothstep(${f2(FALLS.seen - 200)}, ${f2(FALLS.seen)}, far)) * smoothstep(4.0, 16.0, far);
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform vec3 light; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.1, 1.0, d)) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * light, a);
          ${OUT}
        }`,
    }));
    this.mist.name = 'waterfall mist';
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 2;

    const rocks = new THREE.Mesh(fallRocks(geo, falls), surfaceMaterial('stone', '#ffffff', true));
    rocks.name = 'waterfall rocks';
    rocks.castShadow = rocks.receiveShadow = true;
    const ice = new THREE.Mesh(fallIce(geo, falls), this.iceMaterial);
    ice.name = 'waterfall ice';
    ice.castShadow = ice.receiveShadow = true;
    ice.visible = falls.some((f) => f.frozen);
    this.group.add(rocks, ice, this.water, this.mist);
    this.group.visible = falls.length > 0;
  }

  /** How near the nearest running fall is to `(x, z)`: 1 at its foot, 0 from `FALLS.hear` away. For the sound of it (ice makes none). */
  near(x: number, z: number) {
    let best = Infinity;
    for (const f of this.falls) if (!f.frozen) best = Math.min(best, Math.hypot(f.x - x, f.z - z));
    return Math.max(0, 1 - best / FALLS.hear);
  }

  update(time: number, viewHeight: number, light: THREE.Color, underground: boolean) {
    this.group.visible = !underground && this.falls.length > 0;
    if (!this.group.visible) return;
    this.u.time.value = time;
    this.u.vh.value = viewHeight;
    // white water keeps little of the light's colour: under the moon it is pale, not blue
    const grey = Math.max(light.r, light.g, light.b);
    this.iceMaterial.emissiveIntensity = 0.4 * grey;
    this.u.light.value.setRGB(light.r + (grey - light.r) * 0.6, light.g + (grey - light.g) * 0.6, light.b + (grey - light.b) * 0.6);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
  }
}
