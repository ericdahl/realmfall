import * as THREE from 'three';
import { expect, it } from 'vitest';
import { REALM_DEFS, SITES, WATER_Y, roadDist, sectorOf, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { FARM, Farms, MILL, SHAFT_TILT, WINDWARD, farmParts, fromFarm, millFoot, planFarms, sailTurn } from '../src/render/farms';
import { fieldAt, fields } from '../src/render/fields';
import { Grass } from '../src/render/grass';
import { Clearings } from '../src/render/lairs';
import { newLit } from '../src/render/nightLights';
import { YARD_TREES, plantProps } from '../src/render/props';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true });
const avoid = [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 10 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 16 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 16 }))];
const farms = planFarms(w.geo, avoid);
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('each realm has one farm, beside its own fields, and the same one every time', () => {
  expect(farms.map((f) => f.realm)).toEqual([0, 1, 2]);
  expect(planFarms(w.geo, avoid)).toEqual(farms);
  for (const f of farms) {
    const name = REALM_DEFS[f.realm].name, town = siteById(`town${f.realm}`);
    expect(sectorOf(f.x, f.z), name).toBe(f.realm);
    // within a short walk of a field of its own realm, and of its town
    const near = Math.min(...fields(w.geo).filter((o) => o.realm === f.realm).map((o) => Math.hypot(o.x - f.x, o.z - f.z)));
    expect(near, name).toBeLessThan(90);
    expect(Math.hypot(f.x - town.x, f.z - town.z), name).toBeLessThan(300);
    // every mill looks into the wind the meadows lean from
    expect(f.face).toBe(WINDWARD);
    const ahead = fromFarm(f, 10, 0);
    expect((ahead.x - f.x) * -0.8716 + (ahead.z - f.z) * -0.4903, name).toBeCloseTo(-10, 2);
  }
});

it('a farm stands on dry, gentle ground, clear of fields, roads, towns and whatever else is there', () => {
  for (const f of farms) {
    const name = REALM_DEFS[f.realm].name;
    expect(roadDist(f.x, f.z), name).toBeGreaterThan(FARM.yard + 6);
    for (const s of SITES) expect(Math.hypot(f.x - s.x, f.z - s.z), `${name} and ${s.name}`).toBeGreaterThan(s.flat + FARM.yard + 8);
    for (const a of avoid) expect(Math.hypot(f.x - a.x, f.z - a.z), name).toBeGreaterThanOrEqual(FARM.yard + a.r);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 48; k++) {
      const a = (k / 16) * Math.PI * 2, d = ((k % 3) + 1) * (FARM.yard / 3), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, h = w.geo.height(x, z);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      expect(fieldAt(w.geo, x, z), name).toBeNull();
    }
    expect(lo, name).toBeGreaterThan(WATER_Y + 2);
    expect(hi - lo, name).toBeLessThan(3.6);
  }
});

it('the sails turn, always the same way, and clear the ground and the mill', () => {
  for (let realm = 0; realm < 3; realm++) {
    for (let t = 0; t < 400; t += 0.7) expect(sailTurn(t + 0.7, realm) - sailTurn(t, realm), `realm ${realm} at ${t}`).toBeGreaterThan(0.1);
    // about a turn every dozen seconds
    const turns = (sailTurn(600, realm) - sailTurn(0, realm)) / (Math.PI * 2);
    expect(turns).toBeGreaterThan(30);
    expect(turns).toBeLessThan(60);
  }
  const all = new Farms(w.geo, newLit(), farms);
  expect(all.sails).toHaveLength(3);
  all.sails.forEach((sail, i) => {
    const f = farms[i], m = MILL[f.realm], hub = fromFarm(f, m.hub.x, 0);
    expect(sail.position.x).toBeCloseTo(hub.x, 6);
    expect(sail.position.z).toBeCloseTo(hub.z, 6);
    expect(sail.position.y).toBeCloseTo(millFoot(w.geo, f) + m.hub.y, 6);
    // the tip of a sail at the bottom of its turn passes over a tall man's head, out in front of the mill's foot
    const low = fromFarm(f, m.hub.x + Math.sin(SHAFT_TILT) * m.reach, 0);
    expect(sail.position.y - Math.cos(SHAFT_TILT) * (m.reach + 0.2) - groundY(w.geo, low.x, low.z), REALM_DEFS[f.realm].name).toBeGreaterThan(1.9);
    // its axis looks the way the farm does, tipped up a little
    sail.updateMatrixWorld(true);
    const axis = new THREE.Vector3(0, 0, 1).transformDirection(sail.matrixWorld);
    expect(axis.x).toBeCloseTo(Math.cos(f.face) * Math.cos(SHAFT_TILT), 5);
    expect(axis.z).toBeCloseTo(Math.sin(f.face) * Math.cos(SHAFT_TILT), 5);
    expect(axis.y).toBeCloseTo(Math.sin(SHAFT_TILT), 5);
    // and the whole sweep stays in its own yard
    sail.geometry.computeBoundingSphere();
    expect(sail.geometry.boundingSphere!.radius).toBeLessThan(m.reach + 3);
  });
  const before = all.sails.map((sail) => sail.rotation.z);
  all.update(5);
  all.sails.forEach((sail, i) => {
    expect(sail.rotation.z).not.toBe(before[i]);
    expect(sail.rotation.z).toBeCloseTo(sailTurn(5, farms[i].realm), 9);
  });
});

