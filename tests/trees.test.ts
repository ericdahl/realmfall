import * as THREE from 'three';
import { expect, it } from 'vitest';
import { FRONTIER_R, WATER_Y, sectorOf, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { ATLAS_COLS, ATLAS_ROWS, CELL, LEAF_CUT, barkImage, cellUV, leafAtlas } from '../src/render/leafTex';
import { DISTANT_BAND, DISTANT_TREES, Forest, NEAR_TREES, WINDOW, bakeHorizon, meadowMaterial, plantProps, sightTo } from '../src/render/props';
import { ROOT_RINGS, distantShape, growRoots, mossOn, rootSpokes, rootSwell, treeModels, type TreeKind } from '../src/render/trees';
import { Rng } from '../src/game/rng';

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

it('bark is ridged plates and furrows: light and dark in long runs up the trunk', () => {
  const b = barkImage('furrow');
  expect([b.width, b.height]).toEqual([128, 256]);
  let sum = 0, sq = 0, across = 0, up = 0;
  const at = (x: number, y: number) => b.data[(((y + b.height) % b.height) * b.width + (x + b.width) % b.width) * 4] / 255;
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) {
    const l = at(x, y);
    sum += l; sq += l * l;
    across += Math.abs(at(x + 3, y) - l); up += Math.abs(at(x, y + 3) - l);
    // grey: each tree's own colour comes from its vertices
    const i = (y * b.width + x) * 4;
    expect(b.data[i + 1]).toBe(b.data[i]);
  }
  const n = b.width * b.height, mean = sum / n;
  // no darker overall than bark has been, and with real contrast between plate and furrow
  expect(mean).toBeGreaterThan(0.6);
  expect(mean).toBeLessThan(0.82);
  expect(Math.sqrt(sq / n - mean * mean)).toBeGreaterThan(0.13);
  // the grain runs up the trunk: it changes far faster across than along
  expect(across).toBeGreaterThan(up * 1.6);
});

