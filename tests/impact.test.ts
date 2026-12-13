import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ROADS, SITES, WATER_Y } from '../src/game/geo';
import { Impacts, POOL, footing, showsHit, sparkColor } from '../src/render/impact';

const born = (im: Impacts) => im.motes.geometry.attributes.born as THREE.BufferAttribute;
const liveAt = (im: Impacts, time: number) => {
  let n = 0;
  for (let i = 0; i < POOL; i++) { const k = (time - born(im).getX(i)) / born(im).getY(i); if (k >= 0 && k <= 1) n++; }
  return n;
};

it('feet kick up what they stand on: spray in the shallows, powder on snow, dust on bare earth, nothing from grass', () => {
  // the weights are paving of each realm, rock, snow, earth
  expect(footing([0, 0, 0, 0, 0, 0], 10)).toBe('none');
  expect(footing([1, 0, 0, 0, 0, 0], 10)).toBe('none');
  expect(footing([0, 0, 0, 1, 0, 0], 40)).toBe('none');
  expect(footing([0, 0, 0, 0, 0.8, 0], 30)).toBe('snow');
  expect(footing([0, 0, 0, 0, 0, 0.9], 6)).toBe('dust');
  expect(footing([0, 0, 0, 0, 0, 0.8], WATER_Y - 0.3)).toBe('spray');
  // out of their depth they swim, and throw nothing
  expect(footing([0, 0, 0, 0, 0, 0], WATER_Y - 2)).toBe('none');
});

it('only a blow that lands near the hero shows where it landed', () => {
  expect(showsHit('hit', 12, 5)).toBe(true);
  expect(showsHit('hit', 0, 5)).toBe(false);
  expect(showsHit('hit', 12, 80)).toBe(false);
  for (const r of ['miss', 'parry', 'block', 'evade', 'resist']) expect(showsHit(r, 12, 5)).toBe(false);
  expect(sparkColor('fire')).not.toEqual(sparkColor('cold'));
  expect(sparkColor('something new')).toEqual(sparkColor('melee'));
});

it('a hit throws sparks from one pool that wraps and never grows', () => {
  const im = new Impacts();
  expect(im.group.children.filter((c) => c.name === 'motes')).toHaveLength(1);
  expect(liveAt(im, 0)).toBe(0);
  const white = new THREE.Color(1, 1, 1), at = new THREE.Vector3(10, 1.2, 10);
  im.update(0.016, 5, 800, white);
  im.hit(at, 8, 10, 'melee', false);
  const plain = im.thrown;
  im.hit(at, 8, 10, 'melee', true);
  // a critical hit throws more
  expect(im.thrown - plain).toBeGreaterThan(plain);
  expect(liveAt(im, 5.05)).toBe(im.thrown);
  // all gone within half a second
  expect(liveAt(im, 5.6)).toBe(0);
  for (let i = 0; i < 200; i++) im.hit(at, 8, 10, 'fire', true);
  expect(im.thrown).toBeGreaterThan(POOL);
  expect(born(im).count).toBe(POOL);
  // sparks fly on from the way the blow came
  const vel = im.motes.geometry.attributes.vel as THREE.BufferAttribute;
  let onward = 0;
  for (let i = 0; i < POOL; i++) onward += vel.getX(i);
  expect(onward).toBeGreaterThan(0);
});

it('a swing shows after the wind-up and is gone in a quarter of a second', () => {
  const im = new Impacts(), white = new THREE.Color(1, 1, 1);
  const arcs = im.group.children.filter((c) => c.name === 'swing arc');
  expect(arcs.length).toBeGreaterThanOrEqual(4);
  expect(arcs.every((a) => !a.visible)).toBe(true);
  im.swing(new THREE.Vector3(3, 0, 4), 0.5, 1.8);
  im.update(0.05, 1, 800, white);
  expect(arcs.some((a) => a.visible)).toBe(false);
  im.update(0.1, 1.1, 800, white);
  im.update(0.05, 1.15, 800, white);
  const shown = arcs.filter((a) => a.visible);
  expect(shown).toHaveLength(1);
  expect(shown[0].position.y).toBeCloseTo(1.8 * 0.56);
  for (let i = 0; i < 6; i++) im.update(0.05, 1.2 + i * 0.05, 800, white);
  expect(arcs.every((a) => !a.visible)).toBe(true);
});

it('dust is kicked up by the stride on a road, and a jump across the map kicks up none', () => {
  const w = new World(7, { headless: true, populate: false });
  const im = new Impacts();
  // a stretch of road well clear of any paved square
  const road = ROADS.flat().find((p) => SITES.every((s) => Math.hypot(p.x - s.x, p.z - s.z) > 60) && w.geo.height(p.x, p.z) > 2)!;
  expect(road).toBeDefined();
  im.tread([{ id: 1, x: road.x, z: road.z }], w.geo);
  expect(im.thrown).toBe(0);
  // half a stride: not yet
  im.tread([{ id: 1, x: road.x + 0.5, z: road.z }], w.geo);
  expect(im.thrown).toBe(0);
  im.tread([{ id: 1, x: road.x + 1.2, z: road.z }], w.geo);
  expect(im.thrown).toBeGreaterThan(0);
  const after = im.thrown;
  im.tread([{ id: 1, x: road.x + 400, z: road.z }], w.geo);
  expect(im.thrown).toBe(after);
});

it('centres a timed arc on the moving attacker at contact and cancels it on removal or reset', () => {
  const im = new Impacts(), white = new THREE.Color();
  const pos = new THREE.Vector3(3, 0, 4);
  const arcs = im.group.children.filter(a => a.name === 'swing arc');
  for (const contact of [8 / 24, 17 / 24]) {
    im.swing(pos, 0, 1.8, undefined, 1, { id: 1, target: 2, contact });
    im.update(contact - 0.1, 1, 800, white);
    expect(arcs.some(a => a.visible)).toBe(false);
    pos.x += 2;
    im.update(0.1, 1.1, 800, white);
    const arc = arcs.find(a => a.visible) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(arc.position.x).toBe(pos.x);
    expect(arc.material.uniforms.swept.value * 1.35).toBeCloseTo(0.5);
    im.update(1, 2.1, 800, white);
    expect(arc.visible).toBe(false);
  }
  for (const id of [1, 2, undefined]) {
    im.swing(pos, 0, 1.8, undefined, 1, { id: 1, target: 2, contact: 0.7 });
    im.dropSwings(id);
    im.update(0.7, 3, 800, white);
    expect(arcs.some(a => a.visible)).toBe(false);
  }
});
