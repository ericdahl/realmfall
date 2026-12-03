import * as THREE from 'three';
import type { World } from '../game/world';
import { SITES, WATER_Y, sectorOf, type Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { woodAt } from './woods';

/**
 * What moves when nobody is fighting: smoke from the hearths, birds wheeling over the towns and
 * keeps, butterflies in the meadows by day and fireflies by night, and snow falling in the north.
 *
 * All of it is drawn by the graphics card from where each thing lives and what time it is. Nothing
 * here is part of the simulation, and nothing is moved one by one each frame.
 */

/** Where a hearth's smoke comes out. */
export interface Vent { x: number; y: number; z: number }

/**
 * The smoke of every house with a fire in: from the chimney at the end of a Valmoran house, from
 * under the cap of an Eldwyn roundhouse, from the louvre on the ridge of a Hroth longhouse. These
 * follow how `structures.ts` builds each house.
 */
export function hearthVents(w: World): Vent[] {
  const vents: Vent[] = [];
  w.houses.forEach((h, i) => {
    const y0 = w.geo.height(h.x, h.z) - 0.3;
    // not every hearth is lit
    if (hash2(i, 9, 320) > [0.8, 0.75, 0.85][h.realm]) return;
    if (h.realm === 0) vents.push({ x: h.x + Math.cos(h.rot) * (h.w / 2 - 1), y: y0 + 7.4, z: h.z + Math.sin(h.rot) * (h.w / 2 - 1) });
    else vents.push({ x: h.x, y: y0 + (h.realm === 1 ? 8.1 : 9.15), z: h.z });
  });
  return vents;
}

const PUFFS = 14;
const SMOKE = { life: 11, rise: 8.5, lean: 7 };
const BIRDS = { town: 11, keep: 4 };
const BUTTERFLIES = { count: 44, tile: 64 };
const FIREFLIES = { count: 520, tile: 72 };
const SNOW = { count: 5000, box: new THREE.Vector3(46, 28, 46) };
/** Neither butterflies nor fireflies live above this, or in the snow. */
const MEADOW_TOP = 30;

/** Rain falls in a box that goes where the camera goes; so do the leaves of a wood and the seeds over a meadow. */
const RAIN = { count: 4200, box: new THREE.Vector3(40, 26, 40) };
const LEAVES = { count: 520, box: new THREE.Vector3(44, 18, 44) };
const SEEDS = { count: 420, box: new THREE.Vector3(40, 10, 40) };

const WING_COLORS = ['#f4f1e6', '#f2d24a', '#e8892c', '#7fa8e8', '#f4f1e6', '#d9534a'];

/** What every living thing's shader is told each frame. */
function uniforms() {
  return {
    time: { value: 0 },
    vh: { value: 800 },
    /** how much daylight there is, 0 to 1 */
    day: { value: 1 },
    night: { value: 0 },
    /** the colour of the light that falls on things in the open */
    light: { value: new THREE.Color(1, 1, 1) },
    /** who the meadow creatures gather round */
    anchor: { value: new THREE.Vector3() },
    eye: { value: new THREE.Vector3() },
    snowing: { value: 0 },
    raining: { value: 0 },
    /** how thickly leaves fall, and seed fluff drifts, round the camera */
    leafing: { value: 0 },
    seeding: { value: 0 },
  };
}
type Shared = ReturnType<typeof uniforms>;

const FOG_V = '#include <common>\n#include <fog_pars_vertex>';
const FOG_F = '#include <common>\n#include <fog_pars_fragment>';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>';

function material(u: Shared, vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...u },
    vertexShader, fragmentShader, fog: true, ...more,
  });
}

/** The copy of a place that repeats every `tile` metres which lies nearest to `anchor`. */
export function nearestCopy(base: number, anchor: number, tile: number) {
  return base + tile * Math.round((anchor - base) / tile);
}

/**
 * A handful of homes scattered over a tile that repeats across the world, so wherever the hero
 * walks there are some nearby. A home is only looked up again when the hero has walked far enough
 * for the next copy of it to be the nearest.
 */
