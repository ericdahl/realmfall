import * as THREE from 'three';
import { expect, it } from 'vitest';
import { REALM_DEFS, SITES, WATER_Y, roadDist, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { fieldAt } from '../src/render/fields';
import { Grass } from '../src/render/grass';
import { Clearings } from '../src/render/lairs';
import { LANE, Lanes, PLOT, TOWN_REACH, alongLane, doorstep, fromHouse, houseEnds, inPlot, laneThings, laneWear, planLanes, planPlots, plotThings, toLane, trodden } from '../src/render/lanes';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true });
const lanes = planLanes(w.houses), plots = planPlots(w.geo, w.houses);
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** Where a point is in a house's own frame. */
const local = (h: { x: number; z: number; rot: number }, x: number, z: number) => {
  const dx = x - h.x, dz = z - h.z, cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  return { u: dx * cs + dz * sn, v: -dx * sn + dz * cs };
};
/** The ground a house covers, eaves, porch and all. */
const under = (h: (typeof w.houses)[number], x: number, z: number, margin = 0) => {
  const { u, v } = local(h, x, z);
  return Math.abs(u) < h.w / 2 + margin && Math.abs(v) < (h.d + (h.realm === 2 ? 3 : 0)) / 2 + margin;
};

it('a path runs from every door to the paving of its own square, the same way every time', () => {
  expect(lanes).toHaveLength(w.houses.length);
  expect(planLanes(w.houses)).toEqual(lanes);
  lanes.forEach((l, i) => {
    const h = w.houses[i], town = siteById(`town${h.realm}`), door = doorstep(h, i), name = `house ${i}`;
    expect(l.house).toBe(i);
    expect(l.realm).toBe(h.realm);
    // the door is on the front of the house, facing the square
    const d = local(h, door.x, door.z);
    expect(d.v, name).toBeGreaterThan(2.5);
    expect(Math.abs(d.u), name).toBeLessThan(h.w / 2 - 0.5);
    expect(Math.hypot(door.x - town.x, door.z - town.z), name).toBeLessThan(Math.hypot(h.x - town.x, h.z - town.z));
    expect(l.pts[0]).toEqual(door);
    const end = l.pts[l.pts.length - 1];
    expect(Math.hypot(end.x - town.x, end.z - town.z), name).toBeCloseTo(LANE.meet, 6);
    // it is a walk, not a hike, in short even steps, and never doubles back on itself
    expect(l.length, name).toBeGreaterThan(2);
    expect(l.length, name).toBeLessThan(26);
    expect(l.length, name).toBeLessThan(Math.hypot(end.x - door.x, end.z - door.z) * 1.25);
    for (let k = 1; k < l.pts.length; k++) {
      const a = l.pts[k - 1], b = l.pts[k];
      expect(Math.hypot(b.x - a.x, b.z - a.z), name).toBeLessThan(1.2);
      expect(Math.hypot(b.x - town.x, b.z - town.z), name).toBeLessThan(Math.hypot(a.x - town.x, a.z - town.z) + 0.05);
      // nor through anybody's house
      w.houses.forEach((o, j) => { if (j !== i || k > 2) expect(under(o, b.x, b.z, j === i ? -0.2 : 0.8), `${name} past ${j}`).toBe(false); });
    }
  });
});

it('a path is worn along its middle, wider by the door, and not at all a few steps to the side', () => {
  for (const l of lanes) {
    for (let along = 0.5; along < l.length; along += 1.7) {
      const p = alongLane(l, along);
      expect(Math.hypot(p.hx, p.hz)).toBeCloseTo(1, 6);
      const hit = toLane(l, p.x, p.z)!;
      expect(hit.d).toBeLessThan(1e-6);
      expect(hit.along).toBeCloseTo(along, 4);
      expect(laneWear(l, p.x, p.z), `house ${l.house} at ${along}`).toBe(1);
      for (const side of [-1, 1]) {
        expect(laneWear(l, p.x - p.hz * side * 0.3, p.z + p.hx * side * 0.3)).toBeGreaterThan(0.25);
        expect(laneWear(l, p.x - p.hz * side * 2.4, p.z + p.hx * side * 2.4)).toBe(0);
      }
    }
    // the doorstep is trampled wider than the path
    const step = alongLane(l, 0.4), on = alongLane(l, Math.min(l.length - 0.2, 4));
    const wide = (p: typeof step) => { let n = 0; for (let s = -2; s <= 2; s += 0.1) if (laneWear(l, p.x - p.hz * s, p.z + p.hx * s) > 0.5) n++; return n; };
    if (l.length > 5) expect(wide(step), `house ${l.house}`).toBeGreaterThan(wide(on));
  }
});

