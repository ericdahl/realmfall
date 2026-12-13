import * as THREE from 'three';
import { WATER_Y, type Geo } from '../game/geo';
import { groundColor } from './terrain';

/**
 * What a fight and a walk leave in the air: sparks where a blow lands, the arc of a swing, and
 * whatever feet kick up from the ground they cross. Every mote comes from one pool drawn in one
 * call; the graphics card flies each from where and when it was thrown, so the only work per frame
 * is throwing new ones. Swings come from a small pool of arcs.
 */

export type Footing = 'dust' | 'snow' | 'spray' | 'none';

/**
 * What a foot kicks up from ground of this make-up (the weights `groundColor` gives: paving of
 * each realm, rock, snow, earth) at this height: spray in the shallows, powder on snow, dust on
 * roads and bare earth, and nothing from grass, rock or paving.
 */
export function footing(surf: ArrayLike<number>, h: number): Footing {
  if (h < WATER_Y + 0.05) return h > WATER_Y - 0.9 ? 'spray' : 'none';
  if (surf[4] > 0.45) return 'snow';
  if (surf[5] > 0.4) return 'dust';
  return 'none';
}

const SPARK: Record<string, readonly [number, number, number]> = {
  melee: [1, 0.86, 0.6], ranged: [1, 0.86, 0.6], fire: [1, 0.5, 0.14], cold: [0.66, 0.88, 1],
  nature: [0.5, 1, 0.45], holy: [1, 0.93, 0.55], light: [1, 0.93, 0.55], void: [0.72, 0.42, 1], energy: [0.55, 0.78, 1],
};
/** The colour of the sparks a hit of this school throws. */
export const sparkColor = (school: string) => SPARK[school] ?? SPARK.melee;

/** Whether a blow shows where it lands: a real hit, close enough to the hero to matter. Other people's far fights stay quiet. */
export function showsHit(result: string, amount: number, distanceToHero: number) {
  return result === 'hit' && amount > 0 && distanceToHero < HEARING;
}

const HEARING = 42;
export const POOL = 640;
const ARCS = 6;
export const PLAIN_ARC = '#fff7e6';
/** Metres walked between one footfall's puff and the next. */
const STRIDE = 1.05;
const SPARKS = 0, PUFF = 1, SPRAY = 2, FLASH = 3;
const FOOT: Record<Exclude<Footing, 'none'>, { kind: number; tint: readonly [number, number, number]; motes: number }> = {
  dust: { kind: PUFF, tint: [1, 0.92, 0.74], motes: 4 },
  snow: { kind: PUFF, tint: [0.72, 0.8, 0.95], motes: 4 },
  spray: { kind: SPRAY, tint: [0.82, 0.9, 1], motes: 6 },
};

