import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ATLAS_COLS, ATLAS_ROWS, CELL, LEAF_CUT, barkImage, cellUV, leafAtlas } from '../src/render/leafTex';
import { Forest, NEAR_TREES, plantProps } from '../src/render/props';
import { treeModels } from '../src/render/trees';

const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** Share of one atlas cell that passes the leaf cut, at one mip level. */
function leafShare(level: { data: Uint8Array; width: number; height: number }, cell: number) {
  const size = level.width / ATLAS_COLS;
  const ox = (cell % ATLAS_COLS) * size, oy = Math.floor(cell / ATLAS_COLS) * size;
  let n = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (level.data[((oy + y) * level.width + ox + x) * 4 + 3] >= LEAF_CUT * 255) n++;
  return n / (size * size);
}

it('leaf sprays keep their leaves in every smaller mip, so far crowns stay full', () => {
  const mips = leafAtlas();
  expect(mips[0].width / mips[0].height).toBe(ATLAS_COLS / ATLAS_ROWS);
  expect(mips[mips.length - 1]).toMatchObject({ width: 1, height: 1 });
  for (let i = 1; i < mips.length; i++) expect(mips[i].width).toBe(Math.max(1, mips[i - 1].width >> 1));
  for (let cell = 0; cell < ATLAS_COLS * ATLAS_ROWS; cell++) {
    const full = leafShare(mips[0], cell);
    // every spray is mostly leaf with sky between, and none fills its card to the edge but the solid one
    expect(full).toBeGreaterThan(0.25);
    for (const level of [2, 4]) expect(Math.abs(leafShare(mips[level], cell) - full)).toBeLessThan(0.06);
  }
});

it('bark tiles without a seam', () => {
  for (const kind of ['furrow', 'birch'] as const) {
    const b = barkImage(kind);
    let jump = 0, step = 0;
    for (let y = 0; y < b.height; y++) {
      jump += Math.abs(b.data[(y * b.width) * 4] - b.data[(y * b.width + b.width - 1) * 4]);
      step += Math.abs(b.data[(y * b.width + 20) * 4] - b.data[(y * b.width + 21) * 4]);
    }
    // the wrap from the last column to the first is no rougher than any other neighbouring pair
    expect(jump).toBeLessThan(step * 3 + b.height * 12);
  }
});

it('every tree has limbs and leaves up close and a cheap shape for the distance', () => {
  const models = treeModels();
  const kinds = Object.keys(models) as (keyof typeof models)[];
  expect(kinds.length).toBeGreaterThanOrEqual(15);
  for (const kind of kinds) {
    const m = models[kind];
    const near = triangles(m.bark) + triangles(m.leaves), far = triangles(m.far);
    expect(triangles(m.leaves), kind).toBeGreaterThan(20);
    if (!kind.startsWith('bush')) expect(triangles(m.bark), kind).toBeGreaterThan(40);
    expect(near, kind).toBeLessThan(1400);
    expect(far, kind).toBeLessThan(260);
    // the two shapes stand in for each other, so they are the same height, near enough
    m.leaves.computeBoundingBox();
    m.far.computeBoundingBox();
    const hn = m.leaves.boundingBox!.max.y, hf = m.far.boundingBox!.max.y;
    expect(Math.abs(hn - hf) / hn, kind).toBeLessThan(0.2);
    // the far shape wears the leaves' material, so it carries the same attributes
    for (const name of ['normal', 'color', 'uv']) expect(m.far.getAttribute(name), `${kind} ${name}`).toBeTruthy();
    for (const g of [m.bark, m.leaves, m.far]) {
      const p = g.attributes.position.array as Float32Array;
      expect(p.every(Number.isFinite), kind).toBe(true);
    }
  }
  // a far broadleaf or bush keeps sprays of leaves: some of its faces are cut from a leaf cell, not the solid one
  const solid = cellUV(CELL.solid, 0.1);
  const leafy = (g: THREE.BufferGeometry) => {
    const uv = g.getAttribute('uv');
    let n = 0;
    const u = [Math.min(solid.u0, solid.u1) - 0.01, Math.max(solid.u0, solid.u1) + 0.01], v = [Math.min(solid.v0, solid.v1) - 0.01, Math.max(solid.v0, solid.v1) + 0.01];
    for (let i = 0; i < uv.count; i++) if (uv.getX(i) < u[0] || uv.getX(i) > u[1] || uv.getY(i) < v[0] || uv.getY(i) > v[1]) n++;
    return n / 4;
  };
  for (const kind of kinds) {
    const sprays = leafy(models[kind].far);
    if (kind.includes('ine')) expect(sprays, kind).toBe(0);
    else expect(sprays, kind).toBeGreaterThanOrEqual(12);
  }
  // several shapes of each kind, not one tree stamped across the wood
  const outline = (k: keyof typeof models) => { models[k].leaves.computeBoundingBox(); return models[k].leaves.boundingBox!.max.toArray().map((v) => v.toFixed(2)).join(); };
  expect(new Set(['oak', 'oak2', 'oak3'].map((k) => outline(k as 'oak'))).size).toBe(3);
});

it('trees stand where they stood, and only those near the camera are drawn leaf by leaf', () => {
  const w = new World(7, { headless: true, populate: false });
  const a = plantProps(w.geo), b = plantProps(w.geo);
  expect(a.length).toBeGreaterThan(8000);
  expect(a.map((t) => `${t.kind}:${t.x.toFixed(2)}:${t.z.toFixed(2)}`)).toEqual(b.map((t) => `${t.kind}:${t.x.toFixed(2)}:${t.z.toFixed(2)}`));
  const trees = a.filter((t) => t.kind !== 'rock' && t.kind !== 'rock2');
  const forest = new Forest(w.geo);
  expect(forest.nearCount).toBe(0);
  // stand in the thickest wood on the map
  let best = trees[0], most = 0;
  for (let i = 0; i < trees.length; i += 37) {
    const t = trees[i];
    const n = trees.filter((o) => Math.hypot(o.x - t.x, o.z - t.z) < NEAR_TREES).length;
    if (n > most) { most = n; best = t; }
  }
  forest.update(new THREE.Vector3(best.x, 20, best.z));
  expect(forest.nearCount).toBeGreaterThanOrEqual(most);
  expect(forest.nearCount).toBeLessThan(900);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  let checked = 0;
  for (const mesh of forest.group.children as THREE.InstancedMesh[]) {
    if (!mesh.userData.part) continue;
    // room to spare in each kind's pool, even here
    expect(mesh.count).toBeLessThan(mesh.instanceMatrix.count * 0.8);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x - best.x, p.z - best.z)).toBeLessThan(NEAR_TREES + 15);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(most);
  // a short step keeps the same set; a long walk gathers a new one
  const before = forest.nearCount;
  forest.update(new THREE.Vector3(best.x + 3, 20, best.z));
  expect(forest.nearCount).toBe(before);
  forest.update(new THREE.Vector3(5000, 20, 5000));
  expect(forest.nearCount).toBe(0);
});
