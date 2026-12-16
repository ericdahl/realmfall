import { expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { MOB_BY_ID, RUN_SPEED, SPRINT_SPEED } from '../src/game/data';
import { HOME_DUNGEONS, startOf, walkable } from '../src/game/dungeon';
import { formationGoal } from '../src/game/formation';
import { islePoint, wadeable } from '../src/game/isles';
import { KEEP_HALF } from '../src/game/geo';
import { inside } from '../src/game/hazards';

const dt = 0.05;

function party() {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Captain', 0, 'warden', 7);
  Object.assign(ch, { level: 16, x: -614, z: 350 });
  const p = w.spawnPlayer(ch);
  p.facing = 0;
  for (const role of ['tank', 'healer', 'archer'] as const) expect(w.hire(role, 0)).toBeNull();
  w.gatherParty(false);
  return { w, p, hires: w.companions() };
}

it('keeps the default triangle and stable slots through turns and changes of order', () => {
  const { w, p, hires } = party();
  const layout = () => hires.map(e => {
    const g = formationGoal(w, e, p);
    return [Number((p.x - g.x).toFixed(2)), Number((g.z - p.z).toFixed(2))];
  });
  const close = [[3, -2.2], [3, 2.2], [5.5, 0]];
  expect(layout()).toEqual(close);
  // Close has always allowed 1.2 m of slack. Moving a tank just one extra step
  // here changes who reaches melee range first when a fight starts.
  const tank = hires[0], goal = formationGoal(w, tank, p);
  tank.x = goal.x + 1;
  tank.z = goal.z;
  w.tick(dt);
  expect(tank.x).toBeCloseTo(goal.x + 1);
  w.formation = 'spread';
  expect(layout()).toEqual([[3.5, -7], [3.5, 7], [8, 0]]);
  w.setRegroup(true);
  expect(layout()).toEqual(close);
  w.formation = 'file';
  w.setRegroup(false);
  expect(layout()).toEqual([[2.2, 0], [4.4, 0], [6.6, 0]]);
  p.facing = Math.PI;
  w.tick(dt);
  expect(w.formationFacing).toBeCloseTo(Math.PI / 10);
  w.run(4);
  for (const e of hires) expect(dist(e, formationGoal(w, e, p))).toBeLessThan(0.23);
  p.facing = -Math.PI + 0.05;
  w.tick(dt);
  expect(w.formationFacing).toBeCloseTo(Math.PI + 0.05);
});

it('guards the healer through revival and dismissal, falling back to Close while absent', () => {
  const { w, p, hires: [tank, healer, archer] } = party();
  w.formation = 'guard';
  const goal = (e: typeof p) => formationGoal(w, e, p);
  expect(goal(healer).z).toBe(p.z);
  expect(goal(tank).z).toBeLessThan(p.z);
  expect(goal(archer).z).toBeGreaterThan(p.z);
  healer.dead = true;
  healer.deadAt = w.t;
  expect(goal(tank).x).toBeCloseTo(p.x - 3);
  w.run(12);
  const revived = w.companions().find(c => c.slot === 1)!;
  expect(revived.id).not.toBe(healer.id);
  expect(goal(revived).z).toBe(p.z);
  expect(w.dismiss(0)).toBeNull();
  expect(goal(revived).z).toBe(p.z);
  expect(goal(archer).z).toBeLessThan(p.z);
  expect(w.dismiss(0)).toBeNull();
  expect(goal(archer).x).toBeCloseTo(p.x - 3);
});

it('keeps combat and healing ahead of formation, then goes back to the chosen slots', () => {
  const { w, p, hires: [tank, healer] } = party();
  const m = w.add(w.makeMob(MOB_BY_ID.brigand, 14, p.x + 8, p.z));
  p.hp = Math.floor(p.maxHp * 0.35);
  m.target = p.id;
  p.target = m.id;
  p.lastCombat = w.t;
  w.tick(dt);
  expect(tank.target).toBe(m.id);
  w.formation = 'file';
  w.run(0.25);
  expect(tank.target).toBe(m.id);
  expect(healer.cast?.target === p.id || p.effects.some(f => f.src === healer.id)).toBe(true);
  w.remove(m);
  p.hp = p.maxHp;
  w.run(5);
  expect(dist(tank, formationGoal(w, tank, p))).toBeLessThan(0.8);
});

it('gets the whole group out of a marked circle even during Regroup and stays clear', () => {
  const { w, p, hires } = party();
  w.setRegroup(true);
  w.run(2);
  const m = w.add(w.makeMob(MOB_BY_ID.brigand, 14, p.x + 60, p.z));
  const h = w.mark(m, 'grave_cleave', { kind: 'circle', x: p.x - 4, z: p.z, r: 4 }, 5, { dmg: 0.5, school: 'fire' });
  expect(hires.every(e => inside(h.shape, e))).toBe(true);
  for (let i = 0; i < 95; i++) {
    w.tick(dt);
    if (i >= 30) for (const e of hires) expect(inside(h.shape, e, e.radius)).toBe(false);
  }
  w.run(4);
  expect(p.hp).toBeGreaterThan(p.maxHp * 0.85); // the cleric healed the leader before returning
  for (const e of hires) expect(dist(e, formationGoal(w, e, p))).toBeLessThanOrEqual(1.2); // Close during Regroup
});

it('walks a straggler back without snapping or bypassing a root', () => {
  const { w, p, hires: [tank] } = party();
  tank.x -= 85;
  w.addEffect(tank, p, { type: 'root', dur: 2 });
  const x = tank.x;
  w.run(1);
  expect(tank.x).toBe(x);
  w.run(1.25);
  expect(dist(p, tank)).toBeGreaterThan(75);
  expect(tank.x).toBeGreaterThan(x);
});

function march(team: ReturnType<typeof party>, waypoints: { x: number; z: number }[], safe: (x: number, z: number) => boolean) {
  const { w, p, hires } = team;
  let longest = 0;
  for (const to of waypoints) {
    for (let i = 0; i < 600 && dist(p, to) > 0.6; i++) {
      w.moveToward(p, to.x, to.z, dt);
      const prev = hires.map(e => ({ x: e.x, z: e.z }));
      w.tick(dt);
      for (const [j, e] of hires.entries()) {
        longest = Math.max(longest, dist(e, prev[j]));
        const g = formationGoal(w, e, p);
        expect(safe(e.x, e.z) && safe(g.x, g.z)).toBe(true);
      }
    }
    expect(dist(p, to)).toBeLessThan(0.7);
  }
  expect(longest).toBeLessThanOrEqual(RUN_SPEED * SPRINT_SPEED * dt + 0.001);
  w.run(6);
  for (const e of hires) expect(dist(e, formationGoal(w, e, p)), e.name).toBeLessThan(1);
}

for (const [i, d] of HOME_DUNGEONS.entries()) {
  it('crosses doorways and turns in ' + d.name, () => {
    const team = party();
    const { w, p } = team;
    Object.assign(p, startOf(d));
    w.gatherParty(false);
    w.formation = 'spread';
    const [x, z] = [[50, 29], [55, -48], [67, -13]][i];
    march(team, [{ x: d.ox + x, z: d.oz + z }], (a, b) => walkable(d, a, b));
  });
}

it('compresses through an open keep gate and fans back out', () => {
  const team = party();
  const { w, p } = team;
  const site = w.keeps[0].site;
  Object.assign(p, w.keepToWorld(site, KEEP_HALF + 16, 0), { facing: site.facing + Math.PI });
  w.gatherParty(false);
  w.formation = 'spread';
  march(team, [w.keepToWorld(site, KEEP_HALF - 11, 0)], (x, z) => {
    const { u, v } = w.worldToKeep(site, x, z);
    return Math.abs(u - KEEP_HALF) > 1 || Math.abs(v) < 3.6;
  });
});

it('crosses the Isles causeway without choosing deep-water slots', () => {
  const team = party();
  const { w, p } = team;
  const a = islePoint('spit'), b = islePoint('islet');
  Object.assign(p, { x: a.x, z: a.z, facing: Math.atan2(b.z - a.z, b.x - a.x) });
  w.gatherParty(false);
  w.formation = 'spread';
  march(team, [b], (x, z) => wadeable(w.geo.height(x, z)));
});
