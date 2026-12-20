import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { classFor, MOB_BY_ID, type Role } from '../src/game/data';
import type { Entity, GameEvent } from '../src/game/types';

function hero(role: Role = 'tank', seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', 0, classFor(0, role), seed);
  c.level = 20;
  c.copper = 1e9;
  c.x = -606; c.z = 350;
  w.spawnPlayer(c);
  return { w, p: w.player! };
}

/** A wolf beside the hero, partway into a two-second spell at them. */
function caster(w: World, hp = 500) {
  const p = w.player!;
  const m = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + 3, p.z));
  m.maxHp = m.hp = hp;
  m.cast = { ab: 'sting', start: w.t, end: w.t + 2, target: p.id, focus: false };
  return m;
}

const ends = (w: World, e: Entity) =>
  w.events.filter((ev): ev is Extract<GameEvent, { type: 'castEnd' }> => ev.type === 'castEnd' && ev.id === e.id);
const said = (w: World, text: string) => w.logs.some((l) => l.text.includes(text));

describe('interrupt feedback', () => {
  it('a blow that breaks a cast says whose it was, and the hero hears of it', () => {
    const { w, p } = hero();
    const m = caster(w);
    w.events.length = 0;
    w.damage(m, p, 20, 'melee', false, 'hit');
    expect(m.cast).toBeNull();
    expect(ends(w, m)).toEqual([{ type: 'castEnd', id: m.id, ab: 'sting', ok: false, by: p.id }]);
    expect(said(w, `You interrupt the grey wolf's ${'Sting'}`)).toBe(true);
  });

  it('a companion’s interrupt is theirs: credited to them, and no line for the hero', () => {
    const { w } = hero();
    expect(w.hire('healer')).toBeNull();
    const healer = w.companions().at(-1)!;
    const m = caster(w);
    w.events.length = 0;
    w.damage(m, healer, 20, 'melee', false, 'hit');
    expect(ends(w, m)).toEqual([{ type: 'castEnd', id: m.id, ab: 'sting', ok: false, by: healer.id }]);
    expect(said(w, 'You interrupt')).toBe(false);
  });

  it('two hits in the same moment break the cast once', () => {
    const { w, p } = hero();
    expect(w.hire('healer')).toBeNull();
    const healer = w.companions().at(-1)!;
    const m = caster(w);
    w.events.length = 0;
    w.damage(m, healer, 20, 'melee', false, 'hit');
    w.damage(m, p, 20, 'melee', false, 'hit');
    expect(ends(w, m)).toHaveLength(1);
    expect(ends(w, m)[0].by).toBe(healer.id);
    expect(said(w, 'You interrupt')).toBe(false);
  });

  it('a killing blow ends the cast with the caster, and is no interrupt', () => {
    const { w, p } = hero();
    const m = caster(w, 30);
    w.events.length = 0;
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(m.dead).toBe(true);
    expect(ends(w, m).every((ev) => ev.by === undefined)).toBe(true);
    expect(said(w, 'You interrupt')).toBe(false);
  });

  it('casts that end on their own carry no credit', () => {
    const { w, p } = hero();
    const m = caster(w);
    w.events.length = 0;
    w.interrupt(m, 'Your spell fades.');
    expect(ends(w, m)).toEqual([{ type: 'castEnd', id: m.id, ab: 'sting', ok: false }]);
    // the hero breaking off their own cast is not an interrupt of anyone
    p.cast = { ab: 'sting', start: w.t, end: w.t + 2, target: m.id, focus: false };
    w.interrupt(p, 'You stop casting.');
    expect(ends(w, p)[0].by).toBeUndefined();
    expect(said(w, 'You interrupt')).toBe(false);
  });

  it('a cast the hero cannot see is broken without a word', () => {
    const { w, p } = hero();
    const m = caster(w);
    m.burrowed = true;
    w.events.length = 0;
    w.interrupt(m, 'You are interrupted!', p);
    expect(ends(w, m)[0].by).toBe(p.id);
    expect(said(w, 'You interrupt')).toBe(false);
  });
});
