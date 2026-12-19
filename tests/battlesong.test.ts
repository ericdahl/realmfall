import { expect, it } from 'vitest';
import { thinkCombatant } from '../src/game/ai';
import { MOB_BY_ID } from '../src/game/data';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

const iron = 'song_of_iron', hearth = 'song_of_the_hearth';
function arena(axes = 12, song = iron) {
  const w = new World(7, { headless: true, populate: false });
  const c = World.newChar('Runa', 2, 'skald', 7);
  Object.assign(c, { level: 20, x: -606, z: 350, specs: { axes, battlesongs: 10, warcries: 1 } });
  const p = w.spawnPlayer(c);
  const t = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z));
  t.hp = t.maxHp = 100000;
  p.hp = p.maxHp = 1000;
  p.target = t.id;
  p.facing = 0;
  w['rebuildGrid']();
  w['awake'] = () => false;
  w.rng.chance = chance => chance === 1;
  if (song) expect(w.useAbility(p, song)).toBeNull();
  function hit(id: string) {
    expect(w.useAbility(p, id)).toBeNull();
    w['swing'](p, t, false);
    p.attacking = false;
  }
  function chain() {
    hit('cleave');
    hit('gash');
    if (p.abilities.includes('skullsplitter')) hit('skullsplitter');
  }
  const pulse = (s = p) => {
    w.t = s.songAt!;
    w['sing'](s);
  };
  return { w, p, t, hit, chain, pulse };
}

it.each([4, 11, 12, 20])('only rewards the last trained axe style at rank %i, once on the next pulse', axes => {
  const { w, p, hit, pulse } = arena(axes);
  hit('cleave');
  expect(p.reinforcedSong).toBeUndefined();
  hit('gash');
  if (axes >= 12) {
    expect(p.reinforcedSong).toBeUndefined();
    hit('skullsplitter');
  }
  expect(p.reinforcedSong).toBe(iron);
  expect(w.buffSum(p, 'dmg')).toBe(0.08);
  pulse();
  expect(p.reinforcedSong).toBeUndefined();
  expect(w.buffSum(p, 'dmg')).toBe(0.11);
  pulse();
  expect(w.buffSum(p, 'dmg')).toBe(0.08);
  expect(w.events.filter(ev => ev.type === 'song' && ev.reinforced)).toHaveLength(1);
});

it('ignores blocked finishers, broken chains, incidental damage and unstyled hits', () => {
  const { w, p, t, hit } = arena();
  hit('cleave');
  hit('gash');
  t.facing = Math.PI;
  t.shield = true;
  t.block = 1;
  hit('skullsplitter');
  expect(p.lastStyle).toBeNull();
  t.block = 0;
  w.rng.chance = () => false;
  hit('skullsplitter');
  w.damage(t, p, 75, 'melee', false, 'hit');
  w['swing'](p, t, false);
  expect(p.reinforcedSong).toBeUndefined();
  expect(p.cds['song:axe']).toBeUndefined();
});

it('cannot earn a pulse by missing the early finisher', () => {
  const { w, p, hit } = arena(4);
  hit('cleave');
  w.rng.chance = () => true;
  hit('gash');
  expect(p.lastStyle).toBeNull();
  expect(p.reinforcedSong).toBeUndefined();
});

it.each(['', 'march_of_the_north'])('cannot bank a bonus while silent or marching (%s)', song => {
  const { w, p, chain } = arena(4, song);
  chain();
  expect(p.reinforcedSong).toBeUndefined();
  expect(p.cds['song:axe']).toBeUndefined();
  expect(w.useAbility(p, iron)).toBeNull();
  expect(w.buffSum(p, 'dmg')).toBe(0.08);
});

it.each(['swap', 'stop', 'silence', 'stun', 'death'])('loses a pending pulse on %s', cause => {
  const { w, p, t, chain } = arena();
  chain();
  expect(p.reinforcedSong).toBe(iron);
  if (cause === 'swap') expect(w.useAbility(p, hearth)).toBeNull();
  else if (cause === 'stop') w.stopSong(p);
  else if (cause === 'death') w.kill(p, t);
  else w.addEffect(p, t, { type: cause === 'silence' ? 'silence' : 'stun', dur: 1 });
  w.run(3.2);
  expect(p.reinforcedSong).toBeUndefined();
  expect(w.events.some(ev => ev.type === 'song' && ev.reinforced)).toBe(false);
  if (cause === 'silence') expect(w.buffSum(p, 'dmg')).toBe(0.08);
});

