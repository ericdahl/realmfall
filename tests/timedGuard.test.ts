import { expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { makeItem } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import { World } from '../src/game/world';

function arena() {
  const w = new World(7, { headless: true, populate: false });
  const c = World.newChar('Ward', 0, 'warden', 7);
  Object.assign(c, { level: 20, x: -606, z: 350, specs: autoSpec('warden', 20, BUILDS.warden[0]) });
  const p = w.spawnPlayer(c);
  const t = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z));
  t.hp = t.maxHp = 10000;
  p.target = t.id;
  t.target = p.id;
  p.facing = 0;
  t.facing = Math.PI;
  w['rebuildGrid']();
  w['awake'] = () => false;
  w.rng.range = (a, b) => (a + b) / 2;
  w.rng.chance = prob => prob === 1;
  const use = () => w.useAbility(p, 'riposte');
  const defend = (how: 'block' | 'parry' | 'evade' | 'hit' = 'block', ranged = false) => {
    const saved = { block: p.block, parry: p.parry, evade: p.evade };
    if (how !== 'hit') p[how] = 1;
    w['swing'](t, p, ranged);
    Object.assign(p, saved);
  };
  return { w, p, t, c, use, defend };
}

it('guards for exactly sixteen 50 ms ticks, including the opening but excluding the end', () => {
  for (const ticks of [0, 1, 15, 16, 17]) {
    const { w, p, use, defend } = arena();
    w.t = 47.2;
    defend();
    expect(use()).toBeNull();
    expect(w.riposteMode(p)).toBe('guard');
    for (let i = 0; i < ticks; i++) w.tick(0.05);
    defend();
    expect(w.riposteMode(p)).toBe(ticks < 16 ? 'counter' : 'reuse');
  }
});

it('never forces defence or rewards evades, friendly blocks or shots', () => {
  const { w, p, t, use, defend } = arena();
  expect(use()).toBeNull();
  const hp = p.hp;
  defend('hit');
  expect(p.hp).toBeLessThan(hp);
  defend('evade');
  defend('block', true);
  expect(p.lastDefense?.kind).toBe('block');
  w['reportAvoid'](p, p, 'block', true);
  expect(w.riposteMode(p)).toBe('guard');
  expect(use()).toMatch(/already guarding/);
  w.t = 0.8;
  expect(use()).toMatch(/recovering/);
  expect(w.styleBlocked(p, t, ABILITIES.riposte)).toMatch(/parry/);
  w.t = 11.95;
  expect(use()).toMatch(/recovering/);
  expect(p.cds.guard).toBe(12);
  w.t = 12;
  expect(use()).toBeNull();
});

it('allows one counter for three seconds, even under multiple attackers', () => {
  const { w, p, use, defend } = arena();
  use();
  defend();
  w.t = 0.6;
  const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 2, p.z));
  w['reportAvoid'](wolf, p, 'block', true);
  expect(p.timedGuard).toEqual({ phase: 'counter', until: 3 });
  w.t = 2.95;
  expect(w.riposteMode(p)).toBe('counter');
  w.t = 3;
  expect(use()).toMatch(/recovering/);
  expect(p.queuedStyle).toBeNull();
});

it('adds 15% to one direct hit, keeping ordinary parry timing, cost, thorns and control intact', () => {
  function attempt(how: 'plain' | 'block' | 'parry') {
    const { w, p, t, use, defend } = arena();
    w.addEffect(t, t, ABILITIES.thorn_skin.effects![0]);
    if (how !== 'plain') expect(use()).toBeNull();
    defend(how === 'plain' ? 'parry' : how);
    if (how === 'plain') w.t = 5;
    expect(use()).toBeNull();
    expect(p.endu).toBe(100);
    const hp = p.hp;
    w['combat'](p);
    expect(p.lastStyle?.id).toBe('riposte');
    expect(p.endu).toBe(96);
    expect(w.stunned(t)).toBe(false);
    if (how !== 'plain') expect(use()).toMatch(/recovering/);
    return { damage: t.maxHp - t.hp, thorns: hp - p.hp };
  }
  const base = attempt('plain');
  const perfect = attempt('block');
  expect(Math.abs(perfect.damage - 1.15 * base.damage)).toBeLessThan(1.1);
  expect(perfect.thorns).toBe(base.thorns);
  expect(attempt('parry')).toEqual(perfect);
});

