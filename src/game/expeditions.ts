/**
 * Rival Expeditions, a Heroic challenge (heroic.ts): two small parties, one from each realm but the
 * hero's, come into the dungeon by ways of their own, one after the other. Each walks its own round
 * of the dungeon's rooms, back and forth, and fights what it finds of the hero's party or the other
 * expedition. The dungeon's monsters and they leave each other be, so neither clears the way for
 * the hero, kills a boss or takes anything the run needs.
 *
 * What keeps it fair:
 * - Neither sets foot in the hall the hero came in by (where the hero comes back after a wipe) or
 *   the boss's chamber: no round of rooms passes through either, and nobody standing in one is
 *   taken on.
 * - Only one at a time takes on the hero's party, and neither starts on it while it is fighting the
 *   dungeon. It goes on only what it can see: it gives up on someone out of its sight for a few
 *   seconds, or led too far from where the fight began, and then leaves the party be for a while.
 * - Beaten down, it falls back to the far end of its round and leaves the dungeon, and the other
 *   expedition lets it go. It never comes back, and it is worth nothing: no experience, coin, loot
 *   or realm points.
 * - It holds still while it waits its turn, unless it is in a doorway, where it walks on.
 *
 * The members are guards of their realm with `expedition` set, so the war's own companies (and the
 * hero's record of them, rivals.ts) never hear of them. All of it goes with the dungeon instance.
 */
import { REALM_DEFS, type RealmId } from './geo';
import { classFor, realmName, type Role } from './data';
import { dungeonById, layout, roomAt, route, startOf, type DungeonDef } from './dungeon';
import { hash2, Rng } from './rng';
import type { Entity } from './types';
import { dist, type World } from './world';

export const EXPEDITION = {
  /** seconds after the hero comes in that each arrives */
  arrive: [40, 100] as const,
  level: 20,
  /** a little less hard-hitting than the war's soldiers */
  dmg: 0.9,
  /** how long it waits at each stop */
  pause: 5,
  /** how far off it notices a foe it can see */
  sight: 24,
  /** how far from where a fight began it follows anyone */
  leash: 26,
  /** how long it hunts for someone out of its sight */
  lost: 3,
  /** the share of the party's health below which it falls back */
  retreat: 0.4,
  /** how long it leaves the hero's party be after giving up on it */
  calm: 20,
  /** how near the hero must come to hear a party not in sight */
  hear: 36,
  /** how far a new arrival keeps from the hero's party */
  clear: 30,
  /** how long it can take to fall back before it simply goes */
  leave: 30,
};

export interface Expedition {
  realm: RealmId;
  /** its members by entity id, the leader first: empty until it arrives */
  ids: number[];
  /** its round: the rooms it walks between, back and forth */
  route: { x: number; z: number }[];
  /** the stop it is making for, and which way round it is going */
  at: number;
  dir: 1 | -1;
  /** when it comes in, and when it moves on from the stop it is at (0 while walking) */
  arriveAt: number;
  waitUntil: number;
  state: 'coming' | 'round' | 'retreat' | 'gone';
  /** where its present fight began */
  fightAt?: { x: number; z: number };
  /** when it last saw each foe, by id */
  seen: Map<number, number>;
  /** until when it leaves the hero's party be */
  calmUntil: number;
  /** when it began to fall back */
  fellBackAt?: number;
  /** the hero has heard it */
  heard?: boolean;
  /** how it ended, for the log and the tests */
  end?: 'beaten' | 'left';
}

/** A dungeon's rounds, worked out once, by its definition. */
const rounds = new WeakMap<DungeonDef, { x: number; z: number }[][]>();

/** How far it is to walk from one point to another in a dungeon, along its doorways. */
export function walkLength(d: DungeonDef, a: { x: number; z: number }, b: { x: number; z: number }) {
  let x = a.x, z = a.z, len = 0;
  for (let n = 0; n < 64 && Math.hypot(b.x - x, b.z - z) > 0.01; n++) {
    const w = route(d, x, z, b.x, b.z);
    len += Math.hypot(w.x - x, w.z - z);
    x = w.x; z = w.z;
  }
  return len;
}

