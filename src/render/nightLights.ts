import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONTIER_R, sectorOf } from '../game/geo';
import { hash2 } from '../game/rng';
import { wetness } from './weather';

/**
 * Light after dark: window panes, lantern glass and flames that glow, a soft halo round each
 * flame, a pool of light on the ground under it, and a few real lights that follow the hero from
 * lamp to lamp so the people and walls nearby are lit. All of it fades in as the sun goes down.
 */

/** What each realm burns: warm candle in Valmora, green-gold in Eldwyn, deep firelight in Hroth. */
export const REALM_LIGHT = ['#ffc46a', '#dfe58c', '#ff8a38'];
/** An open fire: braziers and torches. */
export const FIRE = '#ff7c2e';

export interface Lit {
  /** shapes that glow after dark, painted by `glowing` or `flame` */
  glow: THREE.BufferGeometry[];
  /** a soft glow hung in the air */
  halos: { x: number; y: number; z: number; color: string; size: number }[];
  /** light lying on the ground */
  pools: { x: number; y: number; z: number; color: string; radius: number }[];
  /** what can light the people and walls near it */
  sources: { x: number; y: number; z: number; color: string; power: number }[];
}

export const newLit = (): Lit => ({ glow: [], halos: [], pools: [], sources: [] });

/** Moths: the most there are in the world, and the smallest glow that draws any. */
export const MOTHS = { most: 600, glow: 2 };

/**
 * The moths of each light: three to six round every lantern, torch and fire bright enough to draw
 * them, none in the cold of Hroth. Where there are more lights than moths to go round, some
 * lights have none. The same every time for the same lights.
 */
export function mothHomes(halos: Lit['halos']): { x: number; y: number; z: number; color: string; count: number }[] {
  const key = (h: { x: number; z: number }, n: number) => hash2(Math.round(h.x * 10), Math.round(h.z * 10), n);
  const drawn = halos.filter((h) => h.size >= MOTHS.glow && !(sectorOf(h.x, h.z) === 2 && Math.hypot(h.x, h.z) > FRONTIER_R));
  const homes = drawn.map((h) => ({ x: h.x, y: h.y, z: h.z, color: h.color, count: 3 + Math.floor(key(h, 71) * 3.999) }));
  const all = homes.reduce((n, h) => n + h.count, 0);
  if (all <= MOTHS.most) return homes;
  const out: typeof homes = [];
  let n = 0;
  for (const h of homes) {
    if (key(h, 73) > MOTHS.most / all || n + h.count > MOTHS.most) continue;
    out.push(h);
    n += h.count;
  }
  return out;
}

const tmp = new THREE.Color(), tmp2 = new THREE.Color();

/** A light that can be given one of the real lights after dark. */
export interface Source { x: number; y: number; z: number; color: THREE.Color; power: number; phase: number }

/**
 * Paint a shape, already in its place in the world, to glow by night: `lit` then, `dim` by day.
 * `fade` darkens the glow toward the top of the shape, as firelight fades up a doorway.
 */
export function glowing(g: THREE.BufferGeometry, lit: string, dim: string, bright = 2.2, fade = 0): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  const count = n.attributes.position.count;
  const color = new Float32Array(count * 3), dims = new Float32Array(count * 3), flames = new Float32Array(count * 4);
  n.computeBoundingBox();
  const box = n.boundingBox!;
  const height = Math.max(1e-3, box.max.y - box.min.y);
  tmp2.set(dim);
  for (let i = 0; i < count; i++) {
    const up = (n.attributes.position.getY(i) - box.min.y) / height;
    tmp.set(lit).multiplyScalar(bright * (1 - fade * up));
    tmp.toArray(color, i * 3);
    tmp2.toArray(dims, i * 3);
    // the place sets the phase of its flicker
    flames.set([(box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2, 0], i * 4);
  }
  n.setAttribute('color', new THREE.BufferAttribute(color, 3));
  n.setAttribute('dim', new THREE.BufferAttribute(dims, 3));
  n.setAttribute('flame', new THREE.BufferAttribute(flames, 4));
  return n;
}

/**
 * A flame standing at a point: a bright heart inside an orange tongue. It licks and sways, and is out by day.
 * A `small` one (a candle's) is the one bright tongue, in a sixth of the triangles.
 */
