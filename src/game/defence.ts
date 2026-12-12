/**
 * The Taskmaster's farm defences: word comes that brigands mean to raid the homeland's farmstead.
 * Reach it before they do, then hold it against two or three waves of them, the last a little after
 * the one before is beaten, while the farmer's family shelters in the barn. Come too late, fall or
 * leave the farm to them, and it is plundered: no flock on its meadow and no sails turning, for a
 * good while of play.
 */
import { MOB_BY_ID, mobXp } from './data';
import { FARM, type Farm } from './farmland';
import { ROADS, siteById } from './geo';
import { Rng } from './rng';
import { compass } from './survey';
import type { CharSave, Defence, Entity } from './types';
import { dist, segDist, type World } from './world';

/** The levels the Taskmaster has farms to defend at. */
export const DEFENCE_LEVELS: readonly [number, number] = [5, 20];
/** The share of visits a defence is on offer. */
export const DEFENCE_CHANCE = 0.5;
/** Within this of the mill, the hero has reached the farm. */
export const ARRIVE = FARM.yard + 8;
/** Go this far from the mill while it is being held and the raiders have it. */
export const HOLD_LEASH = 70;
/** How long after a wave is beaten the next comes, and how far out the raiders gather. */
export const WAVE_GAP = 12, RAID_FROM = 34;
/** How long, in seconds of play, a plundered farm stays quiet. */
export const QUIET_FOR = 20 * 60;
/** A defence pays this much more than a cull, and an item now and then. */
export const DEFENCE_SHARE = 1.3, DEFENCE_ITEM = 0.4;
const CULL_KILLS = 6.5;

/** How many waves come for a hero of this level, and who is in each. */
export const waveCount = (level: number) => (level >= 12 ? 3 : 2);
export function waveOf(n: number): string[] {
  return n === 0 ? ['brigand', 'brigand'] : ['brigand', 'brigand_archer'];
}

export function defencePay(level: number) {
  return { xp: Math.round(mobXp(level) * CULL_KILLS * 0.8 * DEFENCE_SHARE), copper: Math.round((level * 40 + 60) * 1.6) };
}

/** How long the hero has to reach a farm this far from town: a walk there, and time to spare. */
export const timeToArrive = (d: number) => Math.round(60 + d / 3);

/** The bearing from the farm to the nearest road: the raiders come up it. */
export function roadSide(f: Farm) {
  let best = Infinity, bx = f.x + 1, bz = f.z;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i], b = road[i + 1];
      const d = segDist(f.x, f.z, a.x, a.z, b.x, b.z);
      if (d >= best) continue;
      best = d;
      const ux = b.x - a.x, uz = b.z - a.z, l2 = ux * ux + uz * uz || 1;
      const s = Math.max(0, Math.min(1, ((f.x - a.x) * ux + (f.z - a.z) * uz) / l2));
      bx = a.x + ux * s; bz = a.z + uz * s;
    }
  }
  return Math.atan2(bz - f.z, bx - f.x);
}

/** Whether the hero's homeland farm lies plundered now. */
export const farmQuiet = (ch: CharSave | null) => !!ch && ch.farmQuiet > ch.played;

export class FarmDefence {
  /** the raiders of the wave on the farm now, by id */
  raiders: number[] = [];
  /** when the next wave comes, while the farm is held between waves */
  private next: number | null = null;

  constructor(private w: World) {}

  /** The hero's defence, if that is their task. */
  task(): Defence | null {
    const t = this.w.char?.task;
    return t?.kind === 'defence' ? t : null;
  }

  /** The farm of the hero's homeland, by its place in `w.farms`. */
  private homeFarm() {
    const ch = this.w.char;
    const i = ch ? this.w.farms.findIndex((f) => f.realm === ch.realm) : -1;
    return i < 0 ? null : { i, f: this.w.farms[i] };
  }

  /** A farm to defend, for the hero as they are now, on some visits and not others. */
  offer(): Defence | null {
    const w = this.w, ch = w.char;
    const [lo, hi] = DEFENCE_LEVELS;
    if (!ch || ch.level < lo || ch.level > hi || farmQuiet(ch)) return null;
    const rng = new Rng(w.seed + ch.kills * 13 + ch.level * 7 + 53);
    if (!rng.chance(DEFENCE_CHANCE)) return null;
    const home = this.homeFarm();
    if (!home) return null;
    const { i, f } = home, town = siteById(`town${ch.realm}`);
    return {
      kind: 'defence', farm: i, farmName: `the farmstead in ${w.geo.zoneAt(f.x, f.z).name}`, x: f.x, z: f.z,
      heading: compass(f.x - town.x, f.z - town.z), arrive: timeToArrive(Math.hypot(f.x - town.x, f.z - town.z)),
      deadline: 0, waves: waveCount(ch.level), wave: 0, stage: 'travel', ...defencePay(ch.level),
    };
  }

