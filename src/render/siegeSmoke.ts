import * as THREE from 'three';
import { KEEP_HALF, type Site } from '../game/geo';
import { hash2 } from '../game/rng';
import { WALL_H } from './keeps';

/**
 * A keep that is being fought for, seen from the next hill: smoke climbing off its gate wall
 * while the fighting lasts and thinning out after, a darker column for a while once it has
 * fallen, and embers and firelight at the gate itself.
 *
 * The war says when (`lastAttacked` and `capturedAt` on each keep); nothing here feeds back
 * into it. All the smoke is one draw and all the fire another, and neither is drawn while no
 * keep is smoking. A mote has no state of its own: where it is follows from the time and its
 * number, here (`smokeMote`, for the tests) and in the shader alike.
 */
export const SIEGE = {
  /** smoke motes a keep; embers along its gate wall, and the fires themselves (one in the gateway, one under each plume) */
  motes: 96, embers: 24, fires: 3,
  /** a keep counts as under attack this long after the last blow, then its smoke thins over `fade` */
  attack: 20, fade: 90,
  /** the smoke takes this long to build once fighting starts, and the firelight this long to die */
  build: 30, glowFade: 10,
  /** a keep that has fallen smokes darkly this long, thinning over the last `fallenFade` */
  fallen: 120, fallenFade: 25,
  /** how high the column climbs (metres, least and most), how far the wind leans it, how far a mote wanders */
  rise: [60, 90], lean: 22, wander: 4,
  /** how long a mote takes to climb it */
  life: 30,
  /** drawn from this near, fading over the last 100 m */
  seen: 900,
};
/** The way the wind blows, as the hearth smoke and the clouds have it. */
export const SIEGE_WIND = { x: 0.92, z: 0.38 };

export interface SiegeState {
  /** how much smoke stands over the keep, 0 to 1 */
  smoke: number;
  /** firelight at the gate, 0 to 1 */
  glow: number;
  /** how much of the smoke is the black of a keep that has fallen, 0 to 1 */
  dark: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * What a keep shows at `now`, from when it was last struck and when it last fell. It has no
 * memory, so the smoke of an attack is full from the first blow (the renderer eases it in over
 * `SIEGE.build`), holds while the fighting lasts and is gone `attack + fade` seconds after the last blow.
 */
export function siegeState(keep: { lastAttacked: number; capturedAt?: number }, now: number): SiegeState {
  const since = now - keep.lastAttacked, fell = now - (keep.capturedAt ?? -999);
  const fought = since < 0 ? 0 : clamp01(1 - (since - SIEGE.attack) / SIEGE.fade);
  const dark = fell < 0 || fell >= SIEGE.fallen ? 0 : clamp01((SIEGE.fallen - fell) / SIEGE.fallenFade);
  const glow = since < 0 ? 0 : clamp01(1 - (since - SIEGE.attack) / SIEGE.glowFade);
  return { smoke: Math.max(fought, dark), glow, dark };
}

const fract = (v: number) => v - Math.floor(v);
/** What sets one mote apart: when in the cycle it leaves, how high it will climb (0 to 1), and its own wander. */
export function moteSeed(i: number, keep = 0) {
  return { phase: (i + hash2(i, keep, 871) * 0.8) / SIEGE.motes, climb: hash2(i, keep, 872), wander: hash2(i, keep, 873) };
}

/**
 * Where smoke mote `i` is at `time`, from the place it rose from: up, downwind and to the side.
 * The shader does the same sum.
 */
export function smokeMote(i: number, time: number, keep = 0) {
  const s = moteSeed(i, keep), age = fract(time / SIEGE.life + s.phase);
  const y = (SIEGE.rise[0] + (SIEGE.rise[1] - SIEGE.rise[0]) * s.climb) * age * (1.3 - 0.3 * age);
  const lean = SIEGE.lean * age * age;
  const wx = Math.sin(time * 0.3 + s.wander * 40 + age * 5) * SIEGE.wander * age, wz = Math.cos(time * 0.25 + s.wander * 31 + age * 4) * SIEGE.wander * age;
  return { x: SIEGE_WIND.x * lean + wx, y, z: SIEGE_WIND.z * lean + wz, age };
}

/** Where a keep's smoke rises from: three places along the head of its gate wall, and its gate. */
export function siegeSources(site: Site, groundY: number) {
  const cs = Math.cos(site.facing), sn = Math.sin(site.facing);
  const at = (u: number, v: number, y: number) => ({ x: site.x + u * cs - v * sn, y: groundY + y, z: site.z + u * sn + v * cs });
  return {
    smoke: [at(KEEP_HALF - 3, -9, WALL_H - 1), at(KEEP_HALF - 2, 2, WALL_H + 1), at(KEEP_HALF - 5, 11, WALL_H - 2)],
    gate: at(KEEP_HALF + 1.5, 0, 0.4),
  };
}

const f = (n: number) => n.toFixed(2);
const FOG_V = '#include <common>\n#include <fog_pars_vertex>';
const FOG_F = '#include <common>\n#include <fog_pars_fragment>';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>';

export class SiegeSmoke {
  readonly group = new THREE.Group();
  readonly smoke: THREE.Points;
  readonly fire: THREE.Points;
  /** what each keep shows this frame, the smoke eased */
  readonly shown: SiegeState[];
  private u: {
    time: { value: number }; vh: { value: number }; night: { value: number }; light: { value: THREE.Color };
    /** a keep's smoke, darkness and firelight */
    keep: { value: THREE.Vector3[] };
  };

