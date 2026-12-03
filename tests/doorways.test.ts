import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Theme } from '../src/game/dungeon';
import { World } from '../src/game/world';
import { MOUND, PASSAGE, buildDoorways, doorClears, doorFrame, doorPaved, moundHeight } from '../src/render/doorways';
import { THEMES } from '../src/render/dungeons';
import { Grass } from '../src/render/grass';
import { plantProps } from '../src/render/props';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true, populate: false });
const doors = w.entrances.map((e) => ({ x: e.x, z: e.z, facing: e.facing, theme: e.dungeon.theme }));
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('every dungeon has a door built of its own stuff, and none costs much to draw', () => {
  const built = buildDoorways(w.geo, doors, THEMES);
  const meshes = built.group.children as THREE.Mesh[];
  expect(new Set(doors.map((d) => d.theme))).toEqual(new Set<Theme>(['crypt', 'grove', 'ice', 'cinder']));
  for (const theme of ['crypt', 'grove', 'ice', 'cinder'] as Theme[]) {
    const mine = meshes.filter((m) => m.userData.theme === theme);
    const count = doors.filter((d) => d.theme === theme).length;
    // stone, earth, what glows and the fires, for each door of the kind
    expect(mine.map((m) => m.name).sort(), theme).toEqual(Array(count).fill(['door earth', 'door fire', 'door glow', 'door stone']).flat().sort());
    const cost = mine.reduce((n, m) => n + triangles(m.geometry), 0) / count;
    expect(cost, theme).toBeGreaterThan(2000);
    expect(cost, theme).toBeLessThan(11000);
    for (const m of mine) {
      expect(m.geometry.attributes.color, m.name).toBeDefined();
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 11) expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
    }
  }
  // two fires and the light on the stair at every door
  expect(built.halos.length).toBeGreaterThanOrEqual(doors.length * 3);
  // the kinds do not look alike: each one's stone is its own colour
  const tone = (theme: Theme) => {
    const c = meshes.find((m) => m.userData.theme === theme && m.name === 'door stone')!.geometry.attributes.color;
    const out = [0, 0, 0];
    for (let i = 0; i < c.count; i++) { out[0] += c.getX(i) / c.count; out[1] += c.getY(i) / c.count; out[2] += c.getZ(i) / c.count; }
    return out;
  };
  const ice = tone('ice'), cinder = tone('cinder'), crypt = tone('crypt');
  expect(ice[2]).toBeGreaterThan(crypt[2] + 0.05);
  expect(cinder[0] + cinder[1] + cinder[2]).toBeLessThan(crypt[0] + crypt[1] + crypt[2] - 0.3);
});

it('the mound rises out of the ground behind the door and leaves the passage open', () => {
  // open all the way in, at any height of ground
  for (let u = 1; u > -PASSAGE.depth; u -= 0.4) for (const v of [-PASSAGE.half, 0, PASSAGE.half]) expect(moundHeight(u, v)).toBe(0);
  expect(moundHeight(-MOUND.back, 0)).toBeGreaterThan(MOUND.height - 1);
  expect(moundHeight(-MOUND.back, MOUND.radius + 0.1)).toBe(0);
  // high enough over the passage walls to bury them a few strides in
  expect(moundHeight(-4, PASSAGE.half + 1)).toBeGreaterThan(PASSAGE.height);
  const built = buildDoorways(w.geo, doors, THEMES);
  const earth = (built.group.children as THREE.Mesh[]).filter((m) => m.name === 'door earth');
  earth.forEach((mesh, n) => {
    const p = mesh.geometry.attributes.position, d = doors[n];
    let top = -Infinity, deepest = Infinity;
    for (let i = 0; i < p.count; i++) {
      const over = p.getY(i) - groundY(w.geo, p.getX(i), p.getZ(i));
      top = Math.max(top, over);
      deepest = Math.min(deepest, over);
      // nothing of the door strays far from it
      const { u, v } = doorFrame(d, p.getX(i), p.getZ(i));
      expect(Math.hypot(u + MOUND.back, v)).toBeLessThan(MOUND.radius + 12);
    }
    expect(top, d.theme).toBeGreaterThan(MOUND.height - 0.6);
    expect(top, d.theme).toBeLessThan(MOUND.height + 2);
    // and its rim goes under the turf rather than floating on it
    expect(deepest, d.theme).toBeLessThan(-0.2);
    expect(deepest, d.theme).toBeGreaterThan(-1.5);
  });
});

it('no tree or grass grows through a door, and every other tree stands where it stood', () => {
  const wild = plantProps(w.geo), kept = plantProps(w.geo, true, doors);
  const key = (t: { kind: string; x: number; z: number }) => `${t.kind}:${t.x.toFixed(2)}:${t.z.toFixed(2)}`;
  const cleared = wild.filter((t) => doors.some((d) => doorClears(d, t.x, t.z)));
  expect(kept.map(key)).toEqual(wild.filter((t) => !doors.some((d) => doorClears(d, t.x, t.z))).map(key));
  // the doors stand in open country, so this is a handful of trees, not a wood
  expect(cleared.length).toBeLessThan(60);
  for (const d of doors) {
    // the mound, the passage and the avenue are clear; the ground beside the avenue is not the door's
    const at = (u: number, v: number) => ({ x: d.x + u * Math.cos(d.facing) - v * Math.sin(d.facing), z: d.z + u * Math.sin(d.facing) + v * Math.cos(d.facing) });
    for (const [u, v] of [[-MOUND.back, 0], [-MOUND.back, MOUND.radius], [-2, 0], [6, 3], [12, -6]]) expect(doorClears(d, at(u, v).x, at(u, v).z)).toBe(true);
    for (const [u, v] of [[20, 0], [6, 14], [-MOUND.back - MOUND.radius - 6, 0]]) expect(doorClears(d, at(u, v).x, at(u, v).z)).toBe(false);
    expect(doorPaved(d, at(-2, 0).x, at(-2, 0).z)).toBe(true);
    expect(doorPaved(d, at(8, 3).x, at(8, 3).z)).toBe(false);
  }
  // grass gathered at the first door: none of it on the mound or the passage floor
  const d = doors[0];
  const grass = new Grass(w.geo, doors);
  grass.update(d.x, d.z);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  let seen = 0;
  for (const mesh of grass.group.children as THREE.InstancedMesh[]) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      seen++;
      expect(doorPaved(d, p.x, p.z)).toBe(false);
    }
  }
  expect(seen).toBeGreaterThan(500);
});
