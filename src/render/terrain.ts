import * as THREE from 'three';
import { Geo, REALM_DEFS, WORLD_R, FRONTIER_R, sectorOf, roadDist, SITES, WATER_Y } from '../game/geo';
import { fbm, smoothstep, lerp } from '../game/noise';
import { groundDetail, paving, type Tile } from './groundTex';

const tmp = new THREE.Color();
const A = new THREE.Color(), B = new THREE.Color();

/** What a realm paves its squares with: the stone, and what lies in the joints between stones. */
export const PAVING = [
  { stone: '#b0a48c', joint: '#6f6654', scale: 1 }, // Valmora: broad pale flags
  { stone: '#8c917d', joint: '#4a5c36', scale: 2.1 }, // Eldwyn: small river cobbles, moss between
  { stone: '#787c82', joint: '#d9e0e4', scale: 1.45 }, // Hroth: dark slate with snow in the cracks
];

/**
 * Ground colour at a point: realm biome, height, slope, roads and plazas. With `surf`, also says
 * what the ground there is made of, as six weights: paving of each realm, then rock, snow, earth.
 */
export function groundColor(geo: Geo, x: number, z: number, h: number, slope: number, out: THREE.Color, surf?: Float32Array | number[]) {
  let wRock = 0, wSnow = 0, wEarth = 0;
  const wPaved = [0, 0, 0];
  const r = Math.hypot(x, z);
  const sector = sectorOf(x, z);
  const home = smoothstep(FRONTIER_R - 40, FRONTIER_R + 60, r);
  const n = fbm(x / 35, z / 35, geo.seed + 91);
  const n2 = fbm(x / 140, z / 140, geo.seed + 92);
  // frontier: dry, trampled grass
  A.set('#7f8a4a').lerp(tmp.set('#6b7a3e'), n);
  if (home > 0) {
    if (sector === 0) B.set('#6f9a45').lerp(tmp.set('#8fae55'), n); // Valmora: bright meadow
    else if (sector === 1) B.set('#3f6e33').lerp(tmp.set('#557f3a'), n); // Eldwyn: deep forest floor
    else B.set('#7c8770').lerp(tmp.set('#a3ab98'), n); // Hroth: tundra
    A.lerp(B, home);
  }
  out.copy(A);
  // Finer patches: lighter and darker swathes of grass, clover in the meadows, worn earth
  const n3 = fbm(x / 9, z / 9, geo.seed + 93);
  out.multiplyScalar(0.92 + n3 * 0.16);
  if (home > 0.5 && sector !== 2 && n3 > 0.66) out.lerp(tmp.set(sector === 0 ? '#5d8c3c' : '#35612c'), (n3 - 0.66) * 1.6);
  if (n3 < 0.28) out.lerp(tmp.set('#8a7a55'), (0.28 - n3) * 1.4);
  if (n2 > 0.62) out.lerp(tmp.set(sector === 2 && home > 0.5 ? '#c8cfd6' : '#9a9a55'), (n2 - 0.62) * 1.5);
  // beaches and mud by water
  if (h < 1.6) { out.lerp(tmp.set(sector === 2 ? '#8c8b86' : '#b9a878'), smoothstep(1.6, 0.4, h)); wEarth = smoothstep(1.6, 0.4, h) * 0.8; }
  if (h < -0.2) out.lerp(tmp.set('#5d5a48'), 0.6);
  // rock on steep ground and mountains
  const rock = smoothstep(0.55, 1.0, slope) + smoothstep(28, 60, h) * 0.9;
  if (rock > 0) { out.lerp(tmp.set(n > 0.5 ? '#807a72' : '#6e6a64'), Math.min(1, rock)); wRock = Math.min(1, rock); }
  // snow: high everywhere, lower in Hroth
  const snowLine = sector === 2 && home > 0.4 ? 22 : 62;
  const snow = smoothstep(snowLine, snowLine + 14, h + n * 8);
  if (snow > 0) { wSnow = snow * (1 - smoothstep(0.9, 1.3, slope) * 0.6); out.lerp(tmp.set('#eef2f5'), wSnow); }
  if (sector === 2 && home > 0.7 && h < snowLine) { const patch = smoothstep(0.55, 0.8, n) * 0.7; out.lerp(tmp.set('#dfe6ea'), patch); wSnow = Math.max(wSnow, patch); }
  // roads
  const rd = roadDist(x, z);
  if (rd < 5.5) { const worn = 1 - smoothstep(2.2, 5.5, rd); out.lerp(tmp.set('#9b8463'), worn * 0.9); wEarth = Math.max(wEarth, worn); wSnow *= 1 - worn; }
  // plazas in towns, keeps and gates
  for (const s of SITES) {
    const d = Math.hypot(x - s.x, z - s.z);
    const pr = s.kind === 'town' ? 22 : s.kind === 'gate' ? 16 : 0;
    if (pr && d < pr + 4) {
      const paved = 1 - smoothstep(pr - 3, pr + 4, d), realm = s.realm < 0 ? sector : s.realm;
      out.lerp(tmp.set(PAVING[realm].stone), paved * 0.85);
      wPaved[realm] = Math.max(wPaved[realm], paved);
      wSnow *= 1 - paved; wEarth *= 1 - paved;
    }
    if (s.kind === 'keep' && d < 34) { const yard = 1 - smoothstep(20, 34, d); out.lerp(tmp.set('#8f8163'), yard * 0.6); wEarth = Math.max(wEarth, yard); wSnow *= 1 - yard * 0.7; }
  }
  if (surf) { surf[0] = wPaved[0]; surf[1] = wPaved[1]; surf[2] = wPaved[2]; surf[3] = wRock * (1 - wSnow); surf[4] = wSnow; surf[5] = wEarth; }
  return out;
}

