/**
 * The world bosses: one great monster to each homeland, woken on the world's clock at a lair chosen
 * once for the seed. The realm is warned a minute ahead, its heroes see a skull on the map while it
 * lives, and its adventurers of level 14 or more come from all round to fight it. It keeps near its
 * lair, goes home and heals if the fight is given up, and goes back to sleep if no one comes.
 */
import { REALM_DEFS, reachesAt, roadDist, siteById, type RealmId } from './geo';
import { BOSSES, MOB_BY_ID } from './data';
import { FARM } from './farmland';
import { Rng } from './rng';
import type { Entity } from './types';
import { dist, type World } from './world';

export const WORLD_BOSS = {
  level: 22,
  /** one per realm, in realm order */
  ids: ['ser_aldous', 'grandfather_thorn', 'bergelmir'],
  /** a lair is this far from its realm's town (level 13 to 17 country) */
  near: 380,
  far: 480,
  /** and keeps this far from any road, and from any camp or dungeon door */
  fromRoad: 60,
  fromCamp: 80,
  /** it wakes every `every` seconds of world time, first at `first[realm]` */
  every: 40 * 60,
  first: [10 * 60, 23 * 60, 36 * 60],
  /** the realm is warned this long before */
  warn: 60,
  /** with no one fighting it this long, it goes back to sleep */
  idle: 15 * 60,
  /** it goes no further than this from its lair */
  leash: 120,
  /** with no one to fight within its reach for this long, it goes home and heals */
  lost: 20,
  /** the realm's adventurers this near and of at least this level come to fight it */
  call: 400,
  callLevel: 14,
  /** at most this many of them say so in region chat */
  calls: 3,
  /** the party's share of its damage that earns the reward */
  share: 0.05,
  /** what the reward is: realm points at the level cap, and an Artifact and a Superior piece of this level */
  rp: 1500,
  itemLevel: 21,
};

/** Each boss's short name and what the realm hears as it wakes, leaves and falls. */
const TELLS: { short: string; stir: string; leave: string }[] = [
  { short: 'Ser Aldous', stir: 'The ground shakes', leave: 'sinks back into the earth' },
  { short: 'Grandfather Thorn', stir: 'The old trees groan', leave: 'sinks back into the forest floor' },
  { short: 'Bergelmir', stir: 'The ice cracks', leave: 'stalks back into the snow and is gone' },
];

/** One realm's world boss: where it lairs, when it next wakes, and the one awake now. */
export interface WorldBoss {
  realm: RealmId;
  lair: { x: number; z: number };
  next: number;
  warned: boolean;
  id: number | null;
  /** the last time anyone fought it */
  fought: number;
  /** since when it has had no one within its reach to fight */
  lostSince: number | null;
  /** how many adventurers have said they are coming */
  calls: number;
}

/** "the Jotun Wastes", "Barrow Moor": a zone's name as said in a sentence. */
export function inZone(name: string) {
  return /s$/.test(name) ? `the ${name}` : name;
}

/** Where each realm's world boss lairs, by the seed alone. Its own `Rng`, so nothing else in the world moves. */
export function findLairs(w: World): { x: number; z: number }[] {
  const rng = new Rng(w.seed * 7919 + 408);
  return REALM_DEFS.map((r) => {
    const town = siteById(`town${r.id}`);
    const clear = (x: number, z: number) =>
      w.geo.ridge(x, z) < 0.12 && w.geo.height(x, z) > 1.5 && roadDist(x, z) >= WORLD_BOSS.fromRoad && reachesAt(x, z) === null
      // in the homeland's own country: not on the approach to its gate, nor out on the frontier
      && r.zones.includes(w.geo.zoneAt(x, z).name)
      && w.camps.every((c) => Math.hypot(c.x - x, c.z - z) >= WORLD_BOSS.fromCamp)
      && w.entrances.every((e) => Math.hypot(e.x - x, e.z - z) >= WORLD_BOSS.fromCamp)
      && w.farms.every((f) => Math.hypot(f.x - x, f.z - z) >= FARM.yard + 30)
      && w.landmarks.every((l) => Math.hypot(l.x - x, l.z - z) >= 40)
      && w.geo.springs.every((s) => Math.hypot(s.x - x, s.z - z) >= 30)
      && w.geo.jetties.every((j) => Math.hypot(j.x - x, j.z - z) >= 40);
    for (let tries = 0; tries < 4000; tries++) {
      const a = town.facing + rng.range(-1.3, 1.3), d = rng.range(WORLD_BOSS.near, WORLD_BOSS.far);
      const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
      if (clear(x, z)) return { x, z };
    }
    // nowhere fits the rules (it never happens on the seeds tried): the middle of the band, ahead of town
    return { x: town.x + Math.cos(town.facing) * 430, z: town.z + Math.sin(town.facing) * 430 };
  });
}

export function worldBosses(w: World): WorldBoss[] {
  return w.worldBossLair.map((lair, realm) => ({
    realm: realm as RealmId, lair, next: WORLD_BOSS.first[realm], warned: false, id: null, fought: 0, lostSince: null, calls: 0,
  }));
}

