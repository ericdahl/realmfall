import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Rng } from '../src/game/rng';
import { World } from '../src/game/world';
import { bareFace, buildTerrain, buildWater, FACE, groundColor, groundY, PAVING } from '../src/render/terrain';
import { flags, groundDetail, paving } from '../src/render/groundTex';
import { SITES, WATER_Y, sectorOf } from '../src/game/geo';
import { buildSky, CLOUDS_GLSL } from '../src/render/sky';

it('groundY matches the drawn terrain, so grass sits on it rather than floating', () => {
  const w = new World(7, { headless: true, populate: false });
  const mesh = buildTerrain(w.geo);
  mesh.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  const rng = new Rng(3);
  for (let k = 0; k < 40; k++) {
    const x = rng.range(-900, 900), z = rng.range(-900, 900);
    ray.set(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(mesh)[0];
    expect(hit, `${x},${z}`).toBeDefined();
    expect(groundY(w.geo, x, z)).toBeCloseTo(hit.point.y, 2);
  }
});


/** How much a channel changes from one column (or row) to the next, on average. */
function step(t: { data: Uint8Array; size: number }, ch: number, a: number, b: number, rows: boolean) {
  let sum = 0;
  for (let k = 0; k < t.size; k++) {
    const p = rows ? (a * t.size + k) * 4 + ch : (k * t.size + a) * 4 + ch;
    const q = rows ? (b * t.size + k) * 4 + ch : (k * t.size + b) * 4 + ch;
    sum += Math.abs(t.data[p] - t.data[q]);
  }
  return sum / t.size;
}

it('ground textures tile: no seam where one copy meets the next', () => {
  for (const [name, t, channels] of [['detail', groundDetail(), [0, 1, 2, 3]], ['paving', paving(), [0, 1]], ['flags', flags(), [0, 1]]] as const) {
    for (const ch of channels) for (const rows of [false, true]) {
      let inside = 0;
      for (let k = 8; k < t.size - 8; k += 8) inside = Math.max(inside, step(t, ch, k, k + 1, rows));
      expect(step(t, ch, t.size - 1, 0, rows), `${name} channel ${ch} ${rows ? 'rows' : 'columns'}`).toBeLessThanOrEqual(inside * 1.25 + 1);
    }
  }
});

it('paving is mostly stone, with joints between', () => {
  const t = paving();
  let joint = 0;
  const stones = new Set<number>();
  for (let i = 0; i < t.size * t.size; i++) { joint += t.data[i * 4 + 1] / 255; stones.add(t.data[i * 4 + 2]); }
  joint /= t.size * t.size;
  expect(joint).toBeGreaterThan(0.06);
  expect(joint).toBeLessThan(0.3);
  // enough different stones that a square is not one stone repeated
  expect(stones.size).toBeGreaterThan(60);
});

it('flags are laid in courses: bed joints run right across, upright joints stop at the next row', () => {
  const t = flags(), n = t.size;
  const joint = (x: number, y: number) => t.data[(y * n + x) * 4 + 1] > 128;
  let all = 0;
  const stones = new Set<number>();
  for (let i = 0; i < n * n; i++) { all += t.data[i * 4 + 1] / 255; stones.add(t.data[i * 4 + 2]); }
  // thin joints: a couple of centimetres round stones half a metre and more across
  expect(all / (n * n)).toBeGreaterThan(0.03);
  expect(all / (n * n)).toBeLessThan(0.11);
  expect(stones.size).toBeGreaterThan(60);
  // a bed joint is a row of the picture that is joint nearly all the way; ten courses and more to a tile
  let beds = 0, inBed = false, uprights = 0;
  for (let y = 0; y < n; y++) {
    let across = 0;
    for (let x = 0; x < n; x += 2) across += joint(x, y) ? 1 : 0;
    const bed = across > n * 0.5 * 0.7;
    if (bed && !inBed) beds++;
    inBed = bed;
  }
  expect(beds).toBeGreaterThanOrEqual(10);
  expect(beds).toBeLessThanOrEqual(18);
  // no column is joint all the way up: every upright joint ends at the course above
  for (let x = 0; x < n; x++) {
    let up = 0;
    for (let y = 0; y < n; y += 2) up += joint(x, y) ? 1 : 0;
    if (up > n * 0.5 * 0.35) uprights++;
  }
  expect(uprights).toBe(0);
});

it('says what the ground is made of: paving in a square, rock on a cliff, snow up high', () => {
  const w = new World(7, { headless: true, populate: false });
  const c = new THREE.Color(), surf = new Float32Array(6);
  for (const s of SITES.filter((x) => x.kind === 'town')) {
    groundColor(w.geo, s.x + 3, s.z + 3, w.geo.height(s.x + 3, s.z + 3), 0, c, surf);
    // paved in the stone of its own realm and nobody else's, and coloured to match
    for (let r = 0; r < 3; r++) expect(surf[r]).toBeCloseTo(r === s.realm ? 1 : 0, 2);
    expect(surf[4] + surf[5]).toBeLessThan(0.05);
    const stone = new THREE.Color(PAVING[s.realm as number].stone);
    expect(Math.abs(c.r - stone.r) + Math.abs(c.g - stone.g) + Math.abs(c.b - stone.b)).toBeLessThan(0.2);
    // out in the meadow there is none
    groundColor(w.geo, s.x + 60, s.z + 60, w.geo.height(s.x + 60, s.z + 60), 0, c, surf);
    expect(surf[0] + surf[1] + surf[2]).toBe(0);
  }
  groundColor(w.geo, 400, 400, 40, 1.4, c, surf);
  expect(surf[3]).toBeGreaterThan(0.9);
  groundColor(w.geo, 400, 400, 90, 0.1, c, surf);
  expect(surf[4]).toBeGreaterThan(0.9);
  expect(surf[3]).toBeLessThan(0.1);
  // the colour is the same whether or not the surfaces are asked for: the map is painted from it
  const plain = new THREE.Color();
  groundColor(w.geo, 123, -456, 12, 0.3, plain);
  groundColor(w.geo, 123, -456, 12, 0.3, c, surf);
  expect(c.equals(plain)).toBe(true);
});

it('the water knows how deep it lies, and mirrors the same clouds the sky draws', () => {
  // a 3x3 bed: 8 m under, at the waterline, and 8 m of land above it
  const heights = new Float32Array([WATER_Y - 8, WATER_Y - 8, WATER_Y - 8, WATER_Y, WATER_Y, WATER_Y, WATER_Y + 8, WATER_Y + 8, WATER_Y + 8]);
  const water = buildWater(heights, 2);
  const m = water.material as THREE.ShaderMaterial;
  const depth = (m.uniforms.depthMap.value as THREE.DataTexture).image.data as Uint8Array;
  expect([depth[0], depth[4], depth[8]]).toEqual([255, 128, 0]);
  expect(water.position.y).toBe(WATER_Y);
  // one cloud deck, written once: the sky draws it and the water throws it back
  const sky = buildSky();
  expect(m.fragmentShader).toContain(CLOUDS_GLSL);
  expect((sky.mesh.material as THREE.ShaderMaterial).fragmentShader).toContain(CLOUDS_GLSL);
  for (const u of ['sunDir', 'moonDir', 'skyTop', 'skyHorizon', 'cloudLit', 'cloudShade', 'time']) expect(m.uniforms[u], u).toBeDefined();
  expect(sky.clouds.lit).toBeInstanceOf(THREE.Color);
});

it("lays Hroth's low snow on the land and not on the bed of its lakes", () => {
  const w = new World(7, { headless: true, populate: false });
  const c = new THREE.Color(), surf = new Float32Array(6);
  let wet = 0, dry = 0, snowyDry = 0;
  for (let x = -1100; x <= 1100; x += 12) for (let z = -1100; z <= 0; z += 12) {
    const r = Math.hypot(x, z);
    if (sectorOf(x, z) !== 2 || r < 620 || r > 1100) continue;
    const h = w.geo.height(x, z);
    if (h < -0.3 && h > -1.5) {
      wet++;
      surf.fill(0);
      groundColor(w.geo, x, z, h, 0, c, surf);
      expect(surf[4]).toBe(0);
    } else if (h > 2 && h < 15) {
      dry++;
      surf.fill(0);
      groundColor(w.geo, x, z, h, 0, c, surf);
      if (surf[4] > 0.3) snowyDry++;
    }
  }
  expect(wet).toBeGreaterThan(100);
  // (the patches still lie on the low ground beside the water)
  expect(snowyDry).toBeGreaterThan(dry * 0.1);
});

it('snow does not lie on a face: steep snowy ground is bare rock, ledges and crests keep their snow', () => {
  // level snow and an easy slope keep all of it; a wall of it is all rock; between, some of each
  expect(bareFace(1, 1)).toBe(0);
  expect(bareFace(FACE.lies, 1)).toBe(0);
  expect(bareFace(FACE.steep, 1)).toBe(1);
  expect(bareFace(0.3, 1)).toBe(1);
  const half = bareFace((FACE.steep + FACE.lies) / 2, 1);
  expect(half).toBeGreaterThan(0.3);
  expect(half).toBeLessThan(0.7);
  // ground with no snow in it is left as it was, however steep
  expect(bareFace(0.3, 0)).toBe(0);
  expect(bareFace(0.3, FACE.snow[0])).toBe(0);
  // a slope of 45 degrees is well on the way to bare, so the walls of a range read as rock
  expect(bareFace(Math.SQRT1_2, 1)).toBeGreaterThan(0.5);

  // the drawn ground does the same sum, and a bare face loses its snow and takes the stone's colour
  const w = new World(7, { headless: true, populate: false });
  const mesh = buildTerrain(w.geo, 40);
  const lib = THREE.ShaderLib.lambert;
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  (mesh.material as THREE.Material).onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  const f = s.fragmentShader;
  expect(f).toContain(`const float FACE_LO = ${FACE.steep.toFixed(2)}, FACE_HI = ${FACE.lies.toFixed(2)};`);
  expect(f).toContain(`smoothstep(${FACE.snow[0].toFixed(2)}, ${FACE.snow[1].toFixed(2)}, vMade.y)`);
  expect(f).toContain('float rocky = max(vMade.x, face);');
  expect(f).toContain(`vMade.y * (1.0 - ${FACE.sheds.toFixed(2)} * face)`);

  // and the land has such ground for it to work on: in the range at the world's edge, snowy ground that
  // stands steep and snowy ground that lies easy are both common
  const c = new THREE.Color(), surf = new Float32Array(6);
  let bare = 0, white = 0, e = 3;
  for (let x = 900; x < 1200; x += 12) for (let z = 300; z < 600; z += 12) {
    const h = w.geo.height(x, z);
    groundColor(w.geo, x, z, h, 0, c, surf);
    if (surf[4] < 0.5) continue;
    const dx = (w.geo.height(x + e, z) - w.geo.height(x - e, z)) / (2 * e), dz = (w.geo.height(x, z + e) - w.geo.height(x, z - e)) / (2 * e);
    const face = bareFace(1 / Math.hypot(dx, 1, dz), surf[4]);
    if (face > 0.5) bare++; else if (face < 0.1) white++;
  }
  expect(bare).toBeGreaterThan(30);
  expect(white).toBeGreaterThan(30);
});
