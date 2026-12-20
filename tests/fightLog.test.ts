import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { classFor, MOB_BY_ID, type Role } from '../src/game/data';
import { FIGHT_QUIET, type FightRow } from '../src/game/fightLog';
import { rowText } from '../src/ui/fightView';
import type { Entity } from '../src/game/types';

function captain(role: Role = 'tank', seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', 0, classFor(0, role), seed);
  c.level = 20;
  c.copper = 1e9;
  c.x = -606; c.z = 350;
  w.spawnPlayer(c);
  return { w, c, p: w.player! };
}

function hire(w: World, role: Role) {
  expect(w.hire(role)).toBeNull();
  return w.companions().at(-1)!;
}

/** A wolf beside the hero, with exactly `hp` health. */
function wolf(w: World, hp = 200, dx = 3) {
  const p = w.player!;
  const m = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + dx, p.z));
  m.maxHp = m.hp = hp;
  return m;
}

const at = (w: World, t: number) => { w.t = t; w.fightLog.update(); };
const rowOf = (w: World, name: string): FightRow => {
  const f = w.fightLog.current ?? w.fightLog.last!;
  return f.rows.find((r) => (r.who === 'hero' ? 'hero' : r.name) === name)!;
};
const thorns = (w: World, d: Entity, a: Entity, n: number) =>
  (w as unknown as { thorns(d: Entity, a: Entity, n: number): void }).thorns(d, a, n);

