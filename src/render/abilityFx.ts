/**
 * What an instant ability looks like when nothing else draws it: a burst of stars where a bash
 * lands, rings of sound thrown forward by a shout, a streak behind a leap, a ring cut round a
 * fighter who sweeps, a puff of smoke where a rogue was, and a tint for the arc of a sword style.
 * Buffs, bolts and area bursts already have their art (`spellFx.ts`); this covers the rest.
 */
import * as THREE from 'three';
import { FOCUS_RUNE, type AbilityDef } from '../game/data';
import { Motes, ball, boltGeometry, ease, lookOf, ringGeometry, ringMaterial, rnd, type SpellFx } from './spellFx';
import { PLAIN_ARC } from './impact';

export type AbilityLook = 'dash' | 'shout' | 'sweep' | 'bash' | 'vanish' | 'surge';

const has = (ab: AbilityDef, type: string) => !!ab.effects?.some((f) => f.type === type);
/** Abilities that are a voice: named for it, or a taunt. */
const VOICED = /cry|shout|howl|bellow|roar|rally|taunt|dirge/;

/**
 * Which of these an ability shows, or null if its own events already draw it: a spell that flies
 * has its bolt, a blessing its twinkles, and anything cast over an area its burst on the ground.
 */
export function abilityLook(ab: AbilityDef | undefined): AbilityLook | null {
  if (!ab || ab.kind !== 'instant') return null;
  if (has(ab, 'step')) return 'dash';
  if (has(ab, 'taunt') || VOICED.test(ab.id)) return 'shout';
  if (ab.target === 'pbaoe' && ab.school === 'melee' && (ab.power || ab.bonus !== undefined)) return 'sweep';
  if (ab.target === 'enemy' && ab.school === 'melee') return 'bash';
  if (has(ab, 'vanish') || has(ab, 'hide')) return 'vanish';
  if (ab.target === 'self' && (has(ab, 'restore') || has(ab, 'focus') || has(ab, 'purge'))) return 'surge';
  return null;
}

export const TAUNT_RED = '#ff2f1c';
/** A step through shadow leaves a dark streak, whatever school the ability is. */
export const SHADOW = '#3b2c63';
/** The colour an ability's flourish is drawn in. */
export function abilityTint(ab: AbilityDef): string {
  if (has(ab, 'taunt')) return TAUNT_RED;
  if (has(ab, 'stun')) return '#ffe08a';
  const back = ab.effects?.find((f) => f.type === 'restore') as { what?: string } | undefined;
  if (back) return back.what === 'power' ? '#8fb8ff' : back.what === 'hp' ? '#7dff9a' : '#f2d98a';
  if (has(ab, 'purge')) return '#ffffff';
  return ab.school === 'melee' || ab.school === 'ranged' ? '#f6ead0' : lookOf(ab.school).glow;
}

/** A sword style cuts a wider arc than a plain blow, tinted by what it leaves on its victim. */
export function styleArc(ab: AbilityDef | undefined): { tint: string; wide: number } {
  if (!ab || ab.kind !== 'style') return { tint: PLAIN_ARC, wide: 1 };
  if (has(ab, 'stun')) return { tint: '#ffe08a', wide: 1.2 };
  if (has(ab, 'dot')) return { tint: '#ff7a66', wide: 1.2 };
  if (has(ab, 'snare')) return { tint: '#9fd0ff', wide: 1.2 };
  // an opener or a finisher: nothing left behind, only a harder blow
  return { tint: '#ffffff', wide: 1.3 };
}

const WHITE = new THREE.Color('#ffffff'), c1 = new THREE.Color(), v1 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export const BASH = { dur: 0.45, sparks: 10, reach: 1.1 };

