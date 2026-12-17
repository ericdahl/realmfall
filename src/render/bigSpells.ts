/**
 * The four long-cast area spells, each with an arrival worth its wait.
 *
 * - Starfall (`meteor`): a burning rock falls on a slant through the cast and lands as it ends,
 *   in a white-hot flash, a ring of fire running out to the spell's edge, thrown embers and a
 *   scorched patch that fades over six seconds.
 * - Hailstorm: as the cast ends, two dozen ice shards fall across the area over 1.2 seconds, each
 *   in a puff of frost, and a pale rime stays for four.
 * - Dawnstrike: a thread of light stands over the target through the cast, then widens into a
 *   column with rays running out along the ground.
 * - Great Rune: a ring of runes draws itself round the target, a full turn over the cast, then
 *   flares and breaks upward in angular shards.
 *
 * A build-up follows its target while the cast lasts; an interrupted one dies away and nothing
 * lands. Each is a function of time and a seed, like the rest of `spellFx.ts`.
 */
import * as THREE from 'three';
import { Motes, boltGeometry, discGeometry, ease, lookOf, rnd, ringGeometry, ringMaterial } from './spellFx';

export const BIG_SPELLS: ReadonlySet<string> = new Set(['meteor', 'hailstorm', 'dawnstrike', 'great_rune']);
/** Past this far from the hero, or with this many already playing, a big spell is drawn as a plain burst. */
export const BIG = { far: 60, most: 3 };

type Ground = (x: number, z: number) => number;
const TAU = Math.PI * 2;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const v1 = new THREE.Vector3(), c1 = new THREE.Color();
const WHITE = new THREE.Color('#ffffff');

/**
 * What the scene plays for a big spell. `update` takes seconds since it began; `fail` makes a
 * build-up die away and says how long that takes.
 */
export interface BigFx { obj: THREE.Object3D; dur: number; update(t: number): void; fail(t: number): number; dispose(): void }

/** How long a broken build-up takes to die away. */
export const FIZZLE = 0.7;

// ---------- ground marks ----------

/** Shared by the large stains and the smaller bolt traces. */
export const STAIN_NOISE = `
      float hash(float n) { return fract(sin(n * 12.9898 + seed) * 43758.5453); }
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
`;

