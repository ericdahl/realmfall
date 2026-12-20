import { expect, it, vi } from 'vitest';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { DUNGEONS } from '../src/game/dungeon';
import { knownAbilities, LINES, nextUnlock } from '../src/game/specs';
import { World } from '../src/game/world';

const spell = 'mana_collapse';

function setup() {
  const w = new World(7, { populate: false, headless: true });
  const ch = World.newChar('Mist', 1, 'mistweaver', 7);
  ch.level = 20;
  ch.specs = { mana: 14, light: 14, void: 1 };
  ch.x = -606; ch.z = 350;
  ch.hotbar[9] = 'light_bolt';
  const p = w.spawnPlayer(ch);
  const enemy = (dx: number) => {
    const m = w.add(w.makeMob(MOB_BY_ID.brigand, 20, p.x + dx, p.z));
    m.ai.think = m.ai.wanderAt = Infinity;
    return m;
  };
  // Freeze variance, crits and resists so exact coefficients survive rounding.
  vi.spyOn(w.rng, 'next').mockReturnValue(0.5);
  const full = (12 + 14 * 7.6) * w.statMul(p, 'int');
  const hits = () => w.events.filter(ev => ev.type === 'dmg' && ev.src === p.id);
  return { w, p, enemy, full, hits };
}

it('unlocks on Mana 14 and restores the skill without altering saved binds', () => {
  const { w, p } = setup();
  expect(nextUnlock(LINES.mistweaver[2], 13)?.label).toBe('Mana Collapse at 14');
  expect(knownAbilities('mistweaver', { mana: 13 })).not.toContain(spell);
  expect(p.abilities).toContain(spell);
  expect(w.char!.hotbar[9]).toBe('light_bolt');
  expect(w.powerLevel(p, ABILITIES[spell])).toBe(14);
});

it('samples the core, slope and rim on release, preserving a stale selection', () => {
  const { w, p, enemy, full, hits } = setup();
  const aim = enemy(60), leaving = enemy(2), entering = enemy(9);
  const core = enemy(2.5), mid = enemy(5.5), edge = enemy(7);
  const friend = enemy(2);
  friend.realm = p.realm;
  p.target = aim.id;
  aim.burrowed = true;
  expect(w.canUse(p, spell, aim)).toBeNull();
  expect(w.useAbility(p, spell)).toBeNull();
  expect(p.cast?.target).toBe(p.id);
  expect(p.target).toBe(aim.id);
  aim.dead = true;
  w.run(2.45);
  expect(hits()).toHaveLength(0);
  leaving.x = p.x + 7.001;
  entering.x = p.x + 1;
  w.run(0.1);
  expect(hits()).toHaveLength(4);
  for (const [target, factor] of [[entering, 1], [core, 1], [mid, 0.5], [edge, 0.25]] as const) {
    expect(hits()).toContainEqual(expect.objectContaining({ id: target.id, amount: Math.round(full * factor) }));
  }
  expect(w.events.filter(e => e.type === 'aoe')).toHaveLength(1);
  expect(w.events.some(e => e.type === 'projectile')).toBe(false);
});

it('shares five full hits across ten victims before resists and leaves Sunflare alone', () => {
  const { w, p, enemy, full, hits } = setup();
  for (let i = 0; i < 10; i++) enemy(1).swingAt = Infinity;
  w.useAbility(p, spell);
  w.run(2.45);
  vi.spyOn(w.rng, 'chance').mockReturnValueOnce(true).mockReturnValue(false);
  w.run(0.1);
  expect(hits()).toHaveLength(10);
  expect(hits().filter(e => e.type === 'dmg' && e.result === 'resist')).toHaveLength(1);
  expect(hits().filter(e => e.type === 'dmg' && e.amount === Math.round(full / 2))).toHaveLength(9);
  w.events.length = 0;
  w.useAbility(p, 'sunflare');
  expect(hits().filter(e => e.type === 'dmg' && e.amount === Math.round((6 + 3 * 14) * w.statMul(p, 'int')))).toHaveLength(10);
});

it('stops at intact gates, solid walls and dungeon pillars', () => {
  const { w, p, enemy } = setup();
  const t = enemy(5);
  const wall = { ax: p.x + 2, az: p.z - 5, bx: p.x + 2, bz: p.z + 5, h: 10 };
  w.segments.push(wall);
  expect(w.blastReaches(p, t)).toBe(false);
  w.segments.pop();
  w.segments.push({ ...wall, door: 0 });
  const door = w.add(w.makeCombatant('door', 'warden', 0, 20, wall.ax, p.z, 'Gate'));
  w.keeps[0].doorId = door.id;
  expect(w.blastReaches(p, t)).toBe(false);
  door.dead = true;
  expect(w.blastReaches(p, t)).toBe(true);
  const pillar = DUNGEONS[0].pieces.find(q => q.kind === 'pillar')!;
  p.x = pillar.x - 3; t.x = pillar.x + 3; p.z = t.z = pillar.z;
  expect(w.blastReaches(p, t)).toBe(false);
});

