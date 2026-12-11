import { expect, it } from 'vitest';
import { HOME_DUNGEONS } from '../src/game/dungeon';
import { autoSpec, BUILDS } from '../src/game/specs';
import { World } from '../src/game/world';
import { PROCESSION, RELIEF } from '../src/game/relief';

it('lets a full company visit the procession, retry, recall the summons and reach the king', () => {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Reader', 0, 'warden', 7);
  ch.level = 20;
  ch.specs = autoSpec('warden', ch.level, BUILDS.warden[0]);
  ch.copper = 100000;
  const p = w.spawnPlayer(ch);
  // this is about the relief and the road to the king, not whether the dice let a warden live through it
  p.hp = p.maxHp = 1e5;
  for (const role of ['caster', 'healer', 'archer'] as const) expect(w.hire(role)).toBeNull();
  expect(w.enterDungeon('barrowdeep')).toBeNull();
  const walk = (to: {x: number; z: number}) => {
    for (let n = 0; n < 4000 && Math.hypot(p.x-to.x,p.z-to.z) > 1.6; n++) {
      const foe = w.list.find(e => e.dungeon && !e.dead && e.target != null && Math.hypot(p.x-e.x,p.z-e.z) < 10);
      if (foe) {
        p.target = foe.id;
        p.attacking = true;
        w.moveToward(p, foe.x, foe.z, .05, foe.radius + 2);
        if (!p.queuedStyle && p.endu > 15) w.useAbility(p, 'slash');
      } else w.moveToward(p,to.x,to.z,.05,1.4);
      w.tick(.05);
    }
    expect(Math.hypot(p.x-to.x,p.z-to.z), JSON.stringify([p.x,p.z,to.x,to.z,p.dead])).toBeLessThan(1.7);
  };
  const touch = (to: {x: number; z: number}) => {
    walk(to);
    expect(w.tombRelief.prompt()).toBeTruthy();
    expect(w.tombRelief.touch()).toBe(true);
  };
  touch(RELIEF);
  touch(PROCESSION[0]);
  expect(w.tombRelief.progress).toBe(1);
  touch(PROCESSION[2]);
  expect(w.tombRelief.progress).toBe(0);
  expect(w.tombRelief.mistakeAt).toBe(w.t);
  for (const stone of PROCESSION) touch(stone);
  expect(w.tombRelief.visionAt).toBe(w.t);
  walk(RELIEF);
  expect(w.tombRelief.prompt()).toContain('Recall');
  const rewards = () => [w.list.length, ch.copper, ch.xp, JSON.stringify(ch.bag)];
  const before = rewards();
  for (let i=0;i<3;i++) expect(w.tombRelief.touch()).toBe(true);
  expect(rewards()).toEqual(before);
  const boss = w.list.find(e => e.boss === 'barrow_king')!;
  const d = HOME_DUNGEONS[0];
  for (const [x,z] of [[50,22],[50,0],[94,0],[94,26],[146,26],[154,42],[154,64],[137,86],[137,120],[142,123],[148,132],[185,132]]) {
    walk({x:d.ox+x,z:d.oz+z});
  }
  walk(boss);
  p.target = boss.id;
  p.attacking = true;
  for (let i=0;i<2400 && !boss.dead;i++) w.tick(.05);
  expect(boss.dead).toBe(true);
  p.lastCombat = -99;
  expect(w.leaveDungeon()).toBeNull();
  expect(w.tombRelief.progress).toBe(0);
  for (const d of HOME_DUNGEONS.slice(1)) {
    expect(w.enterDungeon(d.id)).toBeNull();
    p.x = d.ox+50; p.z = d.oz+32;
    expect(w.tombRelief.touch()).toBe(false);
    expect(w.tombRelief.prompt()).toBeUndefined();
    w.clearInstance();
  }
}, 30000);
