import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { REALMS, type RealmId } from '../src/game/geo';
import { makeItem, SLOTS } from '../src/game/items';
import { ruinObstacle } from '../src/game/landmarks';
import { GUARD_LEASH, SEARCH_TIME, guardianCount, searchSpot } from '../src/game/relic';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Cull, Entity, Relic } from '../src/game/types';
import { World, segDist } from '../src/game/world';

const SEED = 7;

function hero(realm: RealmId, level: number, seed = SEED, gear = false) {
  const w = new World(seed, { headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Seeker', realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  if (gear) {
    const rng = new Rng(seed);
    for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, Math.max(1, level - 1), { slot: s, rarity: 1, quality: 0.93 });
  }
  const p = w.spawnPlayer(ch);
  return { w, ch, p, cls };
}

function visits(w: World) {
  const out: { cull: Cull | null; relic: Relic | null }[] = [];
  for (let k = 0; k < 10; k++) {
    w.char!.kills = k;
    out.push({ cull: w.offerTask(), relic: w.offerRelic() });
  }
  return out;
}

function take(w: World) {
  const t = visits(w).find((v) => v.relic)!.relic!;
  w.acceptTask(t);
  return t;
}

/** To the spot in the ruin, quiet, and the use key. */
function search(w: World, p: Entity, t: Relic) {
  Object.assign(p, { x: t.x, z: t.z, lastCombat: -99 });
  p.y = w.geo.standY(p.x, p.z);
  // clear the ground of anything that might come by and spoil it
  for (const e of w.list) if (e.kind === 'mob' && Math.hypot(e.x - t.x, e.z - t.z) < 50) w.remove(e);
  expect(w.relic.prompt()).toContain('Search');
  expect(w.relic.interact()).toBe(true);
  w.run(SEARCH_TIME + 0.2);
}

const guardians = (w: World) => w.relic.guardians.map((id) => w.get(id)!).filter((g) => g && !g.dead);

