/**
 * Where the frontier is fighting, as the war map shows it: crossed swords at roughly where a fight
 * is, small, medium or large by how many are in it. The map is told late and in broad strokes:
 * fights are snapped to a coarse grid, the markers change only every half minute to a minute, and
 * one stays up a while after its fight is over. A marker names no realm, number or kind of group.
 */
import { FRONTIER_R, KEEP_HALF } from './geo';
import { Rng } from './rng';
import type { Entity, Kind, Team } from './types';
import type { World } from './world';

export type BattleSize = 'small' | 'medium' | 'large';

export interface BattleMarker {
  /** the middle of the grid cell the fight was in */
  x: number;
  z: number;
  size: BattleSize;
  /** when the map last heard of fighting here */
  seen: number;
}

/** How coarse the map's idea of where a fight is. */
export const BATTLE_GRID = 60;
/** The map hears news between every this many seconds and the next. */
export const BATTLE_POST: [number, number] = [30, 60];
/** A marker stands this long after the map last heard of its fight, fading from `BATTLE_FADE` on. */
export const BATTLE_FADE = 30, BATTLE_GONE = 75;
/** The fewest fighting it takes to be called a fight, and where medium and large fights begin. */
export const BATTLE_MIN = 3, BATTLE_MEDIUM = 8, BATTLE_LARGE = 16;
/** Seconds since someone last struck or was struck for them still to count as fighting. */
const FIGHTING = 2;
/** How close together fighters count as one fight. */
const LINK = 25;
/** Fights round a keep are marked on the keep itself. */
const KEEP_ZONE = KEEP_HALF + 45;
const FIGHTERS = new Set<Kind>(['player', 'soldier', 'guard', 'lord', 'adventurer', 'companion']);

export function battleSize(n: number): BattleSize {
  return n >= BATTLE_LARGE ? 'large' : n >= BATTLE_MEDIUM ? 'medium' : 'small';
}

/** The middle of the grid cell a point falls in. */
export function snapToGrid(v: number) {
  return (Math.floor(v / BATTLE_GRID) + 0.5) * BATTLE_GRID;
}

/** Shared fade for the map and the lights over the same reported area. */
export function battleFade(m: BattleMarker, now: number) {
  const age = now - m.seen;
  return Math.max(0, Math.min(1, 1 - (age - BATTLE_FADE) / (BATTLE_GONE - BATTLE_FADE)));
}

export class Battles {
  private w: World;
  private rng: Rng;
  private markerMap = new Map<string, BattleMarker>();
  /** fights sampled since the last post: the most fighting seen in each cell */
  private pending = new Map<string, { x: number; z: number; peak: number }>();
  /** when the map last took news, and when it next will */
  postedAt = -Infinity;
  private nextPost: number;

  constructor(w: World) {
    this.w = w;
    this.rng = new Rng(w.seed * 53 + 11);
    this.nextPost = this.rng.range(...BATTLE_POST);
  }

  /** The fights the war map shows now. */
  get markers(): BattleMarker[] {
    return [...this.markerMap.values()].filter((m) => this.w.t - m.seen < BATTLE_GONE);
  }

  /** How strongly a marker shows, from 1 down to nothing as its news grows old. */
  fade(m: BattleMarker) {
    return battleFade(m, this.w.t);
  }

  /** The fights going on now, each as its fighters' middle and how many are in it. */
  fights(): { x: number; z: number; count: number; sides: Set<Team> }[] {
    const w = this.w;
    const fighting = w.list.filter((e) => FIGHTERS.has(e.kind) && !e.dead && w.t - e.lastCombat <= FIGHTING
      && Math.hypot(e.x, e.z) < FRONTIER_R && w.keeps.every((k) => Math.hypot(e.x - k.site.x, e.z - k.site.z) > KEEP_ZONE));
    // join fighters standing close together into one fight
    const root = fighting.map((_, i) => i);
    const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
    for (let i = 0; i < fighting.length; i++) {
      for (let j = i + 1; j < fighting.length; j++) {
        if (Math.hypot(fighting[i].x - fighting[j].x, fighting[i].z - fighting[j].z) <= LINK) root[find(i)] = find(j);
      }
    }
    const groups = new Map<number, Entity[]>();
    fighting.forEach((e, i) => {
      const r = find(i);
      const g = groups.get(r);
      if (g) g.push(e); else groups.set(r, [e]);
    });
    const out: { x: number; z: number; count: number; sides: Set<Team> }[] = [];
    for (const g of groups.values()) {
      const sides = new Set<Team>(g.map((e) => e.realm));
      if (g.length < BATTLE_MIN || sides.size < 2) continue;
      out.push({ x: g.reduce((s, e) => s + e.x, 0) / g.length, z: g.reduce((s, e) => s + e.z, 0) / g.length, count: g.length, sides });
    }
    return out;
  }

  /** Samples the fighting; once a second. */
  everySecond() {
    const w = this.w;
    for (const f of this.fights()) {
      const x = snapToGrid(f.x), z = snapToGrid(f.z), key = `${x},${z}`;
      const cell = this.pending.get(key);
      if (cell) cell.peak = Math.max(cell.peak, f.count);
      else this.pending.set(key, { x, z, peak: f.count });
    }
    if (w.t < this.nextPost) return;
    this.postedAt = w.t;
    this.nextPost = w.t + this.rng.range(...BATTLE_POST);
    for (const [key, m] of this.markerMap) if (w.t - m.seen >= BATTLE_GONE) this.markerMap.delete(key);
    for (const [key, cell] of this.pending) this.markerMap.set(key, { x: cell.x, z: cell.z, size: battleSize(cell.peak), seen: w.t });
    this.pending.clear();
  }
}
