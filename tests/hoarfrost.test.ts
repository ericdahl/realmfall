import { expect, it, vi } from 'vitest';
import { ABILITIES, CLASSES, MOB_BY_ID } from '../src/game/data';
import { LINES, nextUnlock } from '../src/game/specs';
import { World } from '../src/game/world';

const spell = 'hoarfrost';
const classes = ['wizard', 'runecarver'] as const;

function setup(cls: typeof classes[number] = 'wizard', frost = 15) {
  const w = new World(7, { populate: false, headless: true });
  const ch = World.newChar('Frost', CLASSES[cls].realm, cls, 7);
  ch.level = 20;
  ch.specs = cls === 'wizard' ? { fire: 1, frost, storm: 10 } : { runes: 10, frost, darkness: 1 };
  ch.x = -614; ch.z = 350;
  ch.hotbar[9] = 'ice_shard';
  const p = w.spawnPlayer(ch);
  const enemy = (dx: number) => {
    const m = w.add(w.makeMob(MOB_BY_ID.brigand, 20, p.x + dx, p.z));
    m.ai.think = m.ai.wanderAt = m.swingAt = Infinity;
    return m;
  };
  vi.spyOn(w.rng, 'next').mockReturnValue(0.5);
  return { w, p, enemy, ch };
}

it.each(classes)('%s trains at Frost 13 without replacing a binding and loses the spell on respec', cls => {
  const { w, ch, p } = setup(cls, 12);
  expect(nextUnlock(LINES[cls][1], 12)?.label).toBe('Hoarfrost at 13');
  expect(p.abilities).not.toContain(spell);
  expect(w.train('frost')).toBeNull();
  expect(p.abilities).toContain(spell);
  expect(w.powerLevel(p, ABILITIES[spell])).toBe(13);
  expect(ch.hotbar[9]).toBe('ice_shard');
  ch.freeRespec = true;
  expect(w.respec()).toBeNull();
  expect(p.abilities).not.toContain(spell);
  expect(ch.hotbar).not.toContain(spell);
});

it.each(classes)('%s samples distance and cover on release, with no slow, projectile or friendly fire', cls => {
  const { w, p, enemy } = setup(cls);
  const core = enemy(2), mid = enemy(4), edge = enemy(6), leaving = enemy(1), hidden = enemy(1);
  enemy(1).realm = p.realm;
  w.useAbility(p, spell);
  expect(p.cast?.end).toBeCloseTo(2.2);
  w.run(2.15);
  leaving.x = p.x + 6.01;
  hidden.z += 3;
  w.segments.push({ ax: p.x - 2, az: p.z + 2, bx: p.x + 2, bz: p.z + 2, h: 10 });
  w.run(0.1);
  const hits = w.events.filter(ev => ev.type === 'dmg' && ev.src === p.id);
  expect(hits).toHaveLength(3);
  const full = (10 + 15 * 6.3) * w.statMul(p, 'int');
  for (const [target, factor] of [[core, 1], [mid, 0.625], [edge, 0.25]] as const) {
    expect(hits).toContainEqual(expect.objectContaining({ id: target.id, amount: Math.round(full * factor), school: 'cold' }));
    expect(target.effects).toHaveLength(0);
  }
  expect(w.events.some(ev => ev.type === 'projectile')).toBe(false);
});

it('shares five hits across a packed crowd', () => {
  const { w, p, enemy } = setup();
  for (let i = 0; i < 10; i++) enemy(1);
  w.useAbility(p, spell);
  w.run(2.25);
  const half = Math.round((10 + 15 * 6.3) * w.statMul(p, 'int') / 2);
  expect(w.events.filter(ev => ev.type === 'dmg' && ev.amount === half)).toHaveLength(10);
});

it('cancels on movement without payment and charges 14% on an empty release', () => {
  const { w, p } = setup();
  w.useAbility(p, spell);
  w.input.mx = 1;
  w.tick(0.05);
  expect(p.cast).toBeNull();
  expect(p.power).toBe(p.maxPower);
  w.input.mx = 0;
  w.tick(0.05);
  w.useAbility(p, spell);
  w.run(2.15);
  expect(p.power).toBe(p.maxPower);
  w.run(0.1);
  expect(p.power).toBeCloseTo(p.maxPower * 0.86);
});

