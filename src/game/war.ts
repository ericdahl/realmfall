/** The realm war: keeps, their garrisons, and the warbands each realm sends out to take them. */
import { REALM_DEFS, ROADS, FRONTIER_R, siteById, KEEP_HALF, type RealmId, type Site } from './geo';
import { ALL_ROLES, CLASSES, MOB_BY_ID, armorAf, realmName, realmRank, classFor, type Role, type MobDef, type ClassId } from './data';
import type { Entity, RivalMember, RivalRecord, Team } from './types';
import { AVENGER, bump, encounterLine, memberId, memberOf, RIVALS } from './rivals';
import { makeItem } from './items';
import { handedOrigin, heroDay } from './provenance';
import { dist, angleTo, moneyText, type World } from './world';
import { Rng } from './rng';
import { Sightings } from './sightings';
import { HEDGES_GATE, KEEP_PERKS, hasPerk } from './perks';
import { canChampion, rollChampion } from './affixes';
import { Crowns, type CampaignSummary } from './crowns';
import { gateBroken, keepFell } from './chronicle';
import { keepTaken } from './companionGear';
import { keepRemembered } from './memories';
import { bringRam, heroRam, type Ram } from './siege';
import { SUPPLY, escorted, guarding, supplied, supplySecond, type Wagon } from './supply';
import { GATE_PER_LEVEL, HEALER_AT, VETERAN_LORD, WORKS, anyWorks, cleanWorks, emptyWorks, nextCost, patron, type KeepWorks, type WorkId } from './keepWorks';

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
  /** what heroes of the realm have paid for here; lost with the keep */
  works: KeepWorks;
  /** the healer in the keep's tent, if one has been paid for */
  tentId: number;
  /** when its boiling oil is hot again (siege.ts) */
  oilAt?: number;
  /** until when a supply wagon's load keeps it supplied (supply.ts) */
  suppliedUntil?: number;
}

/** The kinds of group a realm sends out, from a lone stealther to a horde. */
export type BandKind = 'warband' | 'horde' | 'elite' | 'pair' | 'lone' | 'ambush' | 'escort';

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
  /** what it goes out to do: take keeps, roam the frontier for fights, lie in wait by a road, or see a supply wagon home */
  aim: 'keep' | 'roam' | 'ambush' | 'escort';
  /** the most enemy strength it takes on, against its own (see `strength`) */
  odds: number;
  /** the share of its members it can lose, still outnumbered, before it breaks and falls back (1: never) */
  breaks: number;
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
  warband: { kind: 'warband', name: 'Warband', size: [6, 9], levels: [16, 20], roles: ['tank'], mix: { tank: 0.3, healer: 0.24, stealther: 0.12, singer: 0.1, archer: 0.19, caster: 0.19 }, hpMul: 1, dmgMul: 1, skill: PLAIN, aim: 'keep', odds: 2.5, breaks: 0.5, weight: 40, most: Infinity },
  horde: { kind: 'horde', name: 'Horde', size: [14, 20], levels: [14, 18], roles: ['tank'], mix: { tank: 0.3, archer: 0.25, caster: 0.25, healer: 0.08, stealther: 0.07, singer: 0.05 }, hpMul: 0.95, dmgMul: 0.95, skill: SLOPPY, aim: 'keep', odds: Infinity, breaks: 0.35, weight: 12, most: 1 },
  elite: { kind: 'elite', name: 'Elite group', size: [8, 8], levels: [20, 20], roles: ['tank', 'healer', 'singer', 'caster', 'healer', 'caster', 'archer', 'stealther'], mix: {}, hpMul: 1.12, dmgMul: 1.1, skill: SHARP, aim: 'roam', odds: 1.5, breaks: 0.75, weight: 12, most: 1 },
  pair: { kind: 'pair', name: 'Pair', size: [2, 2], levels: [18, 20], roles: ['damage', 'healer'], mix: {}, hpMul: 1.05, dmgMul: 1.05, skill: { ...SHARP, react: 0.15 }, aim: 'roam', odds: 1, breaks: 0.5, weight: 14, most: 1 },
  lone: { kind: 'lone', name: 'Lone stealther', size: [1, 1], levels: [20, 20], roles: ['stealther'], mix: {}, hpMul: 1.1, dmgMul: 1.1, skill: SHARP, aim: 'roam', odds: 1, breaks: 1, weight: 12, most: 2 },
  ambush: { kind: 'ambush', name: 'Ambushers', size: [3, 5], levels: [17, 20], roles: ['stealther'], mix: { stealther: 0.6, archer: 0.4 }, hpMul: 1.05, dmgMul: 1.05, skill: { ...SHARP, react: 0.15 }, aim: 'ambush', odds: 1.3, breaks: 0.5, weight: 10, most: 1 },
  // sent out with each supply wagon (supply.ts), never drawn at random
  escort: { kind: 'escort', name: 'Wagon escort', size: [3, 3], levels: [17, 19], roles: ['tank', 'healer', 'archer'], mix: {}, hpMul: 1, dmgMul: 1, skill: PLAIN, aim: 'escort', odds: Infinity, breaks: 1, weight: 0, most: Infinity },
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
  /** how many it counts itself at full strength: as it set out, or as it last regrouped */
  size0: number;
  /** where a broken group is falling back to, until when, and when it is rested enough to go out again */
  retreat?: { x: number; z: number; place: string; until: number; regroupAt?: number };
  /** an exposed crown the group marches on, instead of a keep: the realm whose crown it is */
  crown?: RealmId;
  /** members left behind when the group broke: they fight on where they are */
  cutOff?: number[];
  /** the besieged keep whose reinforcements a group waits on the road for */
  intercept?: number;
  /** a group going for a keep stands off from a fight too big for it until then */
  waitUntil?: number;
  waitSince?: number;
  /** when a company hunting the hero next looks where they are */
  retargetAt?: number;
  /** two members sent after a fleeing enemy */
  chase?: { ids: number[]; target: number; until: number };
  /** an elite company called to a hero by Summon the company: whom it keeps near, and until when */
  summon?: { by: number; until: number };
  /** an elite company's captain, and whether it has had its word with the hero this outing */
  captain?: number;
  greeted?: boolean;
  /** when one of it whom the hero has met before may have a word about the last time, and whether one has */
  recallAt?: number;
  recalled?: boolean;
}

/** The orders a hero of high enough realm rank can give the whole realm. */
export type OrderId = 'muster' | 'recall' | 'company';
export const ORDERS: Record<OrderId, { name: string; rank: number; recast: number }> = {
  /** the next two keep-bound bands go for a chosen keep */
  muster: { name: 'Call a muster', rank: 3, recast: 300 },
  /** every keep-bound band within RECALL_R turns to defend a keep */
  recall: { name: 'Sound the recall', rank: 5, recast: 300 },
  /** the realm's elite company comes to the hero and stays near for SUMMON_FOR seconds */
  company: { name: 'Summon the company', rank: 7, recast: 600 },
};
export const ORDER_IDS = Object.keys(ORDERS) as OrderId[];
/** How many bands a muster sends, for how long it waits for them, how far a recall carries and how long a summoned company stays. */
export const MUSTER_BANDS = 2, MUSTER_FOR = 300, RECALL_R = 450, SUMMON_FOR = 180;

const clock = (s: number) => { const c = Math.ceil(s); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };

/** A realm's elite group that lasts across encounters: the same company, the same members back after they fall. */
export interface Rival {
  realm: RealmId;
  company: string;
  /** who is in it, in their places: a place is a person for good (`memberId`) */
  roster: RivalMember[];
  /** times it has been wiped out */
  defeats: number;
  /** the hero it is looking for, having killed them */
  hunts?: number;
}

/**
 * What a set of fighters is worth in a fight: each counts for its share of health left,
 * more for a higher level, and more for a tougher, harder-hitting kind.
 */
export function strength(es: Entity[]) {
  let s = 0;
  for (const e of es) {
    if (e.dead || e.maxHp <= 0) continue;
    s += (e.hp / e.maxHp) * Math.pow(Math.max(1, e.level) / 20, 1.5) * Math.sqrt((e.hpMul || 1) * (e.dmgMul || 1));
  }
  return s;
}

