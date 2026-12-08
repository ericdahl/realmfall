/** The realm war: keeps, their garrisons, and the warbands each realm sends out to take them. */
import { REALM_DEFS, ROADS, FRONTIER_R, siteById, KEEP_HALF, type RealmId, type Site } from './geo';
import { ALL_ROLES, CLASSES, MOB_BY_ID, armorAf, realmName, classFor, type Role, type MobDef } from './data';
import type { Entity, Team } from './types';
import { dist, angleTo, type World } from './world';
import { Rng } from './rng';

export interface KeepState {
  index: number;
  site: Site;
  owner: Team;
  doorId: number;
  lordId: number;
  guardIds: number[];
  lastAttacked: number;
  attackers: Map<Team, number>;
  capturedAt: number;
  announcedAt: number;
  refillAt: number;
}

/** The kinds of group a realm sends out, from a lone stealther to a horde. */
export type BandKind = 'warband' | 'horde' | 'elite' | 'pair' | 'lone' | 'ambush';

/** How well a group plays: what its soldiers notice, and how they work together. */
export interface Skill {
  /** seconds a soldier takes to notice a new enemy, or a healer a hurt friend */
  react: number;
  /** its soldiers all go for the target the group calls, not whoever is nearest */
  focus: boolean;
  /** leaves alone whatever its side has mesmerized */
  careful: boolean;
}

export interface BandTemplate {
  kind: BandKind;
  /** what the realm calls a group of this kind */
  name: string;
  size: [number, number];
  levels: [number, number];
  /** roles, in order, of the first members (`damage`: an archer, caster or stealther); the rest are drawn from `mix` */
  roles: (Role | 'damage')[];
  mix: Partial<Record<Role, number>>;
  hpMul: number;
  dmgMul: number;
  skill: Skill;
  /** what it goes out to do: take keeps, roam the frontier for fights, or lie in wait by a road */
  aim: 'keep' | 'roam' | 'ambush';
  /** the most enemies it takes on, for each of its own still standing */
  odds: number;
  /** how often a new group is of this kind */
  weight: number;
  /** the most groups of this kind a realm has out at once */
  most: number;
}

const SLOPPY: Skill = { react: 1.2, focus: false, careful: false };
const PLAIN: Skill = { react: 0.3, focus: false, careful: false };
const SHARP: Skill = { react: 0, focus: true, careful: true };
const DAMAGE: Partial<Record<Role, number>> = { archer: 1, caster: 1, stealther: 1 };

export const BAND_KINDS: Record<BandKind, BandTemplate> = {
  warband: { kind: 'warband', name: 'Warband', size: [6, 9], levels: [16, 20], roles: ['tank'], mix: { tank: 0.3, healer: 0.24, stealther: 0.12, singer: 0.1, archer: 0.19, caster: 0.19 }, hpMul: 1, dmgMul: 1, skill: PLAIN, aim: 'keep', odds: Infinity, weight: 40, most: Infinity },
  horde: { kind: 'horde', name: 'Horde', size: [14, 20], levels: [14, 18], roles: ['tank'], mix: { tank: 0.3, archer: 0.25, caster: 0.25, healer: 0.08, stealther: 0.07, singer: 0.05 }, hpMul: 0.95, dmgMul: 0.95, skill: SLOPPY, aim: 'keep', odds: Infinity, weight: 12, most: 1 },
  elite: { kind: 'elite', name: 'Elite group', size: [8, 8], levels: [20, 20], roles: ['tank', 'healer', 'singer', 'caster', 'healer', 'caster', 'archer', 'stealther'], mix: {}, hpMul: 1.12, dmgMul: 1.1, skill: SHARP, aim: 'roam', odds: 1.5, weight: 12, most: 1 },
  pair: { kind: 'pair', name: 'Pair', size: [2, 2], levels: [18, 20], roles: ['damage', 'healer'], mix: {}, hpMul: 1.05, dmgMul: 1.05, skill: { ...SHARP, react: 0.15 }, aim: 'roam', odds: 1, weight: 14, most: 1 },
  lone: { kind: 'lone', name: 'Lone stealther', size: [1, 1], levels: [20, 20], roles: ['stealther'], mix: {}, hpMul: 1.1, dmgMul: 1.1, skill: SHARP, aim: 'roam', odds: 1, weight: 12, most: 2 },
  ambush: { kind: 'ambush', name: 'Ambushers', size: [3, 5], levels: [17, 20], roles: ['stealther'], mix: { stealther: 0.6, archer: 0.4 }, hpMul: 1.05, dmgMul: 1.05, skill: { ...SHARP, react: 0.15 }, aim: 'ambush', odds: 1.3, weight: 10, most: 1 },
};

/** The companies an elite group of each realm fights under. */
export const COMPANIES: string[][] = [
  ['Ashen Vow', 'Gilded Oath', 'Lions of Harrow', 'Brightwatch Blades', 'Order of the Lantern'],
  ['Thorn Circle', 'Moonwardens', 'Grey Bough', 'Hollow Arrows', 'Children of the Mist'],
  ['Iron Wolves', 'Rimeborn', 'Skjold Kin', 'Ravens of Jarnfell', 'Frostbitten'],
];

