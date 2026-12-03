import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { SITES } from '../src/game/geo';
import { Life } from '../src/render/life';
import { SHOWER_EVERY, easeWeather, easeWet, rainOver, showerAt } from '../src/render/weather';
import { rainLevel } from '../src/ui/audio';

const w = new World(7, { headless: true, populate: false });

it('showers come and go on the world clock: fair at the start, raining a small part of the time', () => {
  expect(showerAt(0)).toBe(0);
  let wet = 0, pouring = 0, showers = 0, was = 0, longest = 0, run = 0;
  const span = SHOWER_EVERY * 60;
  for (let t = 0; t < span; t++) {
    const r = showerAt(t);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
    // it builds and passes; it never switches on
    expect(Math.abs(r - was)).toBeLessThan(0.05);
    if (r > 0.05) { wet++; run++; longest = Math.max(longest, run); } else run = 0;
    if (r > 0.9) pouring++;
    if (r > 0.05 && was <= 0.05) showers++;
    was = r;
  }
  expect(wet / span).toBeGreaterThan(0.05);
  expect(wet / span).toBeLessThan(0.25);
  expect(pouring).toBeGreaterThan(0);
  // a shower every quarter of an hour or so, none longer than a few minutes
  expect(showers).toBeGreaterThan(10);
  expect(showers).toBeLessThan(45);
  expect(longest).toBeLessThan(SHOWER_EVERY / 2);
  // and the same whenever it is asked
  expect(showerAt(12345.6)).toBe(showerAt(12345.6));
});

it('it rains on the lowlands, never in Hroth or on the heights, where it snows', () => {
  const town = (realm: number) => SITES.find((s) => s.kind === 'town' && s.realm === realm)!;
  expect(rainOver(w.geo, town(0).x, town(0).z)).toBe(1);
  expect(rainOver(w.geo, town(1).x, town(1).z)).toBe(1);
  expect(rainOver(w.geo, town(2).x, town(2).z)).toBe(0);
  let peaks = 0;
  for (let x = -1100; x <= 1100; x += 40) for (let z = -1100; z <= 1100; z += 40) {
    if (w.geo.height(x, z) < 60) continue;
    peaks++;
    expect(rainOver(w.geo, x, z)).toBe(0);
  }
  expect(peaks).toBeGreaterThan(5);
});

it('rain eases in, and the ground wets quickly and dries slowly', () => {
  let rain = 0;
  rain = easeWeather(rain, 1, 0.016);
  expect(rain).toBeGreaterThan(0);
  expect(rain).toBeLessThan(0.02);
  for (let i = 0; i < 60 * 20; i++) rain = easeWeather(rain, 1, 0.016);
  expect(rain).toBeGreaterThan(0.99);
  // a stalled frame never overshoots
  expect(easeWeather(0, 1, 30)).toBe(1);
  let wet = 0, dry = 1;
  for (let i = 0; i < 60 * 5; i++) { wet = easeWet(wet, 1, 0.016); dry = easeWet(dry, 0, 0.016); }
  expect(wet).toBeGreaterThan(0.9);
  expect(dry).toBeGreaterThan(0.8);
  expect(easeWet(1, 0, 600)).toBe(0);
  // the sound follows: silent when fair, louder as it comes on
  expect(rainLevel(0)).toBe(0);
  expect(rainLevel(1)).toBeGreaterThan(rainLevel(0.3));
  expect(rainLevel(1)).toBeLessThan(0.2);
});

it('rain, leaves and seeds are one draw each, and show only when there is some', () => {
  const life = new Life(w);
  for (const name of ['rain', 'falling leaves', 'drifting seeds']) expect(life.group.children.filter((c) => c.name === name)).toHaveLength(1);
  const town = SITES.find((s) => s.kind === 'town' && s.realm === 0)!;
  const eye = new THREE.Vector3(town.x + 120, 20, town.z + 60), white = new THREE.Color(1, 1, 1);
  life.update(0.016, 1, eye, eye, 800, 1, 0, white, false);
  expect(life.rain.visible).toBe(false);
  life.rainfall = 0.8;
  life.update(0.016, 1.016, eye, eye, 800, 1, 0, white, false);
  expect(life.rain.visible).toBe(true);
  // birds roost and butterflies shelter
  expect(life.birds.visible).toBe(false);
  expect(life.butterflies.visible).toBe(false);
  // a drop is a head and a tail at the same place in the box, told apart by the second number
  const pos = life.rain.geometry.attributes.position, kind = life.rain.geometry.attributes.kind;
  expect(pos.count % 2).toBe(0);
  for (let i = 0; i < 40; i += 2) {
    expect(pos.getX(i)).toBe(pos.getX(i + 1));
    expect(pos.getY(i)).toBe(pos.getY(i + 1));
    expect(kind.getY(i)).toBe(0);
    expect(kind.getY(i + 1)).toBe(1);
  }
  // underground there is no weather at all
  life.update(0.016, 1.03, eye, eye, 800, 1, 0, white, true);
  expect(life.group.visible).toBe(false);
});
