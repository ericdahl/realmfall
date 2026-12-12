/**
 * Siege engines. When a big enough force storms a keep it brings a ram: a roofed trunk on wheels
 * that its soldiers push up to the gate and swing against it. It moves and strikes only while
 * enough of its realm stand round it, so defenders stop it by driving its crew off, or by
 * breaking it. It has no mind of its own: `ramTick` moves it, and the soldiers chosen as its
 * crew walk beside it (`crewing`) instead of going for the gate.
 */
import { KEEP_HALF, KEEP_WINCH, REALM_DEFS, type RealmId } from './geo';
import { armorAf } from './data';
import type { Entity } from './types';
import { dist, angleTo, type World } from './world';
import type { KeepState, Warband } from './war';

export const RAM = {
  /** soldiers storming a keep together, at least, for them to bring one */
  force: 8,
  hp: 1800,
  /** armour as a gate's */
  armor: 24,
  level: 24,
  radius: 2,
  /** metres a second */
  speed: 3,
  /** it moves and strikes only with this many crew by it... */
  crew: 3,
  /** ...within this far; a hero counts as two */
  reach: 6,
  hero: 2,
  /** how many soldiers it takes along to push */
  hands: 4,
  /** at the gate it strikes this often for this much */
  every: 4,
  blow: 220,
  /** a hero whose party hurt an enemy ram is paid this when it breaks */
  rp: 150,
  /** once the gate is down or the siege over, it stands this long and is gone */
  linger: 20,
  /** with no crew this long, the siege has given it up */
  abandoned: 60,
};

/** A ram on the field: whose it is, which keep it is for, and who pushes it. */
export interface Ram {
  id: number;
  keep: number;
  realm: RealmId;
  crew: number[];
  /** when it may next strike */
  next: number;
  /** when it last had enough crew */
  manned: number;
  /** set once its work is done: when it is taken away */
  goneAt: number | null;
  /** the hero is one of its crew */
  hero: boolean;
  /** when the crew was last filled up */
  filled: number;
  /** the hero has been told they are pushing it */
  told?: boolean;
}

/** A gate, or a siege engine: something built, with no mind, that cannot be charmed, healed or put to sleep. */
export const inert = (e: Entity) => e.kind === 'door' || e.kind === 'engine';

/** A storming force of `RAM.force` or more brings a ram, one to a siege. */
export function bringRam(w: World, k: KeepState, group: Warband[]) {
  const realm = group[0]?.realm;
  if (realm === undefined || k.owner === realm) return;
  const n = group.reduce((s, b) => s + b.members.filter((id) => !w.get(id)?.dead).length, 0);
  if (n < RAM.force) return;
  if (w.war.rams.some((r) => r.keep === k.index && r.goneAt === null)) return;
  const gate = w.get(k.doorId);
  if (!gate || gate.dead) return;
  // it is drawn up behind the biggest band, a few paces nearer the gate
  const band = group.reduce((a, b) => (b.members.length > a.members.length ? b : a));
  const lead = w.get(band.members[0]);
  if (!lead) return;
  const at = w.keepToWorld(k.site, KEEP_HALF + 40, 0);
  const from = dist(lead, at) < 30 ? lead : at;
  const a = angleTo(from, gate);
  const x = from.x + Math.cos(a) * 4, z = from.z + Math.sin(a) * 4;
  const { e, ram } = makeRam(w, k, realm, x, z);
  fillCrew(w, ram, e);
  const p = w.player;
  if (p && dist(p, k.site) < 300) {
    w.log(p.realm === realm ? `[Realm] ${lead.name}: Bring up the ram! Put your backs into it!` : `A ${REALM_DEFS[realm].adjective} ram rolls towards the gate of ${k.site.name}!`, p.realm === realm ? 'chat' : 'realm');
  }
}

/** Puts a ram of `realm`'s down at x, z, for the keep `k`. */
export function makeRam(w: World, k: KeepState, realm: RealmId, x: number, z: number) {
  const e = w.makeCombatant('engine', 'warden', realm, RAM.level, x, z, `${REALM_DEFS[realm].adjective} ram`, 1, 0);
  e.engine = 'ram';
  e.cls = undefined;
  e.race = undefined;
  e.maxHp = e.hp = RAM.hp;
  e.af = armorAf(RAM.armor);
  e.radius = RAM.radius;
  e.speed = RAM.speed;
  e.parry = e.block = e.evade = 0;
  e.shield = false;
  const gate = w.get(k.doorId);
  e.facing = gate ? angleTo(e, gate) : 0;
  e.abilities = [];
  w.add(e);
  const ram: Ram = { id: e.id, keep: k.index, realm, crew: [], next: 0, manned: w.t, goneAt: null, hero: false, filled: -Infinity };
  w.war.rams.push(ram);
  return { e, ram };
}

