import { afterEach, describe, expect, it } from 'vitest';
import { MAX_LEVEL, MOB_BY_ID, MOBS, classFor } from '../src/game/data';
import type { RealmId } from '../src/game/geo';
import { ISLE_ARRIVAL, inIsles, islePoint, previewIsles, trailDist, ISLE_TRAILS } from '../src/game/isles';
import { isleDock } from '../src/game/ferry';
import { campable, ISLE_CAMPS, ISLE_CAMP_SPECS, ISLE_FAMILY, planIsleCamps } from '../src/game/isleCamps';
import { canWear, makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

const SEEDS = [7, 1234, 99, 31337, 5, 2024];

/** A hero at `level` in Fine gear a level below, with three companions if `group`, already on the isles. */
function islander(seed: number, level = MAX_LEVEL, group = true, realm: RealmId = 0) {
  previewIsles();
  const w = new World(seed, { populate: false, headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Islander', realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  ch.copper = 1e6;
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, level - 1, { slot: s, rarity: 1, quality: 0.93 });
  const p = w.spawnPlayer(ch);
  if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
  p.x = -700; p.z = 300;
  w.gatherParty(false);
  p.lastCombat = -100;
  expect(w.toIsles()).toBeNull();
  return { w, p, cls };
}

// the camps' monsters, not the Ashwalker (isleBoss.ts)
const isleMobs = (w: World) => [...w.entities.values()].filter((e) => e.kind === 'mob' && e.mob?.isles && !e.isleBoss);

describe('where the isles’ camps stand', () => {
  afterEach(() => previewIsles(false));

  it('every camp finds ground on every seed: dry, level, off the trails, clear of the protected places and of each other', () => {
    for (const seed of SEEDS) {
      const camps = planIsleCamps(seed);
      expect(camps.map((c) => c.id), `seed ${seed}`).toEqual(ISLE_CAMP_SPECS.map((s) => s.id));
      expect(planIsleCamps(seed)).toEqual(camps);
      for (const c of camps) {
        expect(campable(seed, c.x, c.z), `${c.id} on ${seed}`).toBe(true);
        expect(inIsles(c.x, c.z)).toBe(true);
        expect(trailDist(c.x, c.z)).toBeGreaterThanOrEqual(ISLE_CAMPS.offTrail);
        const p = islePoint(c.near);
        expect(Math.hypot(c.x - p.x, c.z - p.z)).toBeLessThanOrEqual(ISLE_CAMPS.from[1] + 0.01);
        expect(Math.hypot(c.x - ISLE_ARRIVAL.x, c.z - ISLE_ARRIVAL.z)).toBeGreaterThanOrEqual(80);
        // nor by the boat home (ferry.ts)
        const dock = isleDock(seed);
        expect(Math.hypot(c.x - dock.x, c.z - dock.z)).toBeGreaterThanOrEqual(80);
        for (const k of ISLE_CAMPS.keepClear) {
          const q = islePoint(k.at);
          expect(Math.hypot(c.x - q.x, c.z - q.z), `${c.id} by ${k.at}`).toBeGreaterThanOrEqual(k.r);
        }
        for (const o of camps) if (o !== c) expect(Math.hypot(c.x - o.x, c.z - o.z)).toBeGreaterThanOrEqual(ISLE_CAMPS.apart);
      }
    }
  });

  it('a party on the trails passes within notice of at most one camp at a time', () => {
    for (const seed of SEEDS) {
      const camps = planIsleCamps(seed);
      const reach = Math.max(...camps.flatMap((c) => ISLE_FAMILY[c.family].map((id) => MOB_BY_ID[id].aggro))) + 8;
      for (const [a, b] of ISLE_TRAILS) {
        const p = islePoint(a), q = islePoint(b);
        for (let t = 0; t <= 1; t += 0.02) {
          const x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t;
          expect(camps.filter((c) => Math.hypot(c.x - x, c.z - z) < reach).length, `${a}–${b} on ${seed}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('who lives there', () => {
  afterEach(() => previewIsles(false));

  it('the mainland never sees them: not in a mainland world, and not in the open-country pool', () => {
    const w = new World(1234, { headless: true });
    expect(w.isleCamps).toEqual([]);
    expect([...w.entities.values()].some((e) => e.mob?.isles)).toBe(false);
    for (const m of MOBS.filter((d) => d.isles)) expect([...w.entities.values()].some((e) => e.mob?.id === m.id)).toBe(false);
  });

  it('the first landing makes three elites a camp at the camp’s level, and later trips make no more', () => {
    const { w, p } = islander(1234);
    expect(w.isleCamps.length).toBe(ISLE_CAMP_SPECS.length);
    const mobs = isleMobs(w);
    expect(mobs.length).toBe(ISLE_CAMP_SPECS.length * 3);
    for (const m of mobs) {
      expect(m.rank).toBe('elite');
      expect(inIsles(m.x, m.z)).toBe(true);
      const c = w.isleCamps.find((k) => Math.hypot(k.x - m.x, k.z - m.z) < 10)!;
      expect(c, m.name).toBeTruthy();
      expect(ISLE_FAMILY[c.family]).toContain(m.mob!.id);
      expect(m.level).toBeGreaterThanOrEqual(Math.max(18, c.level - 1));
      expect(m.level).toBeLessThanOrEqual(c.level);
      expect(m.respawn).toBeGreaterThanOrEqual(ISLE_CAMPS.respawn[0]);
      expect(m.respawn).toBeLessThanOrEqual(ISLE_CAMPS.respawn[1]);
    }
    // home and back again
    p.x = -700; p.z = 300;
    w.gatherParty(true);
    expect(w.toIsles()).toBeNull();
    expect(isleMobs(w).length).toBe(ISLE_CAMP_SPECS.length * 3);
  });

  it('a hero who wakes on the isles finds the camps there', () => {
    const { w, p } = islander(99, MAX_LEVEL, false);
    const saved = { ...w.char!, x: p.x, z: p.z };
    const w2 = new World(99, { populate: false, headless: true });
    w2.spawnPlayer(saved);
    expect(isleMobs(w2).length).toBe(ISLE_CAMP_SPECS.length * 3);
  });
});

/** Walks the party's tank into one camp and fights until one side is down. */
function raid(seed: number, campId: string, level: number) {
  const { w, p, cls } = islander(seed, level, true);
  const c = w.isleCamps.find((k) => k.id === campId)!;
  const mobs = isleMobs(w).filter((m) => Math.hypot(m.x - c.x, m.z - c.z) < 10);
  // the party stands just outside the camp's notice, then the tank walks in
  const a = Math.atan2(p.z - c.z, p.x - c.x);
  p.x = c.x + Math.cos(a) * 24; p.z = c.z + Math.sin(a) * 24;
  w.gatherParty(true);
  const xp0 = w.char!.xp, cu0 = w.char!.copper, t0 = w.t;
  p.target = mobs[0].id;
  p.attacking = true;
  const opener = cls === 'huskarl' ? 'cleave' : 'slash';
  for (let i = 0; i < 20 * 180 && mobs.some((m) => !m.dead) && !p.dead; i++) {
    let t: Entity = w.get(p.target!) ?? mobs[0];
    if (t.dead) { t = mobs.find((m) => !m.dead)!; p.target = t.id; p.attacking = true; }
    if (Math.hypot(t.x - p.x, t.z - p.z) > t.radius + 2.5) w.moveToward(p, t.x, t.z, 0.05, t.radius + 2);
    if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
    w.tick(0.05);
  }
  const others = isleMobs(w).filter((m) => !mobs.includes(m));
  return { won: mobs.every((m) => m.dead) && !p.dead, secs: w.t - t0, xp: w.char!.xp - xp0 + (w.char!.level - level) * 1e9, copper: w.char!.copper - cu0, others, w, c, mobs };
}

describe('fighting the camps', () => {
  afterEach(() => previewIsles(false));

  it('a party of four at the cap clears a camp of each family, alone, and no other camp joins in', () => {
    for (const id of ['wreck_gullsmoke', 'garrison_fort', 'temple_steps']) {
      const wins = [301, 302, 303].map((s) => raid(s, id, MAX_LEVEL));
      expect(wins.filter((r) => r.won).length, id).toBeGreaterThanOrEqual(2);
      for (const r of wins) {
        expect(r.others.every((m) => !m.dead && m.target === null), `${id}: another camp joined`).toBe(true);
        if (r.won) expect(r.copper).toBeGreaterThan(0);
      }
    }
  }, 120000);

  it('a party of four at level 18 can take the wreckers', () => {
    const runs = [401, 402, 403].map((s) => raid(s, 'wreck_saltglass', 18));
    expect(runs.filter((r) => r.won).length).toBeGreaterThanOrEqual(2);
    for (const r of runs) if (r.won) expect(r.xp).toBeGreaterThan(0);
  }, 60000);

  it('a cleared camp comes back after its timer, no bigger than before', () => {
    const r = raid(301, 'wreck_gullsmoke', MAX_LEVEL);
    expect(r.won).toBe(true);
    const { w, c } = r;
    const near = () => isleMobs(w).filter((m) => !m.dead && Math.hypot(m.spawn.x - c.x, m.spawn.z - c.z) < 10);
    expect(near().length).toBe(0);
    // walk away so they may come back, and wait out the longest timer (it starts when the body is gone, 24 s after the kill)
    const p = w.player!;
    p.x = ISLE_ARRIVAL.x; p.z = ISLE_ARRIVAL.z;
    w.gatherParty(true);
    w.run(ISLE_CAMPS.respawn[1] + 40);
    expect(near().length).toBe(3);
    expect(near().every((m) => m.rank === 'elite' && m.mob?.isles)).toBe(true);
    expect(isleMobs(w).filter((m) => !m.dead).length).toBe(ISLE_CAMP_SPECS.length * 3);
  }, 60000);

  it('a pulled camp that loses its quarry goes home and heals', () => {
    const { w, p } = islander(1234, MAX_LEVEL, false);
    const c = w.isleCamps.find((k) => k.family === 'wreckers')!;
    const mobs = isleMobs(w).filter((m) => Math.hypot(m.x - c.x, m.z - c.z) < 10);
    p.x = c.x + 6; p.z = c.z;
    w.run(2);
    expect(mobs.some((m) => m.target === p.id)).toBe(true);
    for (const m of mobs) m.hp = m.maxHp * 0.6;
    // the hero runs back to the landing; the camp gives up and goes back
    p.x = ISLE_ARRIVAL.x; p.z = ISLE_ARRIVAL.z;
    p.hp = p.maxHp;
    w.run(40);
    for (const m of mobs) {
      expect(m.dead, m.name).toBe(false);
      expect(Math.hypot(m.x - m.spawn.x, m.z - m.spawn.z), m.name).toBeLessThan(12);
      expect(m.hp).toBe(m.maxHp);
    }
  }, 60000);
});

describe('what the camps give', () => {
  afterEach(() => previewIsles(false));

  it('an isle elite drops Fine or better about a third of the time, Superior now and then, all wearable at the cap', () => {
    const { w, p } = islander(5, MAX_LEVEL, false);
    let items = 0, superior = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
      const m = w.add(w.makeMob(MOB_BY_ID['wrecker'], 19, p.x + 5, p.z, undefined, { rank: 'elite' }));
      m.dmgBy.set(p.id, m.maxHp);
      const before = w.char!.bag.length;
      w.kill(m, p);
      const got = w.char!.bag.slice(before);
      items += got.length;
      superior += got.filter((it) => it.rarity === 2).length;
      expect(got.every((it) => it.rarity >= 1 && canWear(it, MAX_LEVEL))).toBe(true);
      w.char!.bag.length = 0;
    }
    expect(items / N).toBeGreaterThan(ISLE_CAMPS.drop - 0.08);
    expect(items / N).toBeLessThan(ISLE_CAMPS.drop + 0.08);
    expect(superior).toBeGreaterThan(0);
    expect(superior / items).toBeLessThan(0.3);
  });

  it('a full bag doesn’t stop the kill', () => {
    const { w, p } = islander(5, MAX_LEVEL, false);
    const rng = new Rng(9);
    while (w.char!.bag.length < 200) w.char!.bag.push(makeItem(rng, p.cls!, 19, { rarity: 0 }));
    for (let i = 0; i < 30; i++) {
      const m = w.add(w.makeMob(MOB_BY_ID['ash_priest'], 19, p.x + 5, p.z, undefined, { rank: 'elite' }));
      m.dmgBy.set(p.id, m.maxHp);
      expect(() => w.kill(m, p)).not.toThrow();
    }
  });
});