it('every farm is built on the ground in its own yard, at a bounded cost, with a light at its door', () => {
  const lit = newLit(), all = new Farms(w.geo, lit, farms);
  expect(lit.halos).toHaveLength(3);
  expect(lit.pools).toHaveLength(3);
  expect(lit.sources).toHaveLength(3);
  // three windows a mill and the lantern
  expect(lit.glow).toHaveLength(12);
  expect(all.group.children).toHaveLength(3);
  let total = 0;
  farms.forEach((f, i) => {
    const name = REALM_DEFS[f.realm].name, parts = farmParts(w.geo, f), foot = millFoot(w.geo, f);
    let tris = triangles(all.sails[i].geometry);
    for (const [bin, list] of Object.entries(parts.bins)) for (const g of list) {
      tris += triangles(g);
      g.computeBoundingBox();
      const b = g.boundingBox!, mid = b.getCenter(new THREE.Vector3()), where = `${name} ${bin}`;
      expect(Math.hypot(mid.x - f.x, mid.z - f.z), where).toBeLessThan(FARM.yard + 1);
      expect(b.max.y - foot, where).toBeLessThan(13);
      expect(b.max.y - groundY(w.geo, mid.x, mid.z), where).toBeGreaterThan(-0.05);
    }
    // the stonework goes down past the lowest ground under the mill, so no corner of it hangs in the air
    const lowest = Math.min(...parts.bins.stone.map((g) => g.boundingBox!.min.y));
    let ground = Infinity;
    for (let k = 0; k < 16; k++) { const p = fromFarm(f, Math.cos(k) * 3.6, Math.sin(k) * 3.6); ground = Math.min(ground, groundY(w.geo, p.x, p.z)); }
    expect(lowest, name).toBeLessThan(ground);
    const names = all.group.children[i].children.map((m) => m.name);
    expect(names).toContain('sails');
    expect(names).toContain('farm yard');
    expect(names).toContain('farm boards');
    expect(tris, name).toBeGreaterThan(1500);
    expect(tris, name).toBeLessThan(9000);
    total += tris;
  });
  expect(total).toBeLessThan(24000);
});

it('trees stand back from a yard, every other tree stands where it stood, and no grass grows through it', () => {
  const yards = farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard }));
  const before = plantProps(w.geo, true, w.entrances, new Clearings(w.camps)), after = plantProps(w.geo, true, w.entrances, new Clearings(w.camps, yards));
  const inYard = (t: { x: number; z: number }) => yards.some((y) => Math.hypot(t.x - y.x, t.z - y.z) < y.r + YARD_TREES);
  expect(after.some(inYard)).toBe(false);
  const kept = before.filter((t) => !inYard(t));
  expect(after).toHaveLength(kept.length);
  expect(after.map((t) => `${t.kind} ${t.x} ${t.z}`)).toEqual(kept.map((t) => `${t.kind} ${t.x} ${t.z}`));
  const grass = new Grass(w.geo, w.entrances, new Clearings(w.camps, yards)) as unknown as { built(x: number, z: number): boolean };
  for (const y of yards) {
    expect(grass.built(y.x, y.z)).toBe(true);
    expect(grass.built(y.x + y.r - 3, y.z)).toBe(true);
    expect(grass.built(y.x + y.r + 4, y.z)).toBe(false);
  }
});
