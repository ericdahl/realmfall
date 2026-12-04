import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/world';
import { FRONTIER_R, SITES, WATER_Y, roadDist, sectorOf } from '../src/game/geo';
import { FARM, planFarms } from '../src/render/farms';
import { fieldAt } from '../src/render/fields';
import { FINDS, FIND_REACH, Finds, buildFind, planFinds, type FindKind } from '../src/render/finds';
import { RUIN_REACH, planRuins } from '../src/render/ruins';

const setting = (seed: number) => {
  const w = new World(seed, { headless: true });
  const base = [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 14 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 24 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 18 }))];
  const farms = planFarms(w.geo, [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 10 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 16 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 16 }))]);
  const ruins = planRuins(w.geo, [...base, ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 30 }))]);
  const avoid = [...base, ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 30 })), ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] + 60 }))];
  return { w, ruins, avoid, plan: planFinds(w.geo, avoid) };
};
const tris = (g: THREE.BufferGeometry) => g.attributes.position.count / 3;

describe('finds in the wild', () => {
  const { w, ruins, avoid, plan } = setting(7);
  const of = (kind: FindKind) => plan.filter((f) => f.kind === kind);

  it('six wrecks, five circles and four burnt farmsteads, the same every time', () => {
    expect(planFinds(w.geo, avoid)).toEqual(plan);
    expect(of('wreck')).toHaveLength(FINDS.wrecks * 3);
    expect(of('circle')).toHaveLength(FINDS.circles * 3 + FINDS.frontierCircles);
    expect(of('burnt')).toHaveLength(FINDS.burnt);
    // two wrecks to each realm's third of the world, a circle in each homeland and two in the frontier
    for (const realm of [0, 1, 2]) {
      expect(of('wreck').filter((f) => f.sector === realm)).toHaveLength(FINDS.wrecks);
      expect(of('circle').filter((f) => f.realm === realm)).toHaveLength(FINDS.circles);
    }
    expect(of('circle').filter((f) => f.realm === -1)).toHaveLength(FINDS.frontierCircles);
    for (const f of plan) {
      expect(f.sector).toBe(sectorOf(f.x, f.z));
      if (f.realm === -1) expect(Math.hypot(f.x, f.z)).toBeLessThan(FRONTIER_R);
      else expect(Math.hypot(f.x, f.z)).toBeGreaterThan(FRONTIER_R);
    }
    expect(of('burnt').every((f) => f.realm === -1)).toBe(true);
  });

  it('other seeds fill every quota too', () => {
    for (const seed of [1, 42]) {
      const other = setting(seed).plan;
      expect(other.filter((f) => f.kind === 'wreck')).toHaveLength(6);
      expect(other.filter((f) => f.kind === 'circle')).toHaveLength(5);
      expect(other.filter((f) => f.kind === 'burnt')).toHaveLength(4);
    }
  });

  it('keep off roads, towns, keeps, fields, camps, ruins and each other', () => {
    for (const f of plan) {
      const reach = FIND_REACH[f.kind];
      expect(roadDist(f.x, f.z)).toBeGreaterThanOrEqual(reach + 8);
      for (const s of SITES) expect(Math.hypot(f.x - s.x, f.z - s.z)).toBeGreaterThan(s.flat + reach + 30);
      for (const a of avoid) expect(Math.hypot(f.x - a.x, f.z - a.z)).toBeGreaterThanOrEqual(reach + a.r);
      for (const r of ruins) expect(Math.hypot(f.x - r.x, f.z - r.z)).toBeGreaterThan(60);
      for (const o of plan) if (o !== f) expect(Math.hypot(f.x - o.x, f.z - o.z)).toBeGreaterThan(o.kind === f.kind ? 149 : 70);
      if (f.kind !== 'wreck') expect(fieldAt(w.geo, f.x, f.z)).toBeNull();
    }
  });

  it('a wreck lies on the waterline with the lake beside it, away from the jetties', () => {
    for (const f of of('wreck')) {
      const h = w.geo.height(f.x, f.z);
      expect(h).toBeGreaterThanOrEqual(WATER_Y + FINDS.shore[0]);
      expect(h).toBeLessThanOrEqual(WATER_Y + FINDS.shore[1]);
      let low = Infinity, high = -Infinity;
      for (let k = 0; k < 12; k++) { const hh = w.geo.height(f.x + Math.cos(k * Math.PI / 6) * 9, f.z + Math.sin(k * Math.PI / 6) * 9); low = Math.min(low, hh); high = Math.max(high, hh); }
      expect(low).toBeLessThan(WATER_Y - 0.4);
      expect(high).toBeGreaterThan(WATER_Y + 0.3);
      for (const j of w.geo.jetties) expect(Math.hypot(f.x - j.x, f.z - j.z)).toBeGreaterThanOrEqual(FINDS.wreckJetty);
    }
  });

  it('a circle crowns a rise, level across its ring; a burnt farmstead stands on level dry ground', () => {
    for (const f of of('circle')) {
      const h = w.geo.height(f.x, f.z);
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        expect(w.geo.height(f.x + Math.cos(a) * 25, f.z + Math.sin(a) * 25)).toBeLessThan(h);
        expect(Math.abs(w.geo.height(f.x + Math.cos(a) * FINDS.ring, f.z + Math.sin(a) * FINDS.ring) - h)).toBeLessThan(1.3);
      }
    }
    for (const f of of('burnt')) {
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 16; k++) { const hh = w.geo.height(f.x + Math.cos(k * Math.PI / 8) * FIND_REACH.burnt, f.z + Math.sin(k * Math.PI / 8) * FIND_REACH.burnt); lo = Math.min(lo, hh); hi = Math.max(hi, hh); }
      expect(lo).toBeGreaterThan(WATER_Y + 1);
      expect(hi - lo).toBeLessThan(1.6);
    }
  });

  it('each is built within its reach, of a sensible weight, standing on the ground', () => {
    for (const f of plan) {
      const g = buildFind(w.geo, f), p = g.attributes.position, reach = FIND_REACH[f.kind] + 1.5;
      expect(tris(g), f.kind).toBeGreaterThanOrEqual(600);
      expect(tris(g), f.kind).toBeLessThanOrEqual(2000);
      expect(g.attributes.color, f.kind).toBeDefined();
      let far = 0, lo = Infinity, hi = -Infinity;
      for (let i = 0; i < p.count; i++) {
        far = Math.max(far, Math.hypot(p.getX(i) - f.x, p.getZ(i) - f.z));
        lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i));
        expect(Number.isFinite(p.getY(i))).toBe(true);
      }
      expect(far, f.kind).toBeLessThanOrEqual(reach);
      const ground = w.geo.height(f.x, f.z);
      // its foot is in the ground or the shallows, and it stands up out of it
      expect(lo, f.kind).toBeLessThan(ground + 0.6);
      expect(lo, f.kind).toBeGreaterThan(ground - 3);
      expect(hi - ground, f.kind).toBeGreaterThan(f.kind === 'wreck' ? 1.2 : 2.5);
      expect(hi - ground, f.kind).toBeLessThan(7);
      g.dispose();
    }
  });

  it('is one mesh a find, of stone or of timber, hidden from far off', () => {
    const finds = new Finds(w.geo, plan);
    expect(finds.group.children).toHaveLength(plan.length);
    const wreck = finds.things.find((t) => t.find.kind === 'wreck')!, circle = finds.things.find((t) => t.find.kind === 'circle')!;
    expect(wreck.mesh.material).not.toBe(circle.mesh.material);
    finds.update(circle.find.x + 30, circle.find.z);
    expect(circle.mesh.visible).toBe(true);
    finds.update(circle.find.x + 2000, circle.find.z);
    expect(finds.things.every((t) => !t.mesh.visible)).toBe(true);
  });
});