/** A bash landing: a star that flares and is gone, and sparks thrown from it. `at` is where it struck. */
export function bashFx(colour: string, at: () => THREE.Vector3, seed = 0): SpellFx {
  const tint = new THREE.Color(colour);
  const mat = new THREE.MeshBasicMaterial({ color: c1.copy(tint).lerp(WHITE, 0.5).getHex(), transparent: true, depthWrite: false });
  const star = new THREE.Mesh(boltGeometry('star'), mat), motes = new Motes(BASH.sparks + 1);
  star.renderOrder = 5;
  const obj = new THREE.Group();
  obj.add(star, motes.points);
  return {
    obj, dur: BASH.dur,
    update(k) {
      const p = at(), e = ease(k);
      star.position.copy(p);
      star.rotation.set(0, seed, k * 2.5);
      star.scale.setScalar(0.6 + 2.2 * e);
      mat.opacity = (1 - k) ** 1.5;
      for (let i = 0; i < BASH.sparks; i++) {
        ball(i, seed, v1);
        const far = (0.4 + 0.6 * rnd(i, seed + 3)) * BASH.reach * e;
        motes.put(i, p.x + v1.x * far, p.y + v1.y * far * 0.7 - k * k * 0.5, p.z + v1.z * far, 0.22 * (1 - k * 0.6), c1.copy(tint).lerp(WHITE, 0.3), 1 - k);
      }
      motes.put(BASH.sparks, p.x, p.y, p.z, 1.6 - 0.6 * k, tint, (1 - k) ** 2 * 0.7);
      motes.flush();
    },
    dispose() { mat.dispose(); motes.dispose(); },
  };
}

export const SHOUT = { dur: 0.7, rings: 3, reach: 3.2, wide: 1.5 };

/** A shout: rings of sound thrown forward from the mouth, each wider and fainter than the last. */
export function shoutFx(colour: string, mouth: () => THREE.Vector3, facing: () => number): SpellFx {
  const mats = Array.from({ length: SHOUT.rings }, () => ringMaterial(colour));
  const rings = mats.map((m) => new THREE.Mesh(ringGeometry(), m));
  const obj = new THREE.Group(), dir = new THREE.Vector3();
  for (const r of rings) { r.frustumCulled = false; obj.add(r); }
  return {
    obj, dur: SHOUT.dur,
    update(k) {
      const p = mouth(), f = facing();
      dir.set(Math.cos(f), 0, Math.sin(f));
      rings.forEach((r, i) => {
        // one after another, a moment apart
        const t = Math.min(1, Math.max(0, (k - i * 0.16) / (1 - (SHOUT.rings - 1) * 0.16)));
        r.visible = t > 0 && t < 1;
        r.position.copy(p).addScaledVector(dir, 0.3 + ease(t) * (SHOUT.reach - 0.3));
        r.quaternion.setFromUnitVectors(UP, dir);
        r.scale.setScalar(0.25 + ease(t) * (SHOUT.wide - 0.25));
        mats[i].uniforms.fade.value = (1 - t) ** 1.3 * 0.9;
      });
    },
    dispose() { for (const m of mats) m.dispose(); },
  };
}

export const DASH = { dur: 0.45, motes: 16 };

