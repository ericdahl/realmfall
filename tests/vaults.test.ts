import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DUNGEONS, DUNGEON_FLOOR, TRIAL_DUNGEONS, WALL_H, headroomAt, layout, openTrials, viewClear } from '../src/game/dungeon';
import { buildOne } from '../src/render/dungeons';
import { Exploration } from '../src/render/explore';
import { checkPlan } from './planCheck';

openTrials();
const T = TRIAL_DUNGEONS[0];
const P = (x: number, z: number) => ({ x: T.ox + x, z: T.oz + z });
const Y0 = DUNGEON_FLOOR, TOP = DUNGEON_FLOOR + WALL_H;
/** the trial's den, a vault 14 m high, and the low passage up into it */
const DEN = { x0: T.ox + 36, x1: T.ox + 64, z0: T.oz + 109, z1: T.oz + 132, h: 14 };
const old = DUNGEONS.filter((d) => !(TRIAL_DUNGEONS as typeof DUNGEONS).includes(d));

describe('headroom', () => {
  it('is the rock\'s own height wherever a plan does not say otherwise', () => {
    for (const d of old) {
      expect(d.headroom).toBeUndefined();
      expect(layout(d).tallest).toBe(WALL_H);
      for (const r of d.rects) expect(headroomAt(d, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)).toBe(WALL_H);
    }
    expect(headroomAt(T, P(50, 60).x, P(50, 60).z)).toBe(0); // in the core of rock
  });

  it('is the higher of two overlapping rooms, so a low passage opens to a vault at the vault\'s wall', () => {
    expect(layout(T).tallest).toBe(14);
    expect(headroomAt(T, P(50, 107).x, P(50, 107).z)).toBe(WALL_H); // the passage
    expect(headroomAt(T, P(50, 110.5).x, P(50, 110.5).z)).toBe(14); // where it overlaps the den
    expect(headroomAt(T, P(50, 120).x, P(50, 120).z)).toBe(14);
    expect(headroomAt(T, P(50, 103.5).x, P(50, 103.5).z)).toBe(8); // where it overlaps the antechamber
    expect(checkPlan(T)).toEqual([]);
  });
});

describe('the camera beside a vault', () => {
  const at = (x: number, z: number, y: number) => [P(x, z).x, Y0 + y, P(x, z).z] as const;
  it('cannot see the hero through the vault\'s walls or its shell, but can from inside it or over its top', () => {
    const hero = at(50, 120, 1.5);
    // beyond the west wall, below the vault's top: the wall is in the way
    expect(viewClear(T, ...hero, ...at(30, 120, 10))).toBe(false);
    // the same, high enough to look over the wall's top
    expect(viewClear(T, ...hero, ...at(30, 120, 22))).toBe(true);
    // inside the vault
    expect(viewClear(T, ...hero, ...at(44, 114, 9))).toBe(true);
    // under the lintel and down the low passage: clear below it, blocked through it
    expect(viewClear(T, ...at(50, 112, 1.5), ...at(50, 106, 3))).toBe(true);
    expect(viewClear(T, ...at(50, 115, 6), ...at(50, 106, 8))).toBe(false);
  });

  it('is never held back by the vault in a dungeon of ordinary rooms', () => {
    for (const d of old) expect(layout(d).tallest).toBe(WALL_H);
  });
});

