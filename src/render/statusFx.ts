import * as THREE from 'three';
import { ABILITIES, type AbilityDef } from '../game/data';
import type { Effect } from '../game/types';
import { Motes, lookOf, rnd } from './spellFx';

// What a spell leaves on its victim, drawn on the victim: a ward's bubble, stars round a stunned
// head, embers or drips off anyone burning or bleeding, a ring dragging at slowed feet, a ring
// pinned at rooted ones, heat off a raging fighter, streaks behind a hasted one and grey motes
// at a silenced throat. One draw for each shape, however many are marked.

export type StatusKind = 'ward' | 'stun' | 'dot' | 'snare' | 'root' | 'silence' | 'rage' | 'haste';

/** Someone standing where the scene draws them. */
export interface StatusBody {
  id: number;
  x: number; y: number; z: number;
  radius: number;
  height: number;
  effects: readonly Effect[];
  /** moving or swinging: haste only shows then */
  moving?: boolean;
  /** which way it faces, for the streaks haste leaves behind */
  facing?: number;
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
  /** haste only: which way the body faces */
  facing: number;
}

const KINDS: Partial<Record<Effect['type'], StatusKind>> = { absorb: 'ward', stun: 'stun', dot: 'dot', snare: 'snare', root: 'root', silence: 'silence', buff: 'rage' };
/** `most`: marks on any one body, the first of `RANK` it carries */
export const STATUS = { max: 24, reach: 60, fadeIn: 0.25, fadeOut: 0.35, flash: 0.22, most: 3 };
/** Which marks a body under many effects shows first: what most changes what to do about it. */
export const RANK: readonly StatusKind[] = ['root', 'silence', 'stun', 'rage', 'ward', 'snare', 'dot', 'haste'];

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

const RAGE = '#ff2a12', HASTE = '#e6f3ff', SILENCE = '#c3c1d6';
/** a pinning arrow's ring: pale brown, as the shaft and fletching */
const PINNED = '#c9a27a';

let buffNames: Map<string, AbilityDef> | undefined;
/** Which spell left a buff of this name. */
function byBuffName() {
  if (!buffNames) {
    buffNames = new Map();
    for (const ab of Object.values(ABILITIES)) for (const f of ab.effects ?? []) if (f.type === 'buff' && f.name && !buffNames.has(f.name)) buffNames.set(f.name, ab);
  }
  return buffNames;
}

/**
 * A buff worth showing: a fighter's own damage buff (Berserk, Arcane Surge) shows as rage, and any
 * quickening but a travel song as haste. A realm-mate's blessing or song, shared by a crowd, shows nothing.
 */
function buffKind(f: Effect): StatusKind | null {
  if (f.value <= 0) return null;
  if (f.stat === 'berserk') return 'rage';
  if (f.stat === 'dmg') {
    // a buff cast on oneself or one's allies carries its name, not always the spell's
    const ab = f.ab ? ABILITIES[f.ab] : byBuffName().get(f.name);
    return ab && ab.target === 'self' && !ab.song ? 'rage' : null;
  }
  if ((f.stat === 'haste' || f.stat === 'speed') && !f.travel) return 'haste';
  return null;
}

/** How one effect is drawn, from the school of the spell that left it; white when nobody knows which. */
export function statusLook(f: Effect): { kind: StatusKind; color: string; glow: number; falls: boolean } | null {
  const kind = f.type === 'buff' ? buffKind(f) : KINDS[f.type];
  if (!kind) return null;
  if (kind === 'rage') return { kind, color: RAGE, glow: 0.35, falls: false };
  if (kind === 'haste') return { kind, color: HASTE, glow: 0.7, falls: false };
  if (kind === 'silence') return { kind, color: SILENCE, glow: 0.3, falls: false };
  // Entangle's vines say it already
  if (kind === 'root' && f.ab === 'entangle') return null;
  const school = f.ab ? ABILITIES[f.ab]?.school : undefined;
  if (kind === 'root') {
    if (!school) return { kind, color: '#ffffff', glow: 0.6, falls: false };
    if (school === 'ranged' || school === 'melee') return { kind, color: PINNED, glow: 0.2, falls: false };
    return { kind, color: lookOf(school).ember, glow: 0.55, falls: false };
  }
  if (kind === 'stun') return { kind, color: STUN_GOLD, glow: 1, falls: false };
  if (!school) return { kind, color: '#ffffff', glow: kind === 'snare' ? 0.5 : 0.9, falls: false };
  if (kind === 'ward' && f.ab === 'song_of_the_hearth') return { kind, color: '#ffc36c', glow: 0.6, falls: false };
  if (kind === 'ward') return { kind, color: lookOf(school).glow, glow: 0.5, falls: false };
  if (kind === 'dot') return { kind, ...(DOTS[school] ?? { color: '#ffffff', glow: 0.9, falls: false }) };
  return { kind, falls: false, ...(SNARES[school] ?? { color: '#ffffff', glow: 0.5 }) };
}