it('pays on an empty cast and checks power again before starting the next one', () => {
  const { w, p } = setup();
  p.lastCombat = w.t;
  p.power = 0.16 * p.maxPower;
  expect(w.useAbility(p, spell)).toBeNull();
  w.useAbility(p, spell);
  expect(p.queuedCast).toBe(spell);
  w.run(2.55);
  expect(p.power).toBeLessThan(0.16 * p.maxPower);
  expect(p.cast).toBeNull();
  expect(w.events.filter(e => e.type === 'aoe')).toHaveLength(1);
});

it('spends Focus once and allows an ordinary hit to break the queued repeat', () => {
  const { w, p } = setup();
  w.useAbility(p, 'focus');
  w.useAbility(p, spell);
  w.useAbility(p, spell);
  const foe = w.makeMob(MOB_BY_ID.brigand, 20, p.x + 1, p.z);
  w.damage(p, foe, 1, 'melee', false, 'hit');
  expect(p.cast?.focus).toBe(true);
  w.run(2.55);
  expect(p.cast?.focus).toBe(false);
  w.damage(p, foe, 1, 'melee', false, 'hit');
  expect(p.cast).toBeNull();
  expect(w.events.filter(e => e.type === 'aoe')).toHaveLength(1);
});

it.each(['move', 'stun', 'death', 'hit'])('%s interrupts without damage or payment', reason => {
  const { w, p, enemy } = setup();
  const foe = enemy(3);
  w.useAbility(p, spell);
  if (reason === 'move') w.input.mx = 1;
  if (reason === 'stun') w.addEffect(p, foe, { type: 'stun', dur: 3 });
  if (reason === 'death') w.kill(p, foe);
  if (reason === 'hit') w.damage(p, foe, 1, 'melee', false, 'hit');
  w.run(0.1);
  expect(p.cast).toBeNull();
  // a stun or a blow names who broke the cast; moving off or dying names no one
  const by = reason === 'stun' || reason === 'hit' ? { by: foe.id } : {};
  expect(w.events).toContainEqual({ type: 'castEnd', id: p.id, ab: spell, ok: false, ...by });
  expect(w.events.some(e => e.type === 'aoe')).toBe(false);
  expect(p.power).toBe(p.maxPower);
});

it('allows wards, Surge and a deliberate wake by the player', () => {
  const { w, p, enemy, hits, full } = setup();
  const t = enemy(1);
  w.useAbility(p, 'mana_ward');
  w.useAbility(p, 'arcane_surge');
  w.useAbility(p, spell);
  w.damage(p, t, 1, 'melee', false, 'hit');
  w.addEffect(t, p, { type: 'mez', dur: 10 });
  w.run(2.55);
  expect(w.has(t, 'mez')).toBe(false);
  expect(hits()).toContainEqual(expect.objectContaining({ id: t.id, amount: Math.round(full * 1.25) }));
});

it.each(['companion', 'soldier'] as const)('%s commits to a held pack but spares a late sleeper', kind => {
  const { w, p, enemy } = setup();
  const c = w.add(w.makeCombatant(kind, 'mistweaver', 1, 20, p.x, p.z, 'Ally'));
  if (kind === 'companion') c.leader = p.id;
  c.specs = { mana: 14, light: 14, void: 1 };
  c.abilities = knownAbilities('mistweaver', c.specs);
  const foes = [enemy(1), enemy(2), enemy(3)];
  for (const m of foes) m.target = p.id;
  c.target = p.target = foes[0].id;
  p.lastCombat = w.t;
  w.tick(0.05);
  expect(c.cast?.ab).toBe(spell);
  w.addEffect(foes[1], p, { type: 'mez', dur: 10 });
  w.run(2.65);
  expect(w.has(foes[1], 'mez')).toBe(true);
  expect(w.events).toContainEqual({ type: 'castEnd', id: c.id, ab: spell, ok: false });
  expect(w.events.filter(e => e.type === 'castStart' && e.ab === spell)).toHaveLength(1);
});

it('obeys regroup and a protected root even if the order arrives after casting starts', () => {
  const { w, p, enemy } = setup();
  const c = w.add(w.makeCombatant('companion', 'mistweaver', 1, 20, p.x, p.z, 'Ally'));
  c.leader = p.id;
  c.abilities = p.abilities;
  const t = enemy(4);
  expect(w.useAbility(c, spell)).toBeNull();
  w.setRegroup(true);
  expect(c.cast).toBeNull();
  w.setRegroup(false);
  expect(w.useAbility(c, spell)).toBeNull();
  w.addEffect(t, p, { type: 'root', dur: 15 });
  w.setRootOrder(t);
  expect(c.cast).toBeNull();
  expect(w.canUse(c, spell, p)).toMatch(/root/);
});
