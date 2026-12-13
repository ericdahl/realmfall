/**
 * Spells that do not fly: lightning that is on its target the instant the cast ends, a beam of
 * light that holds and fades, and the life a drain pulls back to its caster.
 *
 * Lines are strips of triangles turned to face the camera in the vertex shader, so they keep their
 * width at any distance (GL lines are one pixel wide). Each effect is a function of how far through
 * it is and of a seed, like the rest of `spellFx.ts`.
 */
import * as THREE from 'three';
import { Motes, ease, rnd } from './spellFx';

/** Spells that arrive the moment they are cast: their sound plays with no flight time. */
export const STRIKES: ReadonlySet<string> = new Set(['lightning', 'spark', 'spark_bolt', 'thunderstrike', 'radiant_lance']);
/** The lightning among them. */
export const LIGHTNING: ReadonlySet<string> = new Set(['lightning', 'spark', 'spark_bolt', 'thunderstrike']);

export const BOLT = { dur: 0.45, redraws: 3, every: 0.08, segs: 14, jag: 0.09, most: 1.4, width: 0.14, branches: 2, branchSegs: 5, sky: 30, sparks: 10, miss: 1.8 };
export const LANCE = { hold: 0.3, fade: 0.25, width: 0.09 };
export const DRAIN = { flow: 0.6, each: 0.34, motes: 20, glow: 0.3 };

type Ground = (x: number, z: number) => number;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const v1 = new THREE.Vector3(), c1 = new THREE.Color();
const WHITE = new THREE.Color('#ffffff');

/** How far a bolt of this length may stray from the straight line. */
export const maxStray = (len: number) => Math.min(BOLT.most, len * BOLT.jag);

/** Two directions square to a line from a to b, for kinks to run along. */
function across(a: THREE.Vector3, b: THREE.Vector3) {
  const dir = v1.subVectors(b, a).normalize();
  const u = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const w = new THREE.Vector3().crossVectors(dir, u).normalize();
  return { u, w };
}

/**
 * A jagged path from a to b in `segs` steps: it starts and ends on the points, and no kink strays
 * further from the straight line than `maxStray`. The same seed gives the same shape.
 */
export function lightningPath(a: THREE.Vector3, b: THREE.Vector3, seed: number, segs = BOLT.segs): THREE.Vector3[] {
  const len = a.distanceTo(b), most = maxStray(len), { u, w } = across(a, b);
  const pts: THREE.Vector3[] = [];
  let ou = 0, ow = 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = new THREE.Vector3().lerpVectors(a, b, t);
    if (i > 0 && i < segs) {
      // a random walk sideways, pulled back toward the line near the ends
      ou += (rnd(i, seed + 1) - 0.5) * most * 0.9;
      ow += (rnd(i, seed + 2) - 0.5) * most * 0.9;
      const room = most * Math.min(1, Math.sin(t * Math.PI) * 1.6);
      const r = Math.hypot(ou, ow);
      if (r > room) { ou *= room / r; ow *= room / r; }
      p.addScaledVector(u, ou).addScaledVector(w, ow);
    }
    pts.push(p);
  }
  return pts;
}

/** Where a bolt that misses goes to ground: beside the target, never on it. */
export function missPoint(target: THREE.Vector3, seed: number, ground?: Ground) {
  const a = rnd(3, seed) * Math.PI * 2, r = BOLT.miss * (1 + 0.4 * rnd(4, seed));
  const x = target.x + Math.cos(a) * r, z = target.z + Math.sin(a) * r;
  return new THREE.Vector3(x, ground ? ground(x, z) : target.y - 1, z);
}

// ---------- strips ----------

