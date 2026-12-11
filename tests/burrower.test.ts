import { describe, it, expect } from 'vitest';
import { World, dist, plural } from '../src/game/world';
import { MOB_BY_ID } from '../src/game/data';
import { BURROW, mobTrait } from '../src/game/behaviours';
import { autoSpec, BUILDS } from '../src/game/specs';

/** A level-11 hero, too sturdy to fall, and a trapdoor spider of its level buried `gap` metres off, in a quiet homeland. */
function setup(gap = 12) {
  const w = new World(6, { headless: true, populate: false });
  const ch = World.newChar('Digger', 0, 'warden', 6);
  ch.level = 11;
  ch.specs = autoSpec('warden', 11, BUILDS.warden[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  p.hp = p.maxHp = 1e6;
  const m = w.add(w.makeMob(MOB_BY_ID.trapdoor_spider, 11, p.x + gap, p.z));
  return { w, p, m };
}

describe('the trapdoor spider', () => {
  it('is a spider of levels 8 to 14 in every realm, and says what it does', () => {
    const def = MOB_BY_ID.trapdoor_spider;
    expect(def).toMatchObject({ levels: [8, 14], lurks: true, burrows: true, shape: 'spider' });
    expect(def.realms).toBeUndefined();
    expect(plural(def.name)).toBe('trapdoor spiders');
    expect(mobTrait(setup().m)).toMatch(/^Burrower/);
  });

  it('lies hidden until the hero comes within six metres, then bursts out', () => {
    const { w, p, m } = setup(12);
    expect(m.stealthed).toBe(true);
    expect(w.canSee(p, m)).toBe(false);
    w.run(3);
    expect(m.ai.mode).toBe('idle');
    expect(m.stealthed).toBe(true);
    p.x = m.x - (BURROW.wakes - 1);
    w.run(1.5);
    expect(m.ai.mode).toBe('combat');
    expect(m.stealthed).toBe(false);
    expect(w.logs.some((l) => l.text.includes('bursts out of the ground'))).toBe(true);
  });

  it('its first bite does double damage and roots; the next is as usual', () => {
    const { w, p, m } = setup(12);
    p.x = m.x - 4;
    for (let i = 0; i < 40 && m.stealthed; i++) w.run(0.05);
    expect(m.stealthed).toBe(false);
    expect(m.cds['burrow:pounce']).toBe(1);
    const a = p.hp;
    w.damage(p, m, 50, 'melee', false, 'hit');
    expect(a - p.hp).toBe(50 * BURROW.pounce);
    expect(w.has(p, 'root')).toBe(true);
    p.effects = [];
    const b = p.hp;
    w.damage(p, m, 50, 'melee', false, 'hit');
    expect(b - p.hp).toBe(50);
    expect(w.has(p, 'root')).toBe(false);
  });

  it('kept out of reach for eight seconds, it digs in, heals and comes up beside its prey', () => {
    const { w, p, m } = setup(12);
    p.x = m.x - 4;
    w.run(1);
    expect(m.ai.mode).toBe('combat');
    // held fast where it stands, the hero out of its reach
    p.x = m.x - 20;
    w.addEffect(m, p, { type: 'root', dur: 30 });
    m.hp = Math.round(m.maxHp * 0.5);
    let dugAt = -1;
    for (let i = 0; i < 20 * 12 && dugAt < 0; i++) { w.run(0.05); if (m.burrowed) dugAt = w.t; }
    expect(dugAt).toBeGreaterThan(0);
    expect(m.invulnerable).toBe(true);
    expect(w.canSee(p, m)).toBe(false);
    expect(w.has(m, 'root')).toBe(false);
    expect(m.hp).toBeGreaterThanOrEqual(Math.round(m.maxHp * (0.5 + BURROW.heal)) - 1);
    w.run(BURROW.under + 0.5);
    expect(m.burrowed).toBe(false);
    expect(m.invulnerable).toBe(false);
    expect(dist(m, p)).toBeLessThan(m.radius + p.radius + 1.5);
  });

  it('a spider in reach and free to bite never digs in', () => {
    const { w, p, m } = setup(12);
    p.x = m.x - 4;
    w.run(20);
    expect(m.burrowed).toBeFalsy();
    expect(m.dead).toBe(false);
  });
});
