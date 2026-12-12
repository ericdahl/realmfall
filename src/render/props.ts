import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Geo, REALM_DEFS, SITES, WORLD_R, FRONTIER_R, WATER_Y, sectorOf, roadDist, siteById } from '../game/geo';
import { gateRoad } from '../game/beacon';
import { fbm, vnoise } from '../game/noise';
import { Rng, hash2 } from '../game/rng';
import { LEAF_CUT, barkImage, leafAtlas } from './leafTex';
import { surfaceMaterial } from './surfaces';
import { treeModels, type TreeKind, type TreeModel, distantShape } from './trees';
import { Shade, type Pooled } from './shade';
import { fieldAt, orchards } from './fields';
import { doorClears, type Door } from './doorways';
import { LAIR_CLEAR, type Clearings } from './lairs';
import { deadwoodModels, plantDeadwood, type Deadwood, type Fallen } from './deadwood';

/** Seconds of wind, advanced by the renderer each frame; every swaying material reads it. */
export const wind = { value: 0 };

/** How many walkers the grass can part round at once. */
export const TREADERS = 6;
/** Who is standing in the grass: where (x, z) and how wide a ring they press flat (0 for nobody). The renderer sets it each frame. */
export const tread = { value: Array.from({ length: TREADERS }, () => new THREE.Vector3()) };

/** How dark a cloud's shadow is on the land, 0 for none. The renderer sets it by the time of day. */
export const cloudShadow = { value: 0.3 };

/**
 * `cloudShadow(place, time)`: how much of a cloud's shadow lies on a place in the world, 0 to 1.
 * The shadows are a few hundred metres across and cross the land the way the gusts blow, so the
 * ground, the grass on it and the trees over it all darken together.
 */
export const CLOUD_SHADOW_GLSL = `
  float cloudHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float cloudNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float cloudShadow(vec2 place, float time) {
    vec2 p = place / 150.0 - vec2(-0.8716, -0.4903) * time * 0.035;
    float n = cloudNoise(p) * 0.62 + cloudNoise(p * 2.3 + 7.0) * 0.38;
    return smoothstep(0.44, 0.6, n);
  }`;

/** Trees nearer the camera than this are drawn leaf by leaf; the swap is spread over `band` metres. */
export const NEAR_TREES = 120;
/**
 * Trees farther than this are drawn as a trunk and a plain crown of two dozen triangles (see
 * `distantShape`), swapped in over `DISTANT_BAND` metres. Most of the trees in a view stand out
 * there, a few dots high, and drawn in full they were most of the triangles in every frame.
 */
export const DISTANT_TREES = 300, DISTANT_BAND = 50;
const lod = {
  cam: { value: new THREE.Vector3() }, near: { value: NEAR_TREES }, band: { value: 26 },
  far: { value: DISTANT_TREES }, farBand: { value: DISTANT_BAND },
};

/**
 * Where the hero's chest is as the camera sees it (in view space), or zero when there is nobody to
 * see. A near tree opens a window on the line from the lens to there; the renderer sets it each frame.
 */
export const sightTo = { value: new THREE.Vector3() };
/**
 * The window a near tree opens between the lens and the hero, in metres: wide open within `inner`
 * of the line of sight and closed by `outer`, stopping `short` of the hero; and nothing of a tree
 * is drawn within `lens` of the camera.
 */
export const WINDOW = { inner: 0.7, outer: 1.9, short: 0.6, lens: 1.5 };

interface Sway {
  /** vertices above `from` metres sway `amount` metres per metre of height */
  from: number; amount: number;
  /** leaves also tremble by their own `flutter` attribute */
  flutter?: boolean;
  /** which side of the near/far swap this material draws; `distant` is the one past the far shapes */
  lod?: 'near' | 'far' | 'distant';
  /** a far shape that gives way to a distant one */
  beyond?: boolean;
  /** many plants baked into one mesh: each vertex says where its plant stands in an `origin` attribute */
  baked?: boolean;
  /** leaf cards: lit by their given normals from both sides, with the sun glowing through */
  leaf?: boolean;
  /**
   * ground plants: gusts cross them in fronts, the instance colour reaches only as far into a
   * plant as its `tint` attribute says (a petal takes it, a stem keeps its own green), and the
   * sun shows through where `tip` is high
   */
  meadow?: boolean;
}

