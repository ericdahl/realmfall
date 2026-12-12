/**
 * Supply wagons. Every few minutes each realm holding a keep sends a wagon from its gate along the
 * roads to one of them, with an escort of three. A keep it reaches is supplied for a while: its
 * guards come back faster and a broken gate is rebuilt sooner. Its enemies can burn it on the way.
 * The wagon has no mind of its own: `wagonTick` moves it, and `supplySecond` sends wagons out,
 * keeps their escorts by them and settles what happens when one arrives or burns.
 */
import { KEEP_HALF, REALM_DEFS, ROADS, siteById, type RealmId, type Site } from './geo';
import { armorAf } from './data';
import type { Entity } from './types';
import { dist, moneyText, type World } from './world';
import { inert } from './siege';
import type { KeepState, Warband } from './war';

export const SUPPLY = {
  /** seconds between wagons, for each realm */
  every: 240,
  hp: 1500,
  armor: 12,
  level: 20,
  radius: 2,
  /** metres a second */
  speed: 3.5,
  /** it stops while an enemy is this near */
  halt: 12,
  /** it has arrived this near the ground before its keep's gate */
  arrive: 12,
  /** how long a keep stays supplied */
  supplied: 300,
  /** while supplied, a guard comes back this often, and a broken gate is rebuilt after this long quiet */
  refill: 10,
  rebuild: 45,
  /** a standing gate gets back this share of its health when a wagon arrives */
  mend: 0.3,
  /** how long the escort helps hold the keep, and the longest it takes to go home after */
  stay: 60,
  home: 180,
  /** a burned wagon lies this long */
  linger: 30,
  /** the escort fights only what comes this near its wagon */
  guard: 25,
  /** a hero whose party burned an enemy wagon gets this, and `level × copper` */
  burnRp: 200,
  copper: 40,
  /** a hero of its realm this near when it arrives gets this */
  escortRp: 120,
  escortR: 30,
};

/** A wagon on its way, or its escort on the way home after. */
export interface Wagon {
  id: number;
  realm: RealmId;
  keep: number;
  /** the warband escorting it */
  band: number;
  /** where it goes, in order, and which of those it is making for */
  path: { x: number; z: number }[];
  leg: number;
  /** on the road; arrived, its escort holding the keep; burned, the wreck still lying; or gone, its escort on the way home */
  state: 'road' | 'arrived' | 'burned' | 'home';
  /** when its escort stops holding the keep (arrived), or when the wreck is cleared (burned) */
  until: number;
}

/** The ground before a keep's gate, where a wagon unloads. */
export const unloadAt = (w: World, k: KeepState) => w.keepToWorld(k.site, KEEP_HALF + 8, 0);

/** The wagon a soldier's warband escorts, while it is on the road. */
export function escorted(w: World, b: Warband): Entity | undefined {
  const r = w.war.wagons.find((x) => x.band === b.id && x.state === 'road');
  const e = r && w.get(r.id);
  return e && !e.dead ? e : undefined;
}

/** Is this warband an escort that has delivered its wagon, or lost it? */
const escortRecord = (w: World, b: Warband) => w.war.wagons.find((x) => x.band === b.id);

/** The keep a realm sends its next wagon to: the one attacked most lately, otherwise the one with fewest guards. */
export function wagonKeep(w: World, realm: RealmId): KeepState | undefined {
  const mine = w.war.keeps.filter((k) => k.owner === realm);
  if (!mine.length) return undefined;
  const lately = mine.filter((k) => w.t - k.lastAttacked < 600).sort((a, b) => b.lastAttacked - a.lastAttacked)[0];
  if (lately) return lately;
  const gate = siteById(`gate${realm}`);
  const living = (k: KeepState) => k.guardIds.filter((id) => !w.get(id)?.dead).length;
  return [...mine].sort((a, b) => living(a) - living(b) || dist(gate, a.site) - dist(gate, b.site))[0];
}

const key = (p: { x: number; z: number }) => `${Math.round(p.x)},${Math.round(p.z)}`;

