import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { CON_BANDS, CON_ORDER, CON_XP, MOB_BY_ID, conColor, type ConColor } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { conTitle } from '../src/ui/con';
import type { Entity } from '../src/game/types';

type Inner = { reward(d: Entity, killer: Entity): void };

/** Each band's first and last level difference, for a hero below level 10 and one at 10 or above. */
const EDGES: Record<'low' | 'high', [ConColor, number, number][]> = {
  low: [['grey', -99, -4], ['green', -3, -3], ['blue', -2, -1], ['yellow', 0, 0], ['orange', 1, 2], ['red', 3, 3], ['purple', 4, 99]],
  high: [['grey', -99, -5], ['green', -4, -3], ['blue', -2, -1], ['yellow', 0, 0], ['orange', 1, 2], ['red', 3, 3], ['purple', 4, 99]],
};

describe('difficulty bands without colour', () => {
  it('every band is met at its thresholds, for heroes either side of level 10', () => {
    for (const [hero, edges] of [[6, EDGES.low], [15, EDGES.high]] as const) {
      for (const [band, lo, hi] of edges) {
        const from = Math.max(1, hero + lo), to = hero + Math.min(hi, 30);
        expect(conColor(hero, from), `level ${from} seen from ${hero}`).toBe(band);
        expect(conColor(hero, to), `level ${to} seen from ${hero}`).toBe(band);
      }
    }
  });

  it('orders the bands weakest first, as the experience they pay does', () => {
    expect([...CON_ORDER].sort()).toEqual(Object.keys(CON_XP).sort());
    for (let i = 1; i < CON_ORDER.length; i++) expect(CON_XP[CON_ORDER[i]]).toBeGreaterThan(CON_XP[CON_ORDER[i - 1]]);
    // a level farther up never reads as an easier band
    for (const hero of [1, 9, 10, 20]) {
      let last = -1;
      for (let lvl = 1; lvl <= 30; lvl++) {
        const rank = CON_ORDER.indexOf(conColor(hero, lvl));
        expect(rank).toBeGreaterThanOrEqual(last);
        last = rank;
      }
    }
  });

  it('gives each band its own name and its own mark', () => {
    const names = CON_ORDER.map((c) => CON_BANDS[c].name), marks = CON_ORDER.map((c) => CON_BANDS[c].mark);
    expect(new Set(names).size).toBe(7);
    expect(new Set(marks).size).toBe(7);
    for (const m of marks) expect(m).toMatch(/^M[\d. MLAZ-]+$/);
    // the chevrons count away from an even match: one, two, three
    const count = (c: ConColor) => CON_BANDS[c].mark.split('M').length - 1;
    expect([count('blue'), count('green')]).toEqual([1, 2]);
    expect([count('orange'), count('red'), count('purple')]).toEqual([1, 2, 3]);
  });

  it('says no reward only for the band that pays none', () => {
    for (const c of CON_ORDER) expect(CON_BANDS[c].hint.includes('no reward')).toBe(CON_XP[c] === 0);
    expect(conTitle('grey', true)).toBe('Trivial: far below you: no reward');
    // an enemy hero far below you still pays a fifth of their realm points
    expect(conTitle('grey', false)).not.toMatch(/no reward/);
    expect(conTitle('red', false)).toBe(conTitle('red', true));
  });

  it('a monster in the no-reward band pays nothing, and one a band up pays experience and copper', () => {
    const pay = (level: number) => {
      const w = new World(5, { headless: true, populate: false });
      const ch = World.newChar('Con', 0, 'warden', 5, undefined, false);
      ch.level = 15;
      ch.specs = autoSpec('warden', 15, BUILDS.warden[0]);
      ch.x = -606; ch.z = 350;
      const p = w.spawnPlayer(ch);
      const m = w.add(w.makeMob(MOB_BY_ID.grey_wolf, level, p.x + 2, p.z));
      m.dmgBy.set(p.id, m.maxHp);
      const xp = ch.xp, copper = ch.copper, bag = ch.bag.length;
      (w as unknown as Inner).reward(m, p);
      return { con: conColor(15, level), xp: ch.xp - xp, copper: ch.copper - copper, items: ch.bag.length - bag };
    };
    expect(pay(10)).toEqual({ con: 'grey', xp: 0, copper: 0, items: 0 });
    const green = pay(11);
    expect(green.con).toBe('green');
    expect(green.xp).toBeGreaterThan(0);
    expect(green.copper).toBeGreaterThan(0);
  });
});
