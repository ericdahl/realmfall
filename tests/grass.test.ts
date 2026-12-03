import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, roadDist, sectorOf } from '../src/game/geo';
import { World } from '../src/game/world';
import { Grass } from '../src/render/grass';
import * as plants from '../src/render/plants';
import { groundY } from '../src/render/terrain';

const NEAR = ['sward', 'stalk', 'leafy', 'fern', 'heath', 'reed', 'daisy', 'bell', 'poppy'];

/** Where the plants of one kind stand ('clump' and 'dot' are the far meadow's). */
function placed(g: Grass, name: string) {
  const mesh = g.group.getObjectByName(name) as THREE.InstancedMesh;
  const m = new THREE.Matrix4(), out: THREE.Vector3[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    out.push(new THREE.Vector3().setFromMatrixPosition(m));
  }
  return out;
}
const key = (ps: THREE.Vector3[]) => ps.map(p => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).sort();
const meadowBy = () => {
  const town = SITES.find(s => s.id === 'town0')!;
  return { town, x: town.x + Math.cos(town.facing) * 60 + 30, z: town.z + Math.sin(town.facing) * 60 };
};

it('grass grows on the ground near the player, never on roads or plazas, and stays put as you walk', () => {
  const w = new World(7, { headless: true, populate: false });
  const { town, x, z } = meadowBy();
  const g = new Grass(w.geo);
  g.update(x, z);
  const first = placed(g, 'sward');
  expect(first.length).toBeGreaterThan(500);
  for (const name of NEAR) {
    for (const p of placed(g, name)) {
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThanOrEqual(30.01);
      expect(roadDist(p.x, p.z)).toBeGreaterThanOrEqual(3.2);
      expect(Math.hypot(p.x - town.x, p.z - town.z)).toBeGreaterThanOrEqual(26);
      expect(p.y).toBeCloseTo(groundY(w.geo, p.x, p.z) - 0.03, 3);
    }
  }
  // walk 6 m and back: the same plants are there, each the kind it was
  const before = NEAR.map(name => key(placed(g, name)));
  g.update(x + 6, z);
  g.update(x, z);
  expect(NEAR.map(name => key(placed(g, name)))).toEqual(before);
  // and a second look at the same world plants the same meadow
  const again = new Grass(new World(7, { headless: true, populate: false }).geo);
  again.update(x, z);
  expect(NEAR.map(name => key(placed(again, name)))).toEqual(before);
});

it('keeps a stable layer of meadow clumps beyond the foreground and hides it underground', () => {
  const w = new World(7, { headless: true, populate: false });
  const { x, z } = meadowBy();
  const g = new Grass(w.geo);
  g.update(x, z);
  const meadow = placed(g, 'clump');
  expect(meadow.some(p => Math.hypot(p.x - x, p.z - z) > 75)).toBe(true);
  for (const p of meadow) {
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThanOrEqual(90.01);
    expect(roadDist(p.x, p.z)).toBeGreaterThanOrEqual(3.2);
    expect(p.y).toBeCloseTo(groundY(w.geo, p.x, p.z) - 0.03, 3);
  }
  g.update(5000, 0);
  expect(g.group.visible).toBe(false);
  g.update(x, z);
  expect(g.group.visible).toBe(true);
  expect(placed(g, 'clump')).toEqual(meadow);
});

it('each plant grows where it belongs: reeds at the water, heather in Hroth, flowers in the green realms', () => {
  const w = new World(7, { headless: true, populate: false });
  const g = new Grass(w.geo);
  const seen = new Set<string>();
  // a Valmoran meadow, a lake shore by Caer Lumen, an Eldwyn wood, Hroth's tundra
  for (const [x, z] of [[meadowBy().x, meadowBy().z], [-846.5, 381], [664.7, 554.2], [58.7, -841.5]]) {
    g.update(x, z);
    for (const name of NEAR) {
      const ps = placed(g, name);
      if (ps.length) seen.add(name);
      for (const p of ps) {
        const h = w.geo.height(p.x, p.z);
        // only reeds stand on the strand and in the shallows, and they never leave it
        if (name === 'reed') { expect(h).toBeGreaterThanOrEqual(-0.5); expect(h).toBeLessThanOrEqual(0.75); }
        else expect(h).toBeGreaterThanOrEqual(1.3);
        if (name === 'heath') expect(sectorOf(p.x, p.z)).toBe(2);
        if (name === 'daisy' || name === 'bell' || name === 'poppy') expect(sectorOf(p.x, p.z)).not.toBe(2);
      }
    }
  }
  expect([...seen].sort()).toEqual([...NEAR].sort());
});

it('plant shapes are small, whole, and say which parts take the ground\'s colour and which lean in the wind', () => {
  const shapes: [string, () => THREE.BufferGeometry, number][] = [
    ['sward', plants.swardGeometry, 48], ['stalk', plants.stalkGeometry, 60], ['leafy', plants.leafyGeometry, 40],
    ['fern', plants.fernGeometry, 64], ['heath', plants.heathGeometry, 60], ['reed', plants.reedGeometry, 100],
    ['daisy', plants.daisyGeometry, 40], ['bell', plants.bellGeometry, 40], ['poppy', plants.poppyGeometry, 40],
    ['clump', plants.clumpGeometry, 9], ['dot', plants.dotGeometry, 9],
  ];
  for (const [name, build, budget] of shapes) {
    const g = build();
    const n = g.attributes.position.count;
    expect(n % 3, name).toBe(0);
    expect(n / 3, name).toBeLessThanOrEqual(budget);
    for (const a of ['normal', 'color', 'tint', 'tip']) expect(g.attributes[a].count, `${name} ${a}`).toBe(n);
    for (const v of g.attributes.position.array) expect(Number.isFinite(v), name).toBe(true);
    for (const a of ['tint', 'tip']) for (const v of g.attributes[a].array) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    // rooted at the ground, with something up in the wind
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y, name).toBeGreaterThanOrEqual(-0.001);
    expect(Math.max(...g.attributes.tip.array), name).toBeGreaterThan(0.5);
    // the same shape every time it is built
    expect(Array.from(build().attributes.position.array), name).toEqual(Array.from(g.attributes.position.array));
  }
});
