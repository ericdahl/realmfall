import { describe, expect, it } from 'vitest';
import { classFor, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World, dist } from '../src/game/world';
import { BACK_OFF } from '../src/game/ai';

/**
 * A tank of the given level, out where `home` monsters live, with every monster round about cleared away.
 * The hero doesn't fight back and can't die.
 */
function setup(level: number, home: string, seed = 11) {
  const w = new World(seed, { headless: true });
  const cls = classFor(0, 'tank');
  const ch = World.newChar('Bot', 0, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  const p = w.spawnPlayer(ch);
  const at = w.list.find((e) => e.mob?.id === home)!;
  Object.assign(p, { x: at.spawn.x, z: at.spawn.z });
  p.y = w.geo.standY(p.x, p.z);
  for (const e of [...w.list]) if (e.kind === 'mob' || (e !== p && Math.hypot(e.x - p.x, e.z - p.z) < 150 && e.kind !== 'door')) w.remove(e);
  p.hp = p.maxHp = 1e6;
  const mob = (id: string, dx: number, dz: number) => {
    const x = p.x + dx, z = p.z + dz;
    const e = w.makeMob(MOB_BY_ID[id], level, x, z);
    e.y = w.geo.standY(x, z);
    w.add(e);
    return e;
  };
  const pull = (e: Entity) => {
    e.target = p.id;
    e.threat.set(p.id, 1);
    e.ai.mode = 'combat';
    w.engage(p, e);
  };
  return { w, p, mob, pull };
}

describe('monster tactics', () => {
  it('a brigand bowman backs off from a hero in melee, keeps shooting, and is cornered after a few steps', () => {
    const { w, p, mob, pull } = setup(9, 'brigand_archer');
    const bow = mob('brigand_archer', 1.6, 0);
    pull(bow);
    w.run(0.3);
    expect(bow.ai.backed).toBeGreaterThan(0);
    w.run(2);
    expect(dist(p, bow)).toBeGreaterThan(7);
    // shooting from there: an attack each swing, hit, missed or blocked
    const from = w.logs.length;
    w.run(8);
    expect(bow.attacking).toBe(true);
    expect(w.logs.slice(from).filter((l) => l.text.includes('brigand bowman')).length).toBeGreaterThan(0);
    // keep walking up to it: after a few steps back it is cornered, and stands and fights
    for (let i = 0; i < 20 * 30 && (bow.ai.backed ?? 0) < BACK_OFF; i++) { w.moveToward(p, bow.x, bow.z, 0.05, 1.5); w.tick(0.05); }
    expect(bow.ai.backed).toBeGreaterThanOrEqual(BACK_OFF);
    for (let i = 0; i < 20 * 5 && dist(p, bow) > 2.5; i++) { w.moveToward(p, bow.x, bow.z, 0.05, 1.5); w.tick(0.05); }
    const at = { x: bow.x, z: bow.z };
    w.run(2);
    expect(Math.hypot(bow.x - at.x, bow.z - at.z)).toBeLessThan(1);
  });

  it('a snared bowman stands its ground', () => {
    const { w, p, mob, pull } = setup(9, 'brigand_archer');
    const bow = mob('brigand_archer', 1.6, 0);
    pull(bow);
    w.addEffect(bow, p, { type: 'snare', dur: 10, value: 0.4 });
    w.run(1);
    expect(bow.ai.backed ?? 0).toBe(0);
  });

  it('a grave caller mends a hurt ally before it attacks', () => {
    const { w, mob, pull } = setup(13, 'grave_caller');
    const bones = mob('skeleton', 3, 0), caller = mob('grave_caller', 14, 2);
    pull(bones); pull(caller);
    bones.hp = bones.maxHp * 0.4;
    let mending = false;
    for (let i = 0; i < 20 * 5 && !mending; i++) { w.tick(0.05); mending = caller.cast?.ab === 'dark_mend' && caller.cast.target === bones.id; }
    expect(mending).toBe(true);
    const hp = bones.hp;
    w.run(3);
    expect(bones.hp).toBeGreaterThan(hp);
  });

  it('a mistcaller wards its side', () => {
    const { w, mob, pull } = setup(12, 'cultist');
    const brigand = mob('brigand', 3, 0), caller = mob('cultist', 14, 2);
    pull(brigand); pull(caller);
    w.run(5);
    expect([brigand, caller].some((e) => e.effects.some((f) => f.type === 'absorb' && f.name === 'Mist Ward'))).toBe(true);
  });

  it('a badly hurt wolf howls, runs to a packmate, and both come back', () => {
    const { w, p, mob, pull } = setup(8, 'grey_wolf');
    const hurt = mob('grey_wolf', 2, 0), kin = mob('grey_wolf', 28, 6);
    pull(hurt);
    hurt.hp = hurt.maxHp * 0.25;
    w.run(0.3);
    expect(hurt.cast?.ab).toBe('pack_howl');
    expect(w.logs.some((l) => l.text.includes('howls for its kin'))).toBe(true);
    w.run(2.6);
    expect(hurt.ai.mode).toBe('fetch');
    let answered = false;
    for (let i = 0; i < 20 * 10 && !answered; i++) { w.tick(0.05); answered = kin.target === p.id && kin.ai.mode === 'combat'; }
    expect(answered).toBe(true);
    w.run(6);
    expect(dist(hurt, p)).toBeLessThan(5);
    expect(dist(kin, p)).toBeLessThan(5);
  });

  it('a wild boar calls only once, and an interrupted call brings no one', () => {
    const { w, mob, pull } = setup(5, 'boar');
    const hurt = mob('boar', 2, 0), kin = mob('boar', 24, 0);
    pull(hurt);
    hurt.hp = hurt.maxHp * 0.25;
    w.run(0.3);
    expect(hurt.cast?.ab).toBe('pack_howl');
    expect(w.logs.some((l) => l.text.includes('squeals for its kin'))).toBe(true);
    w.interrupt(hurt, '');
    w.run(6);
    expect(kin.ai.mode).not.toBe('combat');
    expect(hurt.ai.mode).toBe('combat');
  });

  it('a pulled brigand chief calls the brigands near him into the fight', () => {
    const { w, p, mob, pull } = setup(11, 'brigand_chief');
    const chief = mob('brigand_chief', 3, 0), a = mob('brigand', 24, 6), b = mob('brigand_archer', 25, -6), far = mob('brigand', 60, 0);
    pull(chief);
    w.run(0.3);
    expect(chief.cast?.ab).toBe('band_call');
    expect(w.logs.some((l) => l.text.includes('To me!'))).toBe(true);
    w.run(2.5);
    for (const o of [a, b]) expect(o.target, o.name).toBe(p.id);
    expect(far.target).toBeNull();
  });

  it('interrupting the chief’s call keeps his band out of it', () => {
    const { w, mob, pull } = setup(11, 'brigand_chief');
    const chief = mob('brigand_chief', 3, 0), a = mob('brigand', 24, 6);
    pull(chief);
    w.run(0.3);
    w.interrupt(chief, '');
    w.run(4);
    expect(a.target).toBeNull();
  });
});
