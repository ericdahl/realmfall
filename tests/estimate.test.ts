import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, CLASSES, MOB_BY_ID, type ClassId } from '../src/game/data';
import { autoSpec } from '../src/game/specs';
import { estimateAbility, nextRank, withLine, type Span } from '../src/game/estimate';
import { estimateHtml, tipEstimate } from '../src/ui/estimateTip';
import type { Entity, GameEvent } from '../src/game/types';

/** A hero of this class with one line set to `rank`, and a target of the same level with no armour, so nothing is mitigated. */
function bench(cls: ClassId, line: string, rank: number, level = 20, seed = 3) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Bench', CLASSES[cls].realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, [0.5, 0.5, 0.5]);
  ch.specs[line] = rank;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  p.hp = p.maxHp = 1e7;
  const t = w.add(w.makeMob(MOB_BY_ID.brigand, level, p.x + 6, p.z));
  t.af = 0;
  t.hp = t.maxHp = 1e8;
  return { w, p, t };
}

type Inner = { resolve(e: Entity, ab: unknown, t: Entity | undefined): void; swing(a: Entity, d: Entity, ranged: boolean): void };
const inner = (w: World) => w as unknown as Inner;
const within = (n: number, s: Span) => n >= s.low && n <= s.high;

/** Lands an ability `n` times and gives back the normal (not critical) direct hits it did to `t`. */
function hits(w: World, p: Entity, t: Entity, id: string, n = 40) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    w.events.length = 0;
    p.power = p.maxPower;
    p.endu = 100;
    if (ABILITIES[id].kind === 'style') { p.queuedStyle = id; inner(w).swing(p, t, false); }
    else inner(w).resolve(p, ABILITIES[id], t);
    for (const ev of w.events as GameEvent[]) {
      if (ev.type === 'dmg' && ev.result === 'hit' && ev.src === p.id && ev.id === t.id && !ev.crit && ev.school !== 'bleed') out.push(ev.amount);
    }
    t.effects = [];
  }
  return out;
}

describe('ability estimates match what lands', () => {
  const cases: [ClassId, string, string][] = [
    ['wizard', 'fire_bolt', 'fire'],
    ['yeoman', 'aimed_shot', 'archery'],
    ['bard', 'sharp_note', 'lullaby'],
    ['skald', 'cleave', 'axes'],
  ];
  for (const [cls, id, line] of cases) {
    for (const rank of [1, 15]) {
      it(`${cls} ${ABILITIES[id].name} at ${line} ${rank}`, () => {
        const { w, p, t } = bench(cls, line, rank);
        expect(p.abilities).toContain(id);
        const est = estimateAbility(w, p, id);
        const got = hits(w, p, t, id);
        expect(got.length).toBeGreaterThan(10);
        for (const n of got) expect(within(n, est.damage!), `${n} in ${est.damage!.low}–${est.damage!.high}`).toBe(true);
        // the roll reaches both ends of the range, more or less
        expect(Math.min(...got)).toBeLessThan(est.damage!.low + (est.damage!.high - est.damage!.low) * 0.4);
        expect(Math.max(...got)).toBeGreaterThan(est.damage!.high - (est.damage!.high - est.damage!.low) * 0.4);
      });
    }
  }

  it('a spell line raises a spell, a weapon line a style', () => {
    const low = bench('wizard', 'fire', 1), high = bench('wizard', 'fire', 15);
    expect(estimateAbility(high.w, high.p, 'fire_bolt').damage!.low).toBeGreaterThan(estimateAbility(low.w, low.p, 'fire_bolt').damage!.high);
    const a = bench('skald', 'axes', 1), b = bench('skald', 'axes', 15);
    expect(estimateAbility(b.w, b.p, 'cleave').damage!.low).toBeGreaterThan(estimateAbility(a.w, a.p, 'cleave').damage!.low);
  });

  it('heals: Mend lands inside its range, at the bottom and top of the Mending line', () => {
    for (const rank of [1, 15]) {
      const { w, p } = bench('bard', 'mending', rank);
      const friend = w.add(w.makeCombatant('adventurer', 'warden', CLASSES.bard.realm, 20, p.x + 3, p.z, 'Friend'));
      const est = estimateAbility(w, p, 'mend');
      expect(est.damage).toBeUndefined();
      const got: number[] = [];
      for (let i = 0; i < 30; i++) {
        friend.hp = 1;
        friend.maxHp = 1e6;
        w.events.length = 0;
        inner(w).resolve(p, ABILITIES.mend, friend);
        for (const ev of w.events) if (ev.type === 'heal' && ev.src === p.id && ev.id === friend.id) got.push(ev.amount);
      }
      expect(got.length).toBe(30);
      for (const n of got) expect(within(n, est.heal!), `${n} in ${est.heal!.low}–${est.heal!.high}`).toBe(true);
    }
  });

  it('a heal over time gives each tick and the whole', () => {
    const { w, p } = bench('cleric', 'restoration', 12);
    const est = estimateAbility(w, p, 'renew');
    expect(est.heal).toBeUndefined();
    expect(est.hot!.ticks).toBe(12);
    p.hp = 1;
    w.events.length = 0;
    inner(w).resolve(p, ABILITIES.renew, p);
    w.run(12.5);
    const ticks = w.events.flatMap((ev) => ev.type === 'heal' && ev.tick && ev.ab === 'renew' ? [ev.amount] : []);
    expect(ticks.length).toBe(est.hot!.ticks);
    for (const n of ticks) expect(within(n, est.hot!.tick)).toBe(true);
  });

  it('a burn gives each tick before the target’s level and armour, and how long it runs', () => {
    const { w, p, t } = bench('wizard', 'fire', 12);
    const est = estimateAbility(w, p, 'immolate');
    expect(est.dot!.ticks).toBe(12);
    expect(est.dot!.total.low).toBe(est.dot!.tick.low * 12);
    let checked = 0;
    for (let i = 0; i < 6 && !checked; i++) {
      t.effects = [];
      w.events.length = 0;
      inner(w).resolve(p, ABILITIES.immolate, t);
      const first = w.events.find((ev) => ev.type === 'dmg' && ev.src === p.id && ev.school === 'fire');
      if (!first || first.type !== 'dmg' || first.crit) continue;
      w.run(12.5);
      const ticks = w.events.flatMap((ev) => ev.type === 'dmg' && ev.school === 'bleed' && ev.id === t.id ? [ev.amount] : []);
      expect(ticks.length).toBe(12);
      for (const n of ticks) expect(within(n, est.dot!.tick)).toBe(true);
      checked++;
    }
    expect(checked).toBe(1);
  });

  it('haste shortens the cast it reports, as it shortens the real one', () => {
    const { w, p, t } = bench('wizard', 'fire', 10);
    w.addEffect(p, p, { type: 'buff', dur: 60, stat: 'haste', value: 0.15, name: 'Haste' });
    const est = estimateAbility(w, p, 'fire_bolt');
    expect(est.cast!).toBeCloseTo(ABILITIES.fire_bolt.cast! / 1.15, 5);
    p.target = t.id;
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    expect(p.cast!.end - p.cast!.start).toBeCloseTo(est.cast!, 5);
  });

  it('a mesmerize says how long it holds, longer as its line rises', () => {
    const a = bench('bard', 'lullaby', 10), b = bench('bard', 'lullaby', 20);
    expect(estimateAbility(b.w, b.p, 'lullaby').mez!).toBeGreaterThan(estimateAbility(a.w, a.p, 'lullaby').mez!);
    const lullaby = ABILITIES.lullaby.effects![0];
    expect(estimateAbility(a.w, a.p, 'lullaby').mez).toBeCloseTo(lullaby.dur + (lullaby.type === 'mez' ? lullaby.perLevel ?? 0 : 0) * 10, 5);
  });

  it('a harmless or self-only ability gets no numbers', () => {
    const { w, p } = bench('wizard', 'fire', 10);
    for (const id of ['root', 'stillness']) {
      const est = estimateAbility(w, p, id);
      expect(est.damage ?? est.heal ?? est.dot ?? est.hot).toBeUndefined();
    }
  });
});

