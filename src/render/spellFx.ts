/**
 * The art for spells that have none of their own: a bolt shaped by its school with a trail and a
 * burst where it lands, a ground burst for area spells that lies on the slope it is cast on, soft
 * twinkles for blessings, the pillar of light of a new level, arrows with heads and fletching, and
 * motes drawn into a caster's hand. Every effect is a function of how far through it is (k, 0 to 1)
 * and of a seed, so a still of one is the same every time.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type BoltShape = 'tear' | 'shard' | 'orb' | 'star' | 'thorn' | 'dark';
export type BurstStyle = 'flames' | 'shards' | 'arcs' | 'rays' | 'spores' | 'implode' | 'dust';

export interface SchoolLook {
  /** the hot middle, the light it gives off, and what it cools to */
  core: string; glow: string; ember: string;
  /** what it leaves on the ground, and how strongly */
  mark: string; scorch: number;
  bolt: BoltShape; burst: BurstStyle;
}

const DUST: SchoolLook = { core: '#f2ead8', glow: '#d9c9a0', ember: '#8f7f62', mark: '#2c241a', scorch: 0.35, bolt: 'orb', burst: 'dust' };

export const SCHOOL_LOOKS: Record<string, SchoolLook> = {
  fire: { core: '#fff1c4', glow: '#ff8a2a', ember: '#d8300a', mark: '#120a05', scorch: 0.72, bolt: 'tear', burst: 'flames' },
  cold: { core: '#f4fcff', glow: '#8fd6ff', ember: '#4f9de0', mark: '#d5ecfb', scorch: 0.3, bolt: 'shard', burst: 'shards' },
  energy: { core: '#f3e6ff', glow: '#b07cff', ember: '#6f4cf5', mark: '#241a3d', scorch: 0.4, bolt: 'orb', burst: 'arcs' },
  holy: { core: '#fffbe6', glow: '#ffe58a', ember: '#ffb93b', mark: '#ffe9a0', scorch: 0.2, bolt: 'star', burst: 'rays' },
  nature: { core: '#f1ffd9', glow: '#8fe36a', ember: '#3f9a3a', mark: '#22381a', scorch: 0.5, bolt: 'thorn', burst: 'spores' },
  void: { core: '#12071f', glow: '#9a5cff', ember: '#5a1fb5', mark: '#0a0513', scorch: 0.7, bolt: 'dark', burst: 'implode' },
  light: { core: '#ffffff', glow: '#fff6d0', ember: '#ffd98a', mark: '#fff6d0', scorch: 0.18, bolt: 'shard', burst: 'rays' },
  ranged: DUST, arrow: DUST, melee: DUST,
};

export const lookOf = (school: string): SchoolLook => SCHOOL_LOOKS[school] ?? SCHOOL_LOOKS.energy;

/** What the scene plays: it adds `obj`, calls `update` with k from 0 to 1, then disposes. */
export interface SpellFx { obj: THREE.Object3D; dur: number; update(k: number): void; dispose(): void }

/** A repeatable number in 0..1 for the i-th part of an effect. */
export const rnd = (i: number, salt: number) => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const TAU = Math.PI * 2;

const VIEW = { value: 800 };
/** The height of the picture in pixels, so a mote is as wide in metres wherever it is drawn. */
export const setSpellView = (height: number) => { VIEW.value = height; };