it('a tree stands on roots: ridges that run out and down into the ground, closing onto the trunk above', () => {
  const roots = growRoots(new Rng(5), 5, 1.1);
  expect(roots).toHaveLength(5);
  expect(growRoots(new Rng(5), 5, 1.1)).toEqual(roots);
  // the shell starts under the ground, is widest there, and its last ring is the trunk's own
  expect(ROOT_RINGS[0][0]).toBeLessThan(0);
  expect(ROOT_RINGS[1][0]).toBe(0);
  expect(ROOT_RINGS[ROOT_RINGS.length - 1]).toEqual([1, 0]);
  for (let i = 1; i < ROOT_RINGS.length; i++) {
    expect(ROOT_RINGS[i][0]).toBeGreaterThan(ROOT_RINGS[i - 1][0]);
    expect(ROOT_RINGS[i][1]).toBeLessThan(ROOT_RINGS[i - 1][1]);
  }
  for (let a = 0; a < 6.3; a += 0.1) expect(rootSwell(roots, a, 0)).toBe(1);
  for (const r of roots) {
    // along its spine a root stands out by its whole reach; a quarter turn away it does not stand out at all
    expect(rootSwell(roots.filter((o) => o === r), r.at, 1)).toBeCloseTo(1 + r.reach, 6);
    expect(rootSwell(roots.filter((o) => o === r), r.at + Math.PI / 2, 1)).toBeLessThan(1.01);
    expect(r.reach).toBeGreaterThan(0.6);
  }
  // a spoke along every root, one on each shoulder and one in the fold after it, in order round the trunk
  const spokes = rootSpokes(roots);
  expect(spokes).toHaveLength(20);
  for (let i = 1; i < spokes.length; i++) expect(spokes[i]).toBeGreaterThan(spokes[i - 1]);
  expect(spokes[spokes.length - 1] - spokes[0]).toBeLessThan(Math.PI * 2);
  for (const r of roots) expect(spokes).toContain(r.at);

  const models = treeModels();
  const moss = (c: THREE.BufferAttribute, i: number) => c.getY(i) > c.getX(i) * 1.02;
  for (const kind of ['oak', 'bigOak', 'willow', 'maple', 'birch', 'poplar', 'pine', 'snowPine'] as const) {
    const g = models[kind].bark, p = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
    g.computeBoundingBox();
    // it goes on down under the ground, so no root hangs in the air on a slope
    expect(g.boundingBox!.min.y, kind).toBeLessThan(-0.6);
    // where the tree meets the ground (only the shell has a ring there): some root runs out half as far again as the trunk is thick
    let near = Infinity, far = 0, cx = 0, cz = 0, count = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 1e-6) { cx += p.getX(i); cz += p.getZ(i); count++; }
    expect(count, kind).toBeGreaterThanOrEqual(12);
    cx /= count; cz /= count;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i)) > 1e-6) continue;
      const d = Math.hypot(p.getX(i) - cx, p.getZ(i) - cz);
      near = Math.min(near, d); far = Math.max(far, d);
      // lit as a ridge: the surface faces out from the tree, and up as much as out along a root's back
      expect(nor.getX(i) * (p.getX(i) - cx) + nor.getZ(i) * (p.getZ(i) - cz), kind).toBeGreaterThan(0);
    }
    expect(far / near, kind).toBeGreaterThan(1.5);
    expect(far, kind).toBeLessThan(kind === 'bigOak' ? 3.2 : 2);
    for (let i = 0; i < nor.count; i++) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)), kind).toBeCloseTo(1, 3);
  }
  // moss: low on an oak and only low, and on one side more than the other
  const col = models.oak.bark.attributes.color as THREE.BufferAttribute, pos = models.oak.bark.attributes.position as THREE.BufferAttribute;
  let low = 0, high = 0;
  for (let i = 0; i < pos.count; i++) if (moss(col, i)) { if (pos.getY(i) < 1.2) low++; else if (pos.getY(i) > 2) high++; }
  expect(low).toBeGreaterThan(3);
  expect(high).toBe(0);
  const out = new THREE.Vector3(1, 0, 0), spot = new THREE.Vector3(0.4, 0.3, 0);
  let toward = 0, away = 0;
  for (let k = 0; k < 40; k++) {
    spot.set(0.4, 0.1 + k * 0.01, k * 0.07);
    toward += mossOn(out, spot, 0, 1.7); away += mossOn(out, spot, Math.PI, 1.7);
  }
  expect(toward).toBeGreaterThan(4);
  expect(away).toBe(0);
  expect(mossOn(out, spot.set(0.4, 1.8, 0), 0, 1.7)).toBe(0);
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
  // every far tree keeps sprays of leaves or needles: some of its faces are cut from a leaf cell, not the solid one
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
    expect(sprays, kind).toBeGreaterThanOrEqual(12);
  }
  // several shapes of each kind, not one tree stamped across the wood
  const outline = (k: keyof typeof models) => { models[k].leaves.computeBoundingBox(); return models[k].leaves.boundingBox!.max.toArray().map((v) => v.toFixed(2)).join(); };
  expect(new Set(['oak', 'oak2', 'oak3'].map((k) => outline(k as 'oak'))).size).toBe(3);
});

