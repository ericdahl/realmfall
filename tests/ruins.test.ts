import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/world';
import { FRONTIER_R, SITES, WATER_Y, roadDist } from '../src/game/geo';
import { RUINS, RUIN_REACH, Ruins, buildRuin, planRuins, type Ruin, type RuinKind } from '../src/render/ruins';
import { Clearings } from '../src/render/lairs';
import { fieldAt } from '../src/render/fields';

const world = (seed: number) => new World(seed, { headless: true });
const avoid = (w: World) => [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 14 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 24 }))];
const tris = (g: THREE.BufferGeometry | null) => (g ? g.attributes.position.count / 3 : 0);

describe('ruins in the wild', () => {
  const w = world(7), plan = planRuins(w.geo, avoid(w));

  it('stand in every homeland and in the frontier, on dry level ground clear of what is still in use', () => {
    for (const realm of [0, 1, 2, -1]) {
      const mine = plan.filter((r) => r.realm === realm);
      expect(mine.length).toBe(realm === -1 ? RUINS.frontier : RUINS.home);
      for (const r of mine) {
        const rad = Math.hypot(r.x, r.z);
        if (realm === -1) expect(rad).toBeLessThan(FRONTIER_R - 40);
        else expect(rad).toBeGreaterThan(FRONTIER_R + 60);
      }
    }
    for (const r of plan) {
      const reach = RUIN_REACH[r.kind];
      expect(roadDist(r.x, r.z)).toBeGreaterThanOrEqual(RUINS.road + reach);
      for (const s of SITES) expect(Math.hypot(r.x - s.x, r.z - s.z)).toBeGreaterThan(s.flat + reach + 44);
      for (const c of w.camps) expect(Math.hypot(r.x - c.x, r.z - c.z)).toBeGreaterThan(reach + 13);
      for (const d of w.entrances) expect(Math.hypot(r.x - d.x, r.z - d.z)).toBeGreaterThan(reach + 23);
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, x = r.x + Math.cos(a) * reach, z = r.z + Math.sin(a) * reach, h = w.geo.height(x, z);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
        expect(fieldAt(w.geo, x, z)).toBeFalsy();
      }
      expect(lo).toBeGreaterThan(WATER_Y + 1);
      expect(hi - lo).toBeLessThan(2.4);
    }
    for (let i = 0; i < plan.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(plan[i].x - plan[j].x, plan[i].z - plan[j].z)).toBeGreaterThanOrEqual(RUINS.apart);
  });

  it('are of every kind, with the colossus kept for the north and the frontier, and the same for the same seed', () => {
    const kinds = new Set(plan.map((r) => r.kind));
    for (const k of ['tower', 'chapel', 'aqueduct', 'colonnade', 'colossus'] as RuinKind[]) expect(kinds.has(k)).toBe(true);
    for (const r of plan) if (r.kind === 'colossus') expect([2, -1]).toContain(r.realm);
    expect(planRuins(world(7).geo, avoid(world(7)))).toEqual(plan);
    const other = world(11), there = planRuins(other.geo, avoid(other));
    expect(there.length).toBe(plan.length);
    expect(there.filter((r, i) => Math.hypot(r.x - plan[i].x, r.z - plan[i].z) < 1).length).toBeLessThan(3);
  });

  it('are built whole, standing on the ground, and cheap enough to scatter about', () => {
    const seen = new Map<RuinKind, { height: number; tris: number }>();
    let total = 0;
    for (const r of plan) {
      const b = buildRuin(w.geo, r);
      for (const g of [b.stone, b.soft]) {
        if (!g) continue;
        expect(g.attributes.color.count).toBe(g.attributes.position.count);
        expect(g.attributes.normal.count).toBe(g.attributes.position.count);
        const p = g.attributes.position.array as Float32Array;
        for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) throw new Error(`a ${r.kind} has a corner nowhere`);
        // every stone of it lies on the ground the trees keep off
        let far = 0;
        for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i] - r.x, p[i + 2] - r.z));
        expect(far, `a ${r.kind}'s furthest stone`).toBeLessThan(RUIN_REACH[r.kind] + 1.5);
      }
      b.stone.computeBoundingBox();
      const box = b.stone.boundingBox!, ground = w.geo.height(r.x, r.z);
      // it stands where it was put, and goes into the ground rather than hovering over it
      expect(Math.abs((box.min.x + box.max.x) / 2 - r.x)).toBeLessThan(RUIN_REACH[r.kind]);
      expect(Math.abs((box.min.z + box.max.z) / 2 - r.z)).toBeLessThan(RUIN_REACH[r.kind]);
      expect(box.min.y).toBeLessThan(ground);
      expect(Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2).toBeLessThan(RUIN_REACH[r.kind] + 9);
      const n = tris(b.stone) + tris(b.soft);
      expect(n).toBeLessThan(3400);
      total += n;
      seen.set(r.kind, { height: box.max.y - ground, tris: n });
    }
    expect(total).toBeLessThan(48000);
    // each is its own shape: a tower and a run of arches stand tall, a colossus lies low
    expect(seen.get('tower')!.height).toBeGreaterThan(6.5);
    expect(seen.get('aqueduct')!.height).toBeGreaterThan(5.5);
    expect(seen.get('chapel')!.height).toBeGreaterThan(5);
    expect(seen.get('colonnade')!.height).toBeGreaterThan(4.5);
    expect(seen.get('colossus')!.height).toBeLessThan(6);
    expect(seen.get('colossus')!.height).toBeGreaterThan(3.5);
  });

  it('keep the trees off and the grass on, and are drawn only from near enough to see', () => {
    const glades = plan.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] }));
    const camps = new Clearings(w.camps, [], undefined, glades);
    for (const r of plan) {
      expect(camps.glade(r.x, r.z)).toBe(true);
      expect(camps.glade(r.x + RUIN_REACH[r.kind] - 0.5, r.z)).toBe(true);
      expect(camps.glade(r.x + RUIN_REACH[r.kind] + 3, r.z, 1.5)).toBe(false);
      expect(camps.yard(r.x, r.z)).toBe(false); // the grass grows through it
    }
    const two: Ruin[] = plan.slice(0, 2);
    const ruins = new Ruins(w.geo, two);
    expect(ruins.things).toHaveLength(2);
    ruins.update(two[0].x + 30, two[0].z);
    expect(ruins.things[0].meshes.every((m) => m.visible)).toBe(true);
    expect(ruins.things[1].meshes.some((m) => m.visible)).toBe(Math.hypot(two[0].x + 30 - two[1].x, two[0].z - two[1].z) < 420);
    ruins.update(two[0].x + 3000, two[0].z);
    expect(ruins.things.every((t) => t.meshes.every((m) => !m.visible))).toBe(true);
    for (const t of ruins.things) expect(t.meshes[0].castShadow).toBe(true);
  });
});