/** The realm's world boss, if it is awake. */
export function awakeBoss(w: World, realm: number): Entity | undefined {
  const s = w.worldBoss[realm];
  const e = s && s.id != null ? w.get(s.id) : undefined;
  return e && !e.dead ? e : undefined;
}

/** What the realm hears: only its own heroes, wherever they are. */
function tell(w: World, realm: number, text: string) {
  if (w.player && w.char?.realm === realm) w.log(text, 'realm');
}

const zoneOf = (w: World, s: WorldBoss) => inZone(w.geo.zoneAt(s.lair.x, s.lair.z).name);

/** Each second: warn, wake, and send back to sleep. */
export function worldBossTick(w: World) {
  for (const s of w.worldBoss) {
    const tells = TELLS[s.realm];
    const e = awakeBoss(w, s.realm);
    if (e) {
      if (e.ai.mode === 'combat') s.fought = w.t;
      // still awake when the next is due: that one is skipped
      while (w.t >= s.next - WORLD_BOSS.warn) s.next += WORLD_BOSS.every;
      if (w.t - Math.max(s.fought, e.lastCombat) >= WORLD_BOSS.idle && e.ai.mode !== 'combat') {
        tell(w, s.realm, `${tells.short} ${tells.leave}.`);
        w.hazards = w.hazards.filter((h) => h.boss !== e.id);
        w.remove(e);
        s.id = null;
      }
      continue;
    }
    if (s.id != null) s.id = null;
    if (!s.warned && w.t >= s.next - WORLD_BOSS.warn) {
      s.warned = true;
      tell(w, s.realm, `${tells.stir} in ${zoneOf(w, s)}. Something old is waking.`);
    }
    if (w.t >= s.next) {
      s.warned = false;
      while (w.t >= s.next) s.next += WORLD_BOSS.every;
      wake(w, s);
    }
  }
}

function wake(w: World, s: WorldBoss) {
  const b = BOSSES[WORLD_BOSS.ids[s.realm]];
  const e = w.makeMob(MOB_BY_ID[b.mob], WORLD_BOSS.level, s.lair.x, s.lair.z, undefined, { boss: b });
  e.worldBoss = s.realm;
  const town = siteById(`town${s.realm}`);
  e.facing = Math.atan2(town.z - e.z, town.x - e.x);
  w.add(e);
  Object.assign(s, { id: e.id, fought: w.t, lostSince: null, calls: 0 });
  tell(w, s.realm, `${b.name} has woken in ${zoneOf(w, s)}! Gather and bring it down.`);
}

/** It has fallen: the realm hears where. */
export function worldBossFell(w: World, e: Entity) {
  const s = w.worldBoss[e.worldBoss!];
  if (!s) return;
  s.id = null;
  tell(w, s.realm, `${TELLS[s.realm].short} has fallen in ${zoneOf(w, s)}!`);
}

/**
 * In a fight, from the monster AI: whether it should give up and go home. Only once everyone it
 * could fight within its reach of the lair has been dead or away for a while.
 */
export function worldBossGivesUp(w: World, e: Entity, t: Entity | null | undefined): boolean {
  const s = w.worldBoss[e.worldBoss!];
  const lair = e.spawn;
  const ok = t && !t.dead && Math.hypot(t.x - lair.x, t.z - lair.z) <= WORLD_BOSS.leash;
  if (ok) { if (s) s.lostSince = null; return false; }
  if (!s) return true;
  s.lostSince ??= w.t;
  return w.t - s.lostSince >= WORLD_BOSS.lost;
}

/**
 * The world boss an adventurer should go and fight: its own realm's, awake, near enough, if the
 * adventurer is of the level for it. Says so in region chat the first time, a few of them at most.
 */
/** Whether the realm's world boss is calling this adventurer now: what bossToFight answers, without a word said. */
export function bossCalls(w: World, e: Entity): boolean {
  if (e.level < WORLD_BOSS.callLevel || !awakeBoss(w, e.realm)) return false;
  const s = w.worldBoss[e.realm];
  return !!s && Math.hypot(e.x - s.lair.x, e.z - s.lair.z) <= WORLD_BOSS.call;
}

export function bossToFight(w: World, e: Entity): Entity | undefined {
  if (e.level < WORLD_BOSS.callLevel) return undefined;
  const b = awakeBoss(w, e.realm);
  const s = w.worldBoss[e.realm];
  if (!b || !s || Math.hypot(e.x - s.lair.x, e.z - s.lair.z) > WORLD_BOSS.call) return undefined;
  if (e.ai.huntId !== b.id && s.calls < WORLD_BOSS.calls && dist(e, b) > 40) {
    s.calls++;
    if (w.player && w.char?.realm === e.realm) {
      const short = TELLS[e.realm].short;
      const lines = [`${short} is up! On my way.`, `omw to ${short}, need everyone we can get`, `heading for ${short}, save some for me`, `${short} again?? coming`];
      w.log(`[Region] ${e.name}: ${lines[(e.id + s.calls) % lines.length]}`, 'chat');
    }
  }
  return b;
}
