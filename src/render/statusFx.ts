import * as THREE from 'three';
import { ABILITIES } from '../game/data';
import type { Effect } from '../game/types';
import { Motes, lookOf, rnd } from './spellFx';

// What a spell leaves on its victim, drawn on the victim: a ward's bubble, stars round a stunned
// head, embers or drips off anyone burning or bleeding, and a ring dragging at slowed feet.
// Three draws in all, however many are marked.

export type StatusKind = 'ward' | 'stun' | 'dot' | 'snare';

/** Someone standing where the scene draws them. */
export interface StatusBody {
  id: number;
  x: number; y: number; z: number;
  radius: number;
  height: number;
  effects: readonly Effect[];
}

export interface StatusMark {
  id: number;
  x: number; y: number; z: number;
  radius: number;
  height: number;
  kind: StatusKind;
  color: string;
  /** 1 adds light, 0 covers what is behind it */
  glow: number;
  /** dot only: drips fall, embers and wisps rise */
  falls: boolean;
  /** 0..1: in over the first moments, out over the last */
  fade: number;
  /** ward only: how much it will still soak */
  value: number;
}

const KINDS: Partial<Record<Effect['type'], StatusKind>> = { absorb: 'ward', stun: 'stun', dot: 'dot', snare: 'snare' };
export const STATUS = { max: 24, reach: 60, fadeIn: 0.25, fadeOut: 0.35, flash: 0.22 };

const STUN_GOLD = '#ffd75a', BLOOD = '#c8141c', MUD = '#6e4c2a';
const DOTS: Record<string, { color: string; glow: number; falls: boolean }> = {
  fire: { color: '#ff7a1a', glow: 0.8, falls: false },
  holy: { color: '#ffe9a0', glow: 1, falls: false },
  energy: { color: '#c9a0ff', glow: 1, falls: false },
  cold: { color: '#bfe6ff', glow: 0.8, falls: false },
  void: { color: '#4a2f78', glow: 0.25, falls: false },
  nature: { color: '#5fc81e', glow: 0.25, falls: true },
  melee: { color: BLOOD, glow: 0.1, falls: true },
  ranged: { color: BLOOD, glow: 0.1, falls: true },
};
const SNARES: Record<string, { color: string; glow: number }> = {
  cold: { color: '#6fbfff', glow: 0.4 },
  nature: { color: '#6f9a2c', glow: 0.2 },
  void: { color: '#7a4fc4', glow: 0.4 },
  melee: { color: MUD, glow: 0 },
  ranged: { color: MUD, glow: 0 },
};

/** How one effect is drawn, from the school of the spell that left it; white when nobody knows which. */
export function statusLook(f: Effect): { kind: StatusKind; color: string; glow: number; falls: boolean } | null {
  const kind = KINDS[f.type];
  if (!kind) return null;
  const school = f.ab ? ABILITIES[f.ab]?.school : undefined;
  if (kind === 'stun') return { kind, color: STUN_GOLD, glow: 1, falls: false };
  if (!school) return { kind, color: '#ffffff', glow: kind === 'snare' ? 0.5 : 0.9, falls: false };
  if (kind === 'ward') return { kind, color: lookOf(school).glow, glow: 0.5, falls: false };
  if (kind === 'dot') return { kind, ...(DOTS[school] ?? { color: '#ffffff', glow: 0.9, falls: false }) };
  return { kind, falls: false, ...(SNARES[school] ?? { color: '#ffffff', glow: 0.5 }) };
}

/** The marks to draw: one of each kind for each of the nearest `max` bodies that carry any. */
export function planStatus(bodies: readonly StatusBody[], heroX: number, heroZ: number, now: number, max = STATUS.max, reach = STATUS.reach): StatusMark[] {
  const near: { b: StatusBody; d2: number }[] = [];
  for (const b of bodies) {
    const d2 = (b.x - heroX) ** 2 + (b.z - heroZ) ** 2;
    if (d2 <= reach * reach && b.effects.some(f => KINDS[f.type])) near.push({ b, d2 });
  }
  near.sort((p, q) => p.d2 - q.d2 || p.b.id - q.b.id);
  const marks: StatusMark[] = [];
  for (const { b } of near.slice(0, Math.max(0, max))) {
    const drawn = new Set<StatusKind>();
    for (const f of b.effects) {
      const look = statusLook(f);
      if (!look || drawn.has(look.kind)) continue;
      drawn.add(look.kind);
      const fade = Math.max(0, Math.min(1, (now - f.start) / STATUS.fadeIn, (f.until - now) / STATUS.fadeOut));
      marks.push({ id: b.id, x: b.x, y: b.y, z: b.z, radius: b.radius, height: b.height, ...look, fade, value: f.value });
    }
  }
  return marks;
}

type Ground = (x: number, z: number) => number;
const TAU = Math.PI * 2;
const STARS = 3, STAR_MOTES = STARS * 2, DOT_MOTES = 8;