/** The marks to draw: one of each kind for each of the nearest `max` bodies that carry any. */
export function planStatus(bodies: readonly StatusBody[], heroX: number, heroZ: number, now: number, max = STATUS.max, reach = STATUS.reach): StatusMark[] {
  const near: { b: StatusBody; d2: number }[] = [];
  for (const b of bodies) {
    const d2 = (b.x - heroX) ** 2 + (b.z - heroZ) ** 2;
    if (d2 <= reach * reach && b.effects.some(f => KINDS[f.type] && statusLook(f))) near.push({ b, d2 });
  }
  near.sort((p, q) => p.d2 - q.d2 || p.b.id - q.b.id);
  const marks: StatusMark[] = [];
  for (const { b } of near.slice(0, Math.max(0, max))) {
    // the first effect of each kind, then the most telling few kinds
    const first = new Map<StatusKind, { f: Effect; look: NonNullable<ReturnType<typeof statusLook>> }>();
    for (const f of b.effects) {
      const look = statusLook(f);
      if (!look || first.has(look.kind)) continue;
      // haste shows only on the move
      if (look.kind === 'haste' && b.moving === false) continue;
      first.set(look.kind, { f, look });
    }
    const kinds = [...first.keys()].sort((p, q) => RANK.indexOf(p) - RANK.indexOf(q)).slice(0, STATUS.most);
    for (const kind of kinds) {
      const { f, look } = first.get(kind)!;
      const fade = Math.max(0, Math.min(1, (now - f.start) / STATUS.fadeIn, (f.until - now) / STATUS.fadeOut));
      marks.push({ id: b.id, x: b.x, y: b.y, z: b.z, radius: b.radius, height: b.height, ...look, fade, value: f.value, facing: b.facing ?? 0 });
    }
  }
  return marks;
}

type Ground = (x: number, z: number) => number;
const TAU = Math.PI * 2;
const STARS = 3, STAR_MOTES = STARS * 2, DOT_MOTES = 8;
/** haste: three streaks of five, trailing; silence: a slow ring of grey at the throat */
const STREAKS = 3, STREAK_LEN = 5, HASTE_MOTES = STREAKS * STREAK_LEN, HUSH_MOTES = 8;
/** the motes the hungriest three marks on one body can take: stars, embers and streaks */
const BODY_MOTES = STAR_MOTES + DOT_MOTES + HASTE_MOTES;

const ONE_DRAW = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