/** What the time of day does to a realm's turnout: hordes gather of an evening; stealthers and pairs go out at night. */
export function turnout(dayFrac: number, kind: BandKind) {
  const evening = dayFrac >= 0.72 && dayFrac < 0.92, night = dayFrac >= 0.92 || dayFrac < 0.2;
  if (evening) return kind === 'horde' ? 2.5 : kind === 'warband' ? 1.2 : 1;
  if (night) return kind === 'lone' || kind === 'pair' ? 2 : kind === 'ambush' ? 1.5 : kind === 'horde' ? 0.4 : kind === 'elite' ? 0.8 : 1;
  return 1;
}

interface Respawn { at: number; def: MobDef; level: number; x: number; z: number; named?: string; greyjawPack?: boolean; delay: number; elite?: boolean; noReward?: boolean }

/** The most soldiers a realm has out after keeps; roaming groups go out besides, up to each kind's limit. */
const BAND_CAP = 26;
/** How far a roaming group looks for a fight, and how close together enemies count as one group. */
const SIGHT = 60, GROUPED = 20;
/** Roaming groups keep this far from keeps, whose guards are not their business. */
export const KEEP_CLEAR = 95;
/** A group with this few left joins a bigger one of its realm going the same way. */
export const STRAGGLERS = 3;
/** How near another group stragglers must be to join it. */
const JOIN = 50;
/** How long a broken group rests where it fell back to before it goes out again. */
export const REGROUP = 20;
/** Realm points for helping wipe out an enemy realm's named company. */
export const RIVAL_RP = 500;
/** More realm points for wiping out a company for each kill in its streak; the most a streak counts; what each kill adds to its health and damage. */
export const RIVAL_STREAK_RP = 150, RIVAL_STREAK_MAX = 5, RIVAL_STREAK_HP = 0.04, RIVAL_STREAK_DMG = 0.03;
/** How close the hero must come before a company's captain has a word. */
export const CAPTAIN_GREETS = 40;
/** How long after the captain's word one the hero has met before has theirs. */
export const RECALL_AFTER = 3;
const GUARD_SLOTS: [number, number, Role][] = [
  [KEEP_HALF - 6, -6, 'tank'],
  [KEEP_HALF - 6, 6, 'tank'],
  [KEEP_HALF - 12, -10, 'archer'],
  [KEEP_HALF - 12, 10, 'healer'],
  [-4, 12, 'caster'],
  // the barracks' posts, held only once a hero has paid for them
  [-4, -12, 'archer'],
  [KEEP_HALF - 16, 0, 'tank'],
];
/** the posts every keep has; the barracks add the rest */
const BASE_SLOTS = 5;
export const DOOR_HP = 2600;
const RALLY_SIZE = 10;

export class War {
  private w: World;
  keeps: KeepState[] = [];
  bands: Warband[] = [];
  private respawns: Respawn[] = [];
  /** Whether a named monster of this name is waiting to come back. */
  returning(name: string) {
    return this.respawns.some((r) => r.named === name);
  }
  private nextBand: number[] = [6, 10, 14];
  private nextRoam: number[] = [20, 28, 36];
  private bandSeq = 1;
  private rng: Rng;
  /** Captures so far, for tests and the war map. */
  history: { t: number; keep: number; from: Team; to: Team }[] = [];
  /** the rams storming forces have brought up (siege.ts) */
  rams: Ram[] = [];
  /** supply wagons on the road, and their escorts on the way home after (supply.ts) */
  wagons: Wagon[] = [];
  /** when each realm sends its next wagon */
  nextWagon: number[] = [SUPPLY.every, SUPPLY.every, SUPPLY.every];
  /** each realm's named company, once it has gone out */
  rivals: (Rival | undefined)[] = [undefined, undefined, undefined];

  /** Enemy groups called out in realm chat. */
  sightings: Sightings;
  /** the realms' crowns, and the campaign they are fought over */
  crowns: Crowns;

  /** set while a band goes out at a hero's call, which says so itself */
  private hush = false;

  /** A realm's muster: the keep its next keep-bound bands go for, how many more, and until when. */
  muster: ({ keep: number; left: number; until: number } | undefined)[] = [undefined, undefined, undefined];

  constructor(w: World) {
    this.w = w;
    this.rng = new Rng(w.seed * 31 + 5);
    this.sightings = new Sightings(w, this, new Rng(w.seed * 31 + 7));
    this.crowns = new Crowns(w);
  }

  addKeep(site: Site, index: number): KeepState {
    const k: KeepState = { index, site, owner: site.realm, doorId: 0, lordId: 0, guardIds: [], lastAttacked: -999, attackers: new Map(), capturedAt: -999, announcedAt: -999, refillAt: 0, works: emptyWorks(), tentId: 0 };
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
      band.retreat ? `Falling back to ${band.retreat.place}` :
      band.intercept !== undefined ? `Watching the road to ${this.keeps[band.intercept].site.name}` :
      aim === 'escort' ? `Escorting a supply wagon to ${objective}` :
      aim === 'ambush' ? (band.prey !== undefined ? `Springing an ambush near ${objective}` : `Lying in wait near ${objective}`) :
      aim === 'roam' ? (band.prey !== undefined || band.call !== undefined ? `Fighting near ${objective}` : `Roaming near ${objective}`) :
      band.defend ? `Defending ${objective}` : orders[band.mode];
    // an elite group goes by its company; the rest by their kind and number
    const label = band.company ?? `${BAND_KINDS[band.kind].name} ${band.id}`;
    return { leader: living[0], strength: living.length, objective, order, label };
  }

  localSiege(player: Entity) {
    let nearest = 120;
    let objective: { keep: KeepState; target: Entity; ram: boolean } | undefined;
    for (const keep of this.keeps) {
      // Captures clear the attackers before the replacement garrison arrives.
      if (!keep.attackers.size || this.w.t - keep.lastAttacked >= 15) continue;
      const distance = dist(player, keep.site);
      if (distance > nearest) continue;
      const gate = this.w.get(keep.doorId);
      const target = gate && !gate.dead ? gate : this.w.get(keep.lordId);
      if (!target || target.dead) continue;
      nearest = distance;
      objective = { keep, target, ram: false };
    }
    // the hero is putting their back into a ram at this gate
    if (objective) objective.ram = heroRam(this.w)?.keep === objective.keep.index;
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
    // each realm's Gate Wardens, and the Crownwarden behind them
    this.crowns.setup();
  }

  /** How many keeps each realm holds. */
  owned(): number[] {
    const owned = [0, 0, 0];
    for (const k of this.keeps) if (k.owner !== -1) owned[k.owner as number]++;
    return owned;
  }

  /** A guard has died: if it was a Crownwarden whose crown was exposed, the campaign is won and a new one begins. */
  crownSlain(d: Entity, killer: Entity): CampaignSummary | null {
    const taken: [number, number, number] = [0, 0, 0];
    for (const h of this.history) if (h.to !== -1) taken[h.to as number]++;
    const won = this.crowns.slain(d, killer, taken);
    if (won) this.newCampaign();
    return won;
  }

  /**
   * The war starts again: every keep back with the realm that first held it and a full garrison,
   * what heroes paid for there gone, every band called home, the crowns safe, the history cleared.
   */
  newCampaign() {
    const w = this.w;
    for (const b of this.bands) for (const id of b.members) { const e = w.get(id); if (e) w.remove(e); }
    this.bands = [];
    this.muster = [undefined, undefined, undefined];
    this.history = [];
    for (const k of this.keeps) {
      Object.assign(k, { owner: k.site.realm, lastAttacked: -999, capturedAt: -999, announcedAt: -999, works: emptyWorks() });
      k.attackers.clear();
      this.garrison(k, true);
    }
    this.nextBand = [w.t + 6, w.t + 10, w.t + 14];
    this.nextRoam = [w.t + 20, w.t + 28, w.t + 36];
    for (const r of this.wagons) { const e = w.get(r.id); if (e) w.remove(e); }
    this.wagons = [];
    this.nextWagon = [w.t + SUPPLY.every, w.t + SUPPLY.every, w.t + SUPPLY.every];
    this.crowns.reset();
  }

  /** Who holds each keep, by site id, to save the war between visits. */
  snapshot(): Record<string, Team> {
    return Object.fromEntries(this.keeps.map((k) => [k.site.id, k.owner]));
  }

