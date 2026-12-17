import * as THREE from 'three';
import { expect, it } from 'vitest';
import { DUNGEONS } from '../src/game/dungeon';
import { boltFlight, boltFx, lookOf } from '../src/render/spellFx';
import { SpellLights } from '../src/render/spellLights';

const point = (x = 0, z = 0) => new THREE.Vector3(x, 2, z);
const clear = () => false;
const active = (pool: SpellLights) => pool.lights.filter(l => l.intensity > 0);

it('follows a moving bolt on its arc, peaks at contact and leaves the light there to fade', () => {
  const pool = new SpellLights();
  const start = point(), target = point(12);
  const fx = boltFx('void', start, () => target, true, 7, false, pool.bolt('void', true, true, point()));
  const fly = boltFlight(12) / fx.dur;
  target.z = 4;
  fx.update(fly / 2);
  pool.update(0.05, start, 1, false, clear);
  const [lamp] = active(pool), flight = lamp.intensity;
  expect(lamp.position.x).toBeCloseTo(6);
  expect(lamp.position.z).toBeCloseTo(2);
  expect(lamp.position.y).toBeGreaterThan(start.y);
  expect(lamp.color).toEqual(new THREE.Color(lookOf('void').glow));
  fx.update(fly);
  pool.update(0.05, start, 1, false, clear);
  const contact = lamp.position.clone();
  expect(contact.distanceTo(target)).toBeLessThan(1.1);
  expect(contact.x).toBeLessThan(target.x);
  expect(contact.y).toBeGreaterThan(target.y);
  const peak = lamp.intensity;
  expect(peak).toBeGreaterThan(flight);
  target.x += 5;
  fx.update(0.9);
  pool.update(0.1, start, 1, false, clear);
  expect(lamp.position).toEqual(contact);
  expect(lamp.intensity).toBeLessThan(peak);
  pool.update(0.25, start, 1, false, clear);
  expect(active(pool)).toHaveLength(0);
  fx.dispose();
});

it('dims a resisted bolt without a contact flash and expires abandoned flights', () => {
  const pool = new SpellLights();
  const miss = pool.bolt('fire', true, false, point())!;
  const intensities = [0.4, 0.8, 1].map(k => {
    miss(point(10 * k), k);
    pool.update(0.04, point(), 1, false, clear);
    return pool.lights[0].intensity;
  });
  expect(intensities[0]).toBeGreaterThan(intensities[1]);
  expect(intensities[1]).toBeGreaterThan(0);
  expect(intensities[2]).toBe(0);
  pool.bolt('fire', true, true, point())!(point(3), 0.4);
  pool.update(0.05, point(), 1, false, clear);
  pool.update(1, point(), 1, false, clear);
  expect(active(pool)).toHaveLength(0);
});

it('keeps nearby player hits, merges co-located flashes and holds the same shader budget', () => {
  const pool = new SpellLights(), slots = pool.lights.slice();
  for (const x of [1, 1.5, 5, 10]) pool.impact(point(x), 'cold', false);
  pool.impact(point(12), 'lightning', true);
  pool.update(0.05, point(), 1, false, clear);
  expect(active(pool).map(l => l.position.x)).toEqual([12, 1]);
  expect(pool.lights[0].color.getHex()).toBe(0x92baff);
  pool.update(0.05, point(), 1, true, clear);
  expect(active(pool).map(l => l.position.x)).toEqual([12]);
  pool.update(1, point(), 1, false, clear);
  expect(active(pool)).toHaveLength(0);
  expect(pool.lights).toHaveLength(2);
  pool.lights.forEach((l, i) => { expect(l).toBe(slots[i]); expect(l.visible).toBe(true); });
});

it('avoids switching between similarly ranked casts when the hero shifts slightly', () => {
  const pool = new SpellLights();
  pool.impact(point(-4), 'fire', false);
  pool.impact(point(4), 'cold', false);
  for (const x of [-0.1, 0.1, -0.1]) {
    pool.update(0.02, point(x), 1, true, clear);
    expect(active(pool)[0].position.x).toBe(-4);
  }
});

it('uses less light in daylight, none far away or with reduced motion', () => {
  const pool = new SpellLights();
  pool.impact(point(50), 'fire', true);
  pool.impact(point(5), 'cold', false);
  pool.update(0, point(), 0, false, clear);
  const day = active(pool)[0].intensity;
  pool.update(0, point(), 1, false, clear);
  expect(active(pool)).toHaveLength(1);
  expect(active(pool)[0].intensity).toBeGreaterThan(day);
  const reduced = new SpellLights(true);
  expect(reduced.bolt('void', true, true, point())).toBeUndefined();
  reduced.impact(point(), 'lightning', false);
  reduced.update(0.05, point(), 1, false, clear);
  expect(reduced.lights).toHaveLength(0);
});

it('respects unexplored floor and walls, and clears even if a flying effect updates after travel', () => {
  const pool = new SpellLights();
  const { ox, oz } = DUNGEONS[0];
  const hall = point(ox, oz), passage = point(ox + 17, oz);
  pool.impact(point(ox + 13, oz), 'fire', true);
  pool.impact(point(ox + 13, oz + 6), 'cold', false); // solid rock
  pool.update(0.05, hall, 1, false, () => true);
  expect(active(pool)).toHaveLength(0);
  pool.update(0.05, hall, 1, false, clear);
  expect(active(pool)).toHaveLength(1);
  const move = pool.bolt('fire', false, true, hall)!;
  move(hall, 0.5);
  pool.update(0.05, passage, 1, false, clear);
  expect(active(pool)).toHaveLength(0);
  move(passage, 1);
  pool.update(0.05, passage, 1, false, clear);
  expect(active(pool)).toHaveLength(0);
  pool.impact(passage, 'fire', true);
  pool.update(0.05, passage, 1, false, clear);
  pool.update(0.05, point(), 0, false, clear);
  expect(active(pool)).toHaveLength(0);
});

it('does not restart the flash when a lingering bolt updates its burst', () => {
  const pool = new SpellLights();
  const start = point(), end = point(8);
  const fx = boltFx('energy', start, () => end, true, 9, false, pool.bolt('energy', true, true, start));
  let last = Infinity;
  for (const k of [0.4, 0.55, 0.7, 0.85, 1]) {
    fx.update(k);
    pool.update(0.1, start, 1, false, clear);
    const brightness = pool.lights[0].intensity;
    expect(brightness).toBeLessThan(last);
    last = brightness;
  }
  expect(active(pool)).toHaveLength(0);
  fx.dispose();
});