describe('the Taskmaster’s relic recoveries', () => {
  for (const level of [5, 12, 20]) {
    it(`at level ${level}, offers a recovery on some visits in every realm, alongside a cull`, () => {
      for (const realm of REALMS) {
        const { w } = hero(realm, level);
        const v = visits(w);
        const relics = v.filter((x) => x.relic).map((x) => x.relic!);
        expect(relics.length, `realm ${realm}`).toBeGreaterThan(0);
        expect(relics.length, `realm ${realm}`).toBeLessThan(10);
        expect(v.every((x) => x.cull)).toBe(true);
        for (const r of relics) {
          const ruin = w.landmarks.find((l) => l.id === r.ruin)!;
          expect(ruin.realm).toBe(realm);
          expect(r.ruinName).toBe(ruin.name);
          expect(r.copper).toBeGreaterThan(v[0].cull!.copper);
        }
      }
    });
  }

  it('searches each ruin on open ground inside it or right by it, clear of its stones', () => {
    const w = new World(SEED, { headless: true });
    for (const r of w.landmarks) {
      const s = searchSpot(r), o = ruinObstacle(r);
      expect(Math.hypot(s.x - r.x, s.z - r.z), r.kind).toBeLessThan(12);
      for (const wall of o.walls) expect(segDist(s.x, s.z, wall.ax, wall.az, wall.bx, wall.bz)).toBeGreaterThan(wall.pad + 0.9);
      if (r.kind === 'tower' || r.kind === 'chapel') expect(o.inside!(s.x, s.z)).toBe(true);
    }
  });

  it('needs the search: nothing is found by walking past, and a step spoils it', () => {
    const { w, p } = hero(0, 12);
    const t = take(w);
    expect(w.relic.interact()).toBe(false);
    Object.assign(p, { x: t.x, z: t.z, lastCombat: -99 });
    w.run(SEARCH_TIME + 1);
    expect(t.found).toBe(false);
    expect(w.relic.guardians).toHaveLength(0);
    w.relic.interact();
    w.run(1);
    p.x += 0.5;
    w.run(SEARCH_TIME);
    expect(w.relic.progress()).toBeNull();
    expect(w.relic.guardians).toHaveLength(0);
    expect(w.taskDone()).toBe(false);
  });

  it('raises the ruin’s guardians at the hero’s level once searched, and the relic is in hand when they fall', () => {
    for (const level of [5, 12]) {
      const { w, p, ch } = hero(1, level);
      const t = take(w);
      search(w, p, t);
      const gs = guardians(w);
      expect(gs).toHaveLength(guardianCount(level));
      expect(gs.every((g) => g.target === p.id && g.level < level && g.level >= level - 2)).toBe(true);
      expect(w.taskDone()).toBe(false);
      for (const g of gs) { g.dmgBy.set(p.id, g.maxHp); w.kill(g, p); }
      w.run(0.2);
      expect(t.found).toBe(true);
      expect(w.relic.tracker()).toContain('Return to the Taskmaster');
      const copper = ch.copper;
      w.completeTask();
      expect(ch.task).toBeNull();
      expect(ch.copper).toBe(copper + t.copper);
      // the dead guardians don't come back
      if (level === 5) {
        w.run(40);
        expect(w.list.some((e) => gs.includes(e))).toBe(false);
      }
    }
  }, 30000);

  const fightFor = (realm: RealmId, level: number, group: boolean, seeds = [11, 12, 13]) => {
    let won = 0;
    for (const seed of seeds) {
      const { w, p, ch, cls } = hero(realm, level, seed, true);
      ch.copper = 1e6;
      if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
      const t = take(w);
      search(w, p, t);
      w.gatherParty(false);
      // the fight's luck is its own, not whatever filling the world left over: a new kind of monster in MOBS shouldn't decide it
      (w as unknown as { rng: Rng }).rng = new Rng(seed * 7 + 1);
      const opener = cls === 'huskarl' ? 'cleave' : 'slash';
      for (let i = 0; i < 20 * 120 && !t.found && !p.dead; i++) {
        const g = guardians(w)[0];
        if (g) {
          p.target = g.id; p.attacking = true;
          if (Math.hypot(g.x - p.x, g.z - p.z) > g.radius + 2.5) w.moveToward(p, g.x, g.z, 0.05, g.radius + 2);
          if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
        }
        w.tick(0.05);
      }
      if (t.found && !p.dead) won++;
    }
    return won;
  };

  it('a hero with companions fights off the guardians for real; so, most of the time, does a hero alone', () => {
    expect(fightFor(2, 12, true)).toBe(3);
    // alone it is a close fight that luck decides now and then: over twenty heroes, more than half win
    // (about two in three do; twenty heroes keep a new monster elsewhere in the world from tipping the count)
    expect(fightFor(1, 20, false, Array.from({ length: 20 }, (_, i) => 11 + i))).toBeGreaterThanOrEqual(11);
  }, 180000);

  it('the guardians sink back, relic and all, if the hero dies or walks off', () => {
    const { w, p } = hero(0, 12);
    const t = take(w);
    search(w, p, t);
    const first = guardians(w);
    w.kill(p, first[0]);
    w.run(0.2);
    expect(guardians(w)).toHaveLength(0);
    expect(w.list.some((e) => first.includes(e))).toBe(false);
    expect(t.found).toBe(false);
    // back on their feet, a second search raises them again; walking away undoes it
    p.dead = false; p.hp = p.maxHp;
    search(w, p, t);
    expect(guardians(w).length).toBeGreaterThan(0);
    p.x += GUARD_LEASH + 5;
    w.run(0.2);
    expect(guardians(w)).toHaveLength(0);
    expect(t.found).toBe(false);
    expect(w.logs.some((l) => l.text.includes('sink back'))).toBe(true);
  });

  it('can be given up mid-fight: the guardians go, nothing is paid', () => {
    const { w, p, ch } = hero(2, 20);
    const t = take(w);
    search(w, p, t);
    expect(guardians(w).length).toBe(2);
    const copper = ch.copper;
    w.abandonTask();
    expect(ch.task).toBeNull();
    expect(w.relic.guardians).toHaveLength(0);
    expect(ch.copper).toBe(copper);
  });

  it('keeps its stage across a save and reload', () => {
    const { w, p } = hero(0, 12);
    const t = take(w);
    // before the search
    let fresh = new World(SEED, { headless: true });
    fresh.spawnPlayer(structuredClone(w.dump()));
    expect(fresh.char!.task).toEqual(t);
    expect(fresh.taskDone()).toBe(false);
    // mid-fight: the guardians don't come back with the world, and the ruin must be searched again
    search(w, p, t);
    fresh = new World(SEED, { headless: true });
    const p2 = fresh.spawnPlayer(structuredClone(w.dump()));
    expect(fresh.relic.guardians).toHaveLength(0);
    expect((fresh.char!.task as Relic).found).toBe(false);
    search(fresh, p2, fresh.char!.task as Relic);
    expect(guardians(fresh).length).toBeGreaterThan(0);
    // with the relic in hand
    for (const g of guardians(w)) { g.dmgBy.set(p.id, g.maxHp); w.kill(g, p); }
    w.run(0.2);
    fresh = new World(SEED, { headless: true });
    fresh.spawnPlayer(structuredClone(w.dump()));
    expect(fresh.taskDone()).toBe(true);
    const copper = fresh.char!.copper;
    fresh.completeTask();
    expect(fresh.char!.copper).toBe(copper + t.copper);
  });
});