/** Teaches a standard material to sway in the wind and, for trees, to swap near for far. */
function swaying<T extends THREE.Material>(m: T, o: Sway): T {
  if (o.amount <= 0 && !o.lod) return m;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.uniforms.uCloud = cloudShadow;
    if (o.meadow) shader.uniforms.uTread = tread;
    if (o.lod) {
      shader.uniforms.uCam = lod.cam;
      shader.uniforms.uNear = lod.near;
      shader.uniforms.uBand = lod.band;
      shader.uniforms.uFar = lod.far;
      shader.uniforms.uFarBand = lod.farBand;
      if (o.lod === 'near') shader.uniforms.uSight = sightTo;
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uWind; uniform float uCloud; varying float vCloud;
        ${CLOUD_SHADOW_GLSL}
        ${o.meadow ? `uniform vec3 uTread[${TREADERS}];` : ''}
        ${o.flutter ? 'attribute float flutter;' : ''}
        ${o.baked ? 'attribute vec2 origin;' : ''}
        ${o.meadow ? 'attribute float tint; attribute float tip; varying float vTip; varying float vGust;' : ''}
        ${o.lod ? 'uniform vec3 uCam; uniform float uNear; uniform float uBand; uniform float uFar; uniform float uFarBand; varying float vFade; varying float vAway;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        #else
          vec2 ip = ${o.baked ? 'origin' : 'vec2(0.0)'};
        #endif
        // a cloud's shadow falls on the whole plant at once
        #if defined(USE_INSTANCING)${o.baked ? ' || 1' : ''}
          vCloud = uCloud * cloudShadow((modelMatrix * vec4(ip.x, 0.0, ip.y, 1.0)).xz, uWind);
        #else
          vCloud = uCloud * cloudShadow((modelMatrix * vec4(position, 1.0)).xz, uWind);
        #endif
        float bend = max(0.0, transformed.y - ${o.from.toFixed(2)}) * ${o.amount.toFixed(4)};
        transformed.x += (sin(uWind * 1.3 + ip.x * 0.07 + ip.y * 0.05) + 0.4 * sin(uWind * 3.1 + ip.y * 0.3)) * bend;
        transformed.z += cos(uWind * 1.1 + ip.x * 0.05 - ip.y * 0.07) * bend * 0.7;
        ${o.flutter ? `
        float ph = dot(position, vec3(3.1, 2.3, 4.7)) + ip.x * 0.37 + ip.y * 0.51;
        float gust = 0.6 + 0.4 * sin(uWind * 0.7 + ip.x * 0.02 + ip.y * 0.03);
        transformed += normal * (sin(uWind * 4.3 + ph) * 0.03 * flutter * gust);
        transformed.y += sin(uWind * 3.1 + ph * 1.7) * 0.025 * flutter * gust;` : ''}
        ${o.meadow ? `
        // a gust is a front that crosses the meadow: you can watch it come, lean the grass and pass
        vec2 blow = vec2(-0.8716, -0.4903);
        float front = sin(dot(ip, blow) * 0.085 - uWind * 0.9 + 1.7 * sin(dot(ip, vec2(0.4903, -0.8716)) * 0.045 + uWind * 0.13));
        float gust = smoothstep(0.15, 1.0, front);
        #ifdef USE_INSTANCING
          vec3 lean = normalize(vec3(blow.x, 0.0, blow.y) * mat3(instanceMatrix));
        #else
          vec3 lean = vec3(blow.x, 0.0, blow.y);
        #endif
        float hgt = max(0.0, transformed.y);
        float reach = hgt / (1.0 + hgt * 0.9) * 0.55 * gust;
        transformed.xz += lean.xz * reach;
        transformed.y -= reach * 0.3;
        // whoever stands in the grass presses it down and outward, and it springs back behind them
        float tall = max(0.0, position.y);
        for (int k = 0; k < ${TREADERS}; k++) {
          vec2 off = ip - uTread[k].xy;
          float ring = uTread[k].z, far = length(off);
          if (ring > 0.0 && far < ring) {
            float press = 1.0 - smoothstep(ring * 0.3, ring, far);
            #ifdef USE_INSTANCING
              vec3 outward = normalize(vec3(off.x, 0.0, off.y) * mat3(instanceMatrix) + vec3(1e-4, 0.0, 0.0));
            #else
              vec3 outward = normalize(vec3(off.x, 0.0, off.y) + vec3(1e-4, 0.0, 0.0));
            #endif
            transformed.xz += outward.xz * tall * 0.6 * press;
            transformed.y -= tall * 0.55 * press;
          }
        }
        vTip = tip;
        vGust = gust * tip;` : ''}
        ${o.lod ? `
        vFade = smoothstep(uNear - uBand, uNear, distance(ip, uCam.xz));
        vAway = smoothstep(uFar, uFar + uFarBand, distance(ip, uCam.xz));
        // wholly on the other side of the swap: fold the tree away to nothing
        if (${o.lod === 'distant' ? 'vAway <= 0.0' : o.lod === 'far' ? `vFade <= 0.0${o.beyond ? ' || vAway >= 1.0' : ''}` : 'vFade >= 1.0'}) transformed = vec3(0.0);` : ''}`);
    if (o.meadow) {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix(color.rgb, vColor.rgb, tint);`);
    }
    // under a cloud everything that sways is dimmer
    let fs = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCloud;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - vCloud;');
    if (o.meadow) {
      fs = fs.replace('#include <common>', '#include <common>\nvarying float vTip; varying float vGust;')
        // leaning into a gust, grass shows its paler side
        .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 1.0 + vGust * vec3(0.3, 0.27, 0.1);`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          // with the sun beyond them, blade tips and petals light up
          float through = pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 2.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.95, 1.0, 0.4) * (through * vTip * 0.45);
        #endif`);
    }
    if (o.lod) {
      // across the band both shapes are drawn through a fine screen, one's holes the other's dots
      fs = fs.replace('#include <common>', '#include <common>\nvarying float vFade; varying float vAway;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float screenDot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (${o.lod === 'distant' ? 'vAway <= screenDot' : o.lod === 'far' ? `vFade <= screenDot${o.beyond ? ' || vAway > screenDot' : ''}` : 'vFade > screenDot'}) discard;
        ${o.lod === 'near' ? `
        // a tree between the lens and the hero gives way: open on the line of sight, closing to either side
        float heroFar = length(uSight);
        if (heroFar > 0.0) {
          vec3 seen = -vViewPosition, toHero = uSight / heroFar;
          float along = dot(seen, toHero), off = length(seen - toHero * along);
          float open = (1.0 - smoothstep(${WINDOW.inner.toFixed(2)}, ${WINDOW.outer.toFixed(2)}, off)) * step(along, heroFar - ${WINDOW.short.toFixed(2)});
          // and nothing brushes the lens
          open = max(open, 1.0 - smoothstep(${(WINDOW.lens * 0.6).toFixed(2)}, ${WINDOW.lens.toFixed(2)}, length(seen)));
          if (open > screenDot) discard;
        }` : ''}`);
      if (o.lod === 'near') fs = fs.replace('#include <common>', '#include <common>\nuniform vec3 uSight;');
    }
    if (o.leaf) {
      fs = fs
        // three flips the normal on a back face; a spray is lit as part of its crown either way
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          // looking toward the sun through the shaded side of a crown, the leaves glow
          float through = pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 2.0);
          float shaded = 1.0 - max(dot(geometryNormal, directionalLights[0].direction), 0.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.9, 1.0, 0.45) * (through * shaded * 0.2);
        #endif`);
    }
    shader.fragmentShader = fs;
  };
  // three shares compiled programs between materials whose hooks read alike, so say what differs
  m.customProgramCacheKey = () => `sway:${JSON.stringify(o)}`;
  return m;
}

