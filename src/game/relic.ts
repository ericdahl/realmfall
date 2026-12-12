/**
 * The Taskmaster's relic recoveries: go to one of the homeland's ruins, search it, fight off the
 * guardians that rise when you do, and bring the relic home. Searching is a survey's quiet
 * standing still, inside the ruin; the guardians are the hero's level and fight to the death.
 */
import { MOB_BY_ID, mobXp } from './data';
import { homeLevel, siteById, type RealmId } from './geo';
import { ruinObstacle, type Ruin } from './landmarks';
import { Rng } from './rng';
import { compass } from './survey';
import type { Relic } from './types';
import { dist, segDist, type World } from './world';

/** From this level the Taskmaster has relics to be recovered. */
export const RELIC_FROM = 5;
/** The share of visits a recovery is on offer, when there is a ruin fit for the hero. */
export const RELIC_CHANCE = 0.5;
/** How far the ruin's country may be below the hero's level, and above it. */
export const RELIC_LEVELS: readonly [number, number] = [-8, 5];
/** How long the search takes, standing still with no fighting, and how near the spot. */
export const SEARCH_TIME = 4, SEARCH_REACH = 3;
/** How long since the last blow before a search can begin. */
const QUIET = 5;
/** Walk this far from the ruin while its guardians stand and they sink back, the search undone. */
export const GUARD_LEASH = 60;
/** A recovery pays this much more than a cull, and an item now and then. */
export const RELIC_SHARE = 1.2, RELIC_ITEM = 0.4;
const CULL_KILLS = 6.5;

/** Who guards each realm's ruins. */
export const GUARDIANS: Record<RealmId, [string, string]> = {
  0: ['skeleton', 'wight'],
  1: ['spriggan', 'wisp'],
  2: ['ice_crawler', 'ice_wraith'],
};
/** What each realm's ruins hold. */
const RELICS: Record<RealmId, string[]> = {
  0: ['a knight’s reliquary', 'a chapter-house seal', 'a silver chalice', 'a herald’s horn'],
  1: ['a heartwood token', 'a moonstone torc', 'an ogham staff', 'a mistglass phial'],
  2: ['a rune-carved horn', 'a jarl’s arm-ring', 'a whalebone saga-stick', 'a frost-iron key'],
};

export function relicPay(level: number) {
  return { xp: Math.round(mobXp(level) * CULL_KILLS * 0.8 * RELIC_SHARE), copper: Math.round((level * 40 + 60) * 1.5) };
}

/** How many guardians rise for a hero of this level. */
export const guardianCount = (_level: number) => 2;

/** The ruin's level: that of the country it stands in. */
export function ruinLevel(r: Ruin) {
  if (r.realm === -1) return 99;
  const town = siteById(`town${r.realm}`);
  return homeLevel(Math.hypot(r.x - town.x, r.z - town.z));
}

/**
 * Where in a ruin to search: its middle, when that is inside it (a tower or a chapel); otherwise
 * the nearest open ground to its middle, clear of its stones.
 */
export function searchSpot(r: Ruin) {
  const o = ruinObstacle(r);
  const clear = (x: number, z: number) => o.walls.every((w) => segDist(x, z, w.ax, w.az, w.bx, w.bz) > w.pad + 1);
  if (o.inside?.(r.x, r.z) && clear(r.x, r.z)) return { x: r.x, z: r.z };
  for (let d = 1.5; d < 12; d += 0.5) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d;
      if (clear(x, z)) return { x, z };
    }
  }
  return { x: r.x, z: r.z };
}

export class RelicMission {
  private watch: { from: number; until: number; x: number; z: number } | null = null;
  /** the guardians standing, by id, while the fight for the relic is on */
  guardians: number[] = [];

  constructor(private w: World) {}

  /** The hero's recovery, if that is their task. */
  task(): Relic | null {
    const t = this.w.char?.task;
    return t?.kind === 'relic' ? t : null;
  }

  /** The ruins of the hero's homeland fit for them now. */
  ruins() {
    const ch = this.w.char;
    if (!ch) return [];
    const [lo, hi] = RELIC_LEVELS;
    return this.w.landmarks.filter((r) => r.realm === ch.realm && ruinLevel(r) >= ch.level + lo && ruinLevel(r) <= ch.level + hi);
  }

  /** A recovery for the hero as they are now, on some visits and not others. */
  offer(): Relic | null {
    const w = this.w, ch = w.char;
    if (!ch || ch.level < RELIC_FROM) return null;
    const rng = new Rng(w.seed + ch.kills * 13 + ch.level * 7 + 41);
    if (!rng.chance(RELIC_CHANCE)) return null;
    const fit = this.ruins();
    if (!fit.length) return null;
    const r = rng.pick(fit);
    const town = siteById(`town${ch.realm}`), at = searchSpot(r);
    return {
      kind: 'relic', ruin: r.id, ruinName: r.name, relic: rng.pick(RELICS[ch.realm]), ...at,
      heading: compass(r.x - town.x, r.z - town.z), found: false, ...relicPay(ch.level),
    };
  }