export function flame(x: number, y: number, z: number, height: number, color = FIRE, small = false): THREE.BufferGeometry[] {
  const tongue = (h: number, r: number, foot: string, tip: string, bright: number, sides = 6, rings = 4) => {
    const g = new THREE.ConeGeometry(r, h, sides, rings).toNonIndexed();
    g.deleteAttribute('uv');
    const p = g.attributes.position;
    const count = p.count;
    const col = new Float32Array(count * 3), dims = new Float32Array(count * 3), flames = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const up = p.getY(i) / h + 0.5;
      // a teardrop: widest a third of the way up
      const belly = 0.55 + 1.5 * up * Math.pow(1 - up, 0.6);
      const taper = 1 - up;
      const f = taper > 0.01 ? belly : 1;
      p.setXYZ(i, p.getX(i) * f + x, p.getY(i) + h / 2 + y, p.getZ(i) * f + z);
      tmp.set(foot).lerp(tmp2.set(tip), up).multiplyScalar(bright);
      tmp.toArray(col, i * 3);
      flames.set([x, y, z, 1 + up], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('dim', new THREE.BufferAttribute(dims, 3));
    g.setAttribute('flame', new THREE.BufferAttribute(flames, 4));
    return g;
  };
  const deep = '#' + tmp.set(color).lerp(tmp2.set('#ff3d10'), 0.55).getHexString();
  const pale = '#' + tmp.set(color).lerp(tmp2.set('#fff3c4'), 0.7).getHexString();
  if (small) return [tongue(height, height * 0.3, pale, color, 3.4, 4, 2)];
  return [tongue(height, height * 0.3, color, deep, 2.6), tongue(height * 0.6, height * 0.17, pale, color, 4.2)];
}

/** A round soft spot, brightest in the middle. */
export function spot(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.min(1, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2));
    const a = Math.pow(1 - d, 1.7) * (1 - d * d * 0.3);
    data.set([255, 255, 255, Math.round(a * 255)], (y * size + x) * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const POOL = 6;
/** Lights reach this far; the hero has to be this close to a lamp for it to be given one. */
const REACH = 26, NEAR = 70;

/** A pool of light on sloping ground is this many squares across. */
export const POOL_CELLS = 6;

export class NightLights {
  readonly group = new THREE.Group();
  private u = { night: { value: 0 }, time: { value: 0 }, vh: { value: 800 } };
  private lights: THREE.PointLight[] = [];
  private sources: Source[];
  private order: number[];
  private all: Source[] = [];

  /** The lamps and, after them, the fires burning now; the order the lights go by grows to take them. */
  private withFires(burning: Source[]) {
    this.all.length = 0;
    for (const s of this.sources) this.all.push(s);
    for (const s of burning) this.all.push(s);
    while (this.order.length < this.all.length) this.order.push(this.order.length);
    if (this.order.length > this.all.length) this.order = this.order.filter((i) => i < this.all.length);
    return this.all;
  }

  /** `ground` is the drawn height of the land, for laying the pools of light down its slopes. */
  constructor(lit: Lit, ground?: (x: number, z: number) => number) {
    this.group.name = 'night lights';
    const u = this.u;
    if (lit.glow.length) {
      const m = new THREE.MeshBasicMaterial({ vertexColors: true });
      m.onBeforeCompile = (s) => {
        s.uniforms.night = u.night;
        s.uniforms.time = u.time;
        s.vertexShader = s.vertexShader
          .replace('#include <common>', `#include <common>
            attribute vec3 dim; attribute vec4 flame; uniform float night; uniform float time;
            varying vec3 vDim; varying float vOn;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vDim = dim;
            float ph = flame.x * 3.1 + flame.z * 1.7;
            // every flame gutters a little, each out of step with the next
            vOn = night * (0.9 + 0.07 * sin(time * 8.7 + ph) + 0.03 * sin(time * 21.3 + ph * 2.7));
            if (flame.w > 0.5) {
              float lift = flame.w - 1.0;
              vec3 off = transformed - flame.xyz;
              off.y *= 0.88 + 0.22 * lift * sin(time * 11.0 + ph);
              off.xz += lift * lift * off.y * 0.22 * vec2(sin(time * 9.0 + ph), cos(time * 7.3 + ph * 1.3));
              // and is out by day
              transformed = flame.xyz + off * smoothstep(0.0, 0.3, night);
              vOn = 1.0;
            }`);
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 vDim; varying float vOn;`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb = mix(vDim, diffuseColor.rgb, vOn);`);
      };
      m.customProgramCacheKey = () => 'night-glow';
      const mesh = new THREE.Mesh(mergeGeometries(lit.glow, false)!, m);
      mesh.name = 'glow';
      this.group.add(mesh);
    }

    if (lit.pools.length) {
      const parts = lit.pools.map((p) => {
        // on a hillside the pool lies down the hill (a level square would be cut off where the ground rises through it);
        // its rise is measured from its own middle, so one on a deck, a wall walk or paving stays at its height
        const cells = ground ? POOL_CELLS : 1;
        const g = new THREE.PlaneGeometry(p.radius * 2, p.radius * 2, cells, cells).rotateX(-Math.PI / 2).translate(p.x, p.y + 0.08, p.z).toNonIndexed();
        if (ground) {
          const at = g.attributes.position, base = ground(p.x, p.z);
          for (let i = 0; i < at.count; i++) at.setY(i, p.y + 0.08 + ground(at.getX(i), at.getZ(i)) - base);
        }
        const col = new Float32Array(g.attributes.position.count * 3);
        tmp.set(p.color);
        for (let i = 0; i < col.length; i += 3) tmp.toArray(col, i);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
      });
      const m = new THREE.MeshBasicMaterial({
        map: spot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      m.onBeforeCompile = (s) => {
        s.uniforms.night = u.night;
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform float night;`)
          // light added to the ground thins with the fog instead of taking its colour
          .replace('#include <fog_fragment>', `gl_FragColor.rgb *= night * 0.55;
            #ifdef USE_FOG
              gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
            #endif`);
      };
      m.customProgramCacheKey = () => 'night-pool';
      const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, m);
      mesh.name = 'pools';
      mesh.renderOrder = 1;
      this.group.add(mesh);
    }

    if (lit.halos.length) {
      const n = lit.halos.length;
      const pos = new Float32Array(n * 3), tint = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n);
      lit.halos.forEach((h, i) => {
        pos.set([h.x, h.y, h.z], i * 3);
        tmp.set(h.color).toArray(tint, i * 3);
        size[i] = h.size;
        phase[i] = h.x * 3.1 + h.z * 1.7;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      g.setAttribute('size', new THREE.BufferAttribute(size, 1));
      g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
      g.computeBoundingSphere();
      const pts = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { time: u.time, vh: u.vh, night: u.night },
        vertexShader: `attribute vec3 tint; attribute float size; attribute float phase; uniform float time; uniform float vh; uniform float night;
          varying vec3 vC; varying float vF;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            float flick = 0.86 + 0.1 * sin(time * 8.7 + phase) + 0.04 * sin(time * 21.3 + phase * 2.7);
            // far off, a lamp shrinks to a spark but does not vanish: a town shows across the valley
            float far = smoothstep(120.0, 700.0, -mv.z);
            vF = flick * night * (1.0 - 0.45 * far);
            vC = tint;
            float px = size * (1.0 + 2.2 * far) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z);
            gl_PointSize = max(px, 2.5 * night);
          }`,
        fragmentShader: `varying vec3 vC; varying float vF;
          void main(){
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(0.0, 1.0 - d), 2.2);
            gl_FragColor = vec4(vC, a * 0.6 * vF);
          }`,
      }));
      pts.name = 'halos';
      pts.frustumCulled = false;
      pts.renderOrder = 3;
      this.group.add(pts);
    }

    const homes = mothHomes(lit.halos);
    if (homes.length) {
      const n = homes.reduce((k, h) => k + h.count, 0);
      const pos = new Float32Array(n * 3), tint = new Float32Array(n * 3), seed = new Float32Array(n * 4);
      let i = 0;
      for (const h of homes) for (let k = 0; k < h.count; k++, i++) {
        pos.set([h.x, h.y, h.z], i * 3);
        tmp.set(h.color).toArray(tint, i * 3);
        const a = Math.round(h.x * 10) + k * 7919, b = Math.round(h.z * 10) - k * 104729;
        seed.set([hash2(a, b, 81), hash2(a, b, 82), hash2(a, b, 83), hash2(a, b, 84)], i * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const moths = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { time: u.time, vh: u.vh, night: u.night, wet: wetness },
        vertexShader: `attribute vec3 tint; attribute vec4 seed; uniform float time; uniform float vh; uniform float night; uniform float wet;
          varying vec3 vC; varying float vA;
          void main(){
            // round and round the flame, one way or the other, the loop tilted and never quite the same size:
            // in close to the glass, then swinging out
            float turn = (0.6 + 0.7 * seed.x) * 6.2832 * (seed.w > 0.5 ? 1.0 : -1.0);
            float a = time * turn + seed.y * 6.2832;
            float r = mix(0.1, 0.24 + 0.42 * seed.z, 0.5 + 0.5 * sin(time * (1.1 + 1.7 * seed.x) + seed.w * 40.0));
            vec3 at = position + vec3(cos(a) * r, sin(a + seed.w * 6.2832) * r * (0.25 + 0.5 * seed.y), sin(a) * r);
            // and the flutter of its wings
            at.y += 0.03 * sin(time * (56.0 + 32.0 * seed.z) + seed.x * 50.0);
            vec4 mv = modelViewMatrix * vec4(at, 1.0);
            gl_Position = projectionMatrix * mv;
            // a moth is seen by the light it circles: brighter as it comes in close, gone a little way off, and none in the rain
            vA = night * (1.0 - smoothstep(22.0, 40.0, -mv.z)) * (1.0 - smoothstep(0.15, 0.4, wet)) * min(1.0, 1.3 - r);
            vC = mix(vec3(1.0, 0.97, 0.88), tint, 0.2);
            gl_PointSize = clamp(0.13 * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z), 2.2, 7.0);
          }`,
        fragmentShader: `varying vec3 vC; varying float vA;
          void main(){
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = (1.0 - smoothstep(0.65, 1.0, d)) * vA;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vC, a);
          }`,
      }));
      moths.name = 'moths';
      moths.frustumCulled = false;
      moths.renderOrder = 3;
      this.group.add(moths);
    }

    this.sources = lit.sources.map((s) => ({ x: s.x, y: s.y, z: s.z, color: new THREE.Color(s.color), power: s.power, phase: s.x * 3.1 + s.z * 1.7 }));
    this.order = this.sources.map((_, i) => i);
    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight('#ffffff', 0, REACH, 2);
      this.lights.push(l);
      this.group.add(l);
    }
  }

  get count() { return this.sources.length; }

  /**
   * `night` is 0 by day and 1 once the lamps are fully lit. Underground there is no town to light,
   * and the dungeon's own lights take the place of these. `burning` are fires that come and go,
   * such as a keep's walls alight, and take their turn at the real lights with the lamps.
   */
  update(focus: THREE.Vector3, night: number, time: number, viewHeight: number, underground: boolean, burning: Source[] = []) {
    this.group.visible = !underground;
    // by day the lights are taken out of the scene altogether, so daylight shaders don't pay for them
    const on = !underground && night > 0.001;
    for (const l of this.lights) l.visible = on;
    this.u.night.value = night;
    this.u.time.value = time % 600;
    this.u.vh.value = viewHeight;
    const src = burning.length || this.order.length !== this.sources.length ? this.withFires(burning) : this.sources;
    if (underground || night <= 0.001 || !src.length) {
      for (const l of this.lights) l.intensity = 0;
      return;
    }
    // the nearest flames get the real lights; the farthest of them fades as the next one nears
    const d2 = (i: number) => (src[i].x - focus.x) ** 2 + (src[i].z - focus.z) ** 2;
    this.order.sort((p, q) => d2(p) - d2(q));
    const cut = Math.min(NEAR, src.length > POOL ? Math.sqrt(d2(this.order[POOL])) : NEAR);
    for (let j = 0; j < POOL; j++) {
      const l = this.lights[j];
      if (j >= src.length) { l.intensity = 0; continue; }
      const s = src[this.order[j]];
      const dist = Math.sqrt(d2(this.order[j]));
      const fade = THREE.MathUtils.clamp((cut - dist) / 6, 0, 1);
      const flicker = 0.86 + 0.1 * Math.sin(time * 8.7 + s.phase) + 0.04 * Math.sin(time * 21.3 + s.phase * 2.7);
      l.position.set(s.x, s.y, s.z);
      l.color.copy(s.color);
      l.intensity = s.power * flicker * fade * night;
    }
  }

  /** Run `f` with these lights on or off, as they are by night or underground, so shaders compile for that. */
  as(lit: boolean, f: () => void) {
    const was = this.lights.map((l) => l.visible), shown = this.group.visible;
    for (const l of this.lights) l.visible = lit;
    this.group.visible = true;
    try { f(); } finally {
      this.lights.forEach((l, i) => { l.visible = was[i]; });
      this.group.visible = shown;
    }
  }
}