/** Those standing by a ram who push it: its realm's soldiers and companions count one each, heroes two. */
export function crewBy(w: World, ram: Entity) {
  let n = 0;
  w.near(ram.x, ram.z, RAM.reach + 1, (o) => {
    if (o.dead || o.realm !== ram.realm || dist(o, ram) > RAM.reach + o.radius) return;
    if (o.kind === 'player' || o.kind === 'adventurer') n += RAM.hero;
    else if (o.kind === 'soldier' || o.kind === 'companion') n++;
  });
  return n;
}

/** Keeps a ram's crew up to strength from the soldiers storming its keep, nearest first. */
function fillCrew(w: World, ram: Ram, e: Entity) {
  ram.filled = w.t;
  const storming = (b: Warband) => b.realm === ram.realm && b.objective === ram.keep && b.mode === 'siege' && b.follow === undefined && !b.retreat;
  const ok = new Set<number>();
  for (const b of w.war.bands) if (storming(b)) for (const id of b.members) ok.add(id);
  const taken = new Set(w.war.rams.flatMap((r) => (r === ram ? [] : r.crew)));
  ram.crew = ram.crew.filter((id) => ok.has(id) && !w.get(id)?.dead);
  if (ram.crew.length >= RAM.hands) return;
  const free = [...ok].map((id) => w.get(id)).filter((o): o is Entity => !!o && !o.dead && !ram.crew.includes(o.id) && !taken.has(o.id) && dist(o, e) < 60);
  free.sort((a, b) => dist(a, e) - dist(b, e) || a.id - b.id);
  for (const o of free) {
    if (ram.crew.length >= RAM.hands) break;
    ram.crew.push(o.id);
  }
}

/** Moves every ram, strikes with those at their gates, and takes away those whose work is done. */
export function ramTick(w: World, dt: number) {
  const rams = w.war.rams;
  for (let i = rams.length - 1; i >= 0; i--) {
    const r = rams[i];
    const e = w.get(r.id);
    if (!e) { rams.splice(i, 1); continue; }
    const k = w.war.keeps[r.keep];
    const gate = w.get(k.doorId);
    if (r.goneAt === null && (e.dead || !gate || gate.dead || k.owner === r.realm || w.t - r.manned > RAM.abandoned)) {
      r.goneAt = w.t + RAM.linger;
      r.crew = [];
      r.hero = false;
    }
    if (r.goneAt !== null) {
      if (w.t >= r.goneAt) {
        w.remove(e);
        rams.splice(i, 1);
      }
      continue;
    }
    if (w.t - r.filled >= 1) fillCrew(w, r, e);
    const p = w.player;
    const pushing = !!p && !p.dead && p.realm === r.realm && dist(p, e) <= RAM.reach + p.radius;
    if (pushing && !r.told) { r.told = true; w.log('You put your shoulder to the ram.', 'system'); }
    r.hero = pushing;
    e.moved = 0;
    if (crewBy(w, e) < RAM.crew) continue;
    r.manned = w.t;
    const reach = gate!.radius + e.radius + 0.3;
    if (dist(e, gate!) > reach + 0.2) {
      // for the ground just before the gate: the gate itself is in the wall, and the way round the keep leads off
      const front = w.keepToWorld(k.site, KEEP_HALF + reach - 0.1, 0);
      w.moveToward(e, front.x, front.z, dt, 0.1);
      continue;
    }
    e.facing = angleTo(e, gate!);
    if (w.t < r.next) continue;
    r.next = w.t + RAM.every;
    strike(w, e, gate!);
  }
}

/** One swing of the trunk against the gate. */
function strike(w: World, ram: Entity, gate: Entity) {
  w.events.push({ type: 'swing', id: ram.id, target: gate.id });
  w.engage(ram, gate);
  w.damage(gate, ram, RAM.blow, 'melee', false, 'hit');
}

/** The ram a soldier is crewing, if it still needs pushing. */
function crewed(w: World, e: Entity) {
  for (const r of w.war.rams) if (r.goneAt === null && r.crew.includes(e.id)) return r;
  return undefined;
}

/**
 * A soldier chosen to push a ram walks beside it, and does nothing else while it rolls and strikes:
 * those who would stop it have to come and drive them off. Returns whether it is crewing.
 */
export function crewing(w: World, e: Entity, dt: number): boolean {
  const r = crewed(w, e);
  const ram = r && w.get(r.id);
  if (!r || !ram || ram.dead) return false;
  const i = r.crew.indexOf(e.id);
  const side = i % 2 ? 1 : -1;
  const back = i < 2 ? 0.2 : -1.8;
  const lateral = ram.radius + e.radius + 0.4;
  const cs = Math.cos(ram.facing), sn = Math.sin(ram.facing);
  const tx = ram.x + cs * back - sn * side * lateral, tz = ram.z + sn * back + cs * side * lateral;
  e.target = null;
  e.attacking = false;
  e.ai.mode = 'march';
  const d = Math.hypot(tx - e.x, tz - e.z);
  e.sprinting = d > 10;
  if (d > 0.4) w.moveToward(e, tx, tz, dt, 0.3, d > 3 ? 1.2 : 1);
  else e.facing = ram.facing;
  return true;
}

