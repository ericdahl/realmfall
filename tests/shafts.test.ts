import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { Forest } from '../src/render/props';
import type { Pooled } from '../src/render/shade';
import { CANOPY, Canopy, SHAFTS, Shafts, shaftSpot, shaftStrength } from '../src/render/shafts';
import { groundY } from '../src/render/terrain';

const world = () => new World(7, { headless: true, populate: false });
/** A grove of crowns on a grid round a spot, `gap` metres apart. */
function grove(x: number, z: number, side = 9, gap = 6): Pooled[] {
  const out: Pooled[] = [];
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) out.push({ x: x + (i - (side - 1) / 2) * gap, z: z + (j - (side - 1) / 2) * gap, radius: 2.5, height: 5 });
  return out;
}
const SUN = new THREE.Vector3(0.5, 0.7, 0.3).normalize(), WHITE = new THREE.Color(1, 1, 1);

it('a beam wants a wood: the nearest crown within reach, standing among others', () => {
  expect(new Canopy([]).over(0, 0)).toBeNull();
  // a tree alone in a field, or a pair, throws no beams
  const lone = { x: 3, z: 0, radius: 3, height: 6 };
  expect(new Canopy([lone]).over(0, 0)).toBeNull();
  expect(new Canopy([lone, { ...lone, z: 8 }]).over(0, 0)).toBeNull();
  const trees = grove(100, -200), wood = new Canopy(trees);
  const at = wood.over(101, -199)!;
  expect(at.crown).toBe(trees.find(t => t.x === 100 && t.z === -200));
  expect(at.strength).toBe(1);
  // thinner at the wood's edge, and nothing once the last crown is out of reach
  const edge = wood.over(100 + 4 * 6 + 8, -200)!;
  expect(edge.strength).toBeGreaterThan(0);
  expect(edge.strength).toBeLessThan(1);
  expect(wood.over(100 + 4 * 6 + CANOPY.reach + 1, -200)).toBeNull();
});

it('beams show by day in fair weather, most in the mist of the morning, and not at night or in rain', () => {
  expect(shaftStrength(-0.2, 0)).toBe(0);
  expect(shaftStrength(0, 0)).toBe(0);
  expect(shaftStrength(0.5, 0)).toBe(1);
  expect(shaftStrength(0.5, 1)).toBe(0);
  expect(shaftStrength(0.5, 0.3)).toBeLessThan(0.6);
  expect(shaftStrength(0.3, 0, 1)).toBeGreaterThan(shaftStrength(0.3, 0, 0));
  // they come up with the sun
  expect(shaftStrength(0.1, 0)).toBeGreaterThan(0);
  expect(shaftStrength(0.1, 0)).toBeLessThan(1);
});

it('the beams hang from crowns near the camera, in one draw, and are looked at again only when it has moved on', () => {
  const w = world();
  for (let i = 0; i < SHAFTS.beams; i++) {
    const [x, z] = shaftSpot(i);
    expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(SHAFTS.tile);
    expect(z).toBeGreaterThanOrEqual(0); expect(z).toBeLessThan(SHAFTS.tile);
  }
  // a wood on one side of the camera and open ground on the other
  const eye = { x: -400, z: 300 }, trees = grove(eye.x - 20, eye.z, 7, 6);
  const s = new Shafts(w.geo, trees);
  const mesh = s.group.getObjectByName('beams') as THREE.Mesh, mat = mesh.material as THREE.ShaderMaterial;
  expect((mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(SHAFTS.beams);
  expect(mat.blending).toBe(THREE.AdditiveBlending);
  expect(mat.depthWrite).toBe(false);
  expect(s.group.visible).toBe(false);
  s.update(1, eye, SUN, WHITE, 1);
  expect(s.group.visible).toBe(true);
  let on = 0;
  for (let i = 0; i < SHAFTS.beams; i++) {
    const [x, y, z, strength] = s.at.subarray(i * 4, i * 4 + 4);
    if (!strength) continue;
    on++;
    // it leaves a crown near its edge, above the ground, and runs on a little into the ground below
    const d = Math.min(...trees.map(t => Math.hypot(t.x - x, t.z - z)));
    expect(d).toBeLessThanOrEqual(2.5);
    expect(d).toBeGreaterThan(1);
    const high = y - groundY(w.geo, x, z);
    expect(high).toBeGreaterThanOrEqual(3);
    expect(high).toBeLessThanOrEqual(5 * 1.2 + 0.01);
    expect(s.drop[i]).toBeCloseTo(high + 1.5, 2);
    // and only from the wood: none out on the open side
    expect(x).toBeLessThan(eye.x + 2);
  }
  expect(on).toBeGreaterThan(10);
  expect(on).toBeLessThan(SHAFTS.beams * 0.6);
  // standing still nothing is looked at again; a few metres on, only the beams whose nearest copy changed
  expect(s.settle(eye.x, eye.z)).toBe(0);
  const moved = s.settle(eye.x + 8, eye.z);
  expect(moved).toBeGreaterThan(0);
  expect(moved).toBeLessThan(SHAFTS.beams / 4);

  // nothing is drawn at night, underground, or where there is no wood
  s.update(2, eye, SUN, WHITE, 0);
  expect(s.group.visible).toBe(false);
  s.update(3, eye, SUN, WHITE, 1, false);
  expect(s.group.visible).toBe(false);
  s.update(4, eye, SUN, WHITE, 1);
  expect(s.group.visible).toBe(true);
  s.update(5, { x: eye.x + 500, z: eye.z }, SUN, WHITE, 1);
  expect(s.group.visible).toBe(false);
  // a sun on the horizon still sends its beams down at a slant
  s.update(6, eye, new THREE.Vector3(1, 0.02, 0).normalize(), WHITE, 1);
  expect(mat.uniforms.sun.value.y).toBeGreaterThan(0.4);
  expect(mat.uniforms.sun.value.length()).toBeCloseTo(1, 5);
});

it('the forest says where the crown of every tree is', () => {
  const w = world();
  const forest = new Forest(w.geo);
  expect(forest.crowns.length).toBe(forest.trees.count);
  expect(forest.crowns.length).toBeGreaterThan(2000);
  for (const c of forest.crowns) {
    expect(c.radius).toBeGreaterThan(0.5);
    expect(c.height).toBeGreaterThan(1);
  }
  // and its woods are thick enough to throw beams
  const canopy = new Canopy(forest.crowns);
  let full = 0;
  for (let k = 0; k < forest.crowns.length; k += 25) if (canopy.over(forest.crowns[k].x + 2, forest.crowns[k].z)?.strength === 1) full++;
  expect(full).toBeGreaterThan(20);
});
