/**
 * The roads, drawn as strips that lie on the ground: two worn wheel ruts in
 * packed earth, a broken grassy middle, and dusty shoulders that thin out into the grass. The
 * terrain's vertices are six metres apart, too coarse for ruts, so the detail lives in a texture
 * on this strip, sampled every couple of metres along a smoothed line through the road's points.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROADS, SITES, type Geo, type Site } from '../game/geo';
import { groundY } from './terrain';

/** Metres across the strip, and metres of road one copy of the texture covers. */
const WIDTH = 7.2, TILE = 9;

let tex: THREE.Texture | null = null;
/** The road's surface, across (u) and along (v); alpha thins the shoulders into the grass. */
function roadTexture(): THREE.Texture {
  if (tex) return tex;
  const W = 128, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  let seed = 4242;
  const rand = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  // tileable value noise along v
  const lattice = (n: number) => Array.from({ length: n }, () => rand());
  const L1 = lattice(16), L2 = lattice(32), L3 = lattice(8);
  const noise = (L: number[], t: number) => {
    const n = L.length, x = t * n, i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
    return L[((i % n) + n) % n] * (1 - s) + L[(((i + 1) % n) + n) % n] * s;
  };
  const px = (x: number, y: number, r: number, gg: number, b: number, a: number) => {
    const i = ((((y % H) + H) % H) * W + Math.max(0, Math.min(W - 1, x))) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = a;
  };
  for (let y = 0; y < H; y++) {
    const v = y / H;
    // the ruts wander a little as they run
    const wob = (noise(L3, v) - 0.5) * 0.05;
    const edge = 0.08 + noise(L1, v) * 0.07; // where the shoulder gives way to grass
    for (let x = 0; x < W; x++) {
      const u = x / W, grain = rand();
      // packed earth, a little lighter and dustier toward the shoulders
      const side = Math.abs(u - 0.5) * 2;
      let r = 150 + grain * 22 + side * 14, gg = 128 + grain * 18 + side * 12, b = 96 + grain * 14 + side * 8;
      // two wheel ruts: darker, compacted, about 0.45 m wide, 2.1 m apart
      for (const c0 of [0.5 - 0.145, 0.5 + 0.145]) {
        const d = Math.abs(u - (c0 + wob)) / 0.032;
        if (d < 1) { const k = (1 - d * d) * (0.75 + 0.25 * noise(L2, v + c0)); r -= 46 * k; gg -= 40 * k; b -= 30 * k; }
      }
      // a broken strip of grass up the middle, where no wheel goes
      const mid = Math.abs(u - 0.5 - wob);
      const tuft = noise(L2, v * 1.7 + 0.31) * 0.6 + grain * 0.4;
      if (mid < 0.075 && tuft > 0.5) { const k = Math.min(1, (tuft - 0.5) * 4) * (1 - mid / 0.075); r += (112 - r) * k; gg += (146 - gg) * k; b += (70 - b) * k; }
      // the shoulders: grass tufts creeping in, then fading out to the meadow
      let a = 255;
      const out = Math.min(u, 1 - u);
      if (out < edge) a = 255 * Math.pow(out / edge, 1.4) * (0.6 + 0.4 * grain);
      if (out < edge * 1.6 && grain > 0.82) { r = 108; gg = 142; b = 66; }
      px(x, y, r, gg, b, a);
    }
  }
  // pebbles scattered on the packed earth
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(W * (0.18 + rand() * 0.64)), y = Math.floor(rand() * H), s = rand() < 0.3 ? 2 : 1, sh = 150 + rand() * 60;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) px(x + dx, y + dy, sh, sh * 0.93, sh * 0.82, 255);
  }
  g.putImageData(img, 0, 0);
  tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** How far from the middle of a place the worn strip begins, and where it is at full strength. */
const FADE: Record<Site['kind'], [number, number]> = { town: [14, 26], gate: [10, 20], keep: [31, 43] };
/** A road is laid in pieces about this long, each fitted to the ground under it. */
const PIECE = 90;

