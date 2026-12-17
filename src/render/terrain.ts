import * as THREE from 'three';
import { CLOUD_SHADOW_GLSL, cloudShadow, wind } from './props';
import { Geo, REALM_DEFS, WORLD_R, FRONTIER_R, sectorOf, roadDist, SITES, WATER_Y } from '../game/geo';
import { fbm, smoothstep, lerp, vnoise } from '../game/noise';
import { flags, groundDetail, paving, type Tile } from './groundTex';
import { CLOUDS_GLSL } from './sky';
import { woodAt } from './woods';
import { FIELD_GROUND, fieldAt } from './fields';
import { wetness } from './weather';
import { churned } from './churn';
import { SPRINGS } from '../game/springs';

const tmp = new THREE.Color();
const A = new THREE.Color(), B = new THREE.Color();

/** What a realm paves its squares with: the stone, what lies in the joints between stones, and how far the joints are drawn in (0 as painted, toward 1 a hairline). */
export const PAVING = [
  { stone: '#b0a48c', joint: '#6f6654', scale: 1, thin: 0 }, // Valmora: broad pale flags, laid in courses
  { stone: '#8c917d', joint: '#4a5c36', scale: 2.1, thin: 0.12 }, // Eldwyn: small river cobbles, moss between
  { stone: '#787c82', joint: '#d9e0e4', scale: 1.45, thin: 0.5 }, // Hroth: dark slate with snow in the cracks
];

/**
 * How much of a heather moor this spot is, 0 to 1. The moors lie in swathes over Hroth's open home
 * ground, a few dozen metres across, and stop at the trees. (Snow, roads and fields are for the
 * caller to rule out.)
 */
export function moorAt(geo: Geo, x: number, z: number, wood = woodAt(geo, x, z)): number {
  if (sectorOf(x, z) !== 2) return 0;
  const home = smoothstep(FRONTIER_R - 40, FRONTIER_R + 60, Math.hypot(x, z));
  if (home <= 0) return 0;
  const swathe = vnoise(x / 34, z / 34, geo.seed + 44) * 0.75 + vnoise(x / 11, z / 11, geo.seed + 45) * 0.25;
  return home * smoothstep(0.5, 0.6, swathe) * (1 - smoothstep(0.1, 0.6, wood));
}
const PEAT = new THREE.Color('#4b3e3a');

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
  // under thick trees little grass grows: last year's leaves lie there, and needles in the north
  const wood = woodAt(geo, x, z);
  if (wood > 0) {
    out.lerp(tmp.set(home > 0.5 ? (sector === 2 ? '#6c6a57' : sector === 1 ? '#3a4425' : '#56652f') : '#5f6638'), wood * (0.55 + 0.25 * n3));
    if (n3 < 0.5) out.lerp(tmp.set(sector === 2 && home > 0.5 ? '#5b5140' : '#56482c'), wood * (0.5 - n3) * 1.3);
  }
  // under a heather moor the ground is dark peat, which is what shows the moor from far off
  const moor = moorAt(geo, x, z, wood);
  if (moor > 0) out.lerp(PEAT, moor * (0.62 + 0.2 * n3));
  // farmland: the colour of the crop inside the fence, or of its stubble
  const farm = fieldAt(geo, x, z);
  if (farm) out.lerp(tmp.set(FIELD_GROUND[farm.field.crop][farm.field.cut ? 1 : 0]), smoothstep(0, 3, farm.edge) * (0.82 + 0.12 * n3));
  // beaches and mud by water
  if (h < 1.6) { out.lerp(tmp.set(sector === 2 ? '#8c8b86' : '#b9a878'), smoothstep(1.6, 0.4, h)); wEarth = smoothstep(1.6, 0.4, h) * 0.8; }
  if (h < -0.2) out.lerp(tmp.set('#5d5a48'), 0.6);
  // rock on steep ground and mountains
  const rock = smoothstep(0.55, 1.0, slope) + smoothstep(28, 60, h) * 0.9;
  if (rock > 0) { out.lerp(B.set('#6e6a64').lerp(tmp.set('#807a72'), smoothstep(0.35, 0.65, n)), Math.min(1, rock)); wRock = Math.min(1, rock); }
  // snow: high everywhere, lower in Hroth
  const snowLine = sector === 2 && home > 0.4 ? 22 : 62;
  const snow = smoothstep(snowLine, snowLine + 14, h + n * 8);
  if (snow > 0) { wSnow = snow * (1 - smoothstep(0.9, 1.3, slope) * 0.6); out.lerp(tmp.set('#eef2f5'), wSnow); }
  // (the low patches stop at the waterline: no snow lies on the bed of a lake; nor does it lie on heather)
  if (sector === 2 && home > 0.7 && h < snowLine) { const patch = smoothstep(0.52, 0.77, n) * 0.7 * smoothstep(WATER_Y - 0.2, WATER_Y + 0.8, h) * (1 - moor); out.lerp(tmp.set('#dfe6ea'), patch); wSnow = Math.max(wSnow, patch); }
  // round a hot spring the snow has drawn back: dark wet earth by the pool, then a band of green before the snow
  for (const s of geo.springs) {
    const dx = x - s.x, dz = z - s.z, reach = s.r + SPRINGS.melt + 2;
    if (dx * dx + dz * dz > reach * reach) continue;
    const d = Math.hypot(dx, dz) - s.r + (n3 - 0.5) * 3;
    const melt = 1 - smoothstep(SPRINGS.melt * 0.5, SPRINGS.melt, d);
    if (melt <= 0) continue;
    out.lerp(tmp.set('#5a623e'), melt * 0.7);
    out.lerp(tmp.set('#4c453c'), (1 - smoothstep(0.5, SPRINGS.melt * 0.5, d)) * 0.85);
    wSnow *= 1 - melt;
  }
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
  // round the keeps the turf is trodden to mud
  const mud = churned(geo, x, z);
  if (mud > 0) { out.lerp(tmp.set('#6a5137'), mud * 0.88); wEarth = Math.max(wEarth, mud); wSnow *= 1 - mud * 0.8; }
  if (surf) { surf[0] = wPaved[0]; surf[1] = wPaved[1]; surf[2] = wPaved[2]; surf[3] = wRock * (1 - wSnow); surf[4] = wSnow; surf[5] = wEarth; }
  return out;
}

