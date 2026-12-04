import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { lump, paint } from './doorways';
import { fieldAt } from './fields';
import { FIRE, flame, type Lit } from './nightLights';
import { pitched, rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';

/**
 * Travellers' camps by the road: a ridge tent and a lean-to in faded cloth of the realm, a ring
 * of fire stones under a cooking tripod, a log to sit on, bedrolls and packs. Nobody is home, but
 * the fire is lit at dusk and can be seen from the next rise, so there is something to steer by
 * between the towns after dark.
 *
 * The plan follows from the roads and the lie of the land; nothing here is in the simulation.
 * Every camp together is one mesh, and the fires are handed to the night lights, which draw the
 * flames, the glow round them and the light on the ground.
 */
export const ROAD_CAMPS = {
  /** camps in each realm and in the frontier, and how far apart */
  realm: 3, frontier: 4, apart: 110,
  /** how far off the road a camp sits, and how far from any town, keep or gate */
  road: [9, 16], site: 55,
  /** the ground it wants: this far above the water, no higher than this, and no more than `fall` of drop across the camp */
  dry: 0.7, high: 30, fall: 0.9,
  /** trees and grass keep this far off the fire */
  yard: 7,
  /** drawn a little over life size, as the houses are, to hold its own beside the hero */
  scale: 1.25,
};

/** A camp: where its fire is, which way the road lies from it, and whose cloth it flies (-1 on the frontier). */
export interface RoadCamp { x: number; z: number; turn: number; realm: number; seed: number }

type Avoid = { x: number; z: number; r?: number };

/** Where the camps are: level dry ground a few strides off a road, far from walls and from each other. */
export function planRoadCamps(geo: Geo, avoid: Avoid[] = []): RoadCamp[] {
  const out: RoadCamp[] = [];
  const good = (x: number, z: number) => {
    const rd = roadDist(x, z);
    if (rd < ROAD_CAMPS.road[0] || rd > ROAD_CAMPS.road[1]) return false;
    const h = geo.height(x, z);
    if (h < WATER_Y + ROAD_CAMPS.dry || h > ROAD_CAMPS.high || fieldAt(geo, x, z)) return false;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (Math.abs(geo.height(x + Math.cos(a) * 5.5, z + Math.sin(a) * 5.5) - h) > ROAD_CAMPS.fall) return false;
    }
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + ROAD_CAMPS.site) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < (a.r ?? 10) + ROAD_CAMPS.yard + 4) return false;
    return out.every((o) => Math.hypot(o.x - x, o.z - z) >= ROAD_CAMPS.apart);
  };
  const settle = (realm: number, want: number, at: (k: number) => [number, number]) => {
    let got = 0;
    for (let k = 0; k < 20000 && got < want; k++) {
      const [x, z] = at(k);
      if (!good(x, z)) continue;
      // which way the road lies: the nearest of a ring of points round the fire
      let best = Infinity, turn = 0;
      for (let j = 0; j < 24; j++) {
        const a = (j / 24) * Math.PI * 2, d = roadDist(x + Math.cos(a) * 6, z + Math.sin(a) * 6);
        if (d < best) { best = d; turn = a; }
      }
      out.push({ x, z, turn, realm, seed: 8000 + out.length * 59 });
      got++;
    }
  };
  REALM_DEFS.forEach((r) => settle(r.id, ROAD_CAMPS.realm, (k) => {
    const a = r.angle + (hash2(k, r.id, geo.seed + 1601) - 0.5) * 1.9, rad = FRONTIER_R + 40 + hash2(k, r.id, geo.seed + 1602) * (WORLD_R - 260 - FRONTIER_R);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  }));
  settle(-1, ROAD_CAMPS.frontier, (k) => {
    const a = hash2(k, 7, geo.seed + 1603) * Math.PI * 2, rad = 120 + hash2(k, 7, geo.seed + 1604) * (FRONTIER_R - 180);
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  });
  return out;
}

const CANVAS = '#b8ad98', POLE = '#6f5a41', CHAR = '#2b2420', IRON = '#3a3836', HIDE = '#7b6248';
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
/** A realm's cloth after a season on the road. */
export function campCloth(realm: number) {
  return realm < 0 ? CANVAS : '#' + tmp.set(REALM_DEFS[realm].color).lerp(tmp2.set(CANVAS), 0.68).getHexString();
}

const rod = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, sides = 5) => {
  const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
};

/**
 * One camp about its fire at the origin, the road lying along +x, on flat ground at y = 0.
 * (Laid out at life size below; `at` sets each piece down at the camp's scale.)
 * Each piece comes with where it stands, so it can be set on the ground there.
 */