export const TERRAIN_SEGS = 400;

/**
 * Height of the drawn ground at a point: the terrain mesh is flat between its vertices, so things
 * planted on it (grass) use this rather than the smooth height function, or they float on hills.
 */
export function groundY(geo: Geo, x: number, z: number, segs = TERRAIN_SEGS) {
  const cell = (WORLD_R * 2) / segs;
  const gx = (x + WORLD_R) / cell, gz = (z + WORLD_R) / cell;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const u = gx - ix, v = gz - iz;
  const at = (i: number, j: number) => geo.height(-WORLD_R + i * cell, -WORLD_R + j * cell);
  // PlaneGeometry splits each cell along the diagonal from (i, j+1) to (i+1, j)
  if (u + v <= 1) {
    const a = at(ix, iz);
    return a + (at(ix + 1, iz) - a) * u + (at(ix, iz + 1) - a) * v;
  }
  const c = at(ix + 1, iz + 1);
  return c + (at(ix, iz + 1) - c) * (1 - u) + (at(ix + 1, iz) - c) * (1 - v);
}

export function buildTerrain(geo: Geo, segs = TERRAIN_SEGS): THREE.Mesh {
  const size = WORLD_R * 2;
  const geom = new THREE.PlaneGeometry(size, size, segs, segs);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const heights = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    let h = geo.height(x, z);
    if (r > WORLD_R - 20) h = Math.max(h, lerp(h, 140, smoothstep(WORLD_R - 20, WORLD_R * 1.05, r)));
    heights[i] = h;
    pos.setY(i, h);
  }
  geom.computeVertexNormals();
  const nor = geom.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(n * 3);
  const paved = new Float32Array(n * 3), made = new Float32Array(n * 3), surf = new Float32Array(6);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const slope = Math.sqrt(1 - Math.min(1, nor.getY(i) ** 2)) / Math.max(0.05, nor.getY(i));
    groundColor(geo, x, z, heights[i], slope, c, surf);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    paved.set(surf.subarray(0, 3), i * 3);
    made.set(surf.subarray(3, 6), i * 3);
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('paved', new THREE.BufferAttribute(paved, 3));
  geom.setAttribute('made', new THREE.BufferAttribute(made, 3));
  // Ground detail tiles every few metres, so the ground has grain between the 6 m vertices.
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) uv.setXY(i, pos.getX(i) / DETAIL_M, pos.getZ(i) / DETAIL_M);
  const m = groundMaterial();
  const mesh = new THREE.Mesh(geom, m);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  mesh.userData.map = mapImage(segs + 1, colors, nor, heights);
  mesh.userData.heights = heights;
  mesh.userData.segs = segs;
  return mesh;
}

const DETAIL_M = 7;

