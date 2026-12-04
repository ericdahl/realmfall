/**
 * Spindrift. Over open snow the wind picks the loose top of it up and carries it along the ground
 * in thin veils, in gusts, and off the crest of a ridge it streams out like smoke.
 *
 * A veil is a long card lying along the wind a hand above the snow, turned about the wind's line
 * to face the camera, with streaks of blown snow run through it by its shader. The veils stand on
 * a tile that repeats across the world, so there are always some near the camera and none is ever
 * made or thrown away: one is looked at again only when the camera has gone far enough for the
 * next copy of its spot to be the nearest. One draw for all of them.
 */
import * as THREE from 'three';
import type { Geo } from '../game/geo';
import { WATER_Y } from '../game/geo';
import { smoothstep } from '../game/noise';
import { hash2 } from '../game/rng';
import { nearestCopy } from './life';
import { groundColor, groundY } from './terrain';
import { woodAt } from './woods';

/** How many veils there are, the metres of the tile they repeat over, and the most a veil hides of what is behind it. */
export const SPINDRIFT = { veils: 260, tile: 84, thick: 0.85 };
/** The way the wind blows (the smoke of the keeps and the spray of the falls lean the same way). */
export const DRIFT_WIND = { x: 0.92, z: 0.38 };
/** Metres downwind that the ground is looked at, and the drop over them that doubles the drift. */
const LEE = 6, DROP = 2;
/** How much of the ground must be snow (the weight `groundColor` gives) for any to blow, and for it to blow freely. */
export const SNOW = [0.2, 0.42];

/** Where veil `i` lies within the tile. */
export function veilSpot(i: number): [number, number] {
  return [hash2(i, 1, 9173) * SPINDRIFT.tile, hash2(i, 2, 9173) * SPINDRIFT.tile];
}

const surf = new Float32Array(6), colour = new THREE.Color();

/**
 * How hard the snow drifts over this spot: nothing where the ground is not snow, or under trees,
 * or at the water; up to 1 over open snow (less over a thin patch of it); up to 2 where the ground
 * falls away downwind, on a crest.
 */
export function driftAt(geo: Geo, x: number, z: number): number {
  const h = geo.height(x, z);
  if (h < WATER_Y + 0.5) return 0;
  groundColor(geo, x, z, h, 0, colour, surf);
  const snow = smoothstep(SNOW[0], SNOW[1], surf[4]);
  if (snow <= 0 || woodAt(geo, x, z) >= 0.3) return 0;
  const drop = groundY(geo, x, z) - groundY(geo, x + DRIFT_WIND.x * LEE, z + DRIFT_WIND.z * LEE);
  return snow * (1 + Math.min(1, Math.max(0, drop / DROP)));
}