it.each([false, true])('uses the normal two-second root grace after Nova (haste=%s)', haste => {
  const { w, p, enemy } = setup();
  const target = enemy(2);
  w.tick(0.05);
  if (haste) w.addEffect(p, p, ABILITIES.haste.effects![0]);
  expect(w.useAbility(p, 'frost_nova')).toBeNull();
  const root = target.effects.find(f => f.type === 'root')!;
  expect(root).toBeDefined();
  expect(w.useAbility(p, spell)).toBeNull();
  w.run(2.25);
  expect(w.has(target, 'root')).toBe(haste);
  if (haste) {
    expect(target.effects).toContain(root);
    w.useAbility(p, spell);
    w.run(2);
    expect(w.has(target, 'root')).toBe(false);
  }
  expect(p.cds.frost_nova).toBeCloseTo(25.05);
  expect(p.cds.hailstorm).toBeUndefined();
});

it('a rooted attacker can still interrupt the queued cast after Focus', () => {
  const { w, p, enemy } = setup();
  const t = enemy(1);
  w.tick(0.05);
  w.addEffect(p, p, ABILITIES.haste.effects![0]);
  w.useAbility(p, 'frost_nova');
  w.useAbility(p, 'focus');
  w.useAbility(p, spell);
  w.useAbility(p, spell);
  w.damage(p, t, 1, 'melee', false, 'hit');
  expect(p.cast?.focus).toBe(true);
  w.run(2);
  expect(w.has(t, 'root')).toBe(true);
  expect(p.cast?.focus).toBe(false);
  w.damage(p, t, 1, 'melee', false, 'hit');
  expect(p.cast).toBeNull();
  expect(w.events.filter(e => e.type === 'aoe' && e.ab === spell)).toHaveLength(1);
});

function pack(cls: typeof classes[number], radius: number) {
  const { w, p, enemy } = setup(cls);
  const c = w.add(w.makeCombatant('companion', cls, CLASSES[cls].realm, 20, p.x, p.z, 'Ally'));
  c.leader = p.id;
  c.abilities = p.abilities;
  c.specs = p.specs;
  const foes = [enemy(radius), enemy(radius), enemy(radius)];
  for (const m of foes) m.target = p.id;
  c.target = p.target = foes[0].id;
  p.lastCombat = w.t;
  return { w, p, c, foes };
}

it.each(['root', 'mez'] as const)('spares a late %s in a held pack', type => {
  const { w, c, p, foes } = pack('wizard', 2);
  w.tick(0.05);
  expect(c.cast?.ab).toBe(spell);
  w.addEffect(foes[1], p, { type, dur: 15 });
  if (type === 'root') w.setRootOrder(foes[1]);
  w.run(2.3);
  expect(w.has(foes[1], type)).toBe(true);
  expect(w.events).toContainEqual({ type: 'castEnd', id: c.id, ab: spell, ok: false });
});

it.each(classes)('%s keeps an instant escape when pressed', cls => {
  const { w, c, foes } = pack(cls, 2);
  foes[0].target = c.id;
  if (cls === 'runecarver') c.cds.frost_nova = 10;
  w.tick(0.05);
  expect(c.cast?.ab).not.toBe(spell);
  if (cls === 'wizard') expect(w.has(foes[0], 'root')).toBe(true);
  else expect(c.cds.rune_blast).toBeCloseTo(15.05);
});

it('discounts three targets on the slope even within four metres', () => {
  const { w, c } = pack('wizard', 4);
  w.tick(0.05);
  expect(c.cast?.ab).not.toBe(spell);
});

it('keeps the ranged snare and its cooldown independent of the blast', () => {
  const { w, p, enemy } = setup();
  const target = enemy(16);
  expect(w.useAbility(p, 'hailstorm', target.id)).toBeNull();
  w.run(3.05);
  expect(w.has(target, 'snare')).toBe(true);
  expect(p.cds.hailstorm - w.t).toBeCloseTo(30, 0);
  expect(w.useAbility(p, spell)).toBeNull();
});

it.each(['scatter', 'pressure', 'power'])('rechecks the pack before another cast after %s changes', change => {
  const { w, c, foes } = pack('runecarver', 1.5);
  w.tick(0.05);
  expect(c.cast?.ab).toBe(spell);
  w.run(2.1);
  if (change === 'scatter') for (const m of foes) m.x += 8;
  if (change === 'pressure') foes[0].target = c.id;
  if (change === 'power') c.power = 0;
  w.run(0.7);
  expect(w.events.filter(e => e.type === 'castStart' && e.ab === spell)).toHaveLength(1);
});
