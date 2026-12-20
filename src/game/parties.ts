/**
 * Adventurers who travel together. In each realm a pair and a trio of the adventurers already out
 * levelling go about as one party: the strongest leads and chooses where to go and what to fight, the
 * others keep at its side and join the fight it starts, all of them stop to mend at the roadside after
 * a fight, and they fall back toward town together when one of them is in a bad way. No adventurer is
 * added and none changes level. The world boss's call still comes first: then each goes alone.
 */
import { siteById, roadPoint, FRONTIER_R, type RealmId } from './geo';
import type { Entity } from './types';
import { dist, type World } from './world';
import { bossCalls } from './worldBoss';

export interface AdvParty {
  id: number;
  realm: RealmId;
  /** its members by name: one who falls walks back out of town under the same name and rejoins */
  names: string[];
  /** the members up and about now, by entity */
  ids: number[];
  /** who leads: the strongest up and about, kept until they fall or leave */
  leader?: number;
  /** a fight has been on since it last stopped */
  fought?: boolean;
  /** where it stops to mend after a fight, and the soonest it goes on */
  camp?: { x: number; z: number; until: number };
  /** where it falls back to when a fight goes badly, and when it gives up getting there */
  retreat?: { x: number; z: number; until: number };
}

export const PARTY = {
  /** which of a realm's nine adventurers (lowest level first) go about together */
  groups: [[2, 3], [5, 6, 7]] as number[][],
  /** a follower's place: this far behind the leader and this far to one side */
  behind: 3,
  side: 2.5,
  /** the leader waits for one of its own farther than this, unless they are a long way off */
  wait: 15,
  waitFar: 60,
  /** a member joins a fight one of its own is in, if it sees the monster this near */
  assist: 40,
  /** the party falls back when one of it in a fight is below this share of health */
  retreatAt: 0.3,
  /** how far back toward town it falls back, and how long it tries to get there */
  back: 45,
  backFor: 20,
  /** after a fight it mends at a road this near, if no monster is this near the spot */
  road: 30,
  safe: 22,
  /** the least time it stops for after a fight */
  pause: 5,
  /** mended enough to go on */
  mendedHp: 0.9,
  mendedPower: 0.8,
  /** a follower farther than `far` from the leader that gets no nearer for `stuck` seconds leaves */
  far: 40,
  stuck: 30,
};

/** Sets a realm's adventurers, as spawned (lowest level first), into their parties beside their leaders. */
export function formParties(w: World, realm: RealmId, advs: Entity[]) {
  for (const group of PARTY.groups) {
    const team = group.map((i) => advs[i]).filter((e): e is Entity => !!e);
    if (team.length < 2 || new Set(team.map((e) => e.name)).size < team.length) continue;
    const lead = strongest(team);
    const p: AdvParty = { id: w.parties.length, realm, names: team.map((e) => e.name), ids: team.map((e) => e.id), leader: lead.id };
    w.parties.push(p);
    let k = 0;
    for (const e of team) {
      e.party = p.id;
      if (e === lead) continue;
      Object.assign(e, slotOf(lead, k++));
    }
  }
}

/** The strongest of them: the highest level, the first of equals. */
function strongest(team: Entity[]) {
  return team.reduce((a, b) => (b.level > a.level ? b : a));
}

/** A follower's place beside its leader, the k-th of them. */
function slotOf(lead: Entity, k: number) {
  const f = lead.facing, side = (k % 2 ? 1 : -1) * PARTY.side;
  return {
    x: lead.x - Math.cos(f) * PARTY.behind - Math.sin(f) * side,
    z: lead.z - Math.sin(f) * PARTY.behind + Math.cos(f) * side,
  };
}

export function partyOf(w: World, e: Entity): AdvParty | undefined {
  return e.party != null ? w.parties[e.party] : undefined;
}

/** The party's members up and about. */
export function teamOf(w: World, p: AdvParty): Entity[] {
  const out: Entity[] = [];
  for (const id of p.ids) {
    const e = w.get(id);
    if (e && !e.dead && e.party === p.id) out.push(e);
  }
  return out;
}

/** Who leads: the one who has been, while they are up; else the strongest of the rest. */
export function leaderOf(w: World, p: AdvParty, team = teamOf(w, p)): Entity | undefined {
  if (!team.length) return undefined;
  const cur = team.find((e) => e.id === p.leader);
  if (cur) return cur;
  const lead = strongest(team);
  p.leader = lead.id;
  return lead;
}