const ONE_DRAW = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

function bubbleMaterial(time: { value: number }) {
  return new THREE.ShaderMaterial({
    ...ONE_DRAW,
    uniforms: { time },
    vertexShader: `attribute vec3 at; attribute vec3 shape; attribute vec4 tint; attribute vec2 lit;
      varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec4 vTint; varying vec2 vLit;
      void main() {
        vec4 mv = viewMatrix * vec4(position * shape + at, 1.0);
        // a unit ball: its normal is its position, squashed the other way from the ball
        vN = mat3(viewMatrix) * (position / shape);
        vV = -mv.xyz; vP = position; vTint = tint; vLit = lit;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec4 vTint; varying vec2 vLit;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
        // a slow shimmer: bands drifting up the shell
        float band = 0.5 + 0.5 * sin(vP.y * 7.0 + atan(vP.z, vP.x) * 2.0 - time * 1.5);
        float a = (rim * (0.42 + 0.28 * band) + 0.02 * band + vLit.y * (0.16 + 0.5 * rim)) * vTint.a;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vTint.rgb * (1.0 + 0.6 * vLit.y) + vLit.y * rim * 0.3, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLit.x));
      }`,
  });
}

function dragMaterial(time: { value: number }) {
  return new THREE.ShaderMaterial({
    ...ONE_DRAW,
    uniforms: { time },
    vertexShader: `attribute vec3 at; attribute vec4 lay; attribute vec4 tint; attribute vec2 lit;
      varying vec2 vUv; varying vec4 vTint; varying vec2 vLit;
      void main() {
        // laid on the slope: lay.xyz is the ground's normal, lay.w how far across
        vec3 n = normalize(lay.xyz), t = normalize(cross(n, vec3(0.0, 0.0, 1.0))), b = cross(t, n);
        vec3 p = at + (t * position.x + b * position.z) * lay.w;
        vUv = position.xz; vTint = tint; vLit = lit;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float time; varying vec2 vUv; varying vec4 vTint; varying vec2 vLit;
      void main() {
        float r = length(vUv), ang = atan(vUv.y, vUv.x);
        float a = 0.0;
        // two broken rings closing on the feet, one behind the other
        for (int i = 0; i < 2; i++) {
          float ph = fract(time * 0.55 + float(i) * 0.5 + vLit.y);
          float at = mix(0.92, 0.34, ph);
          float links = 0.45 + 0.55 * smoothstep(-0.2, 0.2, sin(ang * 7.0 + float(i) * 1.7 + time * 0.7));
          a += (1.0 - smoothstep(0.0, 0.1, abs(r - at))) * sin(ph * 3.14159) * links;
        }
        // and the patch they drag through
        a = a * 0.9 + 0.3 * (1.0 - smoothstep(0.25, 0.85, r));
        a *= vTint.a * (1.0 - smoothstep(0.9, 1.0, r));
        if (a < 0.004) discard;
        gl_FragColor = vec4(vTint.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLit.x));
      }`,
  });
}