export class Roaming {
  readonly homes: Float32Array;
  private base: Float32Array;
  constructor(readonly count: number, readonly tile: number, salt: number) {
    this.base = new Float32Array(count * 2);
    this.homes = new Float32Array(count * 3).fill(-1e4);
    for (let i = 0; i < count; i++) {
      this.base[i * 2] = hash2(i, 1, salt) * tile;
      this.base[i * 2 + 1] = hash2(i, 2, salt) * tile;
    }
  }

  /** Bring every home to the copy nearest the anchor. `ground` says how high it stands, or that nothing can live there. Returns whether any moved. */
  settle(ax: number, az: number, ground: (x: number, z: number) => number | null) {
    let moved = false;
    for (let i = 0; i < this.count; i++) {
      const x = nearestCopy(this.base[i * 2], ax, this.tile), z = nearestCopy(this.base[i * 2 + 1], az, this.tile);
      // the homes are kept at the graphics card's precision, so compare at it
      if (Math.fround(x) === this.homes[i * 3] && Math.fround(z) === this.homes[i * 3 + 2]) continue;
      this.homes[i * 3] = x;
      this.homes[i * 3 + 1] = ground(x, z) ?? -1e4;
      this.homes[i * 3 + 2] = z;
      moved = true;
    }
    return moved;
  }
}

/** Open, gentle, snowless ground where insects live, or null. */
export function meadowAt(geo: Geo, x: number, z: number): number | null {
  const h = geo.height(x, z);
  if (h < WATER_Y + 0.4 || h > MEADOW_TOP || sectorOf(x, z) === 2) return null;
  const slope = Math.hypot(geo.height(x + 2, z) - geo.height(x - 2, z), geo.height(x, z + 2) - geo.height(x, z - 2)) / 4;
  return slope > 0.45 ? null : h;
}

/** Every bird's circle: where its middle is, how wide, and how the bird flies it. */
export function flightPaths(geo: Geo) {
  const ring: number[] = [], fly: number[] = [];
  for (const s of SITES) {
    if (s.kind !== 'town' && s.kind !== 'keep') continue;
    const town = s.kind === 'town', n = town ? BIRDS.town : BIRDS.keep;
    const y0 = geo.height(s.x, s.z), salt = 700 + Math.round(Math.abs(s.x) + Math.abs(s.z));
    // birds keep company: a few circles over each place, several birds to a circle
    const circles = town ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const c = i % circles;
      const cx = s.x + (hash2(c, 1, salt) - 0.5) * (town ? 90 : 24), cz = s.z + (hash2(c, 2, salt) - 0.5) * (town ? 90 : 24);
      const radius = (town ? 22 : 16) + hash2(c, 3, salt) * (town ? 30 : 14) + hash2(i, 4, salt) * 7;
      const height = (town ? 20 : 26) + hash2(c, 5, salt) * 20 + hash2(i, 6, salt) * 6;
      const turn = hash2(c, 7, salt) < 0.5 ? -1 : 1;
      ring.push(cx, y0 + height, cz, radius);
      // where on the circle it starts, how fast it goes round (about 7 m/s), how big it is, and its own beat
      fly.push(hash2(i, 8, salt) * Math.PI * 2, turn * (6 + hash2(i, 9, salt) * 2.5) / radius, 1.9 + hash2(i, 10, salt) * 0.9, hash2(i, 11, salt));
    }
  }
  return { ring: new Float32Array(ring), fly: new Float32Array(fly) };
}

/** One bird, a metre from wingtip to wingtip, beak to +z. */
function birdShape() {
  const tris: number[] = [];
  const tri = (...p: number[]) => tris.push(...p);
  // body and tail
  tri(0, 0, 0.24, 0.035, 0, 0, -0.035, 0, 0);
  tri(0.035, 0, 0, 0, 0, -0.2, -0.035, 0, 0);
  tri(0, 0, -0.14, 0.06, 0, -0.32, -0.06, 0, -0.32);
  for (const s of [-1, 1]) {
    // a wing in two parts, so it can bend at the wrist
    tri(s * 0.03, 0, 0.1, s * 0.27, 0, 0.13, s * 0.27, 0, -0.08);
    tri(s * 0.03, 0, 0.1, s * 0.27, 0, -0.08, s * 0.03, 0, -0.1);
    tri(s * 0.27, 0, 0.13, s * 0.5, 0, -0.03, s * 0.27, 0, -0.08);
  }
  return new Float32Array(tris);
}

