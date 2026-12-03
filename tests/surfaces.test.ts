import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Tile } from '../src/render/groundTex';
import { planks, plaster, roofTiles, roughStone, shingles, slates, straw, weathered } from '../src/render/surfaceTex';
import { surfaceMaterial, tint } from '../src/render/surfaces';

const PAINTERS: [string, () => Tile][] = [
  ['roofTiles', roofTiles], ['shingles', shingles], ['plaster', plaster], ['planks', planks],
  ['roughStone', roughStone], ['weathered', weathered], ['straw', straw], ['slates', slates],
];

/** The mean change in a channel between two neighbouring columns (or rows) of a tile. */
function step(t: Tile, ch: number, a: number, b: number, rows: boolean) {
  let sum = 0;
  for (let k = 0; k < t.size; k++) {
    const i = rows ? a * t.size + k : k * t.size + a, j = rows ? b * t.size + k : k * t.size + b;
    sum += Math.abs(t.data[i * 4 + ch] - t.data[j * 4 + ch]);
  }
  return sum / t.size;
}

it('building surfaces tile: no seam where one copy meets the next', () => {
  for (const [name, paint] of PAINTERS) {
    const t = paint();
    expect(t.data.length, name).toBe(t.size * t.size * 4);
    for (const rows of [false, true]) {
      // the sharpest step anywhere inside the image: a joint between boards, the edge of a course
      let inside = 0;
      for (let k = 0; k < t.size - 1; k++) inside = Math.max(inside, step(t, 0, k, k + 1, rows));
      expect(step(t, 0, t.size - 1, 0, rows), `${name} ${rows ? 'rows' : 'columns'}`).toBeLessThanOrEqual(inside + 1);
    }
  }
});

it('each surface is the colour of what it stands for, with enough going on to read as a material', () => {
  const mean = (t: Tile) => {
    const m = [0, 0, 0];
    for (let i = 0; i < t.size * t.size; i++) for (let k = 0; k < 3; k++) m[k] += t.data[i * 4 + k];
    return m.map(v => v / (t.size * t.size));
  };
  const spread = (t: Tile) => {
    const m = mean(t)[0];
    let s = 0;
    for (let i = 0; i < t.size * t.size; i++) s += (t.data[i * 4] - m) ** 2;
    return Math.sqrt(s / (t.size * t.size));
  };
  // clay is red; shakes and boards are brown; limewash is pale and warm; stone is grey
  const [tr, tg, tb] = mean(roofTiles());
  expect(tr).toBeGreaterThan(tg * 1.5); expect(tg).toBeGreaterThan(tb);
  const [pr, , pb] = mean(plaster());
  expect(pr).toBeGreaterThan(180); expect(pr).toBeGreaterThan(pb);
  const [sr, sg, sb] = mean(roughStone());
  expect(Math.max(sr, sg, sb) - Math.min(sr, sg, sb)).toBeLessThan(18);
  expect(mean(planks())[0]).toBeLessThan(130);
  for (const [name, paint] of PAINTERS) {
    const t = paint();
    expect(spread(t), name).toBeGreaterThan(name === 'weathered' ? 3 : 8);
    for (let i = 3; i < t.data.length; i += 4) if (t.data[i] !== 255) throw new Error(`${name} is not opaque`);
  }
  // snow lies on the shingles, but not over most of them
  const sh = shingles();
  let snow = 0;
  for (let i = 0; i < sh.size * sh.size; i++) if (sh.data[i * 4 + 2] > 200) snow++;
  expect(snow / (sh.size * sh.size)).toBeGreaterThan(0.015);
  expect(snow / (sh.size * sh.size)).toBeLessThan(0.3);
});

it('a surface material shares one image per kind and takes a colour for each piece', () => {
  const a = surfaceMaterial('stone'), b = surfaceMaterial('stone', '#c2beb8'), c = surfaceMaterial('tiles', '#ffffff', true);
  const uniforms = (m: THREE.Material) => {
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('surfMap');
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
    return shader.uniforms;
  };
  expect(uniforms(a).surfMap.value).toBe(uniforms(b).surfMap.value);
  expect(uniforms(c).surfMap.value).not.toBe(uniforms(a).surfMap.value);
  expect(c.vertexColors).toBe(true);
  expect(a.vertexColors).toBe(false);
  // programs differ only by whether pieces carry a colour, so kinds share a compiled shader
  expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
  expect(a.customProgramCacheKey()).not.toBe(c.customProgramCacheKey());
  const g = tint(new THREE.BoxGeometry(1, 1, 1), '#ff0000');
  expect(g.attributes.color.count).toBe(g.attributes.position.count);
  expect([g.attributes.color.getX(5), g.attributes.color.getY(5), g.attributes.color.getZ(5)]).toEqual([1, 0, 0]);
});