/** The hero's realm's ram they are pushing, if any. */
export function heroRam(w: World) {
  return w.war.rams.find((r) => r.hero && r.goneAt === null);
}

/** A ram has been broken: the realm hears, and a hero whose party had a hand in it is paid. */
export function ramBroken(w: World, ram: Entity, mine: number) {
  const r = w.war.rams.find((x) => x.id === ram.id);
  const k = r && w.war.keeps[r.keep];
  const p = w.player;
  if (!p || !k) return;
  if (dist(p, ram) < 300 || p.realm === ram.realm || p.realm === k.owner) {
    w.log(`The ${ram.name} at ${k.site.name} has been broken!`, 'realm');
  }
  if (mine > 0 && p.realm !== ram.realm) w.gainRp(RAM.rp);
}

/**
 * Boiling oil: a winch just inside every keep's gate tips a cauldron over the ground outside it.
 * The ground is marked first, then everyone hostile to the keep's holder still standing there is
 * scalded and burns. The keep's own heroes pour it with F; its guards pour it when a crowd is on the gate.
 */
export const OIL = {
  /** the winch, in keep coordinates */
  winch: KEEP_WINCH,
  /** how near the winch a hero must stand */
  reach: 3,
  /** where it lands: this far out from the gate, this wide */
  out: 4,
  r: 5,
  /** the warning before it lands */
  warn: 1.5,
  /** a share of each victim's health, then a burn for `burn` seconds */
  dmg: 0.25,
  burn: 6,
  /** each second of the burn, this share of the scald again */
  burnRate: 0.08,
  /** seconds before a keep can pour again */
  recast: 45,
  /** attackers in the circle for the guards to pour */
  crowd: 3,
};

export const winchOf = (w: World, k: KeepState) => w.keepToWorld(k.site, OIL.winch.u, OIL.winch.v);
export const oilSpot = (w: World, k: KeepState) => w.keepToWorld(k.site, KEEP_HALF + OIL.out, 0);

/** Seconds until the keep can pour again (0: ready). */
export const oilWait = (w: World, k: KeepState) => Math.max(0, (k.oilAt ?? -Infinity) - w.t);

/** Tips the cauldron: marks the ground outside the gate, which is scalded a moment later. */
export function pourOil(w: World, k: KeepState, by: Entity): boolean {
  const gate = w.get(k.doorId);
  if (!gate || gate.dead || oilWait(w, k) > 0 || k.owner === -1) return false;
  k.oilAt = w.t + OIL.recast;
  const at = oilSpot(w, k);
  const h = w.mark(by, 'boiling_oil', { kind: 'circle', x: at.x, z: at.z, r: OIL.r }, OIL.warn,
    { dmg: OIL.dmg, school: 'fire', effect: { type: 'dot', dur: OIL.burn, value: OIL.burnRate, name: 'Burning oil' }, keep: k.index });
  h.y = w.geo.standY(at.x, at.z);
  const p = w.player;
  if (p && dist(p, at) < 80) w.log(by === p ? 'You heave on the winch, and the cauldron above the gate tips!' : `Oil steams over the gate of ${k.site.name}!`, by === p ? 'system' : 'realm');
  return true;
}

/** The hero at a winch of their realm's keep presses F. */
export function heroPours(w: World, keep: number) {
  const k = w.war.keeps[keep];
  const p = w.player;
  if (!k || !p || p.dead || k.owner !== p.realm || dist(p, winchOf(w, k)) > OIL.reach + 0.5) return;
  const gate = w.get(k.doorId);
  if (!gate || gate.dead) { w.log('The gate is down: there is nothing to pour over.', 'error'); return; }
  const wait = oilWait(w, k);
  if (wait > 0) { w.log(`The oil is still heating (${Math.ceil(wait)}s).`, 'error'); return; }
  pourOil(w, k, p);
}

/** Every second: a keep whose gate has a crowd of enemies under it has one of its guards pour. */
export function guardsPour(w: World) {
  for (const k of w.war.keeps) {
    if (k.owner === -1 || oilWait(w, k) > 0) continue;
    const gate = w.get(k.doorId);
    if (!gate || gate.dead) continue;
    const at = oilSpot(w, k);
    let crowd = 0;
    w.near(at.x, at.z, OIL.r, (o) => { if (!o.dead && !inert(o) && o.realm !== k.owner && o.realm !== -1 && o.kind !== 'npc') crowd++; });
    if (crowd < OIL.crowd) continue;
    const guard = k.guardIds.map((id) => w.get(id)).find((g): g is Entity => !!g && !g.dead);
    if (guard) pourOil(w, k, guard);
  }
}
