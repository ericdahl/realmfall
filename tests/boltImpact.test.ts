import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { boltImpact } from '../src/render/boltImpact';
import { SpellMarks, markKind } from '../src/render/spellMarks';
import { DUNGEONS } from '../src/game/dungeon';
import { groundSampler } from '../src/render/terrain';
import { boltFx, type SpellFx } from '../src/render/spellFx';
import { lightningFx } from '../src/render/strikeFx';

const start = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(1, 0, 0);
const target = new THREE.Vector3(17, 1, 0);
const points = (fx: SpellFx) => (fx.obj.children.find(c => c instanceof THREE.Points) as THREE.Points).geometry;
const visible = (fx: SpellFx) => {
  const { sg, tint, position } = points(fx).attributes;
  const result: THREE.Vector3[] = [];
  for (let i = 0; i < sg.count; i++) {
    if (sg.getX(i) > 0 && tint.getW(i) > 0) result.push(new THREE.Vector3().fromBufferAttribute(position, i));
  }
  return result;
};

it.each(['fire', 'cold'] as const)('%s uses elapsed time, has a brief core, and releases all per-hit buffers', kind => {
  const make = () => boltImpact(kind, target, dir, 7, false);
  const a = make(), b = make();
  const chips = (fx: SpellFx) => fx.obj.children.find(c => c instanceof THREE.InstancedMesh);
  const cleanup = vi.fn();
  points(a).addEventListener('dispose', cleanup);
  const ice = chips(a);
  if (ice) {
    ice.addEventListener('dispose', cleanup);
    ice.geometry.addEventListener('dispose', cleanup);
  }
  expect(points(a).attributes.tint.getW(0)).toBeGreaterThan(0);
  for (let i = 1; i <= 15; i++) a.update(i / 60 / a.dur);
  b.update(0.25 / b.dur);
  expect(visible(a)).toEqual(visible(b));
  expect(visible(a).length).toBeGreaterThan(0);
  expect(ice?.instanceMatrix.array).toEqual(chips(b)?.instanceMatrix.array);
  expect(points(a).attributes.tint.getW(0)).toBe(0);
  expect(a.dur).toBeLessThan(1);
  a.update(1);
  expect(visible(a)).toHaveLength(0);
  a.dispose(); b.dispose();
  expect(cleanup).toHaveBeenCalledTimes(kind === 'cold' ? 3 : 1);
  const far = boltImpact(kind, target, dir, 7, true);
  expect(far.obj.children).toHaveLength(1);
  expect(points(far).attributes.position.count).toBe(2);
  far.dispose();
});

it('contracts void sparks at the original contact without a second outward burst', () => {
  const to = target.clone(), fx = boltFx('void', start, () => to, true, 11);
  const reach = (k: number) => {
    fx.update(k);
    return Math.max(...visible(fx).map(p => p.distanceTo(target)));
  };
  const at = reach(0.5);
  to.x += 8;
  const mid = reach(0.75), end = reach(0.95);
  expect(mid).toBeLessThan(at);
  expect(end).toBeLessThan(mid);
  fx.update(1);
  expect(visible(fx)).toHaveLength(0);
  fx.dispose();
  const miss = boltFx('void', start, () => target, false, 11);
  miss.update(0.75);
  // A resist keeps the small neutral puff, with no violet wisps.
  expect(visible(miss)).toHaveLength(8);
  expect(points(miss).attributes.tint.getW(1)).toBe(0);
  miss.dispose();
});

it('leaves short forks where lightning hit and no successful burst on a miss', () => {
  const to = target.clone();
  for (const hit of [true, false]) {
    const fx = lightningFx(() => start, () => to, { sky: false, cheap: false, hit, seed: 8 });
    fx.update(0);
    const strip = fx.obj.children[0] as THREE.Mesh;
    const pos = strip.geometry.attributes.position;
    if (hit) {
      to.x += 5;
      fx.update(0.125 / fx.dur);
      expect(strip.visible).toBe(true);
      expect(new THREE.Vector3().fromBufferAttribute(pos, 0).distanceTo(target)).toBeLessThan(0.001);
      expect(visible(fx).every(p => p.distanceTo(target) < 2)).toBe(true);
    } else {
      // Only the hand lights up.
      expect(visible(fx)).toEqual([start]);
    }
    fx.update(1);
    expect(strip.visible).toBe(false);
    expect(visible(fx)).toHaveLength(0);
    fx.dispose();
  }
});

const shot = { type: 'projectile', from: 1, to: 2, school: 'fire', ab: 'fire_bolt', hit: true } as const;
const feet = (x = 0, z = 0, y = 2) => new THREE.Vector3(x, y, z);
const open = (ground = (_x: number, _z: number) => 2, low = false) => {
  const marks = new SpellMarks(ground);
  marks.update(0, feet(), feet(), low);
  return marks;
};