/**
 * Every road, as strips lying on the ground: the town roads at full width, the war roads from
 * each gate to its keeps and on to Highcrown a little narrower and coarser.
 */
export function buildRoads(geo: Geo): THREE.Group | null {
  if (typeof document === 'undefined') return null;
  const group = new THREE.Group();
  group.name = 'roads';
  const pieces: THREE.BufferGeometry[] = [];
  const siteAt = (p: { x: number; z: number }) => SITES.find((s) => s.x === p.x && s.z === p.z) ?? SITES.find((s) => s.id === 'keepC')!;
  for (const road of ROADS) {
    const from = siteAt(road[0]), to = siteAt(road[road.length - 1]);
    const home = from.kind === 'town';
    const width = home ? WIDTH : WIDTH * 0.86, ACROSS = home ? 12 : 8, stride = home ? 2 : 2.6;
    // follow the painted road's straight legs, rounding each bend over a short stretch either side
    const curve = new THREE.CurvePath<THREE.Vector3>();
    const V = (p: { x: number; z: number }) => new THREE.Vector3(p.x, 0, p.z);
    let start = V(road[0]);
    for (let k = 1; k < road.length; k++) {
      const corner = V(road[k]);
      if (k === road.length - 1) { curve.add(new THREE.LineCurve3(start, corner)); break; }
      const next = V(road[k + 1]);
      const r = Math.min(14, corner.distanceTo(start) / 3, corner.distanceTo(next) / 3);
      const into = corner.clone().addScaledVector(start.clone().sub(corner).normalize(), r);
      const outOf = corner.clone().addScaledVector(next.clone().sub(corner).normalize(), r);
      curve.add(new THREE.LineCurve3(start, into));
      curve.add(new THREE.QuadraticBezierCurve3(into, corner, outOf));
      start = outOf;
    }
    const length = curve.getLength();
    const [in0, in1] = FADE[from.kind], [out0, out1] = FADE[to.kind];
    // nothing is drawn where the strip would be clear as glass
    const first = Math.floor(in0 / stride), last = Math.ceil((length - out0) / stride);
    const perPiece = Math.round(PIECE / stride);
    for (let i0 = first; i0 < last; i0 += perPiece) {
      const i1 = Math.min(last, i0 + perPiece);
      const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
      for (let i = i0; i <= i1; i++) {
        const along = Math.min(length, i * stride), t = along / length;
        const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
        const nx = -tan.z, nz = tan.x;
        // fade in out of one place's own ground and into the next's
        const fade = Math.min(1, Math.max(0, (along - in0) / (in1 - in0)), Math.max(0, (length - along - out0) / (out1 - out0)));
        for (let j = 0; j <= ACROSS; j++) {
          const s = j / ACROSS - 0.5;
          const x = p.x + nx * s * width, z = p.z + nz * s * width;
          pos.push(x, groundY(geo, x, z) + 0.06, z);
          uv.push(j / ACROSS, along / TILE);
          col.push(1, 1, 1, fade);
        }
      }
      for (let i = 0; i < i1 - i0; i++)
        for (let j = 0; j < ACROSS; j++) {
          const q = i * (ACROSS + 1) + j;
          idx.push(q, q + 1, q + ACROSS + 1, q + 1, q + ACROSS + 2, q + ACROSS + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setIndex(idx);
      g.computeVertexNormals();
      // keep the normals facing up whichever way the strip was wound
      const n = g.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      pieces.push(g);
    }
  }
  if (!pieces.length) return null;
  const m = new THREE.MeshLambertMaterial({
    map: roadTexture(), vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
    // (a strip lies flat and is seen from one side or the other, never through itself)
    forceSinglePass: true,
  });
  // Every road is one mesh: fifty stretches drawn one by one, front and back, were a tenth of a
  // frame's draws for a hundredth of its triangles.
  const mesh = new THREE.Mesh(mergeGeometries(pieces), m);
  for (const g of pieces) g.dispose();
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'road';
  group.add(mesh);
  return group;
}
