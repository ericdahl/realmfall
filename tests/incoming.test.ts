import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, classFor, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { directHeal, incomingHeal as query } from '../src/game/incoming';
import { incomingSegment } from '../src/ui/castline';
import type { Entity } from '../src/game/types';

/** A level 15 Cleric-type healer hero (realm 0's healer class) with a hired healer beside them, both hurt. */
function party() {
  const w = new World(7, { headless: true, populate: false });
  const cls = classFor(0, 'healer');
  const ch = World.newChar('Mender', 0, cls, 7);
  ch.level = 15;
  ch.specs = autoSpec(cls, 15, BUILDS[cls][0]);
  ch.copper = 1e9;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  if (!p.abilities.includes('greater_mend')) p.abilities.push('greater_mend');
  expect(w.hire('healer')).toBeNull();
  const c = w.companions()[0];
  c.x = p.x + 3; c.z = p.z;
  for (const e of [p, c]) { e.power = e.maxPower; e.hp = Math.round(e.maxHp * 0.3); }
  return { w, p, c };
}

/** What the HUD would read: the world's spatial grid is brought up to date each tick, as it would be between frames. */
function incomingHeal(w: World, t: Entity) {
  (w as unknown as { rebuildGrid(): void }).rebuildGrid();
  return query(w, t);
}

/** Starts `who` casting `ab` on `t`, as the press would. */
function cast(w: World, who: Entity, ab: string, t: Entity) {
  expect(w.useAbility(who, ab, t.id)).toBeNull();
  expect(who.cast?.ab).toBe(ab);
}

describe('heals on their way', () => {
  it('counts only one-target heals that land at the end of a cast', () => {
    expect(directHeal('mend')).toBe(true);
    expect(directHeal('greater_mend')).toBe(true);
    for (const id of Object.keys(ABILITIES).filter(directHeal)) {
      const ab = ABILITIES[id];
      expect(ab.target, id).toBe('ally');
      expect(ab.cast, id).toBeGreaterThan(0);
    }
    expect(directHeal('refrain')).toBe(false);
    expect(directHeal('fire_bolt')).toBe(false);
    expect(Object.keys(ABILITIES).filter((id) => ABILITIES[id].heal && !ABILITIES[id].cast).some(directHeal)).toBe(false);
  });

  it('a self-heal shows on the hero, the size it lands, and health does not move until it does', () => {
    const { w, p, c } = party();
    // the hired healer sits this one out, so only the hero's own heal lands
    c.power = 0;
    c.x = p.x + 200;
    p.hp = Math.round(p.maxHp * 0.1);
    cast(w, p, 'mend', p);
    const inc = incomingHeal(w, p)!;
    expect(inc.casts).toBe(1);
    expect(inc.amount).toBe(w.healEstimate(p, ABILITIES.mend, p));
    // the heal lands when the cast ends and not before, read off its own event
    let got = 0;
    for (let k = 0; k < (ABILITIES.mend.cast! + 0.5) * 20 && !got; k++) {
      w.events.length = 0;
      w.tick(0.05);
      const ev = w.events.find((e) => e.type === 'heal' && e.ab === 'mend' && e.src === p.id);
      got = ev?.type === 'heal' ? ev.amount : 0;
      // the bar's part never lands early: no heal while the cast is still going
      if (p.cast) expect(got).toBe(0);
    }
    expect(p.cast).toBeNull();
    expect(got).toBeGreaterThan(0);
    // the landed heal is the estimate's 90% to 110% roll, and the bar's part is gone
    expect(got).toBeGreaterThanOrEqual(Math.floor(inc.amount * 0.9) - 1);
    expect(got).toBeLessThanOrEqual(Math.ceil(inc.amount * 1.1) + 1);
    expect(incomingHeal(w, p)).toBeNull();
  });

  it('a companion’s heal shows on the hero, and the hero’s on the companion', () => {
    const { w, p, c } = party();
    cast(w, c, 'mend', p);
    expect(incomingHeal(w, p)).toMatchObject({ casts: 1, amount: w.healEstimate(c, ABILITIES.mend, p) });
    expect(incomingHeal(w, c)).toBeNull();
    cast(w, p, 'greater_mend', c);
    expect(incomingHeal(w, c)).toMatchObject({ casts: 1, amount: Math.min(c.maxHp - c.hp, w.healEstimate(p, ABILITIES.greater_mend, c)) });
  });

  it('two heals on one hero add up, but never past full health', () => {
    const { w, p, c } = party();
    cast(w, c, 'greater_mend', p);
    cast(w, p, 'greater_mend', p);
    const both = w.healEstimate(c, ABILITIES.greater_mend, p) + w.healEstimate(p, ABILITIES.greater_mend, p);
    expect(incomingHeal(w, p)).toEqual({ casts: 2, amount: Math.min(both, p.maxHp - p.hp) });
    p.hp = p.maxHp - 10;
    expect(incomingHeal(w, p)).toEqual({ casts: 2, amount: 10 });
    p.hp = p.maxHp;
    expect(incomingHeal(w, p)).toBeNull();
  });

  it('goes the moment the cast is interrupted, the healer moves out of reach, or the hero falls', () => {
    const { w, p, c } = party();
    cast(w, c, 'mend', p);
    expect(incomingHeal(w, p)).not.toBeNull();
    w.interrupt(c, 'You are interrupted!');
    expect(c.cast).toBeNull();
    expect(incomingHeal(w, p)).toBeNull();
    cast(w, c, 'mend', p);
    c.x = p.x + (ABILITIES.mend.range ?? 30) + 6.5;
    expect(incomingHeal(w, p)).toBeNull();
    c.x = p.x + 3;
    expect(incomingHeal(w, p)).not.toBeNull();
    p.dead = true;
    expect(incomingHeal(w, p)).toBeNull();
  });

  it('a heal on someone else, or an enemy’s heal, is not counted', () => {
    const { w, p, c } = party();
    cast(w, c, 'mend', c);
    expect(incomingHeal(w, p)).toBeNull();
    const foe = w.add(w.makeMob(MOB_BY_ID.grave_caller, 15, p.x + 6, p.z));
    foe.cast = { ab: 'dark_mend', start: w.t, end: w.t + 2.5, target: p.id, focus: false };
    expect(incomingHeal(w, p)).toBeNull();
  });

  it('looking draws nothing from the world’s dice and changes nothing', () => {
    const { w, p, c } = party();
    cast(w, c, 'mend', p);
    const before = JSON.stringify({ rng: w.rng, hp: p.hp, power: c.power, cast: c.cast });
    for (let k = 0; k < 5; k++) incomingHeal(w, p);
    expect(JSON.stringify({ rng: w.rng, hp: p.hp, power: c.power, cast: c.cast })).toBe(before);
  });
});

describe('the incoming part of a health bar', () => {
  it('sits after current health and stops at the end', () => {
    expect(incomingSegment(30, 100, 20)).toEqual({ left: 30, width: 20 });
    expect(incomingSegment(90, 100, 50)).toEqual({ left: 90, width: 10 });
    expect(incomingSegment(100, 100, 50)).toBeNull();
    expect(incomingSegment(50, 100, 0)).toBeNull();
    expect(incomingSegment(0, 0, 10)).toBeNull();
  });
});
