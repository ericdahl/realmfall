import { mobXp } from './data';
import { FRONTIER_R, WATER_Y, homeLevel, siteById, type Geo, type RealmId } from './geo';
import { alongGateRoad } from './beacon';
import { dungeonAt } from './dungeon';
import { Rng } from './rng';
import type { Survey } from './types';
import { dist, type World } from './world';

/** The levels at which the Taskmaster has scouting work as well as a cull. */
export const SURVEY_LEVELS: readonly [number, number] = [3, 10];
/** How long the hero must stand and look, and how near the stake. */
export const SURVEY_TIME = 3, SURVEY_REACH = 4;
/** How wide a ring the war map draws round a lookout: the stretch of road to search, in metres. */
export const SURVEY_AREA = 45;
/** How long since the last blow before a survey can start: the same quiet a rogue needs to hide. */
const QUIET = 5;
/**
 * How far a stake stands from the middle of the road: off the ruts and the milestones, in plain
 * sight. The nearer ones are for where the wide shoulder is no place to stand.
 */
const ASIDES = [5, 3.6, 2.6];
/**
 * A survey pays half of what a cull of the same level does. A cull is five to eight kills, so its
 * purse is taken at the middle of that.
 */
export const SURVEY_SHARE = 0.5;
const CULL_KILLS = 6.5;

/** The lookouts on each realm's gate road, from the town outward. */
const NAMES: Record<RealmId, string[]> = {
  0: ['Shepherd’s Rise', 'Tithe Knoll', 'Greywater Reach', 'Carter’s Mile', 'Moor’s Edge'],
  1: ['Fawn’s Leap', 'Aenwy Turn', 'Mosswood Verge', 'the Green Mile', 'Thorn Verge'],
  2: ['Gull’s Rest', 'Shore Mile', 'Rimeholt Turn', 'Ravens’ Seat', 'Waste’s Edge'],
};
/** How far along the road each stands. The last is short of the gate's approach, well inside the homeland. */
const ALONG = [120, 165, 210, 255, 295];

/** The colour of each realm's pennons, as the Taskmaster would say it. */
export const PENNON: Record<RealmId, string> = { 0: 'red', 1: 'green', 2: 'blue' };

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** The compass point of a direction on the map, where north is up (toward -z). */
export function compass(dx: number, dz: number) {
  const turn = Math.atan2(dx, -dz);
  return COMPASS[((Math.round(turn / (Math.PI / 4)) % 8) + 8) % 8];
}

export interface Lookout {
  realm: RealmId;
  name: string;
  /** where the stake stands */
  x: number;
  z: number;
  /** metres from the town along the gate road */
  along: number;
  /** which shoulder of the road, to someone walking out from the town */
  side: 'left' | 'right';
  /** the monsters' level thereabouts */
  level: number;
}

/** Dry, level ground in the homeland: somewhere a stake can stand and a hero can stand by it. */
function standable(geo: Geo, x: number, z: number) {
  return geo.height(x, z) > WATER_Y + 0.35 && geo.ridge(x, z) < 0.12 && Math.hypot(x, z) > FRONTIER_R + 60;
}

/**
 * A realm's lookouts: five named spots on the shoulder of the road from its town to its gate,
 * alternating sides. One that would stand in water or on a crag is moved to the other shoulder,
 * a little way along, or in to the road's edge, so every one of them can be walked to down the road.
 */
export function lookouts(geo: Geo, realm: RealmId): Lookout[] {
  const town = siteById(`town${realm}`);
  return ALONG.map((want, i) => {
    // on a causeway the shoulders are under water: the stake comes in to the edge of the road itself
    for (const aside of ASIDES) {
      for (const shift of [0, -10, 10, -20, 20]) {
        for (const flip of [false, true]) {
          const along = want + shift, r = alongGateRoad(realm, along);
          const left = (i % 2 === 0) !== flip, s = left ? 1 : -1;
          const x = r.x + r.dz * aside * s, z = r.z - r.dx * aside * s;
          if (!standable(geo, x, z) || !standable(geo, r.x, r.z)) continue;
          return { realm, name: NAMES[realm][i], x, z, along, side: left ? 'left' as const : 'right' as const, level: homeLevel(Math.hypot(x - town.x, z - town.z)) };
        }
      }
    }
    throw new Error(`no ground for ${NAMES[realm][i]}`);
  });
}

/** What a survey of this level pays: half a cull's purse and half its experience. */
export function surveyPay(level: number) {
  return { xp: Math.round(mobXp(level) * CULL_KILLS * 0.8 * SURVEY_SHARE), copper: Math.round((level * 40 + 60) * SURVEY_SHARE) };
}