/** A ragged-edged patch laid over the ground: scorch or rime. `fade` 1 is full, 0 gone. */
function stainMaterial(colour: string, seed: number) {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(colour) }, fade: { value: 0 }, seed: { value: seed % 50 } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vUv; varying vec2 vP; void main() { vUv = uv; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float fade; uniform float seed; varying vec2 vUv; varying vec2 vP;
      ${STAIN_NOISE}
      void main() {
        float rag = ragged(vUv.y, 11.0) * 0.6 + ragged(vUv.y, 29.0) * 0.4;
        float n = patchy(vP * 0.9) * 0.6 + patchy(vP * 2.7) * 0.4;
        // the patch shrinks from its torn edge as it fades
        float edge = (0.55 + 0.35 * rag) * (0.5 + 0.5 * fade);
        float a = (1.0 - smoothstep(edge - 0.25, edge, vUv.x)) * (0.45 + 0.55 * n) * fade;
        gl_FragColor = vec4(tint, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A scorch or rime patch of radius r, draped over the ground. */
function stain(colour: string, x: number, z: number, r: number, ground: Ground, seed: number) {
  const mat = stainMaterial(colour, seed), geo = discGeometry(x, z, r, ground);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, set: (f: number) => { mat.uniforms.fade.value = f; }, dispose: () => { geo.dispose(); mat.dispose(); } };
}

const UP = new THREE.Vector3(0, 1, 0), slope = new THREE.Vector3();
/** Tilts a flat ring to lie on the slope under it. */
function lie(o: THREE.Object3D, x: number, z: number, reach: number, ground: Ground) {
  slope.set(ground(x - reach, z) - ground(x + reach, z), 2 * reach, ground(x, z - reach) - ground(x, z + reach)).normalize();
  o.quaternion.setFromUnitVectors(UP, slope);
}

// ---------- Starfall ----------

export const METEOR = { high: 25, side: 11, rock: 1.1, trail: 26, embers: 40, dur: 6, scorch: 6, ring: 0.55 };

/** Where the falling rock is at k (0 to 1 of the cast): it lands on `at` at k = 1, coming down on a slant from `seed`'s side. */
export function meteorPath(k: number, at: THREE.Vector3, seed: number, out: THREE.Vector3) {
  const a = rnd(1, seed) * TAU, f = clamp01(k);
  // it speeds up as it falls
  const left = 1 - f * f * (0.35 + 0.65 * f);
  return out.set(at.x + Math.cos(a) * METEOR.side * left, at.y + METEOR.high * left, at.z + Math.sin(a) * METEOR.side * left);
}

let rockGeo: THREE.BufferGeometry | null = null;
const rockMat = () => new THREE.MeshBasicMaterial({ color: '#b4471a', transparent: true });

/** The rock falling through the cast. */
function meteorBuild(target: () => THREE.Vector3, castDur: number, seed: number): BigFx {
  const T = lookOf('fire'), core = new THREE.Color(T.core), glow = new THREE.Color(T.glow), ember = new THREE.Color(T.ember), smoke = new THREE.Color('#3a302a');
  rockGeo ??= Object.assign(new THREE.IcosahedronGeometry(1, 0), { userData: { shared: true } });
  const mat = rockMat(), rock = new THREE.Mesh(rockGeo, mat), motes = new Motes(METEOR.trail + 1);
  rock.frustumCulled = false;
  rock.renderOrder = 5;
  const obj = new THREE.Group();
  obj.add(rock, motes.points);
  const at = new THREE.Vector3(), head = new THREE.Vector3();
  let failedAt = -1;
  const fx: BigFx = {
    obj, dur: castDur,
    update(t) {
      const dying = failedAt >= 0 ? clamp01((t - failedAt) / FIZZLE) : 0;
      const k = failedAt >= 0 ? failedAt / castDur : t / castDur;
      at.copy(target());
      meteorPath(k, at, seed, head);
      const grow = clamp01(k / 0.12);
      rock.position.copy(head);
      rock.rotation.set(t * 2.1, t * 1.3, 0);
      rock.scale.setScalar(METEOR.rock * grow * (1 - dying));
      mat.opacity = 1 - dying;
      motes.put(0, head.x, head.y, head.z, 3.2 * grow * (1 - dying * 0.5), glow, 0.55 * grow * (1 - dying));
      for (let i = 0; i < METEOR.trail; i++) {
        const back = (i + 1) / METEOR.trail;
        meteorPath(Math.max(0, k - back * 0.16), at, seed, v1);
        // a broken spell's flame scatters as it burns away
        const scatter = dying * 2.5 * (0.5 + rnd(i, seed + 4));
        v1.x += (rnd(i, seed + 2) - 0.5) * (0.4 + scatter); v1.y += back * 0.8 + (rnd(i, seed + 3) - 0.3) * scatter; v1.z += (rnd(i, seed + 5) - 0.5) * (0.4 + scatter);
        const tone = back < 0.5 ? c1.copy(core).lerp(glow, back * 2) : back < 0.8 ? c1.copy(glow).lerp(ember, (back - 0.5) / 0.3) : c1.copy(ember).lerp(smoke, (back - 0.8) / 0.2);
        motes.put(1 + i, v1.x, v1.y, v1.z, (1.6 - back) * grow, tone, (1 - back * 0.7) * grow * (1 - dying), back > 0.8 ? 0 : 0.6);
      }
      motes.flush();
    },
    fail(t) { failedAt = Math.min(t, castDur); fx.dur = t + FIZZLE; return FIZZLE; },
    dispose() { mat.dispose(); motes.dispose(); },
  };
  return fx;
}

/** The landing: a flash, a ring of fire running out to r, embers thrown up and a scorched patch. */
function meteorImpact(x: number, z: number, r: number, ground: Ground, seed: number): BigFx {
  const T = lookOf('fire'), core = new THREE.Color(T.core), glow = new THREE.Color(T.glow), ember = new THREE.Color(T.ember);
  const y = ground(x, z), scorch = stain('#140a04', x, z, r * 0.9, ground, seed);
  const ringMat = ringMaterial(T.glow), ring = new THREE.Mesh(ringGeometry(), ringMat);
  ring.frustumCulled = false;
  ring.position.set(x, y + 0.2, z);
  lie(ring, x, z, r * 0.5, ground);
  const motes = new Motes(METEOR.embers + 2), obj = new THREE.Group();
  obj.add(scorch.mesh, ring, motes.points);
  return {
    obj, dur: METEOR.dur,
    update(t) {
      // the scorch darkens at once and is gone after six seconds
      scorch.set(clamp01(t / 0.25) * (1 - clamp01((t - 1.5) / (METEOR.scorch - 1.5))));
      const out = clamp01(t / METEOR.ring);
      ring.scale.setScalar(0.6 + ease(out) * (r - 0.6));
      ringMat.uniforms.fade.value = (1 - out) ** 1.2 * 1.6;
      const f = clamp01(t / 0.35);
      motes.put(0, x, y + 1.2, z, r * 1.5 * (0.5 + 0.5 * f), WHITE, (1 - f) ** 2);
      motes.put(1, x, y + 0.8, z, r * 0.9, c1.copy(core).lerp(glow, f), (1 - clamp01(t / 0.9)) * 0.8);
      for (let i = 0; i < METEOR.embers; i++) {
        const life = 1.1 + 1.1 * rnd(i, seed + 1), s = t - 0.04 * rnd(i, seed + 9);
        if (s <= 0 || s >= life) { motes.hide(2 + i); continue; }
        const a = rnd(i, seed + 2) * TAU, sp = 3 + 7 * rnd(i, seed + 3), up = 5 + 7 * rnd(i, seed + 4), u = s / life;
        motes.put(2 + i, x + Math.cos(a) * sp * s, y + 0.4 + up * s - 4.9 * s * s, z + Math.sin(a) * sp * s,
          (0.35 + 0.3 * rnd(i, seed + 5)) * (1 - u * 0.6), c1.copy(core).lerp(glow, Math.min(1, u * 2)).lerp(ember, Math.max(0, u * 2 - 1)), 1 - u, 0.7);
      }
      motes.flush();
    },
    fail: () => 0,
    dispose() { scorch.dispose(); ringMat.dispose(); motes.dispose(); },
  };
}

// ---------- Hailstorm ----------

export const HAIL = { shards: 26, fall: 1.2, drop: 0.42, high: 13, rime: 4, puff: 2 };

/** Where each shard lands (as an offset from the middle, inside r) and when it starts to fall. */
export function hailPlan(r: number, seed: number) {
  const out: { x: number; z: number; start: number }[] = [];
  for (let i = 0; i < HAIL.shards; i++) {
    const a = rnd(i, seed + 1) * TAU, rho = Math.sqrt(rnd(i, seed + 2)) * r * 0.95;
    out.push({ x: Math.cos(a) * rho, z: Math.sin(a) * rho, start: rnd(i, seed + 3) * (HAIL.fall - HAIL.drop) });
  }
  return out;
}

let shardMat: THREE.MeshBasicMaterial | null = null;

function hailImpact(x: number, z: number, r: number, ground: Ground, seed: number): BigFx {
  const T = lookOf('cold'), core = new THREE.Color(T.core), glow = new THREE.Color(T.glow);
  const plan = hailPlan(r, seed).map((p) => ({ ...p, y: ground(x + p.x, z + p.z) }));
  shardMat ??= new THREE.MeshBasicMaterial({ color: '#dff4ff' });
  // one draw for all the shards
  const shards = new THREE.InstancedMesh(boltGeometry('shard'), shardMat, plan.length);
  shards.frustumCulled = false;
  shards.renderOrder = 5;
  const rime = stain('#e4f3ff', x, z, r, ground, seed);
  const motes = new Motes(plan.length * HAIL.puff), obj = new THREE.Group();
  obj.add(rime.mesh, shards, motes.points);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1.4, 1.4, 1.4), hidden = new THREE.Vector3(0, 0, 0);
  // every shard falls on the same slant, as hail in a wind
  const lean = new THREE.Euler(Math.PI / 2 - 0.25, 0, rnd(0, seed + 7) * 0.4 - 0.2);
  q.setFromEuler(lean);
  const dx = Math.sin(0.25) * HAIL.high * 0.6;
  return {
    obj, dur: HAIL.rime,
    update(t) {
      rime.set(clamp01((t - 0.3) / 0.6) * (1 - clamp01((t - HAIL.rime + 1) / 1)));
      plan.forEach((p, i) => {
        const u = (t - p.start) / HAIL.drop;
        if (u < 0 || u >= 1) m.compose(v1.set(x + p.x, p.y, z + p.z), q, hidden);
        else m.compose(v1.set(x + p.x - dx * (1 - u), p.y + HAIL.high * (1 - u * u) + 0.3, z + p.z), q, s);
        shards.setMatrixAt(i, m);
        for (let j = 0; j < HAIL.puff; j++) {
          const n = i * HAIL.puff + j, w = (t - p.start - HAIL.drop) / 0.6;
          if (w < 0 || w >= 1) { motes.hide(n); continue; }
          const a = rnd(n, seed + 4) * TAU, out = 0.3 + 0.6 * ease(w);
          motes.put(n, x + p.x + Math.cos(a) * out, p.y + 0.25 + w * 0.5, z + p.z + Math.sin(a) * out, 0.7 + 0.5 * w, c1.copy(core).lerp(glow, w), (1 - w) * 0.8, 0.8);
        }
      });
      shards.instanceMatrix.needsUpdate = true;
      motes.flush();
    },
    fail: () => 0,
    dispose() { rime.dispose(); shards.dispose(); motes.dispose(); },
  };
}

// ---------- Dawnstrike ----------

export const DAWN = { high: 22, thread: 0.07, column: 2.4, rays: 12, dur: 2.2, motes: 40 };

let columnGeo: THREE.BufferGeometry | null = null;
function columnMaterial(colour: string) {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(colour) }, fade: { value: 0 }, time: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float fade; uniform float time; varying vec2 vUv;
      void main() {
        float h = vUv.y, a = vUv.x * 6.2832;
        float streak = 0.7 + 0.3 * sin(a * 5.0 + h * 4.0 - time * 6.0);
        // brightest at the ground and fading toward the sky
        float body = (0.35 + 0.65 * pow(1.0 - h, 1.3)) * smoothstep(0.0, 0.03, h) * (1.0 - smoothstep(0.85, 1.0, h));
        gl_FragColor = vec4(tint * 1.3, body * streak * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
function column(colour: string) {
  columnGeo ??= Object.assign(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), { userData: { shared: true } });
  const mat = columnMaterial(colour), mesh = new THREE.Mesh(columnGeo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, mat };
}

/** The thin thread of light over the target while Dawnstrike is cast. */
function dawnBuild(target: () => THREE.Vector3, castDur: number, seed: number): BigFx {
  const L = lookOf('light'), { mesh, mat } = column(L.glow), motes = new Motes(1);
  const obj = new THREE.Group();
  obj.add(mesh, motes.points);
  let failedAt = -1;
  const fx: BigFx = {
    obj, dur: castDur,
    update(t) {
      const p = target(), k = clamp01(t / castDur), dying = failedAt >= 0 ? clamp01((t - failedAt) / FIZZLE) : 0;
      mesh.position.copy(p);
      // it thickens a little and brightens as the cast goes on, and flickers
      const w = DAWN.thread * (0.6 + 0.8 * k);
      mesh.scale.set(w, DAWN.high, w);
      mat.uniforms.time.value = t;
      mat.uniforms.fade.value = (0.25 + 0.75 * k) * (0.85 + 0.15 * Math.sin(t * 23 + seed)) * (1 - dying) * 2.2;
      motes.put(0, p.x, p.y + 0.3, p.z, 0.8 + 1.6 * k, c1.set(L.glow), (0.2 + 0.5 * k) * (1 - dying));
      motes.flush();
    },
    fail(t) { failedAt = t; fx.dur = t + FIZZLE; return FIZZLE; },
    dispose() { mat.dispose(); motes.dispose(); },
  };
  return fx;
}

/** Rays of light running out along the ground from the middle to r. */
function raysMaterial(colour: string, seed: number) {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(colour) }, k: { value: 0 }, seed: { value: seed % 50 }, rays: { value: DAWN.rays } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float k; uniform float seed; uniform float rays; varying vec2 vUv;
      void main() {
        float rho = vUv.x, a = vUv.y * 6.2832;
        float front = 1.0 - pow(1.0 - clamp(k / 0.4, 0.0, 1.0), 3.0);
        float ray = pow(max(0.0, cos(a * rays + sin(seed) * 3.0)), 40.0);
        float lit = (1.0 - smoothstep(front - 0.05, front, rho)) * (0.4 + 0.6 * smoothstep(front - 0.5, front, rho));
        float glow = (1.0 - smoothstep(0.0, 0.25, rho)) * 0.5;
        float fade = 1.0 - smoothstep(0.35, 1.0, k);
        gl_FragColor = vec4(tint * 1.4, (ray * lit + glow) * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function dawnImpact(x: number, z: number, r: number, ground: Ground, seed: number): BigFx {
  const L = lookOf('light'), y = ground(x, z), { mesh, mat } = column(L.glow);
  mesh.position.set(x, y, z);
  const raysMat = raysMaterial(L.glow, seed), raysGeo = discGeometry(x, z, r, ground), rays = new THREE.Mesh(raysGeo, raysMat);
  rays.frustumCulled = false;
  rays.renderOrder = 3;
  const motes = new Motes(DAWN.motes + 1), obj = new THREE.Group();
  obj.add(rays, mesh, motes.points);
  const tint = new THREE.Color(L.glow);
  return {
    obj, dur: DAWN.dur,
    update(t) {
      const k = t / DAWN.dur, open = ease(clamp01(t / 0.15));
      const w = DAWN.thread + (DAWN.column - DAWN.thread) * open * (1 - 0.3 * k);
      mesh.scale.set(w, DAWN.high, w);
      mat.uniforms.time.value = t;
      mat.uniforms.fade.value = (1 - clamp01((t - 0.3) / (DAWN.dur - 0.5))) ** 1.5 * 0.6;
      raysMat.uniforms.k.value = k;
      for (let i = 0; i < DAWN.motes; i++) {
        const u = clamp01((t - rnd(i, seed + 1) * 0.5) / 1.4);
        if (u <= 0 || u >= 1) { motes.hide(i); continue; }
        const a = rnd(i, seed + 2) * TAU + t, rad = DAWN.column * (0.3 + 0.9 * rnd(i, seed + 3));
        motes.put(i, x + Math.cos(a) * rad, y + 0.3 + ease(u) * (4 + 10 * rnd(i, seed + 4)), z + Math.sin(a) * rad, 0.35 + 0.3 * rnd(i, seed + 5), c1.copy(tint).lerp(WHITE, 0.5), Math.sin(u * Math.PI));
      }
      const f = clamp01(t / 0.3);
      motes.put(DAWN.motes, x, y + 1.5, z, r * 1.2 * (0.6 + 0.4 * f), WHITE, (1 - f) ** 2 * 0.9);
      motes.flush();
    },
    fail: () => 0,
    dispose() { mat.dispose(); raysMat.dispose(); raysGeo.dispose(); motes.dispose(); },
  };
}

// ---------- Great Rune ----------

export const RUNE = { inner: 0.8, outer: 0.95, glyphs: 24, shards: 18, dur: 1.8, motes: 30 };

/** How much of the ring is drawn at k of the cast, in radians: a full turn as the cast ends. */
export const runeSweep = (k: number) => clamp01(k) * TAU;

function runeMaterial(colour: string, seed: number) {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(colour) }, sweep: { value: 0 }, fade: { value: 1 }, flare: { value: 0 }, seed: { value: seed % 50 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float sweep; uniform float fade; uniform float flare; uniform float seed; varying vec2 vUv;
      float hash(float n) { return fract(sin(n * 12.9898 + seed) * 43758.5453); }
      float line(float d, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(d)); }
      void main() {
        float rho = vUv.x, a = vUv.y;
        float lo = ${RUNE.inner.toFixed(2)}, hi = ${RUNE.outer.toFixed(2)};
        // two circles, and between them a glyph in each cell: a stroke across, and one of a few angled marks
        float ink = line(rho - lo, 0.012) + line(rho - hi, 0.014);
        float cells = ${RUNE.glyphs.toFixed(1)}, c = floor(a * cells), f = fract(a * cells);
        float v = (rho - lo) / (hi - lo);
        if (v > 0.12 && v < 0.88) {
          float pick = hash(c);
          float g = line(f - 0.5, 0.07);
          if (pick < 0.33) g += line(f - 0.5 - (v - 0.5) * 0.7, 0.07);
          else if (pick < 0.66) g += line(f - 0.2 - v * 0.6, 0.07) * step(v, 0.6);
          else g += line(v - 0.5, 0.08) * step(0.3, f) * step(f, 0.7);
          ink += g * step(0.25, f) * step(f, 0.75);
        }
        ink = clamp(ink, 0.0, 1.0);
        // only what the sweep has reached is drawn, brightest at the pen
        float drawn = step(a, sweep);
        float pen = (1.0 - smoothstep(0.0, 0.04, sweep - a)) * drawn * step(sweep, 0.999);
        float a2 = ink * drawn * (0.55 + 0.45 * pen + flare * 1.5) * fade;
        gl_FragColor = vec4(mix(tint, vec3(1.0), 0.3 * pen + 0.5 * flare) * 1.4, a2);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** The ring of runes draping the ground round wherever the target stands. Redraped only when the target has moved. */
function runeRing(r: number, ground: Ground, seed: number) {
  const mat = runeMaterial(lookOf('energy').glow, seed), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  let lx = NaN, lz = NaN;
  return {
    mesh, mat,
    at(x: number, z: number) {
      if (Math.hypot(x - lx, z - lz) < 0.5) return;
      mesh.geometry.dispose();
      mesh.geometry = discGeometry(x, z, r, ground);
      lx = x; lz = z;
    },
    dispose() { mesh.geometry.dispose(); mat.dispose(); },
  };
}

function runeBuild(target: () => THREE.Vector3, castDur: number, r: number, ground: Ground, seed: number): BigFx {
  const ring = runeRing(r, ground, seed);
  let failedAt = -1;
  const fx: BigFx = {
    obj: ring.mesh, dur: castDur,
    update(t) {
      const p = target(), k = failedAt >= 0 ? failedAt / castDur : t / castDur;
      ring.at(p.x, p.z);
      ring.mat.uniforms.sweep.value = runeSweep(k) / TAU;
      ring.mat.uniforms.fade.value = failedAt >= 0 ? 1 - clamp01((t - failedAt) / FIZZLE) : 1;
    },
    fail(t) { failedAt = Math.min(t, castDur); fx.dur = t + FIZZLE; return FIZZLE; },
    dispose() { ring.dispose(); },
  };
  return fx;
}

let runeShardGeo: THREE.BufferGeometry | null = null;
let runeShardMat: THREE.MeshBasicMaterial | null = null;

function runeImpact(x: number, z: number, r: number, ground: Ground, seed: number): BigFx {
  const L = lookOf('energy'), ring = runeRing(r, ground, seed);
  ring.at(x, z);
  ring.mat.uniforms.sweep.value = 1;
  runeShardGeo ??= Object.assign(new THREE.OctahedronGeometry(0.5, 0).scale(0.35, 1.3, 0.12), { userData: { shared: true } });
  runeShardMat ??= new THREE.MeshBasicMaterial({ color: c1.set(L.glow).lerp(WHITE, 0.35) });
  const shards = new THREE.InstancedMesh(runeShardGeo, runeShardMat, RUNE.shards);
  shards.frustumCulled = false;
  shards.renderOrder = 5;
  const motes = new Motes(RUNE.motes), obj = new THREE.Group();
  obj.add(ring.mesh, shards, motes.points);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  const glow = new THREE.Color(L.glow), core = new THREE.Color(L.core);
  const rr = r * (RUNE.inner + RUNE.outer) / 2;
  return {
    obj, dur: RUNE.dur,
    update(t) {
      ring.mat.uniforms.flare.value = Math.max(0, 1 - t / 0.35);
      ring.mat.uniforms.fade.value = 1 - clamp01((t - 0.25) / 0.6);
      for (let i = 0; i < RUNE.shards; i++) {
        const a = (i + rnd(i, seed + 1) * 0.6) / RUNE.shards * TAU, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        const u = clamp01((t - 0.08 * rnd(i, seed + 2)) / (RUNE.dur * 0.85));
        const up = ease(u) * (3 + 4 * rnd(i, seed + 3));
        e.set(u * 5 * (rnd(i, seed + 4) - 0.5), -a, u * 6 * (rnd(i, seed + 5) - 0.5));
        q.setFromEuler(e);
        s.setScalar(u >= 1 ? 0 : (0.8 + 0.6 * rnd(i, seed + 6)) * (1 - u * u));
        m.compose(v1.set(px + Math.cos(a) * u * 1.2, ground(px, pz) + 0.3 + up, pz + Math.sin(a) * u * 1.2), q, s);
        shards.setMatrixAt(i, m);
      }
      shards.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < RUNE.motes; i++) {
        const u = clamp01(t / (0.6 + 0.6 * rnd(i, seed + 7)));
        if (u >= 1) { motes.hide(i); continue; }
        const a = rnd(i, seed + 8) * TAU, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        motes.put(i, px, ground(px, pz) + 0.2 + u * 2.5, pz, 0.4 * (1 - u), c1.copy(core).lerp(glow, u), (1 - u) * 0.9);
      }
      motes.flush();
    },
    fail: () => 0,
    dispose() { ring.dispose(); shards.dispose(); motes.dispose(); },
  };
}

// ---------- the scene's way in ----------

/** The build-up while a big spell is cast, if it has one (Hailstorm's comes all at the end). */
export function bigBuild(ab: string, target: () => THREE.Vector3, castDur: number, r: number, ground: Ground, seed: number): BigFx | null {
  switch (ab) {
    case 'meteor': return meteorBuild(target, castDur, seed);
    case 'dawnstrike': return dawnBuild(target, castDur, seed);
    case 'great_rune': return runeBuild(target, castDur, r, ground, seed);
    default: return null;
  }
}

/** The arrival of a big spell at (x, z) over radius r. */
export function bigImpact(ab: string, x: number, z: number, r: number, ground: Ground, seed: number): BigFx | null {
  switch (ab) {
    case 'meteor': return meteorImpact(x, z, r, ground, seed);
    case 'hailstorm': return hailImpact(x, z, r, ground, seed);
    case 'dawnstrike': return dawnImpact(x, z, r, ground, seed);
    case 'great_rune': return runeImpact(x, z, r, ground, seed);
    default: return null;
  }
}
