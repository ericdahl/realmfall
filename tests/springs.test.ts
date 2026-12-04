import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, WATER_Y, roadDist, sectorOf } from '../src/game/geo';
import { SPRINGS, planSprings } from '../src/game/springs';
import { World } from '../src/game/world';
import { woodAt } from '../src/game/woods';
import { Grass } from '../src/render/grass';
import { SPRING_REACH, STEAM, Springs, springGround } from '../src/render/springs';
import { groundColor, groundY } from '../src/render/terrain';

const world = (populate = false) => new World(7, { headless: true, populate });

it("Hroth's hot springs rise on level, open ground, clear of roads, places and each other, the same every time", () => {
  for (const populate of [false, true]) {
    const w = world(populate), springs = w.geo.springs;
    expect(springs.length).toBeGreaterThanOrEqual(6);
    expect(springs.length).toBeLessThanOrEqual(SPRINGS.most);
    for (const s of springs) {
      expect(sectorOf(s.x, s.z)).toBe(2);
      expect(s.r).toBeGreaterThanOrEqual(2.5); expect(s.r).toBeLessThanOrEqual(4);
      const h = w.geo.height(s.x, s.z);
      expect(h).toBeGreaterThanOrEqual(WATER_Y + 1.5); expect(h).toBeLessThanOrEqual(SPRINGS.top);
      for (let j = 0; j < 8; j++) expect(Math.abs(w.geo.height(s.x + Math.cos(j * Math.PI / 4) * SPRINGS.flat, s.z + Math.sin(j * Math.PI / 4) * SPRINGS.flat) - h)).toBeLessThanOrEqual(SPRINGS.level);
      expect(woodAt(w.geo, s.x, s.z)).toBeLessThan(SPRINGS.wood);
      expect(roadDist(s.x, s.z)).toBeGreaterThanOrEqual(SPRINGS.clear);
      for (const site of SITES) expect(Math.hypot(s.x - site.x, s.z - site.z)).toBeGreaterThanOrEqual(site.flat + SPRINGS.clear);
      for (const c of w.camps) expect(Math.hypot(s.x - c.x, s.z - c.z)).toBeGreaterThanOrEqual(SPRINGS.off);
      for (const e of w.entrances) expect(Math.hypot(s.x - e.x, s.z - e.z)).toBeGreaterThanOrEqual(SPRINGS.off);
      for (const o of springs) if (o !== s) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThanOrEqual(SPRINGS.apart);
      // what is planned after them keeps off them
      for (const f of w.farms) expect(Math.hypot(s.x - f.x, s.z - f.z)).toBeGreaterThan(24);
      for (const r of w.landmarks) expect(Math.hypot(s.x - r.x, s.z - r.z)).toBeGreaterThan(24);
    }
    // no dice of its own: the same land and the same things to keep off give the same springs
    expect(world(populate).geo.springs).toEqual(springs);
    expect(planSprings(w.geo, [...w.camps.map(c => ({ ...c, r: 10 })), ...w.entrances.map(e => ({ ...e, r: 16 })), ...w.geo.jetties])).toEqual(springs);
  }
});

it('round a spring the snow has melted back, and nothing grows in the pool', () => {
  const w = world(), surf = new Float32Array(6), c = new THREE.Color();
  const g = new Grass(w.geo);
  for (const s of w.geo.springs) {
    for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6;
      for (const d of [0, s.r * 0.5, s.r + 0.5, s.r + 1.5]) {
        const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
        groundColor(w.geo, x, z, w.geo.height(x, z), 0, c, surf);
        expect(surf[4]).toBe(0);
      }
    }
    g.update(s.x, s.z);
    let near = 0;
    g.group.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh || mesh.name === 'clump' || mesh.name === 'dot') return;
      const m = new THREE.Matrix4(), p = new THREE.Vector3();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        expect(d).toBeGreaterThanOrEqual(s.r * 1.25 - 0.01);
        if (d < s.r + SPRINGS.melt) near++;
      }
    });
    // the warm ground round it is thick with grass
    expect(near).toBeGreaterThan(40);
  }
});

it("a spring's ground: a level pool inside a lip, lying on the land and fading out at its edge; steam over every one", () => {
  const w = world();
  for (const s of w.geo.springs) {
    const g = springGround(w.geo, s), p = g.attributes.position, col = g.attributes.color;
    expect(col.itemSize).toBe(4);
    const level = g.userData.level as number;
    let solid = 0, clear = 0;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i) - s.x, p.getZ(i) - s.z);
      expect(d).toBeLessThanOrEqual(s.r * SPRING_REACH);
      // the water is one height, and none of it is under the ground
      if (d < s.r * 0.7) { expect(p.getY(i)).toBeCloseTo(level, 4); expect(level).toBeGreaterThan(groundY(w.geo, p.getX(i), p.getZ(i))); }
      else if (d > s.r * 1.3) { const up = p.getY(i) - groundY(w.geo, p.getX(i), p.getZ(i)); expect(up).toBeGreaterThan(0.03); expect(up).toBeLessThan(0.055); }
      if (col.getW(i) === 1) solid++;
      if (col.getW(i) === 0) { clear++; expect(d).toBeGreaterThan(s.r * 2); }
    }
    expect(solid).toBeGreaterThan(100);
    expect(clear).toBe(20);
  }
  const all = new Springs(w.geo);
  expect(all.group.children.length).toBe(2);
  expect((all.steam!.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(w.geo.springs.length * STEAM.puffs);
  all.update(1, new THREE.Color(1, 1, 1), 0, false);
  expect(all.group.visible).toBe(false);
  all.update(1, new THREE.Color(1, 1, 1), 1);
  expect(all.group.visible).toBe(true);
  // a land without springs draws nothing
  expect(new Springs(w.geo, []).group.children.length).toBe(0);
});
