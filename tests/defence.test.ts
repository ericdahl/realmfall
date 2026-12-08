import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { ARRIVE, HOLD_LEASH, QUIET_FOR, WAVE_GAP, farmQuiet, roadSide, waveCount } from '../src/game/defence';
import { REALMS, type RealmId } from '../src/game/geo';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Cull, Defence, Entity } from '../src/game/types';
import { World, SAVE_VERSION } from '../src/game/world';
import { migrateChar } from '../src/ui/save';

const SEED = 7;

function hero(realm: RealmId, level: number, seed = SEED, gear = false) {
  const w = new World(seed, { headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Warder', realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  if (gear) {
    const rng = new Rng(seed);
    for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, Math.max(1, level - 1), { slot: s, rarity: 1, quality: 0.93 });
  }
  const p = w.spawnPlayer(ch);
  return { w, ch, p, cls };
}

function visits(w: World) {
  const out: { cull: Cull | null; defence: Defence | null }[] = [];
  for (let k = 0; k < 10; k++) {
    w.char!.kills = k;
    out.push({ cull: w.offerTask(), defence: w.offerDefence() });
  }
  return out;
}

function take(w: World) {
  const t = visits(w).find((v) => v.defence)!.defence!;
  w.acceptTask(t);
  return t;
}

/** To the farm, with the country round it cleared of anything that might wander into the fight. */
function arrive(w: World, p: Entity, t: Defence) {
  for (const e of w.list) if (e.kind === 'mob' && Math.hypot(e.x - t.x, e.z - t.z) < 120) w.remove(e);
  const f = w.farms[t.farm], a = roadSide(f);
  Object.assign(p, { x: t.x + Math.cos(a) * 12, z: t.z + Math.sin(a) * 12 });
  p.y = w.geo.standY(p.x, p.z);
  w.run(0.2);
  expect(t.stage).toBe('hold');
}

const raiders = (w: World) => w.defence.standing();
const killWave = (w: World, p: Entity) => {
  for (const r of raiders(w)) { r.dmgBy.set(p.id, r.maxHp); w.kill(r, p); }
  w.run(0.2);
};