let stripMat: THREE.ShaderMaterial | null = null;
/** The look of every strip: a white-hot core and a coloured glow, cut away from `cut` along it. */
function stripMaterial() {
  stripMat ??= new THREE.ShaderMaterial({
    uniforms: {},
    // laid over what is behind, not added to it, so a white bolt stays white on bright grass or snow
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 next; attribute float side; attribute float along; attribute float wide;
      varying float vSide; varying float vAlong;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0), q = modelViewMatrix * vec4(next, 1.0);
        vec2 t = q.xy - p.xy;
        t = length(t) < 1e-5 ? vec2(1.0, 0.0) : normalize(t);
        p.xy += vec2(-t.y, t.x) * side * wide;
        vSide = side; vAlong = along;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform vec3 tint; uniform vec3 core; uniform float alpha; uniform float cut; varying float vSide; varying float vAlong;
      void main() {
        float x = abs(vSide);
        float a = (1.0 - x * x * x) * alpha * smoothstep(cut, cut + 0.08, vAlong) * mix(1.0, 0.55, smoothstep(0.3, 0.9, x));
        vec3 c = mix(core, tint, smoothstep(0.2, 0.75, x));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return stripMat;
}

/** Room for some strips of points, drawn in one go. */
class Strips {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private next: Float32Array; private side: Float32Array; private along: Float32Array; private wide: Float32Array;
  private mat: THREE.ShaderMaterial;
  private used = 0;
  private tris = 0;

  constructor(private readonly cap: number, tint: string, core = '#ffffff') {
    const n = cap * 2;
    this.pos = new Float32Array(n * 3); this.next = new Float32Array(n * 3);
    this.side = new Float32Array(n); this.along = new Float32Array(n); this.wide = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('next', new THREE.BufferAttribute(this.next, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('side', new THREE.BufferAttribute(this.side, 1));
    g.setAttribute('along', new THREE.BufferAttribute(this.along, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('wide', new THREE.BufferAttribute(this.wide, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(cap * 6), 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = stripMaterial().clone();
    this.mat.uniforms = { tint: { value: new THREE.Color(tint) }, core: { value: new THREE.Color(core) }, alpha: { value: 1 }, cut: { value: -1 } };
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  get uniforms() { return this.mat.uniforms; }

  clear() { this.used = 0; this.tris = 0; this.mesh.geometry.setDrawRange(0, 0); }

  /** Adds a strip through these points, `width` across at its start and `end` at its end. */
  add(pts: THREE.Vector3[], width: number, end = width) {
    const g = this.mesh.geometry, idx = g.index!.array as Uint16Array;
    const first = this.used;
    if (first + pts.length > this.cap) return;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      // the last point looks back along the line, so its tangent is the same as the one before
      const nx = i === pts.length - 1 ? 2 * p.x - o.x : q.x, ny = i === pts.length - 1 ? 2 * p.y - o.y : q.y, nz = i === pts.length - 1 ? 2 * p.z - o.z : q.z;
      const t = i / Math.max(1, pts.length - 1), wd = width + (end - width) * t;
      for (let s = 0; s < 2; s++) {
        const k = (first + i) * 2 + s;
        this.pos.set([p.x, p.y, p.z], k * 3);
        this.next.set([nx, ny, nz], k * 3);
        this.side[k] = s ? 1 : -1;
        this.along[k] = t;
        this.wide[k] = wd;
      }
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = (first + i) * 2;
      idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], this.tris);
      this.tris += 6;
    }
    this.used += pts.length;
    g.setDrawRange(0, this.tris);
    for (const name of ['position', 'next', 'side', 'along', 'wide']) (g.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
    g.index!.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ---------- lightning ----------

export interface LightningOpts { hit: boolean; sky: boolean; cheap: boolean; seed: number; ground?: Ground }

/**
 * Lightning from the hand (or, for a strike from the sky, from 30 m straight above) to the
 * target, there at once. On a hit the bolt gives way to short forks and a spray of sparks. A miss forks away and grounds beside.
 */
export function lightningFx(start: () => THREE.Vector3, end: () => THREE.Vector3, o: LightningOpts): { obj: THREE.Object3D; dur: number; update(k: number): void; dispose(): void } {
  const redraws = o.cheap ? 1 : BOLT.redraws, branches = o.cheap ? 0 : BOLT.branches;
  const strips = new Strips(BOLT.segs + 1 + branches * (BOLT.branchSegs + 1), '#8fb4ff', '#f6f4ff');
  const motes = new Motes(2 + (o.hit && !o.cheap ? BOLT.sparks : 0));
  const obj = new THREE.Group();
  obj.add(strips.mesh, motes.points);
  const glow = new THREE.Color('#a9c4ff'), hot = new THREE.Color('#f2f0ff');
  let drawn = -1;
  // A strike lands at once. The fading forks should not track either actor afterwards.
  const target = end().clone();
  const land = o.hit ? target : missPoint(target, o.seed, o.ground);
  const from = o.sky ? target.clone().add(new THREE.Vector3(0, BOLT.sky, 0)) : start().clone();
  const fork = o.hit && !o.cheap;
  const contact = 0.105; // keep the initial line through even a capped 100 ms frame
  return {
    obj, dur: BOLT.dur,
    update(k) {
      const t = k * BOLT.dur;
      const after = fork && t >= contact;
      const round = fork ? Number(after) : Math.min(redraws - 1, Math.floor(t / BOLT.every));
      if (after && drawn !== round) {
        // Reuse the bolt buffer for three short discharges, each with a fork at its elbow.
        drawn = round;
        strips.clear();
        for (let i = 0; i < 3; i++) {
          const a = (i + rnd(i, o.seed) * 0.4) * Math.PI * 2 / 3;
          const tip = land.clone().add(new THREE.Vector3(Math.cos(a) * 1.35, rnd(i, o.seed + 9) * 2 - 1, Math.sin(a) * 1.35));
          const path = lightningPath(land, tip, o.seed + 11 * i, BOLT.branchSegs);
          path[2].y += 0.22;
          path[3].y -= 0.12;
          strips.add(path, 0.064, 0.008);
          const split = path[2].clone().lerp(tip, 0.65);
          split.y += 0.4;
          strips.add(lightningPath(path[2], split, o.seed + i, 2), 0.035, 0.004);
        }
      } else if (round !== drawn) {
        drawn = round;
        strips.clear();
        const seed = o.seed + round * 17;
        const path = lightningPath(from, land, seed);
        strips.add(path, BOLT.width * (o.sky ? 1.6 : 1), BOLT.width * 0.8);
        for (let b = 0; b < branches; b++) {
          // a short fork off the main line, two-thirds of the way along or so
          const at = Math.floor(BOLT.segs * (0.35 + 0.45 * rnd(b, seed + 5))), p = path[at];
          const dir = v1.subVectors(land, from).normalize();
          const off = new THREE.Vector3(rnd(b, seed + 6) - 0.5, rnd(b, seed + 7) - 0.7, rnd(b, seed + 8) - 0.5).normalize();
          const tip = p.clone().addScaledVector(dir, 1.2).addScaledVector(off, 1.4 + 1.2 * rnd(b, seed + 9));
          strips.add(lightningPath(p, tip, seed + 31 * (b + 1), BOLT.branchSegs), BOLT.width * 0.6, 0.01);
        }
      }
      const fade = clamp01((t - contact) / 0.17);
      strips.uniforms.alpha.value = after ? 0.75 * (1 - fade) ** 2 : 1 - 0.25 * clamp01(t / contact);
      if (!fork) strips.uniforms.alpha.value *= 1 - clamp01((t - BOLT.every * redraws) / (BOLT.dur - BOLT.every * redraws));
      strips.mesh.visible = strips.uniforms.alpha.value > 0;
      const flash = Math.max(0, 1 - t / 0.1);
      motes.put(0, land.x, land.y, land.z, o.sky ? 3 : 2.1, hot, o.hit ? flash ** 2 * 0.9 : 0);
      motes.put(1, from.x, from.y, from.z, o.sky ? 0 : 0.9, glow, flash * 0.6);
      if (fork) for (let i = 0; i < BOLT.sparks; i++) {
        const u = clamp01(t / (0.2 + 0.12 * rnd(i, o.seed + 12)));
        const a = rnd(i, o.seed + 11) * Math.PI * 2, out = 1.3 * ease(u);
        motes.put(2 + i, land.x + Math.cos(a) * out, land.y + (rnd(i, o.seed + 13) - 0.4) * out * 1.5,
          land.z + Math.sin(a) * out, 0.22, c1.copy(hot).lerp(glow, u), (1 - u) ** 2);
      }
      motes.flush();
    },
    dispose() { strips.dispose(); motes.dispose(); },
  };
}

// ---------- Radiant Lance ----------

/** A thin straight beam from hand to target that holds, then fades away from the caster's end. */
export function lanceFx(start: () => THREE.Vector3, end: () => THREE.Vector3, hit: boolean, seed: number) {
  const strips = new Strips(2, '#fff1b0', '#ffffff'), motes = new Motes(2), obj = new THREE.Group();
  obj.add(strips.mesh, motes.points);
  const dur = LANCE.hold + LANCE.fade, tint = new THREE.Color('#fff3c4');
  const miss = hit ? null : new THREE.Vector3((rnd(1, seed) - 0.5) * 2.4, 0.6, (rnd(2, seed) - 0.5) * 2.4);
  return {
    obj, dur,
    update(k: number) {
      const t = k * dur, a = start(), b = end().clone();
      if (miss) b.add(miss);
      strips.clear();
      strips.add([a, b], LANCE.width, LANCE.width * 1.3);
      // it fades from the caster's end toward the target
      strips.uniforms.cut.value = t < LANCE.hold ? -1 : -0.08 + 1.1 * ease(clamp01((t - LANCE.hold) / LANCE.fade));
      strips.uniforms.alpha.value = Math.min(1, t * 30);
      const f = clamp01(t / dur);
      motes.put(0, b.x, b.y, b.z, 1.4, tint, (1 - f) * 0.8);
      motes.put(1, a.x, a.y, a.z, 0.7, tint, t < LANCE.hold ? 0.7 : 0);
      motes.flush();
    },
    dispose() { strips.dispose(); motes.dispose(); },
  };
}

// ---------- drains ----------

/**
 * Where the i-th mote of a drain is, u of the way from the target's chest to the caster's: a
 * curve bowed up and to one side, that ends on the caster.
 */
export function drainPoint(u: number, from: THREE.Vector3, to: THREE.Vector3, i: number, seed: number, out: THREE.Vector3) {
  const f = clamp01(u), bow = Math.sin(f * Math.PI);
  const { u: side } = across(from, to);
  const sway = (rnd(i, seed + 1) - 0.5) * 1.6 + Math.sin(f * 9 + i) * 0.12;
  out.lerpVectors(from, to, ease(f));
  out.y += bow * (0.6 + 0.6 * rnd(i, seed + 2));
  return out.addScaledVector(side, bow * sway);
}

/**
 * Once a drain's bolt has landed (after `wait` seconds), a stream of dark motes with bright
 * hearts flows from the target's chest back to the caster's over 0.6 seconds, and the caster's
 * chest glows as they arrive.
 */
export function drainFx(target: () => THREE.Vector3, caster: () => THREE.Vector3, wait: number, colour: string, seed: number) {
  const N = DRAIN.motes, motes = new Motes(N * 2 + 1);
  const dur = wait + DRAIN.flow + DRAIN.glow, dark = new THREE.Color('#1a0a26'), bright = new THREE.Color(colour);
  const p = new THREE.Vector3();
  return {
    obj: motes.points, dur,
    update(k: number) {
      const t = k * dur - wait, from = target(), to = caster();
      let arrived = 0;
      for (let i = 0; i < N; i++) {
        // each mote sets off a little after the one before and takes about a third of a second
        const u = (t - (i / N) * (DRAIN.flow - DRAIN.each)) / DRAIN.each;
        if (u < 0 || u >= 1) { motes.hide(i * 2); motes.hide(i * 2 + 1); if (u >= 1) arrived++; continue; }
        drainPoint(u, from, to, i, seed, p);
        const a = Math.min(1, u * 6);
        motes.put(i * 2, p.x, p.y, p.z, 0.36, dark, 0.75 * a, 0);
        motes.put(i * 2 + 1, p.x, p.y, p.z, 0.13, c1.copy(bright).lerp(WHITE, 0.4), a, 1);
      }
      const g = arrived / N, fade = 1 - clamp01((t - DRAIN.flow) / DRAIN.glow);
      motes.put(N * 2, to.x, to.y, to.z, 0.8 + 1.2 * g, bright, t < 0 ? 0 : g * fade * 0.8);
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}