/** The shortest way along the roads between two of their ends, or undefined where none joins them. */
export function roadPath(from: { x: number; z: number }, to: { x: number; z: number }) {
  const at = new Map<string, { x: number; z: number }>();
  const next = new Map<string, { k: string; d: number }[]>();
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i], b = road[i + 1], ka = key(a), kb = key(b), d = dist(a, b);
      at.set(ka, a); at.set(kb, b);
      next.set(ka, [...(next.get(ka) ?? []), { k: kb, d }]);
      next.set(kb, [...(next.get(kb) ?? []), { k: ka, d }]);
    }
  }
  const start = key(from), goal = key(to);
  if (!at.has(start) || !at.has(goal)) return undefined;
  const best = new Map<string, number>([[start, 0]]), prev = new Map<string, string>();
  const open = new Set([start]);
  while (open.size) {
    let cur = '', cd = Infinity;
    for (const k of open) if ((best.get(k) ?? Infinity) < cd) { cd = best.get(k)!; cur = k; }
    open.delete(cur);
    if (cur === goal) break;
    for (const { k, d } of next.get(cur) ?? []) {
      if (cd + d >= (best.get(k) ?? Infinity)) continue;
      best.set(k, cd + d);
      prev.set(k, cur);
      open.add(k);
    }
  }
  if (!best.has(goal)) return undefined;
  const out: { x: number; z: number }[] = [];
  for (let k: string | undefined = goal; k !== undefined; k = prev.get(k)) out.unshift(at.get(k)!);
  return out;
}

/**
 * The corners to pass to get round a keep's walls from `from` to `to`, the shorter way round;
 * none if the straight way misses them.
 */
export function roundKeep(w: World, site: Site, from: { x: number; z: number }, to: { x: number; z: number }) {
  const a = w.worldToKeep(site, from.x, from.z), b = w.worldToKeep(site, to.x, to.z);
  const H = KEEP_HALF + 4;
  let crosses = false;
  for (let i = 0; i <= 24 && !crosses; i++) {
    const f = i / 24, u = a.u + (b.u - a.u) * f, v = a.v + (b.v - a.v) * f;
    crosses = Math.abs(u) < H && Math.abs(v) < H;
  }
  if (!crosses) return [];
  const R = KEEP_HALF + 12, TAU = Math.PI * 2;
  const ta = Math.atan2(a.v, a.u), tb = Math.atan2(b.v, b.u);
  const ccw = (((tb - ta) % TAU) + TAU) % TAU;
  const way = ccw <= Math.PI ? 1 : -1, span = way > 0 ? ccw : TAU - ccw;
  const corners: { x: number; z: number; along: number }[] = [];
  for (const c of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const along = ((((c - ta) * way) % TAU) + TAU) % TAU;
    if (along > 0 && along < span) corners.push({ ...w.keepToWorld(site, Math.sign(Math.cos(c)) * R, Math.sign(Math.sin(c)) * R), along });
  }
  return corners.sort((p, q) => p.along - q.along).map(({ x, z }) => ({ x, z }));
}

/** The way from `from` to the ground before keep `k`'s gate: by road from a gate where one runs, round any keep it passes. */
export function wagonPath(w: World, from: { x: number; z: number }, k: KeepState) {
  const end = unloadAt(w, k);
  const road = roadPath(from, k.site);
  const nodes = road ? road.slice(1) : [k.site];
  const out: { x: number; z: number }[] = [];
  let last = from;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const keep = w.war.keeps.find((x) => dist(x.site, n) < 1);
    if (!keep) { out.push(n); last = n; continue; }
    // a keep on the way is passed round its walls; the last is gone round to its gate
    const to = i === nodes.length - 1 ? (keep === k ? end : unloadAt(w, keep)) : nodes[i + 1];
    const round = roundKeep(w, keep.site, last, to);
    out.push(...round);
    if (keep === k) out.push(end);
    last = out[out.length - 1] ?? last;
  }
  if (!out.length || dist(out[out.length - 1], end) > 1) out.push(end);
  return out;
}

