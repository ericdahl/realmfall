import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/world';
import { KEEP_HALF } from '../src/game/geo';
import { GATEHOUSE_H, WALL_H } from '../src/render/keeps';
import { GATE_STAGES, gateStage, gateTimbers } from '../src/render/structures';
import { WALL_FIRE, WallFires, burning, wallFireSpots, wallHeat } from '../src/render/wallFires';

const keep = (blows: number, lastAttacked: number) => ({ lastAttacked, attackers: new Map([[1, blows]]) });

describe('gate damage', () => {
  it('shows a stage for each quarter of the gate lost', () => {
    expect([1, 0.8, 0.75, 0.74, 0.5, 0.49, 0.25, 0.24, 0.01].map(gateStage)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
    expect(GATE_STAGES).toEqual(['sound', 'cracked', 'split', 'buckled']);
  });

  it('builds each stage and the broken gate as a coloured mesh, each a little different', () => {
    const boxes = (g: THREE.BufferGeometry) => g.attributes.position.count / 36;
    const all = [...GATE_STAGES, 'shattered' as const].map(gateTimbers);
    for (const g of all) {
      expect(g.attributes.color).toBeDefined();
      g.computeBoundingBox();
    }
    // cracks are added, then planks go missing
    expect(boxes(all[1])).toBeGreaterThan(boxes(all[0]));
    const sizes = all.map((g) => g.boundingBox!.max.y);
    // the sound gate stands its full height; the broken one is stubs and planks on the ground
    expect(sizes[0]).toBeCloseTo(3.5, 1);
    expect(all[4].boundingBox!.min.y).toBeGreaterThan(-3.6);
    // the planks of a broken gate lie low, out over the threshold
    const p = all[4].attributes.position as THREE.BufferAttribute;
    let low = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -2.5) low++;
    expect(low / p.count).toBeGreaterThan(0.6);
    expect(all[4].boundingBox!.max.x).toBeGreaterThan(3);
  });
});

describe('wall fires', () => {
  it('burn only a keep pressed hard, and die down after the last blow', () => {
    expect(wallHeat(keep(0, -999), 100)).toBe(0);
    expect(wallHeat(keep(30, 100), 100)).toBe(0);
    expect(wallHeat(keep(100, 100), 100)).toBeCloseTo(0.5, 5);
    expect(wallHeat(keep(500, 100), 100)).toBe(1);
    expect(wallHeat(keep(500, 100), 100 + WALL_FIRE.hold)).toBe(1);
    expect(wallHeat(keep(500, 100), 100 + WALL_FIRE.hold + WALL_FIRE.out / 2)).toBeCloseTo(0.5, 5);
    expect(wallHeat(keep(500, 100), 100 + WALL_FIRE.hold + WALL_FIRE.out)).toBe(0);
    // the blows of every realm count
    expect(wallHeat({ lastAttacked: 0, attackers: new Map([[0, 50], [2, 50]]) }, 0)).toBeCloseTo(0.5, 5);
  });

  it('catch one after another as the attack grows', () => {
    const w = new World(7, { headless: true });
    for (const [k, kp] of w.keeps.entries()) {
      const spots = wallFireSpots(kp.site, 10, k);
      expect(spots.length).toBe(7);
      expect(spots[0].at).toBe(0);
      const lit = (h: number) => spots.filter((s) => burning(h, s.at) > 0).length;
      expect(lit(0)).toBe(0);
      expect(lit(0.01)).toBe(1);
      expect(lit(0.4)).toBeGreaterThan(1);
      expect(lit(0.4)).toBeLessThan(7);
      expect(lit(1)).toBe(7);
      for (const s of spots) {
        // all of them on the keep's walls and towers, up on the heights
        expect(Math.hypot(s.x - kp.site.x, s.z - kp.site.z)).toBeLessThan(KEEP_HALF * 1.5);
        expect(s.y).toBeGreaterThanOrEqual(10 + WALL_H);
      }
      // the first is on the gatehouse, over the gate
      expect(spots[0].y).toBeGreaterThanOrEqual(10 + GATEHOUSE_H);
    }
    // the same every time
    expect(wallFireSpots(w.keeps[2].site, 10, 2)).toEqual(wallFireSpots(w.keeps[2].site, 10, 2));
  });

  it('draw nothing until a keep burns, then one draw for all of them, and light the night', () => {
    const w = new World(7, { headless: true });
    const fx = new WallFires(w.keeps.map((k) => k.site), () => 10);
    const near = { x: w.keeps[2].site.x + 60, z: w.keeps[2].site.z };
    const geo = fx.mesh.geometry as THREE.InstancedBufferGeometry;
    expect(geo.instanceCount).toBe(w.keeps.length * 7 * (WALL_FIRE.tongues + WALL_FIRE.sparks));
    expect(geo.index!.count / 3).toBe(2);
    const keeps = w.keeps.map(() => keep(0, -999));
    fx.update(keeps, 100, 0.05, 100, 800, 0, near);
    expect(fx.draws).toBe(0);
    expect(fx.lit.length).toBe(0);
    // a skirmish at the gate is not enough
    keeps[2] = keep(30, 100);
    fx.update(keeps, 100, 0.05, 100, 800, 0, near);
    expect(fx.draws).toBe(0);
    // a real assault catches over a few seconds
    keeps[2] = keep(400, 100);
    for (let t = 0; t < WALL_FIRE.catch; t += 0.05) fx.update(keeps, 100, 0.05, 100, 800, 1, near);
    expect(fx.heat[2]).toBeCloseTo(1, 2);
    expect(fx.draws).toBe(1);
    expect(fx.lit.length).toBe(7);
    expect(fx.heat[0]).toBe(0);
    // too far off to see, it costs nothing
    fx.update(keeps, 100, 0.05, 100, 800, 1, { x: near.x + 5000, z: near.z });
    expect(fx.draws).toBe(0);
    // the keep falls and the war forgets the blows: the fires still take a while to burn down
    keeps[2] = { lastAttacked: 100, attackers: new Map() };
    fx.update(keeps, 101, 1, 101, 800, 1, near);
    expect(fx.draws).toBe(1);
    for (let t = 0; t < WALL_FIRE.cool; t += 1) fx.update(keeps, 102 + t, 1, 102 + t, 800, 1, near);
    expect(fx.draws).toBe(0);
    // and never underground
    keeps[1] = keep(400, 300);
    for (let t = 0; t < WALL_FIRE.catch; t += 0.5) fx.update(keeps, 300, 0.5, 300, 800, 1, { x: w.keeps[1].site.x, z: w.keeps[1].site.z }, true);
    expect(fx.draws).toBe(0);
    fx.dispose();
  });

  it('burn some keeps in a war, not every keep all the time', () => {
    const w = new World(7, { headless: true });
    let burned = 0, cold = 0;
    for (let s = 0; s < 900; s += 10) {
      w.run(10);
      for (const k of w.keeps) if (wallHeat(k, w.t) > 0) burned++; else cold++;
    }
    expect(burned).toBeGreaterThan(0);
    expect(cold).toBeGreaterThan(burned * 3);
  }, 300000);
});