export interface Warband {
  id: number;
  realm: RealmId;
  kind: BandKind;
  /** an elite group's company */
  company?: string;
  members: number[];
  /** the keep it is after, or for a roaming group the keep nearest where it is going */
  objective: number;
  /** where a roaming group is heading, or where ambushers wait */
  goal?: { x: number; z: number; facing?: number };
  /** whom a roaming group has chosen to fall on */
  prey?: number;
  /** the target the group's soldiers all go for */
  call?: number;
  mode: 'march' | 'rally' | 'siege' | 'hold';
  rallyAt: number;
  /** set while the band follows the player */
  follow?: number;
  holdUntil: number;
  defend: boolean;
}

interface Respawn { at: number; def: MobDef; level: number; x: number; z: number; named?: string; greyjawPack?: boolean; delay: number }

/** The most soldiers a realm has out after keeps; roaming groups go out besides, up to each kind's limit. */
const BAND_CAP = 26;
/** How far a roaming group looks for a fight, and how close together enemies count as one group. */
const SIGHT = 60, GROUPED = 20;
/** Roaming groups keep this far from keeps, whose guards are not their business. */
const KEEP_CLEAR = 95;
const GUARD_SLOTS: [number, number, Role][] = [
  [KEEP_HALF - 6, -6, 'tank'],
  [KEEP_HALF - 6, 6, 'tank'],
  [KEEP_HALF - 12, -10, 'archer'],
  [KEEP_HALF - 12, 10, 'healer'],
  [-4, 12, 'caster'],
];
const DOOR_HP = 2600;
const RALLY_SIZE = 10;

export class War {
  private w: World;
  keeps: KeepState[] = [];
  bands: Warband[] = [];
  private respawns: Respawn[] = [];
  private nextBand: number[] = [6, 10, 14];
  private nextRoam: number[] = [20, 28, 36];
  private bandSeq = 1;
  private rng: Rng;
  /** Captures so far, for tests and the war map. */
  history: { t: number; keep: number; from: Team; to: Team }[] = [];

  constructor(w: World) {
    this.w = w;
    this.rng = new Rng(w.seed * 31 + 5);
  }

  addKeep(site: Site, index: number): KeepState {
    const k: KeepState = { index, site, owner: site.realm, doorId: 0, lordId: 0, guardIds: [], lastAttacked: -999, attackers: new Map(), capturedAt: -999, announcedAt: -999, refillAt: 0 };
    this.keeps.push(k);
    return k;
  }

  bandReport(band: Warband) {
    const living = band.members.map(id => this.w.get(id)).filter((e): e is Entity => !!e && !e.dead);
    if (!living.length) return;
    const objective = this.keeps[band.objective].site.name;
    const orders = {
      march: `Marching to ${objective}`, rally: `Gathering outside ${objective}`,
      siege: `Attacking ${objective}`, hold: `Holding ${objective}`,
    };
    const aim = BAND_KINDS[band.kind].aim;
    const order = band.follow !== undefined ? `Following the hero · ${objective}` :
      aim === 'ambush' ? (band.prey !== undefined ? `Springing an ambush near ${objective}` : `Lying in wait near ${objective}`) :
      aim === 'roam' ? (band.prey !== undefined || band.call !== undefined ? `Fighting near ${objective}` : `Roaming near ${objective}`) :
      band.defend ? `Defending ${objective}` : orders[band.mode];
    // an elite group goes by its company; the rest by their kind and number
    const label = band.company ?? `${BAND_KINDS[band.kind].name} ${band.id}`;
    return { leader: living[0], strength: living.length, objective, order, label };
  }

  localSiege(player: Entity) {
    let nearest = 120;
    let objective: { keep: KeepState; target: Entity } | undefined;
    for (const keep of this.keeps) {
      // Captures clear the attackers before the replacement garrison arrives.
      if (!keep.attackers.size || this.w.t - keep.lastAttacked >= 15) continue;
      const distance = dist(player, keep.site);
      if (distance > nearest) continue;
      const gate = this.w.get(keep.doorId);
      const target = gate && !gate.dead ? gate : this.w.get(keep.lordId);
      if (!target || target.dead) continue;
      nearest = distance;
      objective = { keep, target };
    }
    return objective;
  }

  /** A keep's gate stops everyone but its owners. */
  doorClosed(i: number, realm: Team) {
    const k = this.keeps[i];
    if (!k || k.owner === realm) return false;
    const d = this.w.get(k.doorId);
    return !!d && !d.dead;
  }

  /** Called once the world exists: garrisons every keep and the realm gates. */
  setup() {
    for (const k of this.keeps) this.garrison(k, true);
    for (const r of REALM_DEFS) {
      const g = siteById(`gate${r.id}`);
      for (let i = 0; i < 4; i++) {
        const a = g.facing + (i - 1.5) * 0.5;
        const x = g.x + Math.cos(a) * 16, z = g.z + Math.sin(a) * 16;
        const e = this.w.makeCombatant('guard', classFor(r.id, i % 2 ? 'archer' : 'tank'), r.id, 30, x, z, `${r.adjective} Gate Warden`, 3, 2);
        e.ai.post = { x, z, facing: a };
        e.facing = a;
        this.w.add(e);
      }
    }
  }

