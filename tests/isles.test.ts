import { afterEach, describe, expect, it } from 'vitest';
import { ISLES, ISLE_POINTS, ISLE_TRAILS, ISLE_DEEP, ISLE_ARRIVAL, inIsles, isleHeight, islePoint, isleRoute, clearWalk, previewIsles, islesOpen } from '../src/game/isles';
import { World } from '../src/game/world';
import { Geo, WORLD_R, siteById } from '../src/game/geo';
import { DUNGEONS, TRIAL_DUNGEONS, dungeonAt } from '../src/game/dungeon';
import { classFor } from '../src/game/data';
import { BUILDS, autoSpec } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import type { Entity } from '../src/game/types';

const SEEDS = [7, 1234, 99, 31337];

/** Whether a hero can walk a straight line: wadeable all the way, and no climb too steep for a player. */
function walkable(seed: number, ax: number, az: number, bx: number, bz: number) {
  const h = (x: number, z: number) => isleHeight(x, z, seed);
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
  let px = ax, pz = az, worst = { slope: 0, low: Infinity };
  for (let i = 1; i <= n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
    const h0 = h(px, pz), h1 = h(x, z), step = Math.hypot(x - px, z - pz);
    worst.low = Math.min(worst.low, h1);
    if (h1 > 12) worst.slope = Math.max(worst.slope, (h1 - h0) / step);
    px = x; pz = z;
  }
  return worst;
}

describe('the Shattered Isles plan', () => {
  for (const seed of SEEDS) {
    it(`every point stands on dry land and every trail can be walked, seed ${seed}`, () => {
      for (const p of ISLE_POINTS) {
        expect(inIsles(p.x, p.z), p.id).toBe(true);
        expect(isleHeight(p.x, p.z, seed), p.id).toBeGreaterThan(0.3);
      }
      for (const [a, b] of ISLE_TRAILS) {
        const p = islePoint(a), q = islePoint(b);
        const w = walkable(seed, p.x, p.z, q.x, q.z);
        expect(w.low, `${a}-${b} wades no deeper than the shelf`).toBeGreaterThan(ISLE_DEEP);
        expect(w.slope, `${a}-${b} is never too steep to climb`).toBeLessThan(1.25);
      }
    });
  }

  it('routes along the trails round water in the way', () => {
    const h = (x: number, z: number) => isleHeight(x, z, 7);
    const a = islePoint('headland'), b = islePoint('islet');
    // Gannet Head looks across open water at the skerry; the way there is round by the temple and the spit
    expect(clearWalk(h, a.x, a.z, b.x, b.z)).toBe(false);
    let x = a.x, z = a.z;
    for (let i = 0; i < 4000 && Math.hypot(x - b.x, z - b.z) > 2; i++) {
      const w = isleRoute(h, x, z, b.x, b.z);
      const d = Math.hypot(w.x - x, w.z - z);
      const s = Math.min(1, d);
      x += (w.x - x) / d * s; z += (w.z - z) / d * s;
      expect(h(x, z)).toBeGreaterThan(ISLE_DEEP);
    }
    expect(Math.hypot(x - b.x, z - b.z)).toBeLessThan(2);
  });
});

describe('where the isles are', () => {
  it('is one square of its own, clear of the mainland, its sea and every dungeon', () => {
    for (let x = -WORLD_R * 1.2; x <= WORLD_R * 1.2; x += 20) for (let z = -WORLD_R * 1.2; z <= WORLD_R * 1.2; z += 20) {
      expect(inIsles(x, z)).toBe(false);
    }
    for (const d of [...DUNGEONS, ...TRIAL_DUNGEONS]) {
      for (const [x, z] of [[d.ox - 60, d.oz - 120], [d.ox + 260, d.oz + 190], [d.ox - 60, d.oz + 190], [d.ox + 260, d.oz - 120]]) expect(inIsles(x, z), d.id).toBe(false);
    }
    for (const p of ISLE_POINTS) expect(dungeonAt(p.x, p.z), p.id).toBeUndefined();
    // the corners of the square are the edge, and just past them is not the isles
    expect(inIsles(ISLES.x - ISLES.half, ISLES.z + ISLES.half)).toBe(true);
    expect(inIsles(ISLES.x - ISLES.half - 1, ISLES.z)).toBe(false);
    expect(inIsles(ISLES.x, ISLES.z + ISLES.half + 1)).toBe(false);
    // far enough from the rim that the mainland's fog hides it (fog ends at 900 m)
    expect(Math.abs(ISLES.x) - ISLES.half - WORLD_R).toBeGreaterThan(900);
  });

  it('has its own ground and zone, and leaves the mainland’s as they were', () => {
    const g = new Geo(7);
    for (const p of ISLE_POINTS) {
      expect(g.height(p.x, p.z)).toBe(isleHeight(p.x, p.z, 7));
      const zone = g.zoneAt(p.x, p.z);
      expect(zone.kind).toBe('isles');
      expect(zone.realm).toBe(-1);
      if (p.kind !== 'trail') expect(zone.name).toBe(p.name);
    }
    expect(g.zoneAt(0, 0).kind).toBe('frontier');
    expect(g.zoneAt(siteById('town1').x, siteById('town1').z).kind).toBe('home');
    // out at sea the bed is deep, and nobody stands lower than wading depth
    expect(g.height(ISLES.x - ISLES.half + 5, ISLES.z)).toBeLessThan(ISLE_DEEP);
    expect(g.standY(ISLES.x - ISLES.half + 5, ISLES.z)).toBeCloseTo(-0.9);
  });
});

/** A level 20 Warden with three companions, on seed `seed`. */
function party(seed: number) {
  const w = new World(seed, { headless: true });
  const cls = classFor(0, 'tank');
  const ch = World.newChar('Islander', 0, cls, seed);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 20, { slot: s, rarity: 1, quality: 0.93 });
  ch.copper = 1e6;
  const p = w.spawnPlayer(ch);
  for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
  return { w, p, ch };
}