export function campPieces(camp: RoadCamp): { g: THREE.BufferGeometry; x: number; z: number }[] {
  const r = (k: number) => hash2(camp.seed, k, 1605), cloth = campCloth(camp.realm);
  const pieces: { g: THREE.BufferGeometry; x: number; z: number }[] = [];
  const S = ROAD_CAMPS.scale;
  const at = (x: number, z: number, list: THREE.BufferGeometry[]) => { pieces.push({ g: mergeGeometries(list, false)!.scale(S, S, S), x: x * S, z: z * S }); list.forEach((g) => g.dispose()); };

  // the fire: a ring of stones, charred logs laid across each other, ash, and a tripod with a pot over it
  const fire: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + r(k) * 0.3;
    fire.push(paint(lump(0.17 + r(k + 10) * 0.07, camp.seed + k, 0.7).translate(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62), '#8f8a82', 0.7 + r(k + 20) * 0.3));
  }
  fire.push(paint(new THREE.CylinderGeometry(0.52, 0.56, 0.05, 9).translate(0, 0.025, 0), CHAR, 1.2));
  for (let k = 0; k < 3; k++) fire.push(paint(rod(-0.42, 0.1, 0, 0.42, 0.16, 0, 0.07, 6).rotateY(k * 2.1 + r(30 + k)), CHAR, 0.9 + k * 0.2));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.5;
    fire.push(paint(rod(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, Math.cos(a) * 0.04, 1.75, Math.sin(a) * 0.04, 0.03), POLE, 0.9));
  }
  fire.push(paint(rod(0, 1.7, 0, 0, 1.0, 0, 0.012, 4), IRON), paint(new THREE.CylinderGeometry(0.2, 0.15, 0.24, 8).translate(0, 0.88, 0), IRON, 1.1));
  at(0, 0, fire);

  // the tent: two cloth slopes on a ridge pole, its mouth to the fire, pegged out with guy lines
  const tx = -3.4, tz = 0.5 + r(40) * 0.8, tw = 2.5, tl = 3.1, th = 1.55;
  const tent: THREE.BufferGeometry[] = [
    paint(pitched(tw, tl, th, 0.035).rotateY(Math.PI / 2), cloth, 0.95),
    // the back is closed with a hanging cloth; the front stands open
    paint(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-tl / 2, 0, -tw / 2 + 0.05, -tl / 2, 0, tw / 2 - 0.05, -tl / 2, th - 0.03, 0], 3)), cloth, 0.78),
    paint(rod(tl / 2, 0, 0, tl / 2, th + 0.12, 0, 0.035), POLE), paint(rod(-tl / 2, 0, 0, -tl / 2, th + 0.12, 0, 0.035), POLE),
    paint(rod(-tl / 2 - 0.1, th, 0, tl / 2 + 0.1, th, 0, 0.028), POLE, 0.9),
    paint(rod(tl / 2, th + 0.05, 0, tl / 2 + 1.5, 0, 0.0, 0.01, 3), CANVAS, 0.8), paint(rod(-tl / 2, th + 0.05, 0, -tl / 2 - 1.4, 0, 0, 0.01, 3), CANVAS, 0.8),
    // a bedroll inside
    paint(new THREE.CylinderGeometry(0.15, 0.15, 1.7, 7).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(-0.3, 0.09, 0.45), HIDE, 1.05),
  ];
  for (const s of [-1, 1]) for (const e of [-1, 0, 1]) tent.push(paint(rod(e * tl * 0.46, 0.18, s * (tw / 2 - 0.1), e * tl * 0.46, 0, s * (tw / 2 + 0.45), 0.01, 3), CANVAS, 0.8));
  at(tx, tz, tent.map((g) => g.rotateY(0.15 * (r(41) - 0.5))));

  // the lean-to: one slope of cloth on two poles, its back to the weather
  const lx = 0.8 + r(42), lz = -3.3;
  const lean: THREE.BufferGeometry[] = [
    paint(new THREE.BoxGeometry(2.4, 0.03, 1.9).rotateX(-0.72).translate(0, 0.68, 0.1), cloth, 0.85),
    paint(rod(-1.15, 0, 0.82, -1.15, 1.36, 0.82, 0.03), POLE), paint(rod(1.15, 0, 0.82, 1.15, 1.36, 0.82, 0.03), POLE),
    paint(rod(-1.2, 1.32, 0.82, 1.2, 1.32, 0.82, 0.025), POLE, 0.9),
    // packs and a bedroll under it
    paint(rough(new THREE.BoxGeometry(0.5, 0.42, 0.36, 2, 2, 2).translate(-0.55, 0.21, 0.15), 0.03, camp.seed + 60), HIDE, 0.85),
    paint(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 7).rotateZ(Math.PI / 2).translate(-0.55, 0.52, 0.15), cloth, 0.8),
    paint(rough(new THREE.BoxGeometry(0.4, 0.3, 0.34, 2, 2, 2).translate(0.5, 0.15, 0.3), 0.03, camp.seed + 61), '#8a7a5c', 0.9),
    paint(new THREE.CylinderGeometry(0.15, 0.15, 1.7, 7).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0.1, 0.09, -0.35), HIDE, 0.92),
  ];
  at(lx, lz, lean);

  // by the fire: a log to sit on, split wood stacked to hand, and a staff with the realm's rag on it
  at(0.3, 1.75, [paint(rough(new THREE.CylinderGeometry(0.2, 0.23, 1.9, 8, 3).rotateZ(Math.PI / 2).rotateY(0.25).translate(0, 0.2, 0), 0.02, camp.seed + 70), '#7a6248', 0.95)]);
  const wood: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) wood.push(paint(new THREE.CylinderGeometry(0.06, 0.07, 0.55, 5).rotateZ(Math.PI / 2).translate(0, 0.07 + Math.floor(k / 3) * 0.12, (k % 3) * 0.14 - 0.14 + (Math.floor(k / 3) % 2) * 0.07), '#9b7b55', 0.8 + r(80 + k) * 0.3));
  at(1.7, 0.9, wood);
  at(1.9, -1.2, [
    paint(rod(0, 0, 0, 0.08, 2.3, 0, 0.028), POLE, 0.85),
    paint(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.075, 2.2, 0, 0.068, 1.85, 0, 0.62, 1.98, 0.06], 3)), camp.realm < 0 ? '#8d8474' : REALM_DEFS[camp.realm].color, 0.9),
  ]);
  return pieces;
}