/**
 * A flat-shaded, vertex-coloured material whose vertices above `from` metres sway in the wind,
 * each instance on its own phase. `amount` is metres of sway per metre of height.
 */
export function swayMaterial(from: number, amount: number, extra: THREE.MeshLambertMaterialParameters = {}) {
  return swaying(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra }), { from, amount });
}

/**
 * The material of grass, flowers and reeds: smooth-shaded, drawn from both sides, swaying from
 * the root, leaned over by passing gusts. Its geometry needs `tint` and `tip` attributes.
 */
export function meadowMaterial(amount: number) {
  return swaying(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { from: 0, amount, meadow: true });
}

function dataTexture(levels: { data: Uint8Array; width: number; height: number }[], repeat: boolean) {
  const t = new THREE.DataTexture(levels[0].data, levels[0].width, levels[0].height, THREE.RGBAFormat);
  if (levels.length > 1) {
    // painted mips: each keeps as much leaf as the full-size sprays have
    t.mipmaps = levels as unknown as typeof t.mipmaps;
    t.generateMipmaps = false;
  } else t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  // brightness to multiply the vertex colours by, not a picture
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Non-indexed copy with a colour attribute from `paint(position, normal)`. */
function painted(g: THREE.BufferGeometry, paint: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => THREE.Color) {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  ng.computeVertexNormals();
  const pos = ng.attributes.position, nor = ng.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    paint(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i), c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}

/** Pushes vertices in and out with noise so a sphere stops looking machined. Shared corners move together. */
function lumpy(g: THREE.BufferGeometry, amount: number, seed: number) {
  const pos = g.attributes.position;
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const k = vnoise(p.x * 1.7 + p.y * .9, p.z * 1.7 - p.y * .6, seed) - 0.5;
    d.copy(p);
    if (d.lengthSq() > 1e-6) d.normalize();
    p.addScaledVector(d, k * amount * 2);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return g;
}

/**
 * A boulder: a lump with a few faces cleaved flat, as frost splits stone. Its colours are light,
 * for the stone surface to be multiplied by: paler on top, darker toward the ground, mossed above.
 */
function rock(rng: Rng) {
  const g = new THREE.IcosahedronGeometry(1.2, 2);
  const pos = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let cut = 0; cut < 4; cut++) {
    n.set(rng.range(-1, 1), rng.range(-0.2, 1), rng.range(-1, 1)).normalize();
    const at = 1.2 * rng.range(0.68, 0.9);
    for (let i = 0; i < pos.count; i++) {
      const over = v.fromBufferAttribute(pos, i).dot(n) - at;
      if (over > 0) pos.setXYZ(i, v.x - n.x * over, v.y - n.y * over, v.z - n.z * over);
    }
  }
  g.scale(1.35, 0.72, 1.05);
  lumpy(g, 0.22, rng.int(1, 999));
  const stone = new THREE.Color('#f4f1ea'), dark = new THREE.Color('#aaa59c'), moss = new THREE.Color('#9fb86a');
  const out = mergeGeometries([painted(g, (p, n, c) => {
    c.copy(dark).lerp(stone, THREE.MathUtils.clamp(p.y / 0.9 + 0.5, 0, 1));
    if (n.y > 0.55) c.lerp(moss, THREE.MathUtils.smoothstep(n.y, 0.55, 0.9) * 0.8 * vnoise(p.x * 2, p.z * 2, 9));
    return c.multiplyScalar(1 + rng.range(-0.05, 0.05));
  })], false)!;
  out.computeBoundingSphere();
  return out;
}

type Kind = TreeKind | 'rock' | 'rock2';
type Base = 'pine' | 'snowPine' | 'oak' | 'bigOak' | 'birch' | 'rock' | 'bush' | 'willow' | 'poplar' | 'blossom' | 'maple';
/**
 * The steepest ground each kind can hold on to, as rise over run. Bare rock begins to show at 0.55:
 * broadleaves and bushes stop short of it (and of the bare heights), pines cling a little way up,
 * boulders come to rest on scree.
 */
