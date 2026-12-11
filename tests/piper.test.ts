import { describe, it, expect } from 'vitest';
import { World, angleTo } from '../src/game/world';
import { MOB_BY_ID } from '../src/game/data';
import { PIPER, bonesOf, mobTrait } from '../src/game/behaviours';
import { autoSpec, BUILDS } from '../src/game/specs';
import { plural } from '../src/game/world';

/** A level-14 hero, too sturdy to fall, and a bone piper of its level pulled from 10 m off, in a quiet homeland. */
function setup() {
  const w = new World(4, { headless: true, populate: false });
  const ch = World.newChar('Piper Bane', 0, 'warden', 4);
  ch.level = 14;
  ch.specs = autoSpec('warden', 14, BUILDS.warden[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  p.hp = p.maxHp = 1e6;
  const m = w.add(w.makeMob(MOB_BY_ID.bone_piper, 14, p.x + 10, p.z));
  w.engage(p, m);
  m.target = p.id; m.threat.set(p.id, 50); m.facing = angleTo(m, p);
  return { w, p, m };
}

describe('the bone piper', () => {
  it('lives among Valmora’s dead at levels 11 to 17, and says what it does', () => {
    const def = MOB_BY_ID.bone_piper;
    expect(def).toMatchObject({ levels: [11, 17], realms: [0], caster: true });
    expect(def.abilities).toContain('raise_bones');
    expect(plural(def.name)).toBe('bone pipers');
    expect(mobTrait(setup().m)).toMatch(/^Summoner/);
  });

  it('an uninterrupted cast raises a skeleton at its level with half health, worth nothing', () => {
    const { w, m } = setup();
    w.run(0.2);
    expect(m.cast?.ab).toBe('raise_bones');
    w.run(3.2);
    const bones = bonesOf(w, m);
    expect(bones).toHaveLength(1);
    const [b] = bones;
    expect(b.mob!.id).toBe('skeleton');
    expect(b.level).toBe(m.level);
    expect(b.hp).toBeLessThanOrEqual(Math.round(b.maxHp * PIPER.hp) + 1);
    expect(b).toMatchObject({ rose: true, noReward: true, respawn: undefined });
    expect(b.ai.mode).toBe('combat');
  });

  it('none rises if the cast is interrupted', () => {
    const { w, p, m } = setup();
    w.run(0.5);
    expect(m.cast?.ab).toBe('raise_bones');
    w.damage(m, p, 1, 'melee', false, 'hit');
    expect(m.cast).toBeNull();
    w.run(3);
    expect(bonesOf(w, m)).toHaveLength(0);
  });

  it('every twelve seconds, counted from the start of each tune', () => {
    const { w, m } = setup();
    const starts: number[] = [];
    for (let i = 0; i < 20 * 30; i++) {
      const was = m.cast?.ab;
      w.run(0.05);
      if (m.cast?.ab === 'raise_bones' && was !== 'raise_bones') starts.push(w.t);
      for (const b of bonesOf(w, m)) b.dead = true;
    }
    expect(starts.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(PIPER.every - 0.1);
  });

  it('never more than two at a time', () => {
    const { w, m } = setup();
    let most = 0;
    for (let i = 0; i < 60; i++) {
      w.run(1);
      most = Math.max(most, bonesOf(w, m).length);
      // the skeletons can't hurt the hero, but the hero doesn't kill them either
      for (const b of bonesOf(w, m)) b.hp = b.maxHp;
    }
    expect(most).toBe(PIPER.max);
  });

  it('they fall with the piper, and pay nothing', () => {
    const { w, p, m } = setup();
    w.run(20);
    const bones = bonesOf(w, m);
    expect(bones.length).toBeGreaterThan(0);
    const xp = w.char!.xp;
    w.kill(m, p);
    expect(bones.every((b) => b.dead)).toBe(true);
    // the piper pays as any monster does; its skeletons add nothing
    const piperOnly = w.char!.xp - xp;
    expect(piperOnly).toBeGreaterThan(0);
    w.run(2);
    expect(w.char!.xp - xp).toBe(piperOnly);
  });
});
