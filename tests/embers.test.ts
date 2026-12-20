import { describe, expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { ABILITIES, MOB_BY_ID, type AbilityDef } from '../src/game/data';
import { autoSpec, BUILDS, knownAbilities } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

function setup(level = 20) {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Cinder', 0, 'wizard', 7);
  Object.assign(ch, { level, specs: autoSpec('wizard', level, BUILDS.wizard[0]), x: 606, z: 350 });
  const p = w.spawnPlayer(ch);
  const foe = (dx: number) => {
    const e = w.add(w.makeMob(MOB_BY_ID.troll, level, p.x + dx, p.z));
    e.hp = e.maxHp = 10000;
    return e;
  };
  const t = foe(4);
  p.target = t.id;
  // Hold the rolls constant so that every point of bonus damage can be checked.
  const sim = w as unknown as {
    rebuildGrid(): void;
    awake(): boolean;
    thorns(d: Entity, a: Entity, amount: number): void;
    resolve(e: Entity, ab: AbilityDef, v: Entity): void;
    defenseRoll(e: Entity, v: Entity): string;
    spellAmount(): number;
  };
  sim.awake = () => false; // Stationary targets cannot kill the Wizard during expiry tests.
  sim.defenseRoll = () => 'hit';
  sim.spellAmount = () => 100;
  w.rng.chance = () => false;
  const cast = (id: string, victim = t, caster = p) => {
    sim.rebuildGrid();
    sim.resolve(caster, ABILITIES[id], victim);
  };
  return { w, p, t, foe, cast, sim };
}

describe('Wizard embers', () => {
  it.each(['meteor', 'flame_ring'])('%s spends only the caster’s marks on each landed hit', id => {
    const { w, p, t, foe, cast, sim } = setup();
    const one = foe(3), plain = foe(2), resisted = foe(5), far = foe(18), missed = foe(6);
    for (let i = 0; i < 4; i++) cast('fire_bolt');
    expect(w.embers(p, t)?.count).toBe(3);
    for (const e of [one, resisted, far]) cast('fire_bolt', e);
    sim.defenseRoll = (_, v) => v === resisted || v === missed ? 'resist' : 'hit';
    cast('fire_bolt', missed);
    const pack = [t, one, plain, resisted, far, missed];
    const before = pack.map(e => e.hp);
    cast(id);
    expect(pack.map((e, i) => before[i] - e.hp)).toEqual([112, 104, 100, 0, 0, 0]);
    expect(pack.map(e => w.embers(p, e)?.count ?? 0)).toEqual([0, 0, 0, 1, 1, 0]);
  });

  it('refreshes on direct hits only and applies the deadline at impact', () => {
    const { w, p, t, cast } = setup();
    cast('immolate');
    w.run(4);
    expect(w.events.some(e => e.type === 'dmg' && e.id === t.id && e.school === 'bleed')).toBe(true);
    expect(w.embers(p, t)).toEqual({ count: 1, until: 6 });
    cast('fire_bolt');
    const end = w.t + 6;
    expect(w.embers(p, t)).toEqual({ count: 2, until: end });
    w.t = end;
    const before = t.hp;
    cast('flame_ring');
    expect(before - t.hp).toBe(100);
    cast('fire_bolt');
    w.run(6.1);
    expect(p.embers).toBeUndefined();
  });

  it('refreshes at the cap but never snapshots embers at cast start', () => {
    const { w, p, t, cast } = setup();
    for (let i = 0; i < 3; i++) cast('fire_bolt');
    w.run(5);
    cast('fire_bolt');
    expect(w.embers(p, t)).toEqual({ count: 3, until: w.t + 6 });
    w.run(3);
    expect(w.useAbility(p, 'meteor')).toBeNull();
    const before = t.dmgBy.get(p.id)!;
    w.run(3.6);
    expect(t.dmgBy.get(p.id)! - before).toBe(100);
  });

  it('never adds an ember for reflected damage or a resisted builder', () => {
    const { w, p, t, cast, sim } = setup();
    w.addEffect(p, p, ABILITIES.thorn_skin.effects![0]);
    sim.thorns(p, t, 100);
    expect(t.hp).toBe(9975);
    sim.defenseRoll = () => 'resist';
    cast('immolate');
    expect(w.embers(p, t)).toBeUndefined();
    expect(t.effects).toHaveLength(0);
  });

  it('does not spend on interruption or when the target escapes during Starfall', () => {
    const { w, t, p, cast } = setup();
    cast('fire_bolt');
    expect(w.useAbility(p, 'meteor')).toBeNull();
    w.damage(p, t, 1, 'melee', false, 'hit');
    expect(p.cast).toBeNull();
    expect(w.embers(p, t)?.count).toBe(1);
    expect(w.useAbility(p, 'meteor')).toBeNull();
    t.x += 60;
    w.run(3.6);
    expect(w.events.filter(e => e.type === 'castEnd' && e.ab === 'meteor' && !e.ok)).toHaveLength(2);
    expect(w.embers(p, t)?.count).toBe(1);
    expect(p.cds.meteor).toBeUndefined();
  });

  it('keeps a hired Wizard’s embers separate and clears both sides on death', () => {
    const { w, p, t, cast } = setup();
    w.hire('caster', 0);
    const other = w.companions()[0];
    expect(other.abilities).toContain('flame_ring');
    cast('fire_bolt');
    cast('immolate', t, other);
    cast('fire_bolt', t, other);
    const before = t.hp;
    cast('flame_ring', t, other);
    expect(before - t.hp).toBe(108);
    expect(w.embers(other, t)).toBeUndefined();
    expect(w.embers(p, t)?.count).toBe(1);
    cast('fire_bolt', t, other);
    w.kill(other, t);
    expect(other.embers).toBeUndefined();
    w.kill(t, p);
    expect(p.embers?.has(t.id)).toBe(false);
  });

  it('lets a hostile Fire specialist choose Starfall at three embers on one enemy', () => {
    const { w, p, cast } = setup();
    const enemy = w.add(w.makeCombatant('soldier', 'wizard', 1, 20, p.x - 15, p.z, 'Ash'));
    enemy.specs = autoSpec('wizard', 20, BUILDS.wizard[0]);
    enemy.abilities = knownAbilities('wizard', enemy.specs);
    enemy.target = p.id;
    p.hp = p.maxHp = 10000;
    for (let i = 0; i < 3; i++) cast('fire_bolt', p, enemy);
    thinkCombatant(w, enemy, 0.05);
    expect(enemy.cast?.ab).toBe('meteor');
  });

  it('preserves base Fire Bolt damage before either finisher unlocks', () => {
    const { w, p, t } = setup(1);
    expect(p.abilities).not.toContain('flame_ring');
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    w.run(2.6);
    expect(t.hp).toBe(9900);
    expect(w.embers(p, t)?.count).toBe(1);
  });
});
