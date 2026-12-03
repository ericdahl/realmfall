import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { REALM_DEFS } from '../src/game/geo';
import { walkers } from '../src/render/grass';
import { TREADERS, cloudShadow, meadowMaterial, tread, wind } from '../src/render/props';
import { buildSky } from '../src/render/sky';
import { buildTerrain } from '../src/render/terrain';

/** What a material's program would be built from, once its own patches have been laid over three's. */
function compiled(m: THREE.Material) {
  const lib = THREE.ShaderLib.lambert;
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return s;
}

let ids = 0;
const body = (x: number, z: number, more: Partial<{ radius: number; dead: boolean; kind: string }> = {}) => ({ id: ++ids, x, z, radius: 0.4, dead: false, kind: 'mob', ...more });

it('the grass parts round the hero and whoever is nearest them, and nobody else', () => {
  const hero = body(100, 100, { kind: 'player' });
  const crowd = [body(140, 100), body(103, 100, { radius: 0.9 }), hero, body(101, 100, { dead: true }), body(100, 102, { kind: 'door' }), body(100, 108)];
  const near = walkers(crowd, hero);
  // the hero, then by distance; the dead, doors and anyone beyond the drawn grass are left out
  expect(near.map((n) => [n.x, n.z])).toEqual([[100, 100], [103, 100], [100, 108]]);
  expect(near[0].r).toBeCloseTo(1.15);
  expect(near[1].r).toBeCloseTo(1.65);
  const many = Array.from({ length: 20 }, (_, i) => body(100 + i, 100));
  expect(walkers(many, hero)).toHaveLength(TREADERS);
  expect(walkers(many, undefined)).toEqual([]);
  expect(tread.value).toHaveLength(TREADERS);
});

it('grass leans away from every walker, and a cloud shades the plant and the ground under it alike', () => {
  const grass = compiled(meadowMaterial(0.22));
  expect(grass.uniforms.uTread).toBe(tread);
  expect(grass.uniforms.uCloud).toBe(cloudShadow);
  expect(grass.vertexShader).toContain(`uniform vec3 uTread[${TREADERS}]`);
  expect(grass.vertexShader).toMatch(/vec2 off = ip - uTread\[k\]\.xy;/);
  // pressed down as well as out, by how tall the blade is, and only inside the ring
  expect(grass.vertexShader).toMatch(/if \(ring > 0\.0 && far < ring\)/);
  expect(grass.vertexShader).toMatch(/transformed\.y -= tall \* [\d.]+ \* press/);
  expect(grass.vertexShader).toContain('vCloud = uCloud * cloudShadow(');
  expect(grass.fragmentShader).toContain('diffuseColor.rgb *= 1.0 - vCloud;');

  const w = new World(7, { headless: true, populate: false });
  const ground = compiled(buildTerrain(w.geo, 8).material as THREE.Material);
  expect(ground.uniforms.uCloud).toBe(cloudShadow);
  expect(ground.uniforms.uWind).toBe(wind);
  // the same shadow, by the same place and clock
  expect(ground.fragmentShader).toContain('c *= 1.0 - uCloud * cloudShadow(vGround.xz, uWind);');
  expect(ground.fragmentShader).toContain('float cloudShadow(vec2 place, float time)');
  expect(grass.vertexShader).toContain('float cloudShadow(vec2 place, float time)');
});

it('the northern lights hang toward Hroth and play only as hard as they are told', () => {
  const sky = buildSky();
  const u = (sky.mesh.material as THREE.ShaderMaterial).uniforms;
  expect(u.aurora.value).toBe(0);
  const north = REALM_DEFS[2].angle;
  expect(u.auroraDir.value.x).toBeCloseTo(Math.cos(north));
  expect(u.auroraDir.value.y).toBeCloseTo(Math.sin(north));
  const state = { time: 0, sun: new THREE.Vector3(0, -1, 0), moon: new THREE.Vector3(0, 1, 0), day: 0, dusk: 0, stars: 1, top: new THREE.Color(), horizon: new THREE.Color() };
  sky.update({ ...state, aurora: 0.8 });
  expect(u.aurora.value).toBe(0.8);
  const fs = (sky.mesh.material as THREE.ShaderMaterial).fragmentShader;
  // drawn before the clouds, so cloud covers it
  expect(fs.indexOf('if (aurora > 0.01')).toBeGreaterThan(0);
  expect(fs.indexOf('if (aurora > 0.01')).toBeLessThan(fs.indexOf('float cover = heaps(p);'));
});
