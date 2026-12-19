import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/world';
import { buildRig } from '../src/render/models';
import { attachBriars } from '../src/render/briars';
import { GuardFx, guardKind, guardStance } from '../src/render/guardFx';
import type { Entity } from '../src/game/types';

function warden(): Entity {
  const w = new World(1, { populate: false, headless: true });
  const e = w.makeCombatant('guard', 'warden', 0, 5, 0, 0, 'Warden');
  e.race = 'valmoran';
  return e;
}

describe('block and parry flashes', () => {
  it('only a block or a parry involving the player', () => {
    expect(guardKind('block', 1, 1, 2)).toBe('block');
    expect(guardKind('parry', 1, 2, 1)).toBe('parry');
    for (const result of ['evade', 'hit', 'miss', 'resist']) expect(guardKind(result, 1, 1, 2)).toBeNull();
    expect(guardKind('block', 1, 4, 5)).toBeNull();
    expect(guardKind('parry', undefined, 1, 2)).toBeNull();
  });

  it('sits on the shield and the weapon and follows the arm', () => {
    const rig = buildRig(warden());
    const pos = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
    const block = new THREE.Vector3(), parry = new THREE.Vector3();
    expect(rig.guard!('block', block, dir, side)).toBe(true);
    expect(dir.length()).toBeGreaterThan(0.9);
    expect(rig.guard!('parry', parry, dir, side)).toBe(true);
    expect(block.y).toBeGreaterThan(0.8);
    expect(block.y).toBeLessThan(rig.height);
    expect(parry.y).toBeGreaterThan(0.7);
    expect(parry.y).toBeLessThan(rig.height);
    expect(block.distanceTo(parry)).toBeGreaterThan(0.25);
    // The shield hangs on the left arm, the sword on the right.
    expect(block.z).toBeLessThan(parry.z);

    rig.arms[1].rotation.z = 1.4;
    rig.guard!('block', pos, dir, side);
    expect(pos.distanceTo(block)).toBeGreaterThan(0.15);

    rig.arms[0].rotation.z = 2;
    rig.guard!('parry', pos, dir, side);
    expect(pos.distanceTo(parry)).toBeGreaterThan(0.15);
  });

  it('uses an upper-body point when the shield and weapon are not drawn', () => {
    const rig = buildRig(warden());
    rig.root.getObjectByName('Shield')!.visible = false;
    rig.root.getObjectByName('Sword')!.visible = false;
    const pos = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
    rig.guard!('block', pos, dir, side);
    expect(pos.y).toBeGreaterThan(0.9);
    expect(pos.y).toBeLessThan(1.7);
    const parry = new THREE.Vector3();
    rig.guard!('parry', parry, dir, side);
    expect(parry.y).toBeGreaterThan(0.9);
    expect(parry.distanceTo(pos)).toBeGreaterThan(0.15);
  });

  it('reuses the same meshes for every contact and fades within a moment', () => {
    const scene = new THREE.Scene();
    const fx = new GuardFx(scene);
    const cam = new THREE.PerspectiveCamera(60, 16 / 10, 0.1, 100);
    cam.position.set(0, 2, 6);
    const rig = buildRig(warden());
    const anchor = () => ({ rig, pos: rig.root.position });
    const flecks = fx.flecks.geometry.attributes.position.array;
    const strokes = fx.strokes.geometry.attributes.position.array;
    for (let i = 0; i < 20; i++) fx.spawn(i % 2 === 0 ? 'block' : 'parry', 1, 2, i);
    fx.update(0.016, anchor, cam);
    expect(fx.active).toBe(6);
    expect(fx.flecks.visible).toBe(true);
    expect(fx.strokes.visible).toBe(true);
    expect(fx.flecks.geometry.attributes.position.array).toBe(flecks);
    expect(fx.strokes.geometry.attributes.position.array).toBe(strokes);
    fx.update(0.2, anchor, cam);
    expect(fx.active).toBe(0);
    expect(fx.flecks.visible).toBe(false);
    expect(fx.strokes.visible).toBe(false);
  });
});

it('grows up to three briars on the moving shield and hides them after a counter', () => {
  const rig = buildRig(warden());
  const shield = rig.root.getObjectByName('Shield')!;
  const show = attachBriars(rig.root)!;
  const rim = shield.children.at(-1)!;
  show(1, 0.5);
  expect(rim.children.map(c => c.visible)).toEqual([true, false, false]);
  expect(rim.children[0].scale.x).toBe(0.5);
  const pos = () => rim.children[0].getWorldPosition(new THREE.Vector3());
  const start = pos();
  rig.arms[1].rotation.z = 1.4;
  expect(pos().distanceTo(start)).toBeGreaterThan(0.1);
  show(3, 1);
  expect(rim.children.map(c => c.visible)).toEqual([true, true, true]);
  show(0, 0);
  expect(rim.visible).toBe(false);
  expect(attachBriars(new THREE.Group())).toBeUndefined();
});

it('keeps the timed guard in front of its Warden and shares the shape across rigs', () => {
  const first = guardStance(), second = guardStance();
  expect(first.geometry).toBe(second.geometry);
  expect(first.geometry.userData.shared).toBe(true);
  expect(first.material.depthWrite).toBe(false);
  first.geometry.computeBoundingBox();
  const bounds = first.geometry.boundingBox!;
  expect(bounds.min.x).toBeGreaterThan(0);
  expect(bounds.min.y).toBeGreaterThan(0);
  expect(bounds.max.y).toBeLessThan(1.8);
  first.visible = false;
  expect(second.visible).toBe(true);
});
