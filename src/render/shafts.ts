/**
 * Sun shafts. Under the trees on a fair day the light comes down past the crowns in slanting beams,
 * with the dust of the wood lit up inside them: long and warm when the sun is low, near upright
 * and thin at noon, thick in the morning's mist, and gone in rain and at night.
 *
 * A beam is a card hung from the edge of a real tree's crown and running down the line from the
 * sun to the ground, turned about that line to face the camera, and added to what is behind it as
 * light is. The beams have spots on a tile that repeats across the world, as the spindrift's veils
 * do (`spindrift.ts`): there are always some near the camera, and one is looked at again only when
 * the camera has gone far enough for the next copy of its spot to be the nearest. Each takes the
 * crown nearest its spot, if that crown stands among others. One draw for all of them.
 */
import * as THREE from 'three';
import type { Geo } from '../game/geo';
import { smoothstep } from '../game/noise';
import { hash2 } from '../game/rng';
import { nearestCopy } from './life';
import type { Pooled } from './shade';
import { groundY } from './terrain';

/** How many beams there are, the metres of the tile they repeat over, and the most a beam adds at noon and under a low sun. */
export const SHAFTS = { beams: 110, tile: 72, noon: 0.2, low: 0.27 };
/**
 * A beam takes the crown nearest its spot within `reach` metres, and only in a wood: it wants
 * `some` crowns within `round` metres to show at all and `full` of them to show in full.
 */
export const CANOPY = { reach: 9, round: 14, some: 3, full: 6 };
/** A beam is never drawn longer than its height over this, however low the sun. */
const MIN_RISE = 0.4;
/** The least a beam falls for each metre it runs along the ground. */
const STEEP = 0.55;
/** Metres a beam runs on below the ground it was measured to, so it still reaches the ground on a slope. */
const SINK = 1.5;
const SEED = 4471, CELL = 14;

/** Where beam `i` has its spot within the tile. */
export function shaftSpot(i: number): [number, number] {
  return [hash2(i, 1, SEED) * SHAFTS.tile, hash2(i, 2, SEED) * SHAFTS.tile];
}

/** The crowns of the trees, kept by the square of the map they stand in so those near a spot are quick to find. */
export class Canopy {
  private cells = new Map<number, Pooled[]>();
  constructor(crowns: readonly Pooled[]) {
    for (const c of crowns) {
      const k = Canopy.key(Math.floor(c.x / CELL), Math.floor(c.z / CELL));
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k)!.push(c);
    }
  }
  private static key(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }

  /**
   * The crown a beam at this spot hangs from, and how strong the beam is: nothing unless a crown
   * is within reach and it stands among others, up to 1 in the thick of a wood.
   */
  over(x: number, z: number): { crown: Pooled; strength: number } | null {
    let best: Pooled | null = null, bd = CANOPY.reach, round = 0;
    const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
      for (const c of this.cells.get(Canopy.key(i, j)) ?? []) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (d <= CANOPY.round) round++;
        if (d < bd) { bd = d; best = c; }
      }
    }
    if (!best || round < CANOPY.some) return null;
    return { crown: best, strength: 0.4 + 0.6 * smoothstep(CANOPY.some, CANOPY.full, round) };
  }
}

/** How much the beams show for the hour and the weather: none by night or in rain, more in mist. */
export function shaftStrength(elev: number, rain: number, mist = 0) {
  if (elev <= 0) return 0;
  return smoothstep(0.03, 0.2, elev) * (1 - Math.min(1, rain * 1.5)) * (1 + 0.6 * mist);
}

