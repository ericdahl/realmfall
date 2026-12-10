import * as THREE from 'three';
import { KEEP_HALF, type Site } from '../game/geo';
import { hash2 } from '../game/rng';
import { GATEHOUSE_H, TOWER_H, WALL_H } from './keeps';
import { FIRE } from './nightLights';
import { SIEGE_WIND } from './siegeSmoke';

/**
 * Fire on the walls of a keep that is hard pressed: burning patches on the gatehouse and the wall
 * heads, a tower roof alight at the worst of it, with sparks going up from each. They catch one
 * after another as the attack grows and die down over most of a minute once it stops.
 *
 * How hard a keep is pressed is the war's own reckoning, the blows each realm has struck at it
 * (`attackers`, which fades by itself) and how long since the last (`lastAttacked`), so the same
 * seed burns the same walls. Every flame and spark of every keep is one instanced draw, and
 * nothing is drawn while no keep burns.
 */
export const WALL_FIRE = {
  /** a keep starts to burn at this many blows' worth of attack and burns fully at the second */
  blows: [40, 160] as [number, number],
  /** it burns this long after the last blow, then dies down over `out` */
  hold: 20, out: 45,
  /** the fires catch over this many seconds, and fade no faster than over `cool` */
  catch: 6, cool: 40,
  /** flames to a fire, and sparks */
  tongues: 5, sparks: 5,
  /** seen from this near, fading over the last 100 m */
  seen: 900,
  /** the night light of a fire at full blaze */
  power: 26,
};

/** One place a keep can burn: where, how big the fire, and how hard the keep must be pressed before it catches (0 to 1). */
export interface FireSpot { x: number; y: number; z: number; size: number; at: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const H = KEEP_HALF;

/**
 * Where keep number `index` burns: on its gatehouse and the wall heads either side of the gate,
 * a corner tower's roof, then down the side walls. The order they catch in, and a little of where,
 * differs from keep to keep, but is the same every time.
 */
export function wallFireSpots(site: Site, groundY: number, index = 0): FireSpot[] {
  const cs = Math.cos(site.facing), sn = Math.sin(site.facing);
  // the same frame as the keep's own: +u out through the gate, v along the gate wall
  const places: [number, number, number, number, number][] = [
    // u, v, height, size, when it catches
    [H + 0.6, -3.6, GATEHOUSE_H + 0.2, 3.4, 0.0],
    [H - 0.4, -12.5, WALL_H + 0.3, 2.8, 0.18],
    [H - 0.4, 13.5, WALL_H + 0.3, 3.0, 0.3],
    [H + 0.6, 3.9, GATEHOUSE_H + 0.2, 2.6, 0.45],
    [H, index % 2 ? H : -H, TOWER_H + 1.2, 4.2, 0.6],
    [H - 9, index % 2 ? -H : H, WALL_H + 0.3, 2.6, 0.75],
    [H - 0.4, index % 2 ? 18 : -18, WALL_H + 0.3, 2.4, 0.88],
  ];
  return places.map(([u, v, y, size, at], i) => {
    const du = (hash2(i, index, 931) - 0.5) * 1.2, dv = (hash2(i, index, 932) - 0.5) * 2.4;
    return {
      x: site.x + (u + du) * cs - (v + dv) * sn, y: groundY + y, z: site.z + (u + du) * sn + (v + dv) * cs,
      size: size * (0.85 + 0.3 * hash2(i, index, 933)),
      // the first always catches first; the rest a little sooner or later at each keep
      at: i === 0 ? 0 : clamp01(at + (hash2(i, index, 934) - 0.5) * 0.12),
    };
  });
}

/**
 * How hard a keep is pressed at `now`, 0 to 1: the blows struck at it, while the fighting lasts
 * and for `hold` seconds after, then dying away over `out`.
 */
export function wallHeat(keep: { lastAttacked: number; attackers: Map<number, number> }, now: number) {
  const since = now - keep.lastAttacked;
  if (since < 0) return 0;
  let blows = 0;
  for (const v of keep.attackers.values()) blows += v;
  const [lo, hi] = WALL_FIRE.blows;
  return clamp01((blows - lo) / (hi - lo)) * clamp01(1 - (since - WALL_FIRE.hold) / WALL_FIRE.out);
}

/** How fully a fire burns at `heat`: not at all until the keep is pressed as hard as `at`, fully a little past it. */
export const burning = (heat: number, at: number) => (heat <= 0 ? 0 : clamp01((heat - at) / 0.12 + (at === 0 ? 0.5 : 0)));

const f = (n: number) => n.toFixed(2);

export class WallFires {
  readonly mesh: THREE.Mesh;
  /** each keep's heat as it is shown, eased */
  readonly heat: number[];
  readonly spots: FireSpot[][];
  private u: { time: { value: number }; vh: { value: number }; night: { value: number }; heat: { value: number[] } };
  /** the fires burning this frame, as lights for the night */
  readonly lit: { x: number; y: number; z: number; color: THREE.Color; power: number; phase: number }[] = [];

