import { expect, it, vi } from 'vitest';
import { Geo, WATER_Y } from '../src/game/geo';
import { deepWater, Fish, riseAt } from '../src/render/fish';

const geo = new Geo(7);
const lake = { x: -746.75, z: 318.17 };

it('spreads two fading rings and puts the fish back underwater after half a second', () => {
  let last = [0, 0];
  expect(riseAt(0).ringRadius).toEqual(last);
  for (let i = 1; i <= 100; i++) {
    const { ringRadius } = riseAt(i / 100);
    ringRadius.forEach((r, j) => expect(r).toBeGreaterThanOrEqual(last[j]));
    last = ringRadius;
  }
  expect(riseAt(1).ringAlpha).toBe(0);
  expect(riseAt(.25 / 2.4).fishY).toBeCloseTo(.35);
  expect(riseAt(.4 / 2.4).fishPitch).toBeLessThan(0);
  expect(riseAt(.25).fishY).toBeLessThan(0);
});

it('selects deep lake water and rejects the bank and shallows', () => {
  expect(deepWater(geo, lake.x, lake.z)).toBe(true);
  const bank = Array.from({ length: 400 }, (_, i) => lake.x + i / 2);
  const shallow = bank.find(x => geo.height(x, lake.z) < WATER_Y && geo.height(x, lake.z) >= WATER_Y - .8)!;
  const land = bank.find(x => geo.height(x, lake.z) > WATER_Y)!;
  expect(shallow).toBeDefined();
  expect(land).toBeDefined();
  expect(deepWater(geo, shallow, lake.z)).toBe(false);
  expect(deepWater(geo, land, lake.z)).toBe(false);
});

it('shares six slots, splashes once on landing and clears the drawing in rain or at distance', () => {
  const spray = vi.fn();
  const fish = new Fish(spray, []);
  for (let i = 0; i < 7; i++) fish.rise(lake.x, lake.z, i === 0);
  expect(spray).toHaveBeenCalledTimes(6);
  fish.update(.4, lake.x, lake.z, geo, false);
  expect(fish.group.children.filter(c => c.visible)).toHaveLength(2);
  fish.update(.15, lake.x, lake.z, geo, false);
  fish.update(.1, lake.x, lake.z, geo, false);
  expect(spray).toHaveBeenCalledTimes(7);
  expect(fish.group.children.filter(c => c.visible)).toHaveLength(1);
  fish.update(.1, lake.x+65, lake.z, geo, false);
  expect(fish.group.visible).toBe(false);
  fish.rise(lake.x, lake.z, false);
  fish.update(.1, lake.x, lake.z, geo, true);
  expect(fish.group.visible).toBe(false);
});