export const TERRAIN_SEGS = 400;

/**
 * Snow does not lie on a face. `steep` and `lies` are how upright snowy ground stands (the y of its
 * normal) where it is all bare rock and where it keeps all its snow; `snow` is the share of snow in
 * the ground (the weight `groundColor` gives) from which a face shows at all, and at which in full;
 * `sheds` is how much of its snow a bare face loses.
 */
export const FACE = { steep: 0.62, lies: 0.82, snow: [0.1, 0.5], sheds: 0.85 };

/** How much of snowy ground standing this upright (the y of its normal) is bare rock: the terrain's shader does the same sum. */
export function bareFace(up: number, snow: number) {
  return (1 - smoothstep(FACE.steep, FACE.lies, up)) * smoothstep(FACE.snow[0], FACE.snow[1], snow);
}

/**
 * Height of the drawn ground at a point: the terrain mesh is flat between its vertices, so things
 * planted on it (grass) use this rather than the smooth height function, or they float on hills.
 */
export function groundY(geo: Geo, x: number, z: number, segs = TERRAIN_SEGS) {
  const cell = (WORLD_R * 2) / segs;
  const gx = (x + WORLD_R) / cell, gz = (z + WORLD_R) / cell;
  return triangleY(gx, gz, (i, j) => geo.height(-WORLD_R + i * cell, -WORLD_R + j * cell));
}

/** Use the actual rendered mesh heights when sampling a whole patch at once. */
export function groundSampler(heights: Float32Array, segs: number, frame = { x: 0, z: 0, half: WORLD_R }) {
  const cell = (frame.half * 2) / segs;
  const at = (i: number, j: number) => i < 0 || j < 0 || i > segs || j > segs ? NaN : heights[j * (segs + 1) + i];
  return (x: number, z: number) => triangleY((x - frame.x + frame.half) / cell, (z - frame.z + frame.half) / cell, at);
}

function triangleY(gx: number, gz: number, at: (i: number, j: number) => number) {
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const u = gx - ix, v = gz - iz;
  // PlaneGeometry splits each cell along the diagonal from (i, j+1) to (i+1, j)
  if (u + v <= 1) {
    const a = at(ix, iz);
    return a + (at(ix + 1, iz) - a) * u + (at(ix, iz + 1) - a) * v;
  }
  const c = at(ix + 1, iz + 1);
  return c + (at(ix, iz + 1) - c) * (1 - u) + (at(ix + 1, iz) - c) * (1 - v);
}

/**
 * A net laid on the drawn ground exactly, for whatever is painted over it (mud, a trodden yard):
 * `sub` times as fine as the terrain and split the same way, so no corner of it stands off the
 * ground or cuts under. `paint` gives a corner's colour into `out` and returns how opaque it is;
 * squares with nothing in them are left out. Returns flat lists of positions and RGBA colours.
 */
