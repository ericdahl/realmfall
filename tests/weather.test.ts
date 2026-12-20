import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DAY_SECONDS, DAY_START, World } from '../src/game/world';
import { SITES } from '../src/game/geo';
import { Life } from '../src/render/life';
import { ValleyFog } from '../src/render/valleyFog';
import { EVENT_PEAK, skyMoment, skySlot, SHOWER_EVERY, STRIKE_GAP, Storm, easeWeather, easeWet, flashAt, mistAt, rainOver, rainbowAt, showerAt } from '../src/render/weather';
import { rainLevel, thunderRoll } from '../src/ui/audio';
import { Rng } from '../src/game/rng';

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

describe('what the rain leaves behind', () => {
  it('stands a rainbow only after rain, by day, under a low sun', () => {
    expect(rainbowAt(1, 0, 1, 0.3)).toBeGreaterThan(0.9);
    // still pouring, dry ground, night, a sun below the horizon, a sun too high
    expect(rainbowAt(1, 1, 1, 0.3)).toBe(0);
    expect(rainbowAt(0, 0, 1, 0.3)).toBe(0);
    expect(rainbowAt(1, 0, 0, 0.3)).toBe(0);
    expect(rainbowAt(1, 0, 1, -0.1)).toBe(0);
    expect(rainbowAt(1, 0, 1, 0.7)).toBe(0);
    for (let wet = 0; wet <= 1; wet += 0.1) for (let rain = 0; rain <= 1; rain += 0.1) {
      const b = rainbowAt(wet, rain, 1, 0.3);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
    }
  });

  it('lays mist at dawn and none the rest of the day', () => {
    expect(mistAt(0.25)).toBeGreaterThan(0.9);
    for (const f of [0, 0.1, 0.4, 0.5, 0.75, 0.9]) expect(mistAt(f)).toBe(0);
    // it comes and goes without a jump
    for (let f = 0; f < 1; f += 0.001) expect(Math.abs(mistAt(f + 0.001) - mistAt(f))).toBeLessThan(0.03);
  });

  it('keeps a lightning flash short: two pulses and done in about half a second', () => {
    expect(flashAt(0)).toBe(1);
    expect(flashAt(-1)).toBe(0);
    expect(flashAt(0.7)).toBe(0);
    expect(flashAt(0.15)).toBeLessThan(0.15);
    expect(flashAt(0.17)).toBeGreaterThan(0.4);
    expect(flashAt(0.55)).toBeLessThan(0.02);
  });
});

describe('thunderstorms', () => {
  const rand = () => { const r = new Rng(99); return () => r.next(); };

  it('never strike in fair weather or light rain', () => {
    const storm = new Storm();
    const next = rand();
    for (const rain of [0, 0.3, 0.55]) for (let i = 0; i < 20 * 600; i++) {
      expect(storm.update(0.05, rain, next)).toBeNull();
      expect(storm.flash).toBe(0);
    }
  });

  it('strike now and then while it pours, each followed by its thunder, never in a strobe', () => {
    const storm = new Storm();
    const next = rand();
    let flashes = 0, thunders = 0, lit = false, lastFlash = -99, awaiting = 0;
    for (let i = 0; i < 20 * 600; i++) {
      const t = i * 0.05;
      const near = storm.update(0.05, 1, next);
      if (storm.flash > 0.2 && !lit) {
        // strikes keep their distance from one another
        expect(t - lastFlash).toBeGreaterThan(STRIKE_GAP[0] - 0.1);
        lastFlash = t;
        flashes++;
        awaiting++;
      }
      lit = storm.flash > 0.02;
      if (near !== null) {
        expect(near).toBeGreaterThanOrEqual(0);
        expect(near).toBeLessThanOrEqual(1);
        // thunder never comes before its lightning, nor more than six seconds after
        expect(t - lastFlash).toBeGreaterThan(0.2);
        expect(t - lastFlash).toBeLessThan(6.2);
        thunders++;
        awaiting--;
      }
      expect(storm.flash).toBeLessThanOrEqual(1.6);
      expect(awaiting).toBeLessThanOrEqual(1);
    }
    // ten minutes of downpour: a strike every 9 to 26 seconds
    expect(flashes).toBeGreaterThan(20);
    expect(flashes).toBeLessThan(70);
    expect(thunders).toBeGreaterThanOrEqual(flashes - 1);
  });

  it('lets the last thunder arrive after the rain has eased', () => {
    const storm = new Storm();
    let heard = 0;
    // every strike falls far off
    for (let i = 0; i < 200; i++) if (storm.update(0.05, 1, () => 0) !== null) heard++;
    expect(storm.flash).toBeGreaterThanOrEqual(0);
    const before = heard;
    for (let i = 0; i < 200; i++) if (storm.update(0.05, 0, () => 0) !== null) heard++;
    expect(heard).toBeGreaterThanOrEqual(Math.max(1, before));
  });

  it('rolls longer from far off', () => {
    expect(thunderRoll(0)).toBeGreaterThan(thunderRoll(1));
    expect(thunderRoll(5)).toBe(thunderRoll(1));
  });
});