/**
 * The two rounds of rooms in a dungeon: its pack and lieutenant rooms in order of how far they are
 * from the way in, dealt alternately to the two expeditions, the far end first. So the rounds
 * interleave and cross, and each reaches from deep in the dungeon to near its start.
 */
export function roundsOf(d: DungeonDef): { x: number; z: number }[][] {
  let r = rounds.get(d);
  if (r) return r;
  const s = startOf(d);
  const stops = d.spawns.filter((p) => p.kind !== 'boss').map((p) => ({ x: p.x, z: p.z, len: walkLength(d, s, p) }));
  stops.sort((a, b) => b.len - a.len);
  r = [stops.filter((_, i) => i % 2 === 0), stops.filter((_, i) => i % 2 === 1)].map((l) => l.map(({ x, z }) => ({ x, z })));
  rounds.set(d, r);
  return r;
}

/** The rooms nobody of an expedition enters or takes anyone on in: the way in, and the boss's chamber. */
export function barredRooms(d: DungeonDef): number[] {
  const s = startOf(d), boss = d.spawns.find((p) => p.kind === 'boss');
  return [roomAt(d, s.x, s.z), ...(boss ? [roomAt(d, boss.x, boss.z)] : [])];
}

const barred = (d: DungeonDef, o: { x: number; z: number }) => barredRooms(d).includes(roomAt(d, o.x, o.z));

/** The dungeon of the run under way. */
const dungeonOf = (w: World) => (w.instance ? dungeonById(w.instance) : undefined);

/** Starts a run's two expeditions on their way: the first realm after the hero's comes first. */
export function planExpeditions(w: World, d: DungeonDef, heroRealm: RealmId) {
  const [a, b] = roundsOf(d);
  w.expeditions = ([1, 2] as const).map((k, i): Expedition => ({
    realm: ((heroRealm + k) % 3) as RealmId,
    ids: [],
    route: i === 0 ? a : b,
    at: 0,
    dir: 1,
    arriveAt: w.t + EXPEDITION.arrive[i],
    waitUntil: 0,
    state: 'coming',
    seen: new Map(),
    calmUntil: 0,
  }));
}

const ROLES: Role[][] = [['tank', 'healer', 'caster'], ['tank', 'healer', 'archer']];

/** The hero's party, standing. */
function partyOf(w: World): Entity[] {
  return [...w.partyIds()].map((id) => w.get(id)).filter((e): e is Entity => !!e && !e.dead);
}

const members = (w: World, x: Expedition) => x.ids.map((id) => w.get(id)).filter((e): e is Entity => !!e && !e.dead);

/** Someone of the party sees `o`: in sight, and nothing between. */
function seenBy(w: World, x: Expedition, o: Entity) {
  return members(w, x).some((m) => w.canSee(m, o) && w.los(m, o) && dist(m, o) <= EXPEDITION.sight + 10);
}

/** An expedition comes in, at the stop of its round furthest from the hero that none of the party can see. */
function arrive(w: World, d: DungeonDef, x: Expedition, i: number) {
  const party = partyOf(w);
  const p = w.player;
  const far = x.route
    .map((s, k) => ({ s, k }))
    .filter(({ s }) => party.every((o) => dist(o, s) > EXPEDITION.clear && !w.los(o, s)))
    .sort((u, v) => (p ? dist(p, v.s) - dist(p, u.s) : 0))[0];
  // nowhere out of sight: it waits a while longer
  if (!far) { x.arriveAt = w.t + 10; return; }
  const rr = new Rng(Math.floor(hash2(x.realm, i + 1, w.seed) * 2 ** 31));
  const realm = REALM_DEFS[x.realm];
  ROLES[i % 2].forEach((role, k) => {
    const at = { x: far.s.x - 1.5 * k, z: far.s.z + (k === 0 ? 0 : k === 1 ? 1.5 : -1.5) };
    const e = w.makeCombatant('guard', classFor(x.realm, role), x.realm, EXPEDITION.level, at.x, at.z, realmName(x.realm, () => rr.next()), 1, EXPEDITION.dmg);
    Object.assign(e, { dungeon: d.id, expedition: i, noReward: true, title: `${realm.adjective} expedition` });
    e.ai.post = { x: at.x, z: at.z, facing: 0 };
    w.add(e);
    x.ids.push(e.id);
  });
  x.state = 'round';
  x.at = far.k;
  x.dir = far.k === x.route.length - 1 ? -1 : 1;
  x.waitUntil = w.t + EXPEDITION.pause;
  w.log(`[Heroic] Far off, ${realm.adjective} voices: an expedition of ${realm.name} has come into ${d.name} by a way of its own.`, 'realm');
}

