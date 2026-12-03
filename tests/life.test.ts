import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { SITES, sectorOf } from '../src/game/geo';
import { Life, Roaming, flightPaths, hearthVents, meadowAt, nearestCopy } from '../src/render/life';

const world = () => new World(7, { headless: true, populate: false });

it('most hearths smoke, from above the roof of the house they warm', () => {
  const w = world();
  const vents = hearthVents(w);
  expect(vents.length).toBeGreaterThan(w.houses.length * 0.5);
  expect(vents.length).toBeLessThanOrEqual(w.houses.length);
  for (const v of vents) {
    const house = w.houses.find((h) => Math.hypot(h.x - v.x, h.z - v.z) < Math.max(h.w, h.d));
    expect(house, `a house under the smoke at ${v.x.toFixed(0)}, ${v.z.toFixed(0)}`).toBeDefined();
    const up = v.y - w.geo.height(house!.x, house!.z);
    expect(up).toBeGreaterThan(6.5);
    expect(up).toBeLessThan(10);
  }
  // every realm keeps a fire in
  for (const realm of [0, 1, 2]) expect(vents.some((v) => sectorOf(v.x, v.z) === realm)).toBe(true);
});

it('birds wheel over every town and keep, well clear of the roofs', () => {
  const w = world();
  const { ring, fly } = flightPaths(w.geo);
  const places = SITES.filter((s) => s.kind === 'town' || s.kind === 'keep');
  expect(ring.length / 4).toBeGreaterThanOrEqual(places.length * 4);
  expect(fly.length).toBe(ring.length);
  for (const s of places) {
    let over = 0;
    for (let i = 0; i < ring.length; i += 4) if (Math.hypot(ring[i] - s.x, ring[i + 2] - s.z) < 60) over++;
    expect(over, s.id).toBeGreaterThanOrEqual(4);
  }
  for (let i = 0; i < ring.length; i += 4) {
    // a keep's donjon roof stands 21 m up; the circle bobs 3 m either way
    expect(ring[i + 1] - w.geo.height(ring[i], ring[i + 2])).toBeGreaterThan(8);
    expect(ring[i + 3]).toBeGreaterThan(10);
    // flying speed, whichever way round: 6 to 8.5 m/s
    const speed = Math.abs(fly[i + 1]) * ring[i + 3];
    expect(speed).toBeGreaterThan(5.9);
    expect(speed).toBeLessThan(8.6);
  }
});

it('meadow creatures keep close to the hero by coming round again, and only where they could live', () => {
  expect(nearestCopy(5, 0, 64)).toBe(5);
  expect(nearestCopy(5, 100, 64)).toBe(69);
  expect(nearestCopy(60, -3, 64)).toBe(-4);
  const w = world();
  const town = SITES.find((s) => s.id === 'town0')!;
  const roam = new Roaming(40, 64, 811);
  const ground = (x: number, z: number) => meadowAt(w.geo, x, z);
  expect(roam.settle(town.x, town.z, ground)).toBe(true);
  // nothing moves until the hero has gone far enough for another copy to be nearer
  expect(roam.settle(town.x, town.z, ground)).toBe(false);
  let alive = 0;
  for (let i = 0; i < roam.count; i++) {
    const x = roam.homes[i * 3], y = roam.homes[i * 3 + 1], z = roam.homes[i * 3 + 2];
    expect(Math.abs(x - town.x)).toBeLessThanOrEqual(32);
    expect(Math.abs(z - town.z)).toBeLessThanOrEqual(32);
    if (y > -1e3) { alive++; expect(y).toBeCloseTo(w.geo.height(x, z), 3); }
  }
  expect(alive).toBeGreaterThan(20);
  expect(roam.settle(town.x + 40, town.z, ground)).toBe(true);
  for (let i = 0; i < roam.count; i++) expect(Math.abs(roam.homes[i * 3] - town.x - 40)).toBeLessThanOrEqual(32);
  // none in the snows of Hroth, none in the water
  const north = SITES.find((s) => s.id === 'town2')!;
  expect(meadowAt(w.geo, north.x, north.z)).toBeNull();
});

it('the life of the world is five draws, shown when it should be, and none of it underground', () => {
  const w = world();
  const life = new Life(w);
  expect(life.group.children.map((c) => c.name)).toEqual(['hearth smoke', 'birds', 'butterflies', 'fireflies', 'snowfall', 'rain', 'falling leaves', 'drifting seeds']);
  const town = SITES.find((s) => s.id === 'town0')!, north = SITES.find((s) => s.id === 'town2')!;
  const eye = new THREE.Vector3(town.x, 30, town.z), white = new THREE.Color(1, 1, 1);
  life.update(0.1, 10, town, eye, 800, 1, 0, white, false);
  expect([life.birds.visible, life.butterflies.visible, life.fireflies.visible, life.snow.visible]).toEqual([true, true, false, false]);
  life.update(0.1, 10, town, eye, 800, 0, 1, white, false);
  expect([life.birds.visible, life.butterflies.visible, life.fireflies.visible]).toEqual([false, false, true]);
  // it snows in the north, and the weather eases in: one frame does not bring the whole fall
  expect(life.snowOver(north.x, north.z)).toBeGreaterThan(0.8);
  expect(life.snowOver(town.x, town.z)).toBe(0);
  eye.set(north.x, 30, north.z);
  life.update(0.05, 10, north, eye, 800, 1, 0, white, false);
  const first = (life.snow.material as THREE.ShaderMaterial).uniforms.snowing.value;
  for (let i = 0; i < 400; i++) life.update(0.05, 10, north, eye, 800, 1, 0, white, false);
  const settled = (life.snow.material as THREE.ShaderMaterial).uniforms.snowing.value;
  expect(first).toBeLessThan(settled * 0.2);
  expect(settled).toBeGreaterThan(0.05);
  expect(life.snow.visible).toBe(true);
  life.update(0.05, 10, north, eye, 800, 1, 0, white, true);
  expect(life.group.visible).toBe(false);
});