function instanced(base: THREE.BufferGeometry, max: number, attrs: Record<string, number>) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  const arrays: Record<string, Float32Array> = {};
  for (const [name, size] of Object.entries(attrs)) {
    arrays[name] = new Float32Array(max * size);
    g.setAttribute(name, new THREE.InstancedBufferAttribute(arrays[name], size).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = 0;
  return { g, arrays };
}

const tint = new THREE.Color();

export class StatusFx {
  readonly group = new THREE.Group();
  private time = { value: 0 };
  private bubbles: THREE.Mesh;
  private rings: THREE.Mesh;
  private ball: ReturnType<typeof instanced>;
  private drag: ReturnType<typeof instanced>;
  private motes: Motes;
  private lastMotes = 0;
  /** what each ward had left to soak last frame, and when it last took a blow */
  private wards = new Map<number, { value: number; hit: number }>();

  constructor(private ground?: Ground, private max = STATUS.max) {
    const sphere = new THREE.IcosahedronGeometry(1, 5), flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.ball = instanced(sphere, max, { at: 3, shape: 3, tint: 4, lit: 2 });
    this.drag = instanced(flat, max, { at: 3, lay: 4, tint: 4, lit: 2 });
    sphere.dispose(); flat.dispose();
    this.bubbles = new THREE.Mesh(this.ball.g, bubbleMaterial(this.time));
    this.rings = new THREE.Mesh(this.drag.g, dragMaterial(this.time));
    // two kinds of mote (stars, and embers or drips) for each body at most
    this.motes = new Motes(max * (STAR_MOTES + DOT_MOTES));
    for (const m of [this.bubbles, this.rings]) { m.frustumCulled = false; m.renderOrder = 4; }
    this.rings.renderOrder = 3;
    this.group.add(this.rings, this.bubbles, this.motes.points);
  }

  /** How many separate draws the marks cost. */
  get draws() { return this.group.children.length; }

  update(plan: readonly StatusMark[], dt: number) {
    const t = this.time.value += dt;
    let balls = 0, rings = 0, motes = 0;
    const warded = new Set<number>();
    for (const m of plan) {
      tint.set(m.color);
      const salt = m.id * 0.618;
      if (m.kind === 'ward' && balls < this.max) {
        warded.add(m.id);
        let w = this.wards.get(m.id);
        if (!w) this.wards.set(m.id, w = { value: m.value, hit: -9 });
        if (m.value < w.value) w.hit = t;
        w.value = m.value;
        const flash = Math.max(0, 1 - (t - w.hit) / STATUS.flash);
        const wide = Math.max(0.6, m.radius * 1.6), tall = m.height * 0.6;
        const a = this.ball.arrays, i = balls++;
        a.at.set([m.x, m.y + m.height * 0.52, m.z], i * 3);
        a.shape.set([wide, tall, wide], i * 3);
        a.tint.set([tint.r, tint.g, tint.b, m.fade], i * 4);
        a.lit.set([m.glow, flash], i * 2);
      } else if (m.kind === 'snare' && rings < this.max) {
        const reach = Math.max(0.75, m.radius * 1.9), g = this.ground;
        const a = this.drag.arrays, i = rings++;
        const y = g ? Math.max(m.y, g(m.x, m.z)) : m.y;
        a.at.set([m.x, y + 0.1, m.z], i * 3);
        if (g) a.lay.set([g(m.x - reach, m.z) - g(m.x + reach, m.z), 2 * reach, g(m.x, m.z - reach) - g(m.x, m.z + reach), reach], i * 4);
        else a.lay.set([0, 1, 0, reach], i * 4);
        a.tint.set([tint.r, tint.g, tint.b, m.fade], i * 4);
        a.lit.set([m.glow, rnd(1, salt)], i * 2);
      } else if (m.kind === 'stun' && motes + STAR_MOTES <= this.motes.n) {
        // three stars wheeling above the head, each trailing a fainter one
        const round = Math.max(0.36, m.radius * 0.9), top = m.y + m.height + 0.06;
        for (let k = 0; k < STARS; k++) {
          const turn = t * 3.6 + k * TAU / STARS + salt;
          for (let tail = 0; tail < 2; tail++) {
            const ang = turn - tail * 0.42;
            const bob = Math.sin(ang * 2 + salt) * 0.05;
            const size = tail ? 0.17 : 0.3 * (0.85 + 0.15 * Math.sin(t * 11 + k * 2.1));
            this.motes.put(motes++, m.x + Math.cos(ang) * round, top + bob, m.z + Math.sin(ang) * round, size, tint, m.fade * (tail ? 0.45 : 1), m.glow);
          }
        }
      } else if (m.kind === 'dot' && motes + DOT_MOTES <= this.motes.n) {
        for (let k = 0; k < DOT_MOTES; k++) {
          const ph = (t * (m.falls ? 0.8 : 0.65) + rnd(k, salt)) % 1;
          const ang = rnd(k, salt + 3) * TAU + (m.falls ? 0 : t * 0.5), out = Math.max(0.3, m.radius) * (0.5 + 0.4 * rnd(k, salt + 7));
          let y: number, size: number, a: number;
          if (m.falls) {
            // a drip gathers, then falls
            y = m.y + m.height * (0.4 + 0.4 * rnd(k, salt + 11)) - ph * ph * m.height * 0.45;
            size = 0.19 + 0.06 * rnd(k, salt + 5);
            a = Math.min(1, ph * 6) * (1 - ph ** 4);
          } else {
            y = m.y + m.height * (0.2 + 0.95 * ph);
            size = (0.4 - 0.22 * ph) * (0.8 + 0.4 * rnd(k, salt + 5));
            a = Math.sin(Math.PI * ph) ** 0.7;
          }
          const sway = m.falls ? 1 : 1 + 0.25 * ph;
          this.motes.put(motes++, m.x + Math.cos(ang) * out * sway, y, m.z + Math.sin(ang) * out * sway, size, tint, a * m.fade, m.glow);
        }
      }
    }
    for (const id of this.wards.keys()) if (!warded.has(id)) this.wards.delete(id);
    for (let i = motes; i < this.lastMotes; i++) this.motes.hide(i);
    this.lastMotes = motes;
    this.motes.flush();
    this.motes.points.visible = motes > 0;
    this.sync(this.bubbles, this.ball, balls);
    this.sync(this.rings, this.drag, rings);
    return { balls, rings, motes };
  }

  private sync(mesh: THREE.Mesh, set: ReturnType<typeof instanced>, count: number) {
    set.g.instanceCount = count;
    mesh.visible = count > 0;
    if (count) for (const name of Object.keys(set.arrays)) (set.g.getAttribute(name) as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  dispose() {
    for (const m of [this.bubbles, this.rings]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.motes.dispose();
  }
}
