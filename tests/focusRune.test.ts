import { expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { ABILITIES, CLASSES, MOB_BY_ID, type ClassId } from '../src/game/data';
import { inside } from '../src/game/hazards';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';
import { abilityTip } from '../src/ui/hud';

function setup(cls: ClassId = 'runecarver') {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Stone', CLASSES[cls].realm, cls, 7);
  Object.assign(ch, { level: 20, specs: autoSpec(cls, 20, [0.7, 0.7, 0.7]), x: -606, z: 350 });
  if (cls === 'runecarver') ch.specs = autoSpec(cls, 20, BUILDS.runecarver[0]);
  const p = w.spawnPlayer(ch);
  const t = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 16, p.z));
  p.target = t.id;
  const focus = (e = p) => expect(w.useAbility(e, 'focus', e.id)).toBeNull();
  const begin = (id: string, e = p) => {
    expect(w.useAbility(e, id, t.id)).toBeNull();
    return duration(e);
  };
  return { w, p, t, focus, begin };
}
function duration(e: Entity) { return e.cast!.end - e.cast!.start; }

it.each(['wizard', 'cleric', 'mistweaver'] as const)('keeps %s Focus unchanged', cls => {
  const { w, p, focus } = setup(cls);
  focus();
  expect(p.focusRune).toBeUndefined();
  expect(w.has(p, 'focus')).toBe(true);
  expect(abilityTip('focus', cls)).toContain(ABILITIES.focus.desc);
});

it('protects one cast from hits but still cancels on movement', () => {
  const { w, p, t, focus, begin } = setup();
  expect(abilityTip('focus', p.cls)).toContain('8%');
  focus();
  expect(begin('rune_bolt')).toBeCloseTo(2.5 / 1.08);
  w.damage(p, t, 1, 'melee', false, 'hit');
  expect(p.cast?.focus).toBe(true);
  w.input.mx = 1;
  w.tick(0.05);
  expect(p.cast).toBeNull();
  expect(begin('great_rune')).toBeCloseTo(3.5 / 1.08);
  w.damage(p, t, 1, 'melee', false, 'hit');
  expect(p.cast).toBeNull();
});

it('samples the inclusive edge once, handles displacement and expires during a cast', () => {
  const { w, p, focus, begin } = setup();
  focus();
  p.x += 3;
  expect(begin('rune_bolt')).toBeCloseTo(2.5 / 1.08);
  w.moveBy(p, 0.2, 0);
  expect(w.inFocusRune(p)).toBe(false);
  expect(duration(p)).toBeCloseTo(2.5 / 1.08);
  w.interrupt(p, 'Test');
  expect(begin('great_rune')).toBeCloseTo(3.5);
  w.interrupt(p, 'Test');
  p.x = p.focusRune!.x;
  w.t = 7.95;
  expect(begin('great_rune')).toBeCloseTo(3.5 / 1.08);
  w.tick(0.05);
  expect(p.focusRune).toBeUndefined();
  expect(duration(p)).toBeCloseTo(3.5 / 1.08);
  w.interrupt(p, 'Test');
  expect(begin('rune_bolt')).toBeCloseTo(2.5);
});

it('adds to ordinary haste without accelerating roots or Frost', () => {
  const { w, p, focus, begin } = setup();
  focus();
  w.addEffect(p, p, ABILITIES.haste.effects![0]);
  expect(begin('binding_rune')).toBeCloseTo(1.6 / 1.15);
  w.interrupt(p, 'Test');
  expect(begin('frost_lance')).toBeCloseTo(ABILITIES.frost_lance.cast! / 1.15);
  w.interrupt(p, 'Test');
  expect(begin('rune_bolt')).toBeCloseTo(2.5 / 1.23);
});

it('keeps overlapping runes personal, replaces one and clears both on travel', () => {
  const { w, p, focus, begin } = setup();
  w.hire('caster', 0);
  const hire = w.companions()[0];
  hire.x = p.x; hire.z = p.z;
  focus();
  expect(w.inFocusRune(hire)).toBe(false);
  focus(hire);
  expect(begin('rune_bolt', hire)).toBeCloseTo(2.5 / 1.08);
  w.interrupt(hire, 'Test');
  p.x += 5;
  p.cds.focus = 0;
  w.t = 1;
  focus();
  expect(p.focusRune).toMatchObject({ x: p.x, until: 9 });
  p.x = hire.x;
  expect(w.inFocusRune(p)).toBe(false);
  expect(w.inFocusRune(hire)).toBe(true);
  expect(w.teleport(p.x, p.z, 'Home')).toBe(true);
  expect([p.focusRune, hire.focusRune]).toEqual([undefined, undefined]);
});

it('lets a hired Runecarver focus but leave an unsafe rune', () => {
  const { w, p, t } = setup();
  w.hire('caster', 0);
  const hire = w.companions()[0];
  hire.abilities = ['focus', 'rune_bolt'];
  p.attacking = true;
  thinkCombatant(w, hire, 0.05);
  expect(hire.cast?.focus).toBe(true);
  expect(duration(hire)).toBeCloseTo(2.5 / 1.08);
  const h = w.mark(t, 'grave_cleave', { kind: 'circle', x: hire.x, z: hire.z, r: 4 }, 5, { dmg: 0.5, school: 'fire' });
  w.run(1.8);
  expect(inside(h.shape, hire)).toBe(false);
  expect(w.inFocusRune(hire)).toBe(false);
  expect(w.events.some(e => e.type === 'castEnd' && e.id === hire.id && !e.ok)).toBe(true);
});

it('gives hostile casters the same bonus and clears the rune on death', () => {
  const { w, p } = setup();
  const enemy = w.add(w.makeCombatant('soldier', 'runecarver', 1, 20, p.x - 16, p.z, 'Stone'));
  enemy.target = p.id;
  enemy.abilities = ['focus', 'rune_bolt'];
  thinkCombatant(w, enemy, 0.05);
  expect(duration(enemy)).toBeCloseTo(2.5 / 1.08);
  w.kill(enemy, p);
  expect(enemy.focusRune).toBeUndefined();
});