/** The party goes about as one: two or more up, and no world boss calling any of them. */
function together(w: World, team: Entity[]) {
  return team.length >= 2 && !team.some((e) => bossCalls(w, e));
}

/** In a fight, or only just out of one. */
const fighting = (w: World, e: Entity) => e.ai.mode === 'combat' || e.target != null || w.t - e.lastCombat < 2;

/** One of the party, by entity id. */
export function ally(w: World, e: Entity, id: number | null | undefined): boolean {
  if (id == null || e.party == null) return false;
  const o = w.get(id);
  return !!o && o !== e && o.party === e.party && o.kind === 'adventurer';
}

/**
 * The monster a member should help with: the nearest one fighting one of its own that it can see,
 * near enough and on its own side of the frontier. Null when there is none.
 */
export function partyFoe(w: World, e: Entity): Entity | null {
  const p = partyOf(w, e);
  if (!p) return null;
  const team = teamOf(w, p);
  if (!together(w, team)) return null;
  let best: Entity | null = null, bd: number = PARTY.assist;
  for (const m of team) {
    if (m === e) continue;
    const t = w.get(m.target);
    if (!t || t.dead || t.kind !== 'mob' || !w.hostile(e, t)) continue;
    // a monster one of us has only picked out isn't a fight yet: it is once it is on one of us, or has been hit
    if (!(t.target != null && teamHas(team, t.target)) && w.t - m.lastCombat > 2) continue;
    if (Math.hypot(t.x, t.z) < FRONTIER_R + 20) continue;
    const d = dist(e, t);
    if (d >= bd || !w.canSee(e, t) || !w.los(e, t)) continue;
    bd = d;
    best = t;
  }
  return best;
}

const teamHas = (team: Entity[], id: number) => team.some((m) => m.id === id);

/** A member falling back with its party: it breaks off and heads for the point. True while it does. */
export function partyFallsBack(w: World, e: Entity, dt: number): boolean {
  const p = partyOf(w, e);
  if (!p?.retreat) return false;
  e.attacking = false;
  e.target = null;
  e.ai.mode = 'hunt';
  e.ai.huntId = undefined;
  if (e.cast) w.interrupt(e, 'Falling back.');
  w.moveToward(e, p.retreat.x, p.retreat.z, dt, 1.5);
  return true;
}

/**
 * A member with no fight on its hands goes where the party goes: to its camp to mend, at the leader's
 * side, or (the leader) about the hunt, waiting for those who have fallen behind. False when it should
 * go about as anyone alone would: the leader hunting, or one whose party is not together now.
 */
export function partyMove(w: World, e: Entity, dt: number): boolean {
  const p = partyOf(w, e);
  if (!p) return false;
  const team = teamOf(w, p);
  if (!together(w, team)) return false;
  const lead = leaderOf(w, p, team)!;
  if (p.camp) {
    const k = team.filter((m) => m !== lead).indexOf(e);
    const at = k < 0 ? p.camp : slotOf({ ...lead, x: p.camp.x, z: p.camp.z } as Entity, k);
    if (w.moveToward(e, at.x, at.z, dt, 0.8) > 1.2) {
      e.ai.mode = 'hunt';
      return true;
    }
    e.ai.mode = 'rest';
    return true;
  }
  if (e === lead) {
    // the leader waits for its own who have fallen behind, unless they are still on the road from town
    const lagging = team.some((m) => m !== e && dist(m, e) > PARTY.wait && dist(m, e) < PARTY.waitFar);
    if (lagging && !w.get(e.ai.huntId)) {
      e.ai.mode = 'hunt';
      return true;
    }
    return false;
  }
  const k = team.filter((m) => m !== lead).indexOf(e);
  const at = slotOf(lead, k);
  const d = Math.hypot(at.x - e.x, at.z - e.z);
  e.ai.mode = 'hunt';
  // (at the leader's walking pace once beside it; quicker to catch up)
  w.moveToward(e, at.x, at.z, dt, 0.6, d > 6 ? 1 : 0.85);
  return true;
}

/** Where the party stops to mend: at the road near by if no monster is near it there, else where it is. */
function campSpot(w: World, lead: Entity): { x: number; z: number } {
  const quiet = (x: number, z: number) => {
    let near = false;
    w.near(x, z, PARTY.safe, (o) => {
      if (!near && o.kind === 'mob' && !o.dead && w.hostile(lead, o)) near = true;
    });
    return !near;
  };
  const q = roadPoint(lead.x, lead.z, PARTY.road);
  if (q && Math.hypot(q.x, q.z) > FRONTIER_R + 20 && quiet(q.x, q.z)) return { x: q.x, z: q.z };
  return { x: lead.x, z: lead.z };
}