  /** What the Taskmaster says of it. */
  static clue(t: Defence) {
    return `Brigands are on their way to ${t.farmName}, ${t.heading} of town, and the family there can’t hold it alone.`;
  }

  /** Taken: the clock starts. */
  start(t: Defence) {
    t.deadline = this.w.char!.played + t.arrive;
  }

  /** The raiders on the farm now. */
  standing() {
    return this.raiders.map((id) => this.w.get(id)).filter((e): e is Entity => !!e && !e.dead);
  }

  tracker() {
    const w = this.w, p = w.player, t = this.task(), ch = w.char;
    if (!p || !t || !ch) return '';
    if (t.stage === 'won') return `${cap(t.farmName)} is safe.<br><i>Return to the Taskmaster.</i>`;
    if (t.stage === 'travel') {
      const left = Math.max(0, t.deadline - ch.played);
      return `Reach ${t.farmName}, ${t.heading} of town, before the raiders: ${clock(left)} left · ${Math.round(dist(p, t))} m`;
    }
    const n = this.standing().length, wave = `wave ${Math.min(t.wave + 1, t.waves)} of ${t.waves}`;
    return n ? `Hold ${t.farmName}: ${wave}, ${n} raider${n === 1 ? '' : 's'} left` : `Hold ${t.farmName}: ${wave} is coming`;
  }

  /** The next wave comes up the road to the farm, and makes for the hero. */
  private raid(t: Defence) {
    const w = this.w, p = w.player!, ch = w.char!, f = w.farms[t.farm];
    const side = roadSide(f), rng = new Rng(w.seed + ch.kills * 19 + t.wave * 5 + Math.round(w.t));
    waveOf(t.wave).forEach((kind, i) => {
      const a = side + (i - 0.5) * 0.5 + rng.range(-0.1, 0.1), d = RAID_FROM + rng.range(0, 4);
      const m = w.makeMob(MOB_BY_ID[kind], Math.max(1, ch.level - 2 - i), f.x + Math.cos(a) * d, f.z + Math.sin(a) * d);
      m.y = w.geo.standY(m.x, m.z);
      w.add(m);
      m.target = p.id;
      m.ai.mode = 'combat';
      m.threat.set(p.id, 10);
      this.raiders.push(m.id);
    });
    w.log(t.wave === 0 ? `The raiders come up the road to ${t.farmName}!` : `More raiders come up the road!`, 'hit-in');
  }

  /** The raiders have the farm: it is plundered, and the defence is over. */
  private lose(why: string) {
    const w = this.w, ch = w.char!;
    this.clear();
    ch.task = null;
    ch.farmQuiet = ch.played + QUIET_FOR;
    w.log(why, 'error');
  }

  /** Every tick: the clock, and the fight for the farm. */
  update() {
    const w = this.w, p = w.player, t = this.task(), ch = w.char;
    if (!t || !ch || t.stage === 'won') {
      if (this.raiders.length || this.next !== null) this.clear();
      return;
    }
    if (t.stage === 'travel') {
      if (p && !p.dead && dist(p, t) <= ARRIVE) {
        t.stage = 'hold';
        this.next = w.t + 2;
        w.log(`You reach ${t.farmName}. The family runs for the barn. Hold the farm!`, 'system');
      } else if (ch.played >= t.deadline) {
        this.lose(`You came too late. The raiders have plundered ${t.farmName}.`);
      }
      return;
    }
    if (!p || p.dead) return this.lose(`You fell, and the raiders plunder ${t.farmName}.`);
    if (dist(p, t) > HOLD_LEASH) return this.lose(`You left ${t.farmName} to the raiders, and they plunder it.`);
    if (this.standing().length) return;
    if (this.raiders.length) {
      // a wave is beaten
      this.raiders = [];
      t.wave++;
      if (t.wave >= t.waves) {
        t.stage = 'won';
        w.log(`The last of the raiders flee. ${cap(t.farmName)} is safe: return to the Taskmaster.`, 'system');
        w.taskMet();
        return;
      }
      this.next = w.t + WAVE_GAP;
      w.log(`The raiders are beaten back, but there are more on the road.`, 'system');
      return;
    }
    // between waves, or the world loaded afresh in the middle of the defence
    if (this.next === null) this.next = w.t + WAVE_GAP;
    if (w.t < this.next) return;
    this.next = null;
    this.raid(t);
  }

  /** The task is over (handed in, given up, failed, or the hero gone): the raiders go. */
  clear() {
    for (const id of this.raiders) {
      const m = this.w.get(id);
      if (m && !m.dead) this.w.remove(m);
    }
    this.raiders = [];
    this.next = null;
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