/** Every camp as one shape, each piece set on the drawn ground where it stands. */
export function campsGeometry(geo: Geo, camps: RoadCamp[]) {
  const list: THREE.BufferGeometry[] = [];
  for (const c of camps) {
    const cos = Math.cos(c.turn), sin = Math.sin(c.turn);
    for (const p of campPieces(c)) {
      const x = c.x + p.x * cos - p.z * sin, z = c.z + p.x * sin + p.z * cos;
      list.push(p.g.rotateY(-c.turn).translate(x, groundY(geo, x, z) - 0.02, z));
    }
  }
  if (!list.length) return new THREE.BufferGeometry();
  const g = mergeGeometries(list, false)!;
  list.forEach((p) => p.dispose());
  return g;
}

/** Builds the camps and lights their fires: the flames, glow and firelight go to `lit`, for the night lights to draw. */
export function buildRoadCamps(geo: Geo, camps: RoadCamp[], lit: Lit) {
  const mesh = new THREE.Mesh(campsGeometry(geo, camps), surfaceMaterial('weathered', '#ffffff', true));
  (mesh.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
  mesh.name = 'road camps';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  for (const c of camps) {
    const y = groundY(geo, c.x, c.z);
    lit.glow.push(...flame(c.x, y + 0.14, c.z, 0.95, FIRE), ...flame(c.x + 0.16, y + 0.14, c.z - 0.12, 0.6, FIRE));
    lit.halos.push({ x: c.x, y: y + 0.8, z: c.z, color: FIRE, size: 5.5 });
    lit.pools.push({ x: c.x, y: y + 0.08, z: c.z, color: FIRE, radius: 8 });
    lit.sources.push({ x: c.x, y: y + 0.9, z: c.z, color: FIRE, power: 22 });
  }
  return mesh;
}

/** Smoke and sparks of a camp fire: how many motes each, how long one lives, and how far off they are drawn. */
export const CAMP_SMOKE = { smoke: 18, smokeLife: 7, rise: 9, sparks: 8, sparkLife: 1.6, seen: 250 };

const SMOKE_OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>';

/**
 * What a camp fire gives off: a thread of grey smoke by day, when the fire is out and the ashes
 * are still warm, and sparks off the flames by night. Two draws for every camp together, and
 * every mote is moved in the vertex shader from the clock alone.
 */
export class CampSmoke {
  readonly group = new THREE.Group();
  readonly smoke: THREE.Points;
  readonly sparks: THREE.Points;
  private u = { time: { value: 0 }, vh: { value: 800 }, night: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) } };

  constructor(geo: Geo, camps: RoadCamp[]) {
    this.group.name = 'camp smoke';
    const cloud = (per: number, salt: number) => {
      const n = camps.length * per, pos = new Float32Array(n * 3), mote = new Float32Array(n * 3);
      camps.forEach((c, i) => {
        const y = groundY(geo, c.x, c.z);
        for (let k = 0; k < per; k++) {
          const j = i * per + k, r = (q: number) => hash2(c.seed + k, q, salt);
          pos.set([c.x + (r(1) - 0.5) * 0.5, y + 0.4, c.z + (r(2) - 0.5) * 0.5], j * 3);
          // when in its life it starts, how big it is, and its own wobble
          mote.set([(k + r(3)) / per, 0.75 + r(4) * 0.5, r(5)], j * 3);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('mote', new THREE.BufferAttribute(mote, 3));
      return g;
    };
    const f2 = (v: number) => v.toFixed(2);
    const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u };
    const size = `gl_PointSize = min(size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, far), vh * 0.33);`;
    const reach = `(1.0 - smoothstep(${f2(CAMP_SMOKE.seen - 60)}, ${f2(CAMP_SMOKE.seen)}, far)) * smoothstep(3.0, 9.0, far)`;
    this.smoke = new THREE.Points(cloud(CAMP_SMOKE.smoke, 1501), new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: false,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec3 mote; uniform float time; uniform float vh; uniform float night; varying float vA;
        void main() {
          float age = fract(time / ${f2(CAMP_SMOKE.smokeLife)} + mote.x);
          vec3 p = position;
          // up off the ashes, leaning further with the wind the higher it gets
          p.y += ${f2(CAMP_SMOKE.rise)} * age * (1.3 - 0.3 * age);
          p.xz += vec2(0.92, 0.38) * 4.0 * age * age + vec2(sin(time * 0.6 + mote.z * 40.0), cos(time * 0.5 + mote.z * 31.0)) * 0.5 * age;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float far = -mvPosition.z, size = (0.45 + 2.3 * age) * mote.y;
          ${size}
          // (thick over the ashes and thinning as it climbs, so it reads as a thread and not as a puff in the sky)
          vA = 0.42 * smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.1, 1.0, age)) * (1.0 - night) * ${reach};
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform vec3 light; varying float vA;
        void main() {
          float a = (1.0 - smoothstep(0.1, 1.0, length(gl_PointCoord - 0.5) * 2.0)) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vec3(0.56, 0.57, 0.6) * light, a);
          ${SMOKE_OUT}
        }`,
    }));
    this.sparks = new THREE.Points(cloud(CAMP_SMOKE.sparks, 1502), new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec3 mote; uniform float time; uniform float vh; uniform float night; varying float vA;
        void main() {
          float age = fract(time / ${f2(CAMP_SMOKE.sparkLife)} + mote.x);
          vec3 p = position;
          // flung up off the flames, wavering, and out before they fall
          p.y += 0.3 + 2.5 * age * mote.y;
          p.xz += vec2(sin(time * 5.0 + mote.z * 40.0), cos(time * 4.3 + mote.z * 27.0)) * 0.25 * age + vec2(0.92, 0.38) * 0.5 * age;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float far = -mvPosition.z, size = 0.12 * mote.y;
          gl_PointSize = max(1.5, size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, far));
          vA = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.55, 1.0, age)) * night * ${reach};
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        varying float vA;
        void main() {
          float a = (1.0 - smoothstep(0.2, 1.0, length(gl_PointCoord - 0.5) * 2.0)) * vA;
          if (a < 0.004) discard;
          // (they glow: the light of the hour does not colour them, and fog only thins them)
          gl_FragColor = vec4(vec3(1.0, 0.62, 0.2) * a, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #ifdef USE_FOG
            gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        }`,
    }));
    this.smoke.name = 'camp smoke';
    this.sparks.name = 'camp sparks';
    for (const p of [this.smoke, this.sparks]) { p.frustumCulled = false; p.renderOrder = 2; }
    this.group.add(this.smoke, this.sparks);
    this.group.visible = camps.length > 0;
  }

  /** `night` is how dark it is (0 by day, 1 at night): smoke by day, sparks after dark. */
  update(time: number, viewHeight: number, night: number, light: THREE.Color, underground: boolean) {
    this.group.visible = !underground && this.smoke.geometry.attributes.position.count > 0;
    if (!this.group.visible) return;
    this.u.time.value = time;
    this.u.vh.value = viewHeight;
    this.u.night.value = night;
    this.u.light.value.copy(light);
    this.smoke.visible = night < 0.99;
    this.sparks.visible = night > 0.01;
  }

  dispose() {
    for (const p of [this.smoke, this.sparks]) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
  }
}
