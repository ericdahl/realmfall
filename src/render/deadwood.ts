import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Geo, SITES, WORLD_R, roadDist } from '../game/geo';
import { Rng, hash2 } from '../game/rng';
import { woodAt } from './woods';

/**
 * What a wood leaves lying: fallen trunks and the stumps they broke from. Bark all round, pale
 * heartwood where it snapped, moss along the top. They take the trees' furrowed bark texture and
 * tint it by vertex, as the trunks do.
 */
export type Deadwood = 'log' | 'log2' | 'stump';

const BARK = new THREE.Color('#7d5a40'), HEART = new THREE.Color('#d9b98a'), MOSS = new THREE.Color('#5c8a32');

function tinted(g: THREE.BufferGeometry, tint: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void) {
  g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    tint(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i), c);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A length of trunk lying along x on the ground, with its ends showing. */
function trunk(length: number, thick: number, thin: number, sides = 9) {
  const g = new THREE.CylinderGeometry(thin, thick, length, sides, 5, false);
  // bark runs the length of it, twice round
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * length * 0.45);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function log(rng: Rng, length: number, thick: number): THREE.BufferGeometry {
  const thin = thick * rng.range(0.72, 0.86);
  const parts = [trunk(length, thick, thin)];
  // the stubs of limbs that broke off as it fell
  for (let i = 0; i < 3; i++) {
    const at = rng.range(-0.3, 0.38) * length, r = thick * rng.range(0.22, 0.34), l = rng.range(0.35, 0.9);
    const stub = new THREE.CylinderGeometry(r * 0.7, r, l * 1.4, 6, 1, false);
    stub.translate(0, l * 0.7, 0);
    stub.rotateZ(rng.range(-0.5, 0.5));
    stub.rotateX(rng.range(-1.3, 1.3));
    stub.translate(at, 0, 0);
    parts.push(stub);
  }
  const g = mergeGeometries(parts)!;
  // it sags into the ground along its length, and sits a third sunk
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + Math.sin(pos.getX(i) * 1.3 + length) * 0.05);
  g.translate(0, thick * 0.55, 0);
  const half = length / 2;
  return tinted(g, (p, n, c) => {
    const end = Math.abs(n.x) > 0.9 && Math.abs(Math.abs(p.x) - half) < 0.02;
    if (end) { c.copy(HEART).multiplyScalar(0.75 + 0.5 * Math.hypot(p.y - thick * 0.55, p.z) / thick); return; }
    c.copy(BARK).multiplyScalar(0.8 + 0.3 * hash2(Math.round(p.x * 3), Math.round(p.z * 7), 5));
    // moss keeps to the top, in patches
    const moss = THREE.MathUtils.smoothstep(n.y, 0.25, 0.8) * THREE.MathUtils.smoothstep(hash2(Math.round(p.x * 1.6), 3, 9), 0.25, 0.6);
    c.lerp(MOSS, moss * 0.85);
    // and the underside is damp and dark
    c.multiplyScalar(0.72 + 0.28 * THREE.MathUtils.smoothstep(n.y, -0.6, 0.3));
  });
}

function stump(rng: Rng): THREE.BufferGeometry {
  const r = rng.range(0.6, 0.72), h = rng.range(0.6, 0.95);
  // flares into its roots at the foot
  const profile = [[r * 1.75, -0.3], [r * 1.5, 0.02], [r * 1.12, 0.2], [r, h * 0.6], [r * 0.95, h]].map(([x, y]) => new THREE.Vector2(x, y));
  const side = new THREE.LatheGeometry(profile, 10);
  const uv = side.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 0.6);
  const top = new THREE.CircleGeometry(r * 0.95, 10);
  top.rotateX(-Math.PI / 2);
  top.translate(0, h, 0);
  const g = mergeGeometries([side, top])!;
  // the roots are not a perfect circle
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const root = 1 + 0.22 * Math.sin(a * 5 + r * 9) * (1 - THREE.MathUtils.smoothstep(y, -0.1, 0.3));
    pos.setXYZ(i, x * root, y, z * root);
  }
  return tinted(g, (p, n, c) => {
    if (n.y > 0.85 && p.y > h - 0.15) {
      // rings: darker toward the bark
      const k = Math.hypot(p.x, p.z) / r;
      c.copy(HEART).multiplyScalar(0.95 - 0.35 * k);
      return;
    }
    c.copy(BARK).multiplyScalar(0.75 + 0.3 * hash2(Math.round(Math.atan2(p.z, p.x) * 4), Math.round(p.y * 5), 6));
    c.lerp(MOSS, (1 - THREE.MathUtils.smoothstep(p.y, 0.0, 0.4)) * 0.6 * THREE.MathUtils.smoothstep(hash2(Math.round(Math.atan2(p.z, p.x) * 2), 1, 7), 0.2, 0.7));
  });
}

export function deadwoodModels(): Record<Deadwood, THREE.BufferGeometry> {
  const rng = new Rng(4711);
  return { log: log(rng, 6.8, 0.55), log2: log(rng, 4.4, 0.42), stump: stump(rng) };
}

export interface Fallen { kind: Deadwood; x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color }

/**
 * Where the dead wood lies: only where the trees stand thick, off the roads and out of the towns.
 * It has dice of its own, so no living tree moves to make room.
 */
export function plantDeadwood(geo: Geo): Fallen[] {
  const rng = new Rng(geo.seed * 31 + 11);
  const out: Fallen[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3();
  const step = 15;
  for (let x = -WORLD_R; x < WORLD_R; x += step) {
    for (let z = -WORLD_R; z < WORLD_R; z += step) {
      const px = x + rng.range(0, step), pz = z + rng.range(0, step), roll = rng.next(), turn = rng.range(0, Math.PI * 2), size = rng.range(0.8, 1.25), l = rng.range(0.82, 1.08);
      if (Math.hypot(px, pz) > WORLD_R) continue;
      const h = geo.height(px, pz);
      if (h < 1.6 || h > 34) continue;
      const wood = woodAt(geo, px, pz);
      if (roll > wood * 0.2) continue;
      const dx = (geo.height(px + 2, pz) - geo.height(px - 2, pz)) / 4, dz = (geo.height(px, pz + 2) - geo.height(px, pz - 2)) / 4;
      if (Math.hypot(dx, dz) > 0.4 || roadDist(px, pz) < 8) continue;
      if (SITES.some((st) => Math.hypot(px - st.x, pz - st.z) < st.flat + 8)) continue;
      const pick = hash2(Math.round(px * 8), Math.round(pz * 8), 77);
      const kind: Deadwood = pick < 0.34 ? 'stump' : pick < 0.72 ? 'log' : 'log2';
      // a log lies along the slope it fell on; a stump stands
      q.setFromAxisAngle(up, turn);
      if (kind !== 'stump') q.premultiply(tilt.setFromUnitVectors(up, normal.set(-dx, 1, -dz).normalize()));
      p.set(px, h - (kind === 'stump' ? 0.05 : 0.08), pz);
      out.push({ kind, x: px, z: pz, matrix: m.compose(p, q, s.set(size, size, size)).clone(), colour: new THREE.Color(l, l, l) });
    }
  }
  return out;
}
