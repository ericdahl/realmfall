/**
 * The watchpost on each realm's gate road: a round drystone tower a little taller than a rider,
 * with an iron cresset on top laid ready with logs, a ladder up to it, a woodpile in its lee and
 * the realm's pennant on a pole. When the hero lights it the logs take: flames stand a man's
 * height over the basket, sparks go up in them, and a column of smoke climbs where the reserves
 * can see it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { alongGateRoad, watchpost } from '../game/beacon';
import { REALM_DEFS, type Geo, type RealmId } from '../game/geo';
import { hash2 } from '../game/rng';
import { drift, fireMaterial, lump, paint } from './doorways';
import { GATE_STYLE } from './gates';
import { FIRE, flame, spot } from './nightLights';
import { rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

/** The tower: how wide it stands at the foot, and how high its platform is. */
export const BEACON = { radius: 1.75, top: 4.2 };
/** How high the smoke climbs before it is gone. */
export const SMOKE_RISE = 17;

const WOOD = '#7a5c3e', BARK = '#5d4630', IRON = '#2c2a29';

/** A course of the tower: a drum that narrows upward, its stones knocked out of true. */
function drum(r0: number, r1: number, h: number, seed: number, rows = 1) {
  return rough(new THREE.CylinderGeometry(r1, r0, h, 9, rows).translate(0, h / 2, 0), 0.055, seed);
}
/** A log lying along x. */
function log(r: number, len: number, seed: number) {
  return rough(new THREE.CylinderGeometry(r, r * 0.9, len, 6).rotateZ(Math.PI / 2), r * 0.12, seed);
}

interface Parts { stone: THREE.BufferGeometry[]; soft: THREE.BufferGeometry[]; fire: THREE.BufferGeometry[]; embers: THREE.BufferGeometry[] }