/** One butterfly, a wing's length from body to tip being 1, head to +z. */
function butterflyShape() {
  const tris: number[] = [];
  for (const s of [-1, 1]) {
    // forewing and hindwing
    tris.push(0, 0, 0.1, s * 1, 0, 0.75, s * 0.85, 0, -0.05, 0, 0, 0.1, s * 0.85, 0, -0.05, 0, 0, -0.1);
    tris.push(0, 0, -0.1, s * 0.7, 0, -0.15, s * 0.5, 0, -0.75, 0, 0, -0.1, s * 0.5, 0, -0.75, 0, 0, -0.45);
  }
  return new Float32Array(tris);
}

function instanced(shape: Float32Array, count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(shape, 3));
  g.instanceCount = count;
  return g;
}

export class Life {
  readonly group = new THREE.Group();
  readonly smoke?: THREE.Points;
  readonly birds: THREE.Mesh;
  readonly butterflies: THREE.Mesh;
  readonly fireflies: THREE.Points;
  readonly snow: THREE.Points;
  readonly rain: THREE.LineSegments;
  readonly leaves: THREE.Points;
  readonly seeds: THREE.Points;
  /** how hard it is raining where the camera is, 0 to 1: the renderer sets it each frame */
  rainfall = 0;
  private u = uniforms();
  private meadow = new Roaming(BUTTERFLIES.count, BUTTERFLIES.tile, 811);
  private glade = new Roaming(FIREFLIES.count, FIREFLIES.tile, 823);
  private geo: Geo;
  /** how hard it is snowing where the camera is, eased so weather never switches on */
  private snowfall = 0;

