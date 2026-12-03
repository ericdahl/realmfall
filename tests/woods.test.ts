import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { SITES, WORLD_R, roadDist } from '../src/game/geo';
import { plantProps } from '../src/render/props';
import { groundColor } from '../src/render/terrain';
import { woodAt } from '../src/render/woods';
import { plantDeadwood, deadwoodModels } from '../src/render/deadwood';
import { REACH, Shade, leanOf, poolShows } from '../src/render/shade';

const w = new World(7, { headless: true, populate: false });
const trees = plantProps(w.geo).filter((t) => !t.kind.startsWith('rock') && !t.kind.startsWith('bush'));

it('a wood is where the trees stand thick', () => {
  let inWood = 0, inOpen = 0, woodArea = 0, openArea = 0;
  for (let x = -WORLD_R; x < WORLD_R; x += 30) for (let z = -WORLD_R; z < WORLD_R; z += 30) {
    if (Math.hypot(x, z) > WORLD_R || w.geo.height(x, z) < 1) continue;
    const d = woodAt(w.geo, x, z);
    expect(d).toBeGreaterThanOrEqual(0);
    expect(d).toBeLessThanOrEqual(1);
    if (d > 0.9) woodArea++; else if (d < 0.1) openArea++;
  }
  for (const t of trees) { const d = woodAt(w.geo, t.x, t.z); if (d > 0.9) inWood++; else if (d < 0.1) inOpen++; }
  expect(woodArea).toBeGreaterThan(50);
  expect(openArea).toBeGreaterThan(woodArea);
  // tree for tree, a wood is several times as thick as open country
  expect(inWood / woodArea).toBeGreaterThan(3 * (inOpen / openArea));
});

it('the floor of a wood is darker than the meadow beside it', () => {
  const c = new THREE.Color(), light = (x: number, z: number) => { groundColor(w.geo, x, z, w.geo.height(x, z), 0.1, c); return c.r + c.g + c.b; };
  let woods = 0, open = 0, nw = 0, no = 0;
  for (let x = -WORLD_R; x < WORLD_R; x += 25) for (let z = -WORLD_R; z < WORLD_R; z += 25) {
    const h = w.geo.height(x, z);
    // plain low ground only: no beach, rock, snow or road to muddy the comparison
    if (Math.hypot(x, z) > WORLD_R - 250 || Math.hypot(x, z) < 500 || h < 3 || h > 18 || roadDist(x, z) < 12 || x > 0 && z < 0) continue;
    const d = woodAt(w.geo, x, z);
    if (d > 0.95) { woods += light(x, z); nw++; } else if (d === 0) { open += light(x, z); no++; }
  }
  expect(nw).toBeGreaterThan(20);
  expect(no).toBeGreaterThan(20);
  expect(woods / nw).toBeLessThan(0.85 * (open / no));
});

it('dead wood lies only in the woods, off the roads and out of town, and the same each time', () => {
  const fallen = plantDeadwood(w.geo);
  expect(fallen.length).toBeGreaterThan(150);
  expect(fallen.length).toBeLessThan(2500);
  for (const f of fallen) {
    expect(woodAt(w.geo, f.x, f.z)).toBeGreaterThan(0);
    expect(roadDist(f.x, f.z)).toBeGreaterThanOrEqual(8);
    for (const s of SITES) expect(Math.hypot(f.x - s.x, f.z - s.z)).toBeGreaterThanOrEqual(s.flat + 8);
  }
  const again = plantDeadwood(w.geo);
  expect(again.map((f) => [f.kind, f.x, f.z])).toEqual(fallen.map((f) => [f.kind, f.x, f.z]));
  expect(new Set(fallen.map((f) => f.kind)).size).toBe(3);
  // every shape is solid, coloured and sits on the ground
  for (const g of Object.values(deadwoodModels())) {
    expect(g.attributes.color.count).toBe(g.attributes.position.count);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeLessThan(0.1);
    expect(g.boundingBox!.max.y).toBeGreaterThan(0.5);
    expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
  }
});

it('shade pools lie away from the sun, longer as it sinks, and only beyond the real shadows', () => {
  const noon = leanOf(new THREE.Vector3(0.2, 0.95, 0.1).normalize()), evening = leanOf(new THREE.Vector3(0.9, 0.25, 0.3).normalize());
  expect(noon.x).toBeLessThan(0);
  expect(noon.y).toBeLessThan(0);
  expect(evening.length()).toBeGreaterThan(noon.length() * 3);
  // however low the sun, a pool stays by its tree
  expect(leanOf(new THREE.Vector3(1, 0.01, 0).normalize()).length()).toBeLessThanOrEqual(1.5);
  expect(leanOf(new THREE.Vector3(0, 1, 0)).length()).toBe(0);
  expect(poolShows(30)).toBe(0);
  expect(poolShows(REACH)).toBe(1);
  expect(poolShows(REACH - 8)).toBeGreaterThan(0);
  expect(poolShows(REACH - 8)).toBeLessThan(1);
});

it('every tree gets one pool, drawn patch by patch, and the night takes them away', () => {
  const shade = new Shade(w.geo, { heights: new Float32Array(9), segs: 2 });
  const some = trees.slice(0, 500).map((t) => ({ x: t.x, z: t.z, radius: 3, height: 4 }));
  shade.add(w.geo, some.slice(0, 300));
  shade.add(w.geo, some.slice(300));
  shade.add(w.geo, []);
  expect(shade.count).toBe(500);
  expect(shade.group.children).toHaveLength(2);
  const mesh = shade.group.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>;
  expect(mesh.geometry.instanceCount).toBe(300);
  // the patch's bounds hold every tree in it, so it is not culled while one is in view
  for (const t of some.slice(0, 300)) expect(mesh.geometry.boundingSphere!.containsPoint(new THREE.Vector3(t.x, w.geo.height(t.x, t.z), t.z))).toBe(true);
  shade.update(new THREE.Vector3(10, 0, 10), new THREE.Vector3(0.5, 0.7, 0.2).normalize(), 1);
  expect(shade.group.visible).toBe(true);
  expect(shade.material.uniforms.hero.value.x).toBe(10);
  shade.update(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0);
  expect(shade.group.visible).toBe(false);
});