/** Whether the party has someone fighting the hero's party: its own members, or else the other expedition's. */
function onTheParty(w: World, x: Expedition, party: Set<number>) {
  return members(w, x).some((m) => m.target != null && party.has(m.target));
}

/** The hero's party is fighting the dungeon: a monster has one of them as its target. */
function partyBusy(w: World, party: Set<number>) {
  return w.list.some((o) => o.kind === 'mob' && !o.dead && o.dungeon === w.instance && o.ai.mode === 'combat' && o.target != null && party.has(o.target));
}

/** One of the other expedition, falling back: it is let go. */
const fallingBack = (w: World, o: Entity) => o.expedition != null && w.expeditions[o.expedition]?.state === 'retreat';

/** Whether an expedition's member may go for `o` now, as a fresh choice. */
export function mayEngage(w: World, e: Entity, o: Entity): boolean {
  const x = w.expeditions[e.expedition!];
  const d = dungeonOf(w);
  if (!x || !d || x.state !== 'round' || o.kind === 'mob' || barred(d, o) || fallingBack(w, o)) return false;
  if (x.fightAt && dist(o, x.fightAt) > EXPEDITION.leash) return false;
  if (dist(e, o) > EXPEDITION.sight) return false;
  const party = w.partyIds();
  if (!party.has(o.id)) return true;
  if (w.t < x.calmUntil) return false;
  // one at a time, and not while the hero's party is fighting the dungeon
  if (w.expeditions.some((y) => y !== x && onTheParty(w, y, party))) return false;
  return onTheParty(w, x, party) || !partyBusy(w, party);
}

/**
 * Whether an expedition's member goes on with `t`: not while falling back, not into a barred room,
 * not after losing sight of it, and not past its leash. Giving up on the hero's party leaves it be
 * for a while.
 */
export function keepsTarget(w: World, e: Entity, t: Entity): boolean {
  const x = w.expeditions[e.expedition!];
  const d = dungeonOf(w);
  if (!x || !d || x.state !== 'round') return false;
  const party = w.partyIds();
  const giveUp = () => {
    if (party.has(t.id)) x.calmUntil = w.t + EXPEDITION.calm;
    x.seen.delete(t.id);
    return false;
  };
  if (barred(d, t) || fallingBack(w, t)) return giveUp();
  if (seenBy(w, x, t)) x.seen.set(t.id, w.t);
  else if (w.t - (x.seen.get(t.id) ?? w.t) > EXPEDITION.lost) return giveUp();
  else if (!x.seen.has(t.id)) x.seen.set(t.id, w.t);
  if (x.fightAt && dist(t, x.fightAt) > EXPEDITION.leash) return giveUp();
  return true;
}

/** Whether a point is in or right by a doorway, where nobody should stand and wait. */
function inDoorway(d: DungeonDef, at: { x: number; z: number }) {
  return layout(d).doors.some((door) => Math.hypot(door.x - at.x, door.z - at.z) < 2.5);
}