  /** What heroes have paid for at each keep, by site id, with the realm that holds it. */
  worksSnapshot(): Record<string, { owner: Team; works: KeepWorks }> {
    const out: Record<string, { owner: Team; works: KeepWorks }> = {};
    for (const k of this.keeps) if (anyWorks(k.works)) out[k.site.id] = { owner: k.owner, works: structuredClone(k.works) };
    return out;
  }

  /**
   * Puts back saved works, after `restore`. A keep that has changed hands since (while the browser
   * was away, say) lost its works when it fell, so they are only put back for the realm that paid.
   */
  restoreWorks(saved: Record<string, { owner: Team; works: unknown }>) {
    for (const k of this.keeps) {
      const s = saved[k.site.id];
      if (!s || s.owner !== k.owner || k.owner === -1) continue;
      k.works = cleanWorks(s.works);
      this.garrison(k, true);
    }
  }

  /**
   * Puts the keeps back in the hands of a saved war: each keep held by someone else gets that
   * realm's gate, lord and a full garrison. Unknown keeps and owners are ignored. Nobody is told,
   * and no vault patrol sets out: this is how the war already stood, not a capture.
   */
  restore(owners: Record<string, Team>) {
    const changed: KeepState[] = [];
    for (const k of this.keeps) {
      const o = owners[k.site.id];
      if (o !== -1 && o !== 0 && o !== 1 && o !== 2) continue;
      if (o === k.owner) continue;
      k.owner = o;
      k.attackers.clear();
      k.works = emptyWorks();
      changed.push(k);
    }
    // every owner first, so a new gate is built with the perks of the war as it now stands
    for (const k of changed) this.garrison(k, true);
  }

  /** A gate's health when it is built or rebuilt: more for a realm that holds Thornhold's hedges. */
  gateHp(owner: Team, k?: KeepState) {
    return Math.round(DOOR_HP * (hasPerk(this.w, owner, 'hedges') ? HEDGES_GATE : 1) * (1 + GATE_PER_LEVEL * (k?.works.gate ?? 0)));
  }

  /** How many guard posts a keep has: five, and one more for each level of barracks. */
  slots(k: KeepState) {
    return BASE_SLOTS + k.works.barracks;
  }

  /** The hero who has paid the most toward a keep's works, or null. */
  patron(k: KeepState) {
    return patron(k.works);
  }

  /** Why the player can't pay for the next level of this work here, or null if they can. */
  workBlocked(i: number, id: WorkId): string | null {
    const w = this.w, p = w.player, ch = w.char, k = this.keeps[i];
    if (!p || !ch || !k) return 'No hero to pay for it';
    if (k.owner !== p.realm) return `Your realm doesn't hold ${k.site.name}`;
    const cost = nextCost(k.works, id);
    if (cost === null) return 'Already built';
    if (ch.copper < cost) return `Costs ${moneyText(cost)}`;
    return null;
  }

  /** The player pays for the next level of a work at a keep: null if it is done, or why not. */
  buyWork(i: number, id: WorkId): string | null {
    const why = this.workBlocked(i, id);
    if (why) return why;
    const w = this.w, ch = w.char!, k = this.keeps[i];
    const cost = nextCost(k.works, id)!;
    ch.copper -= cost;
    k.works.paid[ch.name] = (k.works.paid[ch.name] ?? 0) + cost;
    if (id === 'gate') {
      k.works.gate++;
      // a standing gate takes the extra health at once
      const door = w.get(k.doorId);
      if (door && !door.dead) {
        const hp = this.gateHp(k.owner, k);
        door.hp += hp - door.maxHp;
        door.maxHp = hp;
      }
    } else if (id === 'barracks') {
      k.works.barracks++;
      this.addGuard(k, this.slots(k) - 1);
    } else if (id === 'lord') {
      k.works.lord = true;
      const lord = w.get(k.lordId);
      if (lord && !lord.dead) {
        lord.hpMul *= VETERAN_LORD;
        w.applyDerived(lord);
      }
    } else {
      k.works.tent = true;
      this.pitchTent(k);
    }
    const level = id === 'gate' ? ` (level ${k.works.gate})` : id === 'barracks' ? ` (level ${k.works.barracks})` : '';
    w.log(`You pay ${moneyText(cost)} for ${WORKS[id].name.toLowerCase()}${level} at ${k.site.name}.`, 'system');
    return null;
  }

  /** The healer's tent: its healer stands inside the walls while the keep is held. */
  private pitchTent(k: KeepState) {
    const w = this.w;
    const old = w.get(k.tentId);
    if (old) w.remove(old);
    k.tentId = 0;
    if (!k.works.tent || k.owner === -1) return;
    const at = w.keepToWorld(k.site, HEALER_AT.u, HEALER_AT.v);
    const healer = w.makeNpc('healer', `Healer of ${k.site.name}`, k.owner as RealmId, at.x, at.z, k.site.facing);
    healer.y = w.geo.standY(at.x, at.z);
    w.add(healer);
    k.tentId = healer.id;
  }

  /** Where a hero can give orders: out on the frontier, or at their own realm's gate. */
  canCommand(p: Entity) {
    if (p.realm === -1) return false;
    return Math.hypot(p.x, p.z) <= FRONTIER_R + 20 || dist(p, siteById(`gate${p.realm}`)) < 60;
  }

  /** Why the player can't give this order now, or null if they can. */
  orderBlocked(id: OrderId, keep?: number): string | null {
    const w = this.w, p = w.player, ch = w.char;
    if (!p || !ch) return 'No hero to give it';
    const o = ORDERS[id];
    if (realmRank(ch.rp) < o.rank - 1) return `Needs realm rank ${o.rank}`;
    const left = w.orderReadyAt[id] - w.t;
    if (left > 0) return `Ready in ${clock(left)}`;
    if (p.dead) return 'Not while you are dead';
    if (!this.canCommand(p)) return 'Only on the frontier or at your gate';
    if (id === 'company') return null;
    const k = keep === undefined ? undefined : this.keeps[keep];
    if (!k) return 'Choose a keep';
    if (id === 'muster' && k.owner === p.realm) return `Your realm already holds ${k.site.name}`;
    if (id === 'recall' && k.owner !== p.realm) return `Your realm doesn't hold ${k.site.name}`;
    if (id === 'recall' && !this.recallable(p.realm as RealmId, k).length) return `No band is near enough to answer`;
    return null;
  }

  /** The player gives an order to their realm: null if it is given, or why not. */
  order(id: OrderId, keep?: number): string | null {
    const why = this.orderBlocked(id, keep);
    if (why) return why;
    const w = this.w, p = w.player!;
    const realm = p.realm as RealmId;
    if (id === 'muster') {
      const k = this.keeps[keep!];
      this.muster[realm] = { keep: k.index, left: MUSTER_BANDS, until: w.t + MUSTER_FOR };
      this.herald(realm, `Muster at ${k.site.name}! Next bands out, on me.`);
    } else if (id === 'recall') {
      const k = this.keeps[keep!];
      for (const b of this.recallable(realm, k)) {
        b.objective = k.index;
        b.defend = true;
        b.goal = undefined;
        b.waitUntil = undefined;
        // they hold it long enough to get there and look round, then go back to their own plans
        b.mode = 'hold';
        b.holdUntil = w.t + this.bandDist(b, k) / 3 + 30;
      }
      this.herald(realm, `Fall back to ${k.site.name}! Every band near, to the walls!`);
    } else {
      let b = this.bands.find((x) => x.realm === realm && x.kind === 'elite' && x.members.length);
      const fresh = !b;
      if (!b) { this.hush = true; b = this.spawnBand(realm, 'elite'); this.hush = false; }
      b.intercept = undefined;
      b.prey = b.call = undefined;
      b.summon = { by: p.id, until: w.t + SUMMON_FOR };
      b.goal = { x: p.x, z: p.z };
      b.holdUntil = w.t + SUMMON_FOR;
      b.retargetAt = w.t + 10;
      this.herald(realm, fresh ? `${b.company} setting out from the gate to find you.` : `${b.company} on our way to you.`, b);
    }
    w.orderReadyAt[id] = w.t + ORDERS[id].recast;
    return null;
  }

