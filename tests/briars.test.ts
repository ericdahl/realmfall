import { expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { ABILITIES, CLASSES, MOB_BY_ID } from '../src/game/data';
import { makeItem } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import { World } from '../src/game/world';

function setup(cls: 'thornguard' | 'warden' = 'thornguard') {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Rowan', CLASSES[cls].realm, cls, 7);
  Object.assign(ch, { level: 20, x: -606, z: 350, specs: autoSpec(cls, 20, BUILDS[cls][0]) });
  const p = w.spawnPlayer(ch);
  const t = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z));
  t.hp = t.maxHp = 100000;
  t.facing = Math.PI;
  p.target = t.id;
  p.facing = 0;
  w['rebuildGrid']();
  w.rng.range = (lo, hi) => (lo + hi) / 2;
  w.rng.chance = chance => chance === 1;
  const skin = (e = p) => expect(w.useAbility(e, 'thorn_skin', e.id)).toBeNull();
  function block(defender = p, attacker = t) {
    const old = defender.block;
    defender.lastDefense = null;
    defender.block = 1;
    w['swing'](attacker, defender, false);
    defender.block = old;
    expect(defender.lastDefense).toEqual({ kind: 'block', t: w.t });
  }
  return { w, ch, p, t, skin, block };
}

it('requires a hostile block with Thorn Skin and rate-limits attackers together', () => {
  const { w, p, t, skin, block } = setup();
  const other = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 2, p.z + 1));
  block();
  skin();
  w['reportAvoid'](t, p, 'parry');
  w['reportAvoid'](w.makeCombatant('guard', 'bard', 1, 20, p.x, p.z, 'Ally'), p, 'block');
  expect(w.briars(p)).toBeUndefined();
  block();
  w.t = 0.95; block(p, other);
  expect(w.briars(p)?.count).toBe(1);
  w.t = 1; block(p, other);
  w.t = 2; block();
  w.t = 8; block();
  expect(w.briars(p)).toMatchObject({ count: 3, until: 10 });
  w.t = 10;
  expect(w.briars(p)).toBeUndefined();
  block();
  expect(w.briars(p)?.count).toBe(1);
});

it.each(['shield_bash', 'shield_slam'])('%s spends on a landed hit only and leaves thorns and stun intact', id => {
  function counter(count: number, immune = false) {
    const { w, p, t, skin, block } = setup();
    skin();
    // An ordinary block before Thorn Skin would also enable Shield Slam.
    p.lastDefense = { kind: 'block', t: w.t };
    for (let i = 0; i < count; i++) { w.t = i; block(); }
    if (immune) t.immune = { stun: 99 };
    w.addEffect(t, t, ABILITIES.thorn_skin.effects![0]);
    const hp = p.hp;
    expect(w.useAbility(p, id)).toBeNull();
    if (id === 'shield_slam') {
      expect(w.briars(p)?.count ?? 0).toBe(count);
      w['swing'](p, t, false);
    }
    expect(w.briars(p)).toBeUndefined();
    const stun = t.effects.find(f => f.type === 'stun');
    if (immune) expect(stun).toBeUndefined();
    else expect(stun?.until).toBe(w.t + (id === 'shield_slam' ? 2 : 3));
    if (count) {
      block();
      expect(w.briars(p)).toBeUndefined();
    }
    return { hit: t.maxHp - t.hp, reflection: hp - p.hp };
  }
  const base = counter(0);
  expect(base.reflection).toBeGreaterThan(0);
  for (const n of [1, 2, 3]) {
    const result = counter(n);
    expect(Math.abs(result.hit - base.hit * (1 + 0.05 * n))).toBeLessThan(1.1);
    expect(result.reflection).toBe(base.reflection);
  }
  expect(counter(3, true)).toEqual(counter(3));
});

it('keeps briars on a miss but drops them immediately when Thorn Skin is removed', () => {
  const { w, p, skin, block } = setup();
  skin(); block();
  w['defenseRoll'] = () => 'miss';
  expect(w.useAbility(p, 'shield_bash')).toBeNull();
  expect(w.briars(p)?.count).toBe(1);
  p.effects = [];
  expect(w.briars(p)).toBeUndefined();
});

it('keeps charges through a blocked Bash, parried Slam and regular swings', () => {
  const { w, p, t, skin, block } = setup();
  skin(); block();
  t.shield = true; t.block = 1;
  expect(w.useAbility(p, 'shield_bash')).toBeNull();
  expect(t.lastDefense?.kind).toBe('block');
  t.block = 0; t.parry = 1;
  expect(w.useAbility(p, 'shield_slam')).toBeNull();
  w['swing'](p, t, false);
  expect(t.lastDefense?.kind).toBe('parry');
  t.parry = 0;
  w['swing'](p, t, false);
  expect(w.briars(p)?.count).toBe(1);
});

it('keeps the shield on a spear swap, clears on removal, loss of the buff and death', () => {
  const { w, p, ch, t, skin, block } = setup();
  skin(); block();
  const spear = makeItem(new Rng(1), ch.cls, 20, { weapon: 'spear' });
  ch.bag.push(spear);
  w.equip(spear.uid);
  expect(p.weapon.kind).toBe('spear');
  expect(w.briars(p)?.count).toBe(1);
  // Both legal grips currently keep the shield. Simulate losing it and putting it back.
  p.shield = false;
  w.tick(0.05);
  expect(w.useAbility(p, 'shield_bash')).toMatch(/shield/);
  w['reportAvoid'](t, p, 'block');
  p.shield = true;
  expect(w.briars(p)).toBeUndefined();
  w.t = 29; block();
  expect(w.briars(p)?.until).toBe(30);
  w.t = 30;
  expect(w.briars(p)).toBeUndefined();
  w.t = 41; skin(); block();
  w.kill(p, t);
  expect(w.briars(p)).toBeUndefined();
});

it('leaves Warden shield attacks unchanged even with a thorns effect', () => {
  const { w, p, block } = setup('warden');
  w.addEffect(p, p, ABILITIES.thorn_skin.effects![0]);
  block();
  expect(w.briars(p)).toBeUndefined();
  expect(w.useAbility(p, 'shield_bash')).toBeNull();
});

it('keeps briars personal and lets allied and hostile AI counter after a block', () => {
  const { w, p, t, block, skin } = setup();
  expect(w.hire('tank', 0)).toBeNull();
  const hire = w.companions()[0];
  const foe = w.add(w.makeCombatant('soldier', 'thornguard', 0, 20, p.x + 2, p.z, 'Rival'));
  skin(); block();
  p.attacking = true;
  for (const e of [hire, foe]) {
    const enemy = e === hire ? t : p;
    e.abilities = ['thorn_skin', 'shield_slam'];
    e.x = p.x + 1; e.z = p.z;
    e.facing = e === hire ? 0 : Math.PI;
    e.target = enemy.id;
    enemy.target = e.id;
    thinkCombatant(w, e, 0.05);
    expect(w.has(e, 'thorns')).toBe(true);
    block(e, enemy);
    expect(w.briars(e)?.count).toBe(1);
    thinkCombatant(w, e, 0.05);
    expect(e.queuedStyle).toBe('shield_slam');
    w['swing'](e, enemy, false);
    expect(w.briars(e)).toBeUndefined();
  }
  expect(w.briars(p)?.count).toBe(1);
});