/** Once a second: who leads, whether the party falls back, stops to mend or goes on, and who has been cut off. */
export function partiesTick(w: World) {
  for (const p of w.parties) {
    if (!p.names.length) continue;
    p.ids = p.ids.filter((id) => {
      const e = w.get(id);
      return !!e && !e.dead && e.party === p.id;
    });
    const team = teamOf(w, p);
    if (!together(w, team)) {
      p.camp = p.retreat = undefined;
      p.fought = false;
      continue;
    }
    const lead = leaderOf(w, p, team)!;
    const fight = team.some((m) => fighting(w, m));
    if (p.retreat) {
      const there = team.every((m) => Math.hypot(m.x - p.retreat!.x, m.z - p.retreat!.z) < 6);
      if (there || w.t >= p.retreat.until) {
        p.camp = { x: p.retreat.x, z: p.retreat.z, until: w.t + PARTY.pause };
        p.retreat = undefined;
        p.fought = false;
      }
      continue;
    }
    if (fight) {
      p.fought = true;
      if (team.some((m) => fighting(w, m) && m.hp < m.maxHp * PARTY.retreatAt)) fallBack(w, p, team, lead);
      continue;
    }
    const mended = team.every((m) => m.hp >= m.maxHp * PARTY.mendedHp && (!m.maxPower || m.power >= m.maxPower * PARTY.mendedPower));
    if (!p.camp && (p.fought || !mended)) {
      p.camp = { ...campSpot(w, lead), until: w.t + PARTY.pause };
      p.fought = false;
    } else if (p.camp && mended && w.t >= p.camp.until) {
      p.camp = undefined;
      for (const m of team) if (m.ai.mode === 'rest') m.ai.mode = 'hunt';
    }
    // one that gets no nearer its leader for a long while has lost the way, and goes on alone
    for (const m of team) {
      if (m === lead || p.camp) { delete m.ai.apart; continue; }
      const d = dist(m, lead);
      if (d <= PARTY.far) { delete m.ai.apart; continue; }
      if (!m.ai.apart || d < m.ai.apart.best - 2) m.ai.apart = { since: w.t, best: d };
      else if (w.t - m.ai.apart.since > PARTY.stuck) leave(w, p, m);
    }
  }
}

/** The party breaks off and makes back toward town: the leader calls it. */
function fallBack(w: World, p: AdvParty, team: Entity[], lead: Entity) {
  const cx = team.reduce((s, m) => s + m.x, 0) / team.length, cz = team.reduce((s, m) => s + m.z, 0) / team.length;
  const town = siteById(`town${p.realm}`);
  const d = Math.max(1, Math.hypot(town.x - cx, town.z - cz));
  const back = Math.min(PARTY.back, d);
  p.retreat = { x: cx + ((town.x - cx) / d) * back, z: cz + ((town.z - cz) / d) * back, until: w.t + PARTY.backFor };
  p.camp = undefined;
  w.say(lead, 'Fall back!');
}

/** A member leaves its party for good; a party of one is no party. */
export function leave(w: World, p: AdvParty, e: Entity) {
  p.names = p.names.filter((n) => n !== e.name);
  p.ids = p.ids.filter((id) => id !== e.id);
  delete e.party;
  delete e.ai.apart;
  if (p.leader === e.id) p.leader = undefined;
  if (p.names.length < 2) {
    for (const id of p.ids) {
      const o = w.get(id);
      if (o) delete o.party;
    }
    p.names = [];
    p.ids = [];
    p.camp = p.retreat = undefined;
  }
}

/** An adventurer back out of town rejoins its party, if it is still one of it. */
export function rejoin(w: World, e: Entity, id: number | undefined) {
  const p = id != null ? w.parties[id] : undefined;
  if (!p || !p.names.includes(e.name)) return;
  e.party = p.id;
  p.ids.push(e.id);
}

/** For an adventurer's target frame: whose party it is in, while the party is together. */
export function partyLine(w: World, e: Entity): string {
  const p = partyOf(w, e);
  if (!p || e.kind !== 'adventurer') return '';
  const team = teamOf(w, p);
  if (team.length < 2) return '';
  const lead = leaderOf(w, p, team)!;
  return lead === e ? ' · Leads a party' : ` · ${lead.name}’s party`;
}
