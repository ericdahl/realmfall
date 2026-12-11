import { describe, it, expect } from 'vitest';
import { World, angleTo, dist } from '../src/game/world';
import { MOB_BY_ID } from '../src/game/data';
import { siteById } from '../src/game/geo';
import { autoSpec, BUILDS } from '../src/game/specs';
import { migrateChar } from '../src/ui/save';
import { setVeteran, vetBlocked, vetDamage, VET_HIT, VET_TAKEN } from '../src/game/veteran';
import type { CharSave, Entity } from '../src/game/types';

type Inner = { reward(d: Entity, killer: Entity): void };

/** A level-10 hero out in the homeland and one level-10 wolf beside it. */
function setup(veteran: boolean, seed = 11) {
  const w = new World(seed, { headless: true, populate: false });
  const ch = World.newChar('Vet', 0, 'warden', seed, undefined, veteran);
  ch.level = 10;
  ch.specs = autoSpec('warden', 10, BUILDS.warden[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  const m = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 10, p.x + 2, p.z));
  return { w, ch, p, m };
}

/** Seconds the hero takes to kill the wolf by swinging at it, kept at full health. */
function killTime(veteran: boolean) {
  const { w, p, m } = setup(veteran);
  p.target = m.id; p.attacking = true;
  const t0 = w.t;
  while (!m.dead && w.t - t0 < 300) {
    p.hp = p.maxHp;
    p.facing = angleTo(p, m);
    w.run(0.25);
  }
  expect(m.dead).toBe(true);
  return w.t - t0;
}

/** Damage the wolf deals the hero in a minute, the hero kept at full health. */
function hurt(veteran: boolean) {
  const { w, p, m } = setup(veteran);
  m.hp = m.maxHp = 1e6;
  m.target = p.id; m.ai.mode = 'combat'; m.threat.set(p.id, 1);
  let dealt = 0;
  for (let i = 0; i < 240; i++) {
    p.hp = p.maxHp;
    w.run(0.25);
    dealt = p.dmgBy.get(m.id) ?? 0;
  }
  return dealt;
}

describe('veteran monsters', () => {
  it('takes at least 1.4 times as long to kill a monster', () => {
    const off = killTime(false), on = killTime(true);
    expect(on).toBeGreaterThanOrEqual(off * 1.4);
  });

  it('a monster hurts the hero more', () => {
    const off = hurt(false), on = hurt(true);
    expect(off).toBeGreaterThan(0);
    expect(on).toBeGreaterThan(off * 1.15);
  });

  it('pays 1.25 times the experience and copper', () => {
    const pay = (veteran: boolean) => {
      const { w, ch, p, m } = setup(veteran);
      m.dmgBy.set(p.id, m.maxHp);
      const xp = ch.xp, copper = ch.copper;
      (w as unknown as Inner).reward(m, p);
      return { xp: ch.xp - xp, copper: ch.copper - copper };
    };
    const off = pay(false), on = pay(true);
    expect(off.xp).toBeGreaterThan(0);
    expect(on.xp / off.xp).toBeCloseTo(1.25, 1);
    // copper rolls through the same seeded rng either way
    expect(on.copper / off.copper).toBeCloseTo(1.25, 1);
  });

  it('only between monsters and the hero’s party: soldiers and other heroes as before', () => {
    const { w, p, m } = setup(true);
    const soldier = { kind: 'soldier' } as Entity, other = { kind: 'adventurer' } as Entity;
    expect(vetDamage(w, p, m)).toBe(VET_HIT);
    expect(vetDamage(w, m, p)).toBe(VET_TAKEN);
    expect(vetDamage(w, p, soldier)).toBe(1);
    expect(vetDamage(w, soldier, p)).toBe(1);
    expect(vetDamage(w, m, other)).toBe(1);
    expect(vetDamage(w, other, m)).toBe(1);
    // and with the switch off, nothing changes at all
    const off = setup(false);
    expect(vetDamage(off.w, off.p, off.m)).toBe(1);
    expect(vetDamage(off.w, off.m, off.p)).toBe(1);
  });

  it('a soldier hits the hero just as hard either way', () => {
    const hit = (veteran: boolean) => {
      const { w, p } = setup(veteran);
      const s = { ...p, id: -5, kind: 'soldier', realm: 1 } as Entity;
      const before = p.hp;
      w.damage(p, s, 50, 'melee', false, 'hit');
      return before - p.hp;
    };
    expect(hit(true)).toBe(hit(false));
  });

  it('loads an old hero with the switch off', () => {
    const ch = World.newChar('Old', 1, 'huskarl', 3) as Partial<CharSave>;
    delete ch.veteran;
    ch.version = 14;
    migrateChar(ch as CharSave);
    expect(ch.veteran).toBe(false);
  });

  it('can be changed only in the hero’s own town, out of a fight', () => {
    const { w, ch, p, m } = setup(false);
    expect(vetBlocked(w)).toMatch(/home town/);
    expect(setVeteran(w, true)).toMatch(/home town/);
    expect(ch.veteran).toBe(false);
    const town = siteById('town0');
    p.x = town.x + 10; p.z = town.z;
    expect(dist(p, town)).toBeLessThan(80);
    w.t += 30;
    expect(vetBlocked(w)).toBeNull();
    w.engage(m, p);
    expect(setVeteran(w, true)).toMatch(/fight/);
    expect(ch.veteran).toBe(false);
    w.t += 30;
    expect(setVeteran(w, true)).toBeNull();
    expect(ch.veteran).toBe(true);
  });
});