  /** What the Taskmaster says of it. */
  static clue(t: Relic) {
    return `There is ${t.relic} in ${t.ruinName}, ${t.heading} of town.`;
  }

  private near() {
    const p = this.w.player, t = this.task();
    return !!p && !p.dead && !!t && !t.found && !this.guardians.length && dist(p, t) <= SEARCH_REACH;
  }

  prompt() {
    if (this.watch) return 'Searching the ruin…';
    return this.near() ? `Search ${this.task()!.ruinName}` : '';
  }

  /** How far through the search the hero is, from 0 to 1; null when not searching. */
  progress() {
    return this.watch ? Math.max(0, Math.min(1, (this.w.t - this.watch.from) / SEARCH_TIME)) : null;
  }

  /** The guardians still standing. */
  standing() {
    return this.guardians.map((id) => this.w.get(id)).filter((e) => e && !e.dead).length;
  }

  tracker() {
    const p = this.w.player, t = this.task();
    if (!p || !t) return '';
    if (t.found) return `${cap(t.relic)} from ${t.ruinName}: in hand.<br><i>Return to the Taskmaster.</i>`;
    if (this.guardians.length) return `Fight off the guardians of ${t.ruinName}: ${this.standing()} left`;
    return `Search ${t.ruinName}, ${t.heading} of town, for ${t.relic} · ${Math.round(dist(p, t))} m`;
  }

  /** F at the spot: start searching. True if the key was the search's to take. */
  interact() {
    const w = this.w, p = w.player;
    if (this.watch) return true;
    if (!p || !this.near()) return false;
    if (w.t - p.lastCombat < QUIET) {
      w.log('You can’t search in the middle of a fight!', 'error');
      return true;
    }
    this.watch = { from: w.t, until: w.t + SEARCH_TIME, x: p.x, z: p.z };
    w.log('You search the old stones. Keep still.', 'system');
    return true;
  }

  private spoil(why: string) {
    this.watch = null;
    this.w.log(why, 'error');
  }

  /** The search is done: the relic is found, and its guardians rise round the hero. */
  private rise() {
    const w = this.w, p = w.player!, t = this.task()!, ch = w.char!;
    const kinds = GUARDIANS[ch.realm], n = guardianCount(ch.level);
    const rng = new Rng(w.seed + ch.kills * 17 + Math.round(w.t));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(0, 1), d = rng.range(6, 8);
      const g = w.makeMob(MOB_BY_ID[kinds[i % 2]], Math.max(1, ch.level - 1 - i), t.x + Math.cos(a) * d, t.z + Math.sin(a) * d);
      g.stealthed = false;
      g.y = w.geo.standY(g.x, g.z);
      w.add(g);
      g.target = p.id;
      g.ai.mode = 'combat';
      g.threat.set(p.id, 10);
      this.guardians.push(g.id);
    }
    w.log(`You find ${t.relic}, and the ruin’s guardians rise to take it back!`, 'hit-in');
  }

  /** The guardians sink back into the stones, the relic with them: the search must be made again. */
  private sink(why: string) {
    for (const id of this.guardians) {
      const g = this.w.get(id);
      if (g && !g.dead) this.w.remove(g);
    }
    this.guardians = [];
    if (why) this.w.log(why, 'error');
  }

  /** Every tick: the search, and the fight for the relic. */
  update() {
    const w = this.w, p = w.player, t = this.task();
    if (!t || t.found) {
      this.watch = null;
      if (this.guardians.length) this.sink('');
      return;
    }
    const k = this.watch;
    if (k) {
      if (!p || p.dead) { this.watch = null; return; }
      if (p.lastCombat > k.from) return this.spoil('The fight spoils your search. Try again when it is quiet.');
      if (Math.hypot(p.x - k.x, p.z - k.z) > 0.05) return this.spoil('You moved, and lost your place. Stand still to search.');
      if (w.t < k.until) return;
      this.watch = null;
      this.rise();
      return;
    }
    if (!this.guardians.length) return;
    if (!p || p.dead) return this.sink(`The guardians of ${t.ruinName} sink back into the stones with ${t.relic}.`);
    if (dist(p, t) > GUARD_LEASH) return this.sink(`You left ${t.ruinName}, and its guardians sink back into the stones with ${t.relic}.`);
    if (this.standing()) return;
    this.guardians = [];
    t.found = true;
    w.log(`The guardians of ${t.ruinName} are beaten. Take ${t.relic} to the Taskmaster.`, 'system');
    w.taskMet();
  }

  /** The task is over (handed in, given up, or the hero gone): no search, no guardians. */
  clear() {
    this.watch = null;
    if (this.guardians.length) this.sink('');
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