/** Sends a wagon of `realm`'s out from its gate, with its escort, to keep `k`. */
export function sendWagon(w: World, realm: RealmId, k: KeepState): Wagon {
  const g = siteById(`gate${realm}`);
  const x = g.x + Math.cos(g.facing) * 10, z = g.z + Math.sin(g.facing) * 10;
  const e = w.makeCombatant('engine', 'warden', realm, SUPPLY.level, x, z, `${REALM_DEFS[realm].adjective} supply wagon`, 1, 0);
  e.engine = 'wagon';
  e.cls = undefined;
  e.race = undefined;
  e.maxHp = e.hp = SUPPLY.hp;
  e.af = armorAf(SUPPLY.armor);
  e.radius = SUPPLY.radius;
  e.speed = SUPPLY.speed;
  e.parry = e.block = e.evade = 0;
  e.shield = false;
  e.facing = g.facing;
  e.abilities = [];
  w.add(e);
  const band = w.war.spawnBand(realm, 'escort');
  band.objective = k.index;
  band.goal = { x: e.x, z: e.z };
  const wagon: Wagon = { id: e.id, realm, keep: k.index, band: band.id, path: wagonPath(w, e, k), leg: 0, state: 'road', until: 0 };
  w.war.wagons.push(wagon);
  const p = w.player;
  const lead = w.get(band.members[0]);
  if (p && p.realm === realm && w.t > 30 && lead) w.log(`[Realm] ${lead.name}: Supply wagon leaving ${g.name} for ${k.site.name}. Ride with us if you're near!`, 'chat');
  return wagon;
}

/** An enemy the wagon can see close by: it waits for the escort to deal with them. */
function threatened(w: World, e: Entity) {
  let found = false;
  w.near(e.x, e.z, SUPPLY.halt, (o) => {
    if (found || o.dead || o.stealthed || inert(o) || !w.hostile(e, o) || dist(o, e) > SUPPLY.halt + o.radius) return;
    found = true;
  });
  return found;
}

/** Moves every wagon on the road a step along its way. */
export function wagonTick(w: World, dt: number) {
  for (const r of w.war.wagons) {
    if (r.state !== 'road') continue;
    const e = w.get(r.id);
    if (!e || e.dead) continue;
    e.moved = 0;
    if (threatened(w, e)) continue;
    while (r.leg < r.path.length - 1 && dist(e, r.path[r.leg]) < 2.5) r.leg++;
    const to = r.path[r.leg];
    w.moveToward(e, to.x, to.z, dt, r.leg === r.path.length - 1 ? 1 : 0);
  }
}

/** Every second: sends wagons out, keeps escorts by theirs, and settles arrivals. */
export function supplySecond(w: World) {
  const war = w.war;
  for (const r of REALM_DEFS) {
    if (w.t < war.nextWagon[r.id] || war.wagons.some((x) => x.realm === r.id && x.state === 'road')) continue;
    const k = wagonKeep(w, r.id);
    if (!k) continue;
    war.nextWagon[r.id] = w.t + SUPPLY.every;
    sendWagon(w, r.id, k);
  }
  for (let i = war.wagons.length - 1; i >= 0; i--) {
    const r = war.wagons[i];
    const band = war.bands.find((b) => b.id === r.band);
    const e = w.get(r.id);
    if (r.state === 'road') {
      if (!e) { r.state = 'home'; goHome(w, band); continue; }
      if (e.dead) continue;
      let k = war.keeps[r.keep];
      if (k.owner !== r.realm) {
        // its keep has fallen on the way: on to another, or home if the realm has none
        const other = wagonKeep(w, r.realm);
        if (!other) { w.remove(e); r.state = 'home'; goHome(w, band); continue; }
        k = other;
        r.keep = k.index;
        r.path = wagonPath(w, e, k);
        r.leg = 0;
        if (band) band.objective = k.index;
      }
      if (band) {
        // the escort walks a few paces ahead of it
        const cs = Math.cos(e.facing), sn = Math.sin(e.facing);
        band.goal = { x: e.x + cs * 4, z: e.z + sn * 4 };
        band.holdUntil = w.t + 60;
      }
      if (r.leg === r.path.length - 1 && dist(e, unloadAt(w, k)) <= SUPPLY.arrive) arrive(w, r, e, k, band);
      continue;
    }
    if (r.state === 'burned' && e && w.t >= r.until) w.remove(e);
    if (r.state === 'arrived' && w.t >= r.until) { r.state = 'home'; goHome(w, band); }
    // home again: the escort is stood down
    if (band && band.members.length && r.state !== 'arrived') {
      const lead = w.get(band.members[0]);
      const gate = siteById(`gate${band.realm}`);
      if (!lead || dist(lead, gate) < 30 || w.t > band.holdUntil) {
        for (const id of band.members) { const m = w.get(id); if (m) w.remove(m); }
        band.members = [];
      }
    }
    if ((!band || !band.members.length) && (r.state !== 'burned' || !w.get(r.id))) war.wagons.splice(i, 1);
  }
}

