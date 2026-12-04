import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { FRONTIER_R, WATER_Y, sectorOf } from '../src/game/geo';
import { FOWL, Waterfowl, afloat, aloft, calmWater, duckShape, flightTime, planWaterfowl, wingShape, type Pose } from '../src/render/waterfowl';

const w = new World(7, { headless: true });
const rafts = planWaterfowl(w.geo);
const pose = {} as Pose;

describe('waterfowl', () => {
  it('finds rafts on calm water, the same every time, well apart', () => {
    expect(rafts.length).toBeGreaterThanOrEqual(6);
    expect(rafts.length).toBeLessThanOrEqual(FOWL.rafts);
    expect(planWaterfowl(w.geo)).toEqual(rafts);
    for (const r of rafts) {
      expect(calmWater(w.geo, r.x, r.z)).toBe(true);
      expect(calmWater(w.geo, r.x2, r.z2)).toBe(true);
      expect(r.birds).toBeGreaterThanOrEqual(FOWL.birds[0]);
      expect(r.birds).toBeLessThanOrEqual(FOWL.birds[1]);
      expect(sectorOf(r.x, r.z) === 2 && Math.hypot(r.x, r.z) > FRONTIER_R).toBe(false);
      for (const j of w.geo.jetties) expect(Math.hypot(j.x - r.x, j.z - r.z)).toBeGreaterThanOrEqual(FOWL.jetty);
      for (const o of rafts) if (o !== r) expect(Math.hypot(o.x - r.x, o.z - r.z)).toBeGreaterThanOrEqual(FOWL.apart);
    }
    const first = rafts[0];
    for (const r of planWaterfowl(w.geo, [{ x: first.x, z: first.z, r: 30 }])) expect(Math.hypot(r.x - first.x, r.z - first.z)).toBeGreaterThan(30);
  });

  it('keeps a bird afloat on the water, inside its raft, nose first', () => {
    const r = rafts[0];
    for (let i = 0; i < r.birds; i++) {
      for (let t = 0; t < 600; t += 7.3) {
        const p = afloat(r, i, t, r.x, r.z, pose);
        expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeLessThanOrEqual(FOWL.wander);
        expect(Math.abs(p.y - WATER_Y)).toBeLessThan(0.03);
        expect(p.flap).toBe(-1);
        expect(p.pitch).toBeLessThanOrEqual(0);
        // it faces the way it is going
        const x = p.x, z = p.z, h = p.heading, q = afloat(r, i, t + 0.5, r.x, r.z, pose);
        const d = Math.hypot(q.x - x, q.z - z);
        if (d > 0.02) expect(Math.cos(Math.atan2(q.z - z, q.x - x) - h)).toBeGreaterThan(0.8);
      }
    }
  });

  it('flies a raft from one water to the other and sets it down there', () => {
    const r = rafts[0], T = flightTime(r);
    for (let i = 0; i < r.birds; i++) {
      const start = { ...afloat(r, i, 100, r.x, r.z, pose) };
      const a = { ...aloft(r, i, 100, 0, r.x, r.z, r.x2, r.z2, pose) };
      expect(Math.hypot(a.x - start.x, a.z - start.z)).toBeLessThan(1e-6);
      let top = 0;
      for (let since = 0; since <= T + 1; since += 0.25) {
        const p = aloft(r, i, 100, since, r.x, r.z, r.x2, r.z2, pose);
        expect(p.y).toBeGreaterThanOrEqual(WATER_Y - 0.03);
        top = Math.max(top, p.y);
        if (p.y > 1) expect(p.flap).toBeGreaterThanOrEqual(0);
      }
      expect(top).toBeGreaterThan(FOWL.height[0] * 0.9);
      expect(top).toBeLessThanOrEqual(FOWL.height[1] + 0.03);
      const end = aloft(r, i, 100, T + 1, r.x, r.z, r.x2, r.z2, pose);
      expect(Math.hypot(end.x - r.x2, end.z - r.z2)).toBeLessThanOrEqual(FOWL.wander);
      expect(end.flap).toBe(-1);
    }
  });

  it('goes up when the hero runs at it, not when he is far off, and comes down on the other water', () => {
    const view = new Waterfowl(rafts);
    const r = rafts[0], s = view.states[0];
    view.update(0.05, 10, { x: r.x + 60, z: r.z }, r.x, r.z);
    expect(s.flying).toBe(false);
    expect(view.drakes.count + view.ducks.count).toBeGreaterThanOrEqual(r.birds);
    expect(view.wings.count).toBe(0);
    // walking up close does it too, but not from where a runner would
    view.update(0.05, 10.05, { x: r.x + FOWL.scare, z: r.z }, r.x, r.z);
    expect(s.flying).toBe(false);
    view.update(0.05, 10.1, { x: r.x + FOWL.scare - 0.5, z: r.z }, r.x, r.z);
    expect(s.flying).toBe(true);
    view.update(0.05, 12, { x: r.x, z: r.z }, r.x, r.z);
    expect(view.wings.count).toBeGreaterThan(0);
    view.update(0.05, 10.1 + flightTime(r) + 1, { x: r.x, z: r.z }, r.x, r.z);
    expect(s.flying).toBe(false);
    expect(s.at).toBe(1);
    // far from the camera nothing is drawn
    view.update(0.05, 200, null, r.x + 5000, r.z);
    expect(view.drakes.count + view.ducks.count + view.wings.count).toBe(0);
    view.dispose();
  });

  it('is three draws and few triangles', () => {
    const view = new Waterfowl(rafts);
    expect(view.group.children.length).toBe(3);
    const birds = rafts.reduce((n, r) => n + r.birds, 0);
    const duck = duckShape(true).attributes.position.count / 3, wing = wingShape().attributes.position.count / 3;
    expect(duck).toBeLessThan(90);
    expect(birds * (duck + wing * 2)).toBeLessThan(8000);
  });
});
