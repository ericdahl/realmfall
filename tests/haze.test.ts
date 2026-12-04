import * as THREE from 'three';
import { expect, it } from 'vitest';
import { HAZE, hazeAt, installHaze } from '../src/render/haze';

const OPEN = [140, 900] as const, DUNGEON = [20, 68] as const;

it('haze lies low: a far peak keeps its shape while its foot is lost', () => {
  const foot = hazeAt(1500, 10, ...OPEN), shoulder = hazeAt(1500, 80, ...OPEN), peak = hazeAt(1500, 180, ...OPEN);
  expect(foot).toBe(HAZE.cap);
  expect(shoulder).toBeLessThan(foot - 0.15);
  expect(peak).toBeLessThan(shoulder - 0.1);
  // however high, some haze is left: a far peak never looks near
  expect(hazeAt(1500, 2000, ...OPEN)).toBeCloseTo(HAZE.high, 3);
  // and thickens with distance at every height
  for (const h of [0, 40, 120]) {
    let last = -1;
    for (let d = 0; d <= 1400; d += 50) {
      const now = hazeAt(d, h, ...OPEN);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now).toBeLessThanOrEqual(HAZE.cap);
      last = now;
    }
  }
  // nothing close by is hazed at all
  expect(hazeAt(100, 10, ...OPEN)).toBe(0);
  // a high wall across the valley is seen through less than half the haze its foot is: its rock stays dark
  expect(hazeAt(700, 140, ...OPEN)).toBeLessThan(hazeAt(700, 10, ...OPEN) * 0.5);
  expect(HAZE.high).toBeLessThan(0.3);
});

it('underground the fog goes by distance alone, however deep or high the room', () => {
  for (const d of [10, 30, 50, 68, 90]) {
    const plain = THREE.MathUtils.smoothstep(d, ...DUNGEON);
    for (const h of [-40, 0, 30, 200]) expect(hazeAt(d, h, ...DUNGEON)).toBe(plain);
  }
  expect(hazeAt(80, 0, ...DUNGEON)).toBe(1);
});

it('every material that takes fog takes the haze, and the shader does the sum the tests check', () => {
  installHaze();
  const c = THREE.ShaderChunk;
  expect(c.fog_pars_vertex).toContain('varying float vFogHeight');
  expect(c.fog_pars_fragment).toContain('varying float vFogHeight');
  // height in the world, from the view: no material has to hand it over
  expect(c.fog_vertex).toContain('vFogHeight = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz )');
  expect(c.fog_fragment).toContain(`if ( fogFar > ${HAZE.open.toFixed(2)} )`);
  expect(c.fog_fragment).toContain(`max( vFogHeight - ${HAZE.floor.toFixed(2)}, 0.0 ) / ${HAZE.fall.toFixed(2)}`);
  expect(c.fog_fragment).toContain(`min( ${HAZE.cap.toFixed(2)}, fogFactor * ( ${HAZE.high.toFixed(2)} + ${(1 - HAZE.high).toFixed(2)} * hazeLow ) )`);
  // the view matrix does give world height back: a point 37 m up, seen from anywhere
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(120, 55, -340);
  cam.lookAt(-20, 10, 80);
  cam.updateMatrixWorld();
  const view = cam.matrixWorldInverse.elements, mv = new THREE.Vector3(300, 37, -90).applyMatrix4(cam.matrixWorldInverse);
  const height = view[4] * (mv.x - view[12]) + view[5] * (mv.y - view[13]) + view[6] * (mv.z - view[14]);
  expect(height).toBeCloseTo(37, 4);
});