function bubbleMaterial(time: { value: number }) {
  return new THREE.ShaderMaterial({
    ...ONE_DRAW,
    uniforms: { time },
    vertexShader: `attribute vec3 at; attribute vec3 shape; attribute vec4 tint; attribute vec3 lit;
      varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec4 vTint; varying vec3 vLit;
      void main() {
        vec4 mv = viewMatrix * vec4(position * shape + at, 1.0);
        // a unit ball: its normal is its position, squashed the other way from the ball
        vN = mat3(viewMatrix) * (position / shape);
        vV = -mv.xyz; vP = position; vTint = tint; vLit = lit;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec4 vTint; varying vec3 vLit;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float ang = atan(vP.z, vP.x);
        float a;
        vec3 col;
        if (vLit.z > 0.5) {
          // rage: heat licking up off the shoulders, tongues racing up the shell's edge
          float rim = pow(1.0 - facing, 1.6);
          float lick = 0.5 + 0.5 * sin(ang * 5.0 + vP.y * 3.0 - time * 2.3 + vLit.y * 6.0);
          float rise = 0.5 + 0.5 * sin(vP.y * 10.0 - time * 7.0 + sin(ang * 3.0 + time) * 1.5);
          float band = smoothstep(-0.35, 0.3, vP.y) * (1.0 - smoothstep(0.55, 0.98, vP.y));
          a = rim * band * (0.35 + 1.1 * lick * rise) * vTint.a;
          a = min(a, 0.85);
          col = mix(vTint.rgb * 0.75, vec3(0.9, 0.16, 0.02), 0.6 * smoothstep(0.2, 0.9, vP.y) * rise);
        } else {
          float rim = pow(1.0 - facing, 2.5);
          // a slow shimmer: bands drifting up the shell
          float band = 0.5 + 0.5 * sin(vP.y * 7.0 + ang * 2.0 - time * 1.5);
          a = (rim * (0.42 + 0.28 * band) + 0.02 * band + vLit.y * (0.16 + 0.5 * rim)) * vTint.a;
          col = vTint.rgb * (1.0 + 0.6 * vLit.y) + vLit.y * rim * 0.3;
        }
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, 1.0);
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
    vertexShader: `attribute vec3 at; attribute vec4 lay; attribute vec4 tint; attribute vec3 lit;
      varying vec2 vUv; varying vec4 vTint; varying vec3 vLit;
      void main() {
        // laid on the slope: lay.xyz is the ground's normal, lay.w how far across
        vec3 n = normalize(lay.xyz), t = normalize(cross(n, vec3(0.0, 0.0, 1.0))), b = cross(t, n);
        vec3 p = at + (t * position.x + b * position.z) * lay.w;
        vUv = position.xz; vTint = tint; vLit = lit;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float time; varying vec2 vUv; varying vec4 vTint; varying vec3 vLit;
      void main() {
        float r = length(vUv), ang = atan(vUv.y, vUv.x);
        float a = 0.0;
        if (vLit.z > 0.5) {
          // rooted: one still ring, pinned by four spikes driven in toward the feet
          float beat = 0.78 + 0.22 * sin(time * 3.2 + vLit.y * 6.0);
          a = (1.0 - smoothstep(0.035, 0.085, abs(r - 0.74))) * beat;
          float q = ang + vLit.y * 6.2832 + 0.7854;
          float off = abs(mod(q, 1.5708) - 0.7854) * r;
          float wide = 0.13 * smoothstep(0.3, 0.74, r);
          a += (1.0 - smoothstep(wide * 0.55, wide, off)) * step(0.3, r) * (1.0 - step(0.76, r)) * beat;
          a = min(a, 1.0) + 0.18 * (1.0 - smoothstep(0.2, 0.7, r));
          a = min(a, 0.9);
        } else {
          // two broken rings closing on the feet, one behind the other
          for (int i = 0; i < 2; i++) {
            float ph = fract(time * 0.55 + float(i) * 0.5 + vLit.y);
            float at = mix(0.92, 0.34, ph);
            float links = 0.45 + 0.55 * smoothstep(-0.2, 0.2, sin(ang * 7.0 + float(i) * 1.7 + time * 0.7));
            a += (1.0 - smoothstep(0.0, 0.1, abs(r - at))) * sin(ph * 3.14159) * links;
          }
          // and the patch they drag through
          a = a * 0.9 + 0.3 * (1.0 - smoothstep(0.25, 0.85, r));
        }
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
    // two shells (a ward and a rage) and two floor rings (a snare and a root) at most, for each body
    this.ball = instanced(sphere, max * 2, { at: 3, shape: 3, tint: 4, lit: 3 });
    this.drag = instanced(flat, max * 2, { at: 3, lay: 4, tint: 4, lit: 3 });
    sphere.dispose(); flat.dispose();
    this.bubbles = new THREE.Mesh(this.ball.g, bubbleMaterial(this.time));
    this.rings = new THREE.Mesh(this.drag.g, dragMaterial(this.time));
    this.motes = new Motes(max * BODY_MOTES);
    for (const m of [this.bubbles, this.rings]) { m.frustumCulled = false; m.renderOrder = 4; }
    this.rings.renderOrder = 3;
    this.group.add(this.rings, this.bubbles, this.motes.points);
  }

  /** How many separate draws the marks cost. */
  get draws() { return this.group.children.length; }

  update(plan: readonly StatusMark[], dt: number) {
    const t = this.time.value += dt;
    let balls = 0, rings = 0, motes = 0;
    const warded = new Set<number>(), shells = this.max * 2;
    for (const m of plan) {
      tint.set(m.color);
      const salt = m.id * 0.618;
      if (m.kind === 'ward' && balls < shells) {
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
        a.lit.set([m.glow, flash, 0], i * 3);
      } else if (m.kind === 'rage' && balls < shells) {
        // a tall shell hugging the body, heat licking up its edge
        const wide = Math.max(0.5, m.radius * 1.25), tall = m.height * 0.62;
        const a = this.ball.arrays, i = balls++;
        a.at.set([m.x, m.y + m.height * 0.5, m.z], i * 3);
        a.shape.set([wide, tall, wide], i * 3);
        a.tint.set([tint.r, tint.g, tint.b, m.fade], i * 4);
        a.lit.set([m.glow, rnd(1, salt), 1], i * 3);
      } else if ((m.kind === 'snare' || m.kind === 'root') && rings < shells) {
        const root = m.kind === 'root';
        const reach = Math.max(root ? 0.65 : 0.75, m.radius * (root ? 1.5 : 1.9)), g = this.ground;
        const a = this.drag.arrays, i = rings++;
        const y = g ? Math.max(m.y, g(m.x, m.z)) : m.y;
        a.at.set([m.x, y + 0.1, m.z], i * 3);
        if (g) a.lay.set([g(m.x - reach, m.z) - g(m.x + reach, m.z), 2 * reach, g(m.x, m.z - reach) - g(m.x, m.z + reach), reach], i * 4);
        else a.lay.set([0, 1, 0, reach], i * 4);
        a.tint.set([tint.r, tint.g, tint.b, m.fade], i * 4);
        a.lit.set([m.glow, rnd(1, salt), root ? 1 : 0], i * 3);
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
      } else if (m.kind === 'haste' && motes + HASTE_MOTES <= this.motes.n) {
        // streaks of light running off behind the body, as if it outran them
        const bx = -Math.cos(m.facing), bz = -Math.sin(m.facing), sx = -bz, sz = bx;
        const side = Math.max(0.3, m.radius * 0.8);
        for (let k = 0; k < STREAKS; k++) {
          const across = (k - 1) * side, up = m.y + m.height * (0.3 + 0.25 * k + 0.05 * Math.sin(t * 7 + k));
          const ph = (t * 2.4 + rnd(k, salt)) % 1;
          for (let j = 0; j < STREAK_LEN; j++) {
            // each streak slides back and thins as it goes
            const d = Math.max(0.2, m.radius * 0.6) + (j + ph) * 0.28;
            const a = (1 - (j + ph) / STREAK_LEN) * m.fade;
            this.motes.put(motes++, m.x + bx * d + sx * across, up, m.z + bz * d + sz * across, 0.2 - 0.025 * j, tint, a, m.glow);
          }
        }
      } else if (m.kind === 'silence' && motes + HUSH_MOTES <= this.motes.n) {
        // a slow grey ring closing round the throat
        const throat = m.y + m.height * 0.8, round = Math.max(0.36, m.radius * 0.75);
        for (let k = 0; k < HUSH_MOTES; k++) {
          const ang = -t * 1.3 + k * TAU / HUSH_MOTES + salt;
          const squeeze = round * (0.85 + 0.15 * Math.sin(t * 2.2 + salt));
          this.motes.put(motes++, m.x + Math.cos(ang) * squeeze, throat + Math.sin(ang * 2 + t) * 0.03, m.z + Math.sin(ang) * squeeze, 0.26, tint, m.fade * 0.9, m.glow);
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
