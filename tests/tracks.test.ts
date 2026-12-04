import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { SITES, WATER_Y, roadDist, sectorOf } from '../src/game/geo';
import { groundColor, groundY } from '../src/render/terrain';
import { PRINTS, PRINT_LIFE, Tracks, footSize, trace } from '../src/render/tracks';

const attr = (t: Tracks, name: string) => (t.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute);
const shown = (t: Tracks) => (t.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;

/** A straight line of ground `long` metres to the east of the spot, every metre of which takes the print asked for. */
function stretch(w: World, what: 'snow' | 'mud' | 'none', long: number) {
  const surf = new Float32Array(6), c = new THREE.Color();
  const town = SITES.find((s) => s.id === (what === 'none' ? 'town0' : 'town2'))!;
  const takes = (x: number, z: number) => {
    const h = w.geo.height(x, z);
    surf.fill(0);
    groundColor(w.geo, x, z, h, 0, c, surf);
    return trace(surf, h, roadDist(x, z)) === what && (what !== 'none' || h > 3);
  };
  for (let r = 40; r < 400; r += 6)
    for (let a = 0; a < 6.28; a += 0.15) {
      const x = town.x + Math.cos(a) * r, z = town.z + Math.sin(a) * r;
      let ok = true;
      for (let k = -0.5; k <= long + 0.5 && ok; k += 0.25) ok = takes(x + k, z - 0.3) && takes(x + k, z + 0.3);
      if (ok) return { x, z };
    }
  throw new Error(`no ${what} to walk on`);
}

it('snow and the wet strand take a print; grass, rock, paving, roads and the lake bed do not', () => {
  // the weights are paving of each realm, rock, snow, earth
  expect(trace([0, 0, 0, 0, 0.8, 0], 30)).toBe('snow');
  expect(trace([0, 0, 0, 0, 0, 0.7], WATER_Y + 0.6)).toBe('mud');
  expect(trace([0, 0, 0, 0, 0, 0], 10)).toBe('none');
  expect(trace([0, 0, 0, 1, 0, 0], 40)).toBe('none');
  expect(trace([1, 0, 0, 0, 0, 0], 10)).toBe('none');
  // bare earth away from the water is dry, and a road is packed hard even in the snow
  expect(trace([0, 0, 0, 0, 0, 0.9], 8)).toBe('none');
  expect(trace([0, 0, 0, 0, 0.8, 0], 30, 2)).toBe('none');
  expect(trace([0, 0, 0, 0, 0, 0.8], WATER_Y - 0.3)).toBe('none');
  // bigger feet for bigger walkers, within reason
  expect(footSize(1.3)).toBeCloseTo(1, 5);
  expect(footSize(2.4)).toBeGreaterThan(footSize(1.3));
  expect(footSize(9)).toBe(2.2);
});

it('a walk across snow leaves a print a pace, left and right of the line walked, lying on the ground', () => {
  const w = new World(7, { headless: true, populate: false });
  const t = new Tracks(), from = stretch(w, 'snow', 10);
  expect(sectorOf(from.x, from.z)).toBe(2);
  // ten metres east in steps of a tenth of a metre, as frames would have it
  for (let d = 0; d <= 10.001; d += 0.1) t.tread([{ id: 1, x: from.x + d, z: from.z, r: 1.3 }], w.geo, 100 + d);
  expect(t.left).toBeGreaterThanOrEqual(12);
  expect(t.left).toBeLessThanOrEqual(14);
  expect(shown(t)).toBe(t.left);
  const at = attr(t, 'at'), born = attr(t, 'born'), lie = attr(t, 'lie');
  for (let i = 0; i < t.left; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
    // on the ground, a hand's breadth to one side of the line, toes to the east
    expect(y).toBeCloseTo(groundY(w.geo, x, z) + 0.03, 4);
    expect(Math.abs(z - from.z)).toBeCloseTo(0.13, 4);
    expect(at.getW(i)).toBeCloseTo(0, 5);
    if (i > 0) {
      // the other foot each time, a pace on
      expect(Math.sign(z - from.z)).toBe(-Math.sign(at.getZ(i - 1) - from.z));
      expect(x - at.getX(i - 1)).toBeGreaterThan(0.7);
      expect(x - at.getX(i - 1)).toBeLessThan(0.85);
    }
    // pressed into snow, at a hero's size
    expect(born.getY(i)).toBe(PRINT_LIFE.snow);
    expect(lie.getZ(i)).toBeCloseTo(1, 5);
  }
  // a jump across the map is not a walk
  const before = t.left;
  t.tread([{ id: 1, x: from.x + 300, z: from.z, r: 1.3 }], w.geo, 120);
  t.tread([{ id: 1, x: from.x + 10, z: from.z, r: 1.3 }], w.geo, 121);
  expect(t.left).toBe(before);
});

it('a walk across a meadow leaves nothing, and one along the strand leaves prints that close up sooner', () => {
  const w = new World(7, { headless: true, populate: false });
  const t = new Tracks(), meadow = stretch(w, 'none', 10);
  for (let d = 0; d <= 10.001; d += 0.1) t.tread([{ id: 1, x: meadow.x + d, z: meadow.z, r: 1.3 }], w.geo, d);
  expect(t.left).toBe(0);
  const strand = stretch(w, 'mud', 3);
  for (let d = 0; d <= 3.001; d += 0.1) t.tread([{ id: 2, x: strand.x + d, z: strand.z, r: 1.3 }], w.geo, 50 + d);
  expect(t.left).toBeGreaterThanOrEqual(3);
  expect(attr(t, 'born').getY(0)).toBe(-PRINT_LIFE.mud);
  expect(PRINT_LIFE.mud).toBeLessThan(PRINT_LIFE.snow);
});

it('the pool of prints wraps and never grows', () => {
  const w = new World(7, { headless: true, populate: false });
  const t = new Tracks(), from = stretch(w, 'snow', 10);
  // back and forth over the same ten metres until the pool has been filled twice over
  let x = 0, dir = 1, time = 0;
  while (t.left < PRINTS * 2 + 10) {
    x += dir * 0.4;
    if (x > 10 || x < 0) dir = -dir;
    t.tread([{ id: 1, x: from.x + Math.min(10, Math.max(0, x)), z: from.z, r: 1.3 }], w.geo, time += 0.1);
  }
  expect(shown(t)).toBe(PRINTS);
  expect(attr(t, 'at').count).toBe(PRINTS);
  // the newest print took the oldest one's place
  const newest = (t.left - 1) % PRINTS;
  expect(attr(t, 'born').getX(newest)).toBeCloseTo(time, 3);
});