const ROOTHOLD: Record<Base, number> = { oak: 0.5, bigOak: 0.45, birch: 0.5, bush: 0.55, pine: 0.8, snowPine: 0.8, rock: 0.72, willow: 0.5, poplar: 0.35, blossom: 0.5, maple: 0.5 };
const VARIANTS: Record<Base, Kind[]> = {
  pine: ['pine', 'pine2', 'pine3'], snowPine: ['snowPine', 'snowPine2', 'snowPine3'], oak: ['oak', 'oak2', 'oak3'], bigOak: ['bigOak', 'bigOak2'],
  birch: ['birch', 'birch2'], rock: ['rock', 'rock2'], bush: ['bush', 'bush2'],
  willow: ['willow', 'willow2'], poplar: ['poplar', 'poplar2'], blossom: ['blossom', 'blossom2'], maple: ['maple', 'maple2'],
};
/** Poplars stand this far from the middle of a road, one about every `AVENUE_STEP` metres along each side. */
const AVENUE_ASIDE = 9.5, AVENUE_STEP = 11;
/** Rows of poplars across Valmora's open meadows, and the bearing its sector is centred on. */
const WINDBREAKS = 26, REALM_ANGLE = REALM_DEFS[0].angle;

// Larger chunks than the map's grid keep draw calls down now that most kinds come in several shapes.
const CHUNKS = 6;
const CHUNK = (WORLD_R * 2) / CHUNKS;
/** Far trees are drawn only near the camera, so they are sorted into smaller patches that can be left out one by one. */
const FAR_CHUNKS = 12;
const FAR_CHUNK = (WORLD_R * 2) / FAR_CHUNKS;
const chunkOf = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(((v + WORLD_R) / (WORLD_R * 2)) * n)));
/** The near trees are sorted into a grid this size, so finding the ones around the camera is quick. */
const CELL = 40;
/** The near set reaches this far past the swap, and is gathered again once the camera has moved `REGATHER`. */
const PAD = 14, REGATHER = 7;
/** Room for this many near trees of one kind; a dense wood has about half as many in reach. */
const NEAR_MAX = 420;

/** Crown radius and height of a shape, at scale 1: what its pool of shade is sized by. */
function crown(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  return { radius: (b.max.x - b.min.x + b.max.z - b.min.z) / 4, height: b.max.y };
}

/** A tree, rock or bush where it stands. */
interface Rooted { kind: Kind; x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color }

/**
 * The trees of one patch of the map in their shapes for the horizon, as a single mesh. Each kind
 * of tree used to be a draw of its own in every patch, hundreds of draws a frame for a few dots of
 * tree apiece; baked together a patch is one. Every vertex is put where its tree's matrix would
 * have put it, takes the tree's tint, and carries the spot the tree stands on in `origin`, which
 * is what the swap between shapes is measured from.
 */
