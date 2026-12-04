import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LUMP_CLEFT, lump } from '../src/render/doorways';
import { crag } from '../src/render/shapes';

const tris = (g: THREE.BufferGeometry) => g.attributes.position.count / 3;
/** How many corners sit at each place: a closed stone shares every one of them. */
function sharing(g: THREE.BufferGeometry) {
  const p = g.attributes.position, at = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; at.set(k, (at.get(k) ?? 0) + 1); }
  return [...at.values()];
}
/** The share of a stone's skin that lies in its largest flat face. */
function flattest(g: THREE.BufferGeometry) {
  const p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const faces = new Map<string, number>();
  let all = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.copy(b).sub(a).cross(c.sub(a));
    const area = n.length() / 2;
    if (area < 1e-9) continue;
    n.normalize();
    const k = `${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)}`;
    faces.set(k, (faces.get(k) ?? 0) + area);
    all += area;
  }
  return Math.max(...faces.values()) / all;
}

describe('cleaved stone', () => {
  it('is closed: no corner stands alone after cleaving and roughening', () => {
    for (const seed of [1, 7, 42, 311]) for (const r of [0.5, 1.2, 2]) {
      for (const n of sharing(crag(r, seed))) expect(n).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps within its size and is the same stone for the same seed', () => {
    for (const seed of [3, 19, 88]) {
      const g = crag(1.5, seed, 0.8), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getY(i), p.getZ(i))).toBeLessThan(1.5 * 1.15);
      expect(Array.from(crag(1.5, seed, 0.8).attributes.position.array)).toEqual(Array.from(p.array));
      expect(Array.from(crag(1.5, seed + 1, 0.8).attributes.position.array)).not.toEqual(Array.from(p.array));
    }
  });

  it('has broad flat faces where a ball has none', () => {
    const ball = new THREE.IcosahedronGeometry(1.5, 2);
    let broad = 0;
    for (let seed = 0; seed < 20; seed++) broad += flattest(crag(1.5, seed));
    expect(broad / 20).toBeGreaterThan(flattest(ball) * 2.5);
  });

  it('costs by size: a great boulder 180 triangles, a stone 80, a pebble 20', () => {
    expect(tris(crag(1.5, 5))).toBe(180);
    expect(tris(crag(0.6, 5))).toBe(80);
    expect(tris(lump(LUMP_CLEFT, 5))).toBe(80);
    expect(tris(lump(LUMP_CLEFT - 0.05, 5))).toBe(20);
    // a low heap of ash has no faces to show
    expect(tris(lump(0.8, 5, 0.16))).toBe(20);
    // and a loose stone still sits on the ground
    const g = lump(0.8, 5); g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeGreaterThan(-0.35);
    expect(g.boundingBox!.min.y).toBeLessThan(0.25);
  });
});