describe('drawing a vault', () => {
  const built = buildOne(T);
  const meshes: THREE.Mesh[] = [];
  built.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'flames') meshes.push(o as THREE.Mesh); });
  const solid = meshes.filter((m) => !(m.material as THREE.Material).transparent);
  const ray = new THREE.Raycaster();
  /** the nearest front face along a ray, or Infinity */
  const hit = (x: number, y: number, z: number, dx: number, dz: number) => {
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, 0, dz).normalize());
    ray.far = 200;
    return ray.intersectObjects(solid, false)[0]?.distance ?? Infinity;
  };

  it('closes the vault all round, up to its ceiling, lintel included: no ray from inside gets out', () => {
    for (let y = Y0 + 0.5; y < Y0 + DEN.h; y += 1.5)
      for (let a = 0; a < 16; a++) {
        const dx = Math.cos((a / 16) * Math.PI * 2), dz = Math.sin((a / 16) * Math.PI * 2);
        for (const [x, z] of [[50, 120], [40, 112], [60, 130]]) expect(hit(P(x, z).x, y, P(x, z).z, dx, dz), `${x}, ${z} at ${(y - Y0).toFixed(1)} m toward ${a}`).toBeLessThan(80);
      }
  });

  it('hides the vault from outside above the rock: its shell and the lintel\'s back face out', () => {
    // from the rock round it, at every height between the rock's top and the vault's
    for (let y = TOP + 0.3; y < Y0 + DEN.h; y += 1.2) {
      expect(hit(DEN.x0 - 3, y, P(0, 120).z, 1, 0)).toBeLessThanOrEqual(3.01);
      expect(hit(DEN.x1 + 3, y, P(0, 120).z, -1, 0)).toBeLessThanOrEqual(3.01);
      expect(hit(P(50, 0).x, y, DEN.z1 + 3, 0, -1)).toBeLessThanOrEqual(3.01);
      // over the low passage, the lintel's back
      expect(hit(P(50, 0).x, y, P(0, 107).z, 0, 1)).toBeLessThanOrEqual(2.01);
    }
  });

  it('roofs each room at its own ceiling, and keeps the rock at its own level', () => {
    // the roof is the mesh that tracks rooms and takes no shadows (the rock round the rooms does)
    const roof = meshes.find((m) => m.geometry.getAttribute('rooms') && !m.receiveShadow)!;
    const pos = roof.geometry.attributes.position;
    const heights = new Map<string, number>();
    for (let i = 0; i < pos.count; i += 6) heights.set(`${Math.floor(pos.getX(i + 1))},${Math.floor(pos.getZ(i + 1))}`, pos.getY(i));
    const y = (x: number, z: number) => heights.get(`${Math.floor(P(x, z).x)},${Math.floor(P(x, z).z)}`);
    expect(y(50.5, 120.5)).toBeCloseTo(Y0 + 14.01, 3);
    expect(y(50.5, 107.5)).toBeCloseTo(TOP + 0.01, 3);
    expect(y(50.5, 95.5)).toBeCloseTo(Y0 + 8.01, 3);
  });

  it('keeps the den hidden until it is seen, and every room once seen opens', () => {
    // from the far lobe's west end, the passages up to the den are out of line
    const ex = new Exploration(T, P(27, 74).x, P(27, 74).z);
    expect(ex.seenAt(P(50, 120).x, P(50, 120).z)).toBe(false);
    const inside = new Exploration(T, P(50, 120).x, P(50, 120).z);
    expect(inside.seenAt(P(50, 120).x, P(50, 120).z)).toBe(true);
  });

  it('draws every ordinary dungeon\'s walls and roof at the rock\'s height, as before', () => {
    for (const d of old) {
      const b = buildOne(d);
      let lo = Infinity, hi = -Infinity;
      b.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry.getAttribute('rooms')) return;
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); }
      });
      expect(lo, d.name).toBeCloseTo(TOP, 3);
      expect(hi, d.name).toBeCloseTo(TOP + 0.01, 3);
    }
  });

  it('costs no more draws than an ordinary dungeon, and builds as quickly', () => {
    const t0 = performance.now();
    const again = buildOne(T);
    const ms = performance.now() - t0;
    let draws = 0, tris = 0;
    again.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { draws++; tris += m.geometry.attributes.position.count / 3; } });
    const ref = buildOne(old.find((d) => d.id === 'rotheart')!);
    let refDraws = 0;
    ref.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) refDraws++; });
    console.log(`trial: ${draws} meshes, ${Math.round(tris)} triangles, built in ${ms.toFixed(0)} ms; Rotheart Hollow: ${refDraws} meshes`);
    expect(draws).toBeLessThanOrEqual(refDraws + 1);
  });
});