export class Shafts {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  /** where each beam leaves the crown it hangs from (x, y, z) and how strong it is; none comes down at 0 */
  readonly at = new Float32Array(SHAFTS.beams * 4);
  /** how far below that the ground is, with the little a beam runs on into it */
  readonly drop = new Float32Array(SHAFTS.beams);
  private canopy: Canopy;
  private u = {
    time: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) }, sun: { value: new THREE.Vector3(0, 1, 0) }, strength: { value: 0 },
  };
  private seated = { x: Infinity, z: Infinity };
  /** the copy of its spot each beam was last brought to */
  private spot = new Float64Array(SHAFTS.beams * 2).fill(Infinity);

  /** @param crowns the crown of every tree (`Forest.crowns`) */
  constructor(private geo: Geo, crowns: readonly Pooled[]) {
    this.canopy = new Canopy(crowns);
    this.group.name = 'shafts';
    const n = SHAFTS.beams;
    const g = new THREE.InstancedBufferGeometry();
    // a card: x up the beam from its foot (0) to the crown (1), y across it
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    // each beam's own place on its crown (two dice), breadth, and a die for its rays and motes
    const make = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) make.set([hash2(i, 3, SEED), 0.9 + hash2(i, 4, SEED) * 1.3, hash2(i, 5, SEED), hash2(i, 6, SEED)], i * 4);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('drop', new THREE.InstancedBufferAttribute(this.drop, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('make', new THREE.InstancedBufferAttribute(make, 4));
    g.instanceCount = n;
    const f = (v: number) => v.toFixed(3);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 at; attribute vec4 make; attribute float drop;
        uniform vec3 sun; uniform float strength;
        varying vec2 vUv; varying float vA; varying float vSeen; varying vec4 vMake; varying float vLong;
        void main() {
          vUv = position.xy; vMake = make;
          // down the line from the sun to the ground: the lower the sun, the longer the beam
          float len = drop / max(sun.y, ${f(MIN_RISE)});
          vLong = len;
          vec3 foot = at.xyz - sun * len;
          vec3 mid = foot + sun * len * 0.5;
          // turned about its own line to face the camera
          vec3 side = cross(sun, cameraPosition - mid);
          side = length(side) > 1e-3 ? normalize(side) : vec3(1.0, 0.0, 0.0);
          vec3 p = foot + sun * len * position.x + side * position.y * make.y * 0.5;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          vSeen = -mvPosition.z;
          // beams thin out toward the edge of the tile, so none appears or goes all at once
          float far = distance(cameraPosition.xz, at.xz);
          // (a low sun's light is longer in the air and shows the more)
          float peak = mix(${f(SHAFTS.low)}, ${f(SHAFTS.noon)}, smoothstep(0.3, 0.8, sun.y));
          vA = at.w * strength * peak * (1.0 - smoothstep(${f(SHAFTS.tile * 0.34)}, ${f(SHAFTS.tile * 0.47)}, far));
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
        }`,
      fragmentShader: `
        uniform vec3 light; uniform float time;
        varying vec2 vUv; varying float vA; varying float vSeen; varying vec4 vMake; varying float vLong;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // soft at its sides; it comes out of the leaves at the top and spends itself toward the ground
          float across = 1.0 - smoothstep(0.1, 1.0, abs(vUv.y));
          float along = (1.0 - smoothstep(0.7, 1.0, vUv.x)) * mix(0.35, 1.0, vUv.x) * smoothstep(0.0, 0.22, vUv.x);
          // several rays, not one slab: bright and dim bands across it that shift as the leaves above move
          float r = noise(vec2(vUv.y * 2.3 + vMake.z * 31.0, vMake.w * 17.0 + time * 0.05)) * 0.6
            + noise(vec2(vUv.y * 6.5 + vMake.w * 13.0, vMake.z * 5.0 - time * 0.08)) * 0.4;
          float rays = 0.25 + 0.75 * smoothstep(0.3, 0.7, r);
          // the dust of the wood, lit where it drifts through: only seen close by
          vec2 q = vec2(vUv.x * vLong * 3.0 + time * 0.12, vUv.y * vMake.y * 1.5 + time * 0.05 + vMake.z * 9.0);
          vec2 cell = floor(q), in_ = fract(q) - 0.5;
          vec2 off = (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
          float mote = step(0.9, hash(cell)) * (1.0 - smoothstep(0.02, 0.09, length(in_ - off))) * (0.5 + 0.5 * sin(time * 2.0 + hash(cell + 1.3) * 40.0));
          mote *= 1.0 - smoothstep(8.0, 20.0, vSeen);
          // nothing right against the eye: walking through a beam never whites the screen out
          float a = (across * along * rays + mote * across * 1.6) * vA * smoothstep(1.5, 6.0, vSeen);
          if (a < 0.003) discard;
          gl_FragColor = vec4(light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.name = 'beams';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  /** Bring every beam to the copy of its spot nearest the camera, and hang it from the crown nearest that. Returns how many moved. */
  settle(ax: number, az: number) {
    let moved = 0;
    const t = SHAFTS.tile, make = this.mesh.geometry.attributes.make as THREE.InstancedBufferAttribute;
    for (let i = 0; i < SHAFTS.beams; i++) {
      const [bx, bz] = shaftSpot(i);
      const x = nearestCopy(bx, ax, t), z = nearestCopy(bz, az, t);
      if (x === this.spot[i * 2] && z === this.spot[i * 2 + 1]) continue;
      this.spot[i * 2] = x; this.spot[i * 2 + 1] = z;
      moved++;
      const over = this.canopy.over(x, z);
      if (!over) { this.at[i * 4 + 3] = 0; continue; }
      // it comes down past the crown's edge, from about the height of its middle
      const c = over.crown, a = make.getX(i) * Math.PI * 2, off = c.radius * (0.55 + 0.4 * make.getW(i));
      const px = c.x + Math.cos(a) * off, pz = c.z + Math.sin(a) * off, ground = groundY(this.geo, px, pz);
      const high = Math.max(3, c.height * (0.8 + 0.4 * make.getZ(i)));
      this.at.set([px, ground + high, pz, over.strength], i * 4);
      this.drop[i] = high + SINK;
    }
    if (moved) for (const name of ['at', 'drop']) (this.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute).needsUpdate = true;
    return moved;
  }

  /**
   * @param time the renderer's clock (seconds)
   * @param sun the way to the sun, and `light` its colour
   * @param strength how much the beams show for the hour and the weather (`shaftStrength`)
   */
  update(time: number, eye: { x: number; z: number }, sun: THREE.Vector3, light: THREE.Color, strength: number, outdoors = true) {
    this.u.time.value = time;
    this.u.light.value.copy(light);
    // (a beam always comes down at a slant a wood could show: a sun on the horizon would lay it flat among the crowns)
    this.u.sun.value.set(sun.x, Math.max(sun.y, STEEP * Math.hypot(sun.x, sun.z)), sun.z).normalize();
    this.u.strength.value = strength;
    const on = outdoors && strength > 0.01;
    // the beams are only looked over again once the camera has gone a few metres
    if (on && Math.hypot(eye.x - this.seated.x, eye.z - this.seated.z) > 4) {
      this.seated.x = eye.x; this.seated.z = eye.z;
      this.settle(eye.x, eye.z);
    }
    // nothing to draw where no beam near the camera has a wood to come down through
    let any = false;
    if (on) for (let i = 3; i < this.at.length; i += 4) if (this.at[i] > 0) { any = true; break; }
    this.group.visible = on && any;
  }
}
