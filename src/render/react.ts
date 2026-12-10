import type * as THREE from 'three';

/**
 * How a body answers a blow, drawn over whatever the rig is doing: it recoils from a hit (harder on a
 * crit), is shoved back and stumbles from a bash or a charge, braces behind a block, twists from a
 * parry, sways while stunned, and is thrown back by a heavy killing blow. All of it moves the rig's
 * body group (its feet stay where the simulation has them), so it costs no draw calls and works on
 * the sculpted models and the built ones alike. Knockback is only drawn: the simulation doesn't move
 * anyone. Times are game time, so a paused world holds the pose.
 */
export type Jolt = 'flinch' | 'knock' | 'block' | 'parry' | 'throw';

export interface Hit {
  kind: Jolt;
  /** when it landed (game seconds) */
  at: number;
  /** the way it pushes, in the world: a unit vector away from whoever struck */
  x: number;
  z: number;
  /** how hard: radians of lean for a flinch */
  mag: number;
}

export const FLINCH = { out: 0.06, back: 0.28, min: 0.07, max: 0.18, crit: 1.5, slide: 0.35 };
export const KNOCK = { out: 0.14, hold: 0.12, back: 0.65, dist: 0.6, tilt: 0.28 };
export const BRACE = { dur: 0.3, tilt: 0.06 };
export const PARRY = { dur: 0.32, twist: 0.45 };
export const THROW = { dur: 0.35, dist: 0.9 };
export const STAGGER = { sway: 0.13, nod: 0.08 };

/** How big a flinch a hit of `amount` is on a body of `maxHp`. */
export function flinchMag(amount: number, maxHp: number, crit: boolean) {
  const m = Math.min(FLINCH.max, Math.max(FLINCH.min, FLINCH.min + 0.5 * amount / Math.max(1, maxHp)));
  return m * (crit ? FLINCH.crit : 1);
}

/** Notes a blow on a rig's list of recent ones, pushing away from (fx, fz) towards (tx, tz). */
export function jolt(list: Hit[], kind: Jolt, at: number, fx: number, fz: number, tx: number, tz: number, mag = 0) {
  let x = tx - fx, z = tz - fz;
  const d = Math.hypot(x, z);
  if (d < 1e-3) { x = 1; z = 0; } else { x /= d; z /= d; }
  // a body can only be shoved back one way at once: the newest knock or throw wins
  if (kind === 'knock' || kind === 'throw') for (let i = list.length - 1; i >= 0; i--) if (list[i].kind === kind) list.splice(i, 1);
  list.push({ kind, at, x, z, mag });
  if (list.length > 6) list.shift();
}

const ease = (t: number) => t * t * (3 - 2 * t);
/** Up over `out` seconds, then back down over `back`. */
const pulse = (t: number, out: number, back: number, hold = 0) =>
  t < 0 ? 0 : t < out ? ease(t / out) : t < out + hold ? 1 : Math.max(0, 1 - ease(Math.min(1, (t - out - hold) / back)));

export interface Pose {
  /** slide in the body's own frame: x forward, z to its side */
  px: number;
  pz: number;
  /** lean (radians) about its own x and z axes, and twist about y */
  rx: number;
  rz: number;
  ry: number;
}

/**
 * The offset a rig's body takes at `now`, facing `facing`, from its recent blows. A dead body only
 * keeps the throw of a killing blow; a stunned one sways. Old blows are dropped from the list.
 */
export function pose(list: Hit[], now: number, facing: number, stunned: boolean, dead: boolean, out: Pose): Pose {
  out.px = out.pz = out.rx = out.rz = out.ry = 0;
  const c = Math.cos(facing), s = Math.sin(facing);
  let wx = 0, wz = 0, twist = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const h = list[i], t = now - h.at;
    if (t > 2 || t < -1) { list.splice(i, 1); continue; }
    if (h.kind === 'throw') {
      const k = ease(Math.min(1, Math.max(0, t) / THROW.dur)) * THROW.dist;
      wx += h.x * k; wz += h.z * k;
      continue;
    }
    if (dead) continue;
    if (h.kind === 'flinch') {
      const k = pulse(t, FLINCH.out, FLINCH.back);
      wx += h.x * k * h.mag * FLINCH.slide; wz += h.z * k * h.mag * FLINCH.slide;
      leanDir(out, h, k * h.mag);
    } else if (h.kind === 'knock') {
      const k = pulse(t, KNOCK.out, KNOCK.back, KNOCK.hold);
      wx += h.x * k * KNOCK.dist; wz += h.z * k * KNOCK.dist;
      // it stumbles: rocks back, then pitches forward a little as it catches itself
      const back = t < KNOCK.out + KNOCK.hold ? k : k - 0.35 * Math.sin(Math.min(1, (t - KNOCK.out - KNOCK.hold) / KNOCK.back) * Math.PI);
      leanDir(out, h, back * KNOCK.tilt);
    } else if (h.kind === 'block') {
      leanDir(out, h, pulse(t, 0.05, BRACE.dur - 0.05) * BRACE.tilt);
    } else if (h.kind === 'parry') {
      // the blade goes across: the body turns with it, away from the blow's side
      const side = -h.x * s + h.z * c;
      twist += (side >= 0 ? 1 : -1) * pulse(t, 0.07, PARRY.dur - 0.07) * PARRY.twist;
    }
  }
  if (stunned && !dead) {
    out.rz += Math.sin(now * 2.6) * STAGGER.sway;
    out.rx += Math.sin(now * 1.9 + 1) * STAGGER.nod;
  }
  out.px = wx * c + wz * s;
  out.pz = -wx * s + wz * c;
  out.ry = twist;
  return out;

  /** Leans the top of the body `a` radians along the blow's push. */
  function leanDir(o: Pose, h: Hit, a: number) {
    const lx = h.x * c + h.z * s, lz = -h.x * s + h.z * c;
    o.rz += -a * lx;
    o.rx += a * lz;
  }
}

/** Puts a pose on a rig's body. The dead keep their fall (the rig's own) and only slide. */
export function apply(body: THREE.Object3D, p: Pose, dead: boolean) {
  body.position.x = p.px;
  body.position.z = p.pz;
  if (dead) return;
  body.rotation.x = p.rx;
  body.rotation.z = p.rz;
  body.rotation.y = p.ry;
}