  private guardName(owner: Team, role: Role) {
    if (owner === -1) return role === 'archer' ? 'mistborn archer' : role === 'caster' ? 'mistborn seer' : role === 'healer' ? 'mistborn keeper' : 'mistborn sentinel';
    const adj = REALM_DEFS[owner].adjective;
    return `${adj} ${role === 'archer' ? 'Archer' : role === 'caster' ? 'Magus' : role === 'healer' ? 'Chaplain' : 'Guard'}`;
  }

  private garrison(k: KeepState, full: boolean) {
    const w = this.w;
    const owner = k.owner;
    for (const id of [k.doorId, k.lordId, ...k.guardIds]) {
      const e = w.get(id);
      if (e) w.remove(e);
    }
    k.guardIds = [];
    // the gate
    const gp = w.keepToWorld(k.site, KEEP_HALF, 0);
    const door = w.makeCombatant('door', 'warden', (owner === -1 ? 0 : owner) as RealmId, 24, gp.x, gp.z, k.site.name, 1, 0);
    door.realm = owner;
    door.cls = undefined;
    door.maxHp = door.hp = DOOR_HP;
    door.af = armorAf(24);
    door.radius = 3.4;
    door.speed = 0;
    door.parry = door.block = door.evade = 0;
    door.shield = false;
    door.facing = k.site.facing;
    door.keep = k.index;
    w.add(door);
    k.doorId = door.id;
    // the lord
    const lp = w.keepToWorld(k.site, -10, 0);
    const lordName = owner === -1 ? 'the Mist Warden' : `Lord of ${k.site.name}`;
    const lord = w.makeCombatant('lord', classFor((owner === -1 ? 0 : owner) as RealmId, 'tank'), (owner === -1 ? 0 : owner) as RealmId, 22, lp.x, lp.z, lordName, 5, 1.4);
    lord.realm = owner;
    lord.keep = k.index;
    lord.scale = 1.25;
    lord.ai.post = { x: lp.x, z: lp.z, facing: k.site.facing };
    lord.facing = k.site.facing;
    if (owner === -1) lord.look = { body: '#4b5a6b', trim: '#b8c6d6', helm: true };
    w.add(lord);
    k.lordId = lord.id;
    const n = full ? GUARD_SLOTS.length : 2;
    for (let i = 0; i < n; i++) this.addGuard(k, i);
    k.refillAt = w.t + 20;
  }

  private addGuard(k: KeepState, slot: number) {
    const w = this.w;
    const [u, v, role] = GUARD_SLOTS[slot];
    const p = w.keepToWorld(k.site, u, v);
    const realm = (k.owner === -1 ? 0 : k.owner) as RealmId;
    const g = w.makeCombatant('guard', classFor(realm, role), realm, 19, p.x, p.z, this.guardName(k.owner, role), 1.25, 1);
    g.realm = k.owner;
    g.keep = k.index;
    g.ai.post = { x: p.x, z: p.z, facing: k.site.facing };
    g.facing = k.site.facing;
    (g as Entity & { slot?: number }).slot = slot;
    if (k.owner === -1) g.look = { body: '#3d4a5a', trim: '#9fb2c8', helm: role === 'tank' };
    w.add(g);
    k.guardIds.push(g.id);
  }

  underAttack(i: number, attacker: Entity) {
    const k = this.keeps[i];
    if (!k || attacker.realm === k.owner) return;
    k.lastAttacked = this.w.t;
    k.attackers.set(attacker.realm, (k.attackers.get(attacker.realm) ?? 0) + 1);
    const p = this.w.player;
    if (p && k.owner === p.realm && this.w.t - k.announcedAt > 90) {
      k.announcedAt = this.w.t;
      this.w.log(`${k.site.name} is under attack!`, 'realm');
    }
  }

  breached(door: Entity) {
    const k = this.keeps[door.keep!];
    const p = this.w.player;
    if (p) this.w.log(`The gate of ${k.site.name} has been breached!`, 'realm');
    this.w.events.push({ type: 'breach', keep: k.index });
  }

  lordSlain(lord: Entity, killer: Entity) {
    const k = this.keeps[lord.keep!];
    let best: Team = killer.realm, bv = -1;
    for (const [r, v] of k.attackers) if (r !== k.owner && v > bv) { bv = v; best = r; }
    if (best === k.owner || best === -1) return;
    const from = k.owner;
    k.owner = best;
    if (k.site.id === 'keepC') this.w.highcrownCaptured(best);
    k.capturedAt = this.w.t;
    k.attackers.clear();
    this.history.push({ t: this.w.t, keep: k.index, from, to: best });
    this.w.events.push({ type: 'capture', keep: k.index, realm: best, from });
    const p = this.w.player;
    if (p) {
      this.w.log(`${REALM_DEFS[best as RealmId].name} has captured ${k.site.name}!`, 'realm');
      if (p.realm === best && dist(p, k.site) < 120 && !p.dead) {
        const ribbons = this.w.char!.campaignRibbons;
        if (!ribbons.includes(k.site.id)) {
          ribbons.push(k.site.id);
          this.w.log(`You earned the ${k.site.name} campaign ribbon.`, 'realm');
        }
        this.w.gainRp(400);
        this.w.gainXp(Math.round(800 + this.w.char!.level * 120), ' (keep captured)');
      }
    }
    // Lord and garrison of the new owner arrive at once; the old ones are gone.
    this.garrisonLater(k);
    for (const b of this.bands) if (b.objective === k.index && b.realm === best && BAND_KINDS[b.kind].aim === 'keep') { b.mode = 'hold'; b.holdUntil = this.w.t + 45; }
  }