let moteMat: THREE.ShaderMaterial | null = null;
function moteMaterial() {
  moteMat ??= new THREE.ShaderMaterial({
    uniforms: { vh: VIEW },
    transparent: true, depthWrite: false,
    // one draw holds light that adds to what is behind it and dust that covers it
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 tint; attribute vec2 sg; uniform float vh; varying vec4 vTint; varying float vGlow;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = sg.x * projectionMatrix[1][1] * vh * 0.5 / max(0.3, -mv.z);
        vTint = tint; vGlow = sg.y;
      }`,
    fragmentShader: `varying vec4 vTint; varying float vGlow;
      void main() {
        float soft = 1.0 - smoothstep(0.0, 1.0, length(gl_PointCoord - 0.5) * 2.0);
        float a = pow(soft, 1.0 + 0.5 * vGlow) * vTint.a;
        if (a < 0.004) discard;
        // a glowing mote is hotter at its heart
        gl_FragColor = vec4(vTint.rgb * mix(1.0, 1.15, vGlow) + vGlow * smoothstep(0.75, 1.0, soft) * 0.15, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vGlow));
      }`,
  });
  return moteMat;
}

/** A handful of soft round dots drawn at once, each with its own place, size and colour. */
export class Motes {
  readonly points: THREE.Points;
  readonly pos: Float32Array;
  readonly tint: Float32Array;
  readonly sg: Float32Array;

  constructor(readonly n: number) {
    this.pos = new Float32Array(n * 3);
    this.tint = new Float32Array(n * 4);
    this.sg = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('sg', new THREE.BufferAttribute(this.sg, 2).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, moteMaterial());
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  /** Size is across, in metres. `glow` 1 adds light; 0 is dust that covers. */
  put(i: number, x: number, y: number, z: number, size: number, c: THREE.Color, a: number, glow = 1) {
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.tint[i * 4] = c.r; this.tint[i * 4 + 1] = c.g; this.tint[i * 4 + 2] = c.b; this.tint[i * 4 + 3] = Math.max(0, a);
    this.sg[i * 2] = Math.max(0, size); this.sg[i * 2 + 1] = glow;
  }

  hide(i: number) { this.sg[i * 2] = 0; }

  flush() {
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.tint.needsUpdate = a.sg.needsUpdate = true;
  }

  dispose() { this.points.geometry.dispose(); }
}

interface Tones { core: THREE.Color; glow: THREE.Color; ember: THREE.Color; mark: THREE.Color }
const GREY: Tones = { core: new THREE.Color('#b9bcc2'), glow: new THREE.Color('#8f9298'), ember: new THREE.Color('#5c5f66'), mark: new THREE.Color('#000000') };
const tonesBy = new Map<SchoolLook, Tones>();
function tones(L: SchoolLook): Tones {
  let t = tonesBy.get(L);
  if (!t) tonesBy.set(L, t = { core: new THREE.Color(L.core), glow: new THREE.Color(L.glow), ember: new THREE.Color(L.ember), mark: new THREE.Color(L.mark) });
  return t;
}
const WHITE = new THREE.Color('#ffffff');
const c1 = new THREE.Color();
/** Hot to cool: the core's colour, through the glow, to the ember. */
function cool(T: Tones, t: number) {
  return t < 0.4 ? c1.copy(T.core).lerp(T.glow, t / 0.4) : c1.copy(T.glow).lerp(T.ember, (t - 0.4) / 0.6);
}

const boltGeos = new Map<BoltShape, THREE.BufferGeometry>();
/** The body of a bolt, flying toward +z. Shared: never disposed. */
export function boltGeometry(shape: BoltShape): THREE.BufferGeometry {
  let g = boltGeos.get(shape);
  if (g) return g;
  switch (shape) {
    case 'tear': g = new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1, 2.1).translate(0, 0, -0.12); break;
    case 'shard': g = new THREE.OctahedronGeometry(0.2, 0).scale(0.55, 0.55, 3.2); break;
    case 'thorn': g = new THREE.ConeGeometry(0.11, 1, 5).rotateX(Math.PI / 2); break;
    case 'star': g = mergeGeometries([
      new THREE.OctahedronGeometry(0.2, 0).scale(0.4, 2.2, 0.4),
      new THREE.OctahedronGeometry(0.2, 0).scale(2.2, 0.4, 0.4),
      new THREE.OctahedronGeometry(0.2, 0).scale(0.5, 0.5, 2.6),
    ], false)!; break;
    case 'dark': g = new THREE.SphereGeometry(0.27, 10, 8); break;
    default: g = new THREE.IcosahedronGeometry(0.2, 1);
  }
  g.userData.shared = true;
  boltGeos.set(shape, g);
  return g;
}

const boltMats = new Map<string, THREE.MeshBasicMaterial>();
function boltMaterial(colour: string) {
  let m = boltMats.get(colour);
  if (!m) boltMats.set(colour, m = new THREE.MeshBasicMaterial({ color: colour, transparent: true }));
  return m;
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

/** A point on a ball round the origin, for the i-th part. */
export function ball(i: number, seed: number, out: THREE.Vector3) {
  const a = rnd(i, seed + 1) * TAU, y = rnd(i, seed + 2) * 2 - 1, r = Math.sqrt(1 - y * y);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** How far each kind of mote adds its light (1) rather than covering what is behind it (0). */
const GLOWS: Record<BurstStyle, number> = { flames: 0.55, shards: 0.8, arcs: 1, rays: 0.9, spores: 0.7, implode: 0.6, dust: 0 };

export const BOLT = { speed: 34, linger: 0.5, trail: 4.5, burst: 1.7 };

/** Time to contact, excluding any particles that linger after the hit. */
export const boltFlight = (distance: number) => Math.max(0.14, distance / BOLT.speed);
export const frostLanceFlight = (distance: number) => Math.max(0.12, distance / 44);

/**
 * A bolt from `start` to wherever `end` is now: a body in the school's shape with a halo, a trail
 * laid along the way it has come, and a burst in the school's manner where it lands. One that
 * misses (`hit` false) goes out in a grey puff.
 */
export function boltFx(school: string, start: THREE.Vector3, end: () => THREE.Vector3, hit = true, seed = 0, cheap = false, glow?: (at: THREE.Vector3, progress: number) => void, mark?: () => void): SpellFx {
  const L = lookOf(school), T = tones(L), B = hit ? T : GREY;
  const collapse = hit && L.burst === 'implode';
  let landed = false;
  const d = start.distanceTo(end());
  const fly = boltFlight(d), dur = fly + BOLT.linger, kf = fly / dur;
  const TRAIL = cheap ? 6 : 16, BURST = cheap ? 0 : hit ? 16 : 7, lightly = Math.max(0.4, GLOWS[L.burst]);
  const motes = new Motes(1 + TRAIL + BURST);
  // the body takes the school's colour, paled toward its hot middle, so it reads on bright ground too
  const core = new THREE.Mesh(boltGeometry(L.bolt), boltMaterial(L.bolt === 'dark' ? L.core : '#' + c1.set(L.glow).lerp(T.core, 0.3).getHexString()));
  core.renderOrder = 5;
  const obj = new THREE.Group();
  obj.add(core, motes.points);
  const to = new THREE.Vector3(), head = new THREE.Vector3();
  const lift = Math.min(0.5, d * 0.03), reach = Math.min(1, BOLT.trail / Math.max(0.01, d));
  const at = (f: number, out: THREE.Vector3) => { out.lerpVectors(start, to, f); out.y += Math.sin(f * Math.PI) * lift; return out; };
  return {
    obj, dur,
    update(k) {
      if (!landed) to.copy(end());
      if (k < kf) {
        const f = k / kf;
        at(f, head);
        glow?.(head, f);
        core.visible = true;
        core.position.copy(head);
        core.lookAt(at(Math.min(1, f + 0.03), v1));
        core.rotateZ(f * d * (L.bolt === 'star' ? 1.4 : L.bolt === 'shard' ? 0.5 : 0));
        if (L.bolt === 'orb') core.scale.setScalar(1 + 0.15 * Math.sin(f * d * 5));
        motes.put(0, head.x, head.y, head.z, L.bolt === 'dark' ? 1.9 : 1.6, T.glow, L.bolt === 'dark' ? 0.8 : 0.4, lightly);
        for (let i = 0; i < TRAIL; i++) {
          const back = (i + 1) / TRAIL, g = f - back * reach;
          if (g < 0) { motes.hide(1 + i); continue; }
          at(g, v1);
          const spin = rnd(i, seed + 5) * TAU + (L.burst === 'spores' ? g * d * 1.6 : 0);
          let wide = (0.03 + 0.2 * back) * (L.burst === 'spores' ? 1.5 : 1);
          if (L.burst === 'arcs') wide = 0.32 * rnd(i, seed + Math.floor(f * d * 3));
          v1.x += Math.cos(spin) * wide; v1.z += Math.sin(spin) * wide;
          v1.y += Math.sin(spin * 1.7) * wide + (L.burst === 'flames' ? back * back * 0.4 : L.burst === 'shards' ? -back * back * 0.3 : 0);
          motes.put(1 + i, v1.x, v1.y, v1.z, 0.72 - 0.5 * back, cool(T, 0.4 + 0.6 * back), (1 - back) * 0.85, lightly);
        }
        for (let i = 0; i < BURST; i++) motes.hide(1 + TRAIL + i);
      } else {
        const b = (k - kf) / (1 - kf), e = ease(b);
        core.visible = false;
        if (glow) { glow(to, 1); glow = undefined; }
        if (hit && mark) { mark(); mark = undefined; }
        if (collapse) {
          // Freeze the impact in world space. Reuse the spent trail for violet wisps behind each spark.
          landed = true;
          const flash = Math.max(0, 1 - b * BOLT.linger / 0.11);
          motes.put(0, to.x, to.y, to.z, 2.5, T.glow, 0.85 * flash, 0.7);
          for (let i = 0; i < TRAIL; i++) motes.hide(1 + i);
          for (let i = 0; i < BURST; i++) {
            const u = Math.min(1, b * (1 + 0.4 * rnd(i, seed + 4)));
            const radius = (1 - u ** 1.5) * (1 + 0.65 * rnd(i, seed + 3));
            const angle = TAU * (i + rnd(i, seed)) / BURST + u * 1.6;
            const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
            const y = radius * (rnd(i, seed + 2) - 0.5) * 1.6;
            const size = 0.28 * (1 - u * 0.62);
            motes.put(1 + TRAIL + i, to.x + x, to.y + y, to.z + z, size, T.glow, 1 - u ** 2, 0.3);
            motes.put(1 + i, to.x + x + z * 0.14, to.y + y, to.z + z - x * 0.14, size * 1.35, T.ember, 0.55 * (1 - u), 0.2);
          }
          motes.flush();
          return;
        }
        motes.put(0, to.x, to.y, to.z, (hit ? 2.8 : 1.3) * (1 - b * 0.5), L.bolt === 'dark' ? B.glow : B.core, (1 - b) ** 2 * (hit ? 0.9 : 0.5));
        for (let i = 0; i < TRAIL; i++) motes.hide(1 + i);
        for (let i = 0; i < BURST; i++) {
          ball(i, seed, v2);
          const far = (0.5 + 0.5 * rnd(i, seed + 3)) * (hit ? BOLT.burst : 0.6);
          let x = v2.x * far * e, y = v2.y * far * e, z = v2.z * far * e;
          if (hit) switch (L.burst) {
            case 'flames': x *= 0.55; z *= 0.55; y = Math.abs(y) * 0.5 + b * 1.2; break;
            case 'shards': y = y * 0.6 * e + 0.5 * e - b * b * 1.5; break;
            case 'arcs': { const j = 0.4 + 0.6 * rnd(i, seed + Math.floor(b * 12)); x *= j; y *= j; z *= j; break; }
            case 'rays': x *= 0.3; z *= 0.3; y = Math.abs(y) * 2.2 * e; break;
            case 'spores': { const s = Math.sin(b * 3), c = Math.cos(b * 3), rx = x * c - z * s; z = x * s + z * c; x = rx; y += b * 0.5; break; }
            default: y = y * 0.4 + b * 0.3;
          }
          motes.put(1 + TRAIL + i, to.x + x, to.y + y, to.z + z, (0.26 + 0.3 * rnd(i, seed + 4)) * (1 - b * 0.55), cool(B, b), 1 - b, hit ? lightly : 0.4);
        }
      }
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}

let arrowGeo: THREE.BufferGeometry | null = null;
function paint(g: THREE.BufferGeometry, colour: string) {
  const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** An arrow flying toward +z: shaft, head and three flights. Shared: never disposed. */
export function arrowGeometry() {
  if (arrowGeo) return arrowGeo;
  const parts = [
    paint(new THREE.CylinderGeometry(0.016, 0.016, 0.86, 5).rotateX(Math.PI / 2), '#9a7a4e'),
    paint(new THREE.ConeGeometry(0.04, 0.14, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#8c9198'),
  ];
  for (let i = 0; i < 3; i++) parts.push(paint(new THREE.BoxGeometry(0.004, 0.07, 0.2).translate(0, 0.045, -0.33).rotateZ(i * TAU / 3), '#e9e2d0'));
  arrowGeo = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!;
  arrowGeo.userData.shared = true;
  return arrowGeo;
}
let arrowMat: THREE.MeshBasicMaterial | null = null;
const PALE = new THREE.Color('#efe6cf');

/** An arrow loosed from `start` at wherever `end` is now, with a faint streak of air behind it. */
export function arrowFx(start: THREE.Vector3, end: () => THREE.Vector3, cheap = false): SpellFx {
  const d = start.distanceTo(end()), STREAK = cheap ? 0 : 6;
  const shaft = new THREE.Mesh(arrowGeometry(), arrowMat ??= new THREE.MeshBasicMaterial({ vertexColors: true }));
  const motes = new Motes(Math.max(1, STREAK));
  const obj = new THREE.Group();
  obj.add(shaft, motes.points);
  const to = new THREE.Vector3();
  const at = (f: number, out: THREE.Vector3) => { out.lerpVectors(start, to, f); out.y += Math.sin(f * Math.PI) * d * 0.04; return out; };
  return {
    obj, dur: Math.max(0.12, d / 60),
    update(k) {
      to.copy(end());
      shaft.position.copy(at(k, v1));
      shaft.lookAt(at(Math.min(1, k + 0.04), v2));
      motes.hide(0);
      for (let i = 0; i < STREAK; i++) {
        const g = k - (i + 1) * 0.5 / Math.max(1, d);
        if (g < 0) motes.hide(i); else { at(g, v1); motes.put(i, v1.x, v1.y, v1.z, 0.16, PALE, 0.22 * (1 - i / STREAK)); }
      }
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}

const DISC = { rings: 5, around: 32 };
let discMat: THREE.ShaderMaterial | null = null;
function discMaterial() {
  discMat ??= new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 }, seed: { value: 0 }, scorch: { value: 0.5 }, glow: { value: new THREE.Color() }, core: { value: new THREE.Color() }, mark: { value: new THREE.Color() } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vUv; varying vec2 vP; void main() { vUv = uv; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float k; uniform float seed; uniform float scorch; uniform vec3 glow; uniform vec3 core; uniform vec3 mark; varying vec2 vUv; varying vec2 vP;
      float hash(float n) { return fract(sin(n * 12.9898 + seed) * 43758.5453); }
      // a ragged line round the circle that meets itself where it started
      float ragged(float a, float cells) {
        float t = a * cells, i = floor(t), f = fract(t);
        f = f * f * (3.0 - 2.0 * f);
        return mix(hash(mod(i, cells) + cells), hash(mod(i + 1.0, cells) + cells), f);
      }
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + seed) * 43758.5453); }
      float patchy(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float rho = vUv.x, a = vUv.y;
        float rag = ragged(a, 9.0) * 0.6 + ragged(a, 23.0) * 0.4;
        float n = patchy(vP * 1.1) * 0.6 + patchy(vP * 3.1) * 0.4;
        // the front races out and slows, torn into tongues; behind it the ground is lit for a moment
        float front = (1.0 - pow(1.0 - clamp(k / 0.36, 0.0, 1.0), 3.0)) * (0.88 + 0.1 * rag);
        float band = pow(smoothstep(front - 0.32, front - 0.02, rho), 2.0) * (1.0 - smoothstep(front - 0.02, front + 0.07, rho));
        band *= 0.25 + 0.75 * ragged(a, 37.0);
        float lit = (1.0 - smoothstep(front - 0.25, front, rho)) * (0.08 + 0.2 * n) * (1.0 - smoothstep(0.0, 0.5, k));
        float rim = 1.0 - smoothstep(0.88, 1.0, rho);
        vec3 light = (glow * band * 0.75 + core * band * band * band * 0.4 + glow * lit) * (1.0 - smoothstep(0.25, 0.62, k)) * rim;
        // what it leaves: a patchy blot with a torn edge that fades
        float blot = 1.0 - smoothstep(0.3 + 0.35 * rag, 0.8 + 0.2 * rag, rho);
        float m = blot * (0.4 + 0.6 * n) * scorch * smoothstep(0.08, 0.3, k) * (1.0 - smoothstep(0.55, 1.0, k)) * rim;
        gl_FragColor = vec4(mark, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 stain = gl_FragColor.rgb;
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb + stain * m, m);
      }`,
  });
  return discMat;
}

