import { describe, it, expect } from 'vitest';
import { World, segDist, dist } from '../src/game/world';
import { SITES, roadDist } from '../src/game/geo';
import { CLASSES, MOB_BY_ID } from '../src/game/data';
import { TOWER, footprint, ruinObstacle, type Obstacle } from '../src/game/landmarks';
import type { Entity } from '../src/game/types';

const w = new World(7, { populate: false, headless: true });

/** Whether a mover stands in any of an obstacle's walls. */
const inWall = (o: Obstacle, e: Entity) => o.walls.some((s) => segDist(e.x, e.z, s.ax, s.az, s.bx, s.bz) < e.radius + s.pad - 1e-6);

/** A fresh world with one mover at (x, z). */
function mover(x: number, z: number) {
  const v = new World(7, { populate: false, headless: true });
  const e = v.add(v.makeCombatant('soldier', 'warden', 0, 10, x, z, 'Walker'));
  e.x = x; e.z = z; // as placed, before anything moved it
  return { v, e };
}

describe('solid ruins and farm buildings', () => {
  it('the plan is the one the renderer drew before the walls went up', () => {
    expect(w.landmarks.slice(0, 3).map((r) => ({ kind: r.kind, x: +r.x.toFixed(3), z: +r.z.toFixed(3) }))).toEqual([
      { kind: 'chapel', x: -534.255, z: 596.763 }, { kind: 'tower', x: -563.26, z: 463.624 }, { kind: 'aqueduct', x: -1034.004, z: -78.114 },
    ]);
    // every ruin and farm building has walls, and they are in the world's
    expect(w.obstacles.length).toBe(w.landmarks.length + w.farms.length * 2);
    for (const t of [...w.landmarks, ...w.farms]) for (const s of footprint(t)) expect(w.segments).toContainEqual(s);
  });

  it('no wall stands within 6 m of a road, or in a town or keep', () => {
    for (const o of w.obstacles) for (const s of o.walls) {
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const x = s.ax + (s.bx - s.ax) * k, z = s.az + (s.bz - s.az) * k;
        expect(roadDist(x, z)).toBeGreaterThan(6);
        for (const site of SITES) expect(Math.hypot(x - site.x, z - site.z)).toBeGreaterThan(site.flat);
      }
    }
  });

  it('a monster sent across each ruin goes round it and arrives, never standing in a wall', () => {
    for (const r of w.landmarks) {
      const o = ruinObstacle(r);
      const { v, e } = mover(r.x - 15, r.z);
      let t = 0;
      for (; t < 20 && dist(e, { x: r.x + 15, z: r.z }) > 0.6; t += 0.05) {
        v.moveToward(e, r.x + 15, r.z, 0.05);
        expect(inWall(o, e), `${r.kind} at ${t.toFixed(2)} s`).toBe(false);
      }
      expect(t, r.kind).toBeLessThan(20);
    }
  });

  it('a hero walking at a tower is stopped by its wall, but walks in through the breach', () => {
    const r = w.landmarks.find((x) => x.kind === 'tower')!;
    const o = ruinObstacle(r);
    // straight at the middle from the side across from the breach (the breach looks along local +x at 18°)
    const breach = Math.atan2(o.entry!.z - r.z, o.entry!.x - r.x), back = breach + Math.PI;
    const { v, e } = mover(r.x + Math.cos(back) * 12, r.z + Math.sin(back) * 12);
    for (let i = 0; i < 200; i++) v.moveBy(e, -Math.cos(back) * 0.3, -Math.sin(back) * 0.3);
    expect(dist(e, r)).toBeGreaterThan(TOWER.R);
    // from in front of the breach, straight in
    e.x = o.entry!.x; e.z = o.entry!.z;
    for (let i = 0; i < 40; i++) v.moveBy(e, (r.x - e.x) * 0.1, (r.z - e.z) * 0.1);
    expect(dist(e, r)).toBeLessThan(TOWER.R - TOWER.T);
    expect(o.inside!(e.x, e.z)).toBe(true);
  });

  it('a monster chasing a hero into a tower comes round to the breach, and back out', () => {
    const r = w.landmarks.find((x) => x.kind === 'tower')!;
    const o = ruinObstacle(r);
    const breach = Math.atan2(o.entry!.z - r.z, o.entry!.x - r.x), back = breach + Math.PI;
    const { v, e } = mover(r.x + Math.cos(back) * 12, r.z + Math.sin(back) * 12);
    let t = 0;
    for (; t < 20 && !o.inside!(e.x, e.z); t += 0.05) { v.moveToward(e, r.x, r.z, 0.05); expect(inWall(o, e)).toBe(false); }
    expect(o.inside!(e.x, e.z)).toBe(true);
    for (t = 0; t < 20 && o.inside!(e.x, e.z); t += 0.05) { v.moveToward(e, r.x + Math.cos(back) * 12, r.z + Math.sin(back) * 12, 0.05); expect(inWall(o, e)).toBe(false); }
    expect(o.inside!(e.x, e.z)).toBe(false);
  });

  it('a farm’s mill and barn are solid, and the barn can be entered by its door', () => {
    const v = new World(7, { populate: false, headless: true });
    for (const o of v.obstacles.slice(v.landmarks.length)) {
      const { e } = (() => { const e = v.add(v.makeCombatant('soldier', 'warden', 0, 10, o.x - o.r - 8, o.z, 'Walker')); return { e }; })();
      e.x = o.x - o.r - 8; e.z = o.z;
      for (let t = 0; t < 20 && (o.inside ? !o.inside(e.x, e.z) : dist(e, { x: o.x + o.r + 8, z: o.z }) > 0.6); t += 0.05) {
        v.moveToward(e, o.inside ? o.x : o.x + o.r + 8, o.z, 0.05);
        expect(inWall(o, e)).toBe(false);
      }
      if (o.inside) expect(o.inside(e.x, e.z)).toBe(true);
      else expect(dist(e, { x: o.x + o.r + 8, z: o.z })).toBeLessThanOrEqual(0.6);
      v.remove(e);
    }
  });

  it('nothing spawns standing in a wall: a whole world’s monsters and soldiers, and anyone added later', () => {
    const v = new World(7, { headless: true });
    for (const e of v.list) for (const o of v.obstacles) expect(inWall(o, e), `${e.kind} ${e.name}`).toBe(false);
    const r = v.landmarks.find((x) => x.kind === 'chapel')!, o = ruinObstacle(r);
    const s = o.walls[0], at = { x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2 };
    const m = v.add(v.makeMob(MOB_BY_ID.boar, 5, at.x, at.z));
    expect(inWall(o, m)).toBe(false);
    expect(CLASSES.warden).toBeDefined();
  });
});
