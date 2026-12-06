import { describe, it, expect } from 'vitest';
import { World, dist, angleTo } from '../src/game/world';
import { CHARGE, CLASSES, MOB_BY_ID, RUN_SPEED, ABILITIES, type ClassId } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import type { Charge, Entity, GameEvent } from '../src/game/types';

const TUSKARR = 'Tuskarr the Bristled';
type Stage = Extract<GameEvent, { type: 'charge' }>['stage'];

/** A hero on open ground with Tuskarr (or a plain boar) already after them. */
function arena(opts: { seed?: number; cls?: ClassId; level?: number; named?: boolean; gap?: number } = {}) {
  const { seed = 3, cls = 'warden', level = 9, named = true, gap = 10 } = opts;
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', CLASSES[cls].realm, cls, seed);
  c.level = level;
  c.specs = autoSpec(cls, level, BUILDS[cls][0]);
  // dressed for their level, as a hero who has been shopping would be
  const r = new Rng(seed);
  for (const s of SLOTS) c.equip[s] = makeItem(r, cls, level, { slot: s, rarity: 1 });
  c.x = -606; c.z = 350;
  const p = w.spawnPlayer(c);
  const b = w.makeMob(MOB_BY_ID.boar, level, p.x, p.z - gap, named ? TUSKARR : undefined);
  w.add(b);
  b.ai.mode = 'combat';
  b.target = p.id;
  b.threat.set(p.id, 1);
  const stages: { stage: Stage; t: number }[] = [];
  const gored: number[] = [];
  const tick = () => {
    w.events.length = 0;
    const logs = w.logs.length;
    w.tick(0.05);
    for (const ev of w.events) if (ev.type === 'charge' && ev.id === b.id) stages.push({ stage: ev.stage, t: w.t });
    for (const l of w.logs.slice(logs)) if (l.text.includes('gores you')) gored.push(w.t);
  };
  /** Ticks until the charge reaches a stage, or gives up after some seconds. */
  const until = (stage: Charge['stage'] | 'none', seconds = 30, each?: () => void) => {
    for (let i = 0; i < seconds * 20; i++) {
      if (stage === 'none' ? !b.charge : b.charge?.stage === stage) return true;
      each?.();
      tick();
    }
    return false;
  };
  return { w, p, b, stages, gored, tick, until };
}

/** Moves the hero a step across the boar's locked line, at running pace. */
function sidestep(w: World, p: Entity, b: Entity) {
  const across = (b.charge?.dir ?? angleTo(b, p)) + Math.PI / 2;
  const s = RUN_SPEED * 0.05;
  w.moveBy(p, Math.cos(across) * s, Math.sin(across) * s);
}