/** A leap or a step through shadow: a streak left along the way, fading from where it began. */
export function dashFx(colour: string, from: THREE.Vector3, to: () => THREE.Vector3, height: number, seed = 0, dark = false): SpellFx {
  const tint = new THREE.Color(colour), motes = new Motes(DASH.motes), start = from.clone();
  return {
    obj: motes.points, dur: DASH.dur,
    update(k) {
      const end = to();
      for (let i = 0; i < DASH.motes; i++) {
        const along = (i + rnd(i, seed + 1)) / DASH.motes;
        // the far end of the streak outlasts the near end
        const a = Math.min(1, Math.max(0, (along + 0.35 - k * 1.35) / 0.35));
        if (a <= 0) { motes.hide(i); continue; }
        v1.lerpVectors(start, end, along);
        motes.put(i, v1.x + (rnd(i, seed + 2) - 0.5) * 0.4, v1.y + height * (0.25 + 0.5 * rnd(i, seed + 3)), v1.z + (rnd(i, seed + 4) - 0.5) * 0.4,
          0.5 + 0.4 * rnd(i, seed + 5), tint, a * 0.8, dark ? 0.35 : 0.85);
      }
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}

export const SWEEP = { dur: 0.4 };

/** A blow swung all the way round: a ring cut at the waist, out to the reach of the weapon. */
export function sweepFx(colour: string, feet: () => THREE.Vector3, height: number, reach: number): SpellFx {
  const mat = ringMaterial(colour), ring = new THREE.Mesh(ringGeometry(), mat);
  ring.frustumCulled = false;
  return {
    obj: ring, dur: SWEEP.dur,
    update(k) {
      const p = feet();
      ring.position.set(p.x, p.y + height * 0.55, p.z);
      ring.rotation.y = -k * 5;
      ring.scale.setScalar(0.6 + ease(k) * (reach - 0.6));
      mat.uniforms.fade.value = (1 - k) ** 1.2;
    },
    dispose() { mat.dispose(); },
  };
}

export const SMOKE = { dur: 1, puffs: 12, wide: 1.1 };
const SOOT = new THREE.Color('#5d5a63');

/** Where someone went out of sight: smoke that swells, rises and thins. */
export function smokeFx(feet: THREE.Vector3, height: number, seed = 0): SpellFx {
  const motes = new Motes(SMOKE.puffs), at = feet.clone();
  return {
    obj: motes.points, dur: SMOKE.dur,
    update(k) {
      for (let i = 0; i < SMOKE.puffs; i++) {
        const a = rnd(i, seed + 1) * Math.PI * 2, out = SMOKE.wide * rnd(i, seed + 2) * ease(k);
        motes.put(i, at.x + Math.cos(a) * out, at.y + height * (0.2 + 0.7 * rnd(i, seed + 3)) + k * 0.6, at.z + Math.sin(a) * out,
          (0.8 + 0.7 * rnd(i, seed + 4)) * (0.6 + 0.8 * k), SOOT, 0.55 * Math.sin(Math.min(1, k * 4) * Math.PI / 2) * (1 - k), 0);
      }
      motes.flush();
    },
    dispose() { motes.dispose(); },
  };
}

/** Broken double arcs and angular strokes. Sample both edges to follow ramps and slopes.
 * The gaps and open centre leave hostile floor warnings visible. */
export function focusEngraving(x: number, z: number, floor: (x: number, z: number) => number | null) {
  const vertices: number[] = [], colors: number[] = [];
  const ink = new THREE.Color('#12395f'), frost = new THREE.Color('#80ebff'), silver = new THREE.Color('#ebfdff');
  const r = FOCUS_RUNE.radius;
  type Point = [number, number];
  const polar = (a: number, d: number): Point => [x + Math.cos(a) * d, z + Math.sin(a) * d];
  function stroke([ax, az]: Point, [bx, bz]: Point, width: number, color: THREE.Color) {
    const length = Math.hypot(bx - ax, bz - az);
    const u = (bz - az) / length, v = (ax - bx) / length;
    const point = (a: number, b: number, d: number) => {
      const px = a + u * d, pz = b + v * d, y = floor(px, pz);
      return y === null ? null : [px, y + 0.11, pz];
    };
    const a = point(ax, az, -width), b = point(ax, az, width);
    const c = point(bx, bz, width), d = point(bx, bz, -width);
    if (!a || !b || !c || !d || Math.abs(a[1] - c[1]) > length + 0.1) return;
    vertices.push(...a, ...b, ...c, ...c, ...d, ...a);
    for (const shade of [ink, color, color, color, ink, ink]) colors.push(shade.r, shade.g, shade.b);
  }
  const step = Math.PI / 4;
  for (let i = 0; i < 8; i++) {
    const a = i * step;
    for (let j = 1; j < 9; j++) {
      const start = a + j * step / 10, end = start + step / 10;
      stroke(polar(start, r - 0.05), polar(end, r - 0.05), 0.047, frost);
      if (j > 2 && j < 8) stroke(polar(start, r - 0.19), polar(end, r - 0.19), 0.025, silver);
    }
    const tip = polar(a, r), base = polar(a, r - 0.62);
    for (const side of [-1, 1]) {
      const edge = polar(a + side * 0.058, r - 0.28);
      stroke(tip, edge, 0.038, silver);
      stroke(edge, base, 0.038, frost);
      stroke(polar(a, r - 0.88), polar(a + side * 0.082, r - 0.67), 0.04, frost);
    }
    stroke(base, polar(a, r - 1.15), 0.04, silver);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false, forceSinglePass: true,
  }));
}
