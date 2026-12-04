import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, WATER_Y } from '../src/game/geo';
import { World } from '../src/game/world';
import { SPINDRIFT, Spindrift, driftAt, veilSpot } from '../src/render/spindrift';
import { groundColor } from '../src/render/terrain';
import { woodAt } from '../src/render/woods';

const world = () => new World(7, { headless: true, populate: false });
/** How much of the ground here is snow. */
function snowAt(w: World, x: number, z: number) {
  const surf = new Float32Array(6);
  groundColor(w.geo, x, z, w.geo.height(x, z), 0, new THREE.Color(), surf);
  return surf[4];
}

it('snow drifts only over open snow, and hardest where the ground falls away downwind', () => {
  const w = world();
  let drifting = 0, crests = 0;
  // Hroth's home ground and the mountain behind it
  for (let x = -300; x <= 300; x += 12) for (let z = -1250; z <= -800; z += 12) {
    const d = driftAt(w.geo, x, z);
    expect(d).toBeGreaterThanOrEqual(0);
    expect(d).toBeLessThanOrEqual(2);
    if (!d) continue;
    drifting++;
    if (d > 1.3) crests++;
    expect(snowAt(w, x, z)).toBeGreaterThan(0.2);
    expect(woodAt(w.geo, x, z)).toBeLessThan(0.3);
    expect(w.geo.height(x, z)).toBeGreaterThanOrEqual(WATER_Y + 0.5);
  }
  expect(drifting).toBeGreaterThan(200);
  expect(crests).toBeGreaterThan(20);
  // none in the green realms' lowlands
  for (const id of ['town0', 'town1']) {
    const t = SITES.find(s => s.id === id)!;
    for (let dx = -120; dx <= 120; dx += 20) for (let dz = -120; dz <= 120; dz += 20) expect(driftAt(w.geo, t.x + dx, t.z + dz)).toBe(0);
  }
});

it('the veils stand on a tile that repeats, and are looked at again only when the camera has moved on', () => {
  const w = world();
  for (let i = 0; i < SPINDRIFT.veils; i++) {
    const [x, z] = veilSpot(i);
    expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(SPINDRIFT.tile);
    expect(z).toBeGreaterThanOrEqual(0); expect(z).toBeLessThan(SPINDRIFT.tile);
  }
  const s = new Spindrift(w.geo);
  const mesh = s.group.getObjectByName('veils') as THREE.Mesh;
  expect((mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(SPINDRIFT.veils);
  // on a snow patch in Hroth's lowland
  const eye = { x: 96, z: -992 };
  s.update(1, eye, new THREE.Color(1, 1, 1));
  let on = 0;
  for (let i = 0; i < SPINDRIFT.veils; i++) {
    const [x, , z, drift] = s.at.subarray(i * 4, i * 4 + 4);
    // the nearest copy of its spot
    expect(Math.abs(x - eye.x)).toBeLessThanOrEqual(SPINDRIFT.tile / 2 + 0.01);
    expect(Math.abs(z - eye.z)).toBeLessThanOrEqual(SPINDRIFT.tile / 2 + 0.01);
    expect(drift).toBeCloseTo(driftAt(w.geo, x, z), 2);
    if (drift > 0) on++;
  }
  expect(on).toBeGreaterThan(10);
  expect(s.group.visible).toBe(true);
  // standing still nothing is looked at again; a few steps on, only the veils at the tile's edge
  expect(s.settle(eye.x, eye.z)).toBe(0);
  const moved = s.settle(eye.x + 8, eye.z);
  expect(moved).toBeGreaterThan(0);
  expect(moved).toBeLessThan(SPINDRIFT.veils * 0.25);
  // nothing is drawn where no snow lies, or under the ground
  const town = SITES.find(t => t.id === 'town0')!;
  s.update(2, { x: town.x + 60, z: town.z }, new THREE.Color(1, 1, 1));
  expect(s.group.visible).toBe(false);
  s.update(3, eye, new THREE.Color(1, 1, 1), false);
  expect(s.group.visible).toBe(false);
});
