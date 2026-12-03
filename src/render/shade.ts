import * as THREE from 'three';
import { Geo, WORLD_R } from '../game/geo';
import { HAZE } from './haze';
import { TERRAIN_SEGS } from './terrain';

/**
 * Shade under trees too far off for the sun's shadow map, which reaches only `REACH` metres from
 * the hero. Without it a distant wood is so many green shapes standing on a lit lawn.
 *
 * Each tree, bush and boulder gets one pool as wide as its crown, lying where its shadow would
 * fall for the hour. The pool is a small net draped over the ground by the vertex shader, which
 * reads the terrain's own grid of heights, so it follows a hillside wherever the sun puts it.
 * Pools fade out where the real shadows begin and as the haze takes the ground, and are all drawn
 * in a handful of calls.
 */

/** Real shadows fall this close to the hero; pools begin to show a little inside it. */
export const REACH = 80;
const FADE_FROM = 58;
/** How dark one pool is in full daylight. Where crowns overlap so do the pools, and a thick wood is dark beneath. */
export const DEPTH = 0.5;
/** Each pool is a net of this many squares a side, so it can bend over the ground. */
const NET = 3;
/** A shadow is this many times as long as the thing is tall at most, however low the sun. */
const MAX_LEAN = 1.5;

export interface Pooled { x: number; z: number; /** how wide the crown is, to its edge */ radius: number; /** how high the middle of the crown stands */ height: number }

/** Which way a pool lies from its trunk and how far, in metres for each metre the crown stands above the ground: away from the light, farther as it sinks. */
export function leanOf(light: THREE.Vector3, out = new THREE.Vector2()) {
  const flat = Math.hypot(light.x, light.z);
  if (flat < 1e-4) return out.set(0, 0);
  const far = Math.min(MAX_LEAN, flat / Math.max(light.y, 0.05));
  return out.set(-light.x / flat * far, -light.z / flat * far);
}

/** How much of a pool shows at a distance from the hero: none under the real shadows, all of it beyond them. */
export function poolShows(distance: number) {
  return THREE.MathUtils.smoothstep(distance, FADE_FROM, REACH);
}

const f = (n: number) => n.toFixed(2);

export class Shade {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  /** how many pools there are in all */
  count = 0;

  /**
   * @param ground the terrain's heights, one per vertex of its grid, row by row; worked out from
   *   `geo` if the terrain has not been built
   */
  constructor(geo: Geo, ground?: { heights: Float32Array; segs: number }) {
    this.group.name = 'shade';
    const segs = ground?.segs ?? TERRAIN_SEGS, side = segs + 1;
    let heights = ground?.heights;
    if (!heights) {
      heights = new Float32Array(side * side);
      const cell = (WORLD_R * 2) / segs;
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) heights[j * side + i] = geo.height(-WORLD_R + i * cell, -WORLD_R + j * cell);
    }
    const map = new THREE.DataTexture(heights, side, side, THREE.RedFormat, THREE.FloatType);
    map.minFilter = map.magFilter = THREE.NearestFilter;
    map.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        lean: { value: new THREE.Vector2() }, hero: { value: new THREE.Vector3() }, depth: { value: DEPTH },
        heights: { value: null }, grid: { value: new THREE.Vector2(segs, WORLD_R) },
      }]),
      vertexShader: `
        attribute vec4 pool;
        uniform vec2 lean; uniform vec3 hero;
        uniform sampler2D heights; uniform vec2 grid;
        // the ground as it is drawn: flat across each half of each cell of the terrain's grid
        float groundAt(vec2 p) {
          vec2 g = (p + grid.y) / (2.0 * grid.y) * grid.x;
          vec2 i = clamp(floor(g), 0.0, grid.x - 1.0), f = g - i;
          ivec2 c = ivec2(i);
          float h00 = texelFetch(heights, c, 0).r, h10 = texelFetch(heights, c + ivec2(1, 0), 0).r;
          float h01 = texelFetch(heights, c + ivec2(0, 1), 0).r, h11 = texelFetch(heights, c + ivec2(1, 1), 0).r;
          return f.x + f.y <= 1.0 ? h00 + (h10 - h00) * f.x + (h01 - h00) * f.y : h11 + (h01 - h11) * (1.0 - f.x) + (h10 - h11) * (1.0 - f.y);
        }
        varying vec2 vAt; varying float vShow;
        #include <fog_pars_vertex>
        void main() {
          // the quad is a little wider than the crown, so the pool's soft edge has room
          vec2 on = pool.xz + position.xy * pool.w * 1.25 + lean * pool.y;
          vec3 at = vec3(on.x, groundAt(on) + 0.22, on.y);
          vAt = position.xy * 1.25;
          vShow = smoothstep(${f(FADE_FROM)}, ${f(REACH)}, distance(pool.xz, hero.xz));
          vec4 mvPosition = viewMatrix * vec4(at, 1.0);
          // nothing to draw under the real shadows: fold the quad away
          gl_Position = vShow > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float depth;
        varying vec2 vAt; varying float vShow;
        #include <fog_pars_fragment>
        void main() {
          float d = length(vAt);
          float a = (1.0 - smoothstep(0.7, 1.25, d)) * depth * vShow;
          #ifdef USE_FOG
            // the haze eats shade as it eats everything else
            float lost = smoothstep(fogNear, fogFar, vFogDepth);
            if (fogFar > ${f(HAZE.open)}) lost = min(${f(HAZE.cap)}, lost * (${f(HAZE.high)} + ${f(1 - HAZE.high)} * exp(-max(vFogHeight - ${f(HAZE.floor)}, 0.0) / ${f(HAZE.fall)})));
            a *= 1.0 - lost;
          #endif
          if (a < 0.004) discard;
          // what is left in shade is the sky's light: cool, and not black
          gl_FragColor = vec4(0.012, 0.022, 0.045, a);
        }`,
      transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.material.uniforms.heights.value = map;
  }

  /** Lay the pools for one patch of the map. They are culled together, so keep a patch compact. */
  add(geo: Geo, list: Pooled[]) {
    if (!list.length) return;
    const g = new THREE.InstancedBufferGeometry();
    const net = new THREE.PlaneGeometry(2, 2, NET, NET);
    g.setAttribute('position', net.attributes.position);
    g.setIndex(net.index);
    const pool = new Float32Array(list.length * 4);
    const box = new THREE.Box3();
    list.forEach((t, i) => {
      pool.set([t.x, t.height, t.z, t.radius], i * 4);
      box.expandByPoint(new THREE.Vector3(t.x, geo.height(t.x, t.z), t.z));
    });
    g.setAttribute('pool', new THREE.InstancedBufferAttribute(pool, 4));
    g.instanceCount = list.length;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    g.boundingSphere.radius += 30;
    const mesh = new THREE.Mesh(g, this.material);
    mesh.name = 'shade pools';
    // before the smoke, the sparks and the water's edge
    mesh.renderOrder = -2;
    this.group.add(mesh);
    this.count += list.length;
  }

  /** Each frame: where the hero stands, where the light comes from and how strong it is (0 to 1). */
  update(hero: THREE.Vector3, light: THREE.Vector3, strength: number) {
    const u = this.material.uniforms;
    u.hero.value.copy(hero);
    leanOf(light, u.lean.value);
    u.depth.value = DEPTH * strength;
    this.group.visible = strength > 0.02;
  }
}