it('spends even on a miss, without locking out a later ordinary parry', () => {
  const { w, p, t, use, defend } = arena();
  use(); defend('parry'); use();
  expect(use()).toMatch(/already prepared/);
  t.parry = 1;
  w['combat'](p);
  expect(t.lastDefense?.kind).toBe('parry');
  expect(use()).toMatch(/recovering/);
  w.t = 1;
  defend('parry');
  expect(w.riposteMode(p)).toBe('parry');
  expect(use()).toBeNull();
  expect(p.cds.guard).toBe(12);
  w.t = 6.05;
  expect(w.styleBlocked(p, t, ABILITIES.riposte)).toMatch(/parry/);
});

it('checks range, endurance and control for both presses and again at the swing', () => {
  const { w, p, t, use, defend } = arena();
  function invalid() {
    t.x += 10;
    expect(use()).toMatch(/too far/);
    t.x -= 10;
    p.endu = 3;
    expect(use()).toMatch(/fatigued/);
    p.endu = 4;
    w.addEffect(p, t, { type: 'stun', dur: 1 });
    expect(use()).toMatch(/stunned/);
    p.effects = [];
  }
  invalid();
  expect(p.cds.guard).toBeUndefined();
  use(); defend(); invalid();
  expect(w.riposteMode(p)).toBe('counter');
  expect(use()).toBeNull();
  p.endu = 3;
  w['combat'](p);
  expect(p.lastStyle).toBeNull();
  expect(w.riposteMode(p)).toBe('reuse');
});

it('reserves one scheduled halberd swing without banking it after a retreat', () => {
  for (const retreat of [true, false]) {
    const { w, p, t, c, use, defend } = arena();
    const pole = makeItem(new Rng(1), c.cls, 20, { weapon: 'halberd' });
    c.bag.push(pole); w.equip(pole.uid);
    expect(p.shield).toBe(false);
    p.swingAt = p.weapon.speed;
    use(); defend('parry'); use();
    w.t = 4.4;
    if (retreat) t.x += 10;
    w['combat'](p);
    if (retreat) { t.x -= 10; w.t += 0.2; w['combat'](p); }
    expect(p.lastStyle?.id).toBe(retreat ? undefined : 'riposte');
  }
});

it('shows the same wind-up to hired and hostile Wardens, with no advance defence roll', () => {
  const { w, p, t, use } = arena();
  expect(w.hire('tank', 0)).toBeNull();
  const hire = w.companions()[0];
  const foe = w.add(w.makeCombatant('soldier', 'warden', 1, 20, p.x + 2, p.z, 'Rival'));
  p.attacking = true;
  use();
  for (const a of [hire, foe]) {
    const enemy = a === hire ? t : p;
    a.abilities = ['riposte'];
    a.x = p.x + 1; a.z = p.z;
    a.target = enemy.id;
    enemy.target = a.id;
    enemy.attacking = true;
    enemy.swingAt = w.t + 1.2;
    thinkCombatant(w, a, 0.05);
    expect(a.timedGuard).toBeUndefined();
    enemy.swingAt = w.t + 0.5;
    expect(w.guardCue(a, enemy)).toBe(true);
    thinkCombatant(w, a, 0.05);
    expect(w.riposteMode(a)).toBe('guard');
    expect(a.lastDefense).toBeNull();
    w['reportAvoid'](enemy, a, 'block', true);
    thinkCombatant(w, a, 0.05);
    expect(a.queuedStyle).toBe('riposte');
    expect(w.riposteMode(a)).toBe('queued');
  }
  expect(w.riposteMode(p)).toBe('guard');
  w.kill(foe, p);
  expect(foe.timedGuard).toBeUndefined();
  expect(foe.queuedStyle).toBeNull();
  expect(w.riposteMode(hire)).toBe('queued');
});

it('requires an approaching melee swing in view and aimed at the Warden for the cue', () => {
  const { w, p, t } = arena();
  Object.assign(t, { attacking: true, swingAt: 0.6 });
  expect(w.guardCue(p, t)).toBe(true);
  t.facing = 0;
  expect(w.guardCue(p, t)).toBe(false);
  t.facing = Math.PI;
  t.x += 10;
  expect(w.guardCue(p, t)).toBe(false);
  t.x -= 10;
  t.target = null;
  expect(w.guardCue(p, t)).toBe(false);
  t.target = p.id;
  t.weapon = { ...t.weapon, ranged: true };
  expect(w.guardCue(p, t)).toBe(false);
});

it('loses the bonus on a different queued style without resetting the guard cooldown', () => {
  const { w, p, use, defend } = arena();
  use(); defend(); use();
  expect(w.useAbility(p, 'slash')).toBeNull();
  expect(p.queuedStyle).toBe('slash');
  expect(w.riposteMode(p)).toBe('reuse');
  expect(p.cds.guard).toBe(12);
});