describe('the next rank', () => {
  it('shows what one more point would do, and what it costs', () => {
    const { w, p } = bench('wizard', 'fire', 9);
    const nr = nextRank(w, p, 'fire_bolt');
    expect(nr && !('capped' in nr)).toBe(true);
    if (!nr || 'capped' in nr) return;
    expect(nr.level).toBe(10);
    expect(nr.cost).toBe(10);
    expect(nr.then.damage!.low).toBeGreaterThan(estimateAbility(w, p, 'fire_bolt').damage!.low);
    expect(nr.then).toEqual(estimateAbility(w, withLine(p, 'fire', 10), 'fire_bolt'));
    expect(p.specs!.fire).toBe(9);
  });

  it('a line at the hero’s level goes no further', () => {
    const { w, p } = bench('wizard', 'fire', 20);
    expect(nextRank(w, p, 'fire_bolt')).toMatchObject({ capped: true });
    const html = estimateHtml({ w, e: p, next: true, free: 30 }, 'fire_bolt', estimateAbility(w, p, 'fire_bolt'));
    expect(html).toContain('Fire is at your level: it rises when you do.');
  });

  it('a tooltip reads the hero and changes nothing: no point, power, cooldown or roll', () => {
    const { w, p } = bench('wizard', 'fire', 9);
    const before = { rng: JSON.stringify(w.rng), power: p.power, endu: p.endu, cds: { ...p.cds }, specs: { ...p.specs }, hp: p.hp };
    const ctx = { w, e: p, next: true, free: 4 };
    for (const id of p.abilities) {
      const { est, at } = tipEstimate(ctx, id);
      estimateHtml(ctx, id, est, at);
    }
    expect({ rng: JSON.stringify(w.rng), power: p.power, endu: p.endu, cds: { ...p.cds }, specs: { ...p.specs }, hp: p.hp }).toEqual(before);
    const html = estimateHtml(ctx, 'fire_bolt', estimateAbility(w, p, 'fire_bolt'));
    expect(html).toMatch(/Training Fire to 10 \(10 points, you have 4\):/);
    expect(html).toMatch(/Hits for \d+–\d+ → <b class="up">\d+–\d+<\/b>/);
    expect(html).toContain('A normal hit, before the target’s armour and level');
  });

  it('an ability not yet learned is shown as it would be at the rank that teaches it', () => {
    const { w, p } = bench('wizard', 'fire', 5);
    expect(p.abilities).not.toContain('meteor');
    const { est, at } = tipEstimate({ w, e: p }, 'meteor');
    expect(at).toBe(`Fire ${ABILITIES.meteor.level}`);
    expect(est.damage!.low).toBeGreaterThan(0);
    expect(est.each).toBe(true);
  });
});