export class Spindrift {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  /** where each veil lies (x, the ground's height, z) and how hard it drifts there; nothing drifts at 0 */
  readonly at = new Float32Array(SPINDRIFT.veils * 4);
  /** the ground's height at its upwind end, its middle and its downwind end */
  private lie = new Float32Array(SPINDRIFT.veils * 3);
  private u = {
    time: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) },
  };
  private seated = { x: Infinity, z: Infinity };

  constructor(private geo: Geo) {
    this.group.name = 'spindrift';
    const n = SPINDRIFT.veils;
    const g = new THREE.InstancedBufferGeometry();
    // a card: x along the wind in five steps so it can follow the ground, y across it
    const pos: number[] = [], idx: number[] = [], STEPS = 5;
    for (let i = 0; i <= STEPS; i++) for (const y of [-1, 1]) pos.push(i / STEPS * 2 - 1, y, 0);
    for (let i = 0; i < STEPS; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    // each veil's own length, breadth, speed and place in the gusts
    const make = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) make.set([6 + hash2(i, 3, 9173) * 5, 1.1 + hash2(i, 4, 9173) * 1.1, 6 + hash2(i, 5, 9173) * 4, hash2(i, 6, 9173)], i * 4);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('lie', new THREE.InstancedBufferAttribute(this.lie, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('make', new THREE.InstancedBufferAttribute(make, 4));
    g.instanceCount = n;
    const f = (v: number) => v.toFixed(3);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u },
      fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec4 at; attribute vec3 lie; attribute vec4 make;
        uniform float time;
        varying vec2 vUv; varying float vA; varying vec4 vMake;
        const vec2 WIND = vec2(${f(DRIFT_WIND.x)}, ${f(DRIFT_WIND.z)});
        void main() {
          vUv = position.xy; vMake = make;
          // the snow comes in waves that cross the land with the wind, each a little ragged along its front
          float along = dot(at.xz, WIND), across = dot(at.xz, vec2(-WIND.y, WIND.x));
          float gust = 0.5 + 0.5 * sin((along - time * 9.0) * 0.045 + sin(across * 0.031) * 2.2 + make.w * 1.3);
          // (between the waves a little still creeps along the ground)
          gust = (0.3 + 0.7 * smoothstep(0.25, 0.8, gust)) * (0.75 + 0.25 * sin(time * 1.7 + make.w * 40.0));
          // the ground under the card, through its two ends and its middle
          float t = position.x;
          float y = lie.y + 0.5 * (lie.z - lie.x) * t + (0.5 * (lie.x + lie.z) - lie.y) * t * t;
          vec3 mid = vec3(at.x + WIND.x * t * make.x * 0.5, y, at.z + WIND.y * t * make.x * 0.5);
          // turned about the wind's line to face the camera, and raised so its lower edge clears the snow
          vec3 w = vec3(WIND.x, 0.0, WIND.y);
          vec3 side = cross(w, cameraPosition - mid);
          side = length(side) > 1e-3 ? normalize(side) : vec3(0.0, 1.0, 0.0);
          // a crest throws its snow higher
          float broad = make.y * (0.7 + 0.5 * at.w);
          vec3 p = mid + side * position.y * broad * 0.5;
          p.y += 0.1 + abs(side.y) * broad * 0.5 + max(0.0, t) * max(0.0, at.w - 1.0) * 0.5;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float far = -mvPosition.z;
          vA = gust * min(1.0, at.w * 1.4) * (0.7 + 0.3 * at.w) * smoothstep(1.5, 5.0, far) * (1.0 - smoothstep(${f(SPINDRIFT.tile * 0.36)}, ${f(SPINDRIFT.tile * 0.48)}, far));
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform vec3 light; uniform float time;
        varying vec2 vUv; varying float vA; varying vec4 vMake;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // streaks drawn out along the wind and carried down it
          float run = vUv.x * vMake.x * 0.5 - time * vMake.z;
          float s = noise(vec2(run * 0.22, vUv.y * 2.6 + vMake.w * 31.0)) * 0.65 + noise(vec2(run * 0.7, vUv.y * 7.0 + vMake.w * 17.0)) * 0.35;
          s = smoothstep(0.3, 0.72, s);
          // thin at both ends, and thinning upward from the snow it left
          float ends = (1.0 - smoothstep(0.45, 1.0, abs(vUv.x)));
          float edge = (1.0 - smoothstep(0.3, 1.0, abs(vUv.y)));
          float a = s * ends * edge * vA * ${f(SPINDRIFT.thick)};
          if (a < 0.004) discard;
          // (colours as the light meets them: blown snow glitters brighter than the snow it left, a little blue where it is thin)
          gl_FragColor = vec4(mix(vec3(0.9, 0.97, 1.15), vec3(2.0), s) * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.name = 'veils';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);
  }

  /** Bring every veil to the copy of its spot nearest the camera, and ask the ground there what it is. Returns how many moved. */
  settle(ax: number, az: number) {
    let moved = 0;
    const t = SPINDRIFT.tile, wx = DRIFT_WIND.x, wz = DRIFT_WIND.z;
    const make = this.mesh.geometry.attributes.make as THREE.InstancedBufferAttribute;
    for (let i = 0; i < SPINDRIFT.veils; i++) {
      const [bx, bz] = veilSpot(i);
      const x = nearestCopy(bx, ax, t), z = nearestCopy(bz, az, t);
      // kept at the graphics card's precision, so compare at it
      if (Math.fround(x) === this.at[i * 4] && Math.fround(z) === this.at[i * 4 + 2]) continue;
      moved++;
      const half = make.getX(i) / 2;
      const drift = driftAt(this.geo, x, z);
      const y = groundY(this.geo, x, z);
      this.at.set([x, y, z, drift], i * 4);
      if (drift > 0) this.lie.set([groundY(this.geo, x - wx * half, z - wz * half), y, groundY(this.geo, x + wx * half, z + wz * half)], i * 3);
    }
    if (moved) for (const name of ['at', 'lie']) (this.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute).needsUpdate = true;
    return moved;
  }

  /** @param time the renderer's clock (seconds); `light` is the colour of the light on things in the open */
  update(time: number, eye: { x: number; z: number }, light: THREE.Color, outdoors = true) {
    this.u.time.value = time;
    this.u.light.value.copy(light);
    // the veils are only looked over again once the camera has gone a few metres
    if (outdoors && Math.hypot(eye.x - this.seated.x, eye.z - this.seated.z) > 4) {
      this.seated.x = eye.x; this.seated.z = eye.z;
      this.settle(eye.x, eye.z);
    }
    // nothing to draw where no veil near the camera lies on snow
    let any = false;
    if (outdoors) for (let i = 3; i < this.at.length; i += 4) if (this.at[i] > 0) { any = true; break; }
    this.group.visible = outdoors && any;
  }
}