  constructor(w: World) {
    this.geo = w.geo;
    const vents = hearthVents(w);
    this.group.name = 'life';
    const u = this.u;

    if (vents.length) {
      const n = vents.length * PUFFS, pos = new Float32Array(n * 3), puff = new Float32Array(n * 4);
      vents.forEach((v, i) => {
        const strength = 0.55 + hash2(i, 1, 801) * 0.45;
        for (let k = 0; k < PUFFS; k++) {
          const j = i * PUFFS + k;
          pos.set([v.x, v.y, v.z], j * 3);
          // when in the cycle this puff leaves, how strongly the fire draws, its own wander, how fast it ages
          puff.set([(k + hash2(i, k, 802) * 0.7) / PUFFS + hash2(i, 2, 801), strength, hash2(j, 3, 803), (0.85 + hash2(i, 4, 801) * 0.3) / SMOKE.life], j * 4);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('puff', new THREE.BufferAttribute(puff, 4));
      this.smoke = new THREE.Points(g, material(u, `${FOG_V}
        attribute vec4 puff; uniform float time; uniform float vh; varying float vA; varying float vAge;
        void main() {
          float age = fract(time * puff.w + puff.x);
          vec3 p = position;
          // it leaves the stack fast and slows as it cools, and the wind takes it more the higher it gets
          p.y += ${SMOKE.rise.toFixed(1)} * puff.y * (1.0 - (1.0 - age) * (1.0 - age));
          float gust = 0.75 + 0.25 * sin(time * 0.21 + position.x * 0.05);
          p.xz += vec2(0.92, 0.38) * ${SMOKE.lean.toFixed(1)} * age * age * gust;
          p.xz += vec2(sin(time * 0.6 + puff.z * 40.0 + age * 5.0), cos(time * 0.5 + puff.z * 31.0 + age * 4.0)) * 0.5 * age;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float size = (1.0 + 4.6 * age) * (0.75 + 0.4 * puff.y);
          gl_PointSize = size * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mvPosition.z);
          vA = smoothstep(0.0, 0.06, age) * pow(1.0 - age, 1.3) * (0.42 + 0.3 * puff.y);
          vAge = age;
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; varying float vA; varying float vAge;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.15, 1.0, d)) * vA;
          if (a < 0.004) discard;
          // blue-grey woodsmoke, paler as it thins
          gl_FragColor = vec4(mix(vec3(0.15, 0.155, 0.18), vec3(0.46, 0.47, 0.52), smoothstep(0.0, 0.8, vAge)) * light, a);
          ${OUT}
        }`, { transparent: true, depthWrite: false }));
      this.smoke.name = 'hearth smoke';
      this.smoke.frustumCulled = false;
      this.smoke.renderOrder = 2;
      this.group.add(this.smoke);
    }

    {
      const paths = flightPaths(w.geo), g = instanced(birdShape(), paths.ring.length / 4);
      g.setAttribute('ring', new THREE.InstancedBufferAttribute(paths.ring, 4));
      g.setAttribute('fly', new THREE.InstancedBufferAttribute(paths.fly, 4));
      this.birds = new THREE.Mesh(g, material(u, `${FOG_V}
        attribute vec4 ring; attribute vec4 fly; uniform float time; uniform float day;
        void main() {
          float a = fly.x + time * fly.y, way = sign(fly.y);
          float r = ring.w * (1.0 + 0.14 * sin(time * 0.11 + fly.w * 6.0));
          vec3 out_ = vec3(cos(a), 0.0, sin(a));
          vec3 at = ring.xyz + out_ * r + vec3(0.0, sin(time * 0.23 + fly.w * 19.0) * 3.0, 0.0);
          vec3 ahead = vec3(-out_.z, 0.0, out_.x) * way;
          // it banks into its turn
          vec3 up = normalize(vec3(0.0, 1.0, 0.0) - out_ * 0.42);
          vec3 side = normalize(cross(ahead, up));
          up = cross(side, ahead);
          // a few beats, then a long glide on set wings
          float beating = smoothstep(0.1, 0.6, sin(time * 0.43 + fly.w * 31.0));
          float reach = abs(position.x) * 2.0;
          float beat = sin(time * 9.5 + fly.w * 17.0), late = sin(time * 9.5 + fly.w * 17.0 - 0.9);
          float lift = reach * mix(0.07, beat * 0.2, beating) + reach * reach * mix(0.04, late * 0.12, beating);
          vec3 p = vec3(position.x * (1.0 - 0.18 * abs(beat) * beating), position.y + lift, position.z) * fly.z * day;
          vec4 mvPosition = modelViewMatrix * vec4(at + side * p.x + up * p.y + ahead * p.z, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light;
        void main() {
          gl_FragColor = vec4(vec3(0.07, 0.065, 0.06) * light, 1.0);
          ${OUT}
        }`, { side: THREE.DoubleSide }));
      this.birds.name = 'birds';
      this.birds.frustumCulled = false;
      this.group.add(this.birds);
    }

    {
      const n = BUTTERFLIES.count, g = instanced(butterflyShape(), n);
      const kind = new Float32Array(n * 4), tint = new Float32Array(n * 3), c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        kind.set([hash2(i, 3, 811), 0.15 + hash2(i, 4, 811) * 0.09, hash2(i, 5, 811), hash2(i, 6, 811)], i * 4);
        c.set(WING_COLORS[Math.floor(hash2(i, 7, 811) * WING_COLORS.length)]);
        tint.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('home', new THREE.InstancedBufferAttribute(this.meadow.homes, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4));
      g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
      this.butterflies = new THREE.Mesh(g, material(u, `${FOG_V}
        attribute vec3 home; attribute vec4 kind; attribute vec3 tint; uniform float time; uniform float day; uniform vec3 anchor;
        varying vec3 vTint; varying float vWing;
        vec2 wander(float t, float s) { return vec2(sin(t * 0.31 + s * 40.0) * 2.8 + sin(t * 0.83 + s * 13.0) * 1.0, cos(t * 0.27 + s * 27.0) * 2.8 + cos(t * 0.71 + s * 5.0) * 1.0); }
        void main() {
          float s = kind.x, t = time * (0.8 + 0.5 * kind.z);
          vec2 here = wander(t, s), next = wander(t + 0.25, s);
          vec2 heading = normalize(next - here + vec2(1e-4, 0.0));
          vec3 at = home + vec3(here.x, 0.75 + 0.4 * sin(t * 1.3 + s * 9.0) + 0.12 * sin(t * 6.1 + s * 3.0), here.y);
          // wings clap up over the back and open flat
          float fold = 0.15 + 1.15 * abs(sin(time * (9.0 + 5.0 * kind.w) + s * 60.0));
          float reach = abs(position.x), wingSide = sign(position.x);
          vec3 p = vec3(wingSide * reach * cos(fold), reach * sin(fold), position.z) * kind.y;
          // gone by the edge of the tile, so none is seen to jump as the hero walks
          float seen = 1.0 - smoothstep(${(BUTTERFLIES.tile * 0.36).toFixed(1)}, ${(BUTTERFLIES.tile * 0.47).toFixed(1)}, distance(home.xz, anchor.xz));
          p *= seen * day;
          vec3 world = at + vec3(heading.y, 0.0, -heading.x) * p.x + vec3(0.0, p.y, 0.0) + vec3(heading.x, 0.0, heading.y) * p.z;
          vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vTint = tint;
          vWing = reach;
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; varying vec3 vTint; varying float vWing;
        void main() {
          // dark at the body and along the wing's edge
          vec3 c = vTint * (0.45 + 0.55 * smoothstep(0.05, 0.3, vWing)) * (1.0 - 0.55 * smoothstep(0.82, 0.98, vWing));
          gl_FragColor = vec4(c * light, 1.0);
          ${OUT}
        }`, { side: THREE.DoubleSide }));
      this.butterflies.name = 'butterflies';
      this.butterflies.frustumCulled = false;
      this.group.add(this.butterflies);
    }

    {
      const n = FIREFLIES.count, g = new THREE.BufferGeometry();
      const kind = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) kind.set([hash2(i, 3, 823), hash2(i, 4, 823)], i * 2);
      g.setAttribute('position', new THREE.BufferAttribute(this.glade.homes, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      this.fireflies = new THREE.Points(g, new THREE.ShaderMaterial({
        uniforms: { time: u.time, vh: u.vh, night: u.night, anchor: u.anchor },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec2 kind; uniform float time; uniform float vh; uniform float night; uniform vec3 anchor; varying float vGlow;
          void main() {
            float s = kind.x, t = time * (0.5 + 0.4 * kind.y);
            vec3 p = position + vec3(sin(t * 0.7 + s * 50.0) * 1.6 + sin(t * 1.9 + s * 7.0) * 0.4, 0.9 + 0.6 * sin(t * 0.9 + s * 23.0), cos(t * 0.6 + s * 37.0) * 1.6 + cos(t * 1.7 + s * 11.0) * 0.4);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            // each lights for a moment and goes dark, in its own time
            float blink = pow(max(0.0, sin(time * (0.9 + 0.8 * kind.y) + s * 80.0)), 2.5);
            float seen = 1.0 - smoothstep(${(FIREFLIES.tile * 0.36).toFixed(1)}, ${(FIREFLIES.tile * 0.47).toFixed(1)}, distance(position.xz, anchor.xz));
            vGlow = blink * night * seen;
            gl_PointSize = max(3.0, 0.5 * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mv.z)) * step(0.01, vGlow);
          }`,
        fragmentShader: `varying float vGlow;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(0.0, 1.0 - d), 2.4);
            gl_FragColor = vec4(vec3(0.72, 1.0, 0.3) * 1.6, a * vGlow);
          }`,
      }));
      this.fireflies.name = 'fireflies';
      this.fireflies.frustumCulled = false;
      this.fireflies.renderOrder = 3;
      this.group.add(this.fireflies);
    }

    {
      const n = SNOW.count, pos = new Float32Array(n * 3), kind = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        pos.set([hash2(i, 1, 829) * SNOW.box.x, hash2(i, 2, 829) * SNOW.box.y, hash2(i, 3, 829) * SNOW.box.z], i * 3);
        kind.set([hash2(i, 4, 829), hash2(i, 5, 829)], i * 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      this.snow = new THREE.Points(g, material({ ...u, box: { value: SNOW.box } } as Shared, `${FOG_V}
        attribute vec2 kind; uniform float time; uniform float vh; uniform vec3 eye; uniform vec3 box; uniform float snowing; varying float vA;
        void main() {
          vec3 p = position;
          // each flake falls at its own pace, leans with the wind and rocks as it comes down
          p.y -= time * (1.0 + 0.9 * kind.x);
          p.xz += vec2(0.92, 0.38) * time * 0.9 + vec2(sin(time * 0.9 + kind.y * 40.0), cos(time * 0.7 + kind.y * 23.0)) * 0.35;
          // the same flakes fall for ever in a box that goes where the camera goes
          vec3 rel = mod(p - eye + box * 0.5, box) - box * 0.5;
          vec4 mvPosition = modelViewMatrix * vec4(eye + rel, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vec3 edge = abs(rel) / (box * 0.5);
          // the lightest fall is fewer flakes, not fainter ones
          vA = (1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)))) * step(kind.y, snowing) * smoothstep(0.0, 0.15, snowing);
          gl_PointSize = clamp((0.05 + 0.05 * kind.x) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mvPosition.z), 1.6, 7.0) * step(0.01, vA);
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.4, 1.0, d)) * vA * 0.9;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * light, a);
          ${OUT}
        }`, { transparent: true, depthWrite: false }));
      this.snow.name = 'snowfall';
      this.snow.frustumCulled = false;
      this.snow.renderOrder = 2;
      this.group.add(this.snow);
    }

    {
      // each drop is a short line: its head, and a tail up the way it came
      const n = RAIN.count, pos = new Float32Array(n * 6), kind = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const p = [hash2(i, 1, 853) * RAIN.box.x, hash2(i, 2, 853) * RAIN.box.y, hash2(i, 3, 853) * RAIN.box.z];
        pos.set([...p, ...p], i * 6);
        kind.set([hash2(i, 4, 853), 0, hash2(i, 4, 853), 1], i * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      this.rain = new THREE.LineSegments(g, material({ ...u, box: { value: RAIN.box } } as Shared, `${FOG_V}
        attribute vec2 kind; uniform float time; uniform vec3 eye; uniform vec3 box; uniform float raining; varying float vA;
        void main() {
          // it comes down fast and leans with the wind
          vec3 fall = vec3(0.92 * 2.6, -(10.0 + 4.0 * kind.x), 0.38 * 2.6);
          vec3 p = position + fall * time;
          vec3 rel = mod(p - eye + box * 0.5, box) - box * 0.5;
          vec3 edge = abs(rel) / (box * 0.5);
          // light rain is fewer drops, not fainter ones
          float on = (1.0 - smoothstep(0.7, 1.0, max(edge.x, max(edge.y, edge.z)))) * step(kind.x, raining * 1.02) * smoothstep(0.0, 0.1, raining);
          vec4 mvPosition = modelViewMatrix * vec4(eye + rel - normalize(fall) * (0.5 + 0.5 * kind.x) * kind.y, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          // bright at the head, gone at the tail; and faint right against the lens
          vA = on * (1.0 - kind.y) * smoothstep(0.6, 2.5, -mvPosition.z);
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; varying float vA;
        void main() {
          if (vA < 0.01) discard;
          gl_FragColor = vec4(vec3(0.72, 0.78, 0.86) * light, vA * 0.55);
          ${OUT}
        }`, { transparent: true, depthWrite: false }));
      this.rain.name = 'rain';
      this.rain.frustumCulled = false;
      this.rain.renderOrder = 2;
      this.group.add(this.rain);
    }

    {
      const n = LEAVES.count, pos = new Float32Array(n * 3), kind = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        pos.set([hash2(i, 1, 857) * LEAVES.box.x, hash2(i, 2, 857) * LEAVES.box.y, hash2(i, 3, 857) * LEAVES.box.z], i * 3);
        kind.set([hash2(i, 4, 857), hash2(i, 5, 857)], i * 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      this.leaves = new THREE.Points(g, material({ ...u, box: { value: LEAVES.box } } as Shared, `${FOG_V}
        attribute vec2 kind; uniform float time; uniform float vh; uniform vec3 eye; uniform vec3 box; uniform float leafing; varying float vA; varying vec2 vKind;
        void main() {
          vec3 p = position;
          // a leaf comes down slowly, side to side, and the wind carries it along
          p.y -= time * (0.55 + 0.5 * kind.x);
          p.xz += vec2(0.92, 0.38) * time * 0.7 + vec2(sin(time * 1.3 + kind.y * 40.0), cos(time * 1.1 + kind.y * 23.0)) * 0.9;
          vec3 rel = mod(p - eye + box * 0.5, box) - box * 0.5;
          vec4 mvPosition = modelViewMatrix * vec4(eye + rel, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vec3 edge = abs(rel) / (box * 0.5);
          vA = (1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)))) * step(kind.y, leafing) * smoothstep(0.0, 0.1, leafing);
          vKind = kind;
          gl_PointSize = clamp((0.2 + 0.1 * kind.x) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mvPosition.z), 2.5, 22.0) * step(0.01, vA);
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; uniform float time; varying float vA; varying vec2 vKind;
        void main() {
          // it turns as it falls, and shows now its face, now its edge
          float spin = time * (1.2 + 2.0 * vKind.x) + vKind.y * 50.0;
          vec2 q = gl_PointCoord - 0.5;
          q = vec2(q.x * cos(spin) - q.y * sin(spin), q.x * sin(spin) + q.y * cos(spin));
          q.y /= 0.25 + 0.75 * abs(cos(spin * 0.7 + vKind.x * 9.0));
          // pointed at both ends
          float leaf = step(abs(q.y), 0.3 * (1.0 - 5.0 * q.x * q.x)) * step(abs(q.x), 0.44);
          if (leaf * vA < 0.5) discard;
          vec3 green = vec3(0.16, 0.3, 0.07), gold = vec3(0.55, 0.38, 0.06), rust = vec3(0.42, 0.17, 0.05);
          vec3 c = vKind.y < 0.45 ? green : vKind.y < 0.8 ? gold : rust;
          // the midrib catches the light
          c *= 0.85 + 0.3 * step(abs(q.y), 0.035) + 0.3 * vKind.x;
          gl_FragColor = vec4(c * light, 1.0);
          ${OUT}
        }`));
      this.leaves.name = 'falling leaves';
      this.leaves.frustumCulled = false;
      this.group.add(this.leaves);
    }

    {
      const n = SEEDS.count, pos = new Float32Array(n * 3), kind = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        pos.set([hash2(i, 1, 859) * SEEDS.box.x, hash2(i, 2, 859) * SEEDS.box.y, hash2(i, 3, 859) * SEEDS.box.z], i * 3);
        kind.set([hash2(i, 4, 859), hash2(i, 5, 859)], i * 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      this.seeds = new THREE.Points(g, material({ ...u, box: { value: SEEDS.box } } as Shared, `${FOG_V}
        attribute vec2 kind; uniform float time; uniform float vh; uniform vec3 eye; uniform vec3 box; uniform float seeding; varying float vA;
        void main() {
          vec3 p = position;
          // fluff rides the wind, lifting and settling, never in a hurry
          p.xz += vec2(0.92, 0.38) * time * (0.5 + 0.4 * kind.x);
          p += vec3(sin(time * 0.5 + kind.y * 31.0) * 0.6, sin(time * 0.37 + kind.y * 17.0) * 0.9 + time * 0.06 * (kind.x - 0.4), cos(time * 0.43 + kind.y * 13.0) * 0.6);
          vec3 rel = mod(p - eye + box * 0.5, box) - box * 0.5;
          vec4 mvPosition = modelViewMatrix * vec4(eye + rel, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          vec3 edge = abs(rel) / (box * 0.5);
          vA = (1.0 - smoothstep(0.7, 1.0, max(edge.x, max(edge.y, edge.z)))) * step(kind.y, seeding) * smoothstep(0.0, 0.1, seeding);
          gl_PointSize = clamp((0.035 + 0.03 * kind.x) * projectionMatrix[1][1] * vh * 0.5 / max(0.5, -mvPosition.z), 1.5, 6.0) * step(0.01, vA);
          #include <fog_vertex>
        }`, `${FOG_F}
        uniform vec3 light; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.2, 1.0, d)) * vA * 0.8;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.0, 0.98, 0.9) * light, a);
          ${OUT}
        }`, { transparent: true, depthWrite: false }));
      this.seeds.name = 'drifting seeds';
      this.seeds.frustumCulled = false;
      this.seeds.renderOrder = 2;
      this.group.add(this.seeds);
    }
  }

  /** How hard it would snow over a place if the weather held: always in the Hroth homeland, and on any high ground. */
  snowOver(x: number, z: number) {
    const high = THREE.MathUtils.smoothstep(this.geo.height(x, z), 50, 72);
    return Math.max(high, sectorOf(x, z) === 2 ? 0.9 : 0);
  }

  /**
   * @param anchor who the meadow creatures gather round (the hero, or what the camera looks at)
   * @param day 0 at night to 1 in full daylight; `night` is when the lamps are lit
   * @param light the colour of the light on things in the open
   */
  update(dt: number, time: number, anchor: { x: number; z: number }, eye: THREE.Vector3, viewHeight: number, day: number, night: number, light: THREE.Color, underground: boolean) {
    this.group.visible = !underground;
    if (underground) return;
    const u = this.u;
    u.time.value = time;
    u.vh.value = viewHeight;
    u.day.value = day;
    u.night.value = night;
    u.light.value.copy(light);
    u.anchor.value.set(anchor.x, 0, anchor.z);
    u.eye.value.copy(eye);
    // weather comes and goes over a few minutes, and eases in as you cross into it
    const spell = 0.55 + 0.45 * Math.sin(time * 0.021) * Math.sin(time * 0.0083 + 1.3);
    this.snowfall += (this.snowOver(eye.x, eye.z) * spell - this.snowfall) * Math.min(1, dt * 0.4);
    u.snowing.value = this.snowfall;
    this.snow.visible = this.snowfall > 0.01;
    u.raining.value = this.rainfall;
    this.rain.visible = this.rainfall > 0.01;
    // leaves come down where the trees stand thick; seed fluff drifts over open meadow on a dry day
    const wood = sectorOf(eye.x, eye.z) === 2 ? 0 : woodAt(this.geo, eye.x, eye.z);
    const open = meadowAt(this.geo, eye.x, eye.z) === null ? 0 : (1 - wood) * day * (1 - Math.min(1, this.rainfall * 3));
    u.leafing.value += (wood * 0.9 - u.leafing.value) * Math.min(1, dt * 0.4);
    u.seeding.value += (open * 0.85 - u.seeding.value) * Math.min(1, dt * 0.4);
    this.leaves.visible = u.leafing.value > 0.01;
    this.seeds.visible = u.seeding.value > 0.01;
    // birds roost and butterflies shelter when it rains
    this.birds.visible = day > 0.02 && this.rainfall < 0.5;
    this.butterflies.visible = day > 0.02 && this.rainfall < 0.3;
    this.fireflies.visible = night > 0.02;
    const ground = (x: number, z: number) => meadowAt(this.geo, x, z);
    if (this.butterflies.visible && this.meadow.settle(anchor.x, anchor.z, ground)) (this.butterflies.geometry.attributes.home as THREE.BufferAttribute).needsUpdate = true;
    if (this.fireflies.visible && this.glade.settle(anchor.x, anchor.z, ground)) (this.fireflies.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