it('most houses keep a garden behind them, on level ground that is nobody else\'s', () => {
  expect(planPlots(w.geo, w.houses)).toEqual(plots);
  expect(plots.length).toBeGreaterThan(w.houses.length * 0.45);
  expect(plots.length).toBeLessThan(w.houses.length);
  for (const realm of REALM_DEFS) expect(plots.filter((p) => p.realm === realm.id).length, realm.name).toBeGreaterThanOrEqual(3);
  expect(new Set(plots.map((p) => p.house)).size).toBe(plots.length);
  for (const p of plots) {
    const h = w.houses[p.house], town = siteById(`town${h.realm}`), name = `house ${p.house}`;
    expect(p.realm).toBe(h.realm);
    expect(p.rot).toBe(h.rot);
    // behind the house, a step from its back wall, further from the square than it is
    const c = local(h, p.x, p.z);
    expect(c.v + p.d / 2, name).toBeCloseTo(-houseEnds(h).back - PLOT.gap, 6);
    expect(houseEnds(h).back, name).toBeGreaterThanOrEqual(Math.min(h.w, h.d) / 2);
    expect(houseEnds(h).back, name).toBeLessThan(h.d / 2 + 2.5);
    expect(Math.abs(c.u), name).toBeLessThan(1.01);
    expect(Math.hypot(p.x - town.x, p.z - town.z), name).toBeGreaterThan(Math.hypot(h.x - town.x, h.z - town.z));
    let lo = Infinity, hi = -Infinity;
    for (let su = -1; su <= 1; su += 0.5) for (let sv = -1; sv <= 1; sv += 0.5) {
      const q = fromHouse(p, su * (p.w / 2 + PLOT.edge), sv * (p.d / 2 + PLOT.edge)), y = groundY(w.geo, q.x, q.z);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      expect(roadDist(q.x, q.z), name).toBeGreaterThan(4);
      expect(fieldAt(w.geo, q.x, q.z), name).toBeNull();
      expect(Math.hypot(q.x - town.x, q.z - town.z), name).toBeLessThan(TOWN_REACH);
      for (const o of w.houses) expect(under(o, q.x, q.z, 1), name).toBe(false);
      for (const o of plots) if (o !== p) expect(inPlot(o, q.x, q.z), name).toBeLessThan(-1);
      for (const l of lanes) expect(laneWear(l, q.x, q.z), name).toBe(0);
    }
    expect(lo, name).toBeGreaterThan(WATER_Y + 1.5);
    expect(hi - lo, name).toBeLessThan(0.4);
    expect(inPlot(p, p.x, p.z)).toBeCloseTo(Math.min(p.w, p.d) / 2, 6);
  }
});

it('no long grass grows on a path or in a bed, and the meadow beside them is left alone', () => {
  const bare = trodden(lanes, plots);
  const grass = new Grass(w.geo, w.entrances, new Clearings(w.camps, [], bare)) as unknown as { built(x: number, z: number): boolean };
  const wild = new Grass(w.geo, w.entrances, new Clearings(w.camps)) as unknown as { built(x: number, z: number): boolean };
  let onPath = 0;
  for (const l of lanes) {
    const town = siteById(`town${l.realm}`);
    for (let along = 0.5; along < l.length; along += 0.9) {
      const p = alongLane(l, along);
      expect(bare(p.x, p.z)).toBe(true);
      expect(grass.built(p.x, p.z)).toBe(true);
      // beyond the ground a town keeps clear anyway, it is the path that does it
      if (Math.hypot(p.x - town.x, p.z - town.z) > 27) { onPath++; expect(wild.built(p.x, p.z)).toBe(false); }
      const beside = { x: p.x - p.hz * 3.2, z: p.z + p.hx * 3.2 };
      if (!w.houses.some((h) => under(h, beside.x, beside.z, 1)) && !lanes.some((o) => laneWear(o, beside.x, beside.z) > 0)) expect(bare(beside.x, beside.z)).toBe(false);
    }
  }
  expect(onPath).toBeGreaterThan(20);
  for (const p of plots) {
    for (const [su, sv] of [[0, 0], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9], [-0.9, -0.9]]) {
      const q = fromHouse(p, su * p.w / 2, sv * p.d / 2);
      expect(grass.built(q.x, q.z)).toBe(true);
      expect(wild.built(q.x, q.z)).toBe(false);
    }
    const past = fromHouse(p, 0, -p.d / 2 - 2);
    expect(bare(past.x, past.z)).toBe(false);
  }
  // and nothing anywhere else in the world
  expect(bare(0, 0)).toBe(false);
  for (const s of SITES) if (s.kind !== 'town') expect(bare(s.x + 30, s.z)).toBe(false);
});

