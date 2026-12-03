import * as THREE from 'three';
import type { Tile } from './groundTex';
import { planks, plaster, roofTiles, roughStone, shingles, slates, straw, weathered } from './surfaceTex';

/** What a building's face is made of. */
export type Surface = 'tiles' | 'shingles' | 'slate' | 'plaster' | 'planks' | 'stone' | 'weathered' | 'straw';

/** The painter of each surface, and how many metres one repeat of it covers, across and up. */
const SURFACES: Record<Surface, { paint: () => Tile; span: [number, number] }> = {
  tiles: { paint: roofTiles, span: [1.8, 2.1] },
  shingles: { paint: shingles, span: [2.3, 1.9] },
  slate: { paint: slates, span: [2.8, 2.4] },
  plaster: { paint: plaster, span: [4.5, 4.5] },
  planks: { paint: planks, span: [2.1, 2.6] },
  stone: { paint: roughStone, span: [3.2, 3.2] },
  weathered: { paint: weathered, span: [1.6, 1.6] },
  straw: { paint: straw, span: [1.7, 2.2] },
};

const maps = new Map<Surface, THREE.DataTexture>();
function mapOf(kind: Surface) {
  let t = maps.get(kind);
  if (!t) {
    const { data, size } = SURFACES[kind].paint();
    t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    maps.set(kind, t);
  }
  return t;
}

/**
 * A lit material that lays a painted surface on whatever wears it, by where each face stands in
 * the world rather than by UVs: across a wall and up it; along the eave and up the slope on a
 * roof; north and east on a floor. So courses of tile run level along any roof, however the
 * house is turned, and nothing needs unwrapping. `color` tints the whole surface; with `tinted`
 * each piece of geometry also carries its own colour, so one house can differ from the next.
 */
export function surfaceMaterial(kind: Surface, color: THREE.ColorRepresentation = '#ffffff', tinted = false) {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true, vertexColors: tinted });
  const map = { value: mapOf(kind) }, span = { value: new THREE.Vector2(...SURFACES[kind].span) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.surfMap = map;
    shader.uniforms.surfSpan = span;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfP; varying vec3 vSurfN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 surfAt = vec4(transformed, 1.0);
        vec3 surfFacing = objectNormal;
        #ifdef USE_INSTANCING
          // each instance stands in its own place, so its surface is its own too
          surfAt = instanceMatrix * surfAt;
          surfFacing = mat3(instanceMatrix) * surfFacing;
        #endif
        vSurfP = (modelMatrix * surfAt).xyz;
        vSurfN = mat3(modelMatrix) * surfFacing;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D surfMap; uniform vec2 surfSpan; varying vec3 vSurfP; varying vec3 vSurfN;')
      .replace('#include <map_fragment>', `
        vec3 sn = normalize(vSurfN);
        float steep = sqrt(max(1.0 - sn.y * sn.y, 0.0));
        vec2 across = steep > 0.0001 ? sn.xz / steep : vec2(1.0, 0.0);
        // a face that stands or slopes: along it, and up it by the length of the slope
        vec2 suv = vec2(dot(vSurfP.xz, vec2(-across.y, across.x)), vSurfP.y / max(steep, 0.25));
        if (steep < 0.3) suv = vSurfP.xz;
        diffuseColor.rgb *= texture2D(surfMap, suv / surfSpan).rgb;`);
  };
  m.customProgramCacheKey = () => `surface:${tinted}`;
  return m;
}

/** Gives a piece of geometry one colour all over, for a `tinted` surface to multiply in. */
export function tint<T extends THREE.BufferGeometry>(g: T, color: THREE.ColorRepresentation): T {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
