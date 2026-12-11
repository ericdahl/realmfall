import { describe, it, expect } from 'vitest';
import { World, plural } from '../src/game/world';
import { MOB_BY_ID, mobXp, CON_XP, conColor } from '../src/game/data';
import { SPLIT, mobTrait } from '../src/game/behaviours';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';

/** A level-9 hero of Hroth and a rime shardling of its level beside it, in a quiet homeland. */
function setup(id = 'rime_shardling') {
  const w = new World(8, { headless: true, populate: false });
  const ch = World.newChar('Shatterer', 2, 'huskarl', 8);
  ch.level = 9;
  ch.specs = autoSpec('huskarl', 9, BUILDS.huskarl[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  const m = w.add(w.makeMob(MOB_BY_ID[id], 9, p.x + 2, p.z));
  return { w, ch, p, m };
}

const shards = (w: World, m: Entity) => w.list.filter((e) => e.shard && !e.dead && e.mob?.id === m.mob?.id);

/** Kills `m` as the hero would, every blow the hero's. */
function slay(w: World, p: Entity, m: Entity) {
  m.dmgBy.set(p.id, m.maxHp);
  m.threat.set(p.id, 10);
  w.kill(m, p);
}

describe('the rime shardling', () => {
  it('lives in Hroth at levels 6 to 12, and says what it does', () => {
    const def = MOB_BY_ID.rime_shardling;
    expect(def).toMatchObject({ levels: [6, 12], realms: [2], splits: true, variant: 'wisp' });
    expect(def.explodes).toBeFalsy();
    expect(plural(def.name)).toBe('rime shardlings');
    expect(mobTrait(setup().m)).toMatch(/^Splitter/);
  });

  it('dies into two half-sized shards with 40% of its health and 60% of its damage', () => {
    const { w, p, m } = setup();
    slay(w, p, m);
    const two = shards(w, m);
    expect(two).toHaveLength(2);
    for (const s of two) {
      expect(s.maxHp).toBe(Math.round(m.maxHp * SPLIT.hp));
      expect(s.hp).toBe(s.maxHp);
      expect(s.dmgMul).toBeCloseTo(m.dmgMul * SPLIT.dmg, 5);
      expect(s.scale).toBeCloseTo(m.scale * SPLIT.scale, 5);
      expect(s.respawn).toBeUndefined();
      // they take up the fight with whoever held the whole
      expect(s.target).toBe(p.id);
      expect(s.threat.get(p.id)).toBe(10);
      expect(mobTrait(s)).toMatch(/^Shard/);
    }
    expect(w.logs.some((l) => l.text.includes('breaks in two'))).toBe(true);
  });

  it('the shards don’t split again', () => {
    const { w, p, m } = setup();
    slay(w, p, m);
    for (const s of shards(w, m)) slay(w, p, s);
    expect(shards(w, m)).toHaveLength(0);
    expect(w.list.filter((e) => e.mob?.id === 'rime_shardling' && !e.dead)).toHaveLength(0);
  });

  it('all three together pay what one monster of its level does', () => {
    const { w, ch, p, m } = setup();
    const xp = ch.xp;
    slay(w, p, m);
    const fromParent = ch.xp - xp;
    for (const s of shards(w, m)) slay(w, p, s);
    const whole = Math.round(mobXp(9) * CON_XP[conColor(9, 9)]);
    expect(fromParent).toBe(Math.round(whole * SPLIT.parent));
    expect(ch.xp - xp).toBeGreaterThanOrEqual(whole - 2);
    expect(ch.xp - xp).toBeLessThanOrEqual(whole + 2);
  });

  it('other monsters don’t split', () => {
    const { w, p, m } = setup('wisp');
    slay(w, p, m);
    expect(w.list.filter((e) => e.shard)).toHaveLength(0);
  });
});
