import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { DUNGEONS } from '../src/game/dungeon';
import { ROADS, SITES, WATER_Y } from '../src/game/geo';
import { Footsteps, STRIDE, VARIANTS, treadAt, type Tread } from '../src/ui/footsteps';

const w = new World(7, { headless: true, populate: false });
const road = ROADS.flat().find((p) => SITES.every((s) => Math.hypot(p.x - s.x, p.z - s.z) > 60) && w.geo.height(p.x, p.z) > 2)!;
const hero = (x: number, z: number, vy = 0, dead = false) => ({ x, z, vy, dead });

/** Walk east from the road at a speed, for a time, at a frame rate; count the steps. */
function walk(f: Footsteps, speed: number, seconds: number, fps: number, from = 0) {
  let steps = 0;
  const frames = Math.round(seconds * fps);
  for (let i = 0; i <= frames; i++) if (f.update(hero(road.x + from + (speed * i) / fps, road.z), w.geo)) steps++;
  return steps;
}

it('the ground underfoot is what the player sees there', () => {
  const found = new Set<Tread>();
  for (let x = -1500; x <= 1500; x += 25) for (let z = -1500; z <= 1500; z += 25) {
    const t = treadAt(w.geo, x, z);
    if (t) found.add(t);
    const h = w.geo.height(x, z);
    if (h < WATER_Y - 0.9) expect(t).toBeNull();
    else if (h < WATER_Y + 0.05) expect(t).toBe('water');
  }
  expect([...found].sort()).toEqual(['earth', 'grass', 'snow', 'stone', 'water']);
  expect(treadAt(w.geo, road.x, road.z)).toBe('earth');
  // every dungeon is flagged underfoot, whatever the land above it is
  for (const d of DUNGEONS) expect(treadAt(w.geo, d.ox + 10, d.oz)).toBe('stone');
});

it('steps come with the ground covered, so running is quicker than walking and the frame rate does not matter', () => {
  const run = walk(new Footsteps(), 7.2, 10, 60), stroll = walk(new Footsteps(), 2.5, 10, 60);
  expect(run).toBe(Math.floor(72 / STRIDE));
  expect(stroll).toBe(Math.floor(25 / STRIDE));
  expect(run).toBeGreaterThan(stroll * 2);
  // the same ground at 15 frames a second gives the same steps, give or take one
  expect(Math.abs(walk(new Footsteps(), 7.2, 10, 15) - run)).toBeLessThanOrEqual(1);
  // and at a run it is a brisk, not a frantic, pace
  expect(run / 10).toBeGreaterThan(2.5);
  expect(run / 10).toBeLessThan(4.5);
});

it('standing still, in the air or dead, no foot lands', () => {
  const f = new Footsteps();
  for (let i = 0; i < 200; i++) expect(f.update(hero(road.x, road.z), w.geo)).toBeNull();
  // a whole jump, moving all the while
  let x = road.x;
  for (let i = 0; i < 40; i++) expect(f.update(hero((x += 0.12), road.z, 6.5 - i * 0.3), w.geo)).toBeNull();
  // coming down is one step, a landing
  const down = f.update(hero((x += 0.12), road.z), w.geo);
  expect(down?.landing).toBe(true);
  expect(f.update(hero((x += 0.12), road.z), w.geo)).toBeNull();
  for (let i = 0; i < 100; i++) expect(f.update(hero((x += 0.12), road.z, 0, true), w.geo)).toBeNull();
  expect(f.update(undefined, w.geo)).toBeNull();
});

it('a stalled frame, a journey or a doorway is never a burst of steps', () => {
  const f = new Footsteps();
  walk(f, 7.2, 1, 60);
  // a frame that covered three strides is still one step
  let steps = 0;
  if (f.update(hero(road.x + 7.2 + STRIDE * 1.4, road.z), w.geo)) steps++;
  if (f.update(hero(road.x + 7.2 + STRIDE * 1.4 + 0.1, road.z), w.geo)) steps++;
  expect(steps).toBe(1);
  // across the map: nothing, and nothing owed afterwards
  expect(f.update(hero(road.x + 900, road.z + 300), w.geo)).toBeNull();
  expect(f.update(hero(road.x + 900.1, road.z + 300), w.geo)).toBeNull();
});

it('feet alternate, and no sound comes twice running', () => {
  const f = new Footsteps();
  const got: { foot: number; variant: number }[] = [];
  for (let i = 0; got.length < 40; i++) { const s = f.update(hero(road.x + i * 0.12, road.z), w.geo); if (s) got.push(s); }
  for (let i = 1; i < got.length; i++) {
    expect(got[i].foot).not.toBe(got[i - 1].foot);
    expect(got[i].variant).not.toBe(got[i - 1].variant);
    expect(got[i].variant).toBeLessThan(VARIANTS);
  }
  expect(new Set(got.map((s) => s.variant)).size).toBe(VARIANTS);
});