/** The escort turns for home. */
function goHome(w: World, b: Warband | undefined) {
  if (!b) return;
  const g = siteById(`gate${b.realm}`);
  b.goal = { x: g.x + Math.cos(g.facing) * 12, z: g.z + Math.sin(g.facing) * 12 };
  b.holdUntil = w.t + SUPPLY.home;
  b.prey = b.call = undefined;
}

/** A wagon has reached its keep: the keep is supplied, and a hero of its realm who saw it in is thanked. */
function arrive(w: World, r: Wagon, e: Entity, k: KeepState, band: Warband | undefined) {
  k.suppliedUntil = w.t + SUPPLY.supplied;
  const gate = w.get(k.doorId);
  if (gate && !gate.dead) gate.hp = Math.min(gate.maxHp, gate.hp + gate.maxHp * SUPPLY.mend);
  r.state = 'arrived';
  r.until = w.t + SUPPLY.stay;
  if (band) {
    // the escort stands with the garrison at the gate for a while
    const at = unloadAt(w, k);
    band.goal = { x: at.x, z: at.z, facing: k.site.facing };
    band.holdUntil = w.t + SUPPLY.stay + SUPPLY.home;
  }
  const p = w.player;
  if (p && !p.dead && p.realm === r.realm) {
    if (dist(p, e) <= SUPPLY.escortR) {
      w.log(`You saw the wagon safely into ${k.site.name}.`, 'system');
      w.gainRp(SUPPLY.escortRp);
    } else if (band) {
      const lead = w.get(band.members[0]);
      if (lead) w.log(`[Realm] ${lead.name}: Supplies are in at ${k.site.name}.`, 'chat');
    }
  }
  w.remove(e);
}

/** A wagon has been burned: everyone hears, and a hero whose party had a hand in it is paid. */
export function wagonBurned(w: World, e: Entity) {
  const r = w.war.wagons.find((x) => x.id === e.id);
  if (!r || r.state !== 'road') return;
  r.state = 'burned';
  r.until = w.t + SUPPLY.linger;
  goHome(w, w.war.bands.find((b) => b.id === r.band));
  const near = w.war.keeps.reduce((a, k) => (dist(k.site, e) < dist(a.site, e) ? k : a), w.war.keeps[0]);
  const p = w.player, ch = w.char;
  if (!p || !ch) return;
  w.log(`A ${REALM_DEFS[r.realm].adjective} supply wagon was burned near ${near.site.name}.`, 'realm');
  if (p.realm === r.realm) return;
  const party = w.partyIds();
  if (![...party].some((id) => (e.dmgBy.get(id) ?? 0) > 0)) return;
  w.gainRp(SUPPLY.burnRp);
  const copper = ch.level * SUPPLY.copper;
  ch.copper += copper;
  w.log(`You take ${moneyText(copper)} from the wreck.`, 'loot');
}

/** Is this keep supplied now? */
export const supplied = (w: World, k: KeepState) => (k.suppliedUntil ?? -Infinity) > w.t;

/** An escort's soldiers take on only enemies near their wagon. */
export function guarding(w: World, b: Warband, o: Entity) {
  const wagon = escorted(w, b);
  const rec = escortRecord(w, b);
  if (wagon) return dist(o, wagon) <= SUPPLY.guard;
  // holding the keep, or on the way home: what comes near
  const lead = w.get(b.members[0]);
  return rec?.state === 'arrived' ? !!lead && dist(o, lead) <= SUPPLY.guard + 10 : !!lead && dist(o, lead) <= 15;
}
