import * as THREE from 'three';
import type { RaceId } from '../src/game/data';
import type { Entity } from '../src/game/types';
import { dressForGear } from '../src/render/gear';
import { expect, it } from 'vitest';
import { RACE_BODY, raceHeight, shapeHero } from '../src/render/race';

it('puts Trolls above every other race for the camera and nameplates', () => {
  const height = raceHeight(RACE_BODY.troll);
  expect(height).toBeGreaterThan(1.35);
  for (const body of Object.values(RACE_BODY)) {
    if (body !== RACE_BODY.troll) expect(height).toBeGreaterThan(raceHeight(body));
  }
});

it('shares the hand mask and tint across identical costumes without recolouring humans or sharing player gear', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([1, 0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, .5, .5, 0, 0, .49, .51, 0, 0], 4));
  const source = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  function costume(race: RaceId, player = false, headName = '') {
    const body = new THREE.Group();
    const [hips, left, right, spine, chest, neck, head] =
      ['Hips', 'Hand_L', 'Hand_R', 'Spine', 'Chest', 'Neck', 'Head'].map(name => Object.assign(new THREE.Bone(), { name }));
    body.add(hips, left, right, spine, chest, neck, head);
    const face = new THREE.Mesh(new THREE.BoxGeometry(.2, .3, .2), source);
    face.name = headName;
    head.add(face);
    const arms = new THREE.SkinnedMesh(geometry, source);
    arms.bind(new THREE.Skeleton([hips, left, right]));
    body.add(arms);
    if (player) dressForGear(body, null, '#223344', false);
    shapeHero({ race } as Entity, body, RACE_BODY[race].skin?.[0] ?? '#ffffff');
    return { material: arms.material, head: face.material };
  }

  const troll = costume('troll');
  const mask = geometry.getAttribute('raceMask');
  expect(Array.from(mask.array)).toEqual([1, 1, 0]);
  expect(costume('troll').material).toBe(troll.material);
  expect(costume('rimeling').material).not.toBe(troll.material);
  expect(costume('barkborn').material.userData.raceTint).toBe(true);
  expect(costume('hrothi').material).toBe(source);
  expect(geometry.getAttribute('raceMask')).toBe(mask);

  const player = costume('troll', true, 'BraidedBeard');
  expect(player.material).not.toBe(troll.material);
  expect(player.material.defines?.GEAR_BONES).toBe(3);
  expect(player.head.defines).toHaveProperty('GEAR_HAIR');
  expect(player.material.defines).toHaveProperty('GEAR_HANDS');
  expect(costume('hrothi', true).material.defines).toHaveProperty('GEAR_HANDS');
  const huskarl = costume('troll', true, 'NasalHelm');
  expect(huskarl.head.defines).not.toHaveProperty('GEAR_HAIR');
  expect(huskarl.material.defines).not.toHaveProperty('GEAR_HANDS');
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: '#include <map_fragment>\n#include <color_fragment>' };
  player.material.onBeforeCompile(shader as never, undefined as never);
  expect(shader.vertexShader.match(/attribute float raceMask;/g)).toHaveLength(1);
  expect(shader.fragmentShader).toContain('racePigment');
  expect(shader.uniforms.gearA).toBe(player.material.userData.gear.gearA);
});
