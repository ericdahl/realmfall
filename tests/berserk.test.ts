import { expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { World } from '../src/game/world';
import { abilityTip } from '../src/ui/hud';

function fight() {
  const w = new World(7, { headless: true, populate: false });
  const c = World.newChar('Hroth', 2, 'huskarl', 7);
  Object.assign(c, { level: 20, specs: autoSpec('huskarl', 20, BUILDS.huskarl[1]), x: -606, z: 350 });
  const p = w.spawnPlayer(c);
  const t = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z));
  p.target = t.id;
  p.facing = 0;
  t.hp = t.maxHp = 100000;
  w['rebuildGrid']();
  w['defenseRoll'] = () => 'hit';
  w.rng.chance = () => false;
  w.rng.range = (a, b) => (a + b) / 2;
  const hit = (a = p, ranged = false) => {
    const hp = t.hp;
    w['swing'](a, t, ranged);
    return hp - t.hp;
  };
  const start = (a = p) => expect(w.useAbility(a, 'berserk', a.id)).toBeNull();
  return { w, p, t, hit, start };
}

it('samples health on every hit, including both caps and healing during Berserk', () => {
  const { w, p, hit, start } = fight();
  const base = hit();
  expect(abilityTip('berserk', p.cls)).toContain('32%');
  start();
  expect(p.cds.berserk).toBe(60);
  expect(p.endu).toBe(92);
  expect(w.buffSum(p, 'armor')).toBe(-0.2);
  for (const [hp, bonus] of [[1, 18], [0.7, 18], [0.5, 25], [0.4, 28.5], [0.3, 32], [0.01, 32]]) {
    p.hp = p.maxHp * hp;
    expect(Math.abs(hit() - base * (1 + bonus / 100))).toBeLessThan(1.2);
  }
  w.heal(p, p, p.maxHp);
  expect(Math.abs(hit() - base * 1.18)).toBeLessThan(1.2);
});

it('adds to War Cry once and leaves ranged attacks, Gash bleeds and reflections alone', () => {
  const { w, p, t, hit, start } = fight();
  const base = hit();
  w.addEffect(p, p, ABILITIES.war_cry.effects![0]);
  const bow = hit(p, true);
  w.addEffect(t, t, { type: 'thorns', dur: 30, value: 0.25 });
  function gash() {
    p.hp = p.maxHp / 2;
    p.lastStyle = { id: 'cleave', t: w.t };
    p.queuedStyle = 'gash';
    const direct = hit();
    const bleed = t.effects.find(f => f.type === 'dot')?.perTick;
    return { direct, bleed, back: p.maxHp / 2 - p.hp };
  }
  const old = gash();
  start();
  const now = gash();
  expect(old.bleed).toBeGreaterThan(0);
  expect(old.back).toBeGreaterThan(0);
  expect(now).toMatchObject({ bleed: old.bleed, back: old.back });
  expect(Math.abs(now.direct - base * 1.8 * 1.35)).toBeLessThan(2);
  expect(hit(p, true)).toBe(bow);
});

it('applies to a direct Whirling Axe hit', () => {
  function spin(rage: boolean) {
    const { p, t, w, start } = fight();
    if (rage) start();
    expect(w.useAbility(p, 'whirling_axe')).toBeNull();
    return t.maxHp - t.hp;
  }
  const normal = spin(false);
  expect(normal).toBeGreaterThan(0);
  expect(Math.abs(spin(true) - normal * 1.18)).toBeLessThan(1.2);
});

it('expires between consecutive swings, without retiming the next attack', () => {
  const { w, p, t, hit, start } = fight();
  const base = hit();
  start();
  w.t = 14;
  p.attacking = true;
  w['combat'](p);
  expect(p.swingAt).toBeCloseTo(14 + p.weapon.speed);
  expect(t.maxHp - t.hp).toBeGreaterThan(2 * base);
  const prior = t.dmgBy.get(p.id)!;
  w.t = p.swingAt;
  w.tick(0.05);
  expect(t.dmgBy.get(p.id)! - prior).toBe(base);
  expect(w.buffSum(p, 'armor')).toBe(0);
});

it('gives hired and hostile Huskarls the same trade and clears only the fallen fighter', () => {
  const { w, p, t, hit, start } = fight();
  expect(w.hire('tank', 0)).toBeNull();
  const hire = w.companions()[0];
  const foe = w.add(w.makeCombatant('soldier', 'huskarl', 0, 20, p.x + 2, p.z, 'Rival'));
  p.attacking = true;
  start();
  p.hp = p.maxHp / 4;
  for (const a of [hire, foe]) {
    expect(a.cls).toBe('huskarl');
    expect(w.buffSum(a, 'berserk')).toBe(0);
    const base = hit(a);
    t.target = p.id;
    a.target = a === hire ? t.id : p.id;
    a.x = p.x + 1; a.z = p.z;
    a.queuedStyle = null;
    a.hp = a.maxHp * 0.7;
    thinkCombatant(w, a, 0.05);
    expect(w.buffSum(a, 'armor')).toBe(-0.2);
    a.queuedStyle = null;
    expect(Math.abs(hit(a) - base * 1.18)).toBeLessThan(1.2);
    a.hp = a.maxHp / 4;
    expect(Math.abs(hit(a) - base * 1.32)).toBeLessThan(1.2);
  }
  w.damage(p, t, p.maxHp * 2, 'melee', false, 'hit');
  expect(p.dead).toBe(true);
  expect(w.buffSum(p, 'berserk')).toBe(0);
  expect(w.buffSum(p, 'armor')).toBe(0);
  expect(w.buffSum(hire, 'berserk')).toBeGreaterThan(0);
});

it('waits for armour cover when tanking and protects the last 35%', () => {
  const { w, p, t } = fight();
  expect(w.hire('tank', 0)).toBeNull();
  const hire = w.companions()[0];
  hire.x = p.x + 1; hire.z = p.z;
  p.attacking = true;
  function tryAt(fraction: number, tanking: boolean) {
    hire.hp = hire.maxHp * fraction;
    t.target = tanking ? hire.id : p.id;
    thinkCombatant(w, hire, 0.05);
    return w.buffSum(hire, 'berserk') > 0;
  }
  hire.swingAt = w.t + 1;
  expect(tryAt(0.5, false)).toBe(false);
  w.t = hire.swingAt;
  expect(tryAt(1, false)).toBe(false);
  expect(tryAt(0.5, true)).toBe(false);
  expect(tryAt(0.35, false)).toBe(false);
  expect(tryAt(0.5, true)).toBe(true); // Rally is up after dipping below half health.
  expect(w.buffSum(hire, 'armor')).toBeCloseTo(0.05);
});
