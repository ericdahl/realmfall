/**
 * Footprints. Whoever walks over snow, or over the wet sand and mud at the water's edge, leaves a
 * trail behind them: left, right, left, right, each print lying on the ground and pointing the way
 * they were going, filling in and fading over a minute or so.
 *
 * One instanced mesh of flat decals for every print there is. The pool wraps, so the oldest print
 * is the one a new step replaces, and a print's age is worked out in the shader from the clock.
 */
import * as THREE from 'three';
import { Geo, WATER_Y, roadDist } from '../game/geo';
import { groundColor, groundY } from './terrain';

/** What a foot leaves in ground of this make-up. */
export type Trace = 'snow' | 'mud' | 'none';

/** How many prints are kept; six walkers at a run fill it in about half a minute. */
export const PRINTS = 1536;
/** Seconds a print lasts, by what it was pressed into. Wet sand closes up sooner than snow. */
export const PRINT_LIFE = { snow: 75, mud: 40 };
/** Metres between one foot coming down and the other, and how far each lands from the line walked, for a walker of a hero's size. */
const PACE = 0.72, STRADDLE = 0.13;
/** A hero's foot, heel to toe and across, in metres. */
const LONG = 0.4, WIDE = 0.19;
/** The strand: the ground this near above the water is wet enough to hold a print. */
const STRAND = 1.5;

/**
 * What ground of this make-up holds (the weights `groundColor` gives: paving of each realm, rock,
 * snow, earth) at this height: a print in snow, a print in the wet strand, and nothing in grass,
 * rock, paving or under water. A road is packed too hard to take one.
 */
export function trace(surf: ArrayLike<number>, h: number, road = Infinity): Trace {
  if (h < WATER_Y + 0.1 || road < 4.5) return 'none';
  if (surf[4] > 0.45) return 'snow';
  if (surf[5] > 0.4 && h < STRAND) return 'mud';
  return 'none';
}

/** How big a walker's feet are beside a hero's, from the ring it presses in the grass (`walkers` in `grass.ts`). */
export const footSize = (r: number) => Math.min(2.2, Math.max(0.55, (r - 0.75) / 0.55));

export interface Stepper { id: number; x: number; z: number; r?: number }