/** One watchpost, made about its own foot: +x away from the road, +z along it. */
function post(realm: number): Parts {
  const parts: Parts = { stone: [], soft: [], fire: [], embers: [] };
  const style = GATE_STYLE[realm], seed = 800 + realm * 41;
  const foot = { colour: style.foot, reach: style.reach * 0.8 };
  const r = (k: number) => hash2(realm * 23 + 5, k, 6113);
  const snowy = style.arch === 'lintel', mossy = style.arch === 'pointed';

  // --- the tower: a spreading foot, the shaft, a corbelled ring and the platform ------------
  parts.stone.push(paint(drum(BEACON.radius, 1.55, 1.0, seed).translate(0, -0.45, 0), style.stone, 0.9, foot));
  parts.stone.push(paint(drum(1.42, 1.14, 2.75, seed + 1, 3).translate(0, 0.55, 0), style.stone, 1.02, foot));
  parts.stone.push(paint(drum(1.14, 1.56, 0.4, seed + 2).translate(0, 3.3, 0), style.stone, 0.92));
  parts.stone.push(paint(drum(1.62, 1.6, 0.5, seed + 3).translate(0, 3.7, 0), style.stone, 1.08));
  // stones that came off it, or never went on
  for (let k = 0; k < 5; k++) {
    const a = 0.6 + k * 1.1 + r(k) * 0.5, d = BEACON.radius + 0.25 + r(k + 10) * 0.5;
    // none on the road side
    if (Math.cos(a) < -0.35) continue;
    parts.stone.push(paint(lump(0.3 + r(k + 20) * 0.22, seed + 10 + k, 0.65).rotateY(r(k + 30) * 6).translate(Math.cos(a) * d, -0.1, Math.sin(a) * d), style.stone, 0.86, foot));
  }

  // --- the cresset: iron bars flaring out of the platform, two hoops, and logs laid ready ---
  const top = BEACON.top;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const bar = new THREE.BoxGeometry(0.06, 1.0, 0.06).translate(0, 0.5, 0).rotateZ(-0.36).translate(0.44, 0, 0).rotateY(a).translate(0, top, 0);
    parts.soft.push(paint(bar, IRON));
  }
  for (const [y, rad] of [[top + 0.28, 0.56], [top + 0.9, 0.8]]) {
    parts.soft.push(paint(new THREE.TorusGeometry(rad, 0.04, 4, 12).rotateX(Math.PI / 2).translate(0, y, 0), IRON));
  }
  parts.soft.push(paint(new THREE.CylinderGeometry(0.5, 0.42, 0.1, 8).translate(0, top + 0.05, 0), IRON, 0.8));
  for (let k = 0; k < 6; k++) {
    // three pairs, each laid across the last
    const layer = Math.floor(k / 2), side = k % 2 ? 1 : -1;
    const l = log(0.11, 0.86 + layer * 0.12, seed + 40 + k).translate(0, 0, side * 0.2).rotateY(layer * (Math.PI / 2) + (r(k + 40) - 0.5) * 0.3).translate(0, top + 0.22 + layer * 0.2, 0);
    parts.soft.push(paint(l, k % 3 ? BARK : WOOD, 0.9 + r(k + 50) * 0.3));
  }

  // --- a ladder against the lee side, the woodpile, and the pennant -------------------------
  const lean = 0.2, rail = top + 0.5;
  for (const side of [-1, 1]) {
    parts.soft.push(paint(new THREE.BoxGeometry(0.08, rail, 0.07).translate(0, rail / 2, 0).rotateZ(lean).translate(2.32, -0.1, side * 0.27 + 0.3), WOOD, 0.9));
  }
  for (let k = 0; k < 9; k++) {
    const y = 0.4 + k * 0.46;
    parts.soft.push(paint(new THREE.BoxGeometry(0.06, 0.05, 0.6).translate(2.32 - Math.sin(lean) * y, y * Math.cos(lean) - 0.1, 0.3), WOOD, 1.05));
  }
  let n = 0;
  for (let row = 0; row < 3; row++) for (let k = 0; k < 4 - row; k++) {
    const l = log(0.15 + r(n + 60) * 0.03, 1.15 + r(n + 70) * 0.2, seed + 60 + n).rotateY(Math.PI / 2 + (r(n + 80) - 0.5) * 0.08);
    parts.soft.push(paint(l.translate(1.5 + (k + row * 0.5) * 0.33, 0.12 + row * 0.27, -1.75), n % 3 ? BARK : WOOD, 0.85 + r(n + 90) * 0.35));
    n++;
  }
  const pole = { x: 0.7, z: 1.95, h: 6.6 };
  parts.soft.push(paint(new THREE.CylinderGeometry(0.045, 0.07, pole.h, 5).translate(pole.x, pole.h / 2 - 0.2, pole.z), WOOD, 0.8));
  // a long pennant, slack on its pole: two faces, so it shows from either side
  const cloth = new THREE.Color(REALM_DEFS[realm].color), fly = 1.9, hoist = 0.62, at = pole.h - 0.35;
  const tri = (flip: boolean) => {
    const pts = [[0, 0, 0], [0, -hoist, 0], [0.18, -hoist * 0.62, fly * 0.55], [0, 0, 0], [0.18, -hoist * 0.62, fly * 0.55], [0.1, -hoist * 0.15, fly * 0.5], [0.18, -hoist * 0.62, fly * 0.55], [0.3, -hoist * 0.95, fly], [0.1, -hoist * 0.15, fly * 0.5]];
    const flat = (flip ? [...pts].reverse() : pts).flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    g.computeVertexNormals();
    return paint(g.translate(pole.x, at, pole.z + 0.05), cloth, flip ? 0.8 : 1);
  };
  parts.soft.push(tri(false), tri(true));

  if (snowy) {
    parts.soft.push(paint(drift(1.5, seed + 100).translate(0.3, -0.05, -1.3), '#f4f8ff'));
    parts.soft.push(paint(drift(0.75, seed + 101).translate(1.95, 0.72, -1.75), '#f4f8ff'));
  }
  if (mossy) for (let k = 0; k < 3; k++) {
    const a = 1 + k * 2.2;
    parts.soft.push(paint(lump(0.42, seed + 110 + k, 0.45).translate(Math.cos(a) * 1.5, 0.15 + k * 0.5, Math.sin(a) * 1.5), '#5f8f3c', 0.95 + k * 0.1));
  }

  // --- alight: a tall tongue of flame over the basket with four lesser ones round it, and the logs glowing through ---
  parts.fire.push(...flame(0, top + 0.25, 0, 3.1, FIRE));
  for (let k = 0; k < 4; k++) {
    const a = 0.5 + k * 1.57 + r(k + 130) * 0.5, d = 0.3 + r(k + 140) * 0.12;
    parts.fire.push(...flame(Math.cos(a) * d, top + 0.25, Math.sin(a) * d, 1.6 + r(k + 150) * 0.8, FIRE));
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3;
    parts.embers.push(paint(lump(0.17, seed + 120 + k, 0.7).translate(Math.cos(a) * 0.25, top + 0.28 + (k % 2) * 0.16, Math.sin(a) * 0.25), '#ff7a1c', 1.5 + (k % 2) * 0.6));
  }
  return parts;
}