export function groundNet(geo: Geo, cx: number, cz: number, reach: number, paint: (x: number, z: number, out: THREE.Color) => number, lift = 0.035, sub = 2) {
  const cell = (WORLD_R * 2) / TERRAIN_SEGS / sub, pos: number[] = [], col: number[] = [];
  const i0 = Math.floor((cx - reach + WORLD_R) / cell), i1 = Math.ceil((cx + reach + WORLD_R) / cell);
  const j0 = Math.floor((cz - reach + WORLD_R) / cell), j1 = Math.ceil((cz + reach + WORLD_R) / cell);
  const wide = i1 - i0 + 1, count = wide * (j1 - j0 + 1), c = new THREE.Color();
  const high = new Float32Array(count), rgba = new Float32Array(count * 4);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = -WORLD_R + i * cell, z = -WORLD_R + j * cell, k = (j - j0) * wide + (i - i0);
    rgba[k * 4 + 3] = Math.max(0, paint(x, z, c));
    rgba[k * 4] = c.r; rgba[k * 4 + 1] = c.g; rgba[k * 4 + 2] = c.b;
    // the terrain's own corners are every `sub`th of these; the rest lie on its edges and faces
    high[k] = groundY(geo, x, z);
  }
  const corner = (i: number, j: number) => {
    const k = (j - j0) * wide + (i - i0);
    pos.push(-WORLD_R + i * cell, high[k] + lift, -WORLD_R + j * cell);
    col.push(rgba[k * 4], rgba[k * 4 + 1], rgba[k * 4 + 2], rgba[k * 4 + 3]);
  };
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const k = (j - j0) * wide + (i - i0);
    if (Math.max(rgba[k * 4 + 3], rgba[(k + 1) * 4 + 3], rgba[(k + wide) * 4 + 3], rgba[(k + wide + 1) * 4 + 3]) <= 0) continue;
    corner(i, j); corner(i, j + 1); corner(i + 1, j);
    corner(i + 1, j + 1); corner(i + 1, j); corner(i, j + 1);
  }
  return { pos, col };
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

/**
 * A square of ground other than the mainland (the Shattered Isles): `size` metres across, centred on
 * (cx, cz), with the mainland's ground material. `paint` gives a vertex's colour, how much of it is
 * bare rock and how much packed earth. Carries its own top-down map, like the mainland's.
 */
