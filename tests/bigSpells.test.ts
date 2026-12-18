import { describe, expect, it } from 'vitest';
import { FireEmbers } from '../src/render/embers';
import * as THREE from 'three';
import { BIG_SPELLS, FIZZLE, HAIL, METEOR, bigBuild, bigImpact, hailPlan, meteorPath, runeSweep } from '../src/render/bigSpells';
import { markKind } from '../src/render/spellMarks';

const flat = () => 2;
const hill = (x: number, z: number) => 0.3 * x + 0.1 * z;
const target = new THREE.Vector3(10, 2, -4);

/** Every soft dot an effect draws, and its draw calls. */
function parts(o: THREE.Object3D) {
  let motes = 0, draws = 0;
  o.traverse((n) => {
    if ((n as THREE.Points).isPoints) motes += (n as THREE.Points).geometry.attributes.position.count;
    if ((n as THREE.Points).isPoints || (n as THREE.Mesh).isMesh) draws++;
  });
  return { motes, draws };
}

describe('the big area spells', () => {
  it('are the four long-cast area spells', () => {
    expect([...BIG_SPELLS].sort()).toEqual(['dawnstrike', 'great_rune', 'hailstorm', 'meteor']);
  });

  it('lands the meteor on its target as the cast ends, falling from high on a slant', () => {
    for (const seed of [0, 13.7, 61]) {
      const out = new THREE.Vector3();
      expect(meteorPath(1, target, seed, out).distanceTo(target)).toBeLessThan(1e-9);
      const start = meteorPath(0, target, seed, new THREE.Vector3());
      expect(start.y - target.y).toBeCloseTo(METEOR.high);
      expect(Math.hypot(start.x - target.x, start.z - target.z)).toBeCloseTo(METEOR.side);
      // always coming down, and faster as it goes
      const ys = [0, 0.25, 0.5, 0.75, 1].map((k) => meteorPath(k, target, seed, new THREE.Vector3()).y);
      for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
      expect(ys[3] - ys[4]).toBeGreaterThan(ys[0] - ys[1]);
    }
  });

  it('drops every hailstone inside the radius, all of them within the storm’s 1.2 seconds', () => {
    for (const r of [4, 9]) for (const seed of [1, 22, 50]) {
      const plan = hailPlan(r, seed);
      expect(plan.length).toBeGreaterThanOrEqual(20);
      expect(plan.length).toBeLessThanOrEqual(30);
      for (const p of plan) {
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(r);
        expect(p.start).toBeGreaterThanOrEqual(0);
        expect(p.start + HAIL.drop).toBeLessThanOrEqual(HAIL.fall + 1e-9);
      }
    }
  });

  it('draws the rune a full turn as the cast ends, and no further', () => {
    expect(runeSweep(0)).toBe(0);
    expect(runeSweep(0.5)).toBeCloseTo(Math.PI);
    expect(runeSweep(1)).toBeCloseTo(Math.PI * 2);
    expect(runeSweep(1.4)).toBeCloseTo(Math.PI * 2);
  });

  it('keeps each effect within 60 motes and a handful of draws, and runs it end to end on a slope', () => {
    for (const ab of BIG_SPELLS) {
      const build = bigBuild(ab, () => target, 3.5, 9, hill, 5);
      const land = bigImpact(ab, target.x, target.z, 9, hill, 5)!;
      for (const fx of [build, land]) {
        if (!fx) continue;
        const { motes, draws } = parts(fx.obj);
        expect(motes, ab).toBeLessThanOrEqual(60);
        expect(draws, ab).toBeLessThanOrEqual(4);
        for (let t = 0; t <= fx.dur; t += fx.dur / 7) fx.update(t);
        fx.dispose();
      }
    }
    // Hailstorm comes all at the end
    expect(bigBuild('hailstorm', () => target, 3, 9, flat, 1)).toBeNull();
  });

  it('lets a broken cast die away: the meteor burns out in the air, never reaching the ground', () => {
    const build = bigBuild('meteor', () => target, 3.5, 9, flat, 3)!;
    build.update(2);
    const fade = build.fail(2);
    expect(fade).toBe(FIZZLE);
    expect(build.dur).toBeCloseTo(2 + FIZZLE);
    build.update(2 + FIZZLE);
    const rock = build.obj.children.find((c) => (c as THREE.Mesh).isMesh)!;
    expect(rock.scale.x).toBeCloseTo(0);
    // it stopped where it was when the cast broke, high above the target
    expect(rock.position.y - target.y).toBeGreaterThan(5);
    build.dispose();
  });

  it('lays its ground marks on the slope', () => {
    const land = bigImpact('hailstorm', 0, 0, 9, hill, 2)!;
    let worst = 0;
    land.obj.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) worst = Math.max(worst, Math.abs(p.getY(i) - 0.08 - hill(p.getX(i), p.getZ(i))));
    });
    expect(worst).toBeLessThan(1e-4);
    land.dispose();
  });
});

it('never adds a small ground trace per victim of a long-cast area spell', () => {
  for (const ab of BIG_SPELLS) {
    expect(markKind({ type: 'projectile', from: 1, to: 2, ab, school: 'fire', hit: true })).toBe(-1);
  }
});

it('draws all orbiting embers together, with a still reduced-motion pose', () => {
  const sparks = new FireEmbers();
  const group = new THREE.Group();
  group.add(sparks.points);
  for (const n of [1, 3, 2]) {
    sparks.pose(n, 1, 0.5, false);
    expect(sparks.points.geometry.drawRange.count).toBe(n * 4);
    expect(parts(group).draws).toBe(1);
  }
  const first = sparks.pos.slice();
  sparks.pose(2, 2, 0.5, false);
  expect(sparks.pos).not.toEqual(first);
  sparks.pose(2, 2, 0.5, true);
  const still = sparks.pos.slice();
  sparks.pose(2, 3, 0.5, true);
  expect(sparks.pos).toEqual(still);
  sparks.dispose();
  expect(group.children).toHaveLength(0);
});