/**
 * Sparks: specks that rise, spread and fade over and over, each on its own clock. `grow` is how
 * many times its size a speck is when it goes out.
 */
function rising(count: number, rise: number, spread: number, grow: number, seed: number, material: THREE.PointsMaterial, time: { value: number }, key: string) {
  const pos = new Float32Array(count * 3), puff = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // phase, pace, how far it wanders, and which way
    puff.set([hash2(i, seed, 1), 0.75 + hash2(i, seed, 2) * 0.5, (0.35 + hash2(i, seed, 3) * 0.65) * spread, hash2(i, seed, 4) * 6.283], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('puff', new THREE.BufferAttribute(puff, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, rise / 2, 0), rise);
  material.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 puff; uniform float time; varying float vLife;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float life = fract(time * puff.y * ${(1 / (rise * 0.55 + 1.5)).toFixed(4)} + puff.x);
        vLife = life;
        transformed.y += life * ${rise.toFixed(2)};
        // it wanders as it goes up, and the wind takes it more the higher it gets
        transformed.xz += vec2(cos(puff.w + life * 2.6), sin(puff.w * 1.7 + life * 2.1)) * puff.z * (0.25 + life) + vec2(0.5, 0.22) * life * life * ${(rise * 0.3).toFixed(2)};`)
      .replace('gl_PointSize = size;', `gl_PointSize = size * (1.0 + vLife * ${(grow - 1).toFixed(2)});`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLife;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(0.0, 0.08, vLife) * pow(1.0 - vLife, 1.3);');
  };
  material.customProgramCacheKey = () => key;
  const points = new THREE.Points(g, material);
  points.renderOrder = 2;
  return points;
}

/**
 * The smoke: lumps that leave the fire small, swell as they climb, lean with the wind and thin
 * away, over and over, each on its own clock. They are lit like anything else, so they are grey by
 * day and dark by night, save where the fire still shows on their undersides.
 */
function smokeColumn(count: number, seed: number, time: { value: number }) {
  const lumps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    // a polyhedron comes without an index: every face has its own corners already
    const g = rough(new THREE.IcosahedronGeometry(1, 1), 0.16, seed + i * 7);
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    const n = g.attributes.position.count, puff = new Float32Array(n * 4);
    // when in the cycle it leaves, its pace, how far it wanders, and which way
    const mine = [(i + hash2(i, seed, 1) * 0.7) / count, 0.85 + hash2(i, seed, 2) * 0.3, 0.3 + hash2(i, seed, 3) * 0.7, hash2(i, seed, 4) * 6.283];
    for (let k = 0; k < n; k++) puff.set(mine, k * 4);
    g.setAttribute('puff', new THREE.BufferAttribute(puff, 4));
    lumps.push(g);
  }
  const merged = mergeGeometries(lumps, false)!;
  for (const g of lumps) g.dispose();
  merged.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, SMOKE_RISE / 2, 0), SMOKE_RISE);
  const m = new THREE.MeshLambertMaterial({ color: '#9d9995', transparent: true, depthWrite: false, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 puff; uniform float time; varying float vLife;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float life = fract(time * puff.y * 0.085 + puff.x);
        vLife = life;
        vec3 at = vec3(0.0, life * ${SMOKE_RISE.toFixed(1)}, 0.0);
        // it wanders as it climbs, and the wind takes it more the higher it gets
        at.xz += vec2(cos(puff.w + life * 2.6), sin(puff.w * 1.7 + life * 2.1)) * puff.z * (0.25 + life * 2.1) + vec2(0.5, 0.22) * life * life * 7.0;
        transformed = at + transformed * (0.34 + 1.5 * sqrt(life));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLife;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 0.6 * smoothstep(0.0, 0.05, vLife) * pow(1.0 - vLife, 1.15);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.42, 0.1) * pow(1.0 - vLife, 7.0) * 0.55;');
  };
  m.customProgramCacheKey = () => 'beacon-smoke';
  const mesh = new THREE.Mesh(merged, m);
  mesh.renderOrder = 2;
  return mesh;
}

export interface Beacons {
  group: THREE.Group;
  /** each realm's fire, hidden until its beacon is lit */
  fires: THREE.Group[];
}

/** Every realm's watchpost, built where it stands. `time` is the clock its fire moves by. */
export function buildBeacons(geo: Geo, time: { value: number }): Beacons {
  const group = new THREE.Group();
  group.name = 'beacons';
  const stone = surfaceMaterial('stone', '#ffffff', true);
  const soft = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const fire = fireMaterial(time);
  const soot = spot();
  const fires = REALM_DEFS.map((realm) => {
    const at = watchpost(realm.id as RealmId), road = alongGateRoad(realm.id as RealmId, 95);
    const y0 = groundY(geo, at.x, at.z), turn = Math.atan2(road.dx, road.dz);
    const parts = post(realm.id);
    const mesh = (list: THREE.BufferGeometry[], material: THREE.Material, name: string, shadows: boolean) => {
      const merged = mergeGeometries(list, false)!;
      for (const g of list) g.dispose();
      // the stone's surface is laid by the way each face looks: a face must look one way all over
      if (material === stone) merged.computeVertexNormals();
      const m = new THREE.Mesh(merged, material);
      m.name = name;
      m.castShadow = m.receiveShadow = shadows;
      m.userData.realm = realm.id;
      return m;
    };
    const standing = new THREE.Group();
    standing.name = 'watchpost';
    standing.userData.realm = realm.id;
    standing.position.set(at.x, y0, at.z);
    standing.rotation.y = turn;
    standing.add(mesh(parts.stone, stone, 'beacon stone', true), mesh(parts.soft, soft, 'beacon soft', true));
    const alight = new THREE.Group();
    alight.name = 'beacon fire';
    alight.userData.realm = realm.id;
    alight.add(mesh(parts.fire, fire, 'beacon flames', false), mesh(parts.embers, glow, 'beacon embers', false));
    const sparks = rising(26, 5.5, 0.5, 0.4, 11 + realm.id, new THREE.PointsMaterial({ color: '#ffb654', size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), time, 'beacon-sparks');
    sparks.name = 'beacon sparks';
    sparks.position.y = BEACON.top + 1;
    const smoke = smokeColumn(16, 31 + realm.id * 5, time);
    smoke.name = 'beacon smoke';
    smoke.position.y = BEACON.top + 1.6;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soot, color: '#ff9a3c', opacity: 0.7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.name = 'beacon halo';
    halo.position.y = BEACON.top + 1.3;
    halo.scale.setScalar(10);
    alight.add(smoke, sparks, halo);
    alight.visible = false;
    standing.add(alight);
    group.add(standing);
    return alight;
  });
  return { group, fires };
}
