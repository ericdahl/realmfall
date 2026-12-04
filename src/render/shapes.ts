import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../game/rng';

/** Shapes the buildings and their furniture are put together from. All carry positions and normals only. */

/** A triangular prism: a gable end `w` wide and `h` high, `d` deep. */
export function gable(w: number, d: number, h: number) {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0);
  sh.lineTo(w / 2, 0);
  sh.lineTo(0, h);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

/**
 * A pitched roof as two slabs meeting at the ridge, `w` wide over the eaves and `d` long, rising
 * `h`: open underneath, so the gable wall shows under its overhang instead of being buried in it.
 */
export function pitched(w: number, d: number, h: number, thick = 0.2) {
  const slope = Math.atan2(h, w / 2), rafter = Math.hypot(h, w / 2);
  const slabs = [-1, 1].map((s) => {
    const g = new THREE.BoxGeometry(rafter + thick * 0.5, thick, d).toNonIndexed();
    g.rotateZ(-s * slope);
    // the slab's underside runs from eave to ridge; its top stands proud by its thickness
    return g.translate(s * (w / 4) + s * Math.sin(slope) * thick / 2, h / 2 + Math.cos(slope) * thick / 2, 0);
  });
  return mergeGeometries(slabs, false)!;
}

export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/**
 * A profile of `[radius, height]` points turned round the upright axis. Running up the outside,
 * over a rim and down the inside gives a bowl whose every face looks the right way.
 */
export const lathe = (profile: number[][], sides: number) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);

const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), REF = new THREE.Vector3();

/** A round rod following a path, as thick at each point as `radii` says: a bough, a rope, a stream of water. */
export function sweep(path: THREE.Vector3[], radii: number | number[], sides = 5): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  REF.set(0, 0, 1);
  for (let i = 0; i < path.length; i++) {
    T.copy(path[Math.min(i + 1, path.length - 1)]).sub(path[Math.max(i - 1, 0)]).normalize();
    // carry the last ring's bearing along the path, so the rod doesn't twist
    N.copy(REF).addScaledVector(T, -REF.dot(T));
    if (N.lengthSq() < 1e-4) N.set(1, 0, 0).addScaledVector(T, -T.x);
    N.normalize();
    B.crossVectors(T, N);
    REF.copy(N);
    const r = typeof radii === 'number' ? radii : radii[Math.min(i, radii.length - 1)];
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      ring.push(path[i].clone().addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r));
    }
    rings.push(ring);
  }
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    tri(rings[i][j], rings[i][k], rings[i + 1][j]);
    tri(rings[i][k], rings[i + 1][k], rings[i + 1][j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Knock a shape out of true, as weather and a mason's hammer do: every corner moves up to `amount`,
 * and corners that sat together still do.
 */
export function rough<G extends THREE.BufferGeometry>(g: G, amount: number, seed: number): G {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const kx = Math.round(p.getX(i) * 40), ky = Math.round(p.getY(i) * 40), kz = Math.round(p.getZ(i) * 40);
    const k = kx + kz * 131;
    p.setXYZ(i,
      p.getX(i) + (hash2(k, ky, seed) - 0.5) * 2 * amount,
      p.getY(i) + (hash2(k, ky, seed + 1) - 0.5) * amount,
      p.getZ(i) + (hash2(k, ky, seed + 2) - 0.5) * 2 * amount);
  }
  g.computeVertexNormals();
  return g;
}

const cv = new THREE.Vector3(), cn = new THREE.Vector3();
/**
 * A stone that looks broken, not turned: a ball fine enough for its size with a few faces
 * cleaved flat, as frost splits rock, then squashed and knocked about. It sits about its own
 * middle; corners that sat together still do. A stone under 1.1 m across the half is a coarser ball.
 */
export function crag(r: number, seed: number, squash = 0.75, detail = r >= 1.1 ? 2 : 1) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position;
  const cuts = 3 + Math.floor(hash2(seed, 1, 611) * 3);
  for (let c = 0; c < cuts; c++) {
    // mostly on the sides and the top: a stone is not cleaved from underneath
    cn.set(hash2(seed, c, 612) * 2 - 1, hash2(seed, c, 613) * 1.2 - 0.25, hash2(seed, c, 614) * 2 - 1).normalize();
    const at = r * (0.6 + 0.28 * hash2(seed, c, 615));
    for (let i = 0; i < p.count; i++) {
      const over = cv.fromBufferAttribute(p, i).dot(cn) - at;
      if (over > 0) p.setXYZ(i, cv.x - cn.x * over, cv.y - cn.y * over, cv.z - cn.z * over);
    }
  }
  g.scale(1, squash, 1);
  return rough(g, r * 0.07, seed);
}

/** Draw a standing shape in toward its top: `by` of its width gone at `height`, the curve set by `power`. */
export function taper<G extends THREE.BufferGeometry>(g: G, height: number, by: number, power = 1.5): G {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = 1 - by * Math.pow(Math.max(0, Math.min(1, p.getY(i) / height)), power);
    p.setX(i, p.getX(i) * f);
    p.setZ(i, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}