export function bakeHorizon(list: Rooted[], shapes: Map<Kind, THREE.BufferGeometry>): THREE.BufferGeometry {
  let verts = 0, corners = 0;
  for (const t of list) {
    const g = shapes.get(t.kind)!;
    verts += g.attributes.position.count;
    corners += g.index!.count;
  }
  const P = new Float32Array(verts * 3), N = new Float32Array(verts * 3), C = new Float32Array(verts * 3), O = new Float32Array(verts * 2);
  const I = verts > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  const v = new THREE.Vector3(), turn = new THREE.Matrix3();
  let v0 = 0, i0 = 0;
  for (const t of list) {
    const g = shapes.get(t.kind)!, pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, index = g.index!;
    turn.getNormalMatrix(t.matrix);
    const e = t.matrix.elements;
    for (let k = 0; k < pos.count; k++) {
      const j = v0 + k;
      v.fromBufferAttribute(pos, k).applyMatrix4(t.matrix).toArray(P, j * 3);
      v.fromBufferAttribute(nor, k).applyMatrix3(turn).normalize().toArray(N, j * 3);
      C[j * 3] = col.getX(k) * t.colour.r; C[j * 3 + 1] = col.getY(k) * t.colour.g; C[j * 3 + 2] = col.getZ(k) * t.colour.b;
      O[j * 2] = e[12]; O[j * 2 + 1] = e[14];
    }
    for (let k = 0; k < index.count; k++) I[i0 + k] = index.getX(k) + v0;
    v0 += pos.count;
    i0 += index.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('origin', new THREE.BufferAttribute(O, 2));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

interface Planted { kind: TreeKind; x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color }

/**
 * Where every tree, rock and bush stands. Shape and tint come from the spot, so a wood stays where it was.
 * `cleared` leaves the fields empty; without it the land is as it was before anyone farmed it.
 */
/** How far back from a yard's edge the trees stand. */
export const YARD_TREES = 6;

export function plantProps(geo: Geo, cleared = true, doors: Door[] = [], camps?: Clearings) {
  const rng = new Rng(geo.seed * 17 + 3);
  // a tree a door clears still holds its place while planting (`gone`), so the poplars planted
  // after it, which keep clear of what stands, come out as they would without the door
  const out: { kind: Kind; x: number; z: number; matrix: THREE.Matrix4; colour: THREE.Color; gone?: true }[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const orchard = siteById('town0');
  /**
   * Which broadleaf a spot grows, decided by the spot alone so no dice are thrown for it: willows
   * where there is water within a few strides, maples across the frontier, and blossom in Valmora,
   * thickest around its town.
   */
  const species = (base: Base, x: number, z: number): Base => {
    if (base !== 'oak' && base !== 'birch' && base !== 'bigOak') return base;
    // (the coordinates are swapped so this throw is not tied to the one that picks a shape)
    const pick = hash2(Math.round(z * 8) + 5471, Math.round(x * 8) - 911, 31337);
    if (pick < 0.85 && geo.height(x, z) < 5) {
      for (let k = 0; k < 8; k++) {
        if (geo.height(x + Math.cos(k * Math.PI / 4) * 11, z + Math.sin(k * Math.PI / 4) * 11) < WATER_Y + 0.25) return 'willow';
      }
    }
    if (base === 'bigOak') return base;
    if (Math.hypot(x, z) <= FRONTIER_R + 20) return pick < 0.36 ? 'maple' : base;
    if (sectorOf(x, z) !== 0) return base;
    return pick < (Math.hypot(x - orchard.x, z - orchard.z) < 150 ? 0.4 : 0.1) ? 'blossom' : base;
  };
  const put = (grown: Base, x: number, z: number, scale: number, sink = 0.2, grows = true) => {
    // the ground a tree needs is judged by what grew here before, so every tree keeps its place
    const base = grown;
    const options = VARIANTS[species(grown, x, z)];
    const spot = hash2(Math.round(x * 8), Math.round(z * 8), 4242);
    const kind = options[Math.floor(spot * options.length)];
    q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
    s.set(scale * rng.range(0.9, 1.1), scale * rng.range(0.85, 1.2), scale * rng.range(0.9, 1.1));
    const h = geo.height(x, z);
    p.set(x, h - sink, z);
    // a little hue and lightness drift per tree, so a forest isn't one colour
    const l = rng.range(0.86, 1.1), warm = (hash2(Math.round(x * 8), Math.round(z * 8), 4243) - 0.5) * 0.1;
    // Nothing grows from a cliff, and no boulder rests on one. The dice above are thrown all the
    // same, so every other tree in the world stands where it did before this rule.
    const slope = Math.hypot(geo.height(x + 4, z) - geo.height(x - 4, z), geo.height(x, z + 4) - geo.height(x, z - 4)) / 8;
    if (!grows) return;
    if (slope > ROOTHOLD[base] || (ROOTHOLD[base] < 0.6 && h > 34)) return;
    // nor is anything left standing where a field has been cleared: decided here, after the dice, for the same reason
    if (cleared && fieldAt(geo, x, z)) return;
    if (camps?.within(x, z, LAIR_CLEAR) || camps?.yard(x, z, YARD_TREES) || camps?.glade(x, z, 1.5)) return;
    const tree = { kind, x, z, matrix: m.compose(p, q, s).clone(), colour: new THREE.Color(l * (1 + warm), l, l * (1 - warm * 1.5)) };
    // nor on a dungeon's mound or in the avenue before its door
    out.push(doors.some((d) => doorClears(d, x, z)) ? { ...tree, gone: true } : tree);
  };
  const clear = (x: number, z: number) => {
    for (const st of SITES) {
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < st.flat + (st.kind === 'town' ? 10 : 6)) return false;
    }
    return roadDist(x, z) > 7;
  };
  const step = 7.5;
  for (let x = -WORLD_R; x < WORLD_R; x += step) {
    for (let z = -WORLD_R; z < WORLD_R; z += step) {
      const px = x + rng.range(0, step), pz = z + rng.range(0, step);
      const r = Math.hypot(px, pz);
      if (r > WORLD_R + 20) continue;
      const h = geo.height(px, pz);
      if (h < 0.9) continue;
      const sector = sectorOf(px, pz);
      const home = r > FRONTIER_R + 20;
      const dens = fbm(px / 160, pz / 160, geo.seed + 300);
      const ridge = geo.ridge(px, pz);
      let p0 = 0;
      let kind: Base = 'oak';
      // above the tree line, judged by the ground before summits so the dice fall as they did; a
      // spot a summit has lifted past it throws its dice and grows nothing
      let high = false;
      if (ridge > 0.3) {
        if (h - geo.summit(px, pz, ridge) > 85) continue;
        high = h > 85;
        p0 = 0.18;
        kind = sector === 2 || h > 50 ? 'snowPine' : 'pine';
      } else if (!home) {
        p0 = dens > 0.58 ? 0.35 : 0.04;
        kind = rng.chance(0.5) ? 'oak' : rng.chance(0.5) ? 'pine' : 'birch';
      } else if (sector === 0) {
        p0 = dens > 0.6 ? 0.42 : dens > 0.5 ? 0.08 : 0.02;
        kind = rng.chance(0.55) ? 'oak' : 'birch';
      } else if (sector === 1) {
        p0 = dens > 0.45 ? 0.5 : 0.12;
        kind = rng.chance(0.18) ? 'bigOak' : rng.chance(0.7) ? 'oak' : 'pine';
      } else {
        p0 = dens > 0.5 ? 0.42 : 0.07;
        kind = h > 20 || rng.chance(0.5) ? 'snowPine' : 'pine';
      }
      if (rng.chance(p0) && clear(px, pz)) {
        put(kind, px, pz, rng.range(0.85, 1.35), 0.2, !high);
      } else if (rng.chance(home ? 0.05 : 0.04) && clear(px, pz)) {
        put(rng.chance(0.55) ? 'rock' : 'bush', px, pz, rng.range(0.6, 1.6), 0.3);
      }
    }
  }
  // Valmora plants poplars: rows down both sides of its gate road, and windbreaks across its
  // meadows. They go in after everything else, with dice of their own, so the throws above fall
  // as they always did.
  const rows = new Rng(geo.seed * 17 + 5);
  const poplar = (x: number, z: number) => {
    if (Math.hypot(x, z) <= FRONTIER_R + 20 || Math.hypot(x, z) > WORLD_R - 30 || sectorOf(x, z) !== 0) return false;
    if (geo.height(x, z) < 0.9 || geo.ridge(x, z) > 0.3 || !clear(x, z)) return false;
    if (out.some((t) => Math.abs(t.x - x) < 3.5 && Math.abs(t.z - z) < 3.5)) return false;
    const before = out.length;
    put('poplar', x, z, rows.range(0.95, 1.3));
    return out.length > before;
  };
  const road = gateRoad(0);
  let along = 0;
  for (let i = 0; i < road.length - 1; i++) {
    const a = road[i], b = road[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    for (let d = (AVENUE_STEP - along % AVENUE_STEP) % AVENUE_STEP; d < len; d += AVENUE_STEP) {
      const station = Math.round((along + d) / AVENUE_STEP);
      for (const side of [-1, 1]) {
        // here and there a tree is missing
        if (hash2(station, side, 4245) < 0.14) continue;
        const jig = (hash2(station, side, 9973) - 0.5) * 2;
        poplar(a.x + dx * (d + jig) - dz * side * AVENUE_ASIDE, a.z + dz * (d + jig) + dx * side * AVENUE_ASIDE);
      }
    }
    along += len;
  }
  // and keeps two orchards outside its town, in rows as orchards are
  for (const { x: cx, z: cz, turn: th } of orchards()) {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 1; j++) {
      const u = i * 8.5 + rows.range(-0.7, 0.7), v = j * 9.5 + rows.range(-0.7, 0.7);
      const x = cx + Math.cos(th) * v - Math.sin(th) * u, z = cz + Math.sin(th) * v + Math.cos(th) * u;
      if (geo.height(x, z) < 0.9 || !clear(x, z) || out.some((t) => Math.abs(t.x - x) < 4 && Math.abs(t.z - z) < 4)) continue;
      put('blossom', x, z, rows.range(0.95, 1.25));
    }
  }
  for (let tries = 0, made = 0; tries < 400 && made < WINDBREAKS; tries++) {
    const r = rows.range(FRONTIER_R + 60, WORLD_R - 60), a = REALM_ANGLE + rows.range(-0.95, 0.95);
    const x0 = Math.cos(a) * r, z0 = Math.sin(a) * r, turn = rows.range(0, Math.PI), n = rows.int(6, 11);
    // out in the open, not through a wood
    if (fbm(x0 / 160, z0 / 160, geo.seed + 300) > 0.47) continue;
    let stood = 0;
    for (let k = 0; k < n; k++) {
      const d = (k - (n - 1) / 2) * 8.5;
      if (poplar(x0 + Math.cos(turn) * d + rows.range(-0.8, 0.8), z0 + Math.sin(turn) * d + rows.range(-0.8, 0.8))) stood++;
    }
    if (stood >= 4) made++;
  }
  return out.filter((t) => !t.gone);
}

/**
 * The world's trees, rocks and bushes. Every one is drawn as a cheap faceted shape, instanced in
 * chunks so the camera can cull them. Those within `NEAR_TREES` of the camera are drawn instead
 * with limbs and leaves, from a small set gathered again as the camera moves.
 */
export class Forest {
  readonly group = new THREE.Group();
  private planted: Planted[] = [];
  private cells = new Map<number, number[]>();
  private near = new Map<TreeKind, THREE.InstancedMesh[]>();
  /** the far shapes of each patch of the map, drawn only while some of the patch is near enough to need them */
  private patches: { x0: number; z0: number; meshes: THREE.InstancedMesh[] }[] = [];
  /** how many trees have a far shape, and how many triangles the far and distant shapes come to */
  readonly trees = { count: 0, far: 0, distant: 0 };
  private at = new THREE.Vector3(Infinity, 0, Infinity);
  /** shade under everything too far off for the sun's real shadows */
  readonly shade: Shade;
  /** the crown of every tree (not the bushes or the rocks): where it stands, how wide it is and how high its middle */
  readonly crowns: Pooled[] = [];

  constructor(geo: Geo, models: Record<TreeKind, TreeModel> = treeModels(), ground?: { heights: Float32Array; segs: number }, doors: Door[] = [], camps?: Clearings) {
    this.group.name = 'props';
    this.shade = new Shade(geo, ground);
    const r = new Rng(7);
    const rocks: Record<'rock' | 'rock2', THREE.BufferGeometry> = { rock: rock(r), rock2: rock(r) };
    const leafTex = dataTexture(leafAtlas(), false);
    // far trees wear the near ones' leaves: the same atlas, cut out and lit the same way
    const farMat = (from: number, amount: number, beyond: boolean) => swaying(new THREE.MeshLambertMaterial({
      vertexColors: true, map: leafTex, alphaTest: LEAF_CUT, alphaToCoverage: true, side: THREE.DoubleSide,
    }), { from, amount, lod: 'far', leaf: true, beyond });
    const farTrees = farMat(2.5, 0.012, true), farShrubs = farMat(0.3, 0.05, false);
    // toward the horizon a tree is a plain shape in its far shape's colours
    const distantTrees = swaying(new THREE.MeshLambertMaterial({ vertexColors: true }), { from: 0, amount: 0, lod: 'distant', baked: true });
    const distant = new Map<Kind, THREE.BufferGeometry>();
    const horizon = new Map<string, Rooted[]>();
    const patches = new Map<string, THREE.InstancedMesh[]>();
    const fine = new Map<string, { matrix: THREE.Matrix4; colour: THREE.Color }[]>();
    // boulders wear the same rough, lichened stone as the towns' plinths and standing stones
    const stone = surfaceMaterial('stone', '#ffffff', true);

    const buckets = new Map<string, Rooted[]>();
    for (const t of plantProps(geo, true, doors, camps)) {
      const key = `${t.kind}:${chunkOf(t.x, CHUNKS)}:${chunkOf(t.z, CHUNKS)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(t);
      if (t.kind === 'rock' || t.kind === 'rock2') continue;
      if (!t.kind.startsWith('bush')) {
        const near = `${t.kind}:${chunkOf(t.x, FAR_CHUNKS)}:${chunkOf(t.z, FAR_CHUNKS)}`;
        if (!fine.has(near)) fine.set(near, []);
        fine.get(near)!.push(t);
      }
      const cell = this.cellKey(t.x, t.z);
      let list = this.cells.get(cell);
      if (!list) this.cells.set(cell, (list = []));
      list.push(this.planted.length);
      this.planted.push(t as Planted);
    }
    // dead wood lies in the thick of the woods: drawn like the boulders, whole at any distance
    const dead = deadwoodModels();
    const deadBark = new THREE.MeshLambertMaterial({ vertexColors: true, map: dataTexture([barkImage('furrow')], true) });
    const fallen = new Map<string, Fallen[]>();
    for (const t of plantDeadwood(geo)) {
      if (doors.some((d) => doorClears(d, t.x, t.z)) || camps?.within(t.x, t.z, LAIR_CLEAR) || camps?.yard(t.x, t.z, YARD_TREES) || camps?.glade(t.x, t.z, 1.5)) continue;
      const ci = Math.min(CHUNKS - 1, Math.max(0, Math.floor((t.x + WORLD_R) / CHUNK)));
      const cj = Math.min(CHUNKS - 1, Math.max(0, Math.floor((t.z + WORLD_R) / CHUNK)));
      const key = `${t.kind}:${ci}:${cj}`;
      if (!fallen.has(key)) fallen.set(key, []);
      fallen.get(key)!.push(t);
    }
    for (const [key, list] of fallen) {
      const kind = key.split(':')[0] as Deadwood;
      const mesh = new THREE.InstancedMesh(dead[kind], deadBark, list.length);
      mesh.userData.kind = kind;
      list.forEach((t, i) => { mesh.setMatrixAt(i, t.matrix); mesh.setColorAt(i, t.colour); });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.group.add(this.shade.group);
    const pools = new Map<string, Pooled[]>(), size = new THREE.Vector3();
    for (const [key, list] of buckets) {
      const kind = key.split(':')[0] as Kind;
      const isRock = kind === 'rock' || kind === 'rock2';
      // one pool of shade each, gathered by patch of the map so they cull together
      const shape = crown(isRock ? rocks[kind] : models[kind].far), patch = key.slice(key.indexOf(':'));
      if (!pools.has(patch)) pools.set(patch, []);
      for (const t of list) {
        size.setFromMatrixScale(t.matrix);
        const pool = { x: t.x, z: t.z, radius: shape.radius * (size.x + size.z) / 2 * (isRock ? 1.15 : 1), height: shape.height * size.y * (isRock ? 0.3 : 0.6) };
        pools.get(patch)!.push(pool);
        if (!isRock && !kind.startsWith('bush')) this.crowns.push(pool);
      }
      const shrub = kind.startsWith('bush');
      // a tree is drawn in its shape for the horizon by these big patches, and in its far shape by the small ones below
      const tree = !isRock && !shrub;
      if (tree) {
        if (!distant.has(kind)) distant.set(kind, models[kind].distant ?? distantShape(models[kind].far));
        if (!horizon.has(patch)) horizon.set(patch, []);
        for (const t of list) horizon.get(patch)!.push(t);
        this.trees.distant += list.length * distant.get(kind)!.index!.count / 3;
        continue;
      }
      const mesh = new THREE.InstancedMesh(isRock ? rocks[kind] : models[kind].far, isRock ? stone : farShrubs, list.length);
      mesh.userData.kind = kind;
      list.forEach((t, i) => {
        mesh.setMatrixAt(i, t.matrix);
        mesh.setColorAt(i, t.colour);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      // the sun's shadows reach only as far as the near trees do, and those cast their own
      mesh.castShadow = isRock;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    // Toward the horizon every tree of a patch is drawn at once, whatever its kind. (The sun's
    // shadows reach only as far as the near trees do, so these neither cast nor take any.)
    for (const list of horizon.values()) {
      const mesh = new THREE.Mesh(bakeHorizon(list, distant), distantTrees);
      mesh.userData.distant = true;
      mesh.userData.trees = list.length;
      this.group.add(mesh);
    }
    for (const [key, list] of fine) {
      const kind = key.split(':')[0] as TreeKind, patch = key.slice(key.indexOf(':'));
      const mesh = new THREE.InstancedMesh(models[kind].far, farTrees, list.length);
      mesh.userData.kind = kind;
      mesh.userData.far = true;
      list.forEach((t, i) => {
        mesh.setMatrixAt(i, t.matrix);
        mesh.setColorAt(i, t.colour);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      this.group.add(mesh);
      if (!patches.has(patch)) patches.set(patch, []);
      patches.get(patch)!.push(mesh);
      this.trees.count += list.length;
      this.trees.far += list.length * (models[kind].far.index ? models[kind].far.index!.count : models[kind].far.attributes.position.count) / 3;
    }
    for (const [patch, meshes] of patches) {
      const [, ci, cj] = patch.split(':');
      this.patches.push({ x0: -WORLD_R + +ci * FAR_CHUNK, z0: -WORLD_R + +cj * FAR_CHUNK, meshes });
    }

    for (const list of pools.values()) this.shade.add(geo, list);

    // the near set: one bark and one leaf mesh per kind, filled as the camera moves
    const barkTex = { furrow: dataTexture([barkImage('furrow')], true), birch: dataTexture([barkImage('birch')], true) };
    const barkMat = (tex: THREE.Texture) => swaying(new THREE.MeshLambertMaterial({ vertexColors: true, map: tex }), { from: 2.5, amount: 0.012, lod: 'near' });
    const furrow = barkMat(barkTex.furrow), paper = barkMat(barkTex.birch);
    const leafMat = (from: number, amount: number) => swaying(new THREE.MeshLambertMaterial({
      vertexColors: true, map: leafTex, alphaTest: LEAF_CUT, alphaToCoverage: true, side: THREE.DoubleSide,
    }), { from, amount, flutter: true, lod: 'near', leaf: true });
    const treeLeaves = leafMat(2.5, 0.012), shrubLeaves = leafMat(0.3, 0.05);
    for (const kind of Object.keys(models) as TreeKind[]) {
      const model = models[kind];
      const meshes: THREE.InstancedMesh[] = [];
      const add = (g: THREE.BufferGeometry, material: THREE.Material, part: string) => {
        if (!g.attributes.position.count) return;
        const mesh = new THREE.InstancedMesh(g, material, NEAR_MAX);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        mesh.count = 0;
        mesh.visible = false;
        mesh.userData.kind = kind;
        mesh.userData.part = part;
        // they stand all around the camera, wherever it looks
        mesh.frustumCulled = false;
        mesh.castShadow = !kind.startsWith('bush');
        mesh.receiveShadow = true;
        meshes.push(mesh);
        this.group.add(mesh);
      };
      add(model.bark, model.birch ? paper : furrow, 'bark');
      add(model.leaves, kind.startsWith('bush') ? shrubLeaves : treeLeaves, 'leaves');
      this.near.set(kind, meshes);
    }
  }

  private cellKey(x: number, z: number) {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  /** How many trees are drawn leaf by leaf right now. */
  get nearCount() {
    let n = 0;
    for (const meshes of this.near.values()) n += meshes[meshes.length - 1]?.count ?? 0;
    return n;
  }

  /** Follows the camera: the swap between near and far trees is measured from it. */
  update(camera: THREE.Vector3) {
    lod.cam.value.copy(camera);
    if (Math.hypot(camera.x - this.at.x, camera.z - this.at.z) < REGATHER) return;
    this.at.copy(camera);
    // a patch wholly past the swap has only distant shapes to show
    const swap = DISTANT_TREES + DISTANT_BAND + REGATHER + 1;
    for (const p of this.patches) {
      const dx = Math.max(p.x0 - camera.x, 0, camera.x - p.x0 - FAR_CHUNK), dz = Math.max(p.z0 - camera.z, 0, camera.z - p.z0 - FAR_CHUNK);
      const shown = Math.hypot(dx, dz) < swap;
      for (const mesh of p.meshes) mesh.visible = shown;
    }
    const reach = NEAR_TREES + PAD;
    const counts = new Map<TreeKind, number>();
    const i0 = Math.floor((camera.x - reach) / CELL), i1 = Math.floor((camera.x + reach) / CELL);
    const j0 = Math.floor((camera.z - reach) / CELL), j1 = Math.floor((camera.z + reach) / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get((i + 4096) * 8192 + j + 4096);
        if (!list) continue;
        for (const id of list) {
          const t = this.planted[id];
          if (Math.hypot(t.x - camera.x, t.z - camera.z) > reach) continue;
          const n = counts.get(t.kind) ?? 0;
          if (n >= NEAR_MAX) continue;
          for (const mesh of this.near.get(t.kind)!) {
            mesh.setMatrixAt(n, t.matrix);
            mesh.setColorAt(n, t.colour);
          }
          counts.set(t.kind, n + 1);
        }
      }
    }
    for (const [kind, meshes] of this.near) {
      for (const mesh of meshes) {
        mesh.count = counts.get(kind) ?? 0;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
