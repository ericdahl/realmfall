import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { REALM_DEFS, SITES, WATER_Y, roadDist } from '../src/game/geo';
import { newLit } from '../src/render/nightLights';
import { CAMP_SMOKE, CampSmoke, ROAD_CAMPS, buildRoadCamps, campCloth, campPieces, campsGeometry, planRoadCamps } from '../src/render/roadCamps';

const w = new World(7, { headless: true });
const t0 = performance.now();
const camps = planRoadCamps(w.geo);
const took = performance.now() - t0;

describe('road camps', () => {
  it('finds camps in every realm and the frontier, the same every time', () => {
    for (const r of REALM_DEFS) {
      const n = camps.filter((c) => c.realm === r.id).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(ROAD_CAMPS.realm);
    }
    expect(camps.filter((c) => c.realm === -1).length).toBeGreaterThanOrEqual(2);
    expect(camps.filter((c) => c.realm === -1).length).toBeLessThanOrEqual(ROAD_CAMPS.frontier);
    expect(camps.length).toBeGreaterThanOrEqual(6);
    expect(planRoadCamps(w.geo)).toEqual(camps);
    expect(took).toBeLessThan(1500);
  });

  it('pitches each on level dry ground a few strides off a road, far from walls and each other', () => {
    for (const c of camps) {
      const rd = roadDist(c.x, c.z), h = w.geo.height(c.x, c.z);
      expect(rd).toBeGreaterThanOrEqual(ROAD_CAMPS.road[0]);
      expect(rd).toBeLessThanOrEqual(ROAD_CAMPS.road[1]);
      expect(h).toBeGreaterThan(WATER_Y + ROAD_CAMPS.dry);
      for (let k = 0; k < 8; k++) expect(Math.abs(w.geo.height(c.x + Math.cos(k * Math.PI / 4) * 5.5, c.z + Math.sin(k * Math.PI / 4) * 5.5) - h)).toBeLessThanOrEqual(ROAD_CAMPS.fall);
      for (const s of SITES) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThanOrEqual(s.flat + ROAD_CAMPS.site);
      for (const o of camps) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThanOrEqual(ROAD_CAMPS.apart);
      // the road lies the way the camp says it does
      expect(roadDist(c.x + Math.cos(c.turn) * 6, c.z + Math.sin(c.turn) * 6)).toBeLessThan(rd);
    }
  });

  it('keeps off whatever it is told to avoid', () => {
    const first = camps[0];
    for (const c of planRoadCamps(w.geo, [{ x: first.x, z: first.z, r: 40 }])) expect(Math.hypot(c.x - first.x, c.z - first.z)).toBeGreaterThan(40);
  });

  it('builds a camp that fits its yard, in the cloth of its realm', () => {
    for (const c of [camps[0], camps[camps.length - 1]]) {
      let tris = 0;
      for (const p of campPieces(c)) {
        tris += p.g.attributes.position.count / 3;
        p.g.computeBoundingBox();
        const b = p.g.boundingBox!;
        expect(Math.hypot(p.x, p.z) + Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z)).toBeLessThan(ROAD_CAMPS.yard + 1.5);
        expect(b.min.y).toBeGreaterThan(-0.3);
        expect(b.max.y).toBeLessThan(3.2);
      }
      expect(tris).toBeLessThan(2500);
    }
    expect(campCloth(-1)).not.toBe(campCloth(0));
    expect(campCloth(0)).not.toBe(campCloth(2));
  });

  it('is one mesh for all of them and lights a fire at each', () => {
    const lit = newLit();
    const mesh = buildRoadCamps(w.geo, camps, lit);
    expect(mesh.geometry.attributes.position.count / 3).toBe(campsGeometry(w.geo, camps).attributes.position.count / 3);
    expect(lit.sources.length).toBe(camps.length);
    expect(lit.halos.length).toBe(camps.length);
    expect(lit.pools.length).toBe(camps.length);
    expect(lit.glow.length).toBe(camps.length * 4);
    console.log(camps.map((c) => `${c.realm} ${c.x.toFixed(0)},${c.z.toFixed(0)} road ${roadDist(c.x, c.z).toFixed(0)} turn ${c.turn.toFixed(3)}`).join(' | '), 'tris', mesh.geometry.attributes.position.count / 3, 'ms', took.toFixed(0));
  });

  it('gives each fire a thread of smoke by day and sparks by night, in two draws', () => {
    const view = new CampSmoke(w.geo, camps);
    expect(view.group.children.length).toBe(2);
    const smoke = view.smoke.geometry.attributes.position, sparks = view.sparks.geometry.attributes.position;
    expect(smoke.count).toBe(camps.length * CAMP_SMOKE.smoke);
    expect(sparks.count).toBe(camps.length * CAMP_SMOKE.sparks);
    // every mote starts at its own camp's fire
    for (const [at, per] of [[smoke, CAMP_SMOKE.smoke], [sparks, CAMP_SMOKE.sparks]] as const) {
      for (let i = 0; i < at.count; i++) {
        const c = camps[Math.floor(i / per)];
        expect(Math.hypot(at.getX(i) - c.x, at.getZ(i) - c.z)).toBeLessThan(0.6);
      }
    }
    const light = new THREE.Color(1, 1, 1);
    view.update(1, 800, 0, light, false);
    expect([view.smoke.visible, view.sparks.visible]).toEqual([true, false]);
    view.update(1, 800, 1, light, false);
    expect([view.smoke.visible, view.sparks.visible]).toEqual([false, true]);
    view.update(1, 800, 1, light, true);
    expect(view.group.visible).toBe(false);
    view.dispose();
    // and with no camps there is nothing to draw
    expect(new CampSmoke(w.geo, []).group.visible).toBe(false);
  });
});
