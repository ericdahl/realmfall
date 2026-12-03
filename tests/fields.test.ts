import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, roadDist, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { buildFields, fieldAt, fieldPoint, fields, orchards } from '../src/render/fields';
import { plantProps } from '../src/render/props';
import { groundColor } from '../src/render/terrain';

const world = () => new World(7, { headless: true, populate: false });

it('every realm farms outside its town: fenced fields on dry, gentle ground, clear of roads and each other', () => {
  const w = world();
  const all = fields(w.geo);
  expect(fields(w.geo)).toBe(all);
  for (const realm of [0, 1, 2] as const) {
    const mine = all.filter((f) => f.realm === realm);
    expect(mine.length, `realm ${realm}`).toBeGreaterThanOrEqual(2);
    // some standing, some cut, and one crop to a realm
    expect(mine.some((f) => f.cut) && mine.some((f) => !f.cut), `realm ${realm}`).toBe(true);
    expect(new Set(mine.map((f) => f.crop)).size).toBe(1);
    const town = siteById(`town${realm}`);
    for (const f of mine) {
      const far = Math.hypot(f.x - town.x, f.z - town.z);
      expect(far).toBeGreaterThan(town.flat + 20);
      expect(far).toBeLessThan(town.flat + 150);
    }
  }
  expect(new Set(all.map((f) => f.crop)).size).toBe(3);
  for (const f of all) {
    let lo = Infinity, hi = -Infinity;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
      const p = fieldPoint(f, u * f.w, v * f.d);
      const h = w.geo.height(p.x, p.z);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      expect(roadDist(p.x, p.z)).toBeGreaterThan(7);
      for (const s of SITES) expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThan(s.flat);
      // each corner belongs to this field and no other
      const q = fieldPoint(f, u * (f.w - 0.5), v * (f.d - 0.5));
      expect(fieldAt(w.geo, q.x, q.z)?.field).toBe(f);
    }
    expect(lo).toBeGreaterThan(1.5);
    expect(hi - lo).toBeLessThan(8);
    const out = fieldPoint(f, f.w + 1, 0);
    expect(fieldAt(w.geo, out.x, out.z)).toBeNull();
    for (const g of orchards()) expect(Math.hypot(g.x - f.x, g.z - f.z)).toBeGreaterThan(40);
  }
});

it('a field is the colour of its crop, and no tree, rock or bush is left standing in one', () => {
  const w = world();
  const c = new THREE.Color(), beside = new THREE.Color();
  for (const f of fields(w.geo)) {
    groundColor(w.geo, f.x, f.z, w.geo.height(f.x, f.z), 0, c);
    const p = fieldPoint(f, f.w + 12, 0);
    groundColor(w.geo, p.x, p.z, w.geo.height(p.x, p.z), 0, beside);
    if (f.crop === 'wheat') {
      // gold in a green meadow
      expect(c.r).toBeGreaterThan(c.g);
      expect(c.r - c.b).toBeGreaterThan(0.25);
      expect(beside.g).toBeGreaterThan(beside.r);
    }
    if (f.crop === 'flax' && !f.cut) expect(c.g).toBeGreaterThan(c.r);
  }
  const planted = plantProps(w.geo);
  for (const t of planted) expect(fieldAt(w.geo, t.x, t.z), `${t.kind} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBeNull();
  // clearing the fields moved nothing else: every other tree, rock and bush is where it would be with no farms at all
  // (poplar rows aside, which are planted last and make up for any tree a field refused)
  const spot = (t: { kind: string; x: number; z: number }) => `${t.kind}:${t.x.toFixed(2)}:${t.z.toFixed(2)}`;
  const wild = plantProps(w.geo, false).filter((t) => !t.kind.startsWith('poplar'));
  const kept = wild.filter((t) => !fieldAt(w.geo, t.x, t.z));
  expect(wild.length - kept.length).toBeGreaterThan(5);
  expect(planted.filter((t) => !t.kind.startsWith('poplar')).map(spot)).toEqual(kept.map(spot));
});

it('fences, stooks and scarecrows are built as one mesh that stands on the ground', () => {
  const w = world();
  const mesh = buildFields(w.geo);
  const pos = mesh.geometry.getAttribute('position');
  expect(mesh.geometry.getAttribute('color').count).toBe(pos.count);
  expect(pos.count / 3).toBeGreaterThan(3000);
  expect(pos.count / 3).toBeLessThan(60000);
  mesh.geometry.computeBoundingBox();
  const b = mesh.geometry.boundingBox!;
  // nothing floats: the tallest thing is a scarecrow, a little over a man's height above the highest field
  const top = Math.max(...fields(w.geo).map((f) => w.geo.height(f.x, f.z)));
  expect(b.max.y).toBeLessThan(top + 8);
  let under = 0;
  for (let i = 0; i < pos.count; i += 7) if (pos.getY(i) < w.geo.height(pos.getX(i), pos.getZ(i)) - 1.2) under++;
  expect(under).toBe(0);
});
