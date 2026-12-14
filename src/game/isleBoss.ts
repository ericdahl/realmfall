/**
 * The Ashwalker: the Shattered Isles' roaming boss, a giant of basalt that walks a circuit round
 * the crater of Cinder Peak. Unlike the homelands' world bosses (worldBoss.ts) it has no lair and
 * no realm: it wakes on the isles' own clock once a party has landed, those on the isles hear it
 * stir a minute ahead, and it walks its circuit until someone stops it, or until no one has for a
 * while and it goes back into the crater.
 *
 * Caught, it fights where it was caught: it follows no one further than `tether` from there, and
 * never onto the ground round the landing and the boat home, so a party that runs for the boat is
 * safe. With no one left to fight within reach it goes back to where it was caught, heals, and walks
 * on. Its moves are in bossMoves.ts; its reward is a world boss's (World.worldBossReward).
 */
import { BOSSES, MOB_BY_ID } from './data';
import { isleDock } from './ferry';
import { planIsleCamps } from './isleCamps';
import { ISLE_ARRIVAL, inIsles, isleHeight, islePoint, wadeable } from './isles';
import type { Entity } from './types';
import type { World } from './world';

export const ISLE_BOSS = {
  id: 'ashwalker',
  level: 22,
  /** it first wakes this long after a party first lands, and then every `every` */
  first: 5 * 60,
  every: 30 * 60,
  /** once it has fallen, at least this long before it walks again */
  cooldown: 20 * 60,
  /** those on the isles are warned this long before */
  warn: 60,
  /** with no one fighting it this long, it goes back into the crater */
  stay: 12 * 60,
  /** its circuit: this many waypoints on a ring this far from the summit, the first ring that works */
  points: 8,
  rings: [62, 70, 54, 78],
  /** the circuit keeps this far from every camp (isleCamps.ts), the cave mouth and the spit */
  fromCamp: 40,
  fromCave: 45,
  fromSpit: 40,
  /** caught, it fights no further than this from where it was caught... */
  tether: 60,
  /** ...and never this near the landing or the boat home */
  safe: 100,
  /** with no one to fight within reach for this long, it goes back and heals */
  lost: 15,
  /** a waypoint it has got no nearer to in this long is skipped */
  stuck: 8,
  /** its walking pace, of its full speed */
  pace: 0.45,
};

/** The Ashwalker's clock, its circuit, and the one awake now. */
export interface IsleBoss {
  route: { x: number; z: number }[];
  /** the waypoint it is walking to */
  leg: number;
  next: number;
  warned: boolean;
  id: number | null;
  /** the last time anyone fought it */
  fought: number;
  /** since when it has had no one within its reach to fight */
  lostSince: number | null;
  /** how near it has come to its waypoint, and when, to tell when it is stuck */
  best: { d: number; t: number } | null;
}

/** Whether ground is safe from it: the landing, the boat home and round them. */
function nearHarbour(seed: number, x: number, z: number) {
  const dock = isleDock(seed);
  return Math.hypot(x - ISLE_ARRIVAL.x, z - ISLE_ARRIVAL.z) < ISLE_BOSS.safe
    || Math.hypot(x - dock.x, z - dock.z) < ISLE_BOSS.safe || Math.hypot(x - dock.boat.x, z - dock.boat.z) < ISLE_BOSS.safe;
}

/** Whether the Ashwalker may set foot here: on the isles, out of deep water, and not near the harbour. */
export function isleBossMayStand(w: World, x: number, z: number) {
  return inIsles(x, z) && wadeable(w.geo.height(x, z)) && !nearHarbour(w.seed, x, z);
}

/**
 * Its circuit round Cinder Peak, by the seed alone: waypoints on dry ground on a ring round the
 * summit, every one and every stretch between them clear of the camps, the cave mouth, the spit and
 * the harbour. The first ring that keeps at least five does.
 */
export function islePatrol(seed: number): { x: number; z: number }[] {
  const top = islePoint('summit'), cave = islePoint('cave'), spit = islePoint('spit');
  const camps = planIsleCamps(seed);
  const ok = (x: number, z: number) => isleHeight(x, z, seed) > 1.5
    && camps.every((c) => Math.hypot(c.x - x, c.z - z) >= ISLE_BOSS.fromCamp)
    && Math.hypot(cave.x - x, cave.z - z) >= ISLE_BOSS.fromCave
    && Math.hypot(spit.x - x, spit.z - z) >= ISLE_BOSS.fromSpit
    && !nearHarbour(seed, x, z);
  const leg = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3);
    for (let i = 1; i < n; i++) if (!ok(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
    return true;
  };
  let best: { x: number; z: number }[] = [];
  for (const r of ISLE_BOSS.rings) {
    let pts = Array.from({ length: ISLE_BOSS.points }, (_, i) => {
      const a = (i / ISLE_BOSS.points) * Math.PI * 2;
      return { x: top.x + Math.cos(a) * r, z: top.z + Math.sin(a) * r };
    }).filter((p) => ok(p.x, p.z));
    // drop a waypoint the way to which crosses ground it must keep off, until every stretch is clear
    for (let k = 0; k < ISLE_BOSS.points && pts.length > 1; k++) {
      const i = pts.findIndex((p, j) => !leg(pts[(j + pts.length - 1) % pts.length], p));
      if (i < 0) break;
      pts = pts.filter((_, j) => j !== i);
    }
    if (pts.length >= 5) return pts;
    if (pts.length > best.length) best = pts;
  }
  // never on the seeds tried: the best ring there was, or the summit itself
  return best.length >= 2 ? best : [{ x: top.x, z: top.z }];
}