export function buildGround(height: (x: number, z: number) => number, paint: (x: number, z: number, h: number, slope: number, out: THREE.Color) => { rock: number; earth: number },
  cx: number, cz: number, size: number, segs: number): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(size, size, segs, segs);
  geom.rotateX(-Math.PI / 2);
  geom.translate(cx, 0, cz);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const n = pos.count, heights = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    heights[i] = height(pos.getX(i), pos.getZ(i));
    pos.setY(i, heights[i]);
  }
  geom.computeVertexNormals();
  const nor = geom.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(n * 3), made = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const slope = Math.sqrt(1 - Math.min(1, nor.getY(i) ** 2)) / Math.max(0.05, nor.getY(i));
    const { rock, earth } = paint(x, z, heights[i], slope, c);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    made[i * 3] = rock; made[i * 3 + 2] = earth;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('paved', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geom.setAttribute('made', new THREE.BufferAttribute(made, 3));
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) uv.setXY(i, pos.getX(i) / DETAIL_M, pos.getZ(i) / DETAIL_M);
  const mesh = new THREE.Mesh(geom, groundMaterial());
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  mesh.userData.map = mapImage(segs + 1, colors, nor, heights);
  mesh.userData.heights = heights;
  mesh.userData.segs = segs;
  return mesh;
}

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
  const stones = texture(paving()), coursed = texture(flags());
  const lin = (hex: string) => new THREE.Color(hex);
  m.onBeforeCompile = (s) => {
    s.uniforms.paving = { value: stones };
    s.uniforms.flags = { value: coursed };
    s.uniforms.uWind = wind;
    s.uniforms.uCloud = cloudShadow;
    s.uniforms.uWet = wetness;
    s.uniforms.stone = { value: PAVING.map((p) => lin(p.stone)) };
    s.uniforms.joint = { value: PAVING.map((p) => lin(p.joint)) };
    s.uniforms.stoneScale = { value: new THREE.Vector3(...PAVING.map((p) => p.scale)) };
    s.uniforms.jointThin = { value: new THREE.Vector3(...PAVING.map((p) => p.thin)) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 paved; attribute vec3 made;
        varying vec3 vPaved; varying vec3 vMade; varying vec3 vGround; varying vec3 vFacing; varying float vSteep;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPaved = paved; vMade = made; vGround = position; vFacing = normal;
        vSteep = 1.0 - smoothstep(0.86, 0.985, normal.y);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D paving; uniform sampler2D flags; uniform vec3 stone[3]; uniform vec3 joint[3]; uniform vec3 stoneScale; uniform vec3 jointThin;
        uniform float uWind; uniform float uCloud; uniform float uWet;
        ${CLOUD_SHADOW_GLSL}
        varying vec3 vPaved; varying vec3 vMade; varying vec3 vGround; varying vec3 vFacing; varying float vSteep;
        // a rock face is read across and up: across is z where it looks along x, and x where it looks along z
        #define ACROSS(sx, sy) mix(texture2D(map, vec2(vGround.x * (sx), vGround.y * (sy))), texture2D(map, vec2(vGround.z * (sx), vGround.y * (sy))), alongX)
        // smooth noise through space, for the shape of rock: drawn out upward it makes ribs up any face
        float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise3(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          return mix(mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
            mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
        }
        // where a surface's share of the ground, torn by noise, says it has taken over
        const float FACE_LO = ${FACE.steep.toFixed(2)}, FACE_HI = ${FACE.lies.toFixed(2)};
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
        // past the reach of the blades a meadow keeps its tufts and hollows as light and dark, so it never goes flat
        float beyond = smoothstep(40.0, 105.0, seen) * (1.0 - smoothstep(380.0, 760.0, seen));
        float tufts = texture2D(map, vMapUv * 0.41 + vec2(0.13, 0.57)).a;
        c *= 1.0 + beyond * ((tufts - 0.5) * 0.55 + (wide.a - 0.5) * 0.3);
        // packed earth and pebbles: roads, keep yards, strands
        float earth = torn(vMade.z, tear);
        c = mix(c, ground * fine.b * 1.12, earth);
        // paving, in the stone of the realm whose square this is
        float share = max(vPaved.x, max(vPaved.y, vPaved.z));
        float size = vPaved.y > vPaved.x ? (vPaved.y > vPaved.z ? stoneScale.y : stoneScale.z) : (vPaved.x > vPaved.z ? stoneScale.x : stoneScale.z);
        // Valmora lays flags in courses; the others fit their stones as they come
        vec4 fitted = texture2D(paving, gp / 6.0 * size), laidFlags = texture2D(flags, gp / 6.0);
        vec4 flag = vPaved.x >= max(vPaved.y, vPaved.z) ? laidFlags : fitted;
        vec3 rockCol = (vPaved.x * stone[0] + vPaved.y * stone[1] + vPaved.z * stone[2]) / max(share, 0.001);
        // no two stones came out of the quarry alike: some cooler, some warmer, a few iron-stained
        rockCol *= mix(vec3(0.94, 0.98, 1.05), vec3(1.07, 1.0, 0.9), flag.b) * (1.0 - 0.1 * smoothstep(0.86, 0.97, flag.b) * vec3(0.0, 0.5, 1.0));
        vec3 jointCol = (vPaved.x * joint[0] + vPaved.y * joint[1] + vPaved.z * joint[2]) / max(share, 0.001);
        // toward its edge the square breaks up: grass in the joints first, then single stones
        float laid = torn(share - flag.g * 0.3 * (1.0 - share), mix(tear, flag.b, 0.45));
        float thin = vPaved.y > vPaved.x ? (vPaved.y > vPaved.z ? jointThin.y : jointThin.z) : (vPaved.x > vPaved.z ? jointThin.x : jointThin.z);
        vec3 floorCol = mix(rockCol * (0.72 + 0.62 * flag.r) * (0.95 + 0.1 * wide.a), jointCol, smoothstep(thin, 1.0, flag.g) * 0.85);
        c = mix(c, floorCol, laid);
        // rock. Buttresses stand out between gullies that run up the face; each crest is an edge the light breaks on
        vec3 facing = normalize(vFacing);
        float alongX = facing.x * facing.x / max(facing.x * facing.x + facing.z * facing.z, 1e-4);
        // what is too fine to draw from far off fades out before it can shimmer
        float near = 1.0 - smoothstep(120.0, 380.0, seen), close = 1.0 - smoothstep(25.0, 90.0, seen), mid = 1.0 - smoothstep(260.0, 620.0, seen);
        // Rock breaks along planes. Two sets of them stand upright and cross; whatever way a face
        // looks, at least one set cuts it into ribs running up it. They wander a little with height.
        #define DICE(n) fract(sin((n) * 91.7) * 43758.5453)
        vec2 strike = vec2(dot(vGround.xz, vec2(0.8, 0.6)), dot(vGround.xz, vec2(-0.6, 0.8)));
        float wander = noise3(vGround * vec3(0.02, 0.012, 0.02) + 11.0);
        // buttresses: a sharp crest between two gullies that wind as they climb, some standing further out than others
        vec2 span = strike / vec2(23.0, 41.0) + wander * 1.4 + (noise3(vGround * vec3(0.09, 0.05, 0.09) + 1.7) - 0.5) * vec2(0.3, 0.2);
        vec2 which = floor(span), within = fract(span);
        vec2 crest = 1.0 - abs(2.0 * within - 1.0);
        // the crest stays an edge; the gully floor is worn round
        crest = crest * crest * 1.15 / (crest * crest + 0.15);
        float rib = 0.6 * crest.x * (0.4 + 0.6 * DICE(which.x)) + 0.4 * crest.y * (0.4 + 0.6 * DICE(which.y + 0.37));
        // its beds dip, swell and thin, and are thrown up or down from one buttress to the next, so none runs the length of the range
        vec2 thrown = smoothstep(0.0, 0.1, within);
        float fault = mix(DICE(which.x - 0.5), DICE(which.x + 0.5), thrown.x) * 8.0 + mix(DICE(which.y - 0.13), DICE(which.y + 0.87), thrown.y) * 8.0;
        float course = (vGround.y + vGround.x * 0.11 + vGround.z * 0.07 + fault + (noise3(vGround * 0.021 + 5.0) - 0.5) * 9.0) / 5.2;
        float layer = floor(course);
        // joints cut each bed into blocks, set a little forward or back; they stop at the bed above and
        // start again somewhere else, as the joints in a wall do
        vec2 cut = strike / vec2(4.3, 6.1) + wander * 0.7 + vec2(DICE(layer + 0.2), DICE(layer + 0.7)) * 3.0;
        // (from far off a block's edge is a slope, not a step: a step a hand wide would be drawn as a pencil line)
        float blunt = smoothstep(35.0, 190.0, seen);
        vec2 piece = floor(cut) + layer * 13.0, inPiece = fract(cut), step_ = smoothstep(0.44 - 0.3 * blunt, 0.56 + 0.3 * blunt, inPiece);
        vec2 jointed = step(0.6, vec2(DICE(piece.x + 0.31), DICE(piece.y + 0.83)));
        vec2 riser = mix(smoothstep(0.0, 1.0, inPiece), step_, jointed);
        float blocks = (mix(DICE(piece.x), DICE(piece.x + 1.0), riser.x) + mix(DICE(piece.y + 0.61), DICE(piece.y + 1.61), riser.y) - 1.0) * near;
        vec2 gap = (1.0 - smoothstep(0.0, 0.04, abs(inPiece - 0.5))) * jointed;
        float crack = max(gap.x, gap.y) * (1.0 - smoothstep(30.0, 110.0, seen));
        float up = fract(course);
        // a bed stands out as a wall, then weathers back to a ledge the next bed stands on; each has its own grey
        // (the harder the bed, the further it stands out)
        float hard = fract(sin(layer * 78.233) * 43758.5453);
        // a ledge stands proud where its bed is hard, and comes and goes along it; far off it flattens,
        // or every bed would cast the same shade and the face would read as stripes
        float along = noise3(vGround * vec3(0.03, 0.0, 0.03) + vec3(layer * 1.9 + 40.0, 0.0, 0.0));
        float ledge = (smoothstep(0.0, 0.55, up) - smoothstep(0.6, 1.0, up)) * (0.2 + 1.2 * hard * hard) * (0.3 + 0.7 * smoothstep(0.3, 0.7, along)) * (1.0 - 0.85 * smoothstep(50.0, 240.0, seen));
        // a block's step dies away at the top and bottom of its bed, where the next bed's blocks take over
        blocks *= smoothstep(0.0, 0.12 + 0.25 * blunt, up) * (1.0 - smoothstep(0.88 - 0.25 * blunt, 1.0, up));
        float tread = smoothstep(0.58, 0.75, up) * (1.0 - smoothstep(0.94, 1.0, up)) * smoothstep(0.3, 0.7, hard);
        // each bed has its own tone, which drifts along it: no bed keeps one shade from end to end
        float bedDrift = noise3(vGround * vec3(0.013, 0.0, 0.013) + vec3(layer * 3.7, 7.0, 0.0));
        float bedTone = mix(0.5, 0.5 + (fract(sin(layer * 12.9898) * 43758.5453) - 0.5) * 0.28 + (bedDrift - 0.5) * 0.8, mid);
        // the thin beds inside the great ones show near to; on level rock they lie flat
        // (within a few strides the same stone is read twice as fine: drawn at the far scale its
        // hairline cracks would be a hand wide underfoot, and stepped like a stair; and they catch the light less,
        // being hairlines)
        float nearBed = 1.0 - smoothstep(5.0, 16.0, seen);
        float flat_ = mix(texture2D(map, vMapUv * 0.61 + vec2(0.2, 0.7)).g, texture2D(map, vMapUv * 1.47 + vec2(0.6, 0.3)).g, nearBed);
        float bed = mix(flat_, mix(ACROSS(0.083, 0.19).g, ACROSS(0.19, 0.43).g, nearBed), vSteep);
        bed = mix(0.86, clamp((bed - 0.82) * 2.2 + 0.82, 0.0, 1.3), 0.15 + 0.85 * (1.0 - smoothstep(20.0, 110.0, seen)));
        // Snow does not lie on a face. Where snowy ground stands steep the rock comes through it, by the
        // lie of the mesh (which changes over tens of metres, so a far range is read by its shape: dark
        // faces, white ledges and a white cap) with a ragged edge.
        float face = (1.0 - smoothstep(FACE_LO, FACE_HI, normalize(vFacing).y + (tear - 0.5) * 0.07)) * smoothstep(${FACE.snow[0].toFixed(2)}, ${FACE.snow[1].toFixed(2)}, vMade.y);
        float rocky = max(vMade.x, face);
        // grass climbs the gullies and ledges at the foot of a face before the rock takes over
        float stony = torn(rocky + ((rib - 0.22) * 1.8 - tread * 0.25) * rocky * (1.0 - rocky) * 2.0, tear);
        // how far the rock stands out from the slope it is painted on, in metres: the light finds it below
        float relief = (rib * 7.0 + (wander - 0.5) * 5.0 + blocks * 0.45 + ledge * 0.6 * mid) * (0.08 + 0.92 * vSteep) + (bed - 0.86) * 0.04 * close * (1.0 - 0.6 * nearBed);
        vec3 stoneCol = mix(vec3(0.31, 0.3, 0.295), vec3(0.43, 0.4, 0.36), bedTone);
        // gullies lie darker than the buttresses, and water stains the steep parts
        float cleft = mix(1.0, (0.62 + 0.38 * smoothstep(0.0, 0.3, rib)) * (1.0 - 0.2 * crack), vSteep);
        // (streaks that hang down the face however far it leans back, so they are read across it and up
        // it as the rest of the rock is; and they come in runs, where the water finds its way over)
        vec2 wet = smoothstep(0.5, 0.8, vec2(noise3(vec3(vGround.x * 0.42, vGround.y * 0.05, 2.2)), noise3(vec3(vGround.z * 0.42, vGround.y * 0.05, 7.9))));
        float stain = 1.0 - 0.16 * mix(wet.x, wet.y, alongX) * smoothstep(0.4, 0.65, noise3(vGround * 0.03 + 9.0)) * vSteep * near;
        // (the ground's own colour is white there: the bare face takes the stone's)
        c = mix(c, mix(ground, stoneCol * 0.72, 0.55 + 0.45 * face) * (0.72 + 0.32 * bed) * cleft * stain * (0.92 + 0.16 * wide.a), stony);
        // snow: lies in gullies, on ledges and in hollows, drifts in soft swells, and glitters close by
        float hold = mix((0.78 - bed) * 0.9, tread * 0.4 * mid + (0.22 - rib) * 1.6, vSteep) * smoothstep(0.0, 0.25, vMade.y);
        float snowy = torn(vMade.y * (1.0 - ${FACE.sheds.toFixed(2)} * face) + hold * stony, tear);
        float drift = wide.a * 0.7 + fine.a * 0.3;
        vec3 snow = mix(vec3(0.8, 0.86, 0.95), vec3(1.0), smoothstep(0.25, 0.7, drift)) * mix(ground, vec3(0.93, 0.95, 0.97), 0.5);
        vec2 cell = floor(gp * 9.0);
        float pick = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 look = vViewPosition / max(seen, 0.001);
        float glint = step(0.72, pick) * pow(fract(pick * 17.0 + look.x * 9.0 + look.y * 6.0 + look.z * 4.0), 24.0) * (1.0 - smoothstep(8.0, 34.0, seen));
        c = mix(c, snow + glint * 0.7, snowy);
        // clouds cross the sun, and their shadows cross the land
        c *= 1.0 - uCloud * cloudShadow(vGround.xz, uWind);
        // rain darkens whatever it soaks
        c *= 1.0 - 0.24 * uWet;
        // and it stands on paving and in the ruts of a road, where it mirrors the sky at a low angle
        // (a film over all the stone, water in the joints, and pools where the square dips)
        float dip = 1.0 - smoothstep(0.34, 0.47, wide.a);
        float pool = max(laid * max(0.14 + 0.3 * flag.g, dip), earth * (1.0 - smoothstep(0.3, 0.44, tear)) * 0.8);
        float glance = 1.0 - max(dot(look, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0);
        float sheen = uWet * pool * (1.0 - snowy) * (1.0 - vSteep) * (0.05 + 0.95 * pow(glance, 5.0));
        diffuseColor.rgb *= c;`)
      .replace('#include <opaque_fragment>', `
        #ifdef USE_FOG
          // the horizon's colour is painted straight to the screen; bring it into the light the ground is lit in
          outgoingLight = mix(outgoingLight, pow(fogColor, vec3(2.2)) * vec3(0.6, 0.7, 0.86), min(sheen, 0.62));
        #endif
        #if NUM_POINT_LIGHTS > 0
          // Short-range lights reflected in puddles, using the same view-space lights as the ground.
          if (uWet * pool > 0.01 && seen < 48.0) {
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
              if (pointLights[i].distance > 7.0) continue;
              vec3 delta = pointLights[i].position + vViewPosition;
              float d2 = dot(delta, delta);
              if (d2 >= 49.0) continue;
              float gleam = max(0.0, dot(reflect(-look, normal), normalize(delta)));
              outgoingLight += pointLights[i].color * (0.035 * uWet * pool * pow(gleam, 18.0)
                * (1.0 - smoothstep(4.0, 49.0, d2)) / (2.0 + d2));
            }
          }
        #endif
        #include <opaque_fragment>`)
      // the relief tilts the face the light sees, pixel by pixel, though the ground itself is a smooth ramp
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          // only rock has relief; weighing its slope, not its height, keeps the edge of the rock from standing up as a step
          normal = normalize(abs(det) * normal - sign(det) * stony * (dFdx(relief) * r1 + dFdy(relief) * r2));
        }`);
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
 * The water: one disc. Its depth comes from the terrain's own heights, baked once into a small
 * texture, so the shallows over a beach are warm and clear and deep water cool and dark. On top of
 * that it mirrors what is above it, more the more glancing the view: the sky's colours, the clouds
 * where the sky has them, the dark of a bank across the water, and a broken lane of light toward a
 * low sun or moon. A swell rolls through on the wind with chop and ripples over it near the
 * camera; the waterline creeps up the strand and back, edged with foam. Nothing is rendered twice:
 * the sky is worked out again in the water's own shader.
 */
export function buildWater(heights?: Float32Array, segs = TERRAIN_SEGS, frame = { x: 0, z: 0, half: WORLD_R }, reach = frame.half * 1.1): THREE.Mesh {
  // beyond `frame` the depth is the frame's edge's, out to `reach`
  const g = new THREE.CircleGeometry(reach, 64);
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
      depthMap: { value: null }, time: { value: 0 },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) },
      light: { value: 1 }, dusk: { value: 0 }, night: { value: 0 }, overcast: { value: 0 }, sunCol: { value: new THREE.Color('#fff3dc') },
      skyTop: { value: new THREE.Color('#3f7fd6') }, skyHorizon: { value: new THREE.Color('#cfe2f2') },
      cloudLit: { value: new THREE.Color('#ffffff') }, cloudShade: { value: new THREE.Color('#aebbd4') },
      shallow: { value: new THREE.Color('#5f9e96') }, deep: { value: new THREE.Color('#1a4a6a') }, foam: { value: new THREE.Color('#f4f7f2') },
      frame: { value: new THREE.Vector3(frame.x, frame.z, frame.half) },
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
    fragmentShader: `uniform sampler2D depthMap; uniform float time; uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 sunCol;
      uniform float light; uniform float dusk; uniform float night;
      uniform vec3 skyTop; uniform vec3 skyHorizon; uniform vec3 cloudLit; uniform vec3 cloudShade;
      uniform vec3 shallow; uniform vec3 deep; uniform vec3 foam; uniform vec3 frame;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      ${CLOUDS_GLSL}
      // metres of water over the bed at a point; negative on land
      float depthAt(vec2 p) { return (texture2D(depthMap, (p - frame.xy + frame.z) / (2.0 * frame.z)).r - 0.5) * 16.0; }
      // one train of waves: adds its height to h and its slope to g
      void train(vec2 p, vec2 d, float len, float amp, float speed, inout float h, inout vec2 g) {
        float k = 6.2832 / len, ph = (dot(p, d) + time * speed) * k;
        h += amp * sin(ph);
        g += d * (amp * k * cos(ph));
      }
      vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
      void main() {
        vec2 p = vWorld.xz;
        float depth = depthAt(p);
        if (depth < -0.25) discard; // under the land
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 V = toEye / dist;
        // the wind's swell, with chop over it out to the middle distance and ripples close by
        vec2 w = normalize(vec2(0.8, 0.45));
        float h = 0.0; vec2 g = vec2(0.0);
        train(p, w, 23.0, 0.10, 2.6, h, g);
        train(p, turn(w, 0.5), 13.0, 0.055, 2.0, h, g);
        float hc = 0.0; vec2 gc = vec2(0.0);
        train(p, turn(w, -0.7), 5.3, 0.022, 1.3, hc, gc);
        train(p, turn(w, 1.1), 2.9, 0.012, 1.0, hc, gc);
        float mid = 1.0 - smoothstep(60.0, 220.0, dist);
        h += hc * mid; g += gc * mid;
        // waves die down over the shallows
        float open = 0.35 + 0.65 * smoothstep(0.0, 1.8, depth);
        h *= open; g *= open;
        float near = 1.0 - smoothstep(20.0, 70.0, dist);
        vec2 rp = p * 1.7 + w * time * 0.6;
        float r0 = noise(rp);
        g += vec2(noise(rp + vec2(0.35, 0.0)) - r0, noise(rp + vec2(0.0, 0.35)) - r0) * 0.24 * near;
        // rain pocks the surface with rings that spread and fade
        float pock = 0.0;
        if (overcast > 0.03 && near > 0.0) {
          for (int k = 0; k < 2; k++) {
            vec2 q = p * (0.55 + 0.27 * float(k)) + float(k) * 13.7;
            vec2 cell = floor(q);
            float pick = hash(cell + 0.5);
            float beat = time * (0.8 + 0.5 * pick) + pick * 9.0;
            // each drop falls somewhere new in its cell
            vec2 from = fract(q) - 0.5 - (vec2(hash(cell + floor(beat) * 1.7), hash(cell + floor(beat) * 2.3 + 5.0)) - 0.5) * 0.24;
            float age = fract(beat), r = length(from) - age * 0.36;
            float ring = sin(r * 46.0) * exp(-r * r * 260.0) * (1.0 - age);
            g += from / (length(from) + 1e-3) * ring * 0.5 * overcast * near;
            pock += max(ring, 0.0);
          }
        }
        vec3 nrm = normalize(vec3(-g.x, 1.0, -g.y));
        // the waterline creeps up the strand and back with the swell
        float wet = depth - (0.11 + 0.07 * sin(time * 0.9 + dot(p, w) * 0.25) + h * 0.3);
        // the water itself: warm and clear over the shallows, cool and dark out deep
        vec3 col = mix(shallow, deep, smoothstep(0.1, 2.6, depth)) * (0.35 + 0.65 * light);
        float alpha = mix(0.22, 0.9, smoothstep(0.0, 2.2, wet));
        // what it mirrors: the sky's own colours in the direction the surface throws the eye
        vec3 R = reflect(-V, nrm);
        R.y = abs(R.y) + 0.002;
        R = normalize(R);
        vec3 sun = normalize(sunDir), moon = normalize(moonDir);
        float up = clamp(R.y, 0.0, 1.0);
        vec3 sky = mix(skyHorizon, skyTop, pow(up, 0.42) * (1.0 - 0.6 * exp(-up * 11.0)));
        sky += vec3(1.0, 0.5, 0.25) * dusk * exp(-up * 6.0) * (0.18 + 1.1 * pow(max(dot(R, sun), 0.0), 2.5));
        float cover = heaps(R.xz / (up + 0.18) * 2.6) * (0.3 + 0.7 * smoothstep(0.01, 0.2, up));
        sky = mix(sky, mix(cloudShade, cloudLit, 0.72), cover * 0.95);
        // the sky paints straight to the screen; bring its colours into the light the water is lit in
        // (a mirror of water gives back a little less than it is shown, and less still under a low sun)
        sky = pow(sky, vec3(2.2)) * (0.86 - 0.22 * dusk);
        // where the eye is thrown low toward a bank, the water shows the bank's dark instead
        vec2 toward = normalize(R.xz + vec2(1e-5));
        float bank = max(1.0 - smoothstep(-0.6, 0.6, depthAt(p + toward * 9.0)), (1.0 - smoothstep(-0.6, 0.6, depthAt(p + toward * 26.0))) * 0.7);
        bank *= 1.0 - smoothstep(0.1, 0.5, up);
        sky = mix(sky, vec3(0.04, 0.075, 0.04) * (0.25 + 0.75 * light), bank * 0.85);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(V, nrm), 0.0), 5.0);
        col = mix(col, sky, fres);
        alpha = max(alpha, fres * 0.92);
        col += vec3(0.5, 0.56, 0.62) * (0.3 + 0.7 * light) * pock * overcast * near * 0.3;
        // crests catch the light, troughs fall a little dark
        col += vec3(0.5, 0.58, 0.62) * light * smoothstep(0.07, 0.17, h) * 0.09;
        col *= 1.0 - 0.07 * smoothstep(0.0, -0.15, h);
        // glints off wave faces, and the long broken lane of light toward a low sun or moon:
        // tight in bearing, loose in height, and shivered into glitter
        vec3 flat_ = reflect(-V, vec3(0.0, 1.0, 0.0));
        float shiver = 0.07 + 7.0 * pow(noise(vec2(dot(p, w), dot(p, vec2(-w.y, w.x)) * 0.45) * 1.1 + vec2(time * 0.9, 0.0)), 4.0) * (0.5 + noise(p * 3.1 - w * time * 1.4));
        float sunUp = smoothstep(-0.05, 0.03, sun.y);
        float lane = pow(smoothstep(0.972, 0.9997, dot(normalize(flat_.xz), normalize(sun.xz))), 1.7) * exp(-pow((flat_.y - sun.y) * 2.2, 2.0)) * (1.0 - smoothstep(0.25, 0.7, sun.y));
        col += sunCol * mix(vec3(1.0), vec3(1.0, 0.8, 0.52), dusk) * (pow(max(dot(R, sun), 0.0), 350.0) * 2.4 + lane * shiver * (2.2 + 4.0 * dusk)) * sunUp;
        float moonLane = pow(smoothstep(0.972, 0.9997, dot(normalize(flat_.xz), normalize(moon.xz))), 1.7) * exp(-pow((flat_.y - moon.y) * 2.2, 2.0));
        col += vec3(0.62, 0.72, 1.0) * (pow(max(dot(R, moon), 0.0), 350.0) * 0.8 + moonLane * shiver * 0.4) * night * smoothstep(0.0, 0.08, moon.y);
        // a thin, broken line of foam along the waterline
        float fringe = 1.0 - smoothstep(0.02, 0.17, abs(wet - 0.04));
        float broken = smoothstep(0.45, 0.75, noise(p * 2.2 + vec2(time * 0.2, 0.0))) * (0.7 + 0.3 * sin(time * 1.3 + p.x * 0.4));
        float f = fringe * broken * (1.0 - smoothstep(80.0, 220.0, dist));
        col = mix(col, foam * (0.45 + 0.55 * light), f * 0.85);
        alpha = max(alpha, f * 0.85) * smoothstep(-0.05, 0.02, wet);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.depthMap.value = depthMap;
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(frame.x, WATER_Y, frame.z);
  mesh.name = 'water';
  return mesh;
}

export { REALM_DEFS };
