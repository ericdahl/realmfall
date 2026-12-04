/**
 * Hroth's hot springs, where `game/springs.ts` says they rise: a pool of milky blue-green water
 * that never freezes, a pale crust of mineral round its lip, dark wet earth where the snow has
 * melted back and a band of green before the snow begins again, with steam standing over it and
 * leaning off on the wind. From far off across the snow the steam is what is seen.
 *
 * Two draws for all of them: the ground of every spring is one mesh laid on the terrain, and the
 * steam is one set of cards that the graphics card moves and turns to the camera.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Geo, Spring } from '../game/geo';
import { hash2 } from '../game/rng';
import { groundY } from './terrain';

/** Puffs of steam to a spring, seconds one lasts, metres it rises and is carried downwind, and how much of what is behind the thickest hides. */
export const STEAM = { puffs: 28, life: 10, rise: 13, lean: 6, thick: 0.9 };
/** The way the wind blows (the smoke of the hearths leans the same way). */
const WIND = { x: 0.92, z: 0.38 };

/**
 * A spring's ground, ring by ring from the middle out: how far out (1 is the foot of the lip, the
 * last the edge of the melted ground), how high over the water or the ground, what colour, and how
 * solid. The water and the lip stand level; the rest lies on the ground as it finds it.
 */
const RINGS: readonly { t: number; y: number; colour: string; a: number; level?: boolean }[] = [
  { t: 0.45, y: 0, colour: '#46a9a8', a: 1, level: true },
  { t: 0.74, y: 0, colour: '#7cc9bf', a: 1, level: true },
  { t: 0.88, y: 0, colour: '#b3ddcf', a: 1, level: true },
  { t: 0.94, y: 0.09, colour: '#cfc8b2', a: 1, level: true },
  { t: 1.04, y: 0.05, colour: '#b0a68c', a: 1 },
  { t: 1.2, y: 0.045, colour: '#6f6555', a: 1 },
  { t: 1.6, y: 0.04, colour: '#473f36', a: 0.95 },
  { t: 2.15, y: 0.04, colour: '#4d5236', a: 0.8 },
  { t: 2.8, y: 0.04, colour: '#59643b', a: 0 },
];
const SPOKES = 20;
/** How far from a spring's middle its ground reaches, in pool radii at most. */
export const SPRING_REACH = RINGS[RINGS.length - 1].t * 1.4;