/** A disc of radius r laid on the ground: its uv is (how far out, how far round). */
export function discGeometry(x: number, z: number, r: number, ground: (x: number, z: number) => number) {
  const pos: number[] = [x, ground(x, z) + 0.08, z], uv: number[] = [0, 0], idx: number[] = [];
  for (let j = 1; j <= DISC.rings; j++) for (let i = 0; i <= DISC.around; i++) {
    const a = (i / DISC.around) * TAU, rho = j / DISC.rings, px = x + Math.cos(a) * r * rho, pz = z + Math.sin(a) * r * rho;
    pos.push(px, ground(px, pz) + 0.08, pz);
    uv.push(rho, i / DISC.around);
  }
  const row = DISC.around + 1, at = (j: number, i: number) => 1 + (j - 1) * row + i;
  for (let i = 0; i < DISC.around; i++) {
    idx.push(0, at(1, i + 1), at(1, i));
    for (let j = 1; j < DISC.rings; j++) idx.push(at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j, i), at(j + 1, i + 1), at(j + 1, i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Both boundaries stay fixed as the mist or ice draws inward. */
export function collapseFx(x: number, z: number, r: number, core: number, dur: number, ground: (x: number, z: number) => number, ice = false): SpellFx {
  const geometry = discGeometry(x, z, r, ground);
  const material = new THREE.ShaderMaterial({
    defines: ice ? { HOARFROST: 1 } : {},
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 0 }, inner: { value: core / r } },
    vertexShader: `varying vec2 polar;
      void main() {
        polar = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec2 polar;
      uniform float k, inner;
      void main() {
        float d = polar.x, a = polar.y * 6.2831853;
        float outer = smoothstep(.965, .995, d);
        float ring = 1. - smoothstep(.004, .022, abs(d - inner));
        #ifdef HOARFROST
        // Broken radial fissures with shorter forks. The ground between them stays clear.
        float sector = polar.y * 12.;
        float offset = floor(sector) * .37;
        float seam = fract(sector) - .5 + .38 * (abs(fract(d * 5. + offset) - .5) - .25)
                   + .15 * (abs(fract(d * 13. - offset) - .5) - .25);
        float fork = seam + .85 * (fract(d * 3. + offset) - .5);
        float width = .012 / max(.25, d);
        float cracks = 1. - smoothstep(width, width * 2., abs(seam));
        cracks += .52 * (1. - smoothstep(.0, width * 1.6, abs(fork)));
        cracks *= smoothstep(.0, .13, d + 1.12 * k - .95) * smoothstep(.08, .24, d);
        float frost = 1. - smoothstep(.0, inner, d);
        vec3 light = vec3(.24, .8, 1.) * (.62 * outer + .55 * ring + .62 * cracks)
                   + vec3(.68, .94, 1.) * frost * (.28 + k * k);
        #else
        float curl = a + d * 2.8 + k * 2.;
        float wisps = sin(5. * curl + 1.2 * sin(3. * a - k * 6.));
        float mist = pow(.5 + .5 * wisps, 3.) * (.55 + .45 * cos(d * 30. + k * 18. + sin(7. * a)));
        float pulse = 1. - smoothstep(.0, .09, abs(d - (1. - k)));
        float heart = 1. - smoothstep(.0, inner, d);
        vec3 violet = vec3(.52, .26, 1.);
        vec3 ice = vec3(.62, .92, 1.);
        vec3 light = violet * (.38 * outer + .45 * mist + .2 * pulse + .12 * heart)
                   + ice * (.28 * ring + .14 * outer + k * k * .62 * heart);
        #endif
        gl_FragColor = vec4(light, .55 + .4 * k);
      }`,
  });
  const obj = new THREE.Mesh(geometry, material);
  obj.renderOrder = 3;
  return {
    obj, dur,
    update(k) { material.uniforms.k.value = k; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

// One draw call. Splinters leap up from the ground even at reduced detail.
export function splintersFx(x: number, z: number, r: number, ground: (x: number, z: number) => number, seed: number, cheap: boolean): SpellFx {
  const geometry = new THREE.OctahedronGeometry(1);
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const obj = new THREE.InstancedMesh(geometry, material, cheap ? 12 : 42);
  obj.frustumCulled = false;
  const shard = new THREE.Object3D();
  const starts = Array.from({ length: obj.count }, (_, i) => {
    const a = i * 2.4 + seed, rho = Math.sqrt((i + 0.5) / obj.count);
    const dx = Math.cos(a) * rho, dz = Math.sin(a) * rho;
    const px = x + dx * r * 0.87, pz = z + dz * r * 0.87;
    obj.setColorAt(i, new THREE.Color(i % 3 ? 0x76dcff : 0xeaffff));
    return { px, pz, y: ground(px, pz), dx, dz, height: 1 + rnd(i, seed) + (1 - rho) };
  });
  return {
    obj, dur: 0.65,
    update(k) {
      material.opacity = 1 - k * k;
      starts.forEach(({ px, pz, y, dx, dz, height }, i) => {
        shard.position.set(px + dx * k, y + height * 4 * k * (1 - k), pz + dz * k);
        shard.rotation.set(dz * (0.3 + k), 0, -dx * (0.3 + k));
        shard.scale.set(0.09, height * 0.32 * (1 - k), 0.09);
        shard.updateMatrix();
        obj.setMatrixAt(i, shard.matrix);
      });
      obj.instanceMatrix.needsUpdate = true;
    },
    dispose() { obj.dispose(); geometry.dispose(); material.dispose(); },
  };
}

export const BURST = { dur: 1.6, wide: 1.08, high: 6 };

export const burstMotes = (r: number, cheap = false) => (cheap ? 12 : Math.round(Math.min(60, Math.max(24, 18 + r * 5))));

/**
 * An area spell going off at (x, z) over radius r: a front of light racing out over the ground, a
 * mark left where it was, and motes in the school's manner. Flames rise, ice flies out and falls,
 * lightning skitters, holy light climbs, spores swirl, the void draws in, and blows raise dust.
 */
export function burstFx(school: string, x: number, z: number, r: number, ground: (x: number, z: number) => number, seed = 0, cheap = false): SpellFx {
  const L = lookOf(school), T = tones(L), R = r * BURST.wide, N = burstMotes(r, cheap);
  const mat = discMaterial().clone();
  mat.uniforms.seed.value = (seed * 7.31) % 50;
  mat.uniforms.scorch.value = L.scorch;
  // dust is lit by the day, not by itself: its front is a faint one
  const lit = L.burst === 'dust' ? 0.3 : 1;
  mat.uniforms.glow.value.copy(T.glow).multiplyScalar(lit); mat.uniforms.core.value.copy(L.burst === 'implode' ? T.glow : T.core).multiplyScalar(lit); mat.uniforms.mark.value.copy(T.mark);
  const geo = discGeometry(x, z, R, ground);
  const disc = new THREE.Mesh(geo, mat);
  disc.frustumCulled = false;
  disc.renderOrder = 3;
  const motes = new Motes(N + 1);
  const obj = new THREE.Group();
  obj.add(disc, motes.points);
  const cy = ground(x, z);
  // where each mote starts: spread evenly over the disc, standing on the ground there
  const base = new Float32Array(N * 5);
  for (let i = 0; i < N; i++) {
    const a = rnd(i, seed + 1) * TAU, rho = Math.sqrt(rnd(i, seed + 2));
    const bx = x + Math.cos(a) * rho * r, bz = z + Math.sin(a) * rho * r;
    base.set([a, rho, bx, ground(bx, bz), bz], i * 5);
  }
  const glowing = GLOWS[L.burst];
  return {
    obj, dur: BURST.dur,
    update(k) {
      mat.uniforms.k.value = k;
      for (let i = 0; i < N; i++) {
        const a = base[i * 5], rho = base[i * 5 + 1], by = base[i * 5 + 3], r3 = rnd(i, seed + 3);
        let px = base[i * 5 + 2], pz = base[i * 5 + 4];
        // each waits for the front to reach it
        const t = clamp01((k - rho * 0.2) / (0.45 + 0.3 * r3));
        if (k < rho * 0.2 || t >= 1) { motes.hide(i); continue; }
        let py = by, size = 0.5, alpha = 1 - t, tone = t;
        switch (L.burst) {
          case 'flames':
            px += Math.sin(t * 9 + i) * 0.14; py = by + 0.15 + t * (1 + 2.2 * r3);
            size = (1.1 + 1.1 * r3) * (1 - t * 0.8) * Math.min(1, t * 8); tone = 0.25 + 0.75 * t; break;
          case 'shards': {
            const out = rho * r * ease(t);
            px = x + Math.cos(a) * out; pz = z + Math.sin(a) * out;
            py = cy + (by - cy) * ease(t) + 0.1 + Math.sin(t * Math.PI) * (0.5 + 1.7 * r3);
            size = (0.42 + 0.42 * r3) * (0.6 + 0.4 * Math.sin(t * 30 + i)); alpha = 1 - t * t; tone = t * 0.6; break;
          }
          case 'arcs': {
            const step = Math.floor(k * 18), ja = a + (rnd(i, seed + 10 + step) - 0.5) * 1.1, jr = rho * r * (0.8 + 0.4 * rnd(i, seed + 40 + step));
            px = x + Math.cos(ja) * jr; pz = z + Math.sin(ja) * jr; py = by + 0.12 + 0.6 * rnd(i, seed + 70 + step);
            size = rnd(i, seed + 100 + step) > 0.4 ? 0.45 + 0.45 * r3 : 0; tone = 0.3 * r3; break;
          }
          case 'rays':
            py = by + 0.1 + ease(t) * (2 + 3.6 * r3); size = (0.5 + 0.4 * r3) * (1 - t * 0.5); tone = t * 0.5; break;
          case 'spores': {
            const ja = a + k * 2.4 * (0.4 + r3), jr = rho * r * (1 - 0.15 * t);
            px = x + Math.cos(ja) * jr; pz = z + Math.sin(ja) * jr; py = by + 0.25 + t * (0.7 + 1.1 * r3);
            size = (0.4 + 0.3 * r3) * (0.7 + 0.3 * Math.sin(t * 22 + i * 2.4)); alpha = Math.sin(t * Math.PI); tone = 0.2 + 0.5 * r3; break;
          }
          case 'implode': {
            // everything is drawn to the middle, then thrown up out of it
            const inw = ease(clamp01(k / 0.4)), outw = ease(clamp01((k - 0.4) / 0.6));
            const ja = a + inw * 2.6, jr = R * (1.1 * (1 - inw) * (0.5 + 0.5 * rho) + outw * 0.45 * rho);
            px = x + Math.cos(ja) * jr; pz = z + Math.sin(ja) * jr; py = cy + 0.3 + r3 * 1.3 * (1 - inw) + outw * (0.5 + 2.2 * r3);
            size = 0.45 + 0.4 * r3; alpha = k < 0.4 ? Math.min(1, k * 12) : 1 - outw; tone = 0.4 + 0.6 * outw; break;
          }
          default:
            px = x + Math.cos(a) * rho * r * (0.6 + 0.5 * ease(t)); pz = z + Math.sin(a) * rho * r * (0.6 + 0.5 * ease(t));
            py = by + 0.2 + t * 0.7; size = (0.7 + 0.8 * r3) * (0.5 + t); alpha = 0.5 * Math.sin(t * Math.PI); tone = 1;
        }
        motes.put(i, px, py, pz, size, cool(T, tone), alpha, glowing);
      }
      // the flash at the heart of it
      const f = clamp01(k / 0.28);
      motes.put(N, x, cy + 0.7, z, Math.min(7, R * 1.2) * (0.6 + 0.4 * f), L.burst === 'implode' ? T.glow : T.core, (1 - f) ** 2 * (glowing ? 0.6 : 0.3), glowing ? 1 : 0);
      motes.flush();
    },
    dispose() { geo.dispose(); mat.dispose(); motes.dispose(); },
  };
}

let ringGeo: THREE.BufferGeometry | null = null;
export function ringGeometry() {
  if (!ringGeo) { ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2); ringGeo.userData.shared = true; }
  return ringGeo;
}
export const ringMaterial = (colour: string) => new THREE.ShaderMaterial({
  uniforms: { tint: { value: new THREE.Color(colour) }, fade: { value: 1 } },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying float vR; void main() { vR = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // soft at both edges, so the ring is a band of light and not a cut-out
  fragmentShader: `uniform vec3 tint; uniform float fade; varying float vR;
    void main() { float a = sin(clamp((vR - 0.8) / 0.2, 0.0, 1.0) * 3.14159); gl_FragColor = vec4(tint * 1.4, a * a * fade);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

type Ground = (x: number, z: number) => number;
const UP = new THREE.Vector3(0, 1, 0), slope = new THREE.Vector3();
/** Lays a flat ring on the slope it stands on. */
function lie(ring: THREE.Object3D, p: THREE.Vector3, reach: number, ground?: Ground) {
  if (!ground) return;
  slope.set(ground(p.x - reach, p.z) - ground(p.x + reach, p.z), 2 * reach, ground(p.x, p.z - reach) - ground(p.x, p.z + reach)).normalize();
  ring.quaternion.setFromUnitVectors(UP, slope);
}

export const TWINKLE = { dur: 1.1, motes: 16, wide: 0.85 };

/** A blessing settling on someone: a ring opening at their feet and twinkles winding up round them. */
export function twinkleFx(colour: string, feet: () => THREE.Vector3, height: number, seed = 0, ground?: Ground): SpellFx {
  const tint = new THREE.Color(colour), mat = ringMaterial(colour);
  const ring = new THREE.Mesh(ringGeometry(), mat), motes = new Motes(TWINKLE.motes);
  ring.frustumCulled = false;
  const obj = new THREE.Group();
  obj.add(ring, motes.points);
  return {
    obj, dur: TWINKLE.dur,
    update(k) {
      const p = feet();
      ring.position.set(p.x, p.y + 0.07, p.z);
      lie(ring, p, 1, ground);
      ring.scale.setScalar(0.35 + ease(k) * 0.95);
      mat.uniforms.fade.value = (1 - k) ** 1.5 * 0.8;
      for (let i = 0; i < TWINKLE.motes; i++) {
        const a = rnd(i, seed + 1) * TAU + k * 4, rad = (0.3 + (TWINKLE.wide - 0.3) * rnd(i, seed + 2)) * (1 - 0.3 * k);
        const blink = 0.5 + 0.5 * Math.sin(k * 26 + i * 2.4);
        motes.put(i, p.x + Math.cos(a) * rad, p.y + rnd(i, seed + 3) * height * 0.9 + k * 1.4, p.z + Math.sin(a) * rad,
          0.16 + 0.2 * blink, c1.copy(tint).lerp(WHITE, 0.45 * blink), Math.sin(k * Math.PI) ** 0.6);
      }
      motes.flush();
    },
    dispose() { mat.dispose(); motes.dispose(); },
  };
}

export const PILLAR = { dur: 2.6, high: 16, wide: 1.1, ring: 7, motes: 36 };
let pillarGeo: THREE.BufferGeometry | null = null;

/** A new level: a column of light that shoots up and thins, a ring racing out over the ground, and motes climbing it. */
export function pillarFx(colour: string, feet: () => THREE.Vector3, seed = 0, ground?: Ground): SpellFx {
  const tint = new THREE.Color(colour);
  if (!pillarGeo) { pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0); pillarGeo.userData.shared = true; }
  const colMat = new THREE.ShaderMaterial({
    uniforms: { tint: { value: tint }, k: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float k; varying vec2 vUv;
      void main() {
        float h = vUv.y, a = vUv.x * 6.2832;
        // streaks of brighter light run up it
        float streak = 0.55 + 0.45 * sin(a * 7.0 + sin(a * 3.0 + h * 5.0 - k * 9.0) * 1.6) * sin(a * 2.0 - h * 3.0 + k * 4.0);
        float shot = smoothstep(h - 0.3, h, k * 3.2);
        float body = pow(1.0 - h, 1.5) * smoothstep(0.0, 0.02, h);
        float live = smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.4, 1.0, k));
        gl_FragColor = vec4(tint * (0.9 + 0.5 * (1.0 - h)), body * streak * shot * live * 0.6);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const column = new THREE.Mesh(pillarGeo, colMat), ringMat = ringMaterial(colour), ring = new THREE.Mesh(ringGeometry(), ringMat), motes = new Motes(PILLAR.motes + 1);
  column.frustumCulled = ring.frustumCulled = false;
  const obj = new THREE.Group();
  obj.add(column, ring, motes.points);
  return {
    obj, dur: PILLAR.dur,
    update(k) {
      const p = feet();
      colMat.uniforms.k.value = k;
      column.position.set(p.x, p.y, p.z);
      column.scale.set(PILLAR.wide * (0.8 + 0.5 * k), PILLAR.high, PILLAR.wide * (0.8 + 0.5 * k));
      const out = clamp01(k / 0.45);
      ring.position.set(p.x, p.y + 0.22, p.z);
      lie(ring, p, 3, ground);
      ring.scale.setScalar(0.5 + ease(out) * (PILLAR.ring - 0.5));
      ringMat.uniforms.fade.value = (1 - out) ** 1.5;
      for (let i = 0; i < PILLAR.motes; i++) {
        const t = clamp01((k - rnd(i, seed + 1) * 0.35) / 0.65);
        if (t <= 0 || t >= 1) { motes.hide(i); continue; }
        const a = rnd(i, seed + 2) * TAU + k * 3, rad = 0.35 + 1.1 * rnd(i, seed + 3) * (1 - 0.4 * t);
        const blink = 0.5 + 0.5 * Math.sin(k * 30 + i * 1.9);
        motes.put(i, p.x + Math.cos(a) * rad, p.y + 0.2 + ease(t) * (3 + 9 * rnd(i, seed + 4)), p.z + Math.sin(a) * rad,
          0.2 + 0.22 * blink, c1.copy(tint).lerp(WHITE, 0.5 * blink), Math.sin(t * Math.PI));
      }
      const f = clamp01(k / 0.2);
      motes.put(PILLAR.motes, p.x, p.y + 1.2, p.z, 3 + 3 * f, c1.copy(tint).lerp(WHITE, 0.6), (1 - f) ** 2 * 0.9);
      motes.flush();
    },
    dispose() { colMat.dispose(); ringMat.dispose(); motes.dispose(); },
  };
}

export const GATHER = { motes: 12, from: 0.85 };

/** While a spell is being cast: motes of its colour drawn in to the hand that holds it. */
export function gatherFx(colour: string, hand: () => THREE.Vector3 | null, castDur: number, seed = 0): SpellFx {
  const tint = new THREE.Color(colour), motes = new Motes(GATHER.motes);
  return {
    obj: motes.points, dur: Math.max(0.2, castDur),
    update(k) {
      const h = hand(), time = k * castDur;
      for (let i = 0; i < GATHER.motes; i++) {
        if (!h) { motes.hide(i); continue; }
        const lap = time * 1.15 + rnd(i, seed + 1), p = lap - Math.floor(lap);
        ball(i + Math.floor(lap) * 13, seed, v2);
        const far = (1 - p) ** 1.5 * GATHER.from;
        motes.put(i, h.x + v2.x * far, h.y + v2.y * far * 0.8 + far * 0.25, h.z + v2.z * far, 0.07 + 0.13 * p, c1.copy(tint).lerp(WHITE, 0.5 * p), p * Math.min(1, time * 4) * 0.9);
      }
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}

const VIOLET = new THREE.Color('#ac6dff');
const DAWN = new THREE.Color('#ffe69b');

/** A small, camera-facing ripple on the struck body, or a four-point flash at its centre. */
export function distortionFx(kind: 'mark' | 'collapse', centre: THREE.Vector3, view: THREE.Quaternion, radius: number, reduced: boolean): SpellFx {
  const light = kind === 'collapse';
  const n = light ? 24 : 40;
  const motes = new Motes(n + 1);
  const obj = motes.points;
  obj.position.copy(centre);
  obj.quaternion.copy(view);
  obj.translateZ(radius + 0.08);
  return {
    obj, dur: light ? 0.32 : 0.8,
    update(k) {
      const fade = (1 - k) * (reduced ? 0.42 : 1);
      const phase = reduced ? 0.35 : k;
      if (light) {
        motes.put(0, 0, 0, 0, 1.65 - phase, DAWN, fade);
        for (let i = 0; i < n; i++) {
          const a = (i % 4) * Math.PI / 2;
          const f = (Math.floor(i / 4) + 1) / 6, r = f * (0.92 - 0.65 * phase);
          motes.put(i + 1, Math.cos(a) * r, Math.sin(a) * r, 0, 0.35 - 0.2 * f, WHITE, fade * (1 - f * 0.6));
        }
      } else {
        const r = (radius + 0.48) * (1 - phase * 0.93);
        motes.put(0, 0, 0, 0, 0.65, VIOLET, fade * 0.3);
        for (let i = 0; i < n; i++) {
          const a = TAU * i / n;
          motes.put(i + 1, Math.cos(a) * r, Math.sin(a) * r, 0, r * 0.32, VIOLET, fade * 0.65, 0.48);
        }
      }
      motes.flush();
    },
    dispose: () => motes.dispose(),
  };
}