  constructor(sites: Site[], ground: (x: number, z: number) => number) {
    this.group.name = 'siege smoke';
    const n = sites.length;
    this.shown = sites.map(() => ({ smoke: 0, glow: 0, dark: 0 }));
    this.u = {
      time: { value: 0 }, vh: { value: 800 }, night: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) },
      keep: { value: sites.map(() => new THREE.Vector3()) },
    };
    const pos = new Float32Array(n * SIEGE.motes * 3), mote = new Float32Array(n * SIEGE.motes * 4);
    const E = SIEGE.embers + SIEGE.fires;
    const fpos = new Float32Array(n * E * 3), ember = new Float32Array(n * E * 4);
    sites.forEach((site, k) => {
      const src = siegeSources(site, ground(site.x, site.z));
      for (let i = 0; i < SIEGE.motes; i++) {
        const j = k * SIEGE.motes + i, s = moteSeed(i, k), from = src.smoke[i % src.smoke.length];
        pos.set([from.x, from.y, from.z], j * 3);
        mote.set([s.phase, s.climb, s.wander, k], j * 4);
      }
      for (let i = 0; i < E; i++) {
        const j = k * E + i, fire = i - SIEGE.embers;
        if (fire >= 0) {
          // the fires: in the gateway, and on the wall under two of the plumes
          const at = fire === 0 ? { x: src.gate.x, y: src.gate.y + 2.4, z: src.gate.z } : src.smoke[fire === 1 ? 0 : 2];
          fpos.set([at.x, at.y, at.z], j * 3);
          ember.set([hash2(i, k, 875), -1, hash2(i, k, 877), k], j * 4);
          continue;
        }
        // embers start along the foot of the gate wall
        const side = (hash2(i, k, 874) - 0.5) * 26;
        fpos.set([src.gate.x - Math.sin(site.facing) * side, src.gate.y, src.gate.z + Math.cos(site.facing) * side], j * 3);
        ember.set([hash2(i, k, 875), 0.6 + hash2(i, k, 876) * 0.8, hash2(i, k, 877), k], j * 4);
      }
    });
    const N = Math.max(1, n);
    const head = `uniform vec3 keep[${N}]; uniform float time; uniform float vh;`;
    const shared = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u };

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('mote', new THREE.BufferAttribute(mote, 4));
    this.smoke = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: shared, fog: true, transparent: true, depthWrite: false,
      vertexShader: `${FOG_V}
        attribute vec4 mote; ${head} uniform float night; varying float vA; varying float vAge; varying float vDark; varying float vFire;
        void main() {
          vec3 st = keep[int(mote.w + 0.5)];
          float age = fract(time / ${f(SIEGE.life)} + mote.x);
          vec3 p = position;
          // it climbs steadily, slowing a little as it cools; the wind takes it more the higher it gets
          p.y += (${f(SIEGE.rise[0])} + ${f(SIEGE.rise[1] - SIEGE.rise[0])} * mote.y) * age * (1.3 - 0.3 * age);
          p.xz += vec2(${f(SIEGE_WIND.x)}, ${f(SIEGE_WIND.z)}) * ${f(SIEGE.lean)} * age * age;
          p.xz += vec2(sin(time * 0.3 + mote.z * 40.0 + age * 5.0), cos(time * 0.25 + mote.z * 31.0 + age * 4.0)) * ${f(SIEGE.wander)} * age;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float far = -mvPosition.z;
          // a puff swells as it climbs; from far off it never shrinks to nothing while the keep burns
          float size = (9.0 + 22.0 * age) * (0.8 + 0.4 * mote.z);
          // nor, from under the wall, does one puff fill the view
          gl_PointSize = clamp(size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, far), st.x > 0.3 ? 2.0 : 0.0, vh * 0.35);
          // a thin smoke loses its top first
          float reach = smoothstep(0.0, 0.25, st.x - age * 0.55);
          vA = st.x * reach * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.6, 1.0, age)) * (0.5 + 0.2 * mote.y)
            * (1.0 - smoothstep(${f(SIEGE.seen - 100)}, ${f(SIEGE.seen)}, far)) * smoothstep(5.0, 28.0, far);
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAge = age;
          vDark = st.y;
          // the fire under it lights its foot: by day a warm stain, by night the only light it has
          vFire = st.z * (1.0 - smoothstep(0.0, 0.14, age)) * (0.25 + 0.75 * night);
          #include <fog_vertex>
        }`,
      fragmentShader: `${FOG_F}
        uniform vec3 light; varying float vA; varying float vAge; varying float vDark; varying float vFire;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.1, 1.0, d)) * vA;
          if (a < 0.004) discard;
          // grey-brown where it leaves the wall, paler as it thins; a fallen keep's is black
          vec3 c = mix(vec3(0.068, 0.059, 0.051), vec3(0.266, 0.254, 0.238), smoothstep(0.0, 0.85, vAge));
          c = mix(c, c * 0.35, vDark * (1.0 - 0.5 * vAge));
          gl_FragColor = vec4(c * light + vec3(0.9, 0.3, 0.07) * vFire * 0.22, a);
          ${OUT}
        }`,
    }));
    this.smoke.name = 'siege smoke';
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 2;

    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
    fg.setAttribute('ember', new THREE.BufferAttribute(ember, 4));
    this.fire = new THREE.Points(fg, new THREE.ShaderMaterial({
      uniforms: shared, fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `${FOG_V}
        attribute vec4 ember; ${head} uniform float night; varying float vA; varying float vHot;
        void main() {
          vec3 st = keep[int(ember.w + 0.5)];
          vec3 p = position;
          float size, a;
          if (ember.y < 0.0) {
            // the firelight: one soft glow in the gateway, after dark
            float flick = 0.75 + 0.25 * sin(time * 9.0 + ember.x * 30.0) * sin(time * 5.3 + ember.z * 11.0);
            size = 17.0; a = st.z * flick * (0.16 + 0.5 * night); vHot = 0.35;
          } else {
            float age = fract(time * 0.33 * ember.y + ember.x);
            p.y += 15.0 * age * ember.y;
            p.xz += vec2(${f(SIEGE_WIND.x)}, ${f(SIEGE_WIND.z)}) * 2.5 * age * age
              + vec2(sin(time * 2.1 + ember.z * 40.0 + age * 9.0), cos(time * 1.7 + ember.z * 31.0 + age * 7.0)) * 0.5 * age;
            size = 0.65 * (1.0 - 0.6 * age); a = st.z * smoothstep(0.0, 0.08, age) * (1.0 - age) * 1.6; vHot = 1.0 - age;
          }
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float far = -mvPosition.z;
          gl_PointSize = max(size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, far), ember.y < 0.0 ? 3.0 : 1.5);
          vA = a * (1.0 - smoothstep(${f(SIEGE.seen - 100)}, ${f(SIEGE.seen)}, far));
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `${FOG_F}
        varying float vA; varying float vHot;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.0, 1.0, d)) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vec3(1.0, 0.24, 0.04), vec3(1.0, 0.72, 0.3), vHot) * 1.6 * a, a);
          ${OUT}
        }`,
    }));
    this.fire.name = 'siege fire';
    this.fire.frustumCulled = false;
    this.fire.renderOrder = 3;
    this.smoke.visible = this.fire.visible = false;
    this.group.add(this.smoke, this.fire);
  }

  /** Follow the war: `keeps` in the order the sites were given. Nothing is drawn while none of them smokes. */
  update(keeps: { lastAttacked: number; capturedAt?: number }[], now: number, dt: number, time: number, viewHeight: number, night: number, light: THREE.Color, underground = false) {
    let smoking = false, burning = false;
    for (let i = 0; i < this.shown.length; i++) {
      const want = keeps[i] ? siegeState(keeps[i], now) : { smoke: 0, glow: 0, dark: 0 }, s = this.shown[i];
      // smoke builds over half a minute and never drops faster than the war lets it; the rest follows at once
      s.smoke = want.smoke > s.smoke ? Math.min(want.smoke, s.smoke + dt / SIEGE.build) : want.smoke;
      s.glow = want.glow;
      s.dark = want.dark;
      this.u.keep.value[i].set(s.smoke, s.dark, s.glow);
      if (s.smoke > 0) smoking = true;
      if (s.glow > 0) burning = true;
    }
    this.smoke.visible = smoking && !underground;
    this.fire.visible = burning && !underground;
    if (!this.smoke.visible && !this.fire.visible) return;
    this.u.time.value = time;
    this.u.vh.value = viewHeight;
    this.u.night.value = night;
    this.u.light.value.copy(light);
  }

  /** Points drawn this frame: 0, 1 or 2. */
  get draws() { return (this.smoke.visible ? 1 : 0) + (this.fire.visible ? 1 : 0); }

  dispose() {
    for (const p of [this.smoke, this.fire]) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
  }
}