it('each realm sets its paths and beds out its own way, on the ground', () => {
  for (const l of lanes) {
    const town = siteById(`town${l.realm}`), parts = laneThings(w.geo, l), name = `house ${l.house}`;
    for (const g of parts) {
      g.computeBoundingBox();
      const b = g.boundingBox!, mid = b.getCenter(new THREE.Vector3());
      // on the path, lying flat, clear of the paving
      expect(toLane(l, mid.x, mid.z)!.d, name).toBeLessThan(0.45);
      expect(b.max.y - b.min.y, name).toBeLessThan(0.2);
      expect(Math.abs(b.min.y - groundY(w.geo, mid.x, mid.z)), name).toBeLessThan(0.12);
      expect(Math.hypot(mid.x - town.x, mid.z - town.z), name).toBeGreaterThan(LANE.meet + 1.5);
    }
    // doorstones in Valmora, stepping stones all the way in Eldwyn, boards by the door in Hroth
    if (l.realm === 0) expect(parts.length, name).toBeLessThanOrEqual(3);
    if (l.realm === 1 && l.length > 6) expect(parts.length, name).toBeGreaterThan(l.length * 0.6);
    if (l.realm === 2 && l.length > 6) expect(parts.length, name).toBeGreaterThan(8);
  }
  for (const p of plots) {
    const parts = plotThings(w.geo, p), name = `garden ${p.house}`, y = groundY(w.geo, p.x, p.z);
    let tris = 0, tall = 0;
    for (const g of parts) {
      tris += triangles(g);
      g.computeBoundingBox();
      const b = g.boundingBox!, mid = b.getCenter(new THREE.Vector3());
      expect(inPlot(p, mid.x, mid.z), name).toBeGreaterThan(-2.2);
      expect(b.min.y, name).toBeGreaterThan(y - 0.6);
      expect(b.min.y, name).toBeLessThan(y + 2.1);
      tall = Math.max(tall, b.max.y - y);
      for (const attr of ['position', 'normal', 'color']) expect(g.attributes[attr], name).toBeDefined();
      expect(g.index, name).toBeNull();
    }
    expect(tall, name).toBeGreaterThan(0.3);
    expect(tall, name).toBeLessThan(2.6);
    expect(tris, name).toBeGreaterThan(600);
    expect(tris, name).toBeLessThan(4200);
  }
});

it('the whole of it is two meshes a town, at a bounded cost, and the gardens drop out far off', () => {
  const all = new Lanes(w.geo, lanes, plots);
  expect(all.group.children.map((m) => m.name).sort()).toEqual(['town gardens', 'town gardens', 'town gardens', 'town paths', 'town paths', 'town paths']);
  expect(all.things).toHaveLength(3);
  let total = 0;
  for (const m of all.group.children as THREE.Mesh[]) {
    const tris = triangles(m.geometry);
    total += tris;
    expect(tris, m.name).toBeGreaterThan(800);
    // every face of it looks up
    const nrm = m.geometry.attributes.normal;
    expect(nrm.count, m.name).toBe(m.geometry.attributes.position.count);
    if (m.name === 'town paths') for (let i = 0; i < nrm.count; i += 7) expect(nrm.getY(i), m.name).toBeGreaterThan(0.9);
    expect(tris, m.name).toBeLessThan(m.name === 'town paths' ? 9000 : 19000);
    m.geometry.computeBoundingSphere();
    const s = m.geometry.boundingSphere!, town = SITES.filter((t) => t.kind === 'town').find((t) => Math.hypot(t.x - s.center.x, t.z - s.center.z) < TOWN_REACH);
    expect(town, m.name).toBeDefined();
    expect(s.radius, m.name).toBeLessThan(TOWN_REACH + 4);
    if (m.name === 'town paths') {
      // paint, not ground: see-through at its edges, drawn before whatever stands on it
      const mat = m.material as THREE.MeshLambertMaterial, c = m.geometry.attributes.color;
      expect(mat.transparent && !mat.depthWrite && mat.vertexColors).toBe(true);
      expect(c.itemSize).toBe(4);
      let soft = 0, hard = 0;
      for (let i = 0; i < c.count; i++) { const a = c.getW(i); if (a > 0.9) hard++; else if (a < 0.3) soft++; }
      expect(soft).toBeGreaterThan(100);
      expect(hard).toBeGreaterThan(100);
    }
  }
  expect(total).toBeLessThan(62000);
  const t = all.things[0];
  all.update(t.x + 50, t.z);
  expect(t.mesh.visible).toBe(true);
  expect(all.things[1].mesh.visible).toBe(false);
  all.update(t.x + 400, t.z);
  expect(t.mesh.visible).toBe(false);
});