describe('the last fight', () => {
  it('a worked fight: simultaneous kills, a DoT, overheal, two interrupts on one cast and a 7 s gap', () => {
    const { w, p } = captain();
    const healer = hire(w, 'healer');
    const a = wolf(w, 200), b = wolf(w, 40, 4), c = wolf(w, 500, 5);
    at(w, 100);
    expect(w.fightLog.current).toBeNull();
    w.damage(a, p, 50, 'melee', false, 'hit');                 // hero 50
    expect(w.fightLog.current?.start).toBe(100);
    at(w, 101);
    w.damage(a, healer, 30, 'melee', false, 'hit');            // healer 30 (a: 120 left)
    at(w, 102);
    w.damage(a, p, 10, 'bleed', false, 'hit');                 // each tick of a bleed once: hero 60
    at(w, 103);
    w.damage(a, p, 10, 'bleed', false, 'hit');                 // hero 70 (a: 100 left)
    // two kills in the same step: overkill counts only what each had left
    w.damage(b, p, 100, 'melee', false, 'hit');                // hero 70 + 40
    w.damage(a, healer, a.hp + 25, 'melee', false, 'hit');     // healer 30 + 100
    expect(a.dead && b.dead).toBe(true);
    // the hero takes 120; a 200 heal restores only what was missing
    w.damage(p, c, 120, 'melee', false, 'hit');
    w.heal(p, healer, 200);
    expect(p.hp).toBe(p.maxHp);
    // two try to break the same cast: only the one that broke it gets the credit
    c.cast = { ab: 'sting', start: w.t, end: w.t + 2, target: p.id, focus: false };
    w.interrupt(c, 'Interrupted', healer);
    w.interrupt(c, 'Interrupted', p);
    // seven quiet seconds: still the same fight
    at(w, 110);
    expect(w.fightLog.current).not.toBeNull();
    w.damage(c, p, 30, 'melee', false, 'hit');                 // hero 140
    at(w, 110 + FIGHT_QUIET - 0.05);
    expect(w.fightLog.current).not.toBeNull();
    at(w, 110 + FIGHT_QUIET);
    const f = w.fightLog.last!;
    expect(w.fightLog.current).toBeNull();
    expect(f.how).toBe('quiet');
    expect(f.end! - f.start).toBe(10);
    expect(f.defeated).toBe(2);
    const hero = rowOf(w, 'hero'), h = rowOf(w, healer.name);
    expect(hero).toMatchObject({ dealt: 140, taken: 120, healed: 0, interrupts: 0 });
    expect(h).toMatchObject({ dealt: 130, taken: 0, healed: 120, interrupts: 1 });
    expect(f.rows).toHaveLength(2);
  });

  it('a ward is credited to whoever raised it, once, and a proven save is counted', () => {
    const { w, p } = captain();
    const healer = hire(w, 'healer');
    const m = wolf(w);
    at(w, 50);
    p.effects.push({ type: 'absorb', name: 'Ward', start: 50, until: 70, value: 100, src: healer.id } as Entity['effects'][number]);
    p.hp = 120;
    w.damage(p, m, 150, 'melee', false, 'hit');   // would have killed: the ward takes 100, the hero 50
    expect(p.dead).toBe(false);
    w.damage(p, m, 30, 'melee', false, 'hit');    // the ward is spent: all 30 land
    const h = rowOf(w, healer.name), hero = rowOf(w, 'hero');
    expect(h).toMatchObject({ warded: 100, saves: 1 });
    expect(hero).toMatchObject({ taken: 80, warded: 0 });
  });

  it('reflected damage is told apart, misses prevent nothing, and a turned blow is only counted', () => {
    const { w, p } = captain();
    const m = wolf(w);
    at(w, 10);
    p.effects.push({ type: 'thorns', until: 40, value: 0.25, src: p.id } as Entity['effects'][number]);
    thorns(w, p, m, 40);
    const before = rowOf(w, 'hero');
    expect(before).toMatchObject({ dealt: 10, reflected: 10 });
    w.damage(m, p, 20, 'melee', false, 'hit');
    expect(rowOf(w, 'hero')).toMatchObject({ dealt: 30, reflected: 10, taken: 0 });
    expect(rowText(rowOf(w, 'hero'))).toContain('dealt <b>30</b> (10 reflected)');
  });

  it('a fallen companion who gets back up keeps their row; one who leaves keeps theirs, and a new hire starts afresh', () => {
    const { w, c, p } = captain();
    const first = hire(w, 'tank');
    const member = c.party[0];
    const m = wolf(w, 5000);
    at(w, 20);
    w.damage(m, first, 70, 'melee', false, 'hit');
    w.damage(first, m, first.hp + 50, 'melee', false, 'hit');
    expect(first.dead).toBe(true);
    w.gatherParty(true);                          // a new body for the same hire
    const again = w.companions()[0];
    expect(again).not.toBe(first);
    w.damage(m, again, 30, 'melee', false, 'hit');
    let r = w.fightLog.current!.rows.filter((x) => x.who === member);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ dealt: 100, fell: 1, left: false });
    // they leave; someone new is hired for the same place
    expect(w.dismiss(0)).toBeNull();
    const fresh = hire(w, 'tank');
    w.damage(m, fresh, 5, 'melee', false, 'hit');
    r = w.fightLog.current!.rows.filter((x) => x.who !== 'hero');
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ dealt: 100, left: true });
    expect(r[1]).toMatchObject({ dealt: 5, left: false, fell: 0 });
    // the fight record leaves the lifetime tallies that earn traits alone
    expect(c.party[0].tally?.healed ?? 0).toBe(0);
    expect(p.dead).toBe(false);
  });

  it('a wipe, a release and travel each end the fight at once; a heal alone starts none', () => {
    const { w, p } = captain();
    const mate = hire(w, 'archer');
    const m = wolf(w, 5000);
    at(w, 5);
    w.heal(p, p, 10);
    expect(w.fightLog.current).toBeNull();
    w.damage(p, m, 10, 'melee', false, 'hit');
    w.damage(mate, m, mate.hp + 1, 'melee', false, 'hit');
    expect(w.fightLog.current).not.toBeNull();
    w.damage(p, m, p.hp + 1, 'melee', false, 'hit');
    expect(w.fightLog.last?.how).toBe('wipe');
    expect(w.fightLog.current).toBeNull();
    // after a wipe, the release starts nothing new
    w.release();
    expect(w.fightLog.last?.how).toBe('wipe');

    w.damage(m, p, 10, 'melee', false, 'hit');
    p.x += 200;
    at(w, 6);
    expect(w.fightLog.last?.how).toBe('travel');

    w.damage(p, m, 10, 'melee', false, 'hit');
    w.damage(p, m, p.hp + 1, 'melee', false, 'hit');
    expect(w.fightLog.current).not.toBeNull();   // the archer is up again and still fighting
    w.release();
    expect(w.fightLog.last?.how).toBe('release');
  });

  it('a long siege stays one bounded record, and the next fight replaces it', () => {
    const { w, p } = captain();
    hire(w, 'healer');
    for (let i = 0; i < 3000; i++) {
      at(w, 1000 + i * 0.5);
      const m = wolf(w, 30, 3 + (i % 5));
      w.damage(m, p, 50, 'melee', false, 'hit');
      w.damage(p, m, 1, 'melee', false, 'hit');
      w.heal(p, p, 1);
      if (i % 100 === 0) w.rebuildGrid();
    }
    const f = w.fightLog.current!;
    expect(f.rows).toHaveLength(2);
    expect(f.defeated).toBe(3000);
    expect(rowOf(w, 'hero')).toMatchObject({ dealt: 90000, taken: 3000, healed: 3000 });
    expect(JSON.stringify(f, (k, v) => (k === 'who' && v !== 'hero' ? v.name : v)).length).toBeLessThan(2000);
    at(w, 1000 + 3000 * 0.5 + FIGHT_QUIET);
    const siege = w.fightLog.last!;
    expect(siege.how).toBe('quiet');
    // a new fight: the old one stays the last until this one ends
    const m = wolf(w, 100);
    w.damage(m, p, 10, 'melee', false, 'hit');
    expect(w.fightLog.last).toBe(siege);
    at(w, w.t + FIGHT_QUIET);
    expect(w.fightLog.last).not.toBe(siege);
    expect(rowOf(w, 'hero').dealt).toBe(10);
  });

  it('a seeded party fight reconciles with every blow and heal the world dealt out', () => {
    const { w, c, p } = captain('tank', 11);
    for (const r of ['healer', 'archer', 'singer'] as Role[]) hire(w, r);
    const party = () => new Set([p, ...w.companions()].map((e) => e.id));
    // an independent tally from the world's own calls: health actually lost or restored
    const lost = new Map<string, number>(), mended = new Map<string, number>();
    const key = (e: Entity) => (e === p ? 'hero' : c.party[e.slot!]?.name ?? '?');
    const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    const damage = w.damage.bind(w), heal = w.heal.bind(w);
    w.damage = (d, a, ...rest) => {
      const hp = d.hp, ids = party();
      damage(d, a, ...rest);
      const off = hp - Math.max(0, d.hp);
      if (ids.has(a.id) && !ids.has(d.id) && off > 0) add(lost, `dealt:${key(a)}`, off);
      if (ids.has(d.id) && !ids.has(a.id) && off > 0) add(lost, `taken:${key(d)}`, off);
    };
    w.heal = (d, src, ...rest) => {
      const hp = d.hp, open = !!w.fightLog.current;
      heal(d, src, ...rest);
      if (open && party().has(src.id)) add(mended, key(src), d.hp - hp);
    };
    const pack = [wolf(w, 260, 3), wolf(w, 260, 4), wolf(w, 260, 5)];
    for (const m of pack) { m.level = 20; m.target = p.id; m.threat.set(p.id, 10); }
    p.target = pack[0].id;
    p.attacking = true;
    for (let i = 0; i < 20 * 60 && !w.fightLog.last; i++) w.tick(0.05);
    expect(pack.every((m) => m.dead)).toBe(true);
    const f = w.fightLog.last!;
    expect(f.defeated).toBe(3);
    expect(f.rows).toHaveLength(4);
    for (const r of f.rows) {
      const k = r.who === 'hero' ? 'hero' : r.name;
      expect(r.dealt).toBeCloseTo(lost.get(`dealt:${k}`) ?? 0, 6);
      expect(r.taken).toBeCloseTo(lost.get(`taken:${k}`) ?? 0, 6);
      expect(r.healed).toBeCloseTo(mended.get(k) ?? 0, 6);
    }
    expect(f.rows.reduce((s, r) => s + r.dealt, 0)).toBeGreaterThanOrEqual(780);
    expect(f.rows.some((r) => r.who !== 'hero' && r.healed > 0)).toBe(true);
  });
});