/** Walks the player through the plan's points in order, checking the whole party at every tick. */
function walkPoints(w: World, p: Entity, ids: string[], check: () => void) {
  const dt = 0.05;
  for (const id of ids) {
    const goal = islePoint(id);
    for (let i = 0; i < 20 * 240 && Math.hypot(goal.x - p.x, goal.z - p.z) > 2; i++) {
      const wp = w.route(p, goal.x, goal.z);
      w.moveToward(p, wp.x, wp.z, dt);
      w.tick(dt);
      check();
    }
    expect(Math.hypot(goal.x - p.x, goal.z - p.z), `reached ${id}`).toBeLessThan(2);
  }
}

describe('a party on the isles', () => {
  afterEach(() => previewIsles(false));

  it('stay closed to players until launch, and a hero saved there wakes in town', () => {
    expect(islesOpen()).toBe(false);
    const { w, p, ch } = party(7);
    expect(w.toIsles()).toMatch(/No ship/);
    expect(inIsles(p.x, p.z)).toBe(false);
    // a hero saved on the isles during a preview
    const saved = { ...ch, x: ISLE_ARRIVAL.x, z: ISLE_ARRIVAL.z, party: [] };
    const w2 = new World(7, { headless: true });
    const q = w2.spawnPlayer(saved);
    const town = siteById('town0');
    expect(inIsles(q.x, q.z)).toBe(false);
    expect(Math.hypot(q.x - town.x, q.z - town.z)).toBeLessThan(20);
    expect(saved.x).toBe(q.x);
  });

  for (const seed of [7, 1234]) {
    it(`goes over, walks the coast loop and the way to the cave together, and comes home, seed ${seed}`, () => {
      previewIsles();
      const { w, p } = party(seed);
      const ids = () => [p, ...w.companions()].map((e) => e.id);
      expect(w.companions()).toHaveLength(3);
      // a fight on the mainland goes no further than the shore
      p.target = w.list.find((e) => e.kind === 'mob')?.id ?? null;
      expect(w.toIsles()).toBeNull();
      expect(p.target).toBeNull();
      expect(inIsles(p.x, p.z)).toBe(true);
      expect(w.zoneAt(p.x, p.z).name).toBe('Ashfall Landing');
      expect(w.companions()).toHaveLength(3);
      expect(new Set(ids()).size).toBe(4);
      for (const c of w.companions()) {
        expect(inIsles(c.x, c.z), c.name).toBe(true);
        expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(8);
        expect(c.target).toBeNull();
      }
      const check = () => {
        for (const e of [p, ...w.companions()]) {
          expect(inIsles(e.x, e.z), e.name).toBe(true);
          expect(w.geo.height(e.x, e.z), `${e.name} wades no deeper than the shelf`).toBeGreaterThan(ISLE_DEEP - 0.5);
        }
        // nothing from the mainland follows: no creature anywhere near but the isles' own (isleCamps.ts)
        w.near(p.x, p.z, 400, (e) => { if (e.kind !== 'companion' && e.kind !== 'player' && !e.mob?.isles) throw new Error(`${e.name} on the isles`); });
      };
      // the coast loop, round Gannet Head and back to the landing
      walkPoints(w, p, ['coast_west', 'fort', 'cove_north', 'clearing_north', 'temple', 'cove_east', 'headland', 'clearing_south', 'landing'], check);
      // the interior way to the cave mouth
      walkPoints(w, p, ['forest', 'cave'], check);
      for (let i = 0; i < 20 * 8; i++) w.tick(0.05);
      for (const c of w.companions()) expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(14);
      // saved while there: the save says the isles
      const save = w.dump();
      expect(inIsles(save.x, save.z)).toBe(true);
      // home again
      expect(w.fromIsles()).toBeNull();
      expect(inIsles(p.x, p.z)).toBe(false);
      expect(w.zoneAt(p.x, p.z).kind).toBe('home');
      expect(w.companions()).toHaveLength(3);
      expect(new Set(ids()).size).toBe(4);
      for (const c of w.companions()) expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(8);
    }, 120000);
  }

  it('keeps everyone inside: no walking out to sea or off the square', () => {
    previewIsles();
    const { w, p } = party(7);
    expect(w.toIsles()).toBeNull();
    // straight out to sea from the landing, for a minute
    for (let i = 0; i < 20 * 60; i++) {
      w.moveToward(p, ISLES.x - 5000, ISLES.z + 2000, 0.05);
      w.tick(0.05);
      expect(w.geo.height(p.x, p.z)).toBeGreaterThan(ISLE_DEEP - 0.5);
    }
    expect(inIsles(p.x, p.z)).toBe(true);
    // put out at sea (a bad teleport), a hero can only come back toward land
    p.x = ISLES.x - ISLES.half + 3;
    p.z = ISLES.z;
    for (let i = 0; i < 20 * 30; i++) {
      w.moveToward(p, ISLES.x - 9000, ISLES.z, 0.05);
      w.tick(0.05);
      expect(inIsles(p.x, p.z)).toBe(true);
    }
  });

  it('cannot see across to the mainland, and a hero who dies there wakes at the landing', () => {
    previewIsles();
    const { w, p } = party(7);
    const town = { x: p.x, z: p.z };
    expect(w.toIsles()).toBeNull();
    expect(w.los(p, town)).toBe(false);
    expect(w.los(p, islePoint('summit'))).toBe(true);
    expect(w.bindPoint().name).toBe('Ashfall Landing');
    previewIsles(false);
    expect(w.bindPoint().name).not.toBe('Ashfall Landing');
  });
});
