import * as THREE from 'three';
import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { plantProps } from '../src/render/props';
import { surfaceMaterial } from '../src/render/surfaces';
import { buildTerrain } from '../src/render/terrain';

/** What a material's program would be built from, once its own patches have been laid over three's. */
function compiled(m: THREE.Material) {
  const lib = THREE.ShaderLib.lambert;
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return s;
}

it('nothing grows from a cliff: broadleaves keep to easy ground, pines to what a root can hold', () => {
  const w = new World(7, { headless: true, populate: false });
  const props = plantProps(w.geo);
  const h = (x: number, z: number) => w.geo.height(x, z);
  let steepest = 0, onSlopes = 0;
  for (const t of props) {
    const slope = Math.hypot(h(t.x + 4, t.z) - h(t.x - 4, t.z), h(t.x, t.z + 4) - h(t.x, t.z - 4)) / 8;
    const conifer = /pine/i.test(t.kind), boulder = t.kind.startsWith('rock');
    expect(slope, `${t.kind} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBeLessThanOrEqual(conifer ? 0.8 : boulder ? 0.72 : 0.55);
    // oaks, birches and bushes stop where the meadows do
    if (!conifer && !boulder) expect(h(t.x, t.z), t.kind).toBeLessThanOrEqual(34);
    steepest = Math.max(steepest, slope);
    if (slope > 0.3) onSlopes++;
  }
  // the hills are still wooded: this thins the faces, it doesn't clear the high ground
  expect(steepest).toBeGreaterThan(0.6);
  expect(onSlopes).toBeGreaterThan(200);
});

it('the ground shader gives rock a relief that bends the light, and fades it before it can shimmer', () => {
  const w = new World(7, { headless: true, populate: false });
  const ground = buildTerrain(w.geo, 8);
  const s = compiled(ground.material as THREE.Material);
  // every patch found the chunk it hangs on
  expect(s.vertexShader).toContain('vFacing = normal');
  expect(s.fragmentShader).toContain('float noise3(vec3');
  expect(s.fragmentShader).toContain('float relief =');
  // the relief is lit: the normal leans by its slope across the screen, after three has made its own
  const made = s.fragmentShader.indexOf('#include <normal_fragment_maps>'), leant = s.fragmentShader.indexOf('dFdx(relief)');
  expect(made).toBeGreaterThan(0);
  expect(leant).toBeGreaterThan(made);
  expect(s.fragmentShader.indexOf('float relief =')).toBeLessThan(made);
  // fine joints and cracks are gone by the middle distance; only the big shapes carry to the skyline
  expect(s.fragmentShader).toMatch(/float near = 1\.0 - smoothstep\(/);
  expect(s.fragmentShader).toMatch(/float crack = [^;]*smoothstep\([^;]*seen\)/);
  // no bed keeps one shade or one ledge from end to end, and far ledges flatten: a distant face is not striped
  expect(s.fragmentShader).toMatch(/float bedTone = [^;]*bedDrift/);
  expect(s.fragmentShader).toMatch(/float ledge = [^;]*along[^;]*smoothstep\([^;]*seen\)/);
  // a step function in the relief would draw dotted lines: joints are thrown with smoothstep
  const relief = s.fragmentShader.slice(s.fragmentShader.indexOf('vec2 strike'), s.fragmentShader.indexOf('float relief ='));
  expect(relief.length).toBeGreaterThan(500);
  for (const line of relief.split('\n').filter((l) => /float (rib|fault|blocks|ledge) =/.test(l))) expect(line).not.toMatch(/\bstep\(/);
});

it('a surface follows each instance to where it stands, so no two boulders wear the same stone', () => {
  const s = compiled(surfaceMaterial('stone', '#ffffff', true));
  const at = s.vertexShader.indexOf('#ifdef USE_INSTANCING\n          // each instance');
  expect(at).toBeGreaterThan(0);
  expect(s.vertexShader.slice(at, at + 300)).toContain('surfAt = instanceMatrix * surfAt');
  expect(s.vertexShader.indexOf('vSurfP = (modelMatrix * surfAt).xyz')).toBeGreaterThan(at);
});