describe('the Taskmaster’s farm defences', () => {
  for (const level of [5, 12, 20]) {
    it(`at level ${level}, offers a farm defence on some visits in every realm, alongside a cull`, () => {
      for (const realm of REALMS) {
        const { w } = hero(realm, level);
        const v = visits(w);
        const ds = v.filter((x) => x.defence).map((x) => x.defence!);
        expect(ds.length, `realm ${realm}`).toBeGreaterThan(0);
        expect(ds.length, `realm ${realm}`).toBeLessThan(10);
        expect(v.every((x) => x.cull)).toBe(true);
        for (const d of ds) {
          expect(w.farms[d.farm].realm).toBe(realm);
          expect(d.waves).toBe(waveCount(level));
          expect(d.copper).toBeGreaterThan(v[0].cull!.copper);
        }
      }
    });
  }

  it('offers none below level 5 or above 20', () => {
    expect(visits(hero(0, 4).w).some((v) => v.defence)).toBe(false);
    expect(visits(hero(0, 21).w).some((v) => v.defence)).toBe(false);
  });

  it('is won by beating every wave, which come up the road a little apart, and pays', () => {
    for (const level of [6, 14]) {
      const { w, p, ch } = hero(1, level);
      const t = take(w);
      expect(t.deadline).toBe(ch.played + t.arrive);
      arrive(w, p, t);
      w.run(2.5);
      const f = w.farms[t.farm], side = roadSide(f);
      for (let n = 0; n < t.waves; n++) {
        const wave = raiders(w);
        expect(wave.length, `wave ${n}`).toBeGreaterThan(0);
        for (const r of wave) {
          expect(r.target).toBe(p.id);
          expect(r.level).toBeLessThan(level);
          // from the road side of the farm
          const a = Math.atan2(r.spawn.z - f.z, r.spawn.x - f.x);
          expect(Math.abs(Math.atan2(Math.sin(a - side), Math.cos(a - side)))).toBeLessThan(0.6);
        }
        expect(w.taskDone()).toBe(false);
        killWave(w, p);
        expect(t.wave).toBe(n + 1);
        if (n + 1 < t.waves) {
          // a breather, and then the next
          expect(raiders(w)).toHaveLength(0);
          w.run(WAVE_GAP + 0.2);
        }
      }
      expect(t.stage).toBe('won');
      expect(w.defence.tracker()).toContain('Return to the Taskmaster');
      const copper = ch.copper;
      w.completeTask();
      expect(ch.task).toBeNull();
      expect(ch.copper).toBe(copper + t.copper);
      expect(farmQuiet(ch)).toBe(false);
    }
  }, 20000);

  it('is lost when the hero comes too late, and the farm lies plundered for a while', () => {
    const { w, ch } = hero(0, 8);
    const t = take(w);
    w.run(1);
    ch.played = t.deadline - 2;
    w.run(0.5);
    expect(ch.task).toBe(t);
    expect(w.defence.tracker()).toMatch(/0:0\d left/);
    w.run(3);
    expect(ch.task).toBeNull();
    expect(w.logs.some((l) => l.text.includes('too late'))).toBe(true);
    expect(farmQuiet(ch)).toBe(true);
    // no defence is offered for a plundered farm, until it is itself again
    expect(visits(w).some((v) => v.defence)).toBe(false);
    ch.played += QUIET_FOR;
    expect(farmQuiet(ch)).toBe(false);
    expect(visits(w).some((v) => v.defence)).toBe(true);
  });

  it('is lost when the defender dies or leaves, and the raiders go', () => {
    const { w, p, ch } = hero(2, 12);
    const t = take(w);
    arrive(w, p, t);
    w.run(2.5);
    const wave = raiders(w);
    expect(wave.length).toBeGreaterThan(0);
    w.kill(p, wave[0]);
    w.run(0.2);
    expect(ch.task).toBeNull();
    expect(w.list.some((e) => wave.includes(e))).toBe(false);
    expect(farmQuiet(ch)).toBe(true);

    const b = hero(2, 12);
    const t2 = take(b.w);
    arrive(b.w, b.p, t2);
    b.p.x += HOLD_LEASH + 5;
    b.w.run(0.2);
    expect(b.ch.task).toBeNull();
    expect(b.w.logs.some((l) => l.text.includes('left'))).toBe(true);
  });

  it('can be given up mid-fight: the raiders go, nothing is paid, the farm is unharmed', () => {
    const { w, p, ch } = hero(0, 20);
    const t = take(w);
    arrive(w, p, t);
    w.run(2.5);
    expect(raiders(w).length).toBeGreaterThan(0);
    const copper = ch.copper;
    w.abandonTask();
    expect(ch.task).toBeNull();
    expect(w.defence.raiders).toHaveLength(0);
    expect(ch.copper).toBe(copper);
    expect(farmQuiet(ch)).toBe(false);
  });

  it('keeps its stage across a save and reload: the clock, and the waves already beaten', () => {
    const { w, p } = hero(1, 12);
    const t = take(w);
    w.run(10);
    let fresh = new World(SEED, { headless: true });
    fresh.spawnPlayer(structuredClone(w.dump()));
    const back = fresh.char!.task as Defence;
    expect(back).toEqual(t);
    expect(back.deadline - fresh.char!.played).toBe(t.deadline - w.char!.played);
    // mid-defence, one wave beaten: the next comes on the fresh world
    arrive(w, p, t);
    w.run(2.5);
    killWave(w, p);
    expect(t.wave).toBe(1);
    fresh = new World(SEED, { headless: true });
    const p2 = fresh.spawnPlayer(structuredClone(w.dump()));
    const mid = fresh.char!.task as Defence;
    expect(mid.stage).toBe('hold');
    expect(mid.wave).toBe(1);
    for (const e of fresh.list) if (e.kind === 'mob' && Math.hypot(e.x - mid.x, e.z - mid.z) < 120) fresh.remove(e);
    expect(Math.hypot(p2.x - mid.x, p2.z - mid.z)).toBeLessThan(ARRIVE);
    fresh.run(WAVE_GAP + 0.5);
    expect(raiders(fresh).length).toBeGreaterThan(0);
    for (let n = mid.wave; n < mid.waves; n++) {
      killWave(fresh, p2);
      if (n + 1 < mid.waves) fresh.run(WAVE_GAP + 0.2);
    }
    expect(fresh.taskDone()).toBe(true);
  }, 20000);

  const fightFor = (realm: RealmId, level: number, group: boolean) => {
    let won = 0;
    for (const seed of [11, 12, 13]) {
      const { w, p, ch, cls } = hero(realm, level, seed, true);
      ch.copper = 1e6;
      if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
      const t = take(w);
      arrive(w, p, t);
      w.gatherParty(false);
      const opener = cls === 'huskarl' ? 'cleave' : 'slash';
      for (let i = 0; i < 20 * 240 && ch.task && t.stage !== 'won' && !p.dead; i++) {
        const r = raiders(w).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (r) {
          p.target = r.id; p.attacking = true;
          if (Math.hypot(r.x - p.x, r.z - p.z) > r.radius + 2.5) w.moveToward(p, r.x, r.z, 0.05, r.radius + 2);
          if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
        }
        w.tick(0.05);
      }
      if (t.stage === 'won' && !p.dead) won++;
    }
    return won;
  };

  it('a hero with companions holds the farm for real; so, most of the time, does a hero alone', () => {
    expect(fightFor(0, 12, true)).toBe(3);
    expect(fightFor(1, 8, false)).toBeGreaterThanOrEqual(2);
    expect(fightFor(2, 20, false)).toBeGreaterThanOrEqual(2);
  }, 180000);

  it('an old save with a cull under way still loads, with its farm unharmed', () => {
    const { w } = hero(0, 6);
    w.acceptTask(w.offerTask()!);
    const save = structuredClone(w.dump()) as any;
    save.version = 11;
    delete save.farmQuiet;
    migrateChar(save);
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.farmQuiet).toBe(0);
    const fresh = new World(SEED, { headless: true });
    fresh.spawnPlayer(save);
    expect((fresh.char!.task as Cull).kind).toBe('cull');
    expect(farmQuiet(fresh.char)).toBe(false);
  });
});