export class Tracks {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  /** how many prints have ever been left; the pool holds the last `PRINTS` */
  left = 0;
  /** where it lies and which way it points (x, y, z, heading) */
  private at = new Float32Array(PRINTS * 4);
  /** the ground's slope under it (the x and z of its normal), and its size beside a hero's */
  private lie = new Float32Array(PRINTS * 3);
  /** when it was left, and how long it lasts; a life under zero is mud, over zero snow */
  private born = new Float32Array(PRINTS * 2);
  private u = { time: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) } };
  private walked = new Map<number, { x: number; z: number; far: number; foot: number; seen: number }>();
  private frame = 0;
  private surf = new Float32Array(6);
  private colour = new THREE.Color();

  constructor() {
    this.group.name = 'tracks';
    // nothing has been left yet: born long ago, and gone
    for (let i = 0; i < PRINTS; i++) this.born.set([-1e4, 1], i * 2);
    const g = new THREE.InstancedBufferGeometry();
    // a flat card: x along the foot, z across it
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    const inst = (name: string, a: Float32Array, n: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    inst('at', this.at, 4); inst('lie', this.lie, 3); inst('born', this.born, 2);
    g.instanceCount = 0;
    const f3 = (v: number) => v.toFixed(3);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u },
      fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        attribute vec4 at; attribute vec3 lie; attribute vec2 born;
        uniform float time;
        varying vec2 vUv; varying float vA; varying float vSnow;
        void main() {
          float life = abs(born.y), k = (time - born.x) / life;
          // sharp when it is made, then filling in
          vA = step(0.0, k) * (1.0 - smoothstep(0.45, 1.0, k));
          vSnow = step(0.0, born.y);
          vUv = position.xz;
          // lie on the slope: the ground's normal, and the heading laid along it
          vec3 n = normalize(vec3(lie.x, 1.0, lie.y));
          vec3 f = vec3(cos(at.w), 0.0, sin(at.w));
          f = normalize(f - n * dot(f, n));
          vec3 s = cross(n, f);
          vec3 p = at.xyz + (f * position.x * ${f3(LONG / 2)} + s * position.z * ${f3(WIDE / 2)}) * lie.z * 1.5;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform vec3 light;
        varying vec2 vUv; varying float vA; varying float vSnow;
        void main() {
          // the sole: broad at the ball, narrow at the heel (the card is half as big again as the print)
          vec2 q = vUv * 1.5;
          float broad = mix(0.72, 1.0, smoothstep(-0.9, 0.5, q.x));
          float d = length(vec2(q.x, q.y / broad));
          float sole = 1.0 - smoothstep(0.72, 1.0, d);
          // round a print in snow, a paler lip of what the foot pushed out
          float lip = smoothstep(0.95, 1.12, d) * (1.0 - smoothstep(1.18, 1.45, d)) * vSnow;
          // (colours as the light meets them, before the screen's own curve: the shade in a hollow of snow is blue)
          vec3 hollow = mix(vec3(0.05, 0.036, 0.026), vec3(0.13, 0.17, 0.3), vSnow);
          float a = (sole * mix(0.55, 0.72, vSnow) + lip * 0.16) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(hollow, vec3(1.0), lip / max(1e-3, sole + lip)) * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.name = 'footprints';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);
  }

  /** One print, toes toward `heading`. */
  private press(geo: Geo, x: number, z: number, heading: number, size: number, time: number, what: Exclude<Trace, 'none'>) {
    const i = this.left++ % PRINTS, y = groundY(geo, x, z), e = 0.25;
    this.at.set([x, y + 0.03, z, heading], i * 4);
    this.lie.set([(groundY(geo, x - e, z) - groundY(geo, x + e, z)) / (2 * e), (groundY(geo, x, z - e) - groundY(geo, x, z + e)) / (2 * e), size], i * 3);
    this.born.set([time, what === 'snow' ? PRINT_LIFE.snow : -PRINT_LIFE.mud], i * 2);
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = Math.min(this.left, PRINTS);
    for (const name of ['at', 'lie', 'born']) (g.attributes[name] as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  /**
   * Feet on the ground: whoever has walked a pace since their last print leaves the next, on the
   * other side of the line they walk. `time` is the clock `update` is given.
   */
  tread(walkers: Iterable<Stepper>, geo: Geo, time: number) {
    this.frame++;
    for (const w of walkers) {
      const last = this.walked.get(w.id);
      if (!last) { this.walked.set(w.id, { x: w.x, z: w.z, far: 0, foot: 1, seen: this.frame }); continue; }
      const step = Math.hypot(w.x - last.x, w.z - last.z);
      const dx = step > 1e-4 ? (w.x - last.x) / step : 0, dz = step > 1e-4 ? (w.z - last.z) / step : 0;
      // a jump that far is not walking
      last.far = step > 5 ? 0 : last.far + step;
      last.x = w.x; last.z = w.z; last.seen = this.frame;
      const size = footSize(w.r ?? 1.3);
      if (last.far < PACE * size || step > 5 || step < 1e-4) continue;
      last.far = 0;
      last.foot = -last.foot;
      const x = w.x - dz * STRADDLE * size * last.foot, z = w.z + dx * STRADDLE * size * last.foot;
      const h = geo.height(x, z);
      groundColor(geo, x, z, h, 0, this.colour, this.surf);
      const what = trace(this.surf, h, roadDist(x, z));
      if (what !== 'none') this.press(geo, x, z, Math.atan2(dz, dx), size, time, what);
    }
    // forget whoever has walked off
    for (const [id, w] of this.walked) if (w.seen !== this.frame) this.walked.delete(id);
  }

  /** @param time the renderer's clock (seconds); `light` is the colour of the light on things in the open */
  update(time: number, light: THREE.Color, outdoors = true) {
    this.u.time.value = time;
    this.u.light.value.copy(light);
    this.group.visible = outdoors;
  }
}