  /** The bands of a realm that answer a recall to this keep. */
  private recallable(realm: RealmId, k: KeepState) {
    return this.bands.filter((b) => b.realm === realm && b.members.length && b.follow === undefined && !b.retreat
      && BAND_KINDS[b.kind].aim === 'keep' && this.bandDist(b, k) <= RECALL_R);
  }

  /** An order called out in realm chat by one of the realm's soldiers. */
  private herald(realm: RealmId, text: string, from?: Warband) {
    const w = this.w;
    const band = from ?? this.bands.find((b) => b.realm === realm && b.members.length);
    const name = band ? w.get(band.members[0])?.name : undefined;
    w.log(`[Realm] ${name ?? 'A herald'}: ${text}`, 'chat');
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
    door.maxHp = door.hp = this.gateHp(owner, k);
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
    const lord = w.makeCombatant('lord', classFor((owner === -1 ? 0 : owner) as RealmId, 'tank'), (owner === -1 ? 0 : owner) as RealmId, 22, lp.x, lp.z, lordName, this.lordHp(k), 1.4);
    lord.realm = owner;
    lord.keep = k.index;
    lord.scale = 1.25;
    lord.ai.post = { x: lp.x, z: lp.z, facing: k.site.facing };
    lord.facing = k.site.facing;
    if (owner === -1) lord.look = { body: '#4b5a6b', trim: '#b8c6d6', helm: true };
    w.add(lord);
    k.lordId = lord.id;
    const n = full ? this.slots(k) : 2;
    for (let i = 0; i < n; i++) this.addGuard(k, i);
    k.refillAt = w.t + 20;
    this.pitchTent(k);
  }