  private garrisonLater(k: KeepState) {
    // Remove the dead lord's corpse later; garrison now with a partial guard.
    this.garrison(k, false);
  }

  scheduleRespawn(e: Entity) {
    this.respawns.push({ at: this.w.t + (e.respawn ?? 60), def: e.mob!, level: e.level, x: e.spawn.x, z: e.spawn.z, named: e.named ? e.name : undefined, greyjawPack: e.greyjawPack, delay: e.respawn ?? 60 });
  }

  everySecond() {
    const w = this.w;
    // monster respawns
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const r = this.respawns[i];
      if (w.t < r.at) continue;
      // don't pop up in someone's face
      const p = w.player;
      if (p && !p.dead && Math.hypot(p.x - r.x, p.z - r.z) < 25) { r.at = w.t + 5; continue; }
      this.respawns.splice(i, 1);
      const m = w.makeMob(r.def, r.level, r.x, r.z, r.named);
      m.respawn = r.delay;
      m.greyjawPack = r.greyjawPack;
      w.add(m);
    }
    // keep upkeep: refill guards when quiet; rebuild a broken gate after a while
    for (const k of this.keeps) {
      for (const [r, v] of k.attackers) k.attackers.set(r, v * 0.995);
      const quiet = w.t - k.lastAttacked > 30;
      k.guardIds = k.guardIds.filter((id) => {
        const g = w.get(id);
        return g && !g.dead;
      });
      if (quiet && w.t >= k.refillAt && k.guardIds.length < GUARD_SLOTS.length) {
        const used = new Set(k.guardIds.map((id) => (w.get(id) as Entity & { slot?: number }).slot));
        const slot = GUARD_SLOTS.findIndex((_, i) => !used.has(i));
        if (slot >= 0) this.addGuard(k, slot);
        k.refillAt = w.t + 25;
      }
      const door = w.get(k.doorId);
      if (door?.dead && w.t - k.lastAttacked > 90) {
        w.remove(door);
        const gp = w.keepToWorld(k.site, KEEP_HALF, 0);
        const nd = w.makeCombatant('door', 'warden', 0, 24, gp.x, gp.z, k.site.name, 1, 0);
        Object.assign(nd, { realm: k.owner, cls: undefined, maxHp: DOOR_HP, hp: DOOR_HP, af: armorAf(24), radius: 3.4, speed: 0, parry: 0, block: 0, evade: 0, shield: false, facing: k.site.facing, keep: k.index });
        w.add(nd);
        k.doorId = nd.id;
      }
      const lord = w.get(k.lordId);
      if (lord?.dead && w.t - lord.deadAt > 15) {
        // the lord was killed but the keep held (no other realm had the most damage): a new lord arrives
        w.remove(lord);
        const lp = w.keepToWorld(k.site, -10, 0);
        const nl = w.makeCombatant('lord', classFor((k.owner === -1 ? 0 : k.owner) as RealmId, 'tank'), (k.owner === -1 ? 0 : k.owner) as RealmId, 22, lp.x, lp.z, lord.name, 5, 1.4);
        Object.assign(nl, { realm: k.owner, keep: k.index, scale: 1.25, look: lord.look });
        nl.ai.post = { x: lp.x, z: lp.z, facing: k.site.facing };
        w.add(nl);
        k.lordId = nl.id;
      }
    }
    this.director();
  }

  private director() {
    const w = this.w;
    for (const b of this.bands) b.members = b.members.filter((id) => { const e = w.get(id); return e && !e.dead; });
    this.bands = this.bands.filter((b) => b.members.length > 0);
    for (const r of REALM_DEFS) {
      const all = this.bands.filter((b) => b.realm === r.id);
      for (const b of all) this.tactics(b);
      // Roaming groups go their own way; the rest are the realm's push on the keeps.
      for (const b of all) {
        if (b.follow !== undefined || BAND_KINDS[b.kind].aim === 'keep') continue;
        const lead = w.get(b.members[0]);
        if (!b.goal || w.t > b.holdUntil || (lead && dist(lead, b.goal) < 8 && BAND_KINDS[b.kind].aim === 'roam')) this.newGoal(b);
      }
      const mine = all.filter((b) => b.follow !== undefined || BAND_KINDS[b.kind].aim === 'keep');
      // Defend: send the nearest marching band to a keep under attack.
      for (const k of this.keeps) {
        if (k.owner !== r.id || w.t - k.lastAttacked > 15) continue;
        if (mine.some((b) => b.objective === k.index)) continue;
        const free = mine.filter((b) => !b.defend && b.mode === 'march').sort((a, b) => this.bandDist(a, k) - this.bandDist(b, k))[0];
        if (free && this.bandDist(free, k) < 450) { free.objective = k.index; free.defend = true; free.mode = 'march'; }
      }
      for (const b of mine) {
        const k = this.keeps[b.objective];
        if (b.follow !== undefined) {
          const p = w.get(b.follow);
          const lead = w.get(b.members[0]);
          if (!p || p.dead || !lead || dist(p, lead) > 160 || Math.hypot(p.x, p.z) > 620) {
            this.resume(b);
            if (p && !p.dead && w.player === p) w.log(`[Realm] ${lead?.name ?? 'Your warband'}: We can't follow you there. Back to the fight at ${this.keeps[b.objective].site.name}!`, 'chat');
          }
          continue;
        }
        if (b.mode === 'hold' && w.t > b.holdUntil) {
          b.objective = this.pickObjective(r.id, b);
          b.mode = 'march';
          b.defend = false;
        } else if (k.owner === r.id && b.mode !== 'hold' && (!b.defend || w.t - k.lastAttacked > 25)) {
          b.mode = 'hold';
          b.holdUntil = w.t + (b.defend ? 20 : 40);
        }
      }
      // Bands gathered outside the same keep storm it together.
      const rallies = new Map<number, Warband[]>();
      for (const b of mine) if (b.mode === 'rally') rallies.set(b.objective, [...(rallies.get(b.objective) ?? []), b]);
      for (const group of rallies.values()) {
        const n = group.reduce((s, b) => s + b.members.length, 0);
        const waited = Math.min(...group.map((b) => b.rallyAt));
        const lead = group[0];
        const k = this.keeps[lead.objective];
        const door = w.get(k.doorId);
        if (n >= RALLY_SIZE || w.t - waited > 70 || !door || door.dead || lead.defend) {
          for (const b of group) b.mode = 'siege';
          const p = w.player;
          if (p && p.realm === r.id && dist(p, k.site) < 300) w.log(`[Realm] ${w.get(lead.members[0])?.name}: Storming ${k.site.name}, everyone in!`, 'chat');
        }
      }
      // the push on the keeps: about as many soldiers a minute, whether they go out as a warband or a horde
      const pushing = mine.reduce((s, b) => s + b.members.length, 0);
      const kind = w.t >= this.nextBand[r.id] ? this.nextKind(r.id, true, BAND_CAP - pushing) : null;
      if (kind) {
        const n = this.rng.int(kind.size[0], Math.min(kind.size[1], BAND_CAP - pushing));
        this.nextBand[r.id] = w.t + this.rng.range(45, 65) * Math.min(2.2, Math.max(1, n / 7.5));
        this.spawnBand(r.id, kind.kind, n);
      }
      // and those who go out for fights of their own
      const roamer = w.t >= this.nextRoam[r.id] ? this.nextKind(r.id, false, Infinity) : null;
      if (w.t >= this.nextRoam[r.id]) this.nextRoam[r.id] = w.t + this.rng.range(40, 70);
      if (roamer) this.spawnBand(r.id, roamer.kind);
    }
  }

  private bandDist(b: Warband, k: KeepState) {
    const l = this.w.get(b.members[0]);
    return l ? dist(l, k.site) : 1e9;
  }

  private pickObjective(realm: RealmId, b?: Warband): number {
    const w = this.w;
    const lead = b ? w.get(b.members[0]) : undefined;
    const from = lead ?? siteById(`gate${realm}`);
    const owned = [0, 0, 0];
    for (const k of this.keeps) if (k.owner !== -1) owned[k.owner as number]++;
    // under attack and ours: defend first
    const pushing = (x: Warband) => x.realm === realm && BAND_KINDS[x.kind].aim === 'keep';
    const threatened = this.keeps.find((k) => k.owner === realm && w.t - k.lastAttacked < 15 && !this.bands.some((x) => pushing(x) && x.objective === k.index));
    if (threatened) {
      if (b) b.defend = true;
      return threatened.index;
    }
    const cands = this.keeps.filter((k) => k.owner !== realm);
    if (!cands.length) return this.keeps.find((k) => k.owner === realm)!.index;
    const pick = this.rng.weighted(cands, (k) => {
      const d = Math.max(80, dist(from, k.site));
      let wgt = 1 / Math.pow(d / 100, 1.6);
      if (k.owner === -1) wgt *= 1.4;
      else wgt *= 1 + 0.45 * Math.max(0, owned[k.owner as number] - 2);
      if (this.bands.some((x) => pushing(x) && x.objective === k.index)) wgt *= 1.6; // join the push
      return wgt;
    });
    return pick.index;
  }

  /** Draws the kind of the realm's next group, of those going after keeps or the others, that fits under its cap and its limit for each kind. */
  private nextKind(realm: RealmId, keeps: boolean, room: number): BandTemplate | null {
    const out = (t: BandTemplate) => this.bands.filter((b) => b.realm === realm && b.kind === t.kind).length;
    const fits = Object.values(BAND_KINDS).filter((t) => (t.aim === 'keep') === keeps && t.size[0] <= room && out(t) < t.most);
    return fits.length ? this.rng.weighted(fits, (t) => t.weight) : null;
  }

  spawnBand(realm: RealmId, kind: BandKind = 'warband', size?: number) {
    const w = this.w;
    const t = BAND_KINDS[kind];
    const g = siteById(`gate${realm}`);
    const b: Warband = { id: this.bandSeq++, realm, kind, members: [], objective: 0, mode: 'march', holdUntil: 0, defend: false, rallyAt: 0 };
    if (kind === 'elite') b.company = this.rng.pick(COMPANIES[realm]);
    const n = size ?? this.rng.int(t.size[0], t.size[1]);
    const rr = () => this.rng.next();
    for (let i = 0; i < n; i++) {
      const slot = t.roles[i];
      const role = slot === 'damage' ? this.rng.weighted(Object.keys(DAMAGE) as Role[], (c) => DAMAGE[c]!)
        : slot ?? this.rng.weighted(ALL_ROLES, (c) => t.mix[c] ?? 0);
      const cls = classFor(realm, role);
      const x = g.x + Math.cos(g.facing) * (12 + this.rng.range(0, 8)) + this.rng.range(-5, 5);
      const z = g.z + Math.sin(g.facing) * (12 + this.rng.range(0, 8)) + this.rng.range(-5, 5);
      const e = w.makeCombatant('soldier', cls, realm, this.rng.int(t.levels[0], t.levels[1]), x, z, realmName(realm, rr), t.hpMul, t.dmgMul);
      e.warband = b.id;
      if (b.company) e.title = b.company;
      e.ai.mode = 'march';
      e.ai.offset = { x: -3 - Math.floor(i / 3) * 3, z: ((i % 3) - 1) * 3.2 };
      e.facing = g.facing;
      w.add(e);
      b.members.push(e.id);
    }
    this.bands.push(b);
    this.resume(b);
    const p = w.player;
    if (p && p.realm === realm && w.t > 30) {
      const name = w.get(b.members[0])!.name;
      const at = this.keeps[b.objective].site.name;
      const say = {
        warband: `Warband of ${n} forming at ${g.name}, heading for ${at}!`,
        horde: `Everyone to ${g.name}! ${n} of us so far, we're taking ${at}, all welcome!`,
        elite: `${b.company} heading out from ${g.name}. We'll be roaming near ${at}.`,
        pair: `Two of us heading out to roam near ${at}, keep an eye out for us.`,
        lone: `Off to hunt alone near ${at}. You won't see me.`,
        ambush: `${n} of us setting up on the road near ${at}. Send them our way.`,
      }[kind];
      w.log(`[Realm] ${name}: ${say}`, 'chat');
    }
    return b;
  }

  /** What a group of this realm can be told about another: its kind, and an elite group's name. */
  bandName(b: Warband) {
    return b.company ?? BAND_KINDS[b.kind].name;
  }

  /** How well this soldier's group plays. */
  skillOf(e: Entity): Skill | undefined {
    const b = this.band(e);
    return b && BAND_KINDS[b.kind].skill;
  }

  /** Does this soldier's group roam the frontier for fights, rather than go for keeps? */
  roams(e: Entity) {
    const b = this.band(e);
    return !!b && b.follow === undefined && BAND_KINDS[b.kind].aim !== 'keep';
  }

  /** Sends a group back to what it does: a keep to take, or somewhere to roam or lie in wait. */
  private resume(b: Warband) {
    b.follow = undefined;
    b.mode = 'march';
    b.defend = false;
    b.prey = b.call = undefined;
    const aim = BAND_KINDS[b.kind].aim;
    if (aim === 'keep') {
      b.goal = undefined;
      b.objective = this.pickObjective(b.realm, b);
    } else this.newGoal(b);
  }

  /** Picks where a roaming group goes next, or a stretch of road for ambushers to wait by. */
  private newGoal(b: Warband, away?: { x: number; z: number }) {
    const lead = this.w.get(b.members[0]);
    const from = lead ?? siteById(`gate${b.realm}`);
    const clear = (x: number, z: number) => Math.hypot(x, z) < FRONTIER_R - 30 && this.keeps.every((k) => dist({ x, z }, k.site) > KEEP_CLEAR);
    let goal: { x: number; z: number; facing?: number } | undefined;
    for (let tries = 0; tries < 40 && !goal; tries++) {
      if (BAND_KINDS[b.kind].aim === 'ambush') {
        // beside a road out in the frontier, facing it
        const road = this.rng.pick(ROADS.filter((r) => r.length === 2));
        const [a, c] = road, f = this.rng.range(0.15, 0.85);
        const x = a.x + (c.x - a.x) * f, z = a.z + (c.z - a.z) * f;
        const side = this.rng.chance(0.5) ? 1 : -1, len = Math.hypot(c.x - a.x, c.z - a.z), off = this.rng.range(8, 14);
        const gx = x - ((c.z - a.z) / len) * off * side, gz = z + ((c.x - a.x) / len) * off * side;
        if (clear(gx, gz)) goal = { x: gx, z: gz, facing: Math.atan2(z - gz, x - gx) };
      } else {
        const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(140, FRONTIER_R - 40);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const d = Math.hypot(x - from.x, z - from.z);
        // somewhere on from here, not across the world; away from trouble when fleeing it
        if (!clear(x, z) || (tries < 30 && (d < 80 || d > 280))) continue;
        if (away && tries < 35 && dist({ x, z }, away) < dist(from, away) + 40) continue;
        goal = { x, z };
      }
    }
    b.goal = goal ?? { x: from.x * 0.6, z: from.z * 0.6 };
    b.holdUntil = this.w.t + this.rng.range(120, 200);
    b.objective = this.keeps.reduce((best, k) => (dist(k.site, b.goal!) < dist(this.keeps[best].site, b.goal!) ? k.index : best), 0);
  }

  /** The enemies near a point that would stand together against a group: fighters, not monsters, keep lords or gates. */
  private enemiesNear(realm: RealmId, x: number, z: number, r: number) {
    const out: Entity[] = [];
    this.w.near(x, z, r, (o) => {
      if (o.dead || o.realm === realm || o.realm === -1 || o.kind === 'mob' || o.kind === 'npc' || o.kind === 'door' || o.kind === 'lord') return;
      out.push(o);
    });
    return out;
  }

  /**
   * A roaming group looks for a fight it can win: an enemy it can see, near no keep, with no more
   * friends round it than the group will take on. Anything bigger it leaves alone and heads away from.
   * A group that calls its targets then picks one: a healer first, then whoever is worst hurt.
   */
  private tactics(b: Warband) {
    const w = this.w;
    const t = BAND_KINDS[b.kind];
    const living = b.members.map((id) => w.get(id)!).filter((e) => e && !e.dead);
    const lead = living[0];
    if (!lead || b.follow !== undefined) { b.prey = b.call = undefined; return; }
    const sees = (o: Entity) => !o.dead && living.some((m) => w.canSee(m, o) && dist(m, o) < SIGHT && w.los(m, o));
    const nearKeep = (o: Entity) => this.keeps.some((k) => dist(o, k.site) < KEEP_CLEAR - 20);
    if (t.aim !== 'keep') {
      const prey = w.get(b.prey ?? -1);
      if (!prey || !sees(prey) || nearKeep(prey)) b.prey = undefined;
      if (b.prey === undefined) {
        const most = t.odds * living.length;
        let best: Entity | undefined, bd = Infinity, threat: Entity | undefined;
        for (const o of this.enemiesNear(b.realm, lead.x, lead.z, SIGHT)) {
          if (o.kind === 'guard' || !sees(o) || nearKeep(o)) continue;
          const many = this.enemiesNear(b.realm, o.x, o.z, GROUPED).length;
          if (many > most) { threat ??= o; continue; }
          const d = dist(lead, o);
          if (d < bd) { bd = d; best = o; }
        }
        b.prey = best?.id;
        // too many to take on, and nobody worth picking off: make off the other way
        if (!best && threat && dist(lead, threat) < 45 && w.t - lead.lastCombat > 4) this.newGoal(b, threat);
      }
    }
    if (!t.skill.focus) { b.call = undefined; return; }
    // once the group is in a fight, every enemy near it is in the fight: the healer at the back too
    const call = w.get(b.call ?? -1);
    const near: Entity[] = [];
    let engaged = false;
    for (const m of living) {
      for (const o of this.enemiesNear(b.realm, m.x, m.z, 35)) {
        if (near.includes(o) || o.kind === 'guard' || !sees(o) || w.has(o, 'mez')) continue;
        near.push(o);
        if (o.target === m.id || m.target === o.id || m.threat.has(o.id) || o.id === b.prey) engaged = true;
      }
    }
    if (!engaged) { b.call = undefined; return; }
    // finish one that is nearly down; otherwise a healer, else the most hurt
    if (call && near.includes(call) && call.hp < call.maxHp * 0.35) return;
    const healer = (o: Entity) => !!o.cls && CLASSES[o.cls].arch === 'healer';
    near.sort((a, c) => +healer(c) - +healer(a) || a.hp / a.maxHp - c.hp / c.maxHp || a.id - c.id);
    b.call = near[0].id;
  }

  band(e: Entity) {
    return this.bands.find((b) => b.id === e.warband);
  }

  /** Where a soldier should stay near: its warband leader. */
  anchorOf(e: Entity): { x: number; z: number } | null {
    const b = this.band(e);
    if (!b) return null;
    if (b.follow !== undefined) return this.w.get(b.follow) ?? null;
    const lead = this.w.get(b.members[0]);
    if (!lead || lead === e) return { x: e.x, z: e.z };
    return lead;
  }

  soldierMove(e: Entity, dt: number) {
    const w = this.w;
    const b = this.band(e);
    if (!b) return;
    const k = this.keeps[b.objective];
    const lead = w.get(b.members[0])!;
    const H = KEEP_HALF;
    if (b.follow !== undefined) {
      const p = w.get(b.follow);
      if (p) {
        const i = b.members.indexOf(e.id);
        const o = { x: -3.5 - Math.floor(i / 3) * 2.8, z: ((i % 3) - 1) * 3 };
        const cs = Math.cos(p.facing), sn = Math.sin(p.facing);
        const tx = p.x + o.x * cs - o.z * sn, tz = p.z + o.x * sn + o.z * cs;
        const d = Math.hypot(tx - e.x, tz - e.z);
        if (d > 1.2) {
          e.sprinting = d > 12;
          w.moveToward(e, tx, tz, dt, 0.6, d > 6 ? 1.25 : 0.95);
        } else {
          e.sprinting = false;
          e.facing = p.facing;
        }
        return;
      }
    }
    if (b.goal && b.follow === undefined) {
      // roaming: the leader heads for the group's goal (or waits there, by the road); the rest keep formation
      if (e === lead) {
        const g = b.goal;
        if (w.moveToward(e, g.x, g.z, dt, 2, BAND_KINDS[b.kind].aim === 'ambush' ? 0.9 : 0.8) < 2.5 && g.facing !== undefined) e.facing = g.facing;
        return;
      }
    } else if (b.mode === 'march' || b.mode === 'siege' || b.mode === 'rally') {
      const gateOut = w.keepToWorld(k.site, H + 12, 0);
      const rally = w.keepToWorld(k.site, H + 60, 0);
      const theirs = k.owner !== b.realm;
      if (theirs && b.mode === 'march' && (dist(lead, rally) < 14 || dist(lead, gateOut) < 30)) {
        b.mode = b.defend ? 'siege' : 'rally';
        b.rallyAt = w.t;
      }
      if (b.mode === 'rally' && e === lead) {
        e.facing = angleTo(e, k.site);
        return;
      }
      if (b.mode === 'siege' && theirs) {
        const door = w.get(k.doorId);
        if (door && !door.dead) {
          e.target = door.id;
          e.ai.mode = 'combat';
          w.moveToward(e, door.x, door.z, dt, 2 + door.radius);
          return;
        }
        const lord = w.get(k.lordId);
        if (lord && !lord.dead) {
          e.target = lord.id;
          e.ai.mode = 'combat';
          w.moveToward(e, lord.x, lord.z, dt, 2);
          return;
        }
        const inside = w.keepToWorld(k.site, -4, 0);
        w.moveToward(e, inside.x, inside.z, dt, 3);
        return;
      }
      if (e === lead && b.mode === 'march') {
        const dest = theirs && !b.defend ? rally : gateOut;
        w.moveToward(e, dest.x, dest.z, dt, 2, 0.8);
        return;
      }
    }
    if (b.mode === 'hold' && e === lead) {
      const inner = w.keepToWorld(k.site, 0, 0);
      w.moveToward(e, inner.x, inner.z, dt, 4, 0.7);
      return;
    }
    // follow the leader in formation
    const o = e.ai.offset ?? { x: -3, z: 0 };
    const cs = Math.cos(lead.facing), sn = Math.sin(lead.facing);
    const tx = lead.x + o.x * cs - o.z * sn, tz = lead.z + o.x * sn + o.z * cs;
    const d = Math.hypot(tx - e.x, tz - e.z);
    if (d > 1) w.moveToward(e, tx, tz, dt, 0.5, d > 8 ? 1.15 : 0.85);
    else e.facing = lead.facing;
  }

  /** The player takes command of the warband this soldier belongs to. */
  lead(soldier: Entity, player: Entity): Warband | null {
    const b = this.band(soldier);
    if (!b || b.realm !== player.realm) return null;
    for (const o of this.bands) if (o.follow === player.id && o !== b) o.follow = undefined;
    b.follow = player.id;
    return b;
  }

  release(player: Entity) {
    for (const b of this.bands) {
      if (b.follow !== player.id) continue;
      this.resume(b);
    }
  }

  ledBy(player: Entity): Warband | undefined {
    return this.bands.find((b) => b.follow === player.id);
  }

  ambientChat() {
    const w = this.w;
    const p = w.player!;
    const zone = w.geo.zoneAt(p.x, p.z);
    const r = this.rng;
    if (zone.kind === 'home' && zone.realm === p.realm) {
      const advs = w.list.filter((e) => e.kind === 'adventurer' && e.realm === p.realm && !e.dead);
      if (!advs.length) return;
      const a = r.pick(advs);
      const mobs = Object.values(MOB_BY_ID).filter((m) => m.levels[0] <= a.level + 2 && m.levels[1] >= a.level - 2 && (!m.realms || m.realms.includes(p.realm as RealmId)));
      const mob = mobs.length ? r.pick(mobs).name : 'wolf';
      const owned = this.keeps.filter((k) => k.owner === p.realm);
      const lost = this.keeps.filter((k) => k.owner !== p.realm && k.site.realm === p.realm);
      const lines = [
        `LFG ${mob}s, anyone?`,
        `where do the ${mob}s spawn?`,
        `just dinged ${a.level}!`,
        `anyone else think ${mob}s hit way too hard`,
        `who's heading to the frontier tonight?`,
        `selling a Fine ${r.pick(['Broadsword', 'Longbow', 'Runed Staff', 'Hauberk', 'Jerkin'])}, pst`,
        `brb`,
        `how do I get to ${REALM_DEFS[p.realm as RealmId].gate}? talk to the porter in town?`,
        `train of ${mob}s coming down the road, sorry!!`,
      ];
      if (owned.length) lines.push(`${r.pick(owned).site.name} is still ours, nice work out there`);
      if (lost.length) lines.push(`we need to take back ${r.pick(lost).site.name}, any takers?`);
      w.log(`[Region] ${a.name}: ${r.pick(lines)}`, 'chat');
    } else if (zone.kind === 'frontier') {
      const sol = w.list.filter((e) => e.kind === 'soldier' && e.realm === p.realm && !e.dead);
      if (!sol.length) return;
      const s = r.pick(sol);
      const b = this.band(s);
      if (!b) return;
      const k = this.keeps[b.objective];
      const lines = b.goal ? [`quiet out here near ${k.site.name}`, `anyone seen anything near ${k.site.name}?`, `${this.bandName(b)} still out near ${k.site.name}`] :
        b.mode === 'siege' ? [`on the gate of ${k.site.name}, need more bodies!`, `healers to ${k.site.name}!`] :
        b.mode === 'hold' ? [`holding ${k.site.name}`, `${k.site.name} is secure for now`] :
        [`moving on ${k.site.name}`, `group up, heading to ${k.site.name}`, `eyes open, enemies spotted near ${k.site.name}`];
      w.log(`[Realm] ${s.name}: ${r.pick(lines)}`, 'chat');
    }
  }
}

export { angleTo };
