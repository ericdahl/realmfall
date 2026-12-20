import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SLOTS, gearKey, gearLook, makeItem, tier, type Item } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { ARMOUR, artifactArc, dressForGear, finishOf, sameFinish, slotOfBone } from '../src/render/gear';
import { PLAIN_ARC } from '../src/render/impact';

const piece = (slot: Item['slot'], level: number, rarity: 0 | 1 | 2 | 3) => makeItem(new Rng(3), 'huskarl', level, { slot, rarity });

describe('gear on the hero', () => {
  it('compares visible finishes independently of names, stats and weapon shape', () => {
    const plain = gearLook({ chest: piece('chest', 1, 0), weapon: piece('weapon', 1, 0) });
    const fine = gearLook({ chest: piece('chest', 5, 1), weapon: piece('weapon', 20, 2) });
    expect(sameFinish('chest', plain, fine)).toBe(true);
    expect(sameFinish('weapon', plain, fine)).toBe(true);
    expect(sameFinish('weapon', fine, gearLook({ weapon: piece('weapon', 20, 3) }))).toBe(false);
    expect(sameFinish('chest', fine, gearLook({ chest: piece('chest', 5, 2) }))).toBe(false);
    expect(sameFinish('chest', fine, gearLook({ chest: piece('chest', 6, 1) }))).toBe(false);
  });

  it('tiers items by level in fives', () => {
    expect([1, 5, 6, 10, 11, 15, 16, 20, 24].map(tier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3]);
  });

  it('reads each slot’s tier and rarity from what is worn', () => {
    const look = gearLook({ chest: piece('chest', 20, 3), helm: piece('helm', 8, 1) });
    expect(look.chest).toEqual({ tier: 3, rarity: 3 });
    expect(look.helm).toEqual({ tier: 1, rarity: 1 });
    // an empty slot is plain
    expect(look.legs).toEqual({ tier: 0, rarity: 0 });
    expect(Object.keys(look).sort()).toEqual([...SLOTS].sort());
  });

  it('changes its key when any one piece changes, and only then', () => {
    const equip = { chest: piece('chest', 12, 2), feet: piece('feet', 3, 0) };
    const key = gearKey(gearLook(equip));
    expect(gearKey(gearLook({ ...equip }))).toBe(key);
    expect(gearKey(gearLook({ ...equip, feet: piece('feet', 3, 1) }))).not.toBe(key);
    expect(gearKey(gearLook({ ...equip, chest: piece('chest', 16, 2) }))).not.toBe(key);
  });

  it('dulls starter gear, trims from tier 2, enriches tier 3, and marks Superior and Artifact', () => {
    expect(finishOf(0, 0)).toEqual({ dull: 1, rich: 0, trim: 0, edge: 0, pulse: 0 });
    expect(finishOf(1, 1)).toEqual({ dull: 0, rich: 0, trim: 0, edge: 0, pulse: 0 });
    expect(finishOf(2, 2)).toEqual({ dull: 0, rich: 0, trim: 1, edge: 1, pulse: 0 });
    expect(finishOf(3, 3)).toEqual({ dull: 0, rich: 1, trim: 1, edge: 0, pulse: 1 });
  });

  it('gives each bone of the body to the armour slot that covers it', () => {
    const at = (bone: string) => ARMOUR[slotOfBone(bone)];
    expect(['Head', 'Neck'].map(at)).toEqual(['helm', 'helm']);
    expect(['Hips', 'Spine', 'Chest', 'Cape'].map(at)).toEqual(['chest', 'chest', 'chest', 'chest']);
    expect(['UpperArm_R', 'Forearm_L', 'Hand_R'].map(at)).toEqual(['hands', 'hands', 'hands']);
    expect(['Thigh_L', 'Shin_R'].map(at)).toEqual(['legs', 'legs']);
    expect(at('Foot_L')).toBe('feet');
  });

  it('tints an Artifact’s swing arc toward the Artifact colour', () => {
    const plain = new THREE.Color(PLAIN_ARC), art = new THREE.Color(artifactArc(PLAIN_ARC));
    expect(art.b).toBeGreaterThan(plain.g * 0.9);
    expect(art.g).toBeLessThan(plain.g);
  });

  it('patches a model’s costume once and dresses it by setting uniforms, without new materials', () => {
    // a two-bone body: the head bone holds a cap, the hips the coat
    const hips = new THREE.Bone(); hips.name = 'Hips';
    const head = new THREE.Bone(); head.name = 'Head'; head.position.y = 1.5;
    hips.add(head);
    const coatGeo = new THREE.BoxGeometry(0.5, 1, 0.3);
    const n = coatGeo.attributes.position.count;
    coatGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    coatGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n).fill([1, 0, 0, 0]).flat(), 4));
    const cloth = new THREE.MeshStandardMaterial({ name: 'Coat cloth' });
    const coat = new THREE.SkinnedMesh(coatGeo, cloth);
    coat.add(hips);
    coat.bind(new THREE.Skeleton([hips, head]));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshStandardMaterial({ name: 'Cap and face' }));
    head.add(cap);
    const skin = new THREE.MeshStandardMaterial({ name: 'Skin' });
    const body = new THREE.Group();
    body.add(coat, new THREE.Mesh(new THREE.BoxGeometry(), skin));

    const dress = dressForGear(body, null, '#3a6fd8', true);
    const patched = coat.material as THREE.MeshStandardMaterial;
    expect(patched).not.toBe(cloth);
    expect(patched.userData.gear).toBeTruthy();
    expect((cap.material as THREE.Material).userData.gear).toBeTruthy();
    // skin is never gear
    expect((body.children[1] as THREE.Mesh).material).toBe(skin);

    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <skinning_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>' };
    patched.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('gearRealm');
    const a = shader.uniforms.gearA.value as THREE.Vector4[];

    dress(gearLook({ chest: piece('chest', 20, 3) }));
    expect(a[ARMOUR.indexOf('chest')].toArray()).toEqual([0, 1, 1, 0]);
    expect((shader.uniforms.gearP.value as number[])[ARMOUR.indexOf('chest')]).toBe(1);
    // the other slots stay plain starter gear
    expect(a[ARMOUR.indexOf('helm')].toArray()).toEqual([1, 0, 0, 0]);
    // and dressing again changes uniforms, not materials
    dress(gearLook({}));
    expect(coat.material).toBe(patched);
    expect(a[ARMOUR.indexOf('chest')].toArray()).toEqual([1, 0, 0, 0]);
  });
});
