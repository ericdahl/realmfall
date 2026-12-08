import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { BOUNTY_FROM, bountyPay, quarries } from '../src/game/bounty';
import { REALMS, type RealmId } from '../src/game/geo';
import type { Bounty, Cull } from '../src/game/types';
import { World, dist } from '../src/game/world';
import { migrateChar } from '../src/ui/save';

const SEED = 7;

function hero(realm: RealmId, level: number, seed = SEED) {
  const w = new World(seed, { headless: true });
  const ch = World.newChar('Hunter', realm, classFor(realm, 'tank'), seed);
  ch.level = level;
  const p = w.spawnPlayer(ch);
  return { w, ch, p };
}

/** The Taskmaster's offers over ten visits, a kill apart. */
function visits(w: World) {
  const out: { cull: Cull | null; bounty: Bounty | null }[] = [];
  for (let k = 0; k < 10; k++) {
    w.char!.kills = k;
    out.push({ cull: w.offerTask(), bounty: w.offerBounty() });
  }
  return out;
}

/** Takes a bounty: the first the Taskmaster offers. */
function take(w: World) {
  const b = visits(w).find((v) => v.bounty)!.bounty!;
  w.acceptTask(b);
  return b;
}

const quarry = (w: World, b: Bounty) => w.list.find((e) => e.name === b.target && !e.dead)!;

describe('the Taskmaster’s bounties', () => {
  for (const level of [5, 12, 20]) {
    it(`at level ${level}, offers a bounty on some visits in every realm, alongside a cull`, () => {
      for (const realm of REALMS) {
        const { w, ch } = hero(realm, level);
        const v = visits(w);
        const bounties = v.filter((x) => x.bounty).map((x) => x.bounty!);
        expect(bounties.length, `realm ${realm}`).toBeGreaterThan(0);
        expect(bounties.length, `realm ${realm}`).toBeLessThan(10);
        expect(v.every((x) => x.cull)).toBe(true);
        for (const b of bounties) {
          expect(Math.abs(b.level - level)).toBeLessThanOrEqual(3);
          expect(b.copper).toBeGreaterThan(v[0].cull!.copper);
          expect(b.xp).toBeGreaterThan(v[0].cull!.xp);
          expect(Math.hypot(b.x - b.lair.x, b.z - b.lair.z)).toBeLessThanOrEqual(45);
          expect(b.place).toMatch(/^(near|in) /);
        }
        expect(ch.task).toBeNull();
      }
    });
  }

  it('offers none below level 5', () => {
    const { w } = hero(0, BOUNTY_FROM - 1);
    expect(visits(w).some((v) => v.bounty)).toBe(false);
  });

  it('puts its quarry out there when taken, and pays only once it is dead by the hero’s hand', () => {
    const { w, ch, p } = hero(1, 12);
    const b = take(w);
    const q = quarry(w, b);
    expect(q, b.target).toBeDefined();
    expect(q.level).toBe(b.level);
    expect(Math.hypot(q.spawn.x - b.lair.x, q.spawn.z - b.lair.z)).toBeLessThan(1);
    // another monster's death is no use, and nothing is paid before
    const other = w.list.find((e) => e.kind === 'mob' && !e.named && !e.dead)!;
    other.dmgBy.set(p.id, other.maxHp);
    w.kill(other, p);
    expect(w.taskDone()).toBe(false);
    const copper = ch.copper, bag = ch.bag.length;
    w.completeTask();
    expect(ch.copper).toBe(copper);
    // the quarry falls to the hero
    q.dmgBy.set(p.id, q.maxHp);
    w.kill(q, p);
    expect(w.taskDone()).toBe(true);
    expect(w.logs.some((l) => l.text.includes(`${b.target} is dead`))).toBe(true);
    const looted = ch.copper, before = ch.bag.length;
    expect(looted).toBeGreaterThanOrEqual(copper);
    w.completeTask();
    expect(ch.task).toBeNull();
    expect(ch.copper).toBe(looted + b.copper);
    expect(ch.bag.length).toBe(before + 1);
    expect(bag).toBeLessThanOrEqual(before);
    const item = ch.bag[before];
    expect(item.rarity).toBe(1);
    expect(item.level).toBe(ch.level);
  });

  it('does not count a death the hero had no hand in', () => {
    const { w, p } = hero(0, 5);
    const b = take(w);
    const q = quarry(w, b);
    const stranger = w.makeCombatant('adventurer', classFor(0, 'tank'), 0, 10, q.x + 2, q.z, 'Stranger');
    w.add(stranger);
    q.dmgBy.set(stranger.id, q.maxHp);
    w.kill(q, stranger);
    expect(w.taskDone()).toBe(false);
    expect(dist(p, q)).toBeGreaterThan(0);
  });

  it('can be given up: nothing is paid, and the Taskmaster has work again', () => {
    const { w, ch } = hero(2, 20);
    take(w);
    const copper = ch.copper;
    w.abandonTask();
    expect(ch.task).toBeNull();
    expect(ch.copper).toBe(copper);
    expect(visits(w).some((v) => v.cull)).toBe(true);
  });

  it('survives a save and reload: the quarry is out there again, and its death still pays', () => {
    const { w, ch } = hero(0, 12);
    const b = take(w);
    const fresh = new World(SEED, { headless: true });
    const p2 = fresh.spawnPlayer(structuredClone(w.dump()));
    const t = fresh.char!.task as Bounty;
    expect(t).toEqual(b);
    const q = quarry(fresh, t);
    expect(q, t.target).toBeDefined();
    expect(fresh.list.filter((e) => e.name === t.target)).toHaveLength(1);
    q.dmgBy.set(p2.id, q.maxHp);
    fresh.kill(q, p2);
    const looted = fresh.char!.copper;
    expect(looted).toBeGreaterThanOrEqual(ch.copper);
    fresh.completeTask();
    expect(fresh.char!.copper).toBe(looted + b.copper);
  });

  it('a finished bounty stays finished across a reload', () => {
    const { w, p } = hero(0, 20);
    const b = take(w);
    const q = quarry(w, b);
    q.dmgBy.set(p.id, q.maxHp);
    w.kill(q, p);
    const fresh = new World(SEED, { headless: true });
    fresh.spawnPlayer(structuredClone(w.dump()));
    expect(fresh.taskDone()).toBe(true);
  });

  it('names only monsters of the hero’s own homeland, and pays more than a cull', () => {
    for (const realm of REALMS) {
      const { w } = hero(realm, 12);
      for (const q of quarries(w)) expect(w.geo.zoneAt(q.lair.x, q.lair.z).realm).toBe(realm);
    }
    expect(bountyPay(12).copper).toBeGreaterThan(12 * 40 + 60);
  });

  it('an old save with a cull under way still loads, and the cull can be finished', () => {
    const { w } = hero(0, 6);
    const cull = w.offerTask()!;
    w.acceptTask(cull);
    const save = structuredClone(w.dump());
    save.version = 10;
    migrateChar(save);
    const fresh = new World(SEED, { headless: true });
    const p = fresh.spawnPlayer(save);
    const t = fresh.char!.task as Cull;
    expect(t.kind).toBe('cull');
    for (let i = 0; i < t.need; i++) {
      const m = fresh.add(fresh.makeMob(fresh.list.find((e) => e.mob?.id === t.mob)!.mob!, 6, p.x + 5, p.z));
      m.dmgBy.set(p.id, m.maxHp);
      fresh.kill(m, p);
    }
    expect(fresh.taskDone()).toBe(true);
    fresh.completeTask();
    expect(fresh.char!.task).toBeNull();
  });
});