const texture = (t: Tile) => {
  const tex = new THREE.DataTexture(t.data, t.size, t.size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
};

/**
 * The ground's material. Each vertex says what the ground is made of there; the shader lays the
 * matching surface over the vertex colour and tears the edge between two surfaces with noise, so
 * paving ends in a ragged line of stones and snow lies in the hollows of a rock face, though the
 * vertices are six metres apart.
 */
function groundMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: texture(groundDetail()) });
  const stones = texture(paving());
  const lin = (hex: string) => new THREE.Color(hex);
  m.onBeforeCompile = (s) => {
    s.uniforms.paving = { value: stones };
    s.uniforms.stone = { value: PAVING.map((p) => lin(p.stone)) };
    s.uniforms.joint = { value: PAVING.map((p) => lin(p.joint)) };
    s.uniforms.stoneScale = { value: new THREE.Vector3(...PAVING.map((p) => p.scale)) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 paved; attribute vec3 made;
        varying vec3 vPaved; varying vec3 vMade; varying vec3 vGround; varying float vSteep;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPaved = paved; vMade = made; vGround = position;
        vSteep = 1.0 - smoothstep(0.86, 0.985, normal.y);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D paving; uniform vec3 stone[3]; uniform vec3 joint[3]; uniform vec3 stoneScale;
        varying vec3 vPaved; varying vec3 vMade; varying vec3 vGround; varying float vSteep;
        // where a surface's share of the ground, torn by noise, says it has taken over
        float torn(float share, float tear) { return smoothstep(0.38, 0.6, share + (tear - 0.5) * 0.85) * step(0.02, share); }`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        vec2 gp = vGround.xz;
        vec4 fine = texture2D(map, vMapUv);
        // the same image far larger, to break the repeat and to shape the big ragged edges
        vec4 wide = texture2D(map, vMapUv * 0.173 + vec2(0.37, 0.11));
        float tear = wide.a * 0.62 + fine.a * 0.38;
        float seen = length(vViewPosition);
        vec3 ground = vColor.rgb;
        // grass and whatever else is not named: the grain it always had
        vec3 c = ground * fine.r * (0.94 + 0.12 * wide.a);
        // packed earth and pebbles: roads, keep yards, strands
        float earth = torn(vMade.z, tear);
        c = mix(c, ground * fine.b * 1.12, earth);
        // paving, in the stone of the realm whose square this is
        float share = max(vPaved.x, max(vPaved.y, vPaved.z));
        float size = vPaved.y > vPaved.x ? (vPaved.y > vPaved.z ? stoneScale.y : stoneScale.z) : (vPaved.x > vPaved.z ? stoneScale.x : stoneScale.z);
        vec4 flag = texture2D(paving, gp / 6.0 * size);
        vec3 rockCol = (vPaved.x * stone[0] + vPaved.y * stone[1] + vPaved.z * stone[2]) / max(share, 0.001);
        vec3 jointCol = (vPaved.x * joint[0] + vPaved.y * joint[1] + vPaved.z * joint[2]) / max(share, 0.001);
        // toward its edge the square breaks up: grass in the joints first, then single stones
        float laid = torn(share - flag.g * 0.3 * (1.0 - share), mix(tear, flag.b, 0.45));
        vec3 floorCol = mix(rockCol * (0.72 + 0.62 * flag.r) * (0.95 + 0.1 * wide.a), jointCol, flag.g * 0.85);
        c = mix(c, floorCol, laid);
        // rock: its beds run level across a cliff face, and lie flat where the ground is flat
        // (thin beds near to, and great ones that still show from across the valley)
        float lift = vGround.y + (wide.a - 0.5) * 3.0;
        float great = texture2D(map, vec2((gp.x - gp.y) * 0.017, lift * 0.043)).g;
        float face = texture2D(map, vec2((gp.x + gp.y) * 0.083, lift * 0.19)).g * 0.55 + great * 0.45;
        float flat_ = texture2D(map, vMapUv * 0.61 + vec2(0.2, 0.7)).g;
        float bed = mix(flat_, face, vSteep);
        bed = clamp((bed - 0.82) * 2.2 + 0.82, 0.0, 1.3);
        float stony = torn(vMade.x, tear);
        // one great bed runs warm, the next cool
        vec3 seam = mix(vec3(0.94, 0.95, 1.0), vec3(1.07, 1.0, 0.9), smoothstep(0.75, 0.98, great));
        c = mix(c, mix(ground, vec3(0.42, 0.4, 0.375), 0.35) * seam * (0.5 + 0.72 * bed) * (0.92 + 0.16 * wide.a), stony);
        // snow: lies deepest in hollows and on ledges, drifts in soft swells, and glitters close by
        float snowy = torn(vMade.y + (0.78 - bed) * 0.9 * stony, tear);
        float drift = wide.a * 0.7 + fine.a * 0.3;
        vec3 snow = mix(vec3(0.8, 0.86, 0.95), vec3(1.0), smoothstep(0.25, 0.7, drift)) * mix(ground, vec3(0.93, 0.95, 0.97), 0.5);
        vec2 cell = floor(gp * 9.0);
        float pick = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 look = vViewPosition / max(seen, 0.001);
        float glint = step(0.72, pick) * pow(fract(pick * 17.0 + look.x * 9.0 + look.y * 6.0 + look.z * 4.0), 24.0) * (1.0 - smoothstep(8.0, 34.0, seen));
        c = mix(c, snow + glint * 0.7, snowy);
        diffuseColor.rgb *= c;`);
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/** A top-down painted map of the world, from the terrain's own colours with hill shading. */
function mapImage(n: number, colors: Float32Array, nor: THREE.BufferAttribute, heights: Float32Array): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const shadeF = 0.75 + 0.45 * (nor.getX(i) * -0.6 + nor.getY(i) * 0.6 + nor.getZ(i) * -0.5);
    const water = heights[i] < 0;
    const r = water ? 0.23 : colors[i * 3] * shadeF, gg = water ? 0.45 : colors[i * 3 + 1] * shadeF, b = water ? 0.6 : colors[i * 3 + 2] * shadeF;
    // colours are linear; the canvas wants sRGB
    img.data[i * 4] = Math.min(255, Math.pow(r, 1 / 2.2) * 255);
    img.data[i * 4 + 1] = Math.min(255, Math.pow(gg, 1 / 2.2) * 255);
    img.data[i * 4 + 2] = Math.min(255, Math.pow(b, 1 / 2.2) * 255);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * The water: one disc, shaded by depth. Depth comes from the terrain's own heights, baked once
 * into a small texture, so the shallows over a beach are warm and clear, deep water cool and
 * dark, and a thin broken line of foam follows the real shoreline. Two slow ripple directions
 * cross to catch the sun, fading with distance and in the evening.
 */
export function buildWater(heights?: Float32Array, segs = TERRAIN_SEGS): THREE.Mesh {
  const g = new THREE.CircleGeometry(WORLD_R * 1.1, 64);
  g.rotateX(-Math.PI / 2);
  // depth below the water line, -8..+8 m mapped to 0..1 (0.5 at the shore)
  const n = segs + 1;
  const data = new Uint8Array(n * n);
  if (heights) for (let i = 0; i < n * n; i++) data[i] = Math.max(0, Math.min(255, Math.round((0.5 + (WATER_Y - heights[i]) / 16) * 255)));
  else data.fill(255);
  const depthMap = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter;
  depthMap.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      depthMap: { value: null }, time: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
      light: { value: 1 }, sunCol: { value: new THREE.Color('#fff3dc') },
      shallow: { value: new THREE.Color('#5f9e96') }, deep: { value: new THREE.Color('#1a4a6a') }, foam: { value: new THREE.Color('#f4f7f2') },
      worldR: { value: WORLD_R },
    }]),
    vertexShader: `varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D depthMap; uniform float time; uniform vec3 sunDir; uniform float light; uniform vec3 sunCol;
      uniform vec3 shallow; uniform vec3 deep; uniform vec3 foam; uniform float worldR;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        vec2 uv = (vWorld.xz + worldR) / (2.0 * worldR);
        float depth = (texture2D(depthMap, uv).r - 0.5) * 16.0;
        if (depth < -0.25) discard; // under the land
        vec2 p = vWorld.xz;
        // two slow, crossing ripple trains and a little noise to break their regularity
        float a1 = dot(p, vec2(0.21, 0.13)) + time * 0.9, a2 = dot(p, vec2(-0.09, 0.24)) + time * 0.7;
        float n1 = vnoise(p * 0.15 + time * 0.08);
        vec3 nrm = normalize(vec3(-(0.21 * cos(a1) * 0.12 - 0.09 * cos(a2) * 0.1) + (n1 - 0.5) * 0.08, 1.0, -(0.13 * cos(a1) * 0.12 + 0.24 * cos(a2) * 0.1) + (n1 - 0.5) * 0.08));
        // colour by depth: warm and clear over the shallows, cool and dark out deep
        float k = smoothstep(0.1, 2.6, depth);
        vec3 col = mix(shallow, deep, k);
        float alpha = mix(0.22, 0.9, smoothstep(0.0, 2.2, depth));
        // the sun's glint off the ripples, quieter far away and low in the sky
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 V = toEye / dist, H = normalize(normalize(sunDir) + V);
        float glint = pow(max(dot(nrm, H), 0.0), 90.0) * smoothstep(0.0, 0.35, sunDir.y) * (1.0 - smoothstep(40.0, 260.0, dist));
        // a little sky in the water at a glancing angle
        float fres = pow(1.0 - max(dot(V, nrm), 0.0), 4.0);
        col = mix(col, vec3(0.55, 0.68, 0.82) * light, fres * 0.2);
        col *= 0.35 + 0.65 * light;
        col += sunCol * glint * 0.8;
        // a thin, broken line of foam along the shore
        float fringe = 1.0 - smoothstep(0.03, 0.18, abs(depth - 0.07));
        float broken = smoothstep(0.5, 0.75, vnoise(p * 2.2 + vec2(time * 0.2, 0.0))) * (0.7 + 0.3 * sin(time * 1.3 + p.x * 0.4));
        float f = fringe * broken * (1.0 - smoothstep(80.0, 220.0, dist));
        col = mix(col, foam * (0.45 + 0.55 * light), f * 0.85);
        alpha = max(alpha, f * 0.85);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.depthMap.value = depthMap;
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = WATER_Y;
  mesh.name = 'water';
  return mesh;
}

export { REALM_DEFS };