it('checks silence on the finisher and shares a six-second cooldown across songs', () => {
  const { w, p, t, chain } = arena(4);
  w.addEffect(p, t, { type: 'silence', dur: 1 });
  chain();
  expect(p.reinforcedSong).toBeUndefined();
  w.run(1.1);
  chain();
  expect(p.reinforcedSong).toBe(iron);
  expect(w.useAbility(p, hearth)).toBeNull();
  w.run(5.95);
  chain();
  expect(p.reinforcedSong).toBeUndefined();
  w.tick(0.05);
  chain();
  expect(p.reinforcedSong).toBe(hearth);
});

it('limits Iron to 60 ticks in earshot, preserving the ordinary five-second fade', () => {
  const { w, p, chain, pulse } = arena();
  const friend = (x: number) => w.add(w.makeCombatant('soldier', 'skald', 2, 20, p.x + x, p.z, 'Friend'));
  const near = friend(24.9), far = friend(25.1);
  w['rebuildGrid']();
  chain();
  pulse();
  w.stopSong(p);
  expect(w.buffSum(far, 'dmg')).toBe(0);
  w.run(2.95);
  expect(w.buffSum(near, 'dmg')).toBe(0.11);
  w.tick(0.05);
  expect(w.buffSum(near, 'dmg')).toBe(0.08);
  w.run(2.1);
  expect(w.buffSum(near, 'dmg')).toBe(0);
});

it('keeps a single interval across ordinary and reinforced renewals from another Skald', () => {
  const { w, p, chain, pulse } = arena();
  w.hire('singer', 0);
  const other = w.companions()[0];
  w['rebuildGrid']();
  chain();
  pulse();
  expect(w.buffSum(other, 'dmg')).toBe(0.11);
  w.t += 0.5;
  expect(w.useAbility(other, iron)).toBeNull();
  expect(w.buffSum(p, 'dmg')).toBe(0.11);
  w.t += 0.75;
  other.reinforcedSong = iron;
  other.songAt = w.t;
  pulse(other);
  expect(w.buffSum(p, 'dmg')).toBe(0.11);
  expect(p.effects.filter(f => f.ab === iron)).toHaveLength(1);
  w.t = p.songAt!;
  expect(w.buffSum(p, 'dmg')).toBe(0.08);
});

it('only raises newly triggered Hearth wards, preserving duration, absorption and reuse', () => {
  const { w, p, t, chain, pulse } = arena(12, hearth);
  const ally = (name: string) => {
    const a = w.add(w.makeCombatant('soldier', 'skald', 2, 20, p.x + 1, p.z, name));
    a.hp = a.maxHp = 1000;
    return a;
  };
  const before = ally('Before'), after = ally('After');
  const ward = (e: Entity) => e.effects.find(f => f.type === 'absorb');
  const cross = (e: Entity) => w.damage(e, t, 610, 'melee', false, 'hit');
  w['rebuildGrid']();
  pulse();
  cross(before);
  chain();
  pulse();
  expect(ward(before)?.value).toBe(60);
  expect(ward(p)).toBeUndefined();
  cross(p);
  expect(ward(p)).toMatchObject({ value: 70, until: w.t + 4 });
  expect(p.cds['song:hearth']).toBe(w.t + 25);
  pulse();
  expect(ward(p)?.value).toBe(70);
  cross(after);
  expect(ward(after)?.value).toBe(60);
});

it('lets both hired and rival Skalds play and finish their own chains', () => {
  const { w, p, t } = arena();
  w.hire('singer', 0);
  const hired = w.companions()[0];
  const rival = w.add(w.makeCombatant('soldier', 'skald', 1, 20, p.x + 2, p.z, 'Rival'));
  p.attacking = true;
  for (const a of [hired, rival]) {
    const enemy = a === hired ? t : p;
    a.x = p.x + 1; a.z = p.z;
    a.target = enemy.id;
    a.abilities = [iron, 'cleave', 'gash', 'skullsplitter'];
    for (const style of ['cleave', 'gash', 'skullsplitter']) {
      thinkCombatant(w, a, 0.05);
      expect(a.song).toBe(iron);
      expect(a.queuedStyle).toBe(style);
      w['swing'](a, enemy, false);
    }
    expect(a.reinforcedSong).toBe(iron);
  }
  expect(p.reinforcedSong).toBeUndefined();
});