export function isleBossState(w: World): IsleBoss {
  return { route: islePatrol(w.seed), leg: 0, next: w.t + ISLE_BOSS.first, warned: false, id: null, fought: 0, lostSince: null, best: null };
}

/** The Ashwalker, if it is awake. */
export function awakeIsleBoss(w: World): Entity | undefined {
  const s = w.isleBoss;
  const e = s && s.id != null ? w.get(s.id) : undefined;
  return e && !e.dead ? e : undefined;
}

/** What those on the isles hear; no one on the mainland hears a thing. */
function tell(w: World, text: string) {
  if (w.player && inIsles(w.player.x, w.player.z)) w.log(text, 'realm');
}

/** Each second: warn, wake, and send back into the crater. */
export function isleBossTick(w: World) {
  const s = w.isleBoss!;
  const e = awakeIsleBoss(w);
  if (e) {
    if (e.ai.mode === 'combat') s.fought = w.t;
    // still awake when the next is due: that one is skipped
    while (w.t >= s.next - ISLE_BOSS.warn) s.next += ISLE_BOSS.every;
    if (w.t - Math.max(s.fought, e.lastCombat) >= ISLE_BOSS.stay && e.ai.mode !== 'combat' && e.ai.mode !== 'return') {
      tell(w, 'The Ashwalker climbs back into the crater of Cinder Peak, and the smoke closes over it.');
      w.hazards = w.hazards.filter((h) => h.boss !== e.id);
      w.remove(e);
      s.id = null;
    }
    return;
  }
  if (s.id != null) s.id = null;
  if (!s.warned && w.t >= s.next - ISLE_BOSS.warn) {
    s.warned = true;
    tell(w, 'The ground shudders under Cinder Peak. Something is climbing out of the crater.');
  }
  if (w.t >= s.next) {
    s.warned = false;
    while (w.t >= s.next) s.next += ISLE_BOSS.every;
    wake(w, s);
  }
}

function wake(w: World, s: IsleBoss) {
  const b = BOSSES[ISLE_BOSS.id];
  const at = s.route[0];
  const e = w.makeMob(MOB_BY_ID[b.mob], ISLE_BOSS.level, at.x, at.z, undefined, { boss: b });
  e.isleBoss = true;
  e.respawn = undefined;
  const on = s.route[1 % s.route.length];
  e.facing = Math.atan2(on.z - e.z, on.x - e.x);
  w.add(e);
  Object.assign(s, { id: e.id, leg: 1 % s.route.length, fought: w.t, lostSince: null, best: null });
  tell(w, 'The Ashwalker strides out of the smoke on the slopes of Cinder Peak!');
}

/** It has fallen: those on the isles hear it, and it is a while before it walks again. */
export function isleBossFell(w: World) {
  const s = w.isleBoss;
  if (!s) return;
  s.id = null;
  s.warned = false;
  s.next = Math.max(s.next, w.t + ISLE_BOSS.cooldown);
  tell(w, 'The Ashwalker has fallen on the slopes of Cinder Peak!');
}

/**
 * Out of a fight, from the monster AI: a step along its circuit. Where it stands is where it goes
 * back to if a fight is given up, so it rejoins the circuit there. A waypoint it can get no nearer
 * to is skipped.
 */
export function isleBossWalk(w: World, e: Entity, dt: number) {
  const s = w.isleBoss;
  if (!s) return;
  const goal = s.route[s.leg % s.route.length];
  const d = Math.hypot(goal.x - e.x, goal.z - e.z);
  if (d < 3 || (s.best && w.t - s.best.t > ISLE_BOSS.stuck)) {
    s.leg = (s.leg + 1) % s.route.length;
    s.best = null;
    return;
  }
  if (!s.best || d < s.best.d - 1) s.best = { d, t: w.t };
  w.moveToward(e, goal.x, goal.z, dt, 0, ISLE_BOSS.pace);
  e.spawn = { x: e.x, z: e.z };
}

/** Whether someone is within its reach in a fight: near where it was caught, and off the harbour. */
export function inIsleBossReach(w: World, e: Entity, o: Entity | null | undefined): boolean {
  return !!o && !o.dead && Math.hypot(o.x - e.spawn.x, o.z - e.spawn.z) <= ISLE_BOSS.tether && isleBossMayStand(w, o.x, o.z);
}

/** In a fight, from the monster AI: whether it should give up and go back, once no one has been in reach for a while. */
export function isleBossGivesUp(w: World, e: Entity, t: Entity | null | undefined): boolean {
  const s = w.isleBoss;
  if (inIsleBossReach(w, e, t)) { if (s) s.lostSince = null; return false; }
  if (!s) return true;
  s.lostSince ??= w.t;
  return w.t - s.lostSince >= ISLE_BOSS.lost;
}
