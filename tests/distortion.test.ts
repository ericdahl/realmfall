import { describe, expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS, knownAbilities } from '../src/game/specs';
import { World } from '../src/game/world';

function setup() {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Violet', 1, 'mistweaver', 7);
  Object.assign(ch, { level: 20, specs: autoSpec('mistweaver', 20, BUILDS.mistweaver[2]), x: -606, z: 350 });
  const p = w.spawnPlayer(ch);
  const targets = [12, 13].map(dx => w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + dx, p.z)));
  for (const v of targets) v.hp = v.maxHp = 10000;
  const [t, other] = targets;
  p.target = t.id;
  // Freeze targets and damage rolls. Keep actual cast times, interrupts, flight events and ticks.
  const sim = w as unknown as {
    awake(): boolean;
    defenseRoll(): string;
    spellAmount(): number;
  };
  sim.awake = () => false;
  sim.defenseRoll = () => 'hit';
  sim.spellAmount = () => 100;
  w.rng.chance = () => false;
  const cast = (id: string, victim = t, caster = p) => {
    expect(w.useAbility(caster, id, victim.id)).toBeNull();
    for (let i = 0; caster.cast && i < 100; i++) w.tick(0.05);
    expect(caster.cast).toBeNull();
  };
  return { w, p, t, other, sim, cast };
}

describe('Mistweaver distortions', () => {
  it.each(['light_bolt', 'radiant_lance'])('folds the bonus into one %s hit without waking neighbours', id => {
    const { w, p, t, other, cast } = setup();
    w.addEffect(other, p, { type: 'mez', dur: 20 });
    cast('void_bolt');
    expect(w.distortion(p, t)?.until).toBe(w.t + 5);
    w.events.length = 0;
    cast(id);
    expect(w.events.filter(ev => ev.type === 'dmg')).toMatchObject([{ id: t.id, amount: 112 }]);
    expect(w.events.filter(ev => ev.type === 'projectile')).toMatchObject([{ to: t.id, distortion: 'collapse' }]);
    expect(w.events.some(ev => ev.type === 'heal' || ev.type === 'aoe')).toBe(false);
    expect(w.has(other, 'mez')).toBe(true);
    expect(w.distortion(p, t)).toBeUndefined();
    cast(id);
    expect(t.dmgBy.get(p.id)).toBe(312);
  });

  it('refreshes one mark without stacking and ignores later Entropy ticks', () => {
    const { w, p, t, cast } = setup();
    cast('void_bolt');
    cast('entropy');
    expect(w.distortion(p, t)?.until).toBe(w.t + 5);
    cast('light_bolt');
    expect(w.events.filter(e => e.type === 'dmg' && e.school === 'light')).toMatchObject([{ amount: 112 }]);
    w.run(3);
    expect(w.has(t, 'dot')).toBe(true);
    expect(p.distortions).toBeUndefined();
    cast('entropy');
    w.run(5.1);
    expect(w.events.some(e => e.type === 'dmg' && e.school === 'bleed')).toBe(true);
    expect(w.distortion(p, t)).toBeUndefined();
  });

  it('keeps the original target through a selection change and visual flight', () => {
    const { w, p, t, other, cast } = setup();
    cast('void_bolt');
    cast('void_bolt', other);
    expect(w.useAbility(p, 'light_bolt')).toBeNull();
    p.target = other.id;
    w.run(2.6);
    const shot = w.events.find(e => e.type === 'projectile' && e.ab === 'light_bolt');
    expect(shot).toMatchObject({ to: t.id, distortion: 'collapse' });
    expect(t.dmgBy.get(p.id)).toBe(212);
    expect(other.dmgBy.get(p.id)).toBe(100);
    expect(w.distortion(p, other)).toBeDefined();
    expect(w.distortion(p, t)).toBeUndefined();
  });

  it('ignores resists, interruption and immunity acquired mid-cast', () => {
    const { w, p, t, sim, cast } = setup();
    sim.defenseRoll = () => 'resist';
    cast('entropy');
    expect(w.distortion(p, t)).toBeUndefined();
    sim.defenseRoll = () => 'hit';
    expect(w.useAbility(p, 'void_bolt')).toBeNull();
    t.invulnerable = true;
    w.run(2.2);
    expect(w.distortion(p, t)).toBeUndefined();
    t.invulnerable = false;
    cast('void_bolt');
    const mark = w.distortion(p, t);
    expect(mark).toBeDefined();
    expect(w.useAbility(p, 'radiant_lance')).toBeNull();
    w.damage(p, t, 1, 'melee', false, 'hit');
    expect(p.cast).toBeNull();
    sim.defenseRoll = () => 'resist';
    cast('light_bolt');
    expect(w.distortion(p, t)).toBe(mark);
    expect(w.events.some(e => e.type === 'projectile' && e.distortion === 'collapse')).toBe(false);
    sim.defenseRoll = () => 'hit';
    cast('radiant_lance'); // expired during the second cast
    expect(t.dmgBy.get(p.id)).toBe(200);
  });

  it('leaves the mark untouched if the enemy becomes immune to Light in mid-cast', () => {
    const { w, p, t, cast } = setup();
    cast('void_bolt');
    const mark = w.distortion(p, t);
    expect(w.useAbility(p, 'light_bolt')).toBeNull();
    t.invulnerable = true;
    w.run(2.6);
    expect(w.distortion(p, t)).toBe(mark);
    expect(t.dmgBy.get(p.id)).toBe(100);
    expect(w.events.some(e => e.type === 'projectile' && e.distortion === 'collapse')).toBe(false);
  });

  it('lets a hired Light specialist spend their snare mark without another command', () => {
    const { w, p, t, cast } = setup();
    w.hire('caster', 0);
    const hire = w.companions()[0];
    p.attacking = true;
    cast('void_bolt', t, hire);
    thinkCombatant(w, hire, 0.05);
    expect(hire.cast?.ab).toBe('radiant_lance');
    w.run(3.3);
    expect(t.dmgBy.get(hire.id)).toBe(212);
  });

  it('keeps the hireling and player independent and clears marks when either side dies', () => {
    const { w, p, t, other, cast } = setup();
    w.hire('caster', 0);
    const hire = w.companions()[0];
    cast('void_bolt');
    cast('light_bolt', t, hire);
    expect(t.dmgBy.get(hire.id)).toBe(100);
    expect(w.distortion(p, t)).toBeDefined();
    cast('void_bolt', t, hire);
    expect(w.distortion(p, t)).toBeDefined();
    expect(w.distortion(hire, t)).toBeDefined();
    w.kill(hire, other);
    expect(hire.distortions).toBeUndefined();
    w.kill(t, p);
    expect(p.distortions?.has(t.id)).toBe(false);
  });

  it('lets a hostile hybrid follow a snare and Entropy with Radiant Lance', () => {
    const { w, p, cast } = setup();
    const enemy = w.add(w.makeCombatant('soldier', 'mistweaver', 0, 20, p.x - 16, p.z, 'Gloam'));
    enemy.specs = autoSpec('mistweaver', 20, BUILDS.mistweaver[2]);
    enemy.abilities = knownAbilities('mistweaver', enemy.specs);
    enemy.target = p.id;
    p.hp = p.maxHp = 10000;
    cast('void_bolt', p, enemy);
    cast('entropy', p, enemy);
    thinkCombatant(w, enemy, 0.05);
    expect(enemy.cast?.ab).toBe('radiant_lance');
    w.run(3.3);
    expect(w.events.some(e => e.type === 'projectile' && e.from === enemy.id && e.distortion === 'collapse')).toBe(true);
  });
});