it('willows weep, poplars stand as columns, and blossom and maples wear their own colours', () => {
  const models = treeModels();
  const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };
  const slim = (g: THREE.BufferGeometry) => { const b = box(g); return (b.max.y - b.min.y) / Math.max(b.max.x - b.min.x, b.max.z - b.min.z); };
  for (const kind of ['poplar', 'poplar2'] as const) {
    // more than twice as tall as it is wide, near and far, where an oak is wider than it is tall
    expect(slim(models[kind].leaves), kind).toBeGreaterThan(2.2);
    expect(slim(models[kind].far), kind).toBeGreaterThan(2.2);
    expect(box(models[kind].leaves).max.y, kind).toBeGreaterThan(box(models.oak.leaves).max.y * 1.4);
  }
  expect(slim(models.oak.leaves)).toBeLessThan(1);
  for (const kind of ['willow', 'willow2'] as const) {
    // the curtains hang most of the way to the ground, clear of it, on both shapes; an oak's crown starts overhead
    expect(box(models[kind].leaves).min.y, kind).toBeLessThan(1.6);
    expect(box(models[kind].leaves).min.y, kind).toBeGreaterThan(0.3);
    expect(box(models[kind].far).min.y, kind).toBeLessThan(2.2);
    expect(slim(models[kind].leaves), kind).toBeLessThan(0.9);
  }
  expect(box(models.oak.leaves).min.y).toBeGreaterThan(1.6);
  // mean leaf colour: red and gold maples, pink and white blossom, and none of them green
  const hue = (g: THREE.BufferGeometry) => {
    const c = g.getAttribute('color');
    let r = 0, gr = 0, b = 0;
    for (let i = 0; i < c.count; i++) { r += c.getX(i); gr += c.getY(i); b += c.getZ(i); }
    return { r: r / c.count, g: gr / c.count, b: b / c.count };
  };
  for (const kind of ['maple', 'maple2'] as const) {
    for (const g of [models[kind].leaves, models[kind].far]) expect(hue(g).r, kind).toBeGreaterThan(hue(g).g);
  }
  // petals are pale: far more blue in them than in any green leaf, even with the green that shows between
  for (const kind of ['blossom', 'blossom2'] as const) {
    for (const g of [models[kind].leaves, models[kind].far]) expect(hue(g).b, kind).toBeGreaterThan(hue(models.oak.leaves).b * 2);
  }
  expect(hue(models.oak.leaves).g).toBeGreaterThan(hue(models.oak.leaves).r);
  expect(hue(models.maple.leaves).r).toBeGreaterThan(hue(models.maple.leaves).g * 1.6);
  expect(hue(models.blossom2.leaves).b).toBeGreaterThan(hue(models.blossom.leaves).b * 0.9);
});