describe('Tuskarr’s charge', () => {
  it('paws the ground, locks its aim, and gores a hero who stands in the path exactly once', () => {
    const { b, p, stages, gored, until } = arena();
    expect(b.charger).toBe(true);
    expect(until('windup')).toBe(true);
    const lockAt = stages.find((s) => s.stage === 'windup')!.t;
    expect(until('aim')).toBe(true);
    // the windup is about a second, and the aim then holds still
    expect(stages.find((s) => s.stage === 'aim')!.t - lockAt).toBeCloseTo(CHARGE.windup, 1);
    const aim = b.charge!.dir;
    expect(until('winded')).toBe(true);
    expect(b.charge!.dir).toBe(aim);
    expect(gored).toHaveLength(1);
    expect(p.hp).toBeLessThan(p.maxHp);
    expect(stages.map((s) => s.stage)).toEqual(['windup', 'aim', 'rush', 'winded']);
  });

  it('a hero close by is backed away from before the windup', () => {
    const { b, p, until } = arena({ gap: 3 });
    expect(until('backoff')).toBe(true);
    expect(until('windup')).toBe(true);
    expect(dist(b, p)).toBeGreaterThan(CHARGE.backoff - 0.5);
  });

  it('stepping aside once the aim locks makes it miss, and it stands winded with its flank open', () => {
    const { w, b, p, gored, until, tick } = arena();
    expect(until('aim')).toBe(true);
    expect(until('winded', 5, () => sidestep(w, p, b))).toBe(true);
    expect(gored).toHaveLength(0);
    expect(w.logs.some((l) => l.text === `You sidestep ${TUSKARR}'s charge!`)).toBe(true);
    // winded: it doesn't swing, can't dodge, and a flanking style is open from where the hero stands
    let struck = 0;
    p.target = b.id;
    p.attacking = true;
    let landed = 0, avoided = 0, until2 = w.t + CHARGE.winded - 0.1;
    while (w.t < until2) {
      w.moveToward(p, b.x, b.z, 0.05, 2.5);
      p.facing = angleTo(p, b);
      if (!p.queuedStyle && dist(p, b) < 4) w.useAbility(p, 'flank_cut', b.id);
      w.events.length = 0;
      tick();
      for (const ev of w.events) if (ev.type === 'dmg' && ev.id === p.id && ev.src === b.id) struck++;
      for (const ev of w.events) if (ev.type === 'dmg' && ev.id === b.id && ev.src === p.id) {
        if (ev.result === 'hit') landed++;
        else if (ev.result !== 'miss') avoided++;
      }
    }
    expect(b.charge?.stage).toBe('winded');
    expect(struck).toBe(0);
    expect(landed).toBeGreaterThan(0);
    expect(avoided).toBe(0);
    expect(w.styleBlocked(p, b, ABILITIES.flank_cut)).toBeNull();
    // then it recovers and fights on
    expect(until('none', 2)).toBe(true);
  });

  it('a stun or its death during the windup spoils the charge', () => {
    {
      const { w, b, p, stages, until, tick } = arena();
      expect(until('windup')).toBe(true);
      w.addEffect(b, p, { type: 'stun', dur: 3 });
      tick();
      expect(b.charge).toBeUndefined();
      for (let i = 0; i < 40; i++) tick();
      expect(stages.some((s) => s.stage === 'rush')).toBe(false);
      expect(b.cds.charge).toBeGreaterThan(w.t + CHARGE.cooldown - 3);
    }
    {
      const { w, b, p, stages, until, tick } = arena();
      expect(until('windup')).toBe(true);
      w.kill(b, p);
      expect(b.charge).toBeUndefined();
      for (let i = 0; i < 40; i++) tick();
      expect(stages.some((s) => s.stage === 'rush')).toBe(false);
    }
  });

  it('a leash reset clears the charge and starts the next fight fresh', () => {
    const { w, b, until, tick } = arena();
    expect(until('windup')).toBe(true);
    b.spawn = { x: b.x + 200, z: b.z };
    tick();
    expect(b.ai.mode).toBe('return');
    expect(b.charge).toBeUndefined();
    b.spawn = { x: b.x, z: b.z };
    for (let i = 0; i < 40 && b.ai.mode === 'return'; i++) tick();
    expect(b.ai.mode).toBe('idle');
    expect(b.cds.charge).toBeUndefined();
    void w;
  });

  it('a wall stops the rush, and whoever is behind it is not hit', () => {
    const { w, b, p, gored, until } = arena({ gap: 12 });
    expect(until('aim')).toBe(true);
    // a stretch of keep wall across the line, between the boar and the hero
    const mx = (b.x + p.x) / 2, mz = (b.z + p.z) / 2, d = b.charge!.dir + Math.PI / 2;
    w.segments.push({ ax: mx - Math.cos(d) * 6, az: mz - Math.sin(d) * 6, bx: mx + Math.cos(d) * 6, bz: mz + Math.sin(d) * 6 } as (typeof w.segments)[number]);
    expect(until('winded', 5)).toBe(true);
    expect(gored).toHaveLength(0);
    expect(dist(b, p)).toBeGreaterThan(3);
  });

  it('a hireling pulling its attention mid-charge does not turn it', () => {
    const { w, b, p, until } = arena();
    const mate = w.makeCombatant('companion', 'cleric', 0, p.level, p.x + 6, p.z, 'Mate');
    w.add(mate);
    expect(until('aim')).toBe(true);
    const dir = b.charge!.dir;
    b.threat.set(mate.id, 1e9);
    expect(until('winded', 5)).toBe(true);
    expect(b.charge!.dir).toBe(dir);
    expect(b.charge!.target).toBe(p.id);
  });

  it('ordinary boars keep fighting the old way', () => {
    const { b, stages, until } = arena({ named: false, gap: 2 });
    expect(b.charger).toBeFalsy();
    until('windup', 40);
    expect(stages).toHaveLength(0);
  });

  /**
   * A level 9 Warden in level 9 gear against a level 9 Tuskarr. Stepping out of each charge and
   * flanking it while it is winded wins with life to spare; standing in the path takes the gorings
   * and loses. (Across seeds 1–7 the reader wins five fights, against two for a Tuskarr that never
   * charged; the hero who stands still wins none.)
   */
  // A close fight: one seed's dice can go either way, so it is fought out on several.
  it('a solo melee hero who reads the charge wins the fight', () => {
    const fight = (seed: number, dodge: boolean, charges = true) => {
      const { w, b, p, gored, tick } = arena({ seed, level: 9 });
      b.charger = charges;
      p.target = b.id;
      p.attacking = true;
      for (let i = 0; i < 20 * 180 && !b.dead && !p.dead; i++) {
        const c = b.charge;
        if (dodge && c && (c.stage === 'aim' || c.stage === 'rush') && c.target === p.id) sidestep(w, p, b);
        else if (dist(p, b) > 3.4) w.moveToward(p, b.x, b.z, 0.05, 2.5);
        p.facing = angleTo(p, b);
        if (!p.queuedStyle && p.endu > 20 && dist(p, b) < 4) {
          if (c?.stage === 'winded' && !w.styleBlocked(p, b, ABILITIES.flank_cut)) w.useAbility(p, 'flank_cut', b.id);
          else w.useAbility(p, p.lastStyle?.id === 'slash' ? 'backhand' : 'slash', b.id);
        }
        tick();
      }
      return { won: b.dead && !p.dead, gored: gored.length, hp: p.hp };
    };
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    let won = 0, better = 0, standerWon = 0;
    for (const seed of seeds) {
      const reader = fight(seed, true), stander = fight(seed, false), noCharge = fight(seed, false, false);
      expect(reader.gored).toBe(0);
      expect(stander.gored).toBeGreaterThan(0);
      won += +reader.won;
      // reading the charge leaves the hero better off than a Tuskarr that never charged
      better += +(reader.hp > noCharge.hp);
      standerWon += +stander.won;
    }
    expect(won).toBeGreaterThanOrEqual(6);
    expect(better).toBeGreaterThanOrEqual(6);
    expect(standerWon).toBeLessThanOrEqual(1);
  }, 30000);
});