  constructor(sites: Site[], ground: (x: number, z: number) => number) {
    this.spots = sites.map((s, k) => wallFireSpots(s, ground(s.x, s.z), k));
    // along each keep's gate wall
    const wall = sites.map((s) => ({ x: -Math.sin(s.facing), z: Math.cos(s.facing) }));
    this.heat = sites.map(() => 0);
    const per = WALL_FIRE.tongues + WALL_FIRE.sparks;
    const count = this.spots.reduce((n, s) => n + s.length * per, 0);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    const spot = new Float32Array(count * 4), seed = new Float32Array(count * 4);
    let j = 0;
    this.spots.forEach((list, k) => list.forEach((s, i) => {
      for (let n = 0; n < per; n++, j++) {
        const tongue = n < WALL_FIRE.tongues;
        // the flames of one fire stand side by side along the wall, the tallest in the middle
        const mid = (WALL_FIRE.tongues - 1) / 2;
        const off = tongue ? (n - mid) * 0.34 * s.size : (hash2(i * 7 + n, k, 941) - 0.5) * s.size * 1.4;
        const tall = tongue ? 1 - 0.22 * Math.abs(n - mid) + 0.15 * hash2(i * 7 + n, k, 944) : 1;
        spot.set([s.x + off * wall[k].x, s.y, s.z + off * wall[k].z, s.size * tall], j * 4);
        // when it catches, its own phase, its keep, and whether it is a flame (-1) or a spark (its pace)
        seed.set([s.at, hash2(i * 7 + n, k, 942), k, tongue ? -1 : 0.5 + hash2(i * 7 + n, k, 943)], j * 4);
      }
    }));
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    const N = Math.max(1, sites.length);
    this.u = { time: { value: 0 }, vh: { value: 800 }, night: { value: 0 }, heat: { value: this.heat.slice() } };
    if (!this.u.heat.value.length) this.u.heat.value.push(0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u },
      fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec4 spot; attribute vec4 seed;
        uniform float heat[${N}]; uniform float time; uniform float night;
        varying vec2 vUv; varying float vA; varying float vSpark; varying float vHot;
        void main() {
          float h = heat[int(seed.z + 0.5)];
          // a fire catches once the keep is pressed as hard as it needs, and is full a little past that
          float b = h <= 0.0 ? 0.0 : clamp((h - seed.x) / 0.12 + (seed.x == 0.0 ? 0.5 : 0.0), 0.0, 1.0);
          vec3 c = spot.xyz;
          vec2 size;
          vSpark = 0.0; vHot = 1.0;
          if (seed.w < 0.0) {
            // a flame: it leaps and sinks, never twice the same
            float leap = 0.8 + 0.2 * sin(time * 7.3 + seed.y * 40.0) + 0.12 * sin(time * 13.1 + seed.y * 17.0);
            size = vec2(spot.w * 0.7, spot.w * 1.7 * (0.35 + 0.65 * b) * leap);
          } else {
            // a spark: up from the fire and away on the wind
            float age = fract(time * 0.45 * seed.w + seed.y);
            c.y += spot.w * (0.4 + 4.5 * age * seed.w);
            c.xz += vec2(${f(SIEGE_WIND.x)}, ${f(SIEGE_WIND.z)}) * 3.0 * age * age
              + vec2(sin(time * 2.3 + seed.y * 40.0), cos(time * 1.9 + seed.y * 30.0)) * 0.6 * age;
            size = vec2(0.22, 0.22);
            vSpark = 1.0; vHot = 1.0 - age;
            b *= smoothstep(0.0, 0.1, age) * (1.0 - age);
          }
          // a billboard, upright: it turns to the camera about its foot
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          float far = -mv.z;
          mv.xy += vec2(position.x * size.x, position.y * size.y);
          // the wind and its own heat bend a flame at the tip
          if (seed.w < 0.0) mv.x += position.y * position.y * size.x * 0.35 * sin(time * 2.3 + seed.y * 20.0);
          gl_Position = projectionMatrix * mv;
          vA = b * (1.0 - smoothstep(${f(WALL_FIRE.seen - 100)}, ${f(WALL_FIRE.seen)}, far));
          // from far off a spark would shrink to nothing: it is only drawn near
          if (vSpark > 0.5) vA *= 1.0 - smoothstep(120.0, 220.0, far);
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = uv;
          #include <begin_vertex>
          vec4 mvPosition = mv;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform float time; uniform float night;
        varying vec2 vUv; varying float vA; varying float vSpark; varying float vHot;
        void main() {
          vec2 p = vUv - vec2(0.5, 0.0);
          float a;
          vec3 col;
          if (vSpark > 0.5) {
            a = (1.0 - smoothstep(0.1, 0.5, length(p))) * vA;
            col = mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.8, 0.35), vHot);
          } else {
            // a tongue of flame: broad at its foot, licking to a point, its edge never still
            float y = vUv.y;
            float lick = sin(y * 7.0 - time * 9.0 + vA * 3.0) * 0.07 * y + sin(y * 13.0 - time * 14.0) * 0.03 * y;
            float wid = 0.46 * pow(1.0 - y, 0.7) * smoothstep(0.0, 0.12, y + 0.04);
            float d = abs(p.x + lick) / max(wid, 0.001);
            float body = 1.0 - smoothstep(0.55, 1.0, d);
            float core = (1.0 - smoothstep(0.0, 0.6, d)) * (1.0 - smoothstep(0.15, 0.6, y));
            a = body * (1.0 - smoothstep(0.55, 1.0, y)) * vA;
            col = mix(vec3(0.8, 0.12, 0.01), vec3(1.0, 0.38, 0.04), body);
            col = mix(col, vec3(1.0, 0.72, 0.28), core * (1.0 - 0.4 * y));
          }
          if (a < 0.004) discard;
          // firelight is no brighter by day, but against the dark it is all there is
          gl_FragColor = vec4(col * (1.2 + 0.3 * night), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.name = 'wall fires';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /**
   * Follow the war: `keeps` in the order the sites were given. `eye` is where the camera is; a
   * keep burning farther off than the fires are seen is as good as out. Nothing is drawn while no
   * keep burns, or underground.
   */
  update(keeps: { lastAttacked: number; attackers: Map<number, number> }[], now: number, dt: number, time: number, viewHeight: number, night: number, eye: { x: number; z: number }, underground = false) {
    let seen = false;
    this.lit.length = 0;
    for (let k = 0; k < this.heat.length; k++) {
      const want = keeps[k] ? wallHeat(keeps[k], now) : 0;
      // fires take a few seconds to catch and most of a minute to burn down, even once a keep has fallen
      const h = this.heat[k];
      this.heat[k] = want > h ? Math.min(want, h + dt / WALL_FIRE.catch) : Math.max(want, h - dt / WALL_FIRE.cool);
      this.u.heat.value[k] = this.heat[k];
      if (this.heat[k] <= 0) continue;
      const s0 = this.spots[k][0];
      if (Math.hypot(s0.x - eye.x, s0.z - eye.z) > WALL_FIRE.seen + KEEP_HALF) continue;
      seen = true;
      this.spots[k].forEach((s, i) => {
        const b = burning(this.heat[k], s.at);
        if (b > 0) this.lit.push({ x: s.x, y: s.y + s.size * 0.6, z: s.z, color: FIRE_COLOR, power: WALL_FIRE.power * b * s.size / 3, phase: k * 7.3 + i * 1.9 });
      });
    }
    this.mesh.visible = seen && !underground;
    if (!this.mesh.visible) { this.lit.length = 0; return; }
    this.u.time.value = time;
    this.u.vh.value = viewHeight;
    this.u.night.value = night;
  }

  /** Draws this frame: 0 or 1. */
  get draws() { return this.mesh.visible ? 1 : 0; }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const FIRE_COLOR = new THREE.Color(FIRE);