  /** A lord's health multiplier: a veteran has a quarter more. */
  private lordHp(k: KeepState) {
    return 5 * (k.works.lord ? VETERAN_LORD : 1);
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
      if (this.w.char && this.patron(k) === this.w.char.name) {
        this.w.log(`${k.site.name}, your keep, is under attack!`, 'realm');
        this.w.events.push({ type: 'keepAlarm', keep: k.index });
      } else this.w.log(`${k.site.name} is under attack!`, 'realm');
    }
  }

  breached(door: Entity) {
    const k = this.keeps[door.keep!];
    const p = this.w.player;
    if (p) this.w.log(`The gate of ${k.site.name} has been breached!`, 'realm');
    this.w.events.push({ type: 'breach', keep: k.index });
    gateBroken(this.w, k.index, door);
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
    // whatever heroes paid for here is lost with it
    const paidFor = !!this.w.char && (this.w.char.name in k.works.paid);
    k.works = emptyWorks();
    this.history.push({ t: this.w.t, keep: k.index, from, to: best });
    keepFell(this.w, k, from, best, lord);
    this.w.events.push({ type: 'capture', keep: k.index, realm: best, from });
    if (this.w.char && best === this.w.char.realm) {
      keepTaken(this.w, k.site);
      keepRemembered(this.w, k.site);
    }
    const p = this.w.player;
    if (p) {
      this.w.log(`${REALM_DEFS[best as RealmId].name} has captured ${k.site.name}!`, 'realm');
      const perk = KEEP_PERKS[k.site.id];
      if (perk && best === p.realm) this.w.log(`${k.site.name} is ours: ${perk.ours}.`, 'realm');
      else if (perk && from === p.realm) this.w.log(`${k.site.name} is lost, and ${perk.lost} with it.`, 'realm');
      if (paidFor) this.w.log(`${k.site.name} has fallen, and your works with it.`, 'realm');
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
    this.respawns.push({ at: this.w.t + (e.respawn ?? 60), def: e.mob!, level: e.level, x: e.spawn.x, z: e.spawn.z, named: e.named ? e.name : undefined, greyjawPack: e.greyjawPack, delay: e.respawn ?? 60, elite: e.rank === 'elite', noReward: e.noReward });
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
      // an ordinary monster may come back a champion, or come back ordinary
      const affix = !r.named && !r.elite && !r.greyjawPack && !r.noReward && canChampion(r.def, r.level, r.x, r.z) ? rollChampion(w.champRng, r.def) : undefined;
      const m = w.makeMob(r.def, r.level, r.x, r.z, r.named, r.elite ? { rank: 'elite' } : { affix });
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
      if (quiet && w.t >= k.refillAt && k.guardIds.length < this.slots(k)) {
        const used = new Set(k.guardIds.map((id) => (w.get(id) as Entity & { slot?: number }).slot));
        const slot = GUARD_SLOTS.findIndex((_, i) => i < this.slots(k) && !used.has(i));
        if (slot >= 0) this.addGuard(k, slot);
        k.refillAt = w.t + (supplied(w, k) ? SUPPLY.refill : 25);
      }
      const door = w.get(k.doorId);
      if (door?.dead && w.t - k.lastAttacked > (supplied(w, k) ? SUPPLY.rebuild : 90)) {
        w.remove(door);
        const gp = w.keepToWorld(k.site, KEEP_HALF, 0);
        const nd = w.makeCombatant('door', 'warden', 0, 24, gp.x, gp.z, k.site.name, 1, 0);
        Object.assign(nd, { realm: k.owner, cls: undefined, maxHp: this.gateHp(k.owner, k), hp: this.gateHp(k.owner, k), af: armorAf(24), radius: 3.4, speed: 0, parry: 0, block: 0, evade: 0, shield: false, facing: k.site.facing, keep: k.index });
        w.add(nd);
        k.doorId = nd.id;
      }
      const lord = w.get(k.lordId);
      if (lord?.dead && w.t - lord.deadAt > 15) {
        // the lord was killed but the keep held (no other realm had the most damage): a new lord arrives
        w.remove(lord);
        const lp = w.keepToWorld(k.site, -10, 0);
        const nl = w.makeCombatant('lord', classFor((k.owner === -1 ? 0 : k.owner) as RealmId, 'tank'), (k.owner === -1 ? 0 : k.owner) as RealmId, 22, lp.x, lp.z, lord.name, this.lordHp(k), 1.4);
        Object.assign(nl, { realm: k.owner, keep: k.index, scale: 1.25, look: lord.look });
        nl.ai.post = { x: lp.x, z: lp.z, facing: k.site.facing };
        w.add(nl);
        k.lordId = nl.id;
      }
    }
    this.crowns.update(this.owned());
    supplySecond(w);
    this.director();
    this.sightings.update();
    this.captainsGreet();
  }

  private director() {
    const w = this.w;
    for (const b of this.bands) {
      b.members = b.members.filter((id) => { const e = w.get(id); return e && !e.dead; });
      if (b.cutOff) b.cutOff = b.cutOff.filter((id) => b.members.includes(id));
    }
    this.bands = this.bands.filter((b) => b.members.length > 0);
    const owned = [0, 0, 0];
    for (const k of this.keeps) if (k.owner !== -1) owned[k.owner as number]++;
    for (const r of REALM_DEFS) {
      let all = this.bands.filter((b) => b.realm === r.id);
      for (const b of all) this.morale(b);
      this.merge(r.id);
      all = this.bands.filter((b) => b.realm === r.id);
      for (const b of all) this.tactics(b);
      this.intercept(r.id);
      // Roaming groups go their own way; the rest are the realm's push on the keeps.
      for (const b of all) {
        // (an escort keeps by its wagon: supply.ts sets where it goes)
        if (b.follow !== undefined || b.retreat || BAND_KINDS[b.kind].aim === 'keep' || BAND_KINDS[b.kind].aim === 'escort') continue;
        const lead = w.get(b.members[0]);
        if (b.summon) {
          // called to a hero: it keeps near them until its time is up, then goes its own way again
          if (w.t > b.summon.until) { b.summon = undefined; this.newGoal(b); continue; }
          const hero = w.get(b.summon.by);
          if (hero && !hero.dead && this.canCommand(hero) && w.t > (b.retargetAt ?? 0)) { b.goal = { x: hero.x, z: hero.z }; b.retargetAt = w.t + 10; }
          continue;
        }
        if (b.intercept !== undefined) {
          // waiting on the road until the siege is over
          const k = this.keeps[b.intercept];
          if (k.owner === r.id || w.t - k.lastAttacked > 20 || w.t > b.holdUntil) { b.intercept = undefined; this.newGoal(b); }
          continue;
        }
        if (!b.goal || w.t > b.holdUntil || (lead && dist(lead, b.goal) < 8 && BAND_KINDS[b.kind].aim === 'roam')) this.newGoal(b);
        else if (lead && this.hunted(b) && w.t > (b.retargetAt ?? 0)) {
          // a company that has killed the hero keeps after them while they are out on the frontier
          const prey = this.hunted(b)!;
          if (dist(prey, b.goal) > 40) { b.goal = { x: prey.x, z: prey.z }; b.retargetAt = w.t + 10; }
        }
      }
      const mine = all.filter((b) => !b.retreat && (b.follow !== undefined || BAND_KINDS[b.kind].aim === 'keep'));
      // Defend: send the nearest marching band to a keep under attack.
      for (const k of this.keeps) {
        if (k.owner !== r.id || w.t - k.lastAttacked > 15) continue;
        if (mine.some((b) => b.objective === k.index)) continue;
        const free = mine.filter((b) => !b.defend && b.mode === 'march' && b.crown === undefined).sort((a, b) => this.bandDist(a, k) - this.bandDist(b, k))[0];
        if (free && this.bandDist(free, k) < 450) { free.objective = k.index; free.defend = true; free.mode = 'march'; }
      }
      for (const b of mine) {
        const k = this.keeps[b.objective];
        if (b.crown !== undefined && b.follow === undefined) {
          // marching on a crown: once it is safe again, back to the keeps
          if (!this.crowns.crowns[b.crown].exposed) this.resume(b);
          continue;
        }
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
          // a big enough force brings a ram
          if (!lead.defend) bringRam(w, k, group);
          // each band's leader cries them on
          for (const b of group) if (b.members.length) w.events.push({ type: 'shout', id: b.members[0], kind: 'charge' });
          const p = w.player;
          if (p && p.realm === r.id && dist(p, k.site) < 300) w.log(`[Realm] ${w.get(lead.members[0])?.name}: Storming ${k.site.name}, everyone in!`, 'chat');
        }
      }
      // the push on the keeps: about as many soldiers a minute, whether they go out as a warband or a horde.
      // A realm holding fewer keeps than the others turns out more to win them back.
      const behind = owned[r.id] < Math.max(...owned) && owned[r.id] === Math.min(...owned);
      const cap = BAND_CAP + (behind ? 6 : 0);
      const pushing = all.filter((b) => b.follow !== undefined || BAND_KINDS[b.kind].aim === 'keep').reduce((s, b) => s + b.members.length, 0);
      const kind = w.t >= this.nextBand[r.id] ? this.nextKind(r.id, true, cap - pushing) : null;
      if (kind) {
        let n = this.rng.int(kind.size[0], Math.min(kind.size[1], cap - pushing));
        // the Jarnfell levy: one more for every band that goes for a keep
        if (hasPerk(w, r.id, 'levy') && n + 1 <= cap - pushing) n++;
        this.nextBand[r.id] = w.t + this.rng.range(45, 65) * Math.min(2.2, Math.max(1, n / 7.5)) * (behind ? 0.75 : 1);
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
    const fits = Object.values(BAND_KINDS).filter((t) => t.aim !== 'escort' && (t.aim === 'keep') === keeps && t.size[0] <= room && out(t) < t.most);
    const day = this.w.dayFrac();
    return fits.length ? this.rng.weighted(fits, (t) => t.weight * turnout(day, t.kind)) : null;
  }

  spawnBand(realm: RealmId, kind: BandKind = 'warband', size?: number) {
    const w = this.w;
    const t = BAND_KINDS[kind];
    const g = siteById(`gate${realm}`);
    const b: Warband = { id: this.bandSeq++, realm, kind, members: [], objective: 0, mode: 'march', holdUntil: 0, defend: false, rallyAt: 0, size0: 0 };
    // a realm's elite group is its named company: the same members each time it goes out
    const rival = kind === 'elite' ? this.rivals[realm] : undefined;
    if (kind === 'elite') b.company = rival?.company ?? this.rng.pick(COMPANIES[realm]);
    const n = rival ? rival.roster.length : size ?? this.rng.int(t.size[0], t.size[1]);
    // a company that keeps killing the hero goes out bolder each time
    const streak = b.company ? this.streakOf(realm, b.company) : 0;
    const hpMul = t.hpMul * (1 + RIVAL_STREAK_HP * streak), dmgMul = t.dmgMul * (1 + RIVAL_STREAK_DMG * streak);
    const rr = () => this.rng.next();
    for (let i = 0; i < n; i++) {
      const slot = t.roles[i];
      const role = slot === 'damage' ? this.rng.weighted(Object.keys(DAMAGE) as Role[], (c) => DAMAGE[c]!)
        : slot ?? this.rng.weighted(ALL_ROLES, (c) => t.mix[c] ?? 0);
      const known = rival?.roster[i];
      const cls = (known?.cls ?? classFor(realm, role)) as ClassId;
      const x = g.x + Math.cos(g.facing) * (12 + this.rng.range(0, 8)) + this.rng.range(-5, 5);
      const z = g.z + Math.sin(g.facing) * (12 + this.rng.range(0, 8)) + this.rng.range(-5, 5);
      const level = known?.level ?? this.rng.int(t.levels[0], t.levels[1]);
      const e = w.makeCombatant('soldier', cls, realm, level, x, z, known?.name ?? realmName(realm, rr), hpMul, dmgMul);
      e.warband = b.id;
      if (b.company) {
        e.title = i === 0 ? `Captain of the ${b.company}` : b.company;
        e.rival = known?.id ?? memberId(realm, b.company, i);
      }
      e.ai.mode = 'march';
      e.ai.offset = { x: -3 - Math.floor(i / 3) * 3, z: ((i % 3) - 1) * 3.2 };
      e.facing = g.facing;
      w.add(e);
      b.members.push(e.id);
    }
    b.size0 = b.members.length;
    if (b.company) b.captain = b.members[0];
    if (kind === 'elite' && !rival) {
      this.rivals[realm] = { realm, company: b.company!, defeats: 0, roster: b.members.map((id) => { const e = w.get(id)!; return { name: e.name, cls: e.cls!, level: e.level, id: e.rival }; }) };
    }
    this.bands.push(b);
    this.resume(b);
    // a muster called by a hero of the realm takes the next bands that go for a keep
    const m = this.muster[realm];
    if (m && t.aim === 'keep') {
      if (w.t > m.until || this.keeps[m.keep].owner === realm) this.muster[realm] = undefined;
      else {
        b.objective = m.keep;
        if (--m.left <= 0) this.muster[realm] = undefined;
      }
    }
    // an exposed crown draws the realm's next band that goes for a keep, one band at a time
    const crown = t.aim === 'keep' ? this.crowns.exposedFor(realm).find((c) => !this.bands.some((x) => x !== b && x.realm === realm && x.crown === c.realm)) : undefined;
    if (crown) { b.crown = crown.realm; b.mode = 'march'; }
    // a warband or a horde marching out is called together; a lone hunter or an ambush keeps quiet
    if ((kind === 'warband' || kind === 'horde') && b.members.length) w.events.push({ type: 'shout', id: b.members[0], kind: 'rally' });
    const p = w.player;
    // an escort's setting out is told with its wagon's
    if (p && p.realm === realm && w.t > 30 && !this.hush && kind !== 'escort') {
      const name = w.get(b.members[0])!.name;
      const at = this.keeps[b.objective].site.name;
      const say = b.crown !== undefined ? `${n} of us marching on ${siteById(`gate${b.crown}`).name}. The crown of ${REALM_DEFS[b.crown].name} is there for the taking!` : {
        warband: `Warband of ${n} forming at ${g.name}, heading for ${at}!`,
        horde: `Everyone to ${g.name}! ${n} of us so far, we're taking ${at}, all welcome!`,
        elite: `${b.company} heading out from ${g.name}. We'll be roaming near ${at}.`,
        pair: `Two of us heading out to roam near ${at}, keep an eye out for us.`,
        lone: `Off to hunt alone near ${at}. You won't see me.`,
        ambush: `${n} of us setting up on the road near ${at}. Send them our way.`,
        escort: '',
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
    b.crown = undefined;
    b.prey = b.call = undefined;
    const aim = BAND_KINDS[b.kind].aim;
    if (aim === 'keep') {
      b.goal = undefined;
      b.objective = this.pickObjective(b.realm, b);
    } else if (aim !== 'escort') this.newGoal(b);
  }

  /** Picks where a roaming group goes next, or a stretch of road for ambushers to wait by. */
  private newGoal(b: Warband, away?: { x: number; z: number }) {
    const lead = this.w.get(b.members[0]);
    const from = lead ?? siteById(`gate${b.realm}`);
    const clear = (x: number, z: number) => Math.hypot(x, z) < FRONTIER_R - 30 && this.keeps.every((k) => dist({ x, z }, k.site) > KEEP_CLEAR);
    let goal: { x: number; z: number; facing?: number } | undefined;
    const hunted = this.hunted(b);
    if (hunted && !away) goal = { x: hunted.x, z: hunted.z };
    // a roaming group heads for where the fighting is, unless it is getting away from some
    const spots = BAND_KINDS[b.kind].aim === 'roam' && !away && !goal ? this.hotSpots(b.realm, from).filter((p) => clear(p.x, p.z)) : [];
    if (spots.length && this.rng.chance(0.65)) goal = this.rng.weighted(spots, (p) => 1 / Math.max(60, dist(from, p)));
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

  /**
   * Where a realm knows there is fighting: keeps under attack, and fights its own people are in.
   * A keep's spot is outside it, on the side towards `from`, where a roaming group can wait for what comes out.
   */
  hotSpots(realm: RealmId, from: { x: number; z: number }) {
    const w = this.w;
    const out: { x: number; z: number }[] = [];
    for (const k of this.keeps) {
      if (w.t - k.lastAttacked > 20) continue;
      const d = Math.max(1, dist(from, k.site)), r = KEEP_CLEAR + 12;
      out.push({ x: k.site.x + ((from.x - k.site.x) / d) * r, z: k.site.z + ((from.z - k.site.z) / d) * r });
    }
    for (const f of w.battles.fights()) if (f.sides.has(realm)) out.push({ x: f.x, z: f.z });
    // an enemy supply wagon on the road is a fight worth taking
    for (const r of this.wagons) {
      const e = r.state === 'road' && r.realm !== realm ? w.get(r.id) : undefined;
      if (e && !e.dead) out.push({ x: e.x, z: e.z });
    }
    return out.filter((p) => dist(from, p) < 400);
  }

  /** The hero a realm's company is out for, while they are alive and on the frontier. */
  hunted(b: Warband) {
    const rival = b.kind === 'elite' ? this.rivals[b.realm] : undefined;
    if (rival?.hunts === undefined) return undefined;
    const p = this.w.get(rival.hunts);
    if (!p || p.dead || Math.hypot(p.x, p.z) > FRONTIER_R - 20) return undefined;
    return p;
  }

  /**
   * A group that has lost its share of members, still outnumbered, breaks and falls back to its nearest
   * friendly keep or its gate. Whoever is furthest forward, or held where they stand, is cut off and fights on.
   * Once it has got there and rested it goes out again, counting what is left as its full strength.
   */
  private morale(b: Warband) {
    const w = this.w;
    const t = BAND_KINDS[b.kind];
    const living = b.members.map((id) => w.get(id)!).filter((e) => e && !e.dead);
    if (!living.length || b.follow !== undefined) return;
    if (b.retreat) {
      const r = b.retreat;
      const home = living.filter((e) => !b.cutOff?.includes(e.id));
      if (r.regroupAt === undefined && (home.every((e) => Math.hypot(e.x - r.x, e.z - r.z) < 22) || w.t > r.until)) r.regroupAt = w.t + REGROUP;
      if (r.regroupAt !== undefined && w.t >= r.regroupAt) {
        b.retreat = b.cutOff = undefined;
        b.size0 = living.length;
        this.resume(b);
      }
      return;
    }
    if (t.breaks >= 1 || b.size0 < 2 || living.length > b.size0 * (1 - t.breaks)) return;
    const lead = living[0];
    // only what it can see frightens it: a hidden stealther does not
    const them = this.enemiesNear(b.realm, lead.x, lead.z, 45).filter((o) => living.some((m) => w.canSee(m, o) && w.los(m, o)));
    if (!them.length || strength(them) <= strength(living)) return;
    // the nearest place of its own: a keep its realm holds, or its gate
    const gate = siteById(`gate${b.realm}`);
    let dest: { x: number; z: number; name: string } = { x: gate.x, z: gate.z, name: gate.name };
    for (const k of this.keeps) {
      if (k.owner !== b.realm) continue;
      const out = w.keepToWorld(k.site, KEEP_HALF + 10, 0);
      if (dist(lead, out) < dist(lead, dest)) dest = { ...out, name: k.site.name };
    }
    const far = (e: Entity) => Math.hypot(e.x - dest.x, e.z - dest.z);
    const nearest = Math.min(...living.map(far));
    const held = (e: Entity) => w.has(e, 'root') || w.has(e, 'stun') || w.has(e, 'mez') || w.has(e, 'snare');
    b.cutOff = living.filter((e) => held(e) || far(e) > nearest + 25).map((e) => e.id);
    if (b.cutOff.length === living.length) b.cutOff = [];
    b.retreat = { x: dest.x, z: dest.z, place: dest.name, until: w.t + 60 };
    b.mode = 'march';
    b.prey = b.call = b.intercept = b.chase = undefined;
    b.defend = false;
    for (const e of living) if (!b.cutOff.includes(e.id)) { e.target = null; e.attacking = false; e.threat.clear(); }
    const p = w.player;
    w.events.push({ type: 'shout', id: lead.id, kind: 'retreat' });
    if (p && p.realm === b.realm && dist(p, lead) < 300) w.log(`[Realm] ${lead.name}: Too many of them! Fall back to ${dest.name}!`, 'chat');
  }

  /** Does this soldier's group fall back, with it? Those cut off fight on. */
  fleeing(e: Entity) {
    const b = this.band(e);
    return !!b?.retreat && !b.cutOff?.includes(e.id);
  }

  /** Stragglers join a bigger group of their realm close by and going the same way; a horde takes in any it passes. */
  private merge(realm: RealmId) {
    const w = this.w;
    const joins = (b: Warband) => b.realm === realm && b.follow === undefined && !b.retreat && b.crown === undefined && BAND_KINDS[b.kind].aim === 'keep';
    for (const s of this.bands.filter((b) => joins(b) && b.members.length <= STRAGGLERS)) {
      const at = w.get(s.members[0]);
      if (!at || !this.bands.includes(s)) continue;
      const into = this.bands
        .filter((o) => o !== s && joins(o) && o.members.length >= s.members.length && (o.objective === s.objective || o.kind === 'horde'))
        .map((o) => { const ol = w.get(o.members[0]); return { o, d: ol ? dist(at, ol) : 1e9 }; })
        .filter((x) => x.d < JOIN)
        .sort((a, c) => +(c.o.kind === 'horde') - +(a.o.kind === 'horde') || a.d - c.d)[0]?.o;
      if (!into) continue;
      for (const id of s.members) {
        const e = w.get(id)!;
        const i = into.members.length;
        e.warband = into.id;
        e.ai.offset = { x: -3 - Math.floor(i / 3) * 3, z: ((i % 3) - 1) * 3.2 };
        into.members.push(id);
      }
      into.size0 += s.members.length;
      this.bands.splice(this.bands.indexOf(s), 1);
    }
  }

  /**
   * While a realm besieges a keep, one of its roaming groups goes to the road between that keep and
   * its owner's gate, to catch the defenders' reinforcements on the way instead of joining the siege.
   */
  private intercept(realm: RealmId) {
    const w = this.w;
    for (const k of this.keeps) {
      if (k.owner === realm || k.owner === -1 || w.t - k.lastAttacked > 15) continue;
      let top: Team = -1, most = 0;
      for (const [r, v] of k.attackers) if (v > most) { most = v; top = r; }
      if (top !== realm || this.bands.some((b) => b.realm === realm && b.intercept === k.index)) continue;
      const free = this.bands.filter((b) => b.realm === realm && b.follow === undefined && !b.retreat && b.intercept === undefined
        && BAND_KINDS[b.kind].aim === 'roam' && b.kind !== 'lone' && !b.summon && b.prey === undefined && b.call === undefined && this.bandDist(b, k) < 450)
        .sort((a, c) => this.bandDist(a, k) - this.bandDist(c, k))[0];
      if (!free) continue;
      free.intercept = k.index;
      free.goal = this.roadBlock(k);
      free.objective = k.index;
      free.holdUntil = w.t + 90;
    }
  }

  /** Where to wait for a keep's reinforcements: on the line from its owner's gate, clear of the keep. */
  roadBlock(k: KeepState) {
    const gate = siteById(`gate${k.owner as RealmId}`);
    const d = Math.max(1, dist(gate, k.site));
    const r = Math.min(d * 0.6, KEEP_CLEAR + 25);
    return { x: k.site.x + ((gate.x - k.site.x) / d) * r, z: k.site.z + ((gate.z - k.site.z) / d) * r, facing: Math.atan2(gate.z - k.site.z, gate.x - k.site.x) };
  }

  /** Who this soldier is sent after, if its group has sent it after someone running. */
  chasing(e: Entity) {
    const c = this.band(e)?.chase;
    if (!c || !c.ids.includes(e.id) || this.w.t > c.until) return undefined;
    const t = this.w.get(c.target);
    return t && !t.dead ? t : undefined;
  }

  /**
   * A soldier has fallen. Someone of a rival company who falls with the hero's party having a hand
   * in it goes on the hero's record, once, whoever struck last. A company wiped out is news, and
   * worth realm points to the hero who helped.
   */
  soldierSlain(d: Entity) {
    const w = this.w;
    const b = this.band(d);
    if (!b || b.kind !== 'elite') return;
    const rival = this.rivals[b.realm];
    if (!rival || rival.company !== b.company) return;
    this.memberFell(rival, d);
    if (b.members.some((id) => id !== d.id && !w.get(id)?.dead)) return;
    rival.defeats++;
    rival.hunts = undefined;
    const p = w.player, ch = w.char;
    if (!p || !ch) return;
    w.log(`The ${rival.company} of ${REALM_DEFS[b.realm].name} have been wiped out!`, 'realm');
    if (p.realm === b.realm || p.dead) return;
    const party = w.partyIds();
    const helped = b.members.some((id) => { const e = w.get(id); return !!e && [...party].some((pid) => e.dmgBy.has(pid)); }) || dist(p, d) < 80;
    if (!helped) return;
    // the longer it had the better of the hero, the more breaking it is worth
    const rec = this.record(rival)!;
    const streak = rec.streak;
    w.gainRp(RIVAL_RP + RIVAL_STREAK_RP * streak);
    w.log(`The captain of the ${rival.company} falls, and leaves something worth having.`, 'loot');
    w.giveItem(makeItem(w.rng, ch.cls, ch.level, { rarity: streak >= 3 ? 3 : 2 }), handedOrigin(w, `company:${b.realm}`, rival.company));
    rec.wipes++;
    rec.streak = 0;
  }

  /**
   * The companies a hero has crossed before come out again as they were, if none has gone out under
   * another name yet: the same people in the same places, at the levels they had.
   */
  remember(records: RivalRecord[]) {
    const p = this.w.player;
    for (const r of records) {
      if (p && r.realm === p.realm) continue;
      this.rivals[r.realm] ??= { realm: r.realm, company: r.company, roster: r.roster.map((m, i) => ({ name: m.name, cls: m.cls, level: m.level, id: m.id ?? memberId(r.realm, r.company, i) })), defeats: 0 };
    }
  }

  /** Someone of a rival company has fallen: on the hero's record if the hero's party had a hand in it. */
  private memberFell(rival: Rival, d: Entity) {
    const w = this.w, p = w.player, ch = w.char;
    if (!p || !ch || !d.rival || p.realm === rival.realm) return;
    const party = w.partyIds();
    if (![...d.dmgBy.keys()].some((id) => party.has(id))) return;
    const m = memberOf(this.record(rival), d.rival);
    if (!m) return;
    m.fell = bump(m.fell);
    m.last = { what: 'fell', day: heroDay(ch.played), where: this.nearestKeep(d) };
    if ((m.beat ?? 0) >= RIVALS.avenge && ch.title !== AVENGER) {
      ch.title = AVENGER;
      w.log(`${m.name} has killed you ${m.beat} times, and now falls to you. You have earned a title: ${AVENGER}.`, 'realm');
    }
  }

  /** The name of the keep nearest a point, to say where a meeting happened. */
  private nearestKeep(at: { x: number; z: number }) {
    return this.keeps.length ? this.keeps.reduce((a, k) => (dist(k.site, at) < dist(a.site, at) ? k : a), this.keeps[0]).site.name : undefined;
  }

  /** How many times running a company has killed the hero, counted at most to RIVAL_STREAK_MAX. */
  streakOf(realm: RealmId, company: string) {
    const r = this.w.char?.rivals?.find((x) => x.realm === realm && x.company === company);
    return r ? Math.min(RIVAL_STREAK_MAX, r.streak) : 0;
  }

  /** The hero's record against this company: started (or begun again, for a new company of that realm) as needed. */
  private record(rival: Rival): RivalRecord | undefined {
    const ch = this.w.char;
    if (!ch) return undefined;
    ch.rivals ??= [];
    let r = ch.rivals.find((x) => x.realm === rival.realm);
    const roster = rival.roster.map((m, i): RivalMember => ({ name: m.name, cls: m.cls, level: m.level, id: m.id ?? memberId(rival.realm, rival.company, i) }));
    if (!r || r.company !== rival.company) {
      if (r) ch.rivals.splice(ch.rivals.indexOf(r), 1);
      r = { realm: rival.realm, company: rival.company, roster, kills: 0, wipes: 0, streak: 0 };
      ch.rivals.push(r);
    } else {
      // the same people: what the hero has had to do with each stays theirs
      const was = r.roster;
      r.roster = roster.map((m) => { const o = was.find((x) => x.id === m.id); return o ? { ...o, ...m } : m; });
    }
    return r;
  }

  /** What a captain says on meeting the hero, from how it has gone between them. */
  greeting(rec: RivalRecord | undefined, name: string) {
    if (!rec || (rec.kills === 0 && rec.wipes === 0)) return 'You\'re the one they talk about? Let\'s see.';
    if (rec.streak === 0) return `Last time was luck, ${name}.`;
    if (rec.streak === 1) return `${name}! We've met. You lost.`;
    if (rec.streak <= 3) return `${rec.streak} times now, ${name}. You never learn.`;
    return `Still here, ${name}? I'm starting to like you.`;
  }

  /** Each enemy company's captain has a word with the hero the first time it comes near them on an outing. */
  private captainsGreet() {
    const w = this.w, p = w.player, ch = w.char;
    if (!p || !ch || p.dead) return;
    for (const b of this.bands) {
      if (b.greeted || b.kind !== 'elite' || b.realm === p.realm || b.captain === undefined) continue;
      const rival = this.rivals[b.realm];
      const captain = w.get(b.captain);
      if (!rival || rival.company !== b.company || !captain || captain.dead || dist(captain, p) > CAPTAIN_GREETS) continue;
      b.greeted = true;
      b.recallAt = w.t + RECALL_AFTER;
      const known = ch.rivals?.find((x) => x.realm === b.realm && x.company === b.company);
      w.say(captain, this.greeting(known, p.name));
      this.record(rival);
    }
    this.recall();
  }

  /**
   * A little after a company's captain has spoken, one of it whom the hero has met before, close by
   * and in plain sight, has a word about the last time: once an outing.
   */
  private recall() {
    const w = this.w, p = w.player, ch = w.char;
    if (!p || !ch || p.dead) return;
    for (const b of this.bands) {
      if (b.recalled || b.recallAt === undefined || w.t < b.recallAt) continue;
      const rec = ch.rivals?.find((x) => x.realm === b.realm && x.company === b.company);
      let best: { e: Entity; m: RivalMember } | undefined;
      for (const id of b.members) {
        const e = w.get(id);
        const m = memberOf(rec, e?.rival);
        if (!e || e.dead || !m?.last || dist(e, p) > CAPTAIN_GREETS || !w.canSee(p, e)) continue;
        if (!best || dist(e, p) < dist(best.e, p)) best = { e, m };
      }
      if (!best) continue;
      b.recalled = true;
      w.say(best.e, encounterLine(best.m, p.name)!);
    }
  }

  /** The hero has been killed. If a company did it, the hero's realm hears of it, and the company looks for them again. */
  playerSlain(p: Entity, killer: Entity) {
    const w = this.w;
    const b = killer.kind === 'soldier' ? this.band(killer) : undefined;
    const rival = b?.kind === 'elite' ? this.rivals[b.realm] : undefined;
    if (!b || !rival || rival.company !== b.company) return;
    rival.hunts = p.id;
    const rec = this.record(rival);
    if (rec) { rec.kills++; rec.streak = Math.min(RIVAL_STREAK_MAX, rec.streak + 1); }
    // and the one who struck the blow is remembered for it
    const m = memberOf(rec, killer.rival);
    if (m && this.w.char) {
      m.beat = bump(m.beat);
      m.last = { what: 'beat', day: heroDay(this.w.char.played), where: this.nearestKeep(p) };
    }
    const mates = w.list.filter((e) => e.kind === 'soldier' && e.realm === p.realm && !e.dead);
    const who = mates.length ? this.rng.pick(mates).name : 'A scout';
    w.log(`[Realm] ${who}: The ${rival.company} got ${p.name} near ${this.nearestKeep(p)}! They'll be looking for more.`, 'chat');
  }

  /** The enemies near a point that would stand together against a group: fighters, not monsters, keep lords or gates. */
  private enemiesNear(realm: RealmId, x: number, z: number, r: number) {
    const out: Entity[] = [];
    this.w.near(x, z, r, (o) => {
      if (o.dead || o.realm === realm || o.realm === -1 || o.kind === 'mob' || o.kind === 'npc' || o.kind === 'door' || o.kind === 'engine' || o.kind === 'lord') return;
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
    if (b.retreat) { b.prey = b.call = undefined; return; }
    const ours = strength(living);
    if (t.aim === 'keep') {
      // marching on a keep, a group stands off from a fight too big for it and lets it pass
      if (b.mode !== 'march' || b.defend || !Number.isFinite(t.odds) || w.t - lead.lastCombat < 4) { b.waitUntil = undefined; return; }
      const seen = this.enemiesNear(b.realm, lead.x, lead.z, SIGHT).filter((o) => o.kind !== 'guard' && sees(o) && !nearKeep(o));
      if (seen.length && strength(seen) > t.odds * ours) {
        b.waitSince ??= w.t;
        b.waitUntil = w.t - b.waitSince < 30 ? w.t + 3 : undefined;
      } else b.waitSince = b.waitUntil = undefined;
      return;
    }
    {
      // an escort takes on whatever comes near its wagon, by a keep or not; the rest leave the keeps' ground alone
      const escort = t.aim === 'escort';
      const off = (o: Entity) => (escort ? !guarding(w, b, o) : nearKeep(o));
      const prey = w.get(b.prey ?? -1);
      // runners are left to the two it sends after them
      if (!prey || !sees(prey) || off(prey) || this.fleeing(prey)) b.prey = undefined;
      if (b.prey === undefined) {
        const most = t.odds * ours;
        let best: Entity | undefined, bd = Infinity, threat: Entity | undefined;
        for (const o of this.enemiesNear(b.realm, lead.x, lead.z, SIGHT)) {
          if (o.kind === 'guard' || !sees(o) || off(o) || this.fleeing(o)) continue;
          const many = strength(this.enemiesNear(b.realm, o.x, o.z, GROUPED));
          if (many > most) { threat ??= o; continue; }
          const d = dist(lead, o);
          if (d < bd) { bd = d; best = o; }
        }
        // nobody else to fight: an enemy supply wagon, if its escort is not too many
        if (!best && !escort) {
          for (const r of this.wagons) {
            const o = r.state === 'road' && r.realm !== b.realm ? w.get(r.id) : undefined;
            if (!o || o.dead || !sees(o) || nearKeep(o) || dist(lead, o) > SIGHT) continue;
            if (strength(this.enemiesNear(b.realm, o.x, o.z, GROUPED)) <= most) { best = o; break; }
          }
        }
        b.prey = best?.id;
        // too many to take on, and nobody worth picking off: make off the other way
        if (!best && threat && !escort && dist(lead, threat) < 45 && w.t - lead.lastCombat > 4) this.newGoal(b, threat);
      }
    }
    // a sharp group sends two after an enemy running from a fight it has broken
    if (t.skill.focus && living.length >= 4 && (!b.chase || w.t > b.chase.until || w.get(b.chase.target)?.dead)) {
      b.chase = undefined;
      const runner = this.enemiesNear(b.realm, lead.x, lead.z, SIGHT).find((o) => o.kind === 'soldier' && sees(o) && this.fleeing(o));
      if (runner) {
        const quick = living.filter((m) => m !== lead && CLASSES[m.cls!].arch !== 'healer' && CLASSES[m.cls!].arch !== 'tank')
          .sort((a, c) => dist(a, runner) - dist(c, runner)).slice(0, 2);
        if (quick.length === 2) b.chase = { ids: quick.map((m) => m.id), target: runner.id, until: w.t + 20 };
      }
    }
    if (!t.skill.focus) { b.call = undefined; return; }
    // once the group is in a fight, every enemy near it is in the fight: the healer at the back too
    const call = w.get(b.call ?? -1);
    const near: Entity[] = [];
    let engaged = false;
    for (const m of living) {
      for (const o of this.enemiesNear(b.realm, m.x, m.z, 35)) {
        if (near.includes(o) || o.kind === 'guard' || !sees(o) || w.has(o, 'mez') || this.fleeing(o)) continue;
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

  /** How far from its anchor a soldier goes after an enemy: an escort not far from its wagon. */
  leash(e: Entity) {
    const b = this.band(e);
    return b && BAND_KINDS[b.kind].aim === 'escort' && escorted(this.w, b) ? SUPPLY.guard + 10 : 70;
  }

  /** Where a soldier should stay near: its warband leader, or the wagon it escorts. */
  anchorOf(e: Entity): { x: number; z: number } | null {
    const b = this.band(e);
    if (!b) return null;
    if (b.follow !== undefined) return this.w.get(b.follow) ?? null;
    const wagon = BAND_KINDS[b.kind].aim === 'escort' ? escorted(this.w, b) : undefined;
    if (wagon) return wagon;
    const chased = this.chasing(e);
    if (chased) return chased;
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
    if (b.retreat) {
      // falling back: each makes for the safe place by its own way; the cut off follow when they are free
      const o = e.ai.offset ?? { x: 0, z: 0 };
      const d = w.moveToward(e, b.retreat.x + o.z, b.retreat.z - o.x, dt, 2, b.cutOff?.includes(e.id) ? 0.8 : 1);
      e.sprinting = d > 12 && !b.cutOff?.includes(e.id);
      return;
    }
    const chased = this.chasing(e);
    if (chased) { w.moveToward(e, chased.x, chased.z, dt, 2, 1.1); return; }
    if (e === lead && b.waitUntil !== undefined && w.t < b.waitUntil && b.mode === 'march' && !b.goal) return;
    if (b.crown !== undefined && b.follow === undefined) {
      // on the march for a crown: up to the gate, then everyone in at the Crownwarden
      const g = siteById(`gate${b.crown}`);
      const front = { x: g.x + Math.cos(g.facing) * 30, z: g.z + Math.sin(g.facing) * 30 };
      const cw = w.get(this.crowns.crowns[b.crown].wardenId);
      if (b.mode === 'march' && dist(lead, front) < 20) b.mode = 'siege';
      if (b.mode === 'siege' && cw && !cw.dead) {
        e.target = cw.id;
        e.ai.mode = 'combat';
        w.moveToward(e, cw.x, cw.z, dt, 2);
        return;
      }
      if (e === lead) {
        w.moveToward(e, front.x, front.z, dt, 2, 0.8);
        return;
      }
    } else if (b.goal && b.follow === undefined) {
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
    // an escort stays with its wagon
    if (!b || b.realm !== player.realm || BAND_KINDS[b.kind].aim === 'escort') return null;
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
      this.sightings.heard();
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
      this.sightings.heard();
    }
  }
}

export { angleTo };