it('each kind of tree grows where it belongs', () => {
  const w = new World(7, { headless: true, populate: false });
  const props = plantProps(w.geo);
  const of = (re: RegExp) => props.filter((t) => re.test(t.kind));
  const h = (x: number, z: number) => w.geo.height(x, z);
  const willows = of(/willow/), maples = of(/maple/), poplars = of(/poplar/), blossom = of(/blossom/);
  expect(willows.length).toBeGreaterThan(40);
  for (const t of willows) {
    let wet = false;
    for (let a = 0; a < 6.3; a += 0.2) if (h(t.x + Math.cos(a) * 11, t.z + Math.sin(a) * 11) < WATER_Y + 0.3) wet = true;
    expect(wet, `willow at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBe(true);
  }
  // red and gold belong to the frontier, and it keeps plenty of green
  expect(maples.length).toBeGreaterThan(300);
  for (const t of maples) expect(Math.hypot(t.x, t.z)).toBeLessThanOrEqual(FRONTIER_R + 20);
  const frontierOaks = of(/^(oak|birch)/).filter((t) => Math.hypot(t.x, t.z) <= FRONTIER_R + 20);
  expect(frontierOaks.length).toBeGreaterThan(maples.length);
  // poplars and blossom are Valmora's, at home
  expect(poplars.length).toBeGreaterThan(120);
  expect(blossom.length).toBeGreaterThan(80);
  for (const t of [...poplars, ...blossom]) {
    expect(sectorOf(t.x, t.z), t.kind).toBe(0);
    expect(Math.hypot(t.x, t.z), t.kind).toBeGreaterThan(FRONTIER_R + 20);
  }
  // rows, not a scatter: nearly every poplar has another within a dozen metres
  const paired = poplars.filter((t) => poplars.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < 12)).length;
  expect(paired / poplars.length).toBeGreaterThan(0.9);
  // and no tree was planted on top of another
  for (const t of poplars) {
    expect(props.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < 2.5), `${t.kind} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBe(false);
  }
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

it('toward the horizon a tree is two dozen triangles in the outline and colours of its far shape', () => {
  const models = treeModels();
  const mean = (g: THREE.BufferGeometry) => {
    const c = g.attributes.color, out = [0, 0, 0];
    for (let i = 0; i < c.count; i++) { out[0] += c.getX(i) / c.count; out[1] += c.getY(i) / c.count; out[2] += c.getZ(i) / c.count; }
    return out;
  };
  for (const kind of Object.keys(models) as TreeKind[]) {
    if (kind.startsWith('bush')) continue;
    const far = models[kind].far, away = distantShape(far);
    expect(triangles(away), kind).toBeLessThanOrEqual(26);
    expect(triangles(far), kind).toBeGreaterThan(triangles(away) * 3);
    far.computeBoundingBox();
    away.computeBoundingBox();
    const a = far.boundingBox!, b = away.boundingBox!;
    // as tall as the far shape, standing on the ground, and inside its outline but not a twig of it
    expect(b.max.y, kind).toBeGreaterThan(a.max.y * 0.94);
    expect(b.max.y, kind).toBeLessThanOrEqual(a.max.y);
    expect(b.min.y, kind).toBeLessThan(0.3);
    const wide = (box: THREE.Box3) => Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    expect(wide(b), kind).toBeLessThan(wide(a));
    expect(wide(b), kind).toBeGreaterThan(wide(a) * 0.4);
    // and of its colour, near enough that the swap does not show as a change of season
    const ca = mean(far), cb = mean(away);
    for (let k = 0; k < 3; k++) expect(Math.abs(ca[k] - cb[k]), `${kind} channel ${k}`).toBeLessThan(0.16);
  }
});

it('far shapes are drawn only in the patches of the map near the camera, distant ones everywhere', () => {
  const w = new World(7, { headless: true, populate: false });
  const trees = plantProps(w.geo).filter((t) => !t.kind.startsWith('rock') && !t.kind.startsWith('bush'));
  const forest = new Forest(w.geo);
  const meshes = forest.group.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh);
  const far = meshes.filter((o) => o.userData.far);
  // (toward the horizon a patch's trees are one plain mesh, whatever their kinds)
  const distant = forest.group.children.filter((o): o is THREE.Mesh => !!o.userData.distant);
  expect(distant.every((o) => !(o as unknown as THREE.InstancedMesh).isInstancedMesh)).toBe(true);
  expect(distant.length).toBeLessThanOrEqual(36);
  // every tree has a far shape and a distant one
  const count = (list: THREE.InstancedMesh[]) => list.reduce((n, o) => n + o.count, 0);
  expect(count(far)).toBe(trees.length);
  expect(distant.reduce((n, o) => n + o.userData.trees, 0)).toBe(trees.length);
  expect(distant.reduce((n, o) => n + triangles(o.geometry), 0)).toBe(forest.trees.distant);
  expect(forest.trees.count).toBe(trees.length);
  expect(forest.trees.distant).toBeLessThan(forest.trees.far * 0.15);
  const cost = (list: THREE.InstancedMesh[]) => list.filter((o) => o.visible).reduce((n, o) => n + triangles(o.geometry) * o.count, 0);
  expect(cost(far)).toBe(forest.trees.far);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const id of ['town0', 'town1', 'town2', 'keepC']) {
    const at = siteById(id);
    forest.update(new THREE.Vector3(at.x, 20, at.z));
    // what is left to draw of the whole forest is a fraction of what it was
    expect(cost(far) + forest.trees.distant, id).toBeLessThan(forest.trees.far * 0.3);
    expect(distant.every((o) => o.visible)).toBe(true);
    // no tree within reach of the swap has lost its far shape
    let hidden = 0;
    for (const mesh of far) {
      if (mesh.visible) continue;
      hidden++;
      for (let i = 0; i < mesh.count; i += 3) {
        mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeGreaterThan(DISTANT_TREES + DISTANT_BAND);
      }
    }
    expect(hidden).toBeGreaterThan(far.length * 0.7);
  }
});

it('bakes the horizon trees of a patch into one mesh, each where its matrix put it and knowing its own spot', () => {
  const models = treeModels();
  const shapes = new Map([['oak', distantShape(models.oak.far)], ['pine', distantShape(models.pine.far)]] as const);
  const up = new THREE.Vector3(0, 1, 0);
  const tree = (kind: 'oak' | 'pine', x: number, z: number, turn: number, colour: THREE.Color) => ({
    kind, x, z, colour,
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, 3, z), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(1.2, 0.9, 1.1)),
  });
  const list = [tree('oak', 40, -20, 1.1, new THREE.Color(0.5, 1, 0.8)), tree('pine', -310, 95, 4, new THREE.Color(1.05, 0.9, 1))];
  const g = bakeHorizon(list, shapes as never);
  expect(triangles(g)).toBe(triangles(shapes.get('oak')!) + triangles(shapes.get('pine')!));
  const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, origin = g.attributes.origin;
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  let at = 0;
  for (const t of list) {
    const shape = shapes.get(t.kind)!, turn = new THREE.Matrix3().getNormalMatrix(t.matrix);
    for (let k = 0; k < shape.attributes.position.count; k++, at++) {
      v.fromBufferAttribute(shape.attributes.position, k).applyMatrix4(t.matrix);
      expect(v.distanceTo(new THREE.Vector3().fromBufferAttribute(pos, at))).toBeLessThan(1e-3);
      n.fromBufferAttribute(shape.attributes.normal, k).applyMatrix3(turn).normalize();
      expect(n.dot(new THREE.Vector3().fromBufferAttribute(nor, at))).toBeGreaterThan(0.9999);
      expect(col.getX(at)).toBeCloseTo(shape.attributes.color.getX(k) * t.colour.r, 5);
      expect(col.getZ(at)).toBeCloseTo(shape.attributes.color.getZ(k) * t.colour.b, 5);
      expect([origin.getX(at), origin.getY(at)]).toEqual([t.x, t.z]);
    }
  }
  expect(at).toBe(pos.count);
  // the second tree's corners point at the second tree's vertices
  const first = shapes.get('oak')!;
  for (let k = first.index!.count; k < g.index!.count; k++) expect(g.index!.getX(k)).toBeGreaterThanOrEqual(first.attributes.position.count);
  expect(g.boundingSphere!.radius).toBeGreaterThan(150);
});