/**
 * The Taskmaster's scouting contract: walk out along the gate road to a named lookout, stand at
 * its stake and look the country over, and come back alive to say what was seen. Looking takes
 * three seconds of standing still with nobody fighting; a step or a blow spoils it and it can be
 * begun again. What has been seen is kept on the task, so it survives a reload and pays once.
 *
 * A trip takes under a minute where a cull takes several, so the work is rationed: the Taskmaster
 * wants each lookout looked at once by each hero, and the further ones only from a hero fit to
 * reach them. That is five contracts between levels 3 and 10, each worth about two fifths of a level.
 */
export class SurveyMission {
  private watch: { from: number; until: number; x: number; z: number } | null = null;
  private spots = new Map<RealmId, Lookout[]>();

  constructor(private w: World) {}

  lookouts(realm: RealmId) {
    let l = this.spots.get(realm);
    if (!l) this.spots.set(realm, l = lookouts(this.w.geo, realm));
    return l;
  }

  /** The hero's survey, if that is their task. */
  task(): Survey | null {
    const t = this.w.char?.task;
    return t?.kind === 'survey' ? t : null;
  }

  /** A contract for the hero as they are now, or nothing outside the levels it is meant for. */
  offer(): Survey | null {
    const w = this.w, ch = w.char;
    if (!ch || ch.level < SURVEY_LEVELS[0] || ch.level > SURVEY_LEVELS[1]) return null;
    // as far out as the hero is fit for and has not yet reported on, and one of the two furthest of those
    const fit = this.lookouts(ch.realm).filter((l, i) => (i === 0 || l.level <= ch.level + 1) && !ch.surveyed.includes(l.name));
    if (!fit.length) return null;
    const l = new Rng(w.seed + ch.kills * 13 + ch.level * 7 + 5).pick(fit.slice(-2));
    const town = siteById(`town${ch.realm}`);
    return {
      kind: 'survey', place: l.name, x: l.x, z: l.z, side: l.side, metres: Math.round(l.along / 10) * 10,
      heading: compass(l.x - town.x, l.z - town.z), seen: false, ...surveyPay(ch.level),
    };
  }

  /** What the Taskmaster says the hero should look for. */
  static clue(t: Survey, realm: RealmId) {
    return `Take the gate road ${t.heading} out of town, some ${t.metres} paces, to ${t.place}. There is a survey stake with a ${PENNON[realm]} pennon on the ${t.side} shoulder as you go.`;
  }

  private near() {
    const p = this.w.player, t = this.task();
    return !!p && !p.dead && !!t && !t.seen && !dungeonAt(p.x, p.z) && dist(p, t) <= SURVEY_REACH;
  }

  prompt() {
    if (this.watch) return 'Looking over the country…';
    return this.near() ? 'Survey the country from the stake' : '';
  }

  /** How far through the looking the hero is, from 0 to 1; null when not looking. */
  progress() {
    return this.watch ? Math.max(0, Math.min(1, (this.w.t - this.watch.from) / SURVEY_TIME)) : null;
  }

  tracker() {
    const p = this.w.player, t = this.task();
    if (!p || !t) return '';
    if (t.seen) return `Survey of ${t.place}: done.<br><i>Return to the Taskmaster.</i>`;
    return `Survey ${t.place}, ${t.heading} along the gate road · ${Math.round(dist(p, t))} m`;
  }

  /** F at the stake: start looking. True if the key was the survey's to take. */
  interact() {
    const w = this.w, p = w.player;
    if (this.watch) return true;
    if (!p || !this.near()) return false;
    if (w.t - p.lastCombat < QUIET) {
      w.log('You can’t take a survey in the middle of a fight!', 'error');
      return true;
    }
    this.watch = { from: w.t, until: w.t + SURVEY_TIME, x: p.x, z: p.z };
    w.log('You stand at the stake and look the country over. Keep still.', 'system');
    return true;
  }

  private spoil(why: string) {
    this.watch = null;
    this.w.log(why, 'error');
  }

  /** Every tick: a step or a blow spoils the looking; three seconds of it finishes the survey. */
  update() {
    const k = this.watch;
    if (!k) return;
    const w = this.w, p = w.player, t = this.task();
    if (!p || !t || t.seen || p.dead) { this.watch = null; return; }
    if (p.lastCombat > k.from) return this.spoil('The fight spoils your survey. Look again when it is quiet.');
    if (Math.hypot(p.x - k.x, p.z - k.z) > 0.05) return this.spoil('You moved, and lost your bearings. Stand still at the stake to survey.');
    if (w.t < k.until) return;
    this.watch = null;
    t.seen = true;
    w.log(`You have the lie of the land from ${t.place}. Take your report back to the Taskmaster.`, 'system');
    w.taskMet();
  }

  clear() {
    this.watch = null;
  }
}