/** One spring's ground, in the world, with a colour and a solidity at every corner. */
export function springGround(geo: Geo, s: Spring): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color(), next = new THREE.Color();
  const h = (k: number, q: number) => hash2(s.seed + k, q, 5231);
  // no pool is round: each spoke its own length, and neighbours not far apart
  const reach = (k: number) => {
    const a = (k / SPOKES) * Math.PI * 2;
    return 0.88 + 0.24 * (0.5 + 0.5 * Math.sin(a * 2 + h(0, 1) * 6.28) * Math.cos(a * 3 + h(0, 2) * 6.28)) + (h(k, 3) - 0.5) * 0.08;
  };
  // the water stands level with the highest ground under its lip, so none of it is buried
  let level = groundY(geo, s.x, s.z);
  for (let k = 0; k < SPOKES; k++) {
    const a = (k / SPOKES) * Math.PI * 2, r = s.r * reach(k);
    level = Math.max(level, groundY(geo, s.x + Math.cos(a) * r, s.z + Math.sin(a) * r));
  }
  level += 0.05;
  pos.push(s.x, level, s.z);
  c.set('#3f9fa3'); col.push(c.r, c.g, c.b, 1);
  for (let k = 0; k < SPOKES; k++) {
    const a = (k / SPOKES) * Math.PI * 2, wob = reach(k);
    RINGS.forEach((ring, i) => {
      const last = i === RINGS.length - 1;
      // the melted ground runs out in tongues
      const out = ring.level ? 1 + (wob - 1) * 0.5 : last ? wob * (k % 2 ? 0.86 : 1.1 + h(k, 4) * 0.1) : wob * (1 + (h(k, 10 + i) - 0.5) * 0.12 * (i - 3));
      const x = s.x + Math.cos(a) * s.r * ring.t * out, z = s.z + Math.sin(a) * s.r * ring.t * out;
      // the crust is thicker in some places than others
      const y = ring.level ? level + ring.y * (i === 3 ? 0.5 + h(k, 5) : 1) : Math.max(groundY(geo, x, z) + ring.y, i === 4 ? level - 0.25 : -Infinity);
      pos.push(x, y, z);
      c.set(ring.colour);
      // each ring shades toward the next, unevenly, so the bands do not read as rings
      if (!last && !ring.level) c.lerp(next.set(RINGS[i + 1].colour), h(k, 20 + i) * 0.5);
      if (!ring.level) c.multiplyScalar(0.9 + h(k, 40 + i) * 0.2);
      col.push(c.r, c.g, c.b, ring.a);
    });
  }
  const R = RINGS.length, at = (k: number, ring: number) => 1 + (k % SPOKES) * R + ring;
  for (let k = 0; k < SPOKES; k++) {
    idx.push(0, at(k + 1, 0), at(k, 0));
    for (let ring = 0; ring < R - 1; ring++) idx.push(at(k, ring), at(k + 1, ring), at(k + 1, ring + 1), at(k, ring), at(k + 1, ring + 1), at(k, ring + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.level = level;
  return g;
}

export class Springs {
  readonly group = new THREE.Group();
  readonly ground?: THREE.Mesh;
  readonly steam?: THREE.Mesh;
  private u = { time: { value: 0 }, thick: { value: STEAM.thick }, light: { value: new THREE.Color(1, 1, 1) } };

  constructor(geo: Geo, readonly springs: Spring[] = geo.springs) {
    this.group.name = 'springs';
    if (!springs.length) return;
    const grounds = springs.map((s) => springGround(geo, s));
    this.ground = new THREE.Mesh(mergeGeometries(grounds), new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.ground.name = 'spring ground';
    this.ground.receiveShadow = true;
    this.ground.renderOrder = 1;
    this.group.add(this.ground);

    const n = springs.length * STEAM.puffs, pos = new Float32Array(n * 3), puff = new Float32Array(n * 4);
    springs.forEach((s, i) => {
      const level = grounds[i].userData.level as number;
      for (let k = 0; k < STEAM.puffs; k++) {
        const j = i * STEAM.puffs + k;
        // it comes off the whole of the water, not one point of it
        const a = hash2(j, 1, 5303) * Math.PI * 2, d = Math.sqrt(hash2(j, 2, 5303)) * s.r * 0.6;
        pos.set([s.x + Math.cos(a) * d, level + 0.2, s.z + Math.sin(a) * d], j * 3);
        // when in the cycle this puff leaves, how big the spring is, its own wander, how fast it ages
        puff.set([(k + hash2(i, k, 5304) * 0.7) / STEAM.puffs + hash2(i, 2, 5305), s.r / 3.2, hash2(j, 3, 5306), (0.85 + hash2(i, 4, 5305) * 0.3) / STEAM.life], j * 4);
      }
    });
    for (const g of grounds) g.dispose();
    // a card to a puff, turned to the camera by the shader (a point as big as a puff seen close to is more than some cards will draw)
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('home', new THREE.InstancedBufferAttribute(pos, 3));
    g.setAttribute('puff', new THREE.InstancedBufferAttribute(puff, 4));
    g.instanceCount = n;
    const f = (v: number) => v.toFixed(2);
    this.steam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u },
      fog: true, transparent: true, depthWrite: false,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec3 home; attribute vec4 puff; uniform float time; uniform float thick;
        varying float vA; varying float vAge; varying vec2 vUv;
        void main() {
          float age = fract(time * puff.w + puff.x);
          vec3 p = home;
          // it lingers on the water, then lifts, and the wind takes it more the higher it gets
          p.y += ${f(STEAM.rise)} * (0.8 + 0.2 * puff.y) * age * (0.55 + 0.45 * age);
          float gust = 0.7 + 0.3 * sin(time * 0.23 + home.x * 0.05);
          p.xz += vec2(${f(WIND.x)}, ${f(WIND.z)}) * ${f(STEAM.lean)} * age * age * gust;
          p.xz += vec2(sin(time * 0.5 + puff.z * 40.0 + age * 5.0), cos(time * 0.43 + puff.z * 31.0 + age * 4.0)) * 0.7 * age;
          float size = (2.0 + 6.5 * age) * (0.7 + 0.3 * puff.y);
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          // thin where the camera stands in it, so walking through the steam does not white the screen out
          float near = smoothstep(1.0, 7.0, -mvPosition.z);
          mvPosition.xy += position.xy * size * 0.5;
          gl_Position = projectionMatrix * mvPosition;
          vA = smoothstep(0.0, 0.04, age) * pow(1.0 - age, 1.3) * thick * (0.35 + 0.65 * near);
          vAge = age; vUv = position.xy;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform vec3 light; varying float vA; varying float vAge; varying vec2 vUv;
        void main() {
          float d = length(vUv);
          float a = (1.0 - smoothstep(0.15, 1.0, d)) * vA;
          if (a < 0.004) discard;
          // white, a breath of the water's own colour while it is still low
          gl_FragColor = vec4(mix(vec3(0.9, 1.05, 1.04), vec3(1.25), smoothstep(0.0, 0.4, vAge)) * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.steam.name = 'steam';
    this.steam.frustumCulled = false;
    this.steam.renderOrder = 2;
    this.group.add(this.steam);
  }

  /**
   * @param time the renderer's clock (seconds); `light` is the colour of the light on things in the
   * open; `dark` is how far the day has gone, 0 at noon to 1 at night: the colder the air, the thicker the steam
   */
  update(time: number, light: THREE.Color, dark: number, outdoors = true) {
    this.u.time.value = time;
    this.u.light.value.copy(light);
    this.u.thick.value = STEAM.thick * (0.8 + 0.35 * dark);
    this.group.visible = outdoors;
  }
}

/** The ground the trees keep off round each spring. */
export const springGlades = (springs: Spring[]) => springs.map((s) => ({ x: s.x, z: s.z, r: s.r * SPRING_REACH + 2 }));
/** How far from a spring's middle anything else scattered on the land should keep. */
export const springClear = (springs: Spring[], more = 10) => springs.map((s) => ({ x: s.x, z: s.z, r: s.r * SPRING_REACH + more }));