it('a near tree opens a window between the lens and the hero; far shapes and the meadow do not', () => {
  const w = new World(7, { headless: true, populate: false });
  const forest = new Forest(w.geo);
  const lib = THREE.ShaderLib.lambert;
  const compiled = (m: THREE.Material) => {
    const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    return s;
  };
  const seen = { near: 0, other: 0 };
  const materials = new Set<THREE.Material>();
  forest.group.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const one of Array.isArray(m) ? m : [m]) materials.add(one); });
  for (const m of materials) {
    const s = compiled(m), near = m.customProgramCacheKey().includes('"lod":"near"');
    if (near) {
      seen.near++;
      // the hero's place as the camera sees it, shared by every near material, and read where the fragment is thrown away
      expect(s.uniforms.uSight).toBe(sightTo);
      expect(s.fragmentShader).toContain('uniform vec3 uSight;');
      expect(s.fragmentShader).toMatch(/if \(open > screenDot\) discard;/);
      // it uses the fragment's own place in view space, which the vertex shader does not need to be told to pass
      expect(s.fragmentShader).toContain('vViewPosition');
    } else {
      seen.other++;
      expect(s.uniforms.uSight).toBeUndefined();
      expect(s.fragmentShader).not.toContain('uSight');
    }
  }
  // bark and leaves of the trees, and the leaves of the shrubs
  expect(seen.near).toBeGreaterThanOrEqual(3);
  expect(seen.other).toBeGreaterThanOrEqual(2);
  const grass = compiled(meadowMaterial(0.22));
  expect(grass.fragmentShader).not.toContain('uSight');
  // the window closes before it reaches the hero, and is wider than they are
  expect(WINDOW.short).toBeGreaterThan(0.3);
  expect(WINDOW.outer).toBeGreaterThan(WINDOW.inner);
  expect(WINDOW.outer).toBeGreaterThan(1);
  // with nobody to look at, nothing is cut: the shader tests the length of this
  expect(sightTo.value.length()).toBe(0);
});