/** Every tick of a run with expeditions: arrivals, rounds, retreats and leaving. */
export function expeditionsTick(w: World) {
  const d = dungeonOf(w);
  const p = w.player;
  if (!d || !p) return;
  const party = w.partyIds();
  w.expeditions.forEach((x, i) => {
    if (x.state === 'gone') return;
    if (x.state === 'coming') {
      if (w.t >= x.arriveAt) arrive(w, d, x, i);
      return;
    }
    const ms = members(w, x);
    if (!ms.length) { x.state = 'gone'; return; }
    const lead = ms[0];
    const fighting = ms.some((m) => m.target != null);
    if (x.state === 'round') {
      x.fightAt = fighting ? x.fightAt ?? { x: lead.x, z: lead.z } : undefined;
      // beaten down: it falls back to the far end of its round, and goes
      const all = x.ids.map((id) => w.get(id)).filter((e): e is Entity => !!e);
      const hp = all.reduce((n, e) => n + (e.dead ? 0 : e.hp), 0), max = all.reduce((n, e) => n + e.maxHp, 0);
      if (hp < max * EXPEDITION.retreat || ms.length === 1) {
        x.state = 'retreat';
        x.fellBackAt = w.t;
        x.at = x.route.reduce((b, s, k) => (dist(p, s) > dist(p, x.route[b]) ? k : b), 0);
        for (const m of ms) { m.target = null; m.attacking = false; m.threat.clear(); }
        w.log(`[Heroic] The ${REALM_DEFS[x.realm].adjective} expedition falls back.`, 'realm');
      } else if (!fighting) {
        // the hero hears a party close by and out of sight, once
        if (!x.heard && dist(lead, p) < EXPEDITION.hear && !ms.some((m) => w.los(m, p))) {
          x.heard = true;
          w.log(`You hear ${REALM_DEFS[x.realm].adjective} voices close by.`, 'system');
        }
        // waiting its turn at the hero's party, where it stands (out of a doorway)
        const waiting = ms.some((m) => [...party].some((id) => { const o = w.get(id); return !!o && !o.dead && w.canSee(m, o) && w.los(m, o) && dist(m, o) <= EXPEDITION.sight; }))
          && !inDoorway(d, lead);
        const stop = x.route[x.at];
        if (waiting) x.waitUntil = Math.max(x.waitUntil, w.t + 1);
        else if (dist(lead, stop) < 1.5) {
          if (!x.waitUntil) x.waitUntil = w.t + EXPEDITION.pause;
          else if (w.t >= x.waitUntil) {
            if (x.at + x.dir < 0 || x.at + x.dir >= x.route.length) x.dir = x.dir === 1 ? -1 : 1;
            x.at += x.dir;
            x.waitUntil = 0;
          }
        }
        const goal = waiting ? { x: lead.x, z: lead.z } : stop;
        ms.forEach((m, k) => { m.ai.post = { x: goal.x - (k ? 1.5 : 0), z: goal.z + (k === 1 ? 1.5 : k === 2 ? -1.5 : 0), facing: m.facing }; });
        return;
      }
    }
    if (x.state === 'retreat') {
      const stop = x.route[x.at];
      ms.forEach((m) => { m.target = null; m.attacking = false; m.ai.post = { x: stop.x, z: stop.z, facing: m.facing }; });
      const unseen = !ms.some((m) => [...party].some((id) => { const o = w.get(id); return !!o && !o.dead && w.los(o, m) && w.canSee(o, m); }));
      if (unseen && (dist(lead, stop) < 2 || w.t - x.fellBackAt! > EXPEDITION.leave)) {
        for (const m of ms) w.remove(m);
        x.state = 'gone';
        x.end = 'left';
        w.log(`[Heroic] The ${REALM_DEFS[x.realm].adjective} expedition has left ${d.name}.`, 'realm');
      }
    }
  });
}

/** Someone of an expedition has fallen: the whole of it fallen is news. */
export function expeditionMemberFell(w: World, e: Entity) {
  const x = w.expeditions[e.expedition!];
  if (!x || x.state === 'gone' || members(w, x).length) return;
  x.state = 'gone';
  x.end = 'beaten';
  w.log(`[Heroic] The ${REALM_DEFS[x.realm].adjective} expedition is beaten.`, 'realm');
}