describe('cosmetic weather on the world clock', () => {
  it('spaces events by three quiet days, with infrequent eclipses', () => {
    let eclipses = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let previous = -4;
      for (let day = 0; day < 100; day++) {
        const event = skySlot(seed, day);
        if (!event) continue;
        expect(day - previous).toBeGreaterThanOrEqual(4);
        previous = day;
        if (event === 'eclipse') eclipses++;
      }
    }
    expect(eclipses).toBeGreaterThan(10);
    expect(eclipses).toBeLessThan(80);
  });

  it('replays two weeks without changing weather, clock or the simulation RNG', () => {
    const control = new World(7, { headless: true, populate: false });
    const sample = new World(7, { headless: true, populate: false });
    const seen = new Set<string>();
    for (let t = 0; t < 14 * DAY_SECONDS; t += 17) {
      sample.t = control.t = t;
      const day = Math.floor(t / DAY_SECONDS + DAY_START);
      const rain = showerAt(t) * rainOver(sample.geo, -730, 410);
      const moment = skyMoment(sample.seed, day, sample.dayFrac(), -730, 410, rain, true);
      if (moment) seen.add(day + ':' + moment.kind);
      expect(sample.t).toBe(control.t);
      expect(sample.dayFrac()).toBe(control.dayFrac());
      expect(sample.rng.next()).toBe(control.rng.next());
    }
    expect(seen).toContain('2:fog');
    expect(seen).toContain('10:meteors');
  });

  it('fades at sector edges and in rain, and reconstructs immediately on travel or reload', () => {
    const f = EVENT_PEAK.aurora;
    const at = (x: number, z: number, rain = 0, outside = true) => skyMoment(7, 26, f, x, z, rain, outside);
    const peak = at(0, -745);
    expect(peak).toMatchObject({ kind: 'aurora', strength: 1 });
    expect(at(0, -745, 0.3)!.strength).toBeLessThan(1);
    expect(at(0, -745, 0.8)).toBeUndefined();
    expect(at(0, -745, 0, false)).toBeUndefined();
    expect(at(600, 380)).toBeUndefined();
    expect(at(300, -200)!.strength).toBeGreaterThan(0);
    expect(at(300, -200)!.strength).toBeLessThan(1);
    expect(at(0, -745)).toEqual(peak);
    expect(skyMoment(7, 26, 0.9, 0, -745, 0, true)!.strength).toBeLessThan(1);
    expect(skyMoment(7, 26, 0.85, 0, -745, 0, true)).toBeUndefined();
    expect(skyMoment(7, 126, EVENT_PEAK.eclipse, 0, 0, 0, true)?.kind).toBe('eclipse');
  });

  it('reuses the valley banks and clears them indoors and between events', () => {
    const fog = new ValleyFog(), camera = new THREE.Vector3(-730, 20, 410);
    fog.update(w.geo, camera, 1, 0, false);
    expect(fog.mesh.visible).toBe(true);
    const matrix = fog.mesh.instanceMatrix, version = matrix.version;
    expect(fog.mesh.count).toBeLessThanOrEqual(81);
    fog.update(w.geo, camera, 0.8, 10, false);
    expect(matrix.version).toBe(version);
    fog.update(w.geo, camera, 0, 20, false);
    expect(fog.mesh.visible).toBe(false);
    fog.update(w.geo, camera.set(600, 5, 300), 1, 40, true);
    expect(matrix.version).toBeGreaterThan(version);
    expect(fog.mesh.instanceMatrix).toBe(matrix);
    expect(fog.mesh.count).toBeLessThanOrEqual(49);
  });
});
