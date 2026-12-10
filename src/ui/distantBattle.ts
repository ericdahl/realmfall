/**
 * A battle heard from afar: the fights of the war, wherever they are within earshot, as one sound
 * of steel, shouts and drums, quieter and more muffled the farther off, from the side it lies on.
 * A skirmish is a murmur and a siege a roar. Close in, the fight's own blows take over and this
 * fades out, so nothing is heard twice.
 *
 * What is fighting comes from the simulation (`World.battles` and the keeps under attack); how it
 * sounds from where the hero stands is worked out here, away from any sound, and `audio.ts` plays it.
 */
import { KEEP_HALF } from '../game/geo';
import type { Kind } from '../game/types';
import type { World } from '../game/world';

export const FAR = {
  /** heard no farther than this */
  reach: 600,
  /** the hero's own hearing of a fight's blows (`HEAR` in sounds.ts): this fades out over `handover` m outside it */
  hear: 32, handover: 28,
  /** at this distance or nearer a fight is heard at full strength; farther, it falls away */
  full: 60, falloff: 1.1,
  /** fighters it takes to be a full-throated battle; a siege counts its fighters this much more */
  full_count: 16, siege: 1.4,
  /** the loudest the battle gets: a siege on the next hill is about as loud as hard rain */
  loudest: 0.7,
  /** the low-pass: open at `full`, closing with distance, never below `dullest` */
  bright: 3400, dullest: 380,
  /** fighters round a keep count toward its siege within this of its middle, struck or striking this recently */
  keepZone: KEEP_HALF + 45, recent: 2,
};

/** Somewhere a fight is going on, and how many are in it. */
export interface Fight { x: number; z: number; count: number; siege?: boolean }

/** How the war sounds to the hero now. */
export interface FarMix {
  /** 0 for silence */
  vol: number;
  /** -1 left to 1 right */
  pan: number;
  /** low-pass cutoff, Hz */
  lp: number;
  /** 0 a murmur to 1 a roar: how much steel and drum is in it */
  roar: number;
}

export const SILENT: FarMix = { vol: 0, pan: 0, lp: FAR.bright, roar: 0 };

const FIGHTERS = new Set<Kind>(['player', 'soldier', 'guard', 'lord', 'adventurer', 'companion']);

/** The fights the war has going: its battles in the open, and each keep being fought for. */
export function fightsOf(w: World): Fight[] {
  const out: Fight[] = w.battles.fights().map((f) => ({ x: f.x, z: f.z, count: f.count }));
  for (const k of w.keeps) {
    if (w.t - k.lastAttacked > 5) continue;
    let count = 0;
    w.near(k.site.x, k.site.z, FAR.keepZone, (e) => {
      if (FIGHTERS.has(e.kind) && !e.dead && w.t - e.lastCombat <= FAR.recent) count++;
    });
    if (count > 0) out.push({ x: k.site.x, z: k.site.z, count, siege: true });
  }
  return out;
}

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How loud one fight is from `d` metres off, before the hand-over to its own blows. */
export function fightLoudness(f: Fight, d: number) {
  if (d > FAR.reach) return 0;
  const size = Math.pow(Math.min(1.6, (f.count * (f.siege ? FAR.siege : 1)) / FAR.full_count), 0.6);
  const fall = Math.pow(FAR.full / Math.max(FAR.full, d), FAR.falloff);
  // the last stretch of earshot fades to nothing rather than stopping
  const edge = 1 - smooth(FAR.reach * 0.8, FAR.reach, d);
  return size * fall * edge;
}

/**
 * The battle as the hero hears it, standing at `x`, `z` and looking along `yaw` (the camera's heading,
 * as `setListener` has it). Every fight in earshot adds to it; the loudest decide where it comes from
 * and how muffled it is.
 */
export function farMix(fights: Fight[], x: number, z: number, yaw: number): FarMix {
  const right = { x: -Math.sin(yaw), z: Math.cos(yaw) };
  let energy = 0, panSum = 0, weight = 0, lpSum = 0, roar = 0;
  for (const f of fights) {
    const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz);
    // close in, its own blows are heard instead
    const handover = smooth(FAR.hear, FAR.hear + FAR.handover, d);
    const l = fightLoudness(f, d) * handover;
    if (l <= 0) continue;
    energy += l * l;
    const pan = d > 1 ? (dx * right.x + dz * right.z) / d : 0;
    panSum += pan * l; weight += l;
    lpSum += Math.max(FAR.dullest, FAR.bright * Math.pow(FAR.full / Math.max(FAR.full, d), 0.9)) * l;
    roar = Math.max(roar, Math.min(1, (f.count * (f.siege ? FAR.siege : 1)) / FAR.full_count) * handover);
  }
  if (weight <= 0) return { ...SILENT };
  return {
    vol: Math.min(FAR.loudest, FAR.loudest * 0.8 * Math.sqrt(energy)),
    // never quite all in one ear: a battle fills that side of the valley
    pan: Math.max(-0.85, Math.min(0.85, panSum / weight)),
    lp: lpSum / weight,
    roar,
  };
}

/**
 * How a gate breaking `d` metres off is heard: the nearer it falls, the louder the boom; far off,
 * a dull thud that comes as late as sound takes to cross the ground. Null out of earshot.
 */
export function breachHeard(d: number, pan: number) {
  if (d > FAR.reach) return null;
  const vol = Math.max(0.15, Math.min(1, Math.pow(120 / Math.max(120, d), 0.9)));
  return { vol, pan: Math.max(-0.85, Math.min(0.85, pan)), delay: d / 343, lp: Math.max(500, 6000 * Math.pow(60 / Math.max(60, d), 0.9)), wet: Math.min(0.7, 0.2 + d / 900) };
}