/** One swing's crescent about the attacker's +x, level, to be tilted and turned when it is used. */
function arcGeometry() {
  const span = 2.1, steps = 14, inner = 0.72, outer = 1.3;
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, a = (u - 0.5) * span;
    pos.push(Math.cos(a) * inner, 0, Math.sin(a) * inner, Math.cos(a) * outer, 0, Math.sin(a) * outer);
    uv.push(u, 0, u, 1);
    if (i < steps) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

interface TimedArc { id: number; target: number; contact: number }
interface Arc {
  mesh: THREE.Mesh;
  swept: { value: number };
  tint: { value: THREE.Color };
  t: number;
  wait: number;
  follow?: TimedArc & { pos: THREE.Vector3; lift: number };
}
const ARC_TIME = 0.24;

export interface Walker { id: number; x: number; z: number }

export class Impacts {
  readonly group = new THREE.Group();
  readonly motes: THREE.Points;
  /** how many motes have ever been thrown; the pool holds the last `POOL` */
  thrown = 0;
  private start = new Float32Array(POOL * 3);
  private vel = new Float32Array(POOL * 3);
  /** when it was thrown, how long it lasts, how big it is, what kind it is */
  private born = new Float32Array(POOL * 4);
  private tint = new Float32Array(POOL * 3);
  private u = { time: { value: 0 }, vh: { value: 800 }, light: { value: new THREE.Color(1, 1, 1) } };
  private arcs: Arc[] = [];
  private nextArc = 0;
  private walked = new Map<number, { x: number; z: number; far: number; seen: number }>();
  private frame = 0;
  private surf = new Float32Array(6);
  private colour = new THREE.Color();

  constructor() {
    this.group.name = 'impacts';
    // nothing in the pool has been thrown yet: born long ago, and gone
    for (let i = 0; i < POOL; i++) this.born.set([-1e3, 0.1, 0, 0], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.start, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('vel', new THREE.BufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('born', new THREE.BufferAttribute(this.born, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true, depthWrite: false,
      // one draw holds both glowing sparks and dust that hides what is behind it
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 vel; attribute vec4 born; attribute vec3 tint; uniform float time; uniform float vh;
        varying vec3 vTint; varying float vA; varying float vGlow;
        void main() {
          float age = time - born.x, k = age / born.y, kind = born.w;
          float puff = step(0.5, kind) * step(kind, 1.5), flash = step(2.5, kind);
          // sparks and spray are thrown and fall; dust is pushed, slows and hangs; a flash stays where it is
          vec3 thrown = vel * age - vec3(0.0, 4.9 * age * age, 0.0);
          vec3 pushed = vel * (1.0 - exp(-3.0 * age)) / 3.0 + vec3(0.0, 0.25 * age, 0.0);
          vec3 p = position + mix(thrown, pushed, puff) * (1.0 - flash);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float live = step(0.0, k) * step(k, 1.0);
          float size = born.z * mix(1.0 - 0.7 * k, 0.5 + 1.6 * k, puff);
          gl_PointSize = size * projectionMatrix[1][1] * vh * 0.5 / max(0.3, -mv.z) * live;
          vGlow = 1.0 - step(0.5, kind) * (1.0 - flash);
          float fade = mix(1.0 - k, smoothstep(0.0, 0.12, k) * pow(1.0 - k, 1.2) * 0.9, puff);
          vA = fade * mix(1.0, 0.75, step(1.5, kind) * (1.0 - flash)) * live;
          vTint = tint;
        }`,
      fragmentShader: `uniform vec3 light; varying vec3 vTint; varying float vA; varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(mix(0.25, 0.0, vGlow), 1.0, d)) * vA;
          if (a < 0.004) discard;
          // a glowing mote adds its light; dust and spray are lit by the sky and cover what is behind
          gl_FragColor = vec4(vTint * mix(light, vec3(1.8), vGlow), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // made ready for the screen first, and only then thinned, or faint dust would glow
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vGlow));
        }`,
    }));
    this.motes.name = 'motes';
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 4;
    this.group.add(this.motes);

    const shape = arcGeometry();
    for (let i = 0; i < ARCS; i++) {
      const swept = { value: 2 }, tint = { value: new THREE.Color(PLAIN_ARC).convertLinearToSRGB() };
      const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
        uniforms: { swept, tint },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float swept; uniform vec3 tint; varying vec2 vUv;
          void main() {
            // the edge runs round the arc ahead of a tail that thins behind it
            float head = swept * 1.35;
            float along = smoothstep(head - 0.6, head, vUv.x) * (1.0 - smoothstep(head, head + 0.04, vUv.x));
            float across = sin(vUv.y * 3.14159);
            float a = along * across * across * (1.0 - swept * swept) * 0.85;
            gl_FragColor = vec4(tint, a);
          }`,
      }));
      mesh.name = 'swing arc';
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.arcs.push({ mesh, swept, tint, t: 0, wait: 0 });
      this.group.add(mesh);
    }
  }

  private throw(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, tint: readonly [number, number, number]) {
    const i = this.thrown++ % POOL;
    this.start.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.born.set([this.u.time.value, life, size, kind], i * 4);
    this.tint.set(tint, i * 3);
    for (const name of ['position', 'vel', 'born', 'tint']) (this.motes.geometry.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
  }

  /** A blow lands at a place: sparks thrown on from the way it came. A critical hit throws more, farther, with a flash. */
  hit(at: THREE.Vector3, fromX: number, fromZ: number, school: string, crit: boolean) {
    const tint = sparkColor(school);
    let dx = at.x - fromX, dz = at.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    const n = crit ? 16 : 8, push = crit ? 1.5 : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, out = 1.2 + Math.random() * 2.6;
      this.throw(SPARKS, at.x, at.y, at.z, (dx * 1.6 + Math.cos(a) * 0.9) * out * push, (0.6 + Math.random() * 2.2) * push, (dz * 1.6 + Math.sin(a) * 0.9) * out * push, 0.22 + Math.random() * 0.2, 0.09 + Math.random() * 0.07, tint);
    }
    this.throw(FLASH, at.x, at.y, at.z, 0, 0, 0, crit ? 0.16 : 0.1, crit ? 1.5 : 0.8, tint);
  }

  /** A melee swing by someone standing at `pos`, facing `facing`, `height` tall: the crescent their weapon cuts. */
  /** A style's arc is tinted by what it does and cut wider than a plain blow. */
  swing(pos: THREE.Vector3, facing: number, height: number, tint: string = PLAIN_ARC, wide = 1, timing?: TimedArc) {
    if (timing) for (const old of this.arcs) if (old.follow?.id === timing.id) this.stopArc(old);
    const arc = this.arcs[this.nextArc++ % ARCS];
    const scale = (height / 1.8) * wide;
    // the arc is painted straight to the screen, so it is given the colour as the screen shows it
    arc.tint.value.set(tint).convertLinearToSRGB();
    arc.mesh.position.set(pos.x, pos.y + height * 0.56, pos.z);
    // down across the body, from one shoulder or the other
    arc.mesh.rotation.set((this.nextArc % 2 ? 1 : -1) * 0.55, -facing, -0.25, 'YZX');
    arc.mesh.scale.setScalar(scale);
    // The shader's leading edge reaches the middle of the crescent at swept * 1.35 = 0.5.
    arc.t = timing ? ARC_TIME * 0.5 / 1.35 - timing.contact : 0;
    arc.wait = timing ? 0 : 0.14;
    arc.follow = timing && { ...timing, pos, lift: height * 0.56 };
    arc.swept.value = 0;
    arc.mesh.visible = false;
  }

  /** Six beads of water crest about 30 cm above the lake before falling back. */
  splash(x: number, z: number) {
    for (let i = 0; i < FOOT.spray.motes; i++) {
      const a = (i + Math.random()) * Math.PI / 3;
      this.throw(SPRAY, x, WATER_Y + .02, z, Math.cos(a) * .85, 2.25 + Math.random() * .3,
        Math.sin(a) * .85, .5, .055, FOOT.spray.tint);
    }
  }

  /** Feet on the ground: whoever has walked a stride since their last puff kicks up what they stand on. */
  tread(walkers: Iterable<Walker>, geo: Geo) {
    this.frame++;
    for (const w of walkers) {
      const last = this.walked.get(w.id);
      if (!last) { this.walked.set(w.id, { x: w.x, z: w.z, far: 0, seen: this.frame }); continue; }
      const step = Math.hypot(w.x - last.x, w.z - last.z);
      // a jump that far is not walking
      last.far = step > 5 ? 0 : last.far + step;
      const dx = step > 1e-4 ? (w.x - last.x) / step : 0, dz = step > 1e-4 ? (w.z - last.z) / step : 0;
      last.x = w.x; last.z = w.z; last.seen = this.frame;
      if (last.far < STRIDE) continue;
      last.far = 0;
      const h = geo.height(w.x, w.z);
      groundColor(geo, w.x, w.z, h, 0, this.colour, this.surf);
      const what = footing(this.surf, h);
      if (what === 'none') continue;
      const f = FOOT[what], y = Math.max(h, WATER_Y) + 0.08;
      // powder flies in flecks as well as hanging in a cloud
      if (what === 'snow') for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        this.throw(SPRAY, w.x, y, w.z, Math.cos(a) * 0.9 - dx, 1 + Math.random() * 1.2, Math.sin(a) * 0.9 - dz, 0.35 + Math.random() * 0.2, 0.05 + Math.random() * 0.04, [1, 1, 1]);
      }
      for (let i = 0; i < f.motes; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random();
        if (f.kind === SPRAY) this.throw(SPRAY, w.x, y, w.z, Math.cos(a) * (0.5 + r) + dx, 1.4 + Math.random() * 1.4, Math.sin(a) * (0.5 + r) + dz, 0.4 + r * 0.2, 0.05 + Math.random() * 0.05, f.tint);
        // dust and powder are left behind the heel
        else this.throw(PUFF, w.x + Math.cos(a) * 0.15, y, w.z + Math.sin(a) * 0.15, Math.cos(a) * 0.5 - dx * 0.8, 0.5 + r * 0.6, Math.sin(a) * 0.5 - dz * 0.8, 0.8 + r * 0.5, 0.26 + Math.random() * 0.18, f.tint);
      }
    }
    // forget whoever has walked off
    for (const [id, w] of this.walked) if (w.seen !== this.frame) this.walked.delete(id);
  }

  private stopArc(arc: Arc) {
    arc.swept.value = 1;
    arc.mesh.visible = false;
    arc.follow = undefined;
  }

  dropSwings(id?: number) {
    for (const arc of this.arcs) {
      if (id === undefined || arc.follow?.id === id || arc.follow?.target === id) this.stopArc(arc);
    }
  }

  /** @param time the renderer's clock (seconds); `light` is the colour of the light on things in the open */
  update(dt: number, time: number, viewHeight: number, light: THREE.Color) {
    this.u.time.value = time;
    this.u.vh.value = viewHeight;
    this.u.light.value.copy(light);
    for (const arc of this.arcs) {
      if (arc.swept.value >= 1) continue;
      // Keep the original wind-up on rigs without a measured clip.
      if (arc.wait > 0) { arc.wait -= dt; continue; }
      arc.t += dt;
      if (arc.follow) {
        if (arc.t < 0) continue;
        // The attacker can move several metres during a slow chop.
        const { pos, lift } = arc.follow;
        arc.mesh.position.set(pos.x, pos.y + lift, pos.z);
      }
      arc.swept.value = arc.t / ARC_TIME;
      if (arc.swept.value >= 1) this.stopArc(arc);
      else arc.mesh.visible = true;
    }
  }
}