it('only marks confirmed damaging bolts and beams, including the two golden schools', () => {
  for (const [ab, school] of [['fire_bolt', 'fire'], ['ice_shard', 'cold'], ['smite', 'holy'], ['radiant_lance', 'light'], ['void_bolt', 'void']]) {
    expect(markKind({ ...shot, ab, school })).toBeGreaterThanOrEqual(0);
  }
  expect(markKind({ ...shot, hit: false })).toBe(-1);
  expect(markKind({ ...shot, hit: undefined })).toBe(-1);
  expect(markKind({ ...shot, ab: 'mistsleep', school: 'void' })).toBe(-1);
  expect(markKind({ ...shot, ab: 'frost_nova', school: 'cold' })).toBe(-1);
});

it('samples the moving target on visual contact only, independent of spell lighting', () => {
  const marks = open(), pos = feet(7);
  const hit = marks.onHit({ ...shot, ab: 'void_bolt', school: 'void' }, pos);
  const fx = boltFx('void', feet(), () => pos, true, 7, false, undefined, hit);
  fx.update(.05);
  expect(marks.count).toBe(0);
  pos.x = 12;
  fx.update(.5);
  expect(marks.count).toBe(1);
  pos.x = 22;
  fx.update(.9);
  expect(marks.count).toBe(1);
  const mesh = marks.group.children[0] as THREE.Mesh;
  const x = mesh.geometry.attributes.position.getX(0);
  expect(x).toBeGreaterThan(10);
  expect(x).toBeLessThan(12);
  expect(mesh.renderOrder).toBeLessThan(2);
  expect((mesh.material as THREE.Material).depthWrite).toBe(false);
  fx.dispose();
  marks.dispose();
});

it('drapes over a slope and rejects submerged surfaces, cliffs, distant shots and different floors', () => {
  const slope = (x: number, z: number) => 2 + x * .25 - z * .1;
  const m = open(slope);
  m.onHit(shot, feet())!();
  const mesh = m.group.children[0] as THREE.Mesh;
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (!p.getY(i)) continue;
    expect(p.getY(i)).toBeCloseTo(slope(p.getX(i), p.getZ(i)) + .035);
  }
  for (const [ground, pos] of [
    [() => 0, feet(0, 0, 0)], [() => NaN, feet()], [() => 2, feet(0, 0, 5)],
    [(x: number) => 2 + x, feet()], [(x: number) => x < 1 ? 2 : 4, feet()], [() => 2, feet(80)],
  ] as const) {
    const rejected = open(ground);
    rejected.onHit(shot, pos)!();
    expect(rejected.group.children).toHaveLength(0);
  }
  m.dispose();
});

it('samples both triangles of translated ground from the rendered heights', () => {
  const ground = groundSampler(new Float32Array([0, 2, 4, 10]), 1, { x: 10, z: -10, half: 2 });
  expect(ground(9, -11)).toBeCloseTo(1.5);
  expect(ground(11, -9)).toBeCloseTo(6.5);
});

it('merges nearby repeats, shortens low detail and reuses one bounded batch for two minutes', () => {
  const marks = open();
  marks.onHit(shot, feet())!();
  marks.onHit(shot, feet(.4))!();
  expect(marks.count).toBe(1);
  const mesh = marks.group.children[0] as THREE.Mesh;
  const attrs = mesh.geometry.attributes;
  for (let i = 0; i < 1200; i++) {
    marks.update(.1, feet(), feet(), false);
    marks.onHit(shot, feet((i % 20) * 2 - 20))!();
    if (i >= 20) expect(marks.count).toBe(16);
  }
  expect(marks.group.children).toEqual([mesh]);
  expect(mesh.geometry.attributes).toBe(attrs);
  marks.update(2, feet(), feet(), false);
  expect(mesh.visible).toBe(true);
  marks.update(1.3, feet(), feet(), true);
  expect(mesh.visible).toBe(false);
  marks.onHit(shot, feet())!();
  expect(mesh.visible).toBe(true);
  marks.update(1.6, feet(), feet(), true);
  expect(marks.count).toBe(0);
  expect(mesh.visible).toBe(false);
  marks.dispose();
});

it('disposes the old batch on travel and ignores a pending projectile from the previous area', () => {
  const marks = open();
  const pending = marks.onHit(shot, feet());
  marks.onHit(shot, feet())!();
  const mesh = marks.group.children[0] as THREE.Mesh;
  const geo = vi.spyOn(mesh.geometry, 'dispose'), mat = vi.spyOn(mesh.material as THREE.Material, 'dispose');
  const d = DUNGEONS[0], hall = feet(d.ox, d.oz);
  marks.update(.05, hall, hall, false);
  expect(geo).toHaveBeenCalledOnce();
  expect(mat).toHaveBeenCalledOnce();
  marks.update(.05, feet(), feet(), false);
  pending!();
  expect(marks.group.children).toHaveLength(0);
});

it('does not project through the walls at the edge of a crypt', () => {
  const { ox, oz } = DUNGEONS[0];
  const hall = feet(ox, oz), marks = new SpellMarks(() => 2);
  marks.update(0, hall, hall, false);
  marks.onHit(shot, feet(ox, oz + 9.5))!();
  expect(marks.count).toBe(0);
  marks.onHit(shot, hall)!();
  expect(marks.count).toBe(1);
  marks.dispose();
});
