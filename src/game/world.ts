import { partiesTick, rejoin, type AdvParty } from './parties';
import { FARM, planFarms } from './farmland';
import { farmObstacles, nameRuins, planRuins, ruinObstacle, RUIN_REACH, type Obstacle } from './landmarks';
import { TombRelief } from './relief';
/**
 * The simulation: every creature, soldier and keep, and the rules of combat.
 * No DOM. The renderer and UI read `entities`, `keeps`, and drain `events` and `logs`.
 */
import { Rng } from './rng';
import { Geo, REALM_DEFS, KEEPS, siteById, KEEP_HALF, TOWN_ARRIVE, TOWN_HEART_R, TOWN_WELL_R, townWell, FRONTIER_R, homeLevel, roadDist, reachesAt, type RealmId, type Site } from './geo';
import {
  ABILITIES, berserkBonus, blastWeight, BATTLESONG, BREATH, BRIARS, TIMED_GUARD, REACTIVE_WINDOW, DISTORTION, EMBERS, FOCUS_RUNE, offensiveRune, HEARTH, CLASSES, MOB_BY_ID, MEZ_IMMUNITY, SONG_RADIUS, SONG_PULSE, TRAVEL_SONG_DELAY, WEAPONS, wieldersText, RUN_SPEED, SPRINT_SPEED, MAX_LEVEL, xpToNext, mobXp, conColor, CON_XP,
  realmRank, RANK_TITLES, classFor, realmName, BOSSES, NAMED, CHARGE, RACES, racesOf, defaultRace, type RaceId, type BossDef, type Role, type AbilityDef, type ClassId, type MobDef, type EffectDef, type BuffStat, type ConColor,
} from './data';
import { classDerived, mobDerived } from './stats';
import { bagComparator, type BagOrder } from './bagSort';
import { makeItem, potion, starterKit, SLOTS, shopPrice, itemScore, isUpgrade, canWear, canWield, BAG_SIZE, type Item, type Slot } from './items';
import type { Entity, Effect, Charge, GameEvent, LogKind, CharSave, Team, Kind, NpcRole, Task, Cull, Survey, Bounty, Relic, Defence, PartyMember } from './types';
import { bountyKill, ensureQuarry, offerBounty } from './bounty';
import { SIGHT_EVERY, slain, watchBeasts, watched } from './bestiary';
import { RelicMission, RELIC_ITEM } from './relic';
import { DEFENCE_ITEM, FarmDefence } from './defence';
import type { Formation } from './formation';
import { thinkMob, thinkCombatant, wouldWake } from './ai';
import { CHARGING, bossMoves, cutFree, graves, isMove, mirrors, movesOf, settle } from './bossMoves';
import { isleBossFell, isleBossMayStand, isleBossState, isleBossTick, type IsleBoss } from './isleBoss';
import { inside, type Hazard, type HazardShape } from './hazards';
import { BeaconMission, watchpost } from './beacon';
import { SurveyMission } from './survey';
import { War, type KeepState, type OrderId } from './war';
import { BARK_BACK, BOSS_NAMED, COAL_HASTE, COAL_WINDOW, FANG_BLEED, FANG_CHANCE, OATH_BELOW, OATH_CD, OATH_DUR, OATH_WARD, OTHER_NAMED, RIME_CD, RIME_SNARE, SAP_MUL, SIGNET_MUL, SIGNET_STILL, TITHE, TREAD_ABOVE, TREAD_MUL, VEIL_CD, cooling, makeNamed, namedItemOf, wearing } from './itemEffects';
import { NIGHT_XP, NightWatch } from './night';
import { dropOrigin, handedOrigin, heroDay, type ItemOrigin } from './provenance';
import { expeditionMemberFell, expeditionsTick, planExpeditions, type Expedition } from './expeditions';
import { CHALLENGES, HEROIC_BOSS_ITEMS, HEROIC_BOSS_NAMED, HEROIC_ELITE_DROP, HEROIC_ELITE_SUPERIOR, HEROIC_ENRAGE, HEROIC_HP, HEROIC_ITEM_CAP, HEROIC_UP, RESTLESS, SPITE, SPITE_SCHOOL, challengeById, challengeFor, heroicBlocked, restlessPick, spiteFits, spitePick, type HeroicChallenge } from './heroic';
import { PIPER, SHIELD_BLOCK, SPLIT, bonesOf, pounce, shieldFaces, splitShare } from './behaviours';
import { CHAMP_DMG, CHAMP_HP, CHAMP_SCALE, CHAMP_SUPERIOR, CHAMP_XP, FRENZY, HOWL, MEND, SWIFT, THORNS, VENOM, WARD, type AffixId } from './affixes';
import { vetDamage, vetReach, VET_COPPER, VET_DROP, VET_XP } from './veteran';
import { Battles } from './battles';
import { populate } from './spawn';
import { planJetties } from './jetties';
import { ISLE_CAMPS, populateIsles, type IsleCamp } from './isleCamps';
import { FERRY_REACH, homeFerry, isleDock, planFerries, type Ferry, type IsleDock } from './ferry';
import { planSprings } from './springs';
import { clamp } from './noise';
import { EYE, KEEP_EYE, isNightAt, sightAt } from './spotting';
import { FORGES_PRICE, HEALERS_RELEASE_SHARE, HUNTERS_RP, RELEASE_SHARE, WATCHFIRE_SIGHT, heroPerk } from './perks';
import { inIsles, islesOpen, isleHeight, isleRoute, isleStep, wadeable, ISLE_ARRIVAL } from './isles';
import { HOME_DUNGEONS, STARTER_DUNGEONS, UNDERDEEP, DEED_REACH, LEDGE, epithet, VENT_WARNING, VENT_COOLING, onVent, type VentSide, DUNGEON_X, dungeonAt, dungeonById, walkable, los as dungeonLos, route as dungeonRoute, slide as dungeonSlide, startOf, type DungeonDef } from './dungeon';
import { realmLevel, realmLevelText, raValue, raActives, raFree, raBlocked, raCost, raRespecCost, RA_BY_ID, type RaId } from './realm';
import { WILDS, outOfWar } from './frontierWilds';
import { OIL, guardsPour, inert, ramBroken, ramTick, winchOf } from './siege';
import { wagonBurned, wagonTick } from './supply';
import { WORLD_BOSS, findLairs, worldBosses, worldBossFell, worldBossTick, type WorldBoss } from './worldBoss';
import { bossCredit, bossSlain, newChronicle, type Chronicle } from './chronicle';
import { FightLog } from './fightLog';
import { askCastEnded, askFor, tickAsks, type Ask, type AskKind, type AskNews, type AskPlan } from './asks';
import { Practice } from './practice';
import { FightWatch, bossFell, companionFell, dismissRefusal, gearOf, healed, takeBack, traitDamage, traitHeal, traitHp } from './companionGear';
import { bossRemembered, giantRemembered, welcomeBack } from './memories';
import { LINES, BUILDS, HIRE_BUILD, autoSpec, baseSpecs, knownAbilities, lineOf, passiveFrac, freePoints, pointsForLevel, respecCost } from './specs';
import { MAX_BUILDS, planBuild, snapshotBuild, type BuildPlan } from './builds';

/** 2: specialization lines (`specs`). 3: a class for each realm (`cls`). 4: realm abilities (`ras`). 5: companions (`party`). 18: saved builds (`builds`). 19: the bestiary (`bestiary`). */
export const SAVE_VERSION = 21;
/** A dungeon's door outside, or the way out inside. */
export interface Portal { portal: 'enter' | 'leave'; dungeon: DungeonDef; x: number; z: number }
/** A keep's boiling-oil winch, for its realm's heroes. */
export interface Winch { winch: number; x: number; z: number }
/** A ferry to the Shattered Isles (ferry.ts): out from a realm's jetty, or home from the isles. */
export interface FerryStop { ferry: 'out' | 'home'; realm: RealmId | null; x: number; z: number }
export type Interactable = Entity | KeepState | Portal | Winch | FerryStop;
/**
 * Why an ability can't be used: `range`, `sight` (a wall or the edge of a dungeon between you),
 * `resource` (power or endurance) and `position` (a style's angle) are what the hotbar marks, being
 * things the player can put right by moving or waiting.
 */
export type UseBlockKind = 'unknown' | 'order' | 'dead' | 'control' | 'cooldown' | 'busy' | 'resource' | 'gear' | 'fighting' | 'hidden' | 'sight' | 'target' | 'range' | 'state' | 'combo' | 'stealth' | 'position';
export interface UseBlock { kind: UseBlockKind; text: string }
/** What the caller already knows of `target`, worked out once for a whole hotbar; `queue` passes over a cast in progress. */
export interface UseProbe { target?: Entity; seen?: boolean; inView?: boolean; queue?: boolean }

export const TICK = 1 / 20;
/** XP kept with 0 to 3 companions along */
const GROUP_XP = [1, 0.9, 0.8, 0.7];
/** Realm points per point of experience a hero at the level cap earns from a monster. */
export const CAP_XP_RP = 1 / 80;
/** how long a fallen adventurer takes to come back out of town */
export const ADVENTURER_RETURN = 90;
/** The chance a reaches elite drops an item, and that it is Superior rather than Fine. */
export const REACHES_DROP = 0.4, REACHES_SUPERIOR = 0.2;
/** The chance a named lord of the reaches drops an Artifact as well as its Superior piece. */
export const REACHES_ARTIFACT = 0.12;
/** Ser Varric's rally reaches this far, and this many of the reaches' monsters answer it. */
export const RALLY_REACH = 70, RALLY_ANSWER = 3;
/** A brigand chief's call: who answers, from how far, and how many. */
export const BAND = new Set(['brigand', 'brigand_archer', 'brigand_shieldman']), BAND_REACH = 35, BAND_ANSWER = 4;
const mobDpsOf = (lvl: number) => 1.4 + lvl * 1.7;

/**
 * A wall nobody walks through, along its middle. `h` is how tall it stands, in metres above its
 * own ground, and `t` how far its faces are from the middle: what the camera may not look through.
 */
/** A wall line. `pad`: how far beyond a mover's radius it keeps one off the line (0.9 unless said). */
export interface Segment { ax: number; az: number; bx: number; bz: number; door?: number; h?: number; t?: number; pad?: number }
/** A round thing nobody walks through; `h` as for a wall. One without a height is low enough to see over. */
export interface Circle { x: number; z: number; r: number; h?: number }

export interface PlayerInput {
  mx: number; // desired world-space move direction (length 0..1)
  mz: number;
  face: number | null; // desired facing
  jump: boolean;
  sprint: boolean;
}

export interface LogLine { text: string; kind: LogKind; t: number }

export function angleTo(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.atan2(b.z - a.z, b.x - a.x);
}
export function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
/** A hired companion's build is fixed by its class; anyone else's is drawn by id, so a warband varies. */
function buildFor(e: Entity) {
  if (e.kind === 'companion') return HIRE_BUILD[e.cls!];
  const builds = BUILDS[e.cls!];
  return builds[e.id % builds.length];
}
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** How far a point lies from the segment a–b. */
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const sx = bx - ax, sz = bz - az, len2 = sx * sx + sz * sz;
  const t = len2 > 0 ? clamp(((px - ax) * sx + (pz - az) * sz) / len2, 0, 1) : 0;
  return Math.hypot(px - ax - sx * t, pz - az - sz * t);
}

/** Seconds in a day of the world, and how far through one it is when a world begins (mid-morning). */
export const DAY_SECONDS = 24 * 60, DAY_START = 0.32;

export class World {
  readonly seed: number;
  /** rolls for champions alone, so they don't shift the rest of the world's luck */
  readonly champRng: Rng;
  readonly geo: Geo;
  /** the Shattered Isles' camps, once a party has landed there (isleCamps.ts); none on the mainland's list */
  isleCamps: IsleCamp[] = [];
  /** the Shattered Isles' roaming boss's clock and circuit, once a party has landed there (isleBoss.ts) */
  isleBoss: IsleBoss | null = null;
  /** each realm's departure for the Shattered Isles, and the boat home moored off their landing */
  ferries: Ferry[] = [];
  readonly isleDock: IsleDock;
  rng: Rng;
  t = 0;
  private acc = 0;
  private nextId = 1;
  entities = new Map<number, Entity>();
  list: Entity[] = [];
  player: Entity | null = null;
  char: CharSave | null = null;
  input: PlayerInput = { mx: 0, mz: 0, face: null, jump: false, sprint: false };
  events: GameEvent[] = [];
  private rootOrder: { target: number; zone: string } | null = null;
  regrouping = false;
  formation: Formation = 'close';
  formationFacing = 0;
  readonly incomingHits: { time: number; source: string; amount: number; finishing: boolean }[] = [];
  logs: LogLine[] = [];
  segments: Segment[] = [];
  circles: Circle[] = [];
  houses: { x: number; z: number; w: number; d: number; rot: number; realm: RealmId }[] = [];
  readonly tombRelief = new TombRelief(this);
  beacon = new BeaconMission(this);
  survey = new SurveyMission(this);
  relic = new RelicMission(this);
  /** the ruins' night monsters */
  nights = new NightWatch(this);
  /** when a fight ends, for companions' traits */
  fights = new FightWatch();
  /** the party's fight under way and the last one to end, for the Last fight view */
  readonly fightLog = new FightLog(this);
  /** what the hero has asked of the company and is still waiting on (asks.ts); never saved */
  asks: Ask[] = [];
  /** how the last request of each kind went, for the HUD */
  askNews: Partial<Record<AskKind, AskNews>> = {};
  defence = new FarmDefence(this);
  war: War;
  /** the war's history in this world, and each hero's part in it (chronicle.ts); main.ts keeps it with the war */
  chronicle: Chronicle = newChronicle();
  /** the fighting the war map marks */
  battles: Battles;
  keeps: KeepState[] = [];
  /** where the player has stood since when, unmoved */
  still = { x: NaN, z: NaN, since: 0 };
  /** When each realm order can next be given (not saved: a reload clears the recasts). */
  orderReadyAt: Record<OrderId, number> = { muster: 0, recall: 0, company: 0 };
  /** where each realm's dungeon opens in its home region */
  entrances: { realm: RealmId; dungeon: DungeonDef; x: number; z: number; facing: number }[] = [];
  /** Where each monster camp is and what was put there, for the renderer to make a place of. */
  /** `frontier`: a mistborn camp between the keeps (frontierWilds.ts) */
  camps: { x: number; z: number; mob: string; realm: RealmId; frontier?: boolean }[] = [];
  /** where each realm's world boss wakes, by realm (worldBoss.ts) */
  worldBossLair: { x: number; z: number }[] = [];
  /** each realm's world boss: when it next wakes, and the one awake now */
  worldBoss: WorldBoss[] = [];
  /** the dungeon whose monsters are spawned (one at a time: the player's) */
  vent: { boss: number; side: VentSide; stage: 'warning' | 'cooling'; until: number } | null = null;
  /** bosses' marked ground: warning, struck, or left burning (see hazards.ts) */
  hazards: Hazard[] = [];
  private hazardSeq = 0;
  instance: string | null = null;
  /** the practice under way, in a practice page's world only (practice.ts) */
  practice: Practice | null = null;
  /** whether the dungeon instance was entered on Heroic */
  heroic = false;
  /** the Heroic challenge taken on at the door for this run (heroic.ts), fixed until it ends */
  challenge: string | null = null;
  /** the challenges the doors draw from: all of them (a test may narrow it) */
  challengeList: readonly HeroicChallenge[] = CHALLENGES;
  /** a Rival Expeditions run's two parties (expeditions.ts), gone with the instance */
  expeditions: Expedition[] = [];
  /** spiteful ground's pulses this moment: whom they have hurt already, so overlapping patches hurt once */
  private spiteHit = { t: -1, ids: new Set<number>() };
  private patrolAt: number | null = null;
  private rising: { id: number; at: number }[] = [];
  /** fallen adventurers, and when each walks out of town again */
  private returning: { at: number; cls: ClassId; realm: RealmId; level: number; name: string; party?: number }[] = [];
  /** adventurers who travel together (parties.ts) */
  parties: AdvParty[] = [];
  private grid = new Map<number, Entity[]>();
  private secondTimer = 0;
  private chatTimer = 30;
  /** If false, the world runs without anyone watching (tests, balance runs). */
  headless = false;

  private farmSites?: ReturnType<typeof planFarms>;
  get farms() {
    return this.farmSites ??= planFarms(this.geo, [
      ...this.camps.map(c => ({ ...c, r: 10 })), ...this.entrances.map(e => ({ ...e, r: 16 })),
      ...this.geo.jetties.map(j => ({ ...j, r: 16 })), ...this.geo.springs.map(s => ({ ...s, r: 24 })),
    ]);
  }
  private ruinSites?: ReturnType<typeof nameRuins>;
  get landmarks() {
    // All wayside props are within 11 m of a road. The 26 m road setback already clears them.
    return this.ruinSites ??= nameRuins(planRuins(this.geo, [
      ...this.camps.map(c => ({ ...c, r: 14 })), ...this.entrances.map(e => ({ ...e, r: 24 })),
      ...this.geo.jetties.map(j => ({ ...j, r: 18 })), ...this.farms.map(f => ({ ...f, r: FARM.yard + 30 })),
      ...this.geo.springs.map(s => ({ ...s, r: 24 })),
    ]), this.geo.seed);
  }

  constructor(seed: number, opts: { populate?: boolean; headless?: boolean } = {}) {
    this.seed = seed;
    this.champRng = new Rng(seed * 7919 + 405);
    this.geo = new Geo(seed);
    this.isleDock = isleDock(seed);
    this.rng = new Rng(seed * 7919 + 13);
    this.headless = !!opts.headless;
    this.war = new War(this);
    this.battles = new Battles(this);
    this.buildStatics();
    this.entrances = HOME_DUNGEONS.map((d) => ({ realm: d.realm, dungeon: d, ...this.findEntrance(d.realm) }));
    for (const r of REALM_DEFS) {
      const gate = siteById(`gate${r.id}`);
      this.entrances.push({ realm: r.id, dungeon: UNDERDEEP, ...this.keepToWorld(gate, -5, 24), facing: gate.facing - Math.PI / 2 });
    }
    if (opts.populate !== false) populate(this);
    // the starter dungeons' doors, once the camps are down so they can keep clear of them
    for (const d of STARTER_DUNGEONS) this.entrances.push({ realm: d.realm, dungeon: d, ...this.findStarterEntrance(d.realm) });
    // last, so the jetties keep clear of every camp and dungeon door
    this.geo.jetties = planJetties(this.geo, [...this.camps, ...this.entrances]);
    this.ferries = planFerries(this.geo);
    this.geo.springs = planSprings(this.geo, [...this.camps.map(c => ({ ...c, r: 10 })), ...this.entrances.map(e => ({ ...e, r: 16 })), ...this.geo.jetties]);
    // last of all, as they keep clear of everything above: the ruins and farmsteads are solid
    this.buildLandmarks();
    // and the world bosses' lairs, clear of all of it
    this.worldBossLair = findLairs(this);
    if (opts.populate !== false) this.worldBoss = worldBosses(this);
  }

  /** The ruins in the wild and the farms' mills and barns, as walls, and anyone standing in one moved out. */
  obstacles: Obstacle[] = [];
  /** How many of `segments` are the keeps' and houses' own; the rest are the obstacles' walls. */
  private ownWalls = Infinity;
  private landmarkWalls = 0;
  private buildLandmarks() {
    this.obstacles = [...this.landmarks.map(ruinObstacle), ...this.farms.flatMap(farmObstacles)];
    this.ownWalls = this.segments.length;
    for (const o of this.obstacles) for (const w of o.walls) this.segments.push(w);
    this.landmarkWalls = this.segments.length - this.ownWalls;
    for (const e of this.list) this.clearOfLandmarks(e);
  }

  /**
   * Moves someone who would stand in a ruin's or a farm building's wall out of it, away from its
   * middle. Inside a tower, chapel or barn is fine; in the stone is not.
   */
  private clearOfLandmarks(e: Entity) {
    if (e.kind === 'door' || e.x > DUNGEON_X - 300) return;
    for (const o of this.obstacles) {
      if (Math.abs(e.x - o.x) > o.r + 2 || Math.abs(e.z - o.z) > o.r + 2) continue;
      if (o.inside?.(e.x, e.z)) continue;
      const stuck = o.walls.some((w) => segDist(e.x, e.z, w.ax, w.az, w.bx, w.bz) < e.radius + w.pad);
      if (!stuck) continue;
      const a = e.x === o.x && e.z === o.z ? 0 : Math.atan2(e.z - o.z, e.x - o.x);
      e.x = o.x + Math.cos(a) * (o.r + e.radius);
      e.z = o.z + Math.sin(a) * (o.r + e.radius);
      e.y = this.geo.standY(e.x, e.z);
    }
  }

  // ---------- static geometry ----------

  private buildStatics() {
    KEEPS.forEach((site, i) => {
      const k = this.war.addKeep(site, i);
      this.keeps.push(k);
      const H = KEEP_HALF;
      const P = (u: number, v: number) => this.keepToWorld(site, u, v);
      const c = [P(H, -H), P(H, H), P(-H, H), P(-H, -H)];
      const gap = 3.6;
      const g1 = P(H, -gap), g2 = P(H, gap);
      // (heights to the top of the battlements, the tower eaves and the donjon's roof; a curtain wall is 2.2 m through)
      const wall = 10.5;
      this.segments.push({ ax: c[0].x, az: c[0].z, bx: g1.x, bz: g1.z, h: wall, t: 1.1 });
      this.segments.push({ ax: g2.x, az: g2.z, bx: c[1].x, bz: c[1].z, h: wall, t: 1.1 });
      this.segments.push({ ax: g1.x, az: g1.z, bx: g2.x, bz: g2.z, door: i, h: wall, t: 1.1 });
      this.segments.push({ ax: c[1].x, az: c[1].z, bx: c[2].x, bz: c[2].z, h: wall, t: 1.1 });
      this.segments.push({ ax: c[2].x, az: c[2].z, bx: c[3].x, bz: c[3].z, h: wall, t: 1.1 });
      this.segments.push({ ax: c[3].x, az: c[3].z, bx: c[0].x, bz: c[0].z, h: wall, t: 1.1 });
      for (const p of c) this.circles.push({ x: p.x, z: p.z, r: 3.6, h: 13 });
      // the donjon at the back
      const d = [P(-21, -7), P(-13, -7), P(-13, 7), P(-21, 7)];
      for (let j = 0; j < 4; j++) this.segments.push({ ax: d[j].x, az: d[j].z, bx: d[(j + 1) % 4].x, bz: d[(j + 1) % 4].z, h: 17, t: 0.4 });
      // gate towers either side of the opening
      for (const sv of [-1, 1]) { const g = P(H, sv * 4.6); this.circles.push({ x: g.x, z: g.z, r: 1.6, h: 12 }); }
    });
    const r = new Rng(this.seed + 404);
    for (const def of REALM_DEFS) {
      const town = siteById(`town${def.id}`);
      // what stands in the middle of the square, and the well beside it
      this.circles.push({ x: town.x, z: town.z, r: TOWN_HEART_R });
      const well = townWell(town);
      this.circles.push({ x: well.x, z: well.z, r: TOWN_WELL_R });
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r.range(-0.12, 0.12);
        // leave the side facing the gate road open
        if (Math.abs(angDiff(a, town.facing)) < 0.42) continue;
        const rad = r.range(30, 42);
        const x = town.x + Math.cos(a) * rad, z = town.z + Math.sin(a) * rad;
        const w = r.range(6, 9), d = r.range(7, 11);
        const rot = a + Math.PI / 2;
        this.houses.push({ x, z, w, d, rot, realm: def.id });
        const cs = Math.cos(rot), sn = Math.sin(rot);
        const corner = (u: number, v: number) => ({ x: x + u * cs - v * sn, z: z + u * sn + v * cs });
        const q = [corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2)];
        // (a house to the middle of its roof: the eaves are lower and the ridge higher)
        for (let j = 0; j < 4; j++) this.segments.push({ ax: q[j].x, az: q[j].z, bx: q[(j + 1) % 4].x, bz: q[(j + 1) % 4].z, h: 6, t: 0.3 });
      }
    }
  }

  /** A flat spot about level 13's distance from town, off the road, for the dungeon's door. */
  private findEntrance(realm: RealmId) {
    const town = siteById(`town${realm}`);
    const d = 60 + 12 * 27;
    for (let i = 0; i < 40; i++) {
      const a = town.facing + (i % 2 ? 1 : -1) * (0.35 + Math.floor(i / 2) * 0.05);
      const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
      if (this.geo.ridge(x, z) < 0.06 && this.geo.height(x, z) > 1.5 && roadDist(x, z) > 16 && Math.abs(homeLevel(Math.hypot(x - town.x, z - town.z)) - 13) <= 1) {
        return { x, z, facing: Math.atan2(town.z - z, town.x - x) };
      }
    }
    const a = town.facing + 0.5;
    return { x: town.x + Math.cos(a) * d, z: town.z + Math.sin(a) * d, facing: a + Math.PI };
  }

  /**
   * A starter dungeon's door: flat ground 220 to 300 m from town (level 7 to 10 country), off the
   * road and clear of the camps, the other doors and the watchpost. Tried round the town from the
   * gate road outward, nearest first, so it is the same for the same seed.
   */
  private findStarterEntrance(realm: RealmId) {
    const town = siteById(`town${realm}`), post = watchpost(realm);
    const clear = (x: number, z: number) => this.geo.ridge(x, z) < 0.06 && this.geo.height(x, z) > 1.5 && roadDist(x, z) > 16
      && this.camps.every((c) => Math.hypot(c.x - x, c.z - z) > 30)
      && this.entrances.every((en) => Math.hypot(en.x - x, en.z - z) > 120)
      && Math.hypot(post.x - x, post.z - z) > 60;
    for (const d of [240, 260, 220, 280, 300]) {
      for (let i = 0; i < 48; i++) {
        const a = town.facing + (i % 2 ? 1 : -1) * (0.3 + Math.floor(i / 2) * 0.06);
        const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
        if (clear(x, z)) return { x, z, facing: Math.atan2(town.z - z, town.x - x) };
      }
    }
    const a = town.facing - 0.6;
    return { x: town.x + Math.cos(a) * 260, z: town.z + Math.sin(a) * 260, facing: a + Math.PI };
  }

  keepToWorld(site: Site, u: number, v: number) {
    const cs = Math.cos(site.facing), sn = Math.sin(site.facing);
    return { x: site.x + u * cs - v * sn, z: site.z + u * sn + v * cs };
  }
  worldToKeep(site: Site, x: number, z: number) {
    const dx = x - site.x, dz = z - site.z;
    const cs = Math.cos(site.facing), sn = Math.sin(site.facing);
    return { u: dx * cs + dz * sn, v: -dx * sn + dz * cs };
  }
  insideKeep(site: Site, x: number, z: number, pad = 0) {
    const { u, v } = this.worldToKeep(site, x, z);
    return Math.abs(u) < KEEP_HALF - pad && Math.abs(v) < KEEP_HALF - pad;
  }

  // ---------- entities ----------

  private baseEntity(kind: Kind, name: string, realm: Team, level: number, x: number, z: number): Entity {
    const e: Entity = {
      id: this.nextId++, kind, name, realm, level, hpMul: 1, dmgMul: 1,
      x, z, y: this.geo.standY(x, z), vy: 0, facing: this.rng.range(-Math.PI, Math.PI), speed: RUN_SPEED, moved: 0, radius: 0.55, scale: 1,
      hp: 1, maxHp: 1, power: 0, maxPower: 0, endu: 100,
      stats: { str: 50, con: 50, dex: 50, int: 50, pie: 50 },
      weapon: { kind: 'fists', dps: 1, speed: 3.5, range: 3.5, ranged: false },
      af: 0, parry: 0, block: 0, evade: 0, shield: false,
      target: null, attacking: false, swingAt: 0, queuedStyle: null, queuedCast: null, lastStyle: null, lastDefense: null, cast: null,
      cds: {}, effects: [], dead: false, deadAt: 0, lastCombat: -99, lastHurt: -99,
      threat: new Map(), dmgBy: new Map(), spawn: { x, z }, ai: { mode: 'idle', think: this.t + this.rng.range(0, 1) },
      sprinting: false, abilities: [],
    };
    return e;
  }

  add(e: Entity): Entity {
    if (this.obstacles.length) this.clearOfLandmarks(e);
    this.entities.set(e.id, e);
    this.list.push(e);
    this.events.push({ type: 'spawn', id: e.id });
    return e;
  }

  remove(e: Entity) {
    this.entities.delete(e.id);
    const i = this.list.indexOf(e);
    if (i >= 0) this.list.splice(i, 1);
    this.events.push({ type: 'despawn', id: e.id });
    if (this.player && this.player.target === e.id) this.player.target = null;
  }

  makeCombatant(kind: Kind, cls: ClassId, realm: RealmId, level: number, x: number, z: number, name: string, hpMul = 1, dmgMul = 1): Entity {
    const e = this.baseEntity(kind, name, realm, level, x, z);
    e.cls = cls;
    // A companion keeps its race by its name; anyone else is drawn by id, so guards of one name differ.
    if (kind !== 'door' && kind !== 'engine') e.race = raceFor(realm, cls, kind === 'companion' ? name : `${e.id}`);
    e.hpMul = hpMul;
    e.dmgMul = dmgMul;
    this.applyDerived(e);
    e.hp = e.maxHp;
    e.power = e.maxPower;
    e.specs = autoSpec(cls, level, buildFor(e));
    this.applyDerived(e);
    e.hp = e.maxHp;
    e.abilities = knownAbilities(cls, e.specs);
    return e;
  }

  makeMob(def: MobDef, level: number, x: number, z: number, named?: string, opts: { rank?: 'elite'; boss?: BossDef; affix?: AffixId } = {}): Entity {
    const b = opts.boss;
    const champ = !b && !named && !opts.rank ? opts.affix : undefined;
    const e = this.baseEntity('mob', b?.name ?? named ?? (champ ? `${champ} ${def.name}` : def.name), -1, level, x, z);
    e.mob = b?.variant ? { ...def, variant: b.variant } : def;
    e.named = !!named || !!b;
    e.hpMul = b ? b.hpMul : named ? 2.6 : opts.rank === 'elite' ? 1.8 : champ ? CHAMP_HP : 1;
    e.dmgMul = b ? b.dmgMul : named ? 1.25 : opts.rank === 'elite' ? 1.1 : champ ? CHAMP_DMG : 1;
    e.scale = b ? b.scale : def.scale * (named ? 1.2 : champ ? CHAMP_SCALE : 1);
    if (b) { e.boss = b.id; e.rank = b.boss ? 'boss' : 'mini'; e.phase = 0; }
    else if (opts.rank) e.rank = opts.rank;
    e.radius = 0.5 * e.scale + 0.1;
    e.speed = def.speed;
    const d = mobDerived(def, level, e.hpMul);
    Object.assign(e, { stats: d.stats, maxHp: d.maxHp, maxPower: d.maxPower, weapon: d.weapon, af: d.af, parry: d.parry, block: d.block, evade: d.evade, shield: d.shield });
    e.hp = e.maxHp;
    e.power = e.maxPower;
    e.abilities = b?.abilities ?? def.abilities ?? [];
    if (named === 'Old Greyjaw' && def.id === 'grey_wolf') e.abilities = [...e.abilities, 'greyjaw_call'];
    if (def.look) e.look = def.look;
    if (def.fetches) e.abilities = [...e.abilities, 'pack_howl'];
    if (def.lurks) e.stealthed = true;
    const nd = named ? NAMED.find((n) => n.name === named && n.mob === def.id) : undefined;
    if (nd?.charges) e.charger = true;
    if (nd?.abilities) e.abilities = [...e.abilities, ...nd.abilities];
    if (champ) {
      e.affix = champ;
      if (champ === 'frenzied') e.weapon = { ...e.weapon, speed: e.weapon.speed / FRENZY };
      if (champ === 'swift') e.speed *= SWIFT;
      if (champ === 'howling') e.abilities = [...e.abilities, 'champion_howl'];
      // the ward is up from the start: see `champions`
      if (champ === 'warded') e.cds['affix:ward'] = 0;
    }
    return e;
  }

  makeNpc(role: NpcRole, name: string, realm: RealmId, x: number, z: number, facing: number): Entity {
    const e = this.baseEntity('npc', name, realm, 30, x, z);
    e.role = role;
    e.invulnerable = true;
    e.facing = facing;
    e.maxHp = e.hp = 1000;
    e.race = raceFor(realm, undefined, name);
    e.cls = classFor(realm, role === 'merchant' ? 'archer' : role === 'healer' ? 'healer' : role === 'teleporter' || role === 'gatekeeper' ? 'caster' : 'tank');
    return e;
  }

  /**
   * The numbers a hero or companion gets from their class, level, lines and gear, as applyDerived
   * sets them, without setting anything. `gear` stands in for what the hero wears, so a piece can be
   * weighed before it is put on.
   */
  derivedFor(e: Entity, gear: Partial<Record<Slot, Item>> | undefined = e.kind === 'player' && this.char ? this.char.equip : undefined) {
    const given = e.kind === 'companion' ? gearOf(this, e) : undefined;
    const d = classDerived(e.cls!, e.level, gear, e.ras, e.race, given);
    let { parry, block, evade } = d;
    if (e.specs) {
      // defensive lines: half the class's chance at 1, all of it at your level
      const f = (p: 'parry' | 'block' | 'evade') => 0.5 + 0.5 * (passiveFrac(e.cls!, e.specs!, e.level, p) ?? 1);
      parry *= f('parry');
      block *= f('block');
      evade *= f('evade');
    }
    return {
      stats: d.stats,
      maxHp: Math.round(d.maxHp * e.hpMul * (e.kind === 'companion' ? traitHp(this, e) : 1)),
      maxPower: d.maxPower, weapon: d.weapon, af: d.af, parry, block, evade, shield: d.shield,
    };
  }

  applyDerived(e: Entity) {
    if (!e.cls) return;
    const d = this.derivedFor(e);
    const hpFrac = e.maxHp > 1 ? e.hp / e.maxHp : 1;
    e.stats = d.stats;
    e.maxHp = d.maxHp;
    e.maxPower = d.maxPower;
    e.weapon = d.weapon;
    e.af = d.af;
    e.parry = d.parry;
    e.block = d.block;
    e.evade = d.evade;
    e.shield = d.shield;
    if (!e.shield) for (const f of e.effects) delete f.briars;
    e.hp = Math.min(e.maxHp, Math.round(e.maxHp * hpFrac));
    if (e.kind === 'player' && this.char) {
      const rr = realmRank(this.char.rp);
      e.title = RANK_TITLES[this.char.realm][rr];
    }
  }

  // ---------- player ----------

  static newChar(name: string, realm: RealmId, cls: ClassId, seed = Date.now(), race: RaceId = defaultRace(realm), veteran = false): CharSave {
    const rng = new Rng(seed);
    const town = siteById(`town${realm}`);
    const hotbar: (string | null)[] = new Array(10).fill(null);
    const specs = baseSpecs(cls);
    knownAbilities(cls, specs).forEach((a, i) => (hotbar[i] = a));
    return {
      version: SAVE_VERSION, id: `${Date.now().toString(36)}${Math.floor(rng.next() * 1e6).toString(36)}`,
      name, realm, race, cls, level: 1, xp: 0, copper: 150, rp: 0, specs, ras: {}, party: [], campaignRibbons: [], surveyed: [], found: [],
      equip: starterKit(rng, cls), bag: [], potions: { health: 3, power: CLASSES[cls].powerStat ? 2 : 0 },
      hotbar, builds: [], x: town.x + Math.cos(town.facing) * TOWN_ARRIVE, z: town.z + Math.sin(town.facing) * TOWN_ARRIVE,
      kills: 0, realmKills: 0, deaths: 0, task: null, farmQuiet: 0, rivals: [], veteran, beacon: 'available', bestiary: {}, created: Date.now(), played: 0,
    };
  }

  spawnPlayer(char: CharSave) {
    this.beacon.clear();
    this.survey.clear();
    this.relic.clear();
    this.defence.clear();
    this.regrouping = false;
    this.rootOrder = null;
    this.incomingHits.length = 0;
    this.char = char;
    const e = this.baseEntity('player', char.name, char.realm, char.level, char.x, char.z);
    e.cls = char.cls;
    e.race = char.race;
    e.specs = char.specs;
    e.ras = char.ras;
    this.player = e;
    this.formation = 'close';
    this.applyDerived(e);
    e.hp = e.maxHp;
    e.power = e.maxPower;
    e.abilities = [...knownAbilities(char.cls, char.specs), ...raActives(char.ras)];
    const town = siteById(`town${char.realm}`);
    e.facing = Math.atan2(town.z - char.z, town.x - char.x) + Math.PI;
    this.formationFacing = e.facing;
    this.add(e);
    // a hero saved inside a dungeon wakes at its door
    const dg = dungeonAt(e.x, e.z);
    if (dg) {
      const outside = this.outsideDungeon(dg);
      e.x = outside.x;
      e.z = outside.z;
    }
    // one saved on the isles while they are closed (a preview) wakes in town
    if (inIsles(e.x, e.z) && !islesOpen()) {
      e.x = town.x + Math.cos(town.facing) * TOWN_ARRIVE;
      e.z = town.z + Math.sin(town.facing) * TOWN_ARRIVE;
      e.facing = town.facing;
      char.x = e.x;
      char.z = e.z;
    }
    // and one saved out in deep water off them (an old save, a bad import) wakes at the landing
    else if (inIsles(e.x, e.z) && !wadeable(isleHeight(e.x, e.z, this.seed))) {
      e.x = ISLE_ARRIVAL.x;
      e.z = ISLE_ARRIVAL.z;
      e.facing = ISLE_ARRIVAL.facing;
      char.x = e.x;
      char.z = e.z;
    }
    // a hero who wakes on the isles finds their monsters there
    if (inIsles(e.x, e.z)) this.peopleIsles();
    char.party.forEach((_, i) => this.spawnCompanion(i));
    // a bounty in hand: its quarry is out there again
    ensureQuarry(this);
    // the companies this hero has crossed come back under the same name, with the same people
    this.war.remember(char.rivals);
    return e;
  }

  log(text: string, kind: LogKind) {
    this.logs.push({ text, kind, t: this.t });
    if (this.logs.length > 400) this.logs.splice(0, 100);
  }

  /** Message only shown if the entity is the player. */
  private plog(e: Entity, text: string, kind: LogKind) {
    if (e === this.player) this.log(text, kind);
  }

  // ---------- spatial queries ----------

  private rebuildGrid() {
    this.grid.clear();
    for (const e of this.list) {
      const k = ((Math.floor(e.x / 24) + 200) << 10) | (Math.floor(e.z / 24) + 200);
      let b = this.grid.get(k);
      if (!b) this.grid.set(k, (b = []));
      b.push(e);
    }
  }

  near(x: number, z: number, r: number, fn: (e: Entity) => void) {
    const x0 = Math.floor((x - r) / 24), x1 = Math.floor((x + r) / 24);
    const z0 = Math.floor((z - r) / 24), z1 = Math.floor((z + r) / 24);
    const r2 = r * r;
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const b = this.grid.get(((i + 200) << 10) | (j + 200));
        if (!b) continue;
        for (const e of b) {
          const dx = e.x - x, dz = e.z - z;
          if (dx * dx + dz * dz <= r2) fn(e);
        }
      }
  }

  nearest(e: Entity, r: number, pred: (o: Entity) => boolean): Entity | null {
    let best: Entity | null = null, bd = r;
    this.near(e.x, e.z, r, (o) => {
      if (o === e || o.dead) return;
      const d = dist(e, o);
      if (d < bd && pred(o)) { bd = d; best = o; }
    });
    return best;
  }

  get(id: number | null | undefined) {
    return id == null ? undefined : this.entities.get(id);
  }

  hostile(a: Entity, b: Entity): boolean {
    if (a.dead || b.dead || a === b) return false;
    if (a.kind === 'npc' || b.kind === 'npc' || a.invulnerable || b.invulnerable) return false;
    if (a.realm === b.realm) return false;
    // a Rival Expedition and the dungeon's monsters leave each other be
    if ((a.expedition != null && b.kind === 'mob') || (b.expedition != null && a.kind === 'mob')) return false;
    if (inert(a) && b.realm === -1) return false;
    if (inert(b) && a.realm === -1) return false;
    if ((a.mob?.frontier || b.mob?.frontier) && outOfWar(this, a, b)) return false;
    return true;
  }
  friendly(a: Entity, b: Entity) {
    if (a.kind === 'mob' && b.kind === 'mob') return !a.dead && !b.dead;
    return !a.dead && !b.dead && a.realm === b.realm && a.realm !== -1 && !inert(b) && b.kind !== 'npc';
  }

  // ---------- main loop ----------

  step(dt: number) {
    this.acc += Math.min(dt, 0.25);
    let n = 0;
    while (this.acc >= TICK && n < 5) {
      this.tick(TICK);
      this.acc -= TICK;
      n++;
    }
    if (n === 5) this.acc = 0;
  }

  /** Runs the world for `secs` seconds as fast as possible (tests and balance). */
  /** How far through the day it is, 0 at midnight; the sky and the war both keep this clock. */
  dayFrac() {
    return (this.t / DAY_SECONDS + DAY_START) % 1;
  }

  /** The zone at (x, z), as the banner and the minimap name it: a dungeon entered on Heroic says so. */
  zoneAt(x: number, z: number) {
    const zone = this.geo.zoneAt(x, z);
    if (zone.kind !== 'dungeon' || !this.heroic) return zone;
    const c = challengeById(this.challenge);
    return { ...zone, name: `${zone.name} (Heroic${c ? `: ${c.name}` : ''})` };
  }

  /** From an hour after sunset to an hour before sunrise, by the same sun the sky and sight go by. */
  isNight() {
    return isNightAt(this.dayFrac());
  }

  run(secs: number) {
    const steps = Math.round(secs / TICK);
    for (let i = 0; i < steps; i++) this.tick(TICK);
  }

  tick(dt: number) {
    this.t += dt;
    this.rebuildGrid();
    this.fightLog.update();
    this.practice?.tick();
    const p = this.player;
    // what happens this tick, for the bestiary to watch at its end
    const ev0 = this.events.length;
    // where the hero last stood still from, for the Barrow King's Greaves
    if (p && !(Math.hypot(p.x - this.still.x, p.z - this.still.z) <= 0.05)) this.still = { x: p.x, z: p.z, since: this.t };
    // a target that slips into the shadows is lost
    if (p) {
      const pt = this.get(p.target);
      if (pt && !this.canSee(p, pt)) { p.target = null; p.attacking = false; }
    }
    if (this.rootOrder && !this.markedRoot()) this.rootOrder = null;
    this.advanceVent();
    if (this.hazards.length) this.advanceHazards();
    if (this.war.rams.length) ramTick(this, dt);
    if (this.war.wagons.length) wagonTick(this, dt);
    this.survey.update();
    this.relic.update();
    this.defence.update();
    if (this.rising.length) this.raiseTheDead();
    if (this.expeditions.length) expeditionsTick(this);
    for (const e of this.list.slice()) {
      if (e.dead) {
        if (e.kind !== 'player' && !inert(e) && e.kind !== 'companion' && this.t - e.deadAt > (e.kind === 'mob' ? 24 : 16)) {
          this.remove(e);
          if (e.kind === 'mob' && e.respawn != null) this.war.scheduleRespawn(e);
          // a fallen adventurer comes back from town after a while, as a hero does
          if (e.kind === 'adventurer' && e.cls) this.returning.push({ at: this.t + ADVENTURER_RETURN, cls: e.cls, realm: e.realm as RealmId, level: e.level, name: e.name, party: e.party });
        }
        continue;
      }
      if (e.kind === 'npc') continue;
      this.updateEffects(e);
      if (e.song) this.sing(e);
      if (!e.dead && !inert(e)) {
        if (e === p) {
          this.playerControl(e, dt);
          // One heading for all three slots. A reversal takes half a second.
          this.formationFacing += clamp(angDiff(p.facing, this.formationFacing), -2 * Math.PI * dt, 2 * Math.PI * dt);
        } else if (this.awake(e)) {
          if (e.kind === 'mob') thinkMob(this, e, dt);
          else thinkCombatant(this, e, dt);
        }
        if (!e.dead) this.combat(e);
        if (e !== p && !e.dead && (e.sprinting || e.breathRun !== undefined)) this.catchBreath(e, dt);
      }
      e.y = this.groundOf(e) + (e.kind === 'player' ? this.jumpY(e, dt) : 0);
      if (e.mob?.shape === 'sprite') e.y += 1.2;
    }
    if (this.asks.length) tickAsks(this);
    // Include a hired Bard striking up a song on the very first step.
    if (p && !p.dead) this.catchBreath(p, dt);
    this.secondTimer -= dt;
    if (this.secondTimer <= 0) {
      this.secondTimer += 1;
      this.everySecond();
    }
    // a practice target is no creature to note down
    if (p && this.char && !this.practice) {
      this.beastLook -= dt;
      const look = this.beastLook <= 0;
      if (look) this.beastLook = SIGHT_EVERY;
      watchBeasts(this, ev0, look);
    }
  }

  /** Until the hero next looks round for creatures they have not met (bestiary.ts). */
  private beastLook = 0;

  /** Monsters far from anyone who could fight them stand still. */
  private awake(e: Entity) {
    // in the practice yard's world only the yard stirs: the hero, the target and the wounded friend
    if (this.practice) return !!e.dummy;
    if (e.kind !== 'mob') return true;
    if (e.ai.mode !== 'idle' && e.ai.mode !== 'wander') return true;
    // the Ashwalker walks its circuit whether anyone is near or not
    if (e.isleBoss) return true;
    if (this.t < e.ai.think) return false;
    let any = false;
    this.near(e.x, e.z, 120, (o) => {
      if (!any && (o.kind === 'player' || o.kind === 'adventurer')) any = true;
    });
    if (!any) e.ai.think = this.t + 1.5 + this.rng.next();
    return any;
  }

  private adventurersReturn() {
    for (const r of this.returning.filter((r) => this.t >= r.at)) {
      this.returning.splice(this.returning.indexOf(r), 1);
      const town = siteById(`town${r.realm}`);
      const a = town.facing + Math.sin(r.at * 12.9898) * 0.8;
      const e = this.makeCombatant('adventurer', r.cls, r.realm, r.level, town.x + Math.cos(a) * 30, town.z + Math.sin(a) * 30, r.name);
      e.ai.mode = 'hunt';
      this.add(e);
      rejoin(this, e, r.party);
    }
  }

  private jumpY(e: Entity, dt: number) {
    const self = e as Entity & { jy?: number };
    if (self.jy === undefined) self.jy = 0;
    if (this.input.jump && self.jy <= 0) e.vy = 6.5;
    if (self.jy > 0 || e.vy > 0) {
      e.vy -= 20 * dt;
      self.jy = Math.max(0, self.jy + e.vy * dt);
      if (self.jy === 0) e.vy = 0;
    }
    return self.jy;
  }

  /** A second's mending and tiring: health, power and endurance come back, faster out of a fight. */
  private mend() {
    for (const e of this.list) {
      if (e.dead || e.kind === 'npc' || e.dummy) continue;
      // the mesmerized don't mend as if the fight were over
      const ooc = this.t - e.lastCombat > 7 && !this.has(e, 'mez');
      const resting = e.ai.mode === 'rest';
      if (e.kind === 'door') {
        if (ooc && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.01);
        continue;
      }
      // a ram or a wagon is mended by no one
      if (e.kind === 'engine') continue;
      const hpRate = ooc ? (resting ? 0.12 : e.kind === 'player' ? 0.05 : 0.04) : 0.004;
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * hpRate);
      if (e.maxPower) e.power = Math.min(e.maxPower, e.power + e.maxPower * ((ooc ? 0.07 : 0.012) + this.buffSum(e, 'power')));
      if (e.sprinting && e.moved > 0) {
        const cost = 5 * (1 - raValue(e.ras, 'long_wind')) * (1 - this.buffSum(e, 'sprint'));
        e.endu = Math.max(0, e.endu - Math.max(0.5, cost));
        if (e.endu <= 0) {
          e.sprinting = false;
          delete e.breathRun;
          this.plog(e, 'You are too tired to sprint.', 'error');
        }
      } else e.endu = Math.min(100, e.endu + (ooc ? 12 : 3.5) + this.buffSum(e, 'endu'));
      if (e.kind === 'mob' && e.ai.mode === 'return') e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2);
      if (e.affix) this.champion(e);
      // a piper that has given up the fight takes its skeletons with it
      if (e.summoner !== undefined) {
        const s = this.get(e.summoner);
        if (!s || s.dead) this.kill(e, s ?? e);
        else if (s.ai.mode === 'return') this.dropBones(s);
      }
    }
  }

  /** The per-second upkeep counts its seconds afresh from now: a practice sample starts in step with it. */
  restartSecond() {
    this.secondTimer = 1;
  }

  private everySecond() {
    const p = this.player, ch = this.char;
    // the practice yard's world is the yard alone: its people mend and tire, and nothing else
    // happens there to draw on the dice a sample starts from (practice.ts)
    if (this.practice) {
      this.mend();
      return;
    }
    if (this.worldBoss.length) worldBossTick(this);
    if (this.isleBoss) isleBossTick(this);
    guardsPour(this);
    if (this.returning.length) this.adventurersReturn();
    if (this.parties.length) partiesTick(this);
    if (p && ch && !p.dead && !this.instance) {
      for (const ruin of this.landmarks) {
        if (Math.hypot(p.x-ruin.x, p.z-ruin.z) > RUIN_REACH[ruin.kind]+4 || ch.found.includes(ruin.id)) continue;
        ch.found.push(ruin.id);
        this.log(`You have discovered ${ruin.name}.`, 'system');
        this.gainXp(Math.round(mobXp(ch.level)/3), ' (discovery)');
        this.events.push({ type: 'discover', name: ruin.name });
      }
    }
    this.mend();
    this.war.everySecond();
    this.battles.everySecond();
    this.nights.update();
    if (this.patrolAt !== null && this.t >= this.patrolAt) this.sendVaultPatrol();
    this.reviveCompanions();
    this.fights.update(this);
    this.beacon.update();
    if (this.char && this.player) {
      this.char.played += 1;
      this.char.x = this.player.x;
      this.char.z = this.player.z;
    }
    this.chatTimer -= 1;
    if (this.chatTimer <= 0 && this.player) {
      this.chatTimer = this.rng.range(30, 70);
      this.war.ambientChat();
    }
  }

  // ---------- movement ----------

  /** Moves an entity toward (tx, tz) at its speed. Returns remaining distance. */
  moveToward(e: Entity, tx: number, tz: number, dt: number, stopAt = 0, speedMul = 1): number {
    const wp = this.route(e, tx, tz);
    const dx = wp.x - e.x, dz = wp.z - e.z;
    const d = Math.hypot(dx, dz);
    const total = Math.hypot(tx - e.x, tz - e.z);
    if (total <= stopAt) return total;
    const sp = this.speedOf(e) * speedMul * dt;
    if (sp <= 0) return total;
    const step = Math.min(sp, Math.max(0, (wp.x === tx && wp.z === tz ? d - stopAt : d)));
    if (d > 0.001) {
      e.facing = Math.atan2(dz, dx);
      this.moveBy(e, (dx / d) * step, (dz / d) * step);
    }
    return total - step;
  }

  /** The height of the ground where an entity stands: most stand still most ticks, so it is kept until they move. */
  private groundOf(e: Entity) {
    const g = e.ground;
    if (g && g.x === e.x && g.z === e.z) return g.y;
    const y = this.geo.standY(e.x, e.z);
    e.ground = { x: e.x, z: e.z, y };
    return y;
  }

  speedOf(e: Entity): number {
    let s = e.speed;
    let snare = 0;
    // What speeds you up doesn't add up: the best of sprinting, a song and a burst like Charge applies.
    let fast = e.sprinting && !e.stealthed ? SPRINT_SPEED - 1 : 0;
    const fighting = this.t - e.lastCombat < TRAVEL_SONG_DELAY;
    for (const f of e.effects) {
      if (f.type === 'stun' || f.type === 'root' || f.type === 'mez') return 0;
      if (f.type === 'snare') snare = Math.max(snare, f.value);
      if (f.type === 'buff' && f.stat === 'speed') {
        if (f.value < 0) s *= 1 + f.value;
        else if (!(f.travel && fighting)) fast = Math.max(fast, f.value);
      }
    }
    if (e.cast) return 0;
    s *= (1 + fast) * (1 - snare);
    if (e.stealthed) {
      // slow in the shadows at first, nearly full speed with Shadows at your level
      const f = e.cls && e.specs ? passiveFrac(e.cls, e.specs, e.level, 'stealth') ?? 1 : 1;
      s *= 0.6 + 0.3 * f;
    }
    if (e.x <= DUNGEON_X - 300 && this.geo.height(e.x, e.z) < -0.5) s *= 0.6; // wading (never in a dungeon's sunken crypt)
    if (e.ai.mode === 'return') s *= 1.4;
    return s;
  }

  moveBy(e: Entity, dx: number, dz: number) {
    let nx = e.x + dx, nz = e.z + dz;
    const dg = e.x > DUNGEON_X - 300 ? dungeonAt(e.x, e.z) : undefined;
    if (dg) {
      // slide along the walls; anyone somehow outside them may move anywhere to get back in
      ({ x: nx, z: nz } = dungeonSlide(dg, e.x, e.z, nx, nz, e.radius));
      e.moved += Math.hypot(nx - e.x, nz - e.z);
      e.x = nx;
      e.z = nz;
      return;
    }
    if (e.kind === 'player') {
      const h0 = this.geo.height(e.x, e.z), h1 = this.geo.height(nx, nz);
      const step = Math.hypot(dx, dz);
      if (h1 - h0 > step * 1.25 && h1 > 12) {
        nx = e.x;
        nz = e.z;
      }
    }
    if (inIsles(e.x, e.z)) {
      // the isles have no walls yet: only the deep water round them, and the edge of their square
      ({ x: nx, z: nz } = isleStep((x, z) => this.geo.height(x, z), e.x, e.z, nx, nz));
      e.moved += Math.hypot(nx - e.x, nz - e.z);
      e.x = nx;
      e.z = nz;
      return;
    }
    const r = e.radius;
    // the keeps' and houses' walls one by one; a ruin's or farm building's only when near it
    const collide = (s: Segment) => {
      if (s.door !== undefined && !this.war.doorClosed(s.door, e.realm)) return;
      if (Math.min(s.ax, s.bx) - 3 > nx || Math.max(s.ax, s.bx) + 3 < nx || Math.min(s.az, s.bz) - 3 > nz || Math.max(s.az, s.bz) + 3 < nz) return;
      const sx = s.bx - s.ax, sz = s.bz - s.az;
      const len2 = sx * sx + sz * sz;
      const t = clamp(((nx - s.ax) * sx + (nz - s.az) * sz) / len2, 0, 1);
      const px = s.ax + sx * t, pz = s.az + sz * t;
      const ox = nx - px, oz = nz - pz;
      const d = Math.hypot(ox, oz);
      const wall = r + (s.pad ?? 0.9);
      if (d < wall) {
        if (d > 1e-4) {
          nx = px + (ox / d) * wall;
          nz = pz + (oz / d) * wall;
        } else {
          // exactly on the wall: push back the way we came
          nx = e.x;
          nz = e.z;
        }
      }
    };
    const own = Math.min(this.ownWalls, this.segments.length), later = Math.min(this.ownWalls + this.landmarkWalls, this.segments.length);
    for (let i = 0; i < own; i++) collide(this.segments[i]);
    for (let i = later; i < this.segments.length; i++) collide(this.segments[i]);
    for (const o of this.obstacles) {
      if (Math.abs(nx - o.x) < o.r + r && Math.abs(nz - o.z) < o.r + r) for (const w of o.walls) collide(w);
    }
    for (const c of this.circles) {
      const ox = nx - c.x, oz = nz - c.z;
      const d = Math.hypot(ox, oz);
      if (d < c.r + r && d > 1e-4) {
        nx = c.x + (ox / d) * (c.r + r);
        nz = c.z + (oz / d) * (c.r + r);
      }
    }
    const rr = Math.hypot(nx, nz);
    if (rr > 1185) {
      nx *= 1185 / rr;
      nz *= 1185 / rr;
    }
    e.moved += Math.hypot(nx - e.x, nz - e.z);
    e.x = nx;
    e.z = nz;
  }

  /** Next waypoint on the way to (tx, tz): through a keep's gate if the walls are in the way. */
  route(e: Entity, tx: number, tz: number): { x: number; z: number } {
    if (inIsles(e.x, e.z)) return inIsles(tx, tz) ? isleRoute((x, z) => this.geo.height(x, z), e.x, e.z, tx, tz) : { x: tx, z: tz };
    if (e.x > DUNGEON_X - 300) {
      const dg = dungeonAt(e.x, e.z);
      if (dg) return dungeonRoute(dg, e.x, e.z, tx, tz);
    }
    for (const k of this.keeps) {
      const s = k.site;
      if (Math.abs(e.x - s.x) > 90 && Math.abs(tx - s.x) > 90) continue;
      if (Math.abs(e.z - s.z) > 90 && Math.abs(tz - s.z) > 90) continue;
      const a = this.worldToKeep(s, e.x, e.z), b = this.worldToKeep(s, tx, tz);
      const H = KEEP_HALF;
      const inA = Math.abs(a.u) < H && Math.abs(a.v) < H;
      const inB = Math.abs(b.u) < H && Math.abs(b.v) < H;
      if (inA === inB) {
        if (inA) return { x: tx, z: tz };
        // both outside: if the straight line crosses the keep, go round the front
        if (segCrossesBox(a.u, a.v, b.u, b.v, H + 2)) {
          const side = Math.sign(a.v || 1);
          if (a.u < H + 4) return this.keepToWorld(s, H + 9, side * (H + 9));
          return this.keepToWorld(s, H + 9, Math.sign(b.v || 1) * (H + 9));
        }
        continue;
      }
      {
        if (inA) {
          // leaving: go to the gate from inside
          if (a.u > H - 5 && Math.abs(a.v) < 3) return this.keepToWorld(s, H + 6, 0);
          return this.keepToWorld(s, H - 4, 0);
        }
        // entering
        if (a.u > H - 1 && Math.abs(a.v) < 3) return this.keepToWorld(s, H - 6, 0);
        if (a.u < H + 3) return this.keepToWorld(s, H + 9, Math.sign(a.v || 1) * (H + 9));
        if (Math.abs(a.v) > 2.5) return this.keepToWorld(s, H + 5, 0);
        return this.keepToWorld(s, H - 6, 0);
      }
    }
    return this.routeRound(e, tx, tz);
  }

  /**
   * Round the ruins and farm buildings in the way: in by the door or breach to reach someone inside,
   * out by it to leave, and past the side for anything whose straight line would run into one.
   */
  private routeRound(e: Entity, tx: number, tz: number): { x: number; z: number } {
    const x0 = Math.min(e.x, tx), x1 = Math.max(e.x, tx), z0 = Math.min(e.z, tz), z1 = Math.max(e.z, tz);
    for (const o of this.obstacles) {
      // only those near the line from here to there
      if (o.x + o.r + 1 < x0 || o.x - o.r - 1 > x1 || o.z + o.r + 1 < z0 || o.z - o.r - 1 > z1) continue;
      if (segDist(o.x, o.z, e.x, e.z, tx, tz) > o.r + 1) continue;
      const inA = !!o.inside?.(e.x, e.z), inB = !!o.inside?.(tx, tz);
      if (inA && inB) return { x: tx, z: tz };
      // in the doorway: anywhere near the line from the spot outside to the spot inside
      const door = o.door!, entry = o.entry!;
      const inDoorway = !!o.inside && segDist(e.x, e.z, entry.x, entry.z, door.x, door.z) < 1;
      if (inA) {
        // leaving: to the way out from inside, then through it
        return inDoorway || Math.hypot(e.x - door.x, e.z - door.z) < 1.2 ? entry : door;
      }
      let gx = tx, gz = tz;
      if (inB) {
        // coming in: to the spot outside the way in first, then through it
        if (inDoorway || Math.hypot(e.x - entry.x, e.z - entry.z) < 1.2) return door;
        gx = entry.x; gz = entry.z;
      }
      const dx = gx - e.x, dz = gz - e.z, len = Math.hypot(dx, dz);
      if (len < 1e-3) return { x: gx, z: gz };
      // the straight way clears it, or it lies behind
      const along = ((o.x - e.x) * dx + (o.z - e.z) * dz) / len;
      if (segDist(o.x, o.z, e.x, e.z, gx, gz) >= o.r || along < 0) return { x: gx, z: gz };
      // Round it, the shorter way to the goal: aim along the tangent from here to a circle just
      // outside its walls, a little past the point of touching, so the way there stays clear of
      // them. From inside that circle (between columns, say), out and round at once.
      const R = o.r + 0.8, lead = 0.35, at = Math.atan2(e.z - o.z, e.x - o.x);
      const turn = angDiff(Math.atan2(gz - o.z, gx - o.x), at), way = turn === 0 || Math.abs(turn) === Math.PI ? 1 : Math.sign(turn);
      const D = Math.hypot(e.x - o.x, e.z - o.z), ang = at + way * (Math.acos(Math.min(1, R / Math.max(D, 1e-3))) + lead), out = R / Math.cos(lead);
      return { x: o.x + Math.cos(ang) * out, z: o.z + Math.sin(ang) * out };
    }
    return { x: tx, z: tz };
  }

  private playerControl(e: Entity, dt: number) {
    const inp = this.input;
    e.moved = 0;
    e.sprinting = inp.sprint && e.endu > 0;
    const len = Math.hypot(inp.mx, inp.mz);
    if (len > 0.01) {
      if (e.cast) {
        const ab = ABILITIES[e.cast.ab];
        this.interrupt(e, ab.kind === 'shot' ? 'You move and lose your shot!' : 'You move and interrupt your spellcast!');
      }
      const sp = this.speedOf(e) * Math.min(1, len) * dt;
      this.moveBy(e, (inp.mx / len) * sp, (inp.mz / len) * sp);
    }
    if (inp.face != null) e.facing = inp.face;
    else {
      const t = this.get(e.target);
      if (t && !t.dead && len < 0.01 && (e.attacking || e.cast)) e.facing = angleTo(e, t);
    }
  }

  // ---------- effects ----------

  addEffect(e: Entity, src: Entity, def: EffectDef, hitDmg = 0, healAmt = 0, ab?: string, quiet = false) {
    if (e.dead) return;
    const now = this.t;
    let name = def.type as string;
    let value = 'value' in def ? def.value : 0;
    let stat: Effect['stat'];
    let perTick: number | undefined;
    if (def.type === 'buff') {
      name = def.name;
      stat = def.stat;
      if (def.perLevel) value += def.perLevel * (ab && ABILITIES[ab] ? this.powerLevel(src, ABILITIES[ab]) : src.level);
    }
    if (def.type === 'dot') { perTick = Math.max(1, Math.round(hitDmg * def.value)); name = def.name ?? 'bleed'; }
    if (def.type === 'hot') { perTick = Math.max(1, Math.round(healAmt)); name = def.name ?? 'Renew'; }
    if (def.type === 'absorb') { value = Math.round(e.maxHp * def.value); name = def.name ?? 'Rune Ward'; }
    if (def.type === 'restore') {
      if (def.what === 'hp') {
        e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * def.value));
        this.plog(e, 'You shrug off your wounds.', 'heal');
      } else if (def.what === 'power') {
        e.power = Math.min(e.maxPower, e.power + e.maxPower * def.value);
        this.plog(e, 'Power surges through you.', 'spell');
      } else {
        e.endu = Math.min(100, e.endu + def.value);
        this.plog(e, 'You catch your second wind.', 'spell');
      }
      return;
    }
    if (def.type === 'purge') {
      this.endMez(e);
      e.effects = e.effects.filter((f) => !(f.type === 'stun' || f.type === 'root' || f.type === 'snare' || f.type === 'dot' || f.type === 'taunt' || (f.type === 'buff' && f.value < 0)));
      this.plog(e, 'You purge every ill effect from yourself!', 'spell');
      return;
    }
    if (def.type === 'cure') {
      if (this.endMez(e)) {
        this.plog(e, `${capNm(src)} wakes you!`, 'spell');
        this.plog(src, `You wake ${nm(e)}.`, 'spell');
        this.events.push({ type: 'buff', id: e.id, name: 'Awaken', ...(ab ? { ab } : {}) });
      }
      return;
    }
    if (def.type === 'forget') {
      // It loses the thread: whoever sang is the last one it will think of, and it picks again among the rest.
      if (e.cast) this.interrupt(e, 'You forget what you were doing!', src);
      if (e === this.player) {
        e.target = null;
        e.attacking = false;
        e.queuedStyle = null;
        this.log(`${capNm(src)} makes you forget your target!`, 'hit-in');
        return;
      }
      if (inert(e) || e.kind === 'lord' || e.rank === 'boss') {
        this.plog(src, `${capNm(e)} does not forget.`, 'error');
        return;
      }
      for (const id of [...e.threat.keys()]) e.threat.set(id, id === src.id ? 0 : 1 + this.rng.next());
      e.effects = e.effects.filter((f) => f.type !== 'taunt');
      if (e.target === src.id || e.threat.size > 1) e.target = null;
      this.plog(src, `${capNm(e)} forgets whom it was fighting.`, 'spell');
      return;
    }
    if (def.type === 'silence') {
      if (inert(e)) return;
      if (e.cast) this.interrupt(e, `${capNm(src)} breaks your concentration!`, src);
      e.queuedCast = null;
      delete e.reinforcedSong;
    }
    if (def.type === 'mez') {
      // Lords, gates, bosses, their lieutenants and named monsters can't be put under.
      if (e.kind === 'lord' || inert(e) || e.rank === 'boss' || e.rank === 'mini' || e.named || e.invulnerable) {
        this.plog(src, `${capNm(e)} cannot be mesmerized!`, 'error');
        return;
      }
      if (this.has(e, 'mez')) {
        this.plog(src, `${capNm(e)} is already mesmerized.`, 'error');
        return;
      }
      if ((e.immune?.mez ?? 0) > now) {
        this.plog(src, `${capNm(e)} is immune!`, 'error');
        return;
      }
      // Each level the target has on the caster is a tenth of a chance to shrug it off; far above, it always does.
      const above = e.level - src.level;
      if (above > 0 && (conColor(src.level, e.level) === 'purple' || this.rng.chance(above * 0.1))) {
        this.plog(src, `${capNm(e)} resists the effect!`, 'error');
        this.plog(e, `You resist ${nm(src)}’s mesmerize!`, 'spell');
        return;
      }
      if (e.cast) this.interrupt(e, 'You are mesmerized!', src);
      e.queuedCast = null;
    }
    if (def.type === 'thorns') name = 'Thorn Skin';
    if (def.type === 'hide') {
      if (e.stealthed) this.unhide(e);
      else this.hide(e);
      return;
    }
    if (def.type === 'vanish') {
      this.hide(e);
      for (const o of this.list) {
        o.threat.delete(e.id);
        if (o.target === e.id && o !== this.player) { o.target = null; o.attacking = false; }
      }
      return;
    }
    if (def.type === 'step') {
      // src appears just behind e
      src.x = e.x - Math.cos(e.facing) * (e.radius + 1.1);
      src.z = e.z - Math.sin(e.facing) * (e.radius + 1.1);
      src.y = this.geo.standY(src.x, src.z);
      src.facing = angleTo(src, e);
      this.plog(src, `You appear behind ${nm(e)}.`, 'spell');
      return;
    }
    if (def.type === 'imbue') name = def.name;
    if (def.type === 'freedom') { name = def.name ?? 'Stand Fast'; e.effects = e.effects.filter((f) => f.type !== 'snare' && f.type !== 'root'); }
    if ((def.type === 'snare' || def.type === 'root') && this.has(e, 'freedom')) {
      this.plog(src, `${cap(e.name)} stands fast!`, 'error');
      return;
    }
    if (def.type === 'stun' || def.type === 'root') {
      // short immunity after a stun or root wears off
      const imm = e.effects.find((f) => f.type === def.type);
      if (imm) return;
      if ((e.immune?.[def.type] ?? 0) > now) {
        this.plog(src, `${cap(e.name)} is immune!`, 'error');
        return;
      }
      if (def.type === 'stun' && e.cast) this.interrupt(e, 'You are stunned!', src);
      if (e.kind === 'lord' || inert(e)) return;
    }
    // A cast shield or Varric's Oath supersedes the small song ward, never queues behind it.
    if (def.type === 'absorb' && ab !== 'song_of_the_hearth') {
      const hearth = e.effects.findIndex(f => f.type === 'absorb' && f.ab === 'song_of_the_hearth');
      if (hearth >= 0) e.effects.splice(hearth, 1);
    }
    // same effect from the same kind replaces
    const existing = e.effects.findIndex((f) => f.type === def.type && f.name === name);
    // Determination shortens what holds you
    let dur = def.dur;
    // a mesmerize lasts longer with its line, and half as long on a dungeon elite
    if (def.type === 'mez') dur = (def.dur + (def.perLevel ?? 0) * (ab && ABILITIES[ab] ? this.powerLevel(src, ABILITIES[ab]) : src.level)) * (e.rank === 'elite' ? 0.5 : 1);
    if (def.type === 'stun' || def.type === 'root' || def.type === 'snare' || def.type === 'mez') dur *= 1 - raValue(e.ras, 'determination');
    const eff: Effect = { type: def.type, name, until: now + dur, start: now, value, stat, src: src.id, perTick, nextTick: now + 1, proc: def.type === 'imbue' ? def.proc : undefined, ...(ab ? { ab } : {}), ...(def.type === 'buff' && def.travel ? { travel: true } : {}) };
    if (def.type === 'buff' && (ab === 'song_of_iron' || ab === 'song_of_the_hearth')) {
      // One bonus per listener. Another singer may renew the base effect, but
      // cannot shorten, extend or stack an already reinforced interval.
      const until = e.effects[existing]?.reinforcedUntil;
      if (until && until > now + 1e-6) eff.reinforcedUntil = until;
      else if (src.reinforcedSong === ab) eff.reinforcedUntil = now + SONG_PULSE;
    }
    if (existing >= 0) e.effects[existing] = eff;
    else e.effects.push(eff);
    if (def.type === 'taunt') {
      e.threat.set(src.id, (e.threat.get(src.id) ?? 0) + 5000);
      e.target = src.id;
    }
    if (def.type === 'stun') { this.plog(e, 'You are stunned!', 'hit-in'); this.plog(src, `${cap(e.name)} is stunned!`, 'spell'); }
    if (def.type === 'mez') {
      this.plog(e, `${capNm(src)} mesmerizes you!`, 'hit-in');
      this.plog(src, `You mesmerize ${nm(e)} for ${Math.round(dur)} seconds.`, 'spell');
      this.events.push({ type: 'buff', id: e.id, name: 'Mesmerized', ...(ab ? { ab } : {}) });
    }
    if (def.type === 'root') { this.plog(e, 'You are rooted to the ground!', 'hit-in'); this.plog(src, `${cap(e.name)} is rooted!`, 'spell'); }
    if (def.type === 'snare') this.plog(src, `${cap(e.name)} slows down!`, 'spell');
    if (def.type === 'silence') this.plog(src, `${cap(e.name)} is silenced for ${Math.round(dur)} seconds.`, 'spell');
    // a song renewing what it already gave makes no new sound
    if (quiet && existing >= 0) return;
    if (def.type === 'buff' || def.type === 'absorb' || def.type === 'hot' || def.type === 'freedom' || def.type === 'thorns' || def.type === 'imbue') this.events.push({ type: 'buff', id: e.id, name, ...(ab ? { ab } : {}) });
  }

  /** Ends whatever it is playing. What the song gave fades over the next few seconds. */
  stopSong(e: Entity, why?: string) {
    if (!e.song) return;
    this.plog(e, why ?? `You stop playing ${ABILITIES[e.song].name}.`, 'spell');
    e.song = null;
    delete e.reinforcedSong;
  }

  private reinforceSong(e: Entity, style: string) {
    if (e.cls !== 'skald' || (e.song !== 'song_of_iron' && e.song !== 'song_of_the_hearth')) return;
    const finisher = e.abilities.includes('skullsplitter') ? 'skullsplitter' : 'gash';
    if (style !== finisher || this.has(e, 'silence') || (e.cds['song:axe'] ?? 0) > this.t + 1e-6) return;
    e.reinforcedSong = e.song;
    e.cds['song:axe'] = this.t + BATTLESONG.cooldown;
  }

  songValue(f: Effect) {
    if (!f.reinforcedUntil || f.reinforcedUntil <= this.t + 1e-6) return f.value;
    return f.stat === 'hearth' ? BATTLESONG.hearth : BATTLESONG.iron;
  }

  /** A song renews what it gives on the singer and every realm-mate in earshot. The stunned, mesmerized and hidden can't keep one up. */
  private sing(e: Entity) {
    const ab = e.song ? ABILITIES[e.song] : undefined;
    if (!ab) { e.song = null; return; }
    if (this.controlled(e) || e.stealthed) {
      this.stopSong(e, `Your ${ab.name} falls silent.`);
      return;
    }
    if (this.t < (e.songAt ?? 0)) return;
    e.songAt = this.t + SONG_PULSE;
    // the singer first, wherever the neighbour search last saw it
    for (const f of ab.effects ?? []) this.addEffect(e, e, f, 0, 0, ab.id, true);
    this.near(e.x, e.z, SONG_RADIUS, (o) => {
      if (o === e || !this.friendly(e, o)) return;
      for (const f of ab.effects ?? []) this.addEffect(o, e, f, 0, 0, ab.id, true);
    });
    const reinforced = e.reinforcedSong === ab.id;
    delete e.reinforcedSong;
    this.events.push({ type: 'song', id: e.id, ab: ab.id, ...(reinforced ? { reinforced } : {}) });
  }

  /** The drain discount fades like other songs. The refund needs an audible singer
   * throughout, even between pulses. Another Bard can cover a departing one. */
  private hearsBreath(e: Entity) {
    const song = e.effects.find(f => f.stat === 'sprint');
    if (!song) return false;
    const singing = (s: Entity) => s.song === 'song_of_breath' && this.friendly(s, e)
      && !this.controlled(s) && !s.stealthed && dist(e, s) <= SONG_RADIUS;
    const last = this.get(song.src);
    if (last && singing(last)) return true;
    let covered = false;
    this.near(e.x, e.z, SONG_RADIUS, s => { if (singing(s)) covered = true; });
    return covered;
  }

  private catchBreath(e: Entity, dt: number) {
    const running = e.sprinting && e.moved > 0;
    if (!running && e.breathRun === undefined) return;
    const elapsed = e.breathRun ?? 0;
    const covered = elapsed >= 0 && e.endu > 0 && !e.stealthed && !e.cast
      && !this.controlled(e) && !this.has(e, 'root') && this.hearsBreath(e);
    if (running) {
      e.breathRun = covered ? elapsed + dt : -1;
      return;
    }
    delete e.breathRun;
    if (!covered || elapsed + 1e-6 < BREATH.seconds || (e.cds['song:breath'] ?? 0) > this.t) return;
    // Running into a wall while still trying to sprint is not a voluntary stop.
    if (e.sprinting && (e !== this.player || Math.hypot(this.input.mx, this.input.mz) > 0.01)) return;
    if (e.endu >= 100) return;
    const amount = Math.min(100 - e.endu, BREATH.refund);
    e.endu += amount;
    e.cds['song:breath'] = this.t + BREATH.cooldown;
    this.events.push({ type: 'breath', id: e.id, amount });
  }

  /** Check the deadline at impact too, independent of which actor ticks first. */
  embers(caster: Entity, victim: Entity) {
    const mark = caster.embers?.get(victim.id);
    return mark && mark.until > this.t && !victim.dead && !caster.dead ? mark : undefined;
  }

  distortion(caster: Entity, victim: Entity) {
    const mark = caster.distortions?.get(victim.id);
    return mark && mark.until > this.t && !victim.dead && !caster.dead ? mark : undefined;
  }

  private expireMarks(marks: Map<number, { until: number }>) {
    for (const [id, mark] of marks) if (mark.until <= this.t || !this.get(id)) marks.delete(id);
    return !marks.size;
  }

  // Compare the half-open windows with a little tolerance for accumulated 50 ms ticks.
  riposteMode(e: Entity) {
    const guard = e.timedGuard;
    if (guard && this.t + 1e-6 < guard.until) return guard.phase;
    const last = e.lastDefense;
    if (last?.kind === 'parry' && !last.timed && this.t - last.t <= REACTIVE_WINDOW) return 'parry';
    return (e.cds.guard ?? 0) > this.t + 1e-6 ? 'reuse' : 'ready';
  }

  /** The same visible wind-up drives the hotbar cue and computer Wardens. */
  guardCue(e: Entity, foe: Entity) {
    const left = foe.swingAt - this.t;
    return left > 0 && left <= TIMED_GUARD.cue && foe.attacking && foe.target === e.id &&
      !foe.weapon.ranged && !foe.cast && !this.controlled(foe) && this.hostile(e, foe) &&
      dist(e, foe) - e.radius - foe.radius <= foe.weapon.range + 0.4 &&
      Math.abs(angDiff(angleTo(foe, e), foe.facing)) <= 1.4 && this.canSee(e, foe) && this.los(e, foe);
  }

  briars(e: Entity) {
    if (e.cls !== 'thornguard' || !e.shield || e.dead) return;
    const b = e.effects.find(f => f.type === 'thorns' && f.until > this.t)?.briars;
    if (b && b.count && b.until > this.t) return b;
  }

  private growBriar(defender: Entity, attacker: Entity) {
    if (defender.cls !== 'thornguard' || !defender.shield || !this.hostile(attacker, defender)) return;
    const skin = defender.effects.find(f => f.type === 'thorns' && f.until > this.t);
    if (!skin) return;
    const prev = skin.briars;
    // Spending doesn't reset the one-per-second limit. Blocks at cap don't extend it.
    if (prev && this.t < prev.last + BRIARS.interval) return;
    const count = prev && prev.until > this.t ? prev.count : 0;
    if (count < BRIARS.max) skin.briars = {
      count: count + 1, last: this.t, until: Math.min(skin.until, this.t + BRIARS.duration),
    };
  }

  inFocusRune(e: Entity) {
    const rune = e.focusRune;
    return e.cls === 'runecarver' && !!rune && rune.until > this.t && dist(e, rune) <= FOCUS_RUNE.radius;
  }

  private updateEffects(e: Entity) {
    const now = this.t;
    if (e.timedGuard && (e.timedGuard.until <= now + 1e-6 ||
        (e.timedGuard.phase === 'queued' && e.queuedStyle !== 'riposte'))) delete e.timedGuard;
    if (e.focusRune && e.focusRune.until <= now) delete e.focusRune;
    if (e.embers && this.expireMarks(e.embers)) delete e.embers;
    if (e.distortions && this.expireMarks(e.distortions)) delete e.distortions;
    for (let i = e.effects.length - 1; i >= 0; i--) {
      const f = e.effects[i];
      if (f.briars && (!e.shield || f.briars.until <= now)) delete f.briars;
      if (f.nextTick !== undefined && now >= f.nextTick && (f.type === 'dot' || f.type === 'hot')) {
        f.nextTick += 1;
        const src = this.get(f.src);
        if (f.type === 'dot') this.damage(e, src ?? e, f.perTick ?? 1, 'bleed', false, 'hit');
        else this.heal(e, src ?? e, f.perTick ?? 1, true, f.ab);
        if (e.dead) return;
      }
      if (now >= f.until || (f.type === 'absorb' && f.value <= 0)) {
        e.effects.splice(i, 1);
        if (f.type === 'stun' || f.type === 'root' || f.type === 'mez') {
          (e.immune ??= {})[f.type] = now + (f.type === 'stun' ? 8 : f.type === 'root' ? 12 : MEZ_IMMUNITY);
          if (f.type === 'mez') {
            this.plog(e, 'You can act again.', 'spell');
            const by = this.get(f.src);
            if (by && by !== e) this.plog(by, `Your mesmerize on ${nm(e)} wears off.`, 'spell');
          }
        }
        if (e === this.player && (f.type === 'buff' || f.type === 'absorb' || f.type === 'freedom' || f.type === 'thorns' || f.type === 'imbue')) this.log(`${f.name} fades.`, 'spell');
      }
    }
  }

  has(e: Entity, type: Effect['type']) {
    return e.effects.some((f) => f.type === type);
  }
  buffSum(e: Entity, stat: BuffStat) {
    let s = 0;
    for (const f of e.effects) if (f.type === 'buff' && f.stat === stat) s += f.reinforcedUntil ? this.songValue(f) : f.value;
    return s;
  }
  stunned(e: Entity) {
    return this.has(e, 'stun');
  }
  /** Stunned or mesmerized: can't move, swing, cast or think. */
  controlled(e: Entity) {
    return e.effects.some((f) => f.type === 'stun' || f.type === 'mez');
  }
  /** Could a mesmerize land on it now? Not while it is under one, just out of one, or of a kind that never sleeps. */
  canMez(e: Entity) {
    return !(e.dead || e.kind === 'lord' || inert(e) || e.rank === 'boss' || e.rank === 'mini' || e.named || e.invulnerable || this.has(e, 'mez') || (e.immune?.mez ?? 0) > this.t);
  }
  /** Ends a mesmerize early and starts the immunity that follows one. Says who woke it, if someone did. */
  endMez(e: Entity, by?: Entity): boolean {
    const i = e.effects.findIndex((f) => f.type === 'mez');
    if (i < 0) return false;
    const [mez] = e.effects.splice(i, 1);
    (e.immune ??= {}).mez = this.t + MEZ_IMMUNITY;
    if (by) {
      this.events.push({ type: 'buff', id: e.id, name: 'Woken' });
      this.plog(e, 'You are hurt, and can act again!', 'spell');
      const caster = this.get(mez.src);
      if (caster && !caster.dead && this.player === caster) {
        this.log(by === caster ? `${capNm(e)} wakes!` : `${capNm(by)} woke ${nm(e)} from your mesmerize!`, 'error');
      } else if (by === this.player) this.log(`${capNm(e)} wakes!`, 'spell');
    }
    return true;
  }

  // ---------- combat ----------

  /** Auto-attack swings and finishing casts. */
  private combat(e: Entity) {
    if (this.controlled(e)) return;
    if (e.cast && this.t >= e.cast.end) {
      this.finishCast(e);
      const next = e.queuedCast;
      e.queuedCast = null;
      if (next && !e.dead) this.useAbility(e, next);
    }
    if (!e.attacking || e.cast) return;
    const t = this.get(e.target);
    if (!t || t.dead || !this.hostile(e, t)) {
      if (e === this.player && t?.dead) e.attacking = false;
      return;
    }
    if (e.kind === 'companion' && this.rootOrder?.target === t.id && this.markedRoot()) return;
    if (!this.canSee(e, t)) return;
    const d = dist(e, t) - t.radius - e.radius;
    const w = e.weapon;
    let ranged = w.ranged;
    let range = w.range;
    if (w.ranged && d < 4) { ranged = false; range = 3.5; }
    if (d > range + 0.4) return;
    if (this.t < e.swingAt) return;
    if (Math.abs(angDiff(angleTo(e, t), e.facing)) > 1.4) {
      if (e === this.player && this.t - ((e as Entity & { nvMsg?: number }).nvMsg ?? -9) > 3) {
        (e as Entity & { nvMsg?: number }).nvMsg = this.t;
        this.log('Your target is not in view.', 'error');
      }
      return;
    }
    const speedMul = ranged ? 1 : w.ranged ? 0.75 : 1;
    e.swingAt = this.t + (w.speed * speedMul) / (1 + this.buffSum(e, 'haste'));
    this.swing(e, t, ranged);
  }

  private swing(a: Entity, d: Entity, ranged: boolean) {
    let style: AbilityDef | null = null;
    if (a.queuedStyle && !ranged) {
      const s = ABILITIES[a.queuedStyle];
      a.queuedStyle = null;
      const why = this.styleBlocked(a, d, s);
      if (why) this.plog(a, why, 'error');
      else if (a.endu < s.cost) this.plog(a, 'You are too fatigued to perform that style!', 'error');
      else style = s;
    }
    // The bonus belongs to this attempt, including a miss or a defended swing.
    const perfect = style?.id === 'riposte' && this.riposteMode(a) === 'queued';
    if (a.timedGuard?.phase === 'queued') delete a.timedGuard;
    if (a.stealthed) this.unhide(a);
    this.events.push({ type: 'swing', id: a.id, target: d.id, style: style?.id });
    if (ranged) this.events.push({ type: 'projectile', from: a.id, to: d.id, school: 'arrow' });
    this.engage(a, d);
    const res = this.defenseRoll(a, d, ranged ? 'ranged' : 'melee');
    const noun = a.kind === 'player' ? (ranged ? 'bow' : a.weapon.ranged ? 'dagger' : WEAPONS[a.weapon.kind].noun) : '';
    if (res !== 'hit') {
      this.reportAvoid(a, d, res, !ranged);
      a.lastStyle = null;
      return;
    }
    let mult = 1 + (style?.bonus ?? 0);
    if (style) {
      a.endu -= style.cost;
      a.lastStyle = { id: style.id, t: this.t };
      this.reinforceSong(a, style.id);
    } else a.lastStyle = null;
    if (!ranged && a.cls) mult *= CLASSES[a.cls].melee;
    mult *= this.weaponSpec(a, ranged);
    const base = a.weapon.dps * a.weapon.speed * this.statMul(a, ranged ? 'dex' : 'str');
    const { amount, crit, secondary } = this.mitigate(a, d, base * mult * this.rng.range(0.85, 1.15), ranged ? 0.1 : 0.08, true,
      ranged ? undefined : style?.id ?? 'swing', perfect ? TIMED_GUARD.bonus : 0);
    if (a === this.player) {
      const what = d === this.player ? 'yourself' : `the ${d.name}`;
      if (style) this.log(`You perform your ${style.name} perfectly!`, 'hit-out');
      this.log(`You ${ranged ? 'shoot' : 'attack'} ${nm(d, what)} with your ${noun} and hit for ${amount} damage!${crit ? ' (Critical hit!)' : ''}`, 'hit-out');
    } else if (d === this.player) {
      // a beast's verb is already its own (bites, claws); an outlaw with a sword or bow attacks or shoots
      const verb = a.mob ? WEAPONS[a.weapon.kind].verb.replace(/([^s])$/, '$1s') : ranged ? 'shoots' : 'hits';
      this.log(`${capNm(a)} ${verb} you${style ? ` with ${style.name}` : ''} for ${amount} damage!${crit ? ' (Critical hit!)' : ''}`, 'hit-in');
    }
    this.damage(d, a, amount, ranged ? 'arrow' : 'melee', crit, 'hit');
    this.weaponHit(a, d, secondary, !ranged);
    if (!ranged) this.thorns(d, a, secondary);
    if (style?.effects) for (const f of style.effects) this.addEffect(d, a, f, secondary);
    if (!ranged) for (const f of a.effects) if (f.type === 'imbue' && f.proc && !d.dead) this.addEffect(d, a, f.proc, secondary);
  }

  styleBlocked(a: Entity, d: Entity, s: AbilityDef): string | null {
    return this.styleBlock(a, d, s)?.text ?? null;
  }

  /** Why a style can't land on this swing, and what kind of reason it is. Changes nothing. */
  styleBlock(a: Entity, d: Entity, s: AbilityDef): UseBlock | null {
    const r = s.req;
    if (!r) return null;
    if (r.shield && !a.shield) return { kind: 'gear', text: 'You need a shield for that!' };
    if (r.follow && (!a.lastStyle || a.lastStyle.id !== r.follow)) return { kind: 'combo', text: `You must perform ${ABILITIES[r.follow].name} first!` };
    if (s.id === 'riposte' && a.cls === 'warden') {
      const mode = this.riposteMode(a);
      return mode === 'parry' || mode === 'counter' || mode === 'queued' ? null : { kind: 'combo', text: 'You must parry first!' };
    }
    if (r.after && (!a.lastDefense || a.lastDefense.kind !== r.after || this.t - a.lastDefense.t > REACTIVE_WINDOW)) return { kind: 'combo', text: `You must ${r.after} first!` };
    if (r.stealth && !a.stealthed) return { kind: 'stealth', text: 'You must be hidden to do that!' };
    if (r.pos) {
      const behind = Math.abs(angDiff(angleTo(d, a), d.facing));
      if (r.pos === 'behind') {
        if (behind < 2) return { kind: 'position', text: 'You must be behind your target!' };
      } else if (behind < Math.PI / 3 && d.target === a.id) return { kind: 'position', text: 'You must be beside or behind your target!' };
    }
    return null;
  }

  // ---------- stealth ----------

  /** How well a stealther hides: its Shadows line, never above its level. */
  stealthLevel(e: Entity) {
    return Math.min(e.level, e.specs?.shadows ?? e.level);
  }

  /** How close the viewer must come to see a hidden enemy. */
  detectRange(viewer: Entity, e: Entity) {
    let r = 3.5 + (viewer.level - this.stealthLevel(e)) * 0.3;
    if (viewer.cls && CLASSES[viewer.cls].arch === 'stealther') r += 3; // it takes one to know one
    if (viewer.kind === 'guard' || viewer.kind === 'lord') r += 3;
    return clamp(r, 1.5, 12);
  }

  /** Can the viewer see this entity? Friends and anyone not hiding are always seen. */
  canSee(viewer: Entity, e: Entity) {
    if (e.burrowed && viewer !== e) return false;
    if (!e.stealthed || viewer === e || !this.hostile(viewer, e)) return true;
    return dist(viewer, e) <= this.detectRange(viewer, e);
  }

  /** Can a see b through the walls? Only dungeons have walls that block sight; the isles are out of sight of the mainland. */
  los(a: { x: number; z: number }, b: { x: number; z: number }) {
    if (inIsles(a.x, a.z) !== inIsles(b.x, b.z)) return false;
    if (a.x < DUNGEON_X - 300 && b.x < DUNGEON_X - 300) return true;
    const da = dungeonAt(a.x, a.z), db = dungeonAt(b.x, b.z);
    if (da !== db) return false;
    return !da || dungeonLos(da, a.x, a.z, b.x, b.z);
  }

  /** A ground blast cannot pass through a wall or an intact gate, even for its owners. */
  blastReaches(a: Entity, b: Entity) {
    if (!this.los(a, b)) return false;
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const s of this.segments) {
      if (s.h == null || s.h < 1) continue;
      const ex = s.bx - s.ax, ez = s.bz - s.az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const ax = s.ax - a.x, az = s.az - a.z;
      const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
      if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
      if (s.door === undefined) return false;
      const door = this.get(this.keeps[s.door]?.doorId);
      if (door && !door.dead) return false;
    }
    return true;
  }

  /** Does the land leave a clear line from `ay` at a to `by` at b? Hills hide people; so do dungeon walls. */
  overLand(a: { x: number; z: number }, ay: number, b: { x: number; z: number }, by: number) {
    if (!this.los(a, b)) return false;
    const n = Math.floor(dist(a, b) / 5);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.geo.height(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > ay + (by - ay) * t) return false;
    }
    return true;
  }

  /**
   * Can anyone on this realm's side see e: one of its people within sight, or a keep it holds, with
   * no hill between? Sight is shorter by night, in the rain and in the morning mist (`sightAt`).
   */
  spotted(realm: Team, e: Entity) {
    const head = e.y + EYE;
    // Brightwatch's watchfires: the player's realm sees farther while it holds it
    const sight = sightAt(this, e.x, e.z) * (this.player?.realm === realm && heroPerk(this, 'watchfires') ? WATCHFIRE_SIGHT : 1);
    // a keep's lookouts are watching the country, not the shadows under the walls
    if (!e.stealthed) for (const k of this.keeps) {
      if (k.owner !== realm || dist(k.site, e) > sight + KEEP_HALF) continue;
      if (this.overLand(k.site, this.geo.height(k.site.x, k.site.z) + KEEP_EYE, e, head)) return true;
    }
    let seen = false;
    this.near(e.x, e.z, sight, (v) => {
      if (seen || v.dead || v.realm !== realm || v.kind === 'mob' || v.kind === 'npc' || inert(v)) return;
      seen = this.canSee(v, e) && this.overLand(v, v.y + EYE, e, head);
    });
    return seen;
  }

  hide(e: Entity) {
    e.stealthed = true;
    e.attacking = false;
    e.sprinting = false;
    e.queuedStyle = null;
    if (e.cast) this.interrupt(e, 'You stop casting.');
    this.plog(e, 'You are now hidden.', 'spell');
    this.events.push({ type: 'buff', id: e.id, name: 'Stealth' });
  }

  unhide(e: Entity) {
    if (!e.stealthed) return;
    e.stealthed = false;
    this.plog(e, 'You are no longer hidden.', 'spell');
    if (e.mob?.lurks) watched(this, e, 'lurks');
  }

  /** What a named weapon does on a hit with it: Greyjaw's Fang opens a wound, Hrimthurs' Rime slows. */
  private weaponHit(a: Entity, d: Entity, amount: number, melee: boolean) {
    if (d.dead) return;
    if (a.affix === 'venomous') this.addEffect(d, a, VENOM, amount);
    if (a.kind !== 'player') return;
    if (melee && wearing(this, a, 'fang') && this.rng.chance(FANG_CHANCE)) {
      this.addEffect(d, a, FANG_BLEED, amount);
      this.log(`Greyjaw’s Fang tears a wound in ${nm(d)}!`, 'hit-out');
    }
    const key = `item:rime:${d.id}`;
    if (wearing(this, a, 'rime') && !cooling(this, a, key)) {
      a.cds[key] = this.t + RIME_CD;
      this.addEffect(d, a, RIME_SNARE);
    }
  }

  /** Thorn Skin: part of a melee hit comes back on the attacker. Oldroot's Bark does the same, a little. */
  private thorns(d: Entity, a: Entity, amount: number) {
    if (wearing(this, d, 'bark') && !a.dead && !d.dead) {
      const back = Math.max(1, Math.round(amount * BARK_BACK));
      this.log(`Oldroot’s Bark bites ${nm(a)} for ${back} damage!`, 'hit-out');
      this.damage(a, d, back, 'nature', false, 'hit', true);
    }
    const f = d.effects.find((x) => x.type === 'thorns');
    if (!f || a.dead || d.dead) return;
    const back = Math.max(1, Math.round(amount * f.value));
    if (a === this.player) this.log(`Thorns bite you for ${back} damage!`, 'hit-in');
    else if (d === this.player) this.log(`Your thorns bite ${nm(a)} for ${back} damage!`, 'hit-out');
    this.damage(a, d, back, 'nature', false, 'hit', true);
  }

  /** Weapon lines: three-quarters damage at 1, full damage at your level. */
  weaponSpec(a: Entity, ranged: boolean) {
    const arms = 1 + raValue(a.ras, 'mastery_arms');
    if (!a.cls || !a.specs) return arms;
    const f = passiveFrac(a.cls, a.specs, a.level, ranged ? 'ranged' : 'melee');
    return (f === null ? 1 : 0.75 + 0.25 * f) * arms;
  }

  /** The level a spell or heal is cast at: its line's level, never above your own. */
  powerLevel(e: Entity, ab: AbilityDef) {
    if (!e.cls || !e.specs) return e.level;
    const l = lineOf(e.cls, ab.id);
    return l ? Math.min(e.level, e.specs[l.id] ?? 1) : e.level;
  }

  statMul(a: Entity, stat: 'str' | 'dex' | 'int' | 'pie') {
    return (1 + (a.stats[stat] - 50) / 120) * (1 + this.buffSum(a, 'dmg')) * a.dmgMul;
  }

  private defenseRoll(a: Entity, d: Entity, kind: 'melee' | 'ranged' | 'spell'): 'hit' | 'miss' | 'parry' | 'block' | 'evade' | 'resist' {
    const ld = d.level - a.level;
    if (kind === 'spell') {
      const resist = clamp(0.04 + ld * 0.03 - this.buffSum(a, 'hit'), 0.01, 0.6);
      if (this.rng.chance(resist)) return 'resist';
      // the Pale Seer's Veil turns the first spell that gets through
      if (wearing(this, d, 'veil') && !cooling(this, d, 'item:veil')) {
        d.cds['item:veil'] = this.t + VEIL_CD;
        this.log('The Pale Seer’s Veil turns the spell aside.', 'spell');
        return 'resist';
      }
      return 'hit';
    }
    if (inert(d)) return 'hit';
    const miss = clamp(0.1 + ld * 0.025 - this.buffSum(a, 'hit'), 0.03, 0.6);
    if (this.rng.chance(miss)) return 'miss';
    // stunned, casting or winded after a charge: nothing to dodge with
    if (this.stunned(d) || d.cast || d.charge?.stage === 'winded') return 'hit';
    // a shieldman's shield: most of what comes from its front, nothing from the side or behind
    if (d.mob?.shielded && shieldFaces(d, a) && this.rng.chance(SHIELD_BLOCK)) return 'block';
    const front = Math.abs(angDiff(angleTo(d, a), d.facing)) < 1.2;
    if (!front) return 'hit';
    const evade = d.evade + this.buffSum(d, 'evade');
    if (this.rng.chance(evade)) return 'evade';
    if (kind === 'melee' && d.parry > 0 && !d.weapon.ranged && this.rng.chance(d.parry)) return 'parry';
    if (d.shield && this.rng.chance(d.block)) return 'block';
    return 'hit';
  }

  private reportAvoid(a: Entity, d: Entity, res: string, melee = false) {
    if (res === 'parry' || res === 'block' || res === 'evade') {
      d.lastDefense = { kind: res, t: this.t };
      if (melee && res !== 'evade' && d.cls === 'warden' && this.riposteMode(d) === 'guard' && this.hostile(a, d)) {
        d.lastDefense.timed = true; // one defence cannot also earn an ordinary Riposte
        d.timedGuard = { phase: 'counter', until: this.t + TIMED_GUARD.counter };
        this.plog(d, 'Perfect guard! Riposte now for 15% more damage.', 'hit-out');
      }
    }
    this.events.push({ type: 'dmg', id: d.id, src: a.id, amount: 0, crit: false, school: 'melee', result: res as 'miss' });
    this.fightLog.avoid(d, a, res);
    this.practice?.avoided(a, res);
    if (a === this.player) {
      if (res === 'miss') this.log('You miss!', 'miss');
      else this.log(`${capNm(d)} ${res === 'evade' ? 'evades' : res === 'parry' ? 'parries' : res === 'block' ? 'blocks' : 'resists'} your attack!`, 'miss');
    } else if (d === this.player) {
      if (res === 'miss') this.log(`${capNm(a)} attacks you and misses!`, 'miss');
      else this.log(`You ${res} ${nm(a)}'s attack!`, 'miss');
    }
    if (res === 'block') {
      this.growBriar(d, a);
      this.interruptByHit(d, a);
    }
    d.threat.set(a.id, (d.threat.get(a.id) ?? 0) + 1);
    if (d.target == null && d !== this.player) d.target = a.id;
  }

  private mitigate(a: Entity, d: Entity, raw: number, critChance: number, armor: boolean, melee?: string, directBonus = 0) {
    let dmg = raw * clamp(1 + 0.045 * (a.level - d.level), 0.35, 1.45);
    // a practice target set to shrug off a share of spell damage
    if (!armor && d.dummy?.resist) dmg *= 1 - d.dummy.resist;
    if (d.charge?.stage === 'winded') dmg *= CHARGE.exposed;
    if (armor) {
      const af = d.af * (1 + this.buffSum(d, 'armor'));
      const absorb = Math.min(0.75, af / (af + 10 + 2 * a.level));
      dmg *= 1 - absorb;
    }
    const crit = this.rng.chance(critChance);
    if (crit) dmg *= 1.5;
    // Bleeds, weapon procs and reflections use the same roll without direct-hit bonuses.
    const secondary = Math.max(1, Math.round(dmg));
    const rage = melee && a.effects.find(f => f.stat === 'berserk' && f.until > this.t);
    if (rage) {
      // Add to the damage buffs already included in raw (e.g. War Cry).
      dmg += dmg / (1 + this.buffSum(a, 'dmg')) * berserkBonus(a, rage.value);
    }
    if (directBonus) dmg *= 1 + directBonus;
    if (melee === 'shield_bash' || melee === 'shield_slam') {
      const briars = this.briars(a);
      if (briars) {
        dmg *= 1 + briars.count * BRIARS.bonus;
        briars.count = 0;
      }
    }
    return { amount: Math.max(1, Math.round(dmg)), crit, secondary };
  }

  engage(a: Entity, d: Entity) {
    a.lastCombat = d.lastCombat = this.t;
    if (d !== this.player && (d.target == null || !this.get(d.target) || this.get(d.target)!.dead)) {
      if (!inert(d)) d.target = a.id;
    }
    if (d.ai.mode === 'idle' || d.ai.mode === 'wander' || d.ai.mode === 'hunt' || d.ai.mode === 'rest') {
      if (d.kind !== 'player' && !inert(d)) d.ai.mode = 'combat';
    }
    if (d.kind === 'mob' && d.mob?.social) this.pullSocial(d, a);
    if (d.keep !== undefined) this.war.underAttack(d.keep, a);
  }

  /** A champion's standing tricks, once a second: its ward, its thorns, its mending. */
  private champion(e: Entity) {
    if (e.affix === 'warded' && !e.effects.some((f) => f.type === 'absorb')) {
      // broken: it returns a while later
      const at = e.cds['affix:ward'];
      if (at === undefined) e.cds['affix:ward'] = this.t + WARD.every;
      else if (this.t >= at) {
        delete e.cds['affix:ward'];
        this.addEffect(e, e, { type: 'absorb', dur: 3600, value: WARD.share, name: 'Champion’s Ward' }, 0, 0, undefined, true);
      }
    }
    if (e.affix === 'thorned' && !e.effects.some((f) => f.type === 'thorns')) this.addEffect(e, e, { type: 'thorns', dur: 3600, value: THORNS }, 0, 0, undefined, true);
    if (e.affix === 'mending' && e.hp < e.maxHp && this.t - e.lastHurt >= MEND.after) e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * MEND.share));
  }

  private pullSocial(m: Entity, attacker: Entity) {
    this.near(m.x, m.z, vetReach(this, 12, attacker), (o) => {
      // a pack in a dungeon comes as one; in the wild, only their own kind
      const kin = m.dungeon ? o.dungeon === m.dungeon : o.mob?.id === m.mob?.id;
      if (o.kind === 'mob' && !o.dead && kin && (o.ai.mode === 'idle' || o.ai.mode === 'wander') && this.los(m, o)) {
        o.ai.mode = 'combat';
        o.target = attacker.id;
        o.threat.set(attacker.id, 1);
      }
    });
  }

  /** `reflected`: thorns or bark sending part of a blow back, told apart in the Last fight record. */
  damage(d: Entity, a: Entity, amount: number, school: string, crit: boolean, result: 'hit', reflected = false) {
    if (d.dead || d.invulnerable) return;
    if (this.char?.veteran) amount = Math.max(1, Math.round(amount * vetDamage(this, d, a)));
    // a companion's traits: a Giantkiller's or Frontier hand's blows, a Scarred one's hide
    if (this.char?.party.length && (a.kind === 'companion' || d.kind === 'companion')) {
      const mul = traitDamage(this, d, a);
      if (mul !== 1) amount = Math.max(1, Math.round(amount * mul));
    }
    if (a.mob?.burrows && school === 'melee') amount = pounce(this, a, d, amount);
    if (a.kind === 'player' && a !== d && school !== 'bleed') {
      // Hrungnir's Tread: the first blow on a fresh enemy lands harder
      if (wearing(this, a, 'tread') && d.hp > d.maxHp * TREAD_ABOVE && !d.dmgBy.has(a.id)) amount = Math.round(amount * TREAD_MUL);
      // the Barrow King's Greaves: planted feet, heavier blows
      if (wearing(this, a, 'signet') && this.t - this.still.since >= SIGNET_STILL) amount = Math.round(amount * SIGNET_MUL);
    }
    // Varric's Oath: a blow that would bring the hero low raises a ward first
    if (wearing(this, d, 'oath') && d.hp - amount < d.maxHp * OATH_BELOW && !cooling(this, d, 'item:oath')) {
      d.cds['item:oath'] = this.t + OATH_CD;
      this.addEffect(d, d, { type: 'absorb', dur: OATH_DUR, value: OATH_WARD, name: 'Varric’s Oath' });
      this.log('Varric’s Oath holds: a ward rises round you!', 'spell');
    }
    // a mirror image shatters at the first blow
    if (d.image != null) amount = d.hp;
    // Rune Ward and other absorbs
    // A second hit this tick must skip a ward the first hit exhausted.
    const ab = d.effects.find(f => f.type === 'absorb' && f.value > 0 && f.until > this.t);
    if (ab && school !== 'bleed') {
      const soak = Math.min(ab.value, amount);
      if (soak > 0) this.fightLog.ward(d, this.get(ab.src), soak, amount >= d.hp && amount - soak < d.hp);
      ab.value -= soak;
      amount -= soak;
      if (d === this.player && soak > 0) this.log(`Your ward absorbs ${soak} damage.`, 'spell');
      if (amount <= 0) return;
    }
    if (d.stealthed) this.unhide(d);
    const before = d.hp;
    d.hp -= amount;
    this.fightLog.hit(d, a, amount, before, reflected);
    if (this.practice && this.hostile(a, d)) this.practice.hit(a, Math.min(amount, before), school === 'bleed');
    if (d.boss === 'forge_regent') {
      // Latch crossings even if regeneration lifts him above the threshold before his next decision.
      if (d.hp <= d.maxHp * 0.70) d.phase! |= 1 << 8;
      if (d.hp <= d.maxHp * 0.35) d.phase! |= 1 << 9;
    }
    d.lastHurt = this.t;
    d.lastCombat = this.t;
    a.lastCombat = this.t;
    // tanks draw far more attention than they deal in damage
    const threat = a.cls && CLASSES[a.cls].arch === 'tank' ? 2.5 : 1;
    d.threat.set(a.id, (d.threat.get(a.id) ?? 0) + amount * threat);
    d.dmgBy.set(a.id, (d.dmgBy.get(a.id) ?? 0) + amount);
    const hit: GameEvent = { type: 'dmg', id: d.id, src: a.id, amount, crit, school, result };
    this.events.push(hit);
    if (d === this.player && hit.amount > 0) {
      const source = this.canSee(d, a) ? capNm(a) : 'Unseen attacker';
      if (this.incomingHits.length === 3) this.incomingHits.shift();
      this.incomingHits.push({ time: this.t, source, amount: hit.amount, finishing: d.hp <= 0 });
    }
    if (school === 'bleed') {
      if (d === this.player) this.log(`You bleed for ${amount} damage.`, 'hit-in');
      else if (a === this.player) this.log(`${capNm(d)} bleeds for ${amount} damage.`, 'hit-out');
    }
    // any damage at all wakes the mesmerized
    if (d.hp > 0) this.endMez(d, a);
    // damage breaks roots after the first couple of seconds
    const root = d.effects.find((f) => f.type === 'root' && f.ab !== 'thorn_snare'); // (briars hold until cut down)
    if (root && this.t - root.start > 2) {
      d.effects.splice(d.effects.indexOf(root), 1);
      if (this.rootOrder?.target === d.id && !this.has(d, 'root')) this.rootOrder = null;
      this.plog(d, 'You can move again.', 'spell');
    }
    if (school !== 'bleed') this.interruptByHit(d, a);
    if (d.keep !== undefined) this.war.underAttack(d.keep, a);
    if (d.hp <= 0) this.kill(d, a);
    else if (school !== 'bleed' && before > d.maxHp * HEARTH.threshold && d.hp <= d.maxHp * HEARTH.threshold) {
      this.hearthWard(d, a);
    }
  }

  /** Only the actual loss of health can trigger Hearth. The crossing hit is already resolved. */
  private hearthWard(d: Entity, attacker: Entity) {
    if (inert(d) || !this.hostile(attacker, d) || (d.cds['song:hearth'] ?? 0) > this.t) return;
    const song = d.effects.find(f => f.stat === 'hearth' && f.until > this.t);
    if (!song || d.effects.some(f => f.type === 'absorb' && f.value > 0 && f.until > this.t)) return;
    this.addEffect(d, this.get(song.src) ?? d, {
      type: 'absorb', name: HEARTH.name, dur: HEARTH.duration, value: this.songValue(song),
    }, 0, 0, 'song_of_the_hearth');
    d.cds['song:hearth'] = this.t + HEARTH.cooldown;
  }

  heal(d: Entity, src: Entity, amount: number, tick = false, ab?: string) {
    if (d.dead) return;
    // Rotheart Sap-gloves: heals the hero casts, and heals cast on the hero, are stronger
    if (wearing(this, src, 'sap') || wearing(this, d, 'sap')) amount *= SAP_MUL;
    if (src.kind === 'companion') amount *= traitHeal(this, src);
    // regeneration leaves hp fractional, so topping someone up can heal a fraction
    const real = Math.min(d.maxHp - d.hp, Math.round(amount));
    d.hp += real;
    if (src.kind === 'companion') healed(this, src, real);
    this.fightLog.heal(src, real);
    this.practice?.healed(src, real);
    // The health bar already rounds up, so a top-up under half a point would read as 0.
    const shown = Math.round(real);
    // tick marks a heal-over-time pulse so it can chime instead of playing a full heal
    this.events.push({ type: 'heal', id: d.id, src: src.id, amount: shown, ...(tick ? { tick } : {}), ...(ab ? { ab } : {}) });
    if (shown > 0 && src === this.player) {
      if (d === src) this.log(`You heal yourself for ${shown} hit points.${tick ? '' : ''}`, 'heal');
      else this.log(`You heal ${d.name} for ${shown} hit points.`, 'heal');
    } else if (shown > 0 && d === this.player) this.log(`${capNm(src)} heals you for ${shown} hit points.`, 'heal');
    // healing draws the attention of whatever is fighting the healed
    if (real > 0 && this.t - d.lastCombat < 6) {
      this.near(d.x, d.z, 40, (o) => {
        if (!o.dead && o.target === d.id && this.hostile(o, src)) o.threat.set(src.id, (o.threat.get(src.id) ?? 0) + real * 0.5);
      });
      src.lastCombat = this.t;
    }
  }

  private interruptByHit(d: Entity, a: Entity) {
    if (!d.cast || d.cast.focus) return;
    const ab = ABILITIES[d.cast.ab];
    if (ab.noInterrupt) return;
    // a blow that kills ends the cast with the caster, and is no interrupt
    this.interrupt(d, ab.kind === 'shot' ? 'You are hit and lose your shot!' : 'You are interrupted!', d.hp > 0 ? a : undefined);
  }

  /** Breaks off a cast. `by`: whoever broke it, for the Last fight record. */
  interrupt(e: Entity, msg: string, by?: Entity) {
    e.queuedCast = null;
    if (!e.cast) return;
    if (by) {
      this.fightLog.interrupt(by, e);
      this.practice?.interrupted(by);
    }
    if (e !== this.player && ABILITIES[e.cast.ab].falloff) e.ai.blastRetryAt = this.t + 5;
    this.events.push({ type: 'castEnd', id: e.id, ab: e.cast.ab, ok: false, ...(by ? { by: by.id } : {}) });
    // the hero hears of a cast they broke, unless they can't see who was casting
    if (by && by === this.player && e !== by && this.canSee(by, e)) this.log(`You interrupt ${nm(e)}'s ${ABILITIES[e.cast.ab].name}.`, 'hit-out');
    if (this.asks.length) askCastEnded(this, e, e.cast.ab, false);
    if (this.hazards.length) this.breakOff(e, e.cast.ab);
    e.cast = null;
    // Coalheart: a broken cast stokes the next
    if (wearing(this, e, 'coal')) e.cds['item:coal'] = this.t + COAL_WINDOW;
    this.plog(e, msg, 'error');
  }

  /** A boss whose cast is broken off takes back the ground it was marking for it. */
  private breakOff(e: Entity, ab: string) {
    const n = this.hazards.length;
    this.hazards = this.hazards.filter((h) => !(h.cast && h.boss === e.id && h.ab === ab && h.stage === 'warning'));
    if (this.hazards.length < n && this.player && dist(this.player, e) < 60) this.log(`${capNm(e)}'s ${ABILITIES[ab].name} is broken off!`, 'realm');
  }

  /** Is this ability usable now? Returns a reason if not. */
  canUse(e: Entity, abId: string, target: Entity | undefined): string | null {
    return this.useBlock(e, abId, target)?.text ?? null;
  }

  /**
   * Why an ability can't be used now, and what kind of reason it is: the same checks, in the same
   * order, as pressing it. It changes nothing, so the hotbar can ask every update. `probe` lends it
   * what the caller already knows of the target, and `queue` passes over a cast in progress, which
   * the player's next spell waits behind.
   */
  useBlock(e: Entity, abId: string, target: Entity | undefined, probe?: UseProbe): UseBlock | null {
    const ab = ABILITIES[abId];
    const no = (kind: UseBlockKind, text: string): UseBlock => ({ kind, text });
    if (!ab) return no('unknown', 'Unknown ability.');
    if (ab.falloff) target = e;
    if (this.breaksRootOrder(e, ab, target)) return no('order', 'The company is leaving that root alone.');
    if (e.dead) return no('dead', 'You are dead.');
    if (!e.abilities.includes(abId) && e.kind !== 'mob') return no('unknown', `You do not know ${ab.name} yet.`);
    if (this.controlled(e) && !ab.whileStunned) return no('control', this.stunned(e) ? 'You are stunned!' : 'You are mesmerized!');
    if ((ab.kind === 'spell' || ab.kind === 'shot') && this.has(e, 'silence')) return no('control', 'You can’t gather your wits yet!');
    if ((e.cds[abId] ?? 0) > this.t) return no('cooldown', `You must wait ${Math.ceil(e.cds[abId] - this.t)} seconds to use ${ab.name} again!`);
    if (e.cast && !probe?.queue) return no('busy', 'You are already busy!');
    if (ab.costType === 'endu' && e.endu < ab.cost) return no('resource', 'You are too fatigued!');
    if (ab.req?.shield && !e.shield) return no('gear', 'You need a shield for that!');
    if (abId === 'stealth' && !e.stealthed && this.t - e.lastCombat < 5) return no('fighting', 'You can’t hide in the middle of a fight!');
    if (target && target !== e) {
      const known = probe?.target === target ? probe : undefined;
      if (this.hostile(e, target) && !(known?.seen ?? this.canSee(e, target))) return no('hidden', 'You can’t see your target!');
      if (!(known?.inView ?? this.los(e, target))) return no('sight', 'Your target is not in view!');
    }
    if (ab.costType === 'power' && e.maxPower > 0 && e.power < (ab.cost / 100) * e.maxPower) return no('resource', 'You don’t have enough power!');
    if (ab.target === 'enemy' || ab.target === 'enemyAoe') {
      if (!target || target.dead) return no('target', 'You need a target!');
      if (!this.hostile(e, target)) return no('target', 'You can’t attack that!');
      const range = ab.kind === 'style' ? e.weapon.ranged ? 3.6 : e.weapon.range : ab.range ?? 30;
      const d = dist(e, target) - target.radius - e.radius;
      if (d > range + 0.4) return no('range', 'Your target is too far away!');
      if (ab.kind === 'style' && e.weapon.ranged) return no('gear', 'You need a melee weapon for that!');
      if (abId === 'riposte' && e.cls === 'warden') {
        const mode = this.riposteMode(e);
        if (mode === 'guard') return no('state', 'You are already guarding.');
        if (mode === 'queued') return no('state', 'Your counter is already prepared.');
        if (mode === 'reuse') return no('cooldown', 'Guard is recovering. You can still Riposte after a parry.');
      }
      // don't spend a lullaby on someone it can't land on
      if (ab.target === 'enemy' && !ab.power && ab.effects?.length === 1 && ab.effects[0].type === 'mez') {
        if (this.has(target, 'mez')) return no('state', 'Your target is already mesmerized!');
        if (!this.canMez(target)) return no('state', (target.immune?.mez ?? 0) > this.t ? `Your target can’t be mesmerized for another ${Math.ceil(target.immune!.mez - this.t)} seconds!` : 'Your target cannot be mesmerized!');
      }
    }
    if (ab.target === 'ally' && target && target !== e) {
      if (!this.friendly(e, target)) return null; // falls back to self
      if (dist(e, target) > (ab.range ?? 30)) return no('range', 'Your target is too far away!');
    }
    return null;
  }

  useAbility(e: Entity, abId: string, targetId: number | null = e.target): string | null {
    const ab = ABILITIES[abId];
    // The player can press their next ability while casting: it waits and goes off as the cast ends.
    // Pressing the waiting one again takes it back. Computer heroes and monsters time their own casts.
    if (ab && ab.kind !== 'style' && e === this.player && e.cast && !e.dead && e.abilities.includes(abId)) {
      if (e.queuedCast === abId) {
        e.queuedCast = null;
        this.log(`You will not follow up with ${ab.name}.`, 'spell');
      } else {
        e.queuedCast = abId;
        this.log(`${ab.name} is ready to follow your ${ABILITIES[e.cast.ab].name}.`, 'spell');
      }
      return null;
    }
    let target = ab?.falloff ? e : this.get(targetId);
    if (ab && ab.target === 'ally' && (!target || !this.friendly(e, target))) target = e;
    const block = this.useBlock(e, abId, target);
    if (block) {
      this.plog(e, block.text, 'error');
      if (e === this.player) this.practice?.refused(block.kind);
      return block.text;
    }
    if (e === this.player) this.practice?.used();
    if (e.stealthed && !ab.keepsHidden && ab.kind !== 'style') this.unhide(e);
    if (target && target !== e && (ab.target === 'enemy' || ab.target === 'enemyAoe' || ab.target === 'ally')) {
      if (e !== this.player || Math.hypot(this.input.mx, this.input.mz) < 0.01) e.facing = angleTo(e, target);
    }
    if (ab.kind === 'style') {
      if (abId === 'riposte' && e.cls === 'warden') {
        const mode = this.riposteMode(e);
        if (mode === 'ready') {
          e.cds.guard = this.t + TIMED_GUARD.reuse;
          e.timedGuard = { phase: 'guard', until: this.t + TIMED_GUARD.duration };
          this.plog(e, 'You brace for a melee attack.', 'system');
          return null;
        }
        // A timely press earns the next scheduled swing, even on a slow halberd.
        // Allow one tick of rounding, never a banked counter for a later fight.
        if (mode === 'counter') e.timedGuard = { phase: 'queued', until: Math.max(this.t, e.swingAt) + 0.1 };
      } else if (e.timedGuard?.phase === 'queued') delete e.timedGuard;
      e.queuedStyle = abId;
      e.attacking = true;
      if (target) e.target = target.id;
      this.plog(e, `You prepare to perform ${ab.name}!`, 'spell');
      return null;
    }
    if (ab.kind === 'shot' || ab.kind === 'spell') {
      let focus = false;
      const fi = e.effects.findIndex((f) => f.type === 'focus');
      if (fi >= 0 && ab.kind === 'spell') { focus = true; e.effects.splice(fi, 1); }
      // Snapshot the personal rune once, alongside ordinary cast haste.
      const runeHaste = offensiveRune(ab.id) && this.inFocusRune(e) ? FOCUS_RUNE.haste : 0;
      let castTime = (ab.cast ?? 2) / (1 + this.buffSum(e, 'haste') + runeHaste);
      if (wearing(this, e, 'coal') && cooling(this, e, 'item:coal')) {
        castTime /= COAL_HASTE;
        delete e.cds['item:coal'];
      }
      e.cast = { ab: abId, start: this.t, end: this.t + castTime, target: target?.id ?? e.id, focus };
      this.events.push({ type: 'castStart', id: e.id, ab: abId });
      if (e === this.player) this.log(ab.kind === 'shot' ? `You prepare a ${ab.name}!` : `You begin casting a ${ab.name} spell!`, 'spell');
      if (target && this.hostile(e, target)) e.lastCombat = this.t;
      return null;
    }
    this.events.push({ type: 'ability', id: e.id, ab: abId, target: target?.id });
    this.resolve(e, ab, target);
    return null;
  }

  private finishCast(e: Entity) {
    const c = e.cast!;
    const ab = ABILITIES[c.ab];
    const target = this.get(c.target);
    if (ab.falloff && e !== this.player && wouldWake(this, e, ab.id, e)) {
      this.interrupt(e, 'You hold your attack.');
      return;
    }
    if (this.breaksRootOrder(e, ab, target)) {
      this.interrupt(e, 'Leaving the rooted target alone.');
      return;
    }
    e.cast = null;
    if (!target || target.dead) {
      this.plog(e, 'Your target is gone.', 'error');
      this.events.push({ type: 'castEnd', id: e.id, ab: ab.id, ok: false });
      if (this.asks.length) askCastEnded(this, e, ab.id, false);
      return;
    }
    const range = (ab.range ?? 30) + 6;
    if (target !== e && dist(e, target) > range) {
      this.plog(e, 'Your target is too far away!', 'error');
      this.events.push({ type: 'castEnd', id: e.id, ab: ab.id, ok: false });
      if (this.asks.length) askCastEnded(this, e, ab.id, false);
      return;
    }
    this.events.push({ type: 'castEnd', id: e.id, ab: ab.id, ok: true });
    this.resolve(e, ab, target);
    if (this.asks.length) askCastEnded(this, e, ab.id, true);
  }

  private pay(e: Entity, ab: AbilityDef) {
    if (ab.costType === 'endu') e.endu = Math.max(0, e.endu - ab.cost);
    else if (e.maxPower > 0) e.power = Math.max(0, e.power - (ab.cost / 100) * e.maxPower);
    if (ab.cd) e.cds[ab.id] = this.t + ab.cd;
  }

  /** A spell's damage or healing before its roll, which spellAmount makes anything from 90% to 110% of. Rolls nothing. */
  spellBase(e: Entity, ab: AbilityDef) {
    const [a, b] = ab.power!;
    const stat = (e.cls && CLASSES[e.cls].powerStat) || (ab.school === 'holy' ? 'pie' : 'int');
    const mastery = 1 + raValue(e.ras, ab.heal ? 'mastery_healing' : 'mastery_magery');
    const mul = (e.mob ? 0.85 * e.dmgMul * (1 + this.buffSum(e, 'dmg')) : this.statMul(e, stat)) * mastery;
    return (a + b * this.powerLevel(e, ab)) * mul;
  }

  private spellAmount(e: Entity, ab: AbilityDef) {
    return this.spellBase(e, ab) * this.rng.range(0.9, 1.1);
  }

  /**
   * What a direct heal from `e` would restore on `t` as things stand: the middle of its roll, with
   * what heal() adds for this caster and this target, rounded as heal() rounds. No crit, no roll,
   * and not yet capped by the health `t` is missing.
   */
  healEstimate(e: Entity, ab: AbilityDef, t: Entity) {
    let amount = this.spellBase(e, ab);
    if (wearing(this, e, 'sap') || wearing(this, t, 'sap')) amount *= SAP_MUL;
    if (e.kind === 'companion') amount *= traitHeal(this, e);
    return Math.round(amount);
  }

  private resolve(e: Entity, ab: AbilityDef, target: Entity | undefined) {
    // a boss's telegraph: its blow comes from the marked ground, not the cast
    if (e.boss && isMove(e.boss, ab.id)) return;
    if (ab.id === 'greyjaw_call' && target && this.hostile(e, target)) {
      let answered = 0;
      this.near(e.x, e.z, 40, wolf => {
        if (answered >= 2 || !wolf.greyjawPack || wolf.dead || wolf.target !== null ||
            (wolf.ai.mode !== 'idle' && wolf.ai.mode !== 'wander') || this.controlled(wolf)) return;
        wolf.target = target.id;
        wolf.ai.mode = 'combat';
        wolf.threat.set(target.id, 1);
        answered++;
      });
      return;
    }
    if (ab.id === 'pack_howl' && target && this.hostile(e, target)) {
      e.ai.mode = 'fetch';
      e.ai.restUntil = this.t + 8;
      return;
    }
    if (ab.id === 'raise_bones' && target && this.hostile(e, target)) {
      // a skeleton climbs out of the ground beside the piper, at its level and half its health
      if (bonesOf(this, e).length >= PIPER.max) return;
      const a = this.rng.range(0, Math.PI * 2);
      const m = this.makeMob(MOB_BY_ID.skeleton, e.level, e.x + Math.cos(a) * PIPER.reach, e.z + Math.sin(a) * PIPER.reach);
      Object.assign(m, { summoner: e.id, rose: true, noReward: true, respawn: undefined, dungeon: e.dungeon });
      m.hp = Math.round(m.maxHp * PIPER.hp);
      m.ai.mode = 'combat';
      m.target = target.id;
      m.threat.set(target.id, 1);
      this.add(m);
      if (this.player && dist(this.player, e) < 60) this.log(`The ${e.name} plays a skeleton up out of the ground!`, 'hit-in');
      return;
    }
    if (ab.id === 'champion_howl' && target && this.hostile(e, target)) {
      // every monster of its camp near enough comes
      let answered = 0;
      this.near(e.x, e.z, HOWL.reach, (o) => {
        if (o === e || o.kind !== 'mob' || o.dead || o.target !== null || o.mob?.id !== e.mob?.id ||
            (o.ai.mode !== 'idle' && o.ai.mode !== 'wander') || this.controlled(o)) return;
        o.target = target.id;
        o.ai.mode = 'combat';
        o.threat.set(target.id, 1);
        answered++;
      });
      if (this.player && dist(this.player, e) < 60) this.log(`The ${e.name} howls${answered ? `, and ${answered === 1 ? 'another answers' : `${answered} answer`}` : ''}!`, 'hit-in');
      return;
    }
    if (ab.id === 'band_call' && target && this.hostile(e, target)) {
      let answered = 0;
      this.near(e.x, e.z, vetReach(this, BAND_REACH, target), (o) => {
        if (answered >= BAND_ANSWER || o === e || o.kind !== 'mob' || o.dead || o.target !== null || !BAND.has(o.mob!.id) ||
            (o.ai.mode !== 'idle' && o.ai.mode !== 'wander') || this.controlled(o)) return;
        o.target = target.id;
        o.ai.mode = 'combat';
        o.threat.set(target.id, 1);
        answered++;
      });
      if (answered && this.player && dist(this.player, e) < 60) this.log(`${answered === 1 ? 'A brigand answers' : `${answered} brigands answer`} the chief's call!`, 'hit-in');
      return;
    }
    if (ab.id === 'forsworn_rally' && target && this.hostile(e, target)) {
      let answered = 0;
      this.near(e.x, e.z, vetReach(this, RALLY_REACH, target), (o) => {
        if (answered >= RALLY_ANSWER || o === e || o.kind !== 'mob' || o.dead || o.target !== null ||
            (o.ai.mode !== 'idle' && o.ai.mode !== 'wander') || this.controlled(o) || reachesAt(o.spawn.x, o.spawn.z) === null) return;
        o.target = target.id;
        o.ai.mode = 'combat';
        o.threat.set(target.id, 1);
        answered++;
      });
      if (answered && this.player && dist(this.player, e) < 60) this.log(`${answered === 1 ? 'An oathbreaker answers' : `${answered} of the forsworn answer`} ${e.name}'s call!`, 'hit-in');
      return;
    }
    if (ab.song) {
      if (e.song === ab.id) {
        this.stopSong(e);
        if (ab.cd) e.cds[ab.id] = this.t + ab.cd;
        return;
      }
      this.pay(e, ab);
      this.stopSong(e);
      e.song = ab.id;
      e.songAt = this.t;
      this.plog(e, `You strike up ${ab.name}.`, 'spell');
      this.sing(e);
      return;
    }
    this.pay(e, ab);
    const victims: Entity[] = [];
    const weights = ab.falloff ? new Map<Entity, number>() : undefined;
    let scale = 1;
    if (ab.target === 'enemy' && target) victims.push(target);
    if (ab.target === 'enemyAoe' && target) {
      this.near(target.x, target.z, ab.radius ?? 8, (o) => { if (this.hostile(e, o)) victims.push(o); });
      this.events.push({ type: 'aoe', x: target.x, z: target.z, r: ab.radius ?? 8, school: ab.school, id: e.id, ab: ab.id });
    }
    if (ab.target === 'pbaoe') {
      const r = ab.radius ?? 8, profile = ab.falloff;
      let total = 0;
      this.near(e.x, e.z, r, (o) => {
        if (!this.hostile(e, o)) return;
        if (profile && weights) {
          if (!this.blastReaches(e, o)) return;
          const weight = blastWeight(ab, dist(e, o));
          weights.set(o, weight);
          total += weight;
        }
        victims.push(o);
      });
      // Split the budget before rolling resists. A miss never boosts the next target.
      if (profile && total > profile.budget) scale = profile.budget / total;
      this.events.push({ type: 'aoe', x: e.x, z: e.z, r: ab.radius ?? 8, school: ab.school, id: e.id, ab: ab.id });
    }
    if (ab.target === 'self') {
      if (ab.id === 'focus' && e.cls === 'runecarver') {
        e.focusRune = { x: e.x, z: e.z, until: this.t + FOCUS_RUNE.duration };
      }
      for (const f of ab.effects ?? []) this.addEffect(e, e, f);
      if (e === this.player) this.log(`You use ${ab.name}.`, 'spell');
      return;
    }
    if (ab.target === 'ally' || ab.target === 'pbaoeAlly') {
      const allies: Entity[] = [];
      if (ab.target === 'ally') allies.push(target ?? e);
      else {
        this.near(e.x, e.z, ab.radius ?? 15, (o) => { if (o === e || this.friendly(e, o)) allies.push(o); });
        this.events.push({ type: 'aoe', x: e.x, z: e.z, r: ab.radius ?? 15, school: 'holy', id: e.id });
      }
      for (const t of allies) {
        if (ab.heal && ab.power) {
          const amt = this.spellAmount(e, ab);
          const hot = ab.effects?.find((f) => f.type === 'hot');
          if (hot) this.addEffect(t, e, hot, 0, amt, ab.id);
          else this.heal(t, e, amt, false, ab.id);
        }
        for (const f of ab.effects ?? []) if (f.type !== 'hot') this.addEffect(t, e, f);
      }
      if (e === this.player && !ab.heal) this.log(`You cast ${ab.name}.`, 'spell');
      return;
    }
    for (const v of victims) {
      if (!ab.keepsHidden) this.engage(e, v); // a Shadowstep doesn't alert its target
      let shot: Extract<GameEvent, { type: 'projectile' }> | null = null;
      if (!ab.falloff && ab.school !== 'melee' && ab.school !== 'ranged') shot = { type: 'projectile', from: e.id, to: v.id, school: ab.school, ab: ab.id, hit: true };
      else if (ab.school === 'ranged' && ab.target === 'enemy') shot = { type: 'projectile', from: e.id, to: v.id, school: 'arrow', ab: ab.id, hit: true };
      if (shot) this.events.push(shot);
      let amount = 0, secondary = 0, crit = false;
      if (ab.power) {
        const res = this.defenseRoll(e, v, 'spell');
        if (shot) shot.hit = res === 'hit';
        if (res !== 'hit') {
          this.reportAvoid(e, v, res);
          continue;
        }
        let power = this.spellAmount(e, ab) * (weights?.get(v) ?? 1) * scale;
        // Resolve per landed direct hit. A resisted neighbour keeps its own embers.
        if (e.cls === 'wizard') {
          if (ab.id === 'fire_bolt' || ab.id === 'immolate') {
            const count = Math.min(EMBERS.max, (this.embers(e, v)?.count ?? 0) + 1);
            (e.embers ??= new Map()).set(v.id, { count, until: this.t + EMBERS.duration });
          } else if (ab.id === 'flame_ring' || ab.id === 'meteor') {
            power *= 1 + (this.embers(e, v)?.count ?? 0) * EMBERS.bonus;
            e.embers?.delete(v.id);
          }
        } else if (e.cls === 'mistweaver' && shot && this.hostile(e, v)) {
          // One hit, including a possible critical. Only the original projectile carries the flash.
          if (ab.id === 'void_bolt' || ab.id === 'entropy') {
            (e.distortions ??= new Map()).set(v.id, { until: this.t + DISTORTION.duration });
            shot.distortion = 'mark';
          } else if ((ab.id === 'light_bolt' || ab.id === 'radiant_lance') && this.distortion(e, v)) {
            e.distortions!.delete(v.id);
            power *= 1 + DISTORTION.bonus;
            shot.distortion = 'collapse';
          }
        }
        ({ amount, crit, secondary } = this.mitigate(e, v, power * (1 - raValue(v.ras, 'avoid_magic')), 0.06, false));
      } else if (ab.bonus !== undefined) {
        const ranged = ab.school === 'ranged';
        const res = this.defenseRoll(e, v, ranged ? 'ranged' : 'melee');
        if (shot) shot.hit = res === 'hit';
        if (res !== 'hit') {
          this.reportAvoid(e, v, res, ab.school === 'melee');
          continue;
        }
        const base = e.weapon.dps * e.weapon.speed * this.statMul(e, ranged ? 'dex' : 'str') * this.weaponSpec(e, ranged);
        ({ amount, crit, secondary } = this.mitigate(e, v, base * (1 + ab.bonus) * this.rng.range(0.9, 1.1), 0.1, !ab.pierce, ab.school === 'melee' ? ab.id : undefined));
      }
      if (amount > 0) {
        if (e === this.player) this.log(`You hit ${nm(v)} with ${ab.name} for ${amount} damage!${crit ? ' (Critical hit!)' : ''}`, 'hit-out');
        else if (v === this.player) this.log(`${capNm(e)} hits you with ${ab.name} for ${amount} damage!`, 'hit-in');
        this.damage(v, e, amount, ab.school, crit, 'hit');
        if (ab.drain && !e.dead) this.heal(e, e, amount * ab.drain);
        if (ab.bonus !== undefined) this.weaponHit(e, v, secondary, ab.school === 'melee');
        if (ab.bonus !== undefined && ab.school === 'melee') this.thorns(v, e, secondary);
      }
      for (const f of ab.effects ?? []) if (!v.dead) this.addEffect(v, e, f, secondary, 0, ab.id);
    }
  }

  // ---------- death and rewards ----------

  kill(d: Entity, a: Entity) {
    // a practice target never falls: it is made whole, and nobody is paid for it
    if (d.dummy) {
      d.hp = d.maxHp;
      return;
    }
    d.hp = 0;
    d.dead = true;
    if (d === this.player || d.id === this.vent?.boss) this.vent = null;
    if (this.hazards.length) this.hazards = this.hazards.filter((h) => h.boss !== d.id || h.keep !== undefined);
    d.deadAt = this.t;
    d.charge = undefined;
    if (d.cast && ABILITIES[d.cast.ab].falloff) this.interrupt(d, 'Your spell fades.');
    d.cast = null;
    d.queuedCast = null;
    d.attacking = false;
    d.song = null;
    delete d.reinforcedSong;
    delete d.breathRun;
    delete d.focusRune;
    if (d.cls === 'warden') {
      delete d.timedGuard;
      d.lastDefense = null;
      d.queuedStyle = null;
    }
    delete d.embers;
    delete d.distortions;
    d.effects = [];
    this.events.push({ type: 'death', id: d.id });
    if (this.player) {
      const party = this.partyIds();
      this.fightLog.died(d, [...d.dmgBy.keys()].some((id) => party.has(id)));
    }
    for (const o of this.list) {
      o.embers?.delete(d.id);
      o.distortions?.delete(d.id);
      if (o.target === d.id && o !== this.player) { o.target = null; o.attacking = false; }
    }
    const p = this.player;
    if (d === p) {
      this.char!.deaths++;
      this.log(`You have been slain by ${nm(a)}!`, 'death');
      this.war.playerSlain(d, a);
      if (a.kind === 'mob' && this.char!.level > 1) {
        const loss = Math.round(xpToNext(this.char!.level) * 0.03);
        this.char!.xp = Math.max(0, this.char!.xp - loss);
        this.log(`You lose ${loss} experience points.`, 'xp');
      }
      return;
    }
    // the Regent's Tithe: each kill gives back a share of health and power
    if (a === p && !a.dead && wearing(this, a, 'tithe')) {
      a.hp = Math.min(a.maxHp, a.hp + a.maxHp * TITHE);
      a.power = Math.min(a.maxPower, a.power + a.maxPower * TITHE);
    }
    if (p && a === p) this.log(`You kill ${nm(d)}!`, 'death');
    else if (p && dist(p, d) < 60 && d.kind !== 'mob' && d.kind !== 'engine' && d.realm !== -1) {
      this.log(`${capNm(d)} has been killed by ${nm(a)}.`, 'death');
    }
    if (d.kind === 'companion') companionFell(this, d);
    if (d.rank === 'boss') bossFell(this, d);
    if (d.kind === 'door') this.war.breached(d);
    if (d.engine === 'wagon') wagonBurned(this, d);
    else if (d.kind === 'engine' && p) ramBroken(this, d, [...this.partyIds()].reduce((n, id) => n + (d.dmgBy.get(id) ?? 0), 0));
    if (d.kind === 'lord') this.war.lordSlain(d, a);
    else if (d.kind === 'guard' && d.realm !== -1) this.war.crownSlain(d, a);
    if (d.kind === 'soldier') this.war.soldierSlain(d);
    if (d.mob?.explodes) this.burst(d);
    if (d.mob?.rises && !d.rose) this.rising.push({ id: d.id, at: this.t + 3 });
    if (d.restless && !d.rose && this.challenge === 'restless') this.restlessGrave(d);
    if (d.spiteful && !d.rose && this.challenge === 'spite') this.spiteGround(d);
    if (d.expedition != null) expeditionMemberFell(this, d);
    if (d.mob?.splits && !d.shard) this.split(d);
    if (d.briar != null) cutFree(this, d);
    if (d.image != null && p && dist(p, d) < 60) this.log('The image shatters like ice!', 'system');
    if (d.worldBoss != null || d.isleBoss) bossSlain(this, d);
    if (d.worldBoss != null) worldBossFell(this, d);
    else if (d.isleBoss) isleBossFell(this);
    else if (d.rank === 'boss' && p) this.log(`${d.name} is defeated!`, 'realm');
    this.dropBones(d);
    if (p && !p.dead && !d.rose && !d.noReward) this.reward(d, a);
  }

  /** A rime shardling breaks into two half-sized shards, which take up its fight and its enemies. */
  private split(d: Entity) {
    for (const side of [-1, 1]) {
      const a = d.facing + side * Math.PI / 2;
      const m = this.makeMob(d.mob!, d.level, d.x + Math.cos(a) * 1.2, d.z + Math.sin(a) * 1.2);
      Object.assign(m, { shard: true, respawn: undefined, dungeon: d.dungeon, facing: d.facing });
      m.scale = d.scale * SPLIT.scale;
      m.radius = 0.5 * m.scale + 0.1;
      m.maxHp = m.hp = Math.max(1, Math.round(d.maxHp * SPLIT.hp));
      m.dmgMul = d.dmgMul * SPLIT.dmg;
      // the tank that held the whole holds the pieces
      m.threat = new Map(d.threat);
      const foe = [...d.threat.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => this.get(id)).find((o) => o && !o.dead);
      if (foe) { m.target = foe.id; m.ai.mode = 'combat'; }
      this.add(m);
      if (side === 1) watched(this, m, 'splits');
    }
    if (this.player && dist(this.player, d) < 60) this.log(`The ${d.name} breaks in two!`, 'hit-in');
  }

  /** A piper's skeletons fall with it. */
  private dropBones(piper: Entity) {
    const bones = bonesOf(this, piper);
    if (!bones.length) return;
    for (const b of bones) this.kill(b, piper);
    if (this.player && dist(this.player, piper) < 60) this.log(`With the ${piper.name} gone, ${bones.length === 1 ? 'its skeleton falls' : 'its skeletons fall'} apart.`, 'system');
  }

  /** Wisps and the like burst when they die, hurting everything hostile near them. */
  private burst(d: Entity) {
    const amount = Math.round(mobDpsOf(d.level) * 2.5 * d.dmgMul);
    this.events.push({ type: 'aoe', x: d.x, z: d.z, r: 6, school: 'energy', id: d.id });
    if (this.player && dist(this.player, d) < 40) this.log(`${capNm(d)} bursts in a flash of light!`, 'hit-in');
    watched(this, d, 'explodes');
    // (hostile() says no to the dead, so check by hand)
    this.near(d.x, d.z, 6, (o) => { if (!o.dead && !inert(o) && o.kind !== 'npc' && !o.invulnerable && o.realm !== d.realm && this.los(d, o)) this.damage(o, d, amount, 'energy', false, 'hit'); });
  }

  /** Skeletons pull themselves back together, once. */
  private raiseTheDead() {
    for (const r of this.rising.slice()) {
      if (this.t < r.at) continue;
      this.rising.splice(this.rising.indexOf(r), 1);
      const d = this.get(r.id);
      if (!d || !d.dead || !d.mob) continue;
      const m = this.raise(d);
      if (this.player && dist(this.player, m) < 50) this.log(`The ${m.name} pulls itself back together!`, 'system');
      watched(this, m, 'rises');
      const foe = this.player && !this.player.dead && dist(this.player, m) < 30 ? this.player : null;
      if (foe) { m.ai.mode = 'combat'; m.target = foe.id; m.threat.set(foe.id, 1); }
    }
  }

  /** A restless monster has fallen: its grave heaves, and the party has a few seconds to hold it shut. */
  private restlessGrave(d: Entity) {
    this.mark(d, 'restless_grave', { kind: 'circle', x: d.x, z: d.z, r: RESTLESS.r }, RESTLESS.warn, { dmg: 0, school: 'grave', rule: 'restless', who: d.id });
    if (this.player && dist(this.player, d) < 50) this.log(`${capNm(d)}’s grave heaves. Stand on it to hold it shut!`, 'system');
  }

  /**
   * A spiteful monster has fallen: the ground where it lies is marked, then hurts the party three
   * times. Never where it would shut the way (heroic.ts), and never more than a few patches at once.
   */
  private spiteGround(d: Entity) {
    const dg = dungeonAt(d.x, d.z);
    const near = this.player && dist(this.player, d) < 50;
    if (this.hazards.filter((h) => h.spite).length >= SPITE.most || (dg && !spiteFits(dg, d.x, d.z))) {
      if (near) this.log(`${capNm(d)}’s spite finds no ground to take.`, 'system');
      return;
    }
    const school = (dg && SPITE_SCHOOL[dg.id]) ?? 'void';
    this.mark(d, 'spite_ground', { kind: 'circle', x: d.x, z: d.z, r: SPITE.r }, SPITE.warn, { dmg: SPITE.dmg, school, burn: { dur: SPITE.pulses - 0.5, dps: SPITE.dmg }, spite: true });
    if (near) this.log(`${capNm(d)} curses the ground where it falls. Get out of it!`, 'system');
  }

  /** One pulse of spiteful ground: each of the party standing in it is hurt, once however many overlap. */
  private spitePulse(h: Hazard, corpse: Entity, first: boolean) {
    if (this.spiteHit.t !== this.t) this.spiteHit = { t: this.t, ids: new Set() };
    for (const o of this.caught(h, corpse)) {
      if (this.spiteHit.ids.has(o.id)) continue;
      this.spiteHit.ids.add(o.id);
      if (first && o === this.player) this.log('The spiteful ground bites at you!', 'hit-in');
      this.damage(o, corpse, Math.max(1, Math.round(o.maxHp * h.dmg)), h.school, false, 'hit');
    }
  }

  /**
   * Whoever of the party has held a restless grave for the whole second, or null. A step off,
   * or a fall, starts the second again; one of the party taking over from another doesn't.
   */
  private graveKeeper(h: Hazard): Entity | null {
    const on = this.caught(h, this.get(h.boss)!)[0];
    if (!on) { delete h.heldSince; return null; }
    h.heldSince ??= this.t;
    return this.t - h.heldSince >= RESTLESS.hold - 1e-6 ? on : null;
  }

  /** A restless grave no one held: what lay in it climbs out, weaker, and worth nothing. */
  private restlessRise(d: Entity) {
    if (!d.dead || !d.mob) return;
    const name = d.name;
    const m = this.raise(d);
    m.hp = Math.max(1, Math.round(m.maxHp * RESTLESS.hp));
    m.noReward = true;
    m.name = `risen ${m.name}`;
    const p = this.player;
    if (p && dist(p, m) < 50) this.log(`The ${name} claws its way out of its grave!`, 'hit-in');
    // it goes for whoever of the party is nearest
    let foe: Entity | undefined, best = 30;
    for (const id of this.partyIds()) {
      const o = this.get(id);
      if (o && !o.dead && dist(o, m) < best) { best = dist(o, m); foe = o; }
    }
    if (foe) { m.ai.mode = 'combat'; m.target = foe.id; m.threat.set(foe.id, 1); }
  }

  /** A dead monster gets up again, at half health, where it fell. It stays down the next time. */
  raise(d: Entity): Entity {
    const m = this.makeMob(d.mob!, d.level, d.x, d.z, undefined, { rank: d.rank === 'elite' ? 'elite' : undefined });
    m.rose = true;
    m.hp = Math.round(m.maxHp * 0.5);
    m.dungeon = d.dungeon;
    m.respawn = undefined;
    m.facing = d.facing;
    this.remove(d);
    if (d.respawn != null) this.war.scheduleRespawn(d);
    this.add(m);
    return m;
  }

  /** A boss marks the ground: it fills for `warn` seconds, then the blow lands on whoever is still in it. */
  mark(boss: Entity, ab: string, shape: HazardShape, warn: number, blow: Pick<Hazard, 'dmg' | 'school' | 'effect' | 'burn' | 'follow' | 'rule' | 'who' | 'cast' | 'keep' | 'spite'>): Hazard {
    const h: Hazard = { id: ++this.hazardSeq, boss: boss.id, ab, shape, stage: 'warning', start: this.t, until: this.t + warn, y: boss.y, ...blow };
    this.hazards.push(h);
    return h;
  }

  /** Who a hazard would catch now: its maker's enemies standing in it. */
  caught(h: Hazard, boss: Entity): Entity[] {
    const out: Entity[] = [];
    for (const o of this.list) {
      if (this.harms(h, o, boss) && inside(h.shape, o, o.radius * 0.5)) out.push(o);
    }
    return out;
  }

  /**
   * Whether a hazard would hurt `o`: an enemy of its maker's, or of whoever holds the keep it was
   * poured from. With no maker to ask (it has gone), it hurts everyone.
   */
  harms(h: Hazard, o: Entity, maker = this.get(h.boss)): boolean {
    if (o.dead || inert(o)) return false;
    // a restless grave is held by the living of the party, and by no one else
    if (h.rule === 'restless') return this.partyIds().has(o.id);
    // spiteful ground: the party on its own level (not the floor below a ledge)
    if (h.spite) return this.partyIds().has(o.id) && Math.abs(o.y - h.y) < LEDGE;
    if (h.keep !== undefined) {
      const owner = this.keeps[h.keep]?.owner;
      return o.realm !== owner && o.realm !== -1 && o.kind !== 'npc' && !o.invulnerable;
    }
    return !maker || this.hostile(maker, o);
  }

  /** Who a hazard's blows come from: its maker, or for a keep's, the keep's gate once its maker has fallen. */
  private hazardSource(h: Hazard): Entity | undefined {
    const maker = this.get(h.boss);
    // a restless grave's maker is the corpse in it
    if (h.rule === 'restless' || h.spite) return maker?.dead ? maker : undefined;
    if (h.keep === undefined) return maker && !maker.dead && maker.ai.mode !== 'return' ? maker : undefined;
    return maker && !maker.dead ? maker : this.get(this.keeps[h.keep]?.doorId);
  }

  private advanceHazards() {
    for (const h of this.hazards.slice()) {
      const boss = this.hazardSource(h);
      const drop = () => this.hazards.splice(this.hazards.indexOf(h), 1);
      if (!boss) { drop(); continue; }
      if (h.stage === 'warning') {
        // a charge's lane tracks its prey, then holds still for the last moment
        const prey = h.follow && this.t < h.follow.until ? this.get(h.follow.id) : undefined;
        if (prey && !prey.dead && h.shape.kind === 'line') {
          Object.assign(h.shape, { x: boss.x, z: boss.z, dir: angleTo(boss, prey), len: Math.min(24, Math.max(6, dist(boss, prey) + 3)) });
        } else if (prey && !prey.dead && h.shape.kind === 'circle') Object.assign(h.shape, { x: prey.x, z: prey.z });
        // a restless grave held for a whole second is shut, even on its very last tick
        const keeper = h.rule === 'restless' ? this.graveKeeper(h) : null;
        if (keeper) {
          if (keeper === this.player) this.log('You stamp the grave shut.', 'system');
          else if (this.player && dist(this.player, keeper) < 50) this.log(`${capNm(keeper)} holds the grave shut.`, 'system');
          Object.assign(h, { stage: 'struck', start: this.t, until: this.t + 0.6 });
          continue;
        }
        if (this.t < h.until) continue;
        this.strike(h, boss);
        if (h.burn) Object.assign(h, { stage: 'burning', start: this.t, until: this.t + h.burn.dur, tickAt: this.t + 1 });
        else Object.assign(h, { stage: 'struck', start: this.t, until: this.t + 0.6 });
      } else if (this.t >= h.until) drop();
      else if (h.stage === 'burning' && this.t >= h.tickAt!) {
        h.tickAt! += 1;
        if (h.spite) this.spitePulse(h, boss, false);
        else for (const o of this.caught(h, boss)) this.damage(o, boss, Math.max(1, Math.round(o.maxHp * h.burn!.dps)), h.school, false, 'hit');
      }
    }
  }

  private strike(h: Hazard, boss: Entity) {
    if (h.rule === 'restless') { this.restlessRise(boss); return; }
    if (h.spite) { this.spitePulse(h, boss, true); return; }
    if (h.rule) { settle(this, h, boss); return; }
    const victims = this.caught(h, boss);
    // the hound, or the Ashwalker, runs down its lane to the far end, or as far as the room or the shore lets it
    if (CHARGING.has(h.ab) && h.shape.kind === 'line') {
      const s = h.shape, dg = dungeonAt(boss.x, boss.z);
      let go = 0;
      for (let d = 0.5; d <= s.len; d += 0.5) {
        const x = s.x + Math.cos(s.dir) * d, z = s.z + Math.sin(s.dir) * d;
        if (dg && !walkable(dg, x, z, boss.radius)) break;
        if (boss.isleBoss && !isleBossMayStand(this, x, z)) break;
        go = d;
      }
      this.moveBy(boss, Math.cos(s.dir) * go - (boss.x - s.x), Math.sin(s.dir) * go - (boss.z - s.z));
      boss.facing = s.dir;
    }
    const name = ABILITIES[h.ab]?.name ?? h.ab;
    for (const o of victims) {
      if (o === this.player) this.log(h.keep !== undefined ? 'Boiling oil pours over you!' : `${capNm(boss)}'s ${name} catches you!`, 'hit-in');
      const amount = Math.max(1, Math.round(o.maxHp * h.dmg));
      this.damage(o, boss, amount, h.school, false, 'hit');
      if (h.effect && !o.dead) this.addEffect(o, boss, h.effect, amount, 0, h.ab);
    }
  }

  private advanceVent() {
    const vent = this.vent;
    if (!vent || this.t < vent.until) return;
    if (vent.stage === 'cooling') { this.vent = null; return; }
    const boss = this.get(vent.boss);
    if (!boss || boss.dead) { this.vent = null; return; }
    vent.stage = 'cooling';
    vent.until = this.t + VENT_COOLING;
    this.say(boss, 'My furnace must cool!');
    for (const target of this.list) {
      if (this.hostile(boss, target) && onVent(vent.side, target)) {
        this.damage(target, boss, Math.round(target.maxHp * 0.35), 'fire', false, 'hit');
      }
    }
  }

  /** Bits 8–9 queue the west and east vents. Bits 10–11 record warnings already shown. */
  private startVent(e: Entity) {
    if (this.vent || !this.player || this.player.dead || this.instance !== UNDERDEEP.id) return;
    for (const side of [0, 1] as const) {
      const used = 1 << (10 + side);
      if (!(e.phase! & (1 << (8 + side))) || (e.phase! & used)) continue;
      e.phase! |= used;
      this.vent = { boss: e.id, side, stage: 'warning', until: this.t + VENT_WARNING };
      e.attacking = false;
      this.interrupt(e, 'The Regent opens the furnace.');
      this.say(e, side === 0 ? 'Burn, western hearth!' : 'Burn, eastern hearth!');
      return;
    }
  }

  /** Mini-bosses and bosses call adds and enrage at set shares of their health; so do some field monsters. */
  bossTick(e: Entity) {
    const frac = e.hp / e.maxHp;
    const b = e.boss ? BOSSES[e.boss] : undefined;
    if (e.boss === 'forge_regent') this.startVent(e);
    if (movesOf(e.boss).length) bossMoves(this, e);
    if (e.boss === 'barrow_king') graves(this, e);
    if (e.boss === 'pale_seer') mirrors(this, e);
    if (b?.summons) {
      b.summons.forEach((s, i) => {
        if (frac > s.at || (e.phase! & (1 << i))) return;
        e.phase! |= 1 << i;
        this.say(e, s.say);
        for (let k = 0; k < s.n; k++) {
          const a = (k / s.n) * Math.PI * 2;
          let x = e.x + Math.cos(a) * 5, z = e.z + Math.sin(a) * 5;
          const dg = dungeonAt(e.x, e.z);
          if (dg && !walkable(dg, x, z, 0.8)) { x = e.x; z = e.z; }
          const m = this.makeMob(MOB_BY_ID[s.mob], Math.max(1, e.level - 3), x, z);
          m.dungeon = e.dungeon;
          m.rose = true; // summoned dead stay down
          m.ai.mode = 'combat';
          m.target = e.target;
          if (e.target != null) m.threat.set(e.target, 1);
          this.add(m);
        }
        watched(this, e, 'summons');
      });
    }
    const at = b && this.heroic && e.dungeon ? HEROIC_ENRAGE : b?.enrageAt ?? (e.mob?.enrage ? 0.3 : 0);
    if (!e.enraged && frac < at) {
      e.enraged = true;
      this.events.push({ type: 'shout', id: e.id, kind: 'enrage' });
      e.dmgMul *= 1.5;
      e.speed *= 1.2;
      if (this.player && dist(this.player, e) < 60) this.log(`${capNm(e)} flies into a rage!`, 'hit-in');
      this.events.push({ type: 'buff', id: e.id, name: 'Enraged' });
    }
  }

  // ---------- a charger's rush ----------

  /**
   * Runs a charger's charge for this tick: starts one when it is due, then backs off, paws, aims,
   * rushes and stands winded. True while the charge has the monster, so it neither swings nor
   * follows its threat list: a hireling pulling aggro mid-charge does not turn it.
   */
  chargeTick(e: Entity, t: Entity, dt: number): boolean {
    let c = e.charge;
    if (!c) {
      if (!e.charger) return false;
      e.cds.charge ??= this.t + CHARGE.first;
      if (this.t < e.cds.charge || dist(e, t) > CHARGE.max - CHARGE.overshoot || !this.los(e, t)) return false;
      const close = dist(e, t) < CHARGE.backoff;
      c = e.charge = { stage: 'backoff', until: this.t + CHARGE.backoffTime, target: t.id, dir: angleTo(e, t), left: 0, hit: [] };
      e.attacking = false;
      e.queuedStyle = null;
      if (!close) this.chargeStage(e, c, 'windup');
    }
    const tgt = this.get(c.target);
    if ((c.stage === 'backoff' || c.stage === 'windup' || c.stage === 'aim') && (!tgt || tgt.dead || !this.hostile(e, tgt))) {
      this.endCharge(e);
      return false;
    }
    e.attacking = false;
    switch (c.stage) {
      case 'backoff': {
        const away = angleTo(tgt!, e);
        this.moveToward(e, e.x + Math.cos(away) * 4, e.z + Math.sin(away) * 4, dt, 0, 0.8);
        if (dist(e, tgt!) >= CHARGE.backoff || this.t >= c.until) this.chargeStage(e, c, 'windup');
        return true;
      }
      case 'windup':
        e.facing = angleTo(e, tgt!);
        if (this.t >= c.until) {
          c.dir = e.facing;
          c.left = Math.min(CHARGE.max, dist(e, tgt!) + CHARGE.overshoot);
          this.chargeStage(e, c, 'aim');
        }
        return true;
      case 'aim':
        e.facing = c.dir;
        if (this.t >= c.until) this.chargeStage(e, c, 'rush');
        return true;
      case 'rush':
        this.rush(e, c, dt);
        return true;
      case 'winded':
        e.facing = c.dir;
        if (this.t < c.until) return true;
        this.endCharge(e);
        // it gathers itself before the first swing
        e.swingAt = Math.max(e.swingAt, this.t + e.weapon.speed / 2);
        return false;
    }
  }

  private chargeStage(e: Entity, c: Charge, stage: 'windup' | 'aim' | 'rush' | 'winded') {
    c.stage = stage;
    c.until = this.t + (stage === 'windup' ? CHARGE.windup : stage === 'aim' ? CHARGE.aim : stage === 'winded' ? CHARGE.winded : 0);
    this.events.push({ type: 'charge', id: e.id, stage });
    const p = this.player;
    if (!p || dist(p, e) > 40) return;
    const biped = e.mob?.shape === 'humanoid';
    if (stage === 'windup') this.log(`${capNm(e)} ${biped ? 'stamps the ground' : 'paws the ground'}!`, 'hit-in');
    else if (stage === 'aim' && c.target === p.id) this.log(`${capNm(e)} ${biped ? 'drops a shoulder' : 'lowers its head'} at you. Step aside!`, 'hit-in');
    else if (stage === 'winded') {
      if (c.target === p.id && !c.hit.includes(p.id) && !p.dead) this.log(`You sidestep ${nm(e)}'s charge!`, 'miss');
      this.log(`${capNm(e)} skids to a halt, winded.`, 'system');
    }
  }

  /** One tick of the rush: straight along the locked bearing, goring each enemy in its path once. */
  private rush(e: Entity, c: Charge, dt: number) {
    const step = Math.min(c.left, CHARGE.speed * dt);
    const cos = Math.cos(c.dir), sin = Math.sin(c.dir);
    e.facing = c.dir;
    // a root or a stun stops it; so does a wall or a slope too steep to run up
    const rise = this.geo.height(e.x + cos * step, e.z + sin * step) - this.geo.height(e.x, e.z);
    if (this.speedOf(e) <= 0 || rise > step * 1.25) {
      this.chargeStage(e, c, 'winded');
      return;
    }
    const x0 = e.x, z0 = e.z;
    this.moveBy(e, cos * step, sin * step);
    const ran = (e.x - x0) * cos + (e.z - z0) * sin;
    this.near((x0 + e.x) / 2, (z0 + e.z) / 2, step / 2 + 4, (o) => {
      if (o === e || o.dead || o.invulnerable || c.hit.includes(o.id) || !this.hostile(e, o)) return;
      if (segDist(o.x, o.z, x0, z0, e.x, e.z) <= o.radius + e.radius + 0.2) this.gore(e, o, c);
    });
    c.left -= step;
    if (c.left <= 0.01 || ran < step * 0.5) this.chargeStage(e, c, 'winded');
  }

  private gore(e: Entity, v: Entity, c: Charge) {
    c.hit.push(v.id);
    const raw = e.weapon.dps * e.weapon.speed * this.statMul(e, 'str') * CHARGE.damage * this.rng.range(0.9, 1.1);
    const { amount, crit } = this.mitigate(e, v, raw, 0.05, true);
    this.engage(e, v);
    if (v === this.player) this.log(`${capNm(e)} gores you for ${amount} damage!${crit ? ' (Critical hit!)' : ''}`, 'hit-in');
    this.damage(v, e, amount, 'melee', crit, 'hit');
  }

  /** The charge is over or cut short: the next one waits its full turn. */
  endCharge(e: Entity) {
    e.charge = undefined;
    e.cds.charge = this.t + CHARGE.cooldown;
  }

  /** A monster speaks: bosses taunt the group. */
  say(e: Entity, text: string) {
    this.events.push({ type: 'shout', id: e.id, kind: 'say' });
    if (this.player && dist(this.player, e) < 80) this.log(`${e.name} says, “${text}”`, 'say');
  }

  private reward(d: Entity, killer: Entity) {
    const p = this.player!;
    const ch = this.char!;
    let total = 0;
    for (const v of d.dmgBy.values()) total += v;
    // the party's damage counts as yours
    const party = this.partyIds();
    let mine = 0;
    for (const id of party) mine += d.dmgBy.get(id) ?? 0;
    const share = total > 0 ? mine / total : 0;
    const con = conColor(p.level, d.level);
    if (d.worldBoss != null || d.isleBoss) {
      // a world boss takes the realm: a twentieth of the blows is a part in it
      if (share >= WORLD_BOSS.share) {
        this.worldBossReward(d, con);
        giantRemembered(this, d);
      }
      return;
    }
    if (d.kind === 'mob') {
      if (share < 0.5 && !party.has(killer.id)) return;
      ch.kills++;
      slain(this, d);
      const rankMul = d.rank === 'boss' ? 8 : d.rank === 'mini' ? 4 : d.rank === 'elite' ? 2 : d.named ? 3 : d.affix ? CHAMP_XP : 1;
      const xp = Math.round(mobXp(d.level) * CON_XP[con] * rankMul * GROUP_XP[Math.min(3, ch.party.length)] * (ch.veteran ? VET_XP : 1) * splitShare(d) * (d.night ? NIGHT_XP : 1));
      // at the cap, what would have been experience is paid in realm points
      if (xp > 0 && ch.level >= MAX_LEVEL) this.gainRp(Math.max(1, Math.round(xp * CAP_XP_RP * (heroPerk(this, 'hunters') ? HUNTERS_RP : 1))));
      else if (xp > 0) this.gainXp(xp, con === 'grey' ? '' : ` (${con})`);
      this.loot(d, con);
      if (d.rank === 'boss') {
        this.nameCompany(d);
        bossRemembered(this, d);
      }
      bountyKill(this, d);
      const task = ch.task;
      if (task?.kind === 'cull' && d.mob?.id === task.mob && task.have < task.need) {
        task.have++;
        this.log(`Task: ${task.mobName} ${task.have}/${task.need}`, 'system');
        if (task.have >= task.need) {
          this.log('Your task is done. Return to the Taskmaster for your reward.', 'system');
          this.taskMet();
        }
      }
      return;
    }
    if (d.realm === -1 || d.realm === ch.realm || inert(d)) return;
    // realm enemy: points to anyone who helped, a little to anyone nearby
    let part = share;
    if (part === 0 && killer.realm === ch.realm && dist(p, d) < 70) part = 0.2;
    if (part === 0) return;
    const rpBase = (30 + d.level * 7) * (d.kind === 'lord' ? 6 : d.kind === 'guard' ? 1.2 : 1);
    const rp = Math.max(1, Math.round(rpBase * Math.max(0.2, Math.min(1, part * 1.6)) * (con === 'grey' ? 0.2 : 1) * (heroPerk(this, 'hunters') ? HUNTERS_RP : 1)));
    this.gainRp(rp);
    if (share > 0) ch.realmKills++;
    const xp = Math.round(mobXp(d.level) * CON_XP[con] * 1.2 * Math.max(0.25, Math.min(1, part * 1.6)));
    if (xp > 0) this.gainXp(xp, '');
    if (share > 0.2) {
      const copper = Math.round(d.level * 15 * this.rng.range(0.6, 1.4));
      ch.copper += copper;
    }
  }

  /** A world boss's reward: an Artifact and a Superior piece, its copper, and realm points at the cap or a boss's experience below it. */
  private worldBossReward(d: Entity, con: ConColor) {
    const ch = this.char!;
    ch.kills++;
    bossCredit(this, d);
    slain(this, d);
    if (ch.level >= MAX_LEVEL) this.gainRp(Math.round(WORLD_BOSS.rp * (heroPerk(this, 'hunters') ? HUNTERS_RP : 1)));
    else this.gainXp(Math.round(mobXp(d.level) * CON_XP[con] * 8 * GROUP_XP[Math.min(3, ch.party.length)] * (ch.veteran ? VET_XP : 1)), ` (${con})`);
    const copper = Math.round((d.level * 9 + this.rng.range(0, d.level * 8)) * 12 * (ch.veteran ? VET_COPPER : 1));
    ch.copper += copper;
    this.log(`You pick up ${moneyText(copper)}.`, 'loot');
    const short = d.name.replace(/ the .*$/, '');
    const art = makeItem(this.rng, ch.cls, WORLD_BOSS.itemLevel, { rarity: 3 });
    art.name = `${short}’s ${art.name}`;
    const from = dropOrigin(this, d);
    this.giveItem(art, from);
    this.giveItem(makeItem(this.rng, ch.cls, WORLD_BOSS.itemLevel, { rarity: 2 }), from);
  }

  gainRp(rp: number) {
    const ch = this.char!;
    const before = realmRank(ch.rp), lvBefore = realmLevel(ch.rp).index;
    ch.rp += rp;
    this.log(`You get ${rp} realm points!`, 'realm');
    const after = realmRank(ch.rp);
    if (after > before) {
      this.applyDerived(this.player!);
      this.log(`You have reached realm rank ${after + 1}: ${RANK_TITLES[ch.realm][after]}!`, 'realm');
      this.events.push({ type: 'levelup', level: -1 });
    }
    if (realmLevel(ch.rp).index > lvBefore) {
      // a new rank says so above; a level within one gets its own line
      if (after === before) this.log(`You reach realm level ${realmLevelText(ch.rp)}: a realm ability point to spend (L).`, 'realm');
      this.events.push({ type: 'realmUp', rank: after > before });
    }
  }

  gainXp(xp: number, note: string) {
    const ch = this.char!;
    if (ch.level >= MAX_LEVEL) return;
    ch.xp += xp;
    this.log(`You get ${xp} experience points.${note}`, 'xp');
    while (ch.level < MAX_LEVEL && ch.xp >= xpToNext(ch.level)) {
      ch.xp -= xpToNext(ch.level);
      ch.level++;
      this.levelUp();
    }
    if (ch.level >= MAX_LEVEL) ch.xp = 0;
  }

  private levelUp() {
    const ch = this.char!, p = this.player!;
    p.level = ch.level;
    this.applyDerived(p);
    p.hp = p.maxHp;
    p.power = p.maxPower;
    this.log(`You have reached level ${ch.level}!`, 'xp');
    this.events.push({ type: 'levelup', level: ch.level });
    for (const c of this.companions()) this.levelCompanion(c);
    this.log(`You get ${pointsForLevel(ch.level)} specialization points. You have ${freePoints(ch.level, ch.specs)} to spend: open Abilities (K) to train.`, 'system');
  }

  // ---------- specialization ----------

  /** Raises one of the hero's lines by a level. Returns a reason if it can't. */
  train(lineId: string): string | null {
    const ch = this.char!;
    const line = LINES[ch.cls].find((l) => l.id === lineId);
    if (!line) return 'Unknown line.';
    const cur = ch.specs[lineId] ?? 1;
    if (cur >= ch.level) return `${line.name} can't go above your level.`;
    if (freePoints(ch.level, ch.specs) < cur + 1) return `You need ${cur + 1} points to raise ${line.name}.`;
    ch.specs[lineId] = cur + 1;
    this.log(`You raise ${line.name} to ${cur + 1}.`, 'system');
    this.relearn();
    return null;
  }

  /** Buys the next level of a realm ability. Returns a reason if it can't. */
  buyRealmAbility(id: RaId): string | null {
    const ch = this.char!;
    const ra = RA_BY_ID[id];
    if (!ra) return 'Unknown realm ability.';
    const blocked = raBlocked(ch.cls, ra);
    if (blocked) return `${ra.name}: ${blocked.toLowerCase()}.`;
    const lv = ch.ras[id] ?? 0;
    if (lv >= ra.costs.length) return `${ra.name} is already at its highest level.`;
    const cost = raCost(ra, lv + 1) - raCost(ra, lv);
    if (raFree(ch.rp, ch.ras) < cost) return `You need ${cost} realm ability points for that.`;
    ch.ras[id] = lv + 1;
    if (ra.kind === 'passive') this.log(`${ra.name} rises to level ${lv + 1}.`, 'realm'); // actives: relearn says 'You learn'
    this.relearn();
    return null;
  }

  /** Refunds every realm ability point, for copper. */
  respecRealm(): string | null {
    const ch = this.char!;
    const cost = raRespecCost(ch.rp);
    if (ch.copper < cost) return `A realm ability respec costs ${moneyText(cost)}.`;
    ch.copper -= cost;
    for (const k of Object.keys(ch.ras)) delete ch.ras[k as RaId];
    this.log(`Your realm abilities are unlearned and their points returned. (${moneyText(cost)})`, 'realm');
    this.relearn();
    return null;
  }

  /** Clears every line back to 1 and refunds the points. */
  respec(): string | null {
    const ch = this.char!;
    const cost = ch.freeRespec ? 0 : respecCost(ch.level);
    if (ch.copper < cost) return `A respec costs ${moneyText(cost)}.`;
    ch.copper -= cost;
    ch.freeRespec = false;
    for (const k of Object.keys(ch.specs)) delete ch.specs[k];
    Object.assign(ch.specs, baseSpecs(ch.cls));
    this.log(`Your lines are back to 1. You have ${freePoints(ch.level, ch.specs)} points to spend.${cost ? ` (${moneyText(cost)})` : ''}`, 'system');
    this.relearn();
    return null;
  }

  // ---------- saved builds ----------

  /** What putting up the build saved in place `slot` would do, and why it can't if it can't. */
  buildPlan(slot: number): BuildPlan | null {
    const ch = this.char!, p = this.player!;
    const b = ch.builds[slot];
    return b ? planBuild(ch, b, { fighting: this.t - p.lastCombat < 8, casting: !!p.cast }) : null;
  }

  /** Saves the hero's lines and bar as they are into place `slot`, over anything there. Returns a reason if it can't. */
  saveBuild(slot: number, name: unknown): string | null {
    const ch = this.char!;
    if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_BUILDS) return 'There is no such place for a build.';
    while (ch.builds.length <= slot) ch.builds.push(null);
    const b = snapshotBuild(ch, name, slot);
    ch.builds[slot] = b;
    this.log(`You save your lines and hotbar as ${b.name}.`, 'system');
    return null;
  }

  /** Forgets the build in place `slot`. */
  deleteBuild(slot: number) {
    const ch = this.char!;
    const b = ch.builds[slot];
    if (!b) return;
    ch.builds[slot] = null;
    this.log(`You forget ${b.name}.`, 'system');
  }

  /**
   * Puts up the build in place `slot`: its lines and its bar together, or nothing at all. A change of
   * lines is a respec and costs as one; the bar alone is free. Returns a reason if it can't.
   */
  switchBuild(slot: number): string | null {
    const ch = this.char!;
    const plan = this.buildPlan(slot);
    if (!plan) return 'No build is saved there.';
    if (plan.refusal) return plan.refusal;
    const name = ch.builds[slot]!.name;
    if (plan.respec) {
      ch.copper -= plan.cost;
      if (plan.usesFree) ch.freeRespec = false;
      for (const k of Object.keys(ch.specs)) delete ch.specs[k];
      Object.assign(ch.specs, plan.specs);
      this.relearn();
    }
    ch.hotbar = [...plan.hotbar];
    const paid = plan.respec ? (plan.cost ? ` (${moneyText(plan.cost)})` : plan.usesFree ? ' (your free respec)' : '') : '';
    const left = plan.dropped.length ? ` ${plan.dropped.map((a) => ABILITIES[a].name).join(', ')} ${plan.dropped.length === 1 ? 'is' : 'are'} left off the bar: you don't have ${plan.dropped.length === 1 ? 'it' : 'them'}.` : '';
    this.log(`You switch to ${name}${plan.respec ? '' : ', the same lines with its hotbar'}.${paid}${left}`, 'system');
    return null;
  }

  /** After lines change: learn and forget abilities, and keep the hotbar to what you know. */
  private relearn() {
    const ch = this.char!, p = this.player!;
    const known = [...knownAbilities(ch.cls, ch.specs), ...raActives(ch.ras)];
    for (const a of known) {
      if (p.abilities.includes(a)) continue;
      this.log(`You learn ${ABILITIES[a].name}!`, 'system');
      this.events.push({ type: 'learn', ab: a });
      const free = ch.hotbar.indexOf(null);
      if (free >= 0 && !ch.hotbar.includes(a)) ch.hotbar[free] = a;
    }
    p.abilities = known;
    ch.hotbar = ch.hotbar.map((a) => (a && known.includes(a) ? a : null));
    if (p.queuedStyle && !known.includes(p.queuedStyle)) p.queuedStyle = null;
    this.applyDerived(p);
  }

  private loot(d: Entity, con: string) {
    const ch = this.char!;
    if (con === 'grey') return;
    const mul = d.rank === 'boss' ? 12 : d.rank === 'mini' ? 5 : d.named ? 6 : d.rank === 'elite' ? 1.5 : 1;
    let copper = Math.round((d.level * 9 + this.rng.range(0, d.level * 8)) * mul * (ch.veteran ? VET_COPPER : 1) * splitShare(d));
    const cut = Math.round(copper * 0.1 * ch.party.length);
    copper -= cut;
    ch.copper += copper;
    this.log(`You pick up ${moneyText(copper)}.${cut ? ` (Your companions take ${moneyText(cut)}.)` : ''}`, 'loot');
    const named = namedItemOf(d);
    const heroic = this.heroic && !!d.dungeon;
    // what it was and where it fell, written on whatever it drops
    const from = dropOrigin(this, d);
    // a lieutenant or a named monster with an item of its own: a chance of that, on top of what it drops anyway
    if (named && d.rank !== 'boss' && this.rng.chance(OTHER_NAMED)) this.giveItem(makeNamed(this.rng, ch.cls, heroic ? Math.min(HEROIC_ITEM_CAP, d.level) : d.level, named.id), from);
    if (heroic) this.heroicLoot(d, named, from);
    else if (d.rank === 'boss') {
      // a boss always drops two artifacts named for it, and one of them may be its own named item
      const own = named && this.rng.chance(BOSS_NAMED);
      for (let i = 0; i < 2; i++) {
        if (own && i === 0) { this.giveItem(makeNamed(this.rng, ch.cls, d.level + 1, named.id), from); continue; }
        const it = makeItem(this.rng, ch.cls, d.level + 1, { rarity: 3 });
        it.name = `${d.name.replace(/^The /, '')}’s ${it.name}`;
        this.giveItem(it, from);
      }
    } else if (d.named && NAMED.some((n) => (n.reaches || n.frontier) && n.name === d.name)) {
      // a lord of the outer reaches, or the Herald of the Mist: always a Superior piece, and now and then an Artifact as well
      this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: 2 }), from);
      if (this.rng.chance(REACHES_ARTIFACT)) this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: 3 }), from);
    } else if (d.mob?.isles) {
      // the isles' elites: Fine or better, a little less often than the reaches'
      if (this.rng.chance(ISLE_CAMPS.drop)) this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: this.rng.chance(ISLE_CAMPS.superior) ? 2 : 1 }), from);
    } else if (d.mob?.reaches || (d.rank === 'elite' && !d.boss && reachesAt(d.spawn.x, d.spawn.z) !== null)) {
      // the reaches' elites: Fine or better, and Superior more often than anywhere outside a dungeon
      if (this.rng.chance(REACHES_DROP)) this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: this.rng.chance(REACHES_SUPERIOR) ? 2 : 1 }), from);
    } else if (d.mob?.frontier) {
      // the mistborn of the frontier: a Fine piece now and then
      if (this.rng.chance(WILDS.drop)) this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: 1 }), from);
    } else if (d.affix) {
      // a champion always drops something: Fine, or now and then Superior
      this.giveItem(makeItem(this.rng, ch.cls, d.level, { rarity: this.rng.chance(CHAMP_SUPERIOR) ? 2 : 1 }), from);
    } else {
      const chance = d.named || d.rank === 'mini' ? 1 : (d.mob?.shape === 'humanoid' ? 0.26 : d.rank === 'elite' ? 0.24 : 0.16) * (ch.veteran ? VET_DROP : 1) * splitShare(d);
      if (this.rng.chance(chance)) {
        const it = makeItem(this.rng, ch.cls, d.level, d.named || d.rank === 'mini' ? { rarity: this.rng.chance(0.4) ? 3 : 2 } : {});
        this.giveItem(it, from);
      }
    }
    if (this.rng.chance(0.06)) {
      const kind = CLASSES[ch.cls].powerStat ? (this.rng.chance(0.5) ? 'power' : 'health') : 'health';
      ch.potions[kind]++;
      this.log(`You pick up a ${kind === 'health' ? 'Healing Draught' : 'Draught of Clarity'}.`, 'loot');
      this.events.push({ type: 'loot', rarity: 0, potion: true });
    }
  }

  /** What a Heroic dungeon's monsters drop: better than on normal, and never above what a level-20 hero can wear. */
  private heroicLoot(d: Entity, named: ReturnType<typeof namedItemOf>, from: ItemOrigin) {
    const ch = this.char!, lvl = (l: number) => Math.min(HEROIC_ITEM_CAP, l);
    if (d.rank === 'boss') {
      const own = named && this.rng.chance(HEROIC_BOSS_NAMED);
      for (let i = 0; i < HEROIC_BOSS_ITEMS; i++) {
        if (own && i === 0) { this.giveItem(makeNamed(this.rng, ch.cls, lvl(d.level + 1), named.id), from); continue; }
        const it = makeItem(this.rng, ch.cls, lvl(d.level + 1), { rarity: 3 });
        it.name = `${d.name.replace(/^The /, '')}’s ${it.name}`;
        this.giveItem(it, from);
      }
    } else if (d.rank === 'mini') {
      this.giveItem(makeItem(this.rng, ch.cls, lvl(d.level), { rarity: 3 }), from);
    } else if (d.rank === 'elite') {
      if (this.rng.chance(HEROIC_ELITE_DROP)) this.giveItem(makeItem(this.rng, ch.cls, lvl(d.level), { rarity: this.rng.chance(HEROIC_ELITE_SUPERIOR) ? 2 : 1 }), from);
    } else if (this.rng.chance(0.16)) {
      this.giveItem(makeItem(this.rng, ch.cls, lvl(d.level)), from);
    }
  }

  /**
   * Puts an item in the backpack, with where it came from when that is known. A full backpack
   * loses the item, and with it the record: only an item that arrives carries one.
   */
  giveItem(it: Item, origin?: ItemOrigin) {
    const ch = this.char!;
    if (ch.bag.length >= BAG_SIZE) {
      this.log(`Your backpack is full! The ${it.name} is lost.`, 'error');
      this.events.push({ type: 'loot', rarity: it.rarity, lost: true });
      return false;
    }
    if (origin) it.origin = { ...origin };
    ch.bag.push(it);
    this.log(`You pick up ${aOrAn(it.name)} ${it.name}.`, 'loot');
    this.events.push({ type: 'loot', rarity: it.rarity });
    return true;
  }

  // ---------- player actions ----------

  equip(uid: number) {
    const ch = this.char!;
    const i = ch.bag.findIndex((it) => it.uid === uid);
    if (i < 0) return;
    const it = ch.bag[i];
    if (!canWear(it, ch.level)) {
      this.log(`You must be level ${it.level - 2} to use that.`, 'error');
      return;
    }
    if (!canWield(it, ch.cls)) {
      this.log(`Only ${wieldersText(it.weapon!)} can fight with that.`, 'error');
      return;
    }
    const old = ch.equip[it.slot];
    ch.bag.splice(i, 1);
    ch.equip[it.slot] = it;
    if (old) ch.bag.splice(i, 0, old);
    this.applyDerived(this.player!);
    this.log(`You equip the ${it.name}.`, 'system');
  }

  /**
   * Pins or unpins one exact copy, in the backpack or worn.
   * True when it is now pinned, false when the pin came off, null when that copy is not there.
   * A worn slot can be empty even though the type says otherwise, so the lookup does not assume one.
   */
  pin(uid: number): boolean | null {
    const ch = this.char!;
    const it = ch.bag.find((x) => x.uid === uid) ?? SLOTS.map((s) => ch.equip[s]).find((x) => x?.uid === uid);
    if (!it) return null;
    if (it.pinned) delete it.pinned;
    else it.pinned = true;
    this.log(it.pinned ? `You pin the ${it.name}.` : `You unpin the ${it.name}.`, 'system');
    return !!it.pinned;
  }

  sell(uid: number): boolean {
    const ch = this.char!;
    const i = ch.bag.findIndex((it) => it.uid === uid);
    if (i < 0) return false;
    const it = ch.bag[i];
    if (it.pinned) {
      this.log(`Unpin the ${it.name} before selling it.`, 'error');
      return false;
    }
    ch.bag.splice(i, 1);
    ch.copper += it.value;
    this.log(`You sell the ${it.name} for ${moneyText(it.value)}.`, 'loot');
    return true;
  }

  /** Sells backpack items that are neither an upgrade, pinned nor named. Returns the copper gained. */
  sellSpares(): number {
    const ch = this.char!;
    const before = ch.copper;
    for (const it of this.spareSale().items) this.sell(it.uid);
    return ch.copper - before;
  }

  /**
   * What selling the spares would do, without doing it: the items it would sell, what they fetch,
   * and how many pinned items it leaves that it would otherwise have sold.
   */
  spareSale(): { items: Item[]; copper: number; pinned: number } {
    const ch = this.char!;
    const spare = ch.bag.filter((it) => !it.effect && !isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls) && !this.otherGrip(it));
    const items = spare.filter((it) => !it.pinned);
    return { items, copper: items.reduce((sum, it) => sum + it.value, 0), pinned: spare.length - items.length };
  }

  /**
   * The best weapon in the backpack of a kind the hero can fight with but isn't holding: a sword and
   * shield kept for when the halberd goes back in the pack. Selling spares leaves it.
   */
  otherGrip(it: Item) {
    const ch = this.char!;
    const worn = ch.equip.weapon;
    if (!it.weapon || !worn?.weapon || it.weapon === worn.weapon || !canWield(it, ch.cls) || !canWear(it, ch.level)) return false;
    const best = ch.bag.filter((o) => o.weapon === it.weapon && canWear(o, ch.level)).sort((a, b) => itemScore(b) - itemScore(a) || a.uid - b.uid)[0];
    return best === it;
  }

  /** Orders the backpack (bagSort.ts): by default upgrades first, then by slot, best first. */
  sortBag(order: BagOrder = 'upgrades') {
    const ch = this.char!;
    ch.bag.sort(bagComparator(order, ch));
  }

  /** Drops one exact copy from the backpack for good. A pinned copy stays until it is unpinned. True when it went. */
  destroy(uid: number): boolean {
    const ch = this.char!;
    const i = ch.bag.findIndex((it) => it.uid === uid);
    if (i < 0) return false;
    const it = ch.bag[i];
    if (it.pinned) {
      this.log(`Unpin the ${it.name} before dropping it.`, 'error');
      return false;
    }
    ch.bag.splice(i, 1);
    return true;
  }

  shopStock(): Item[] {
    const ch = this.char!;
    const r = new Rng(this.seed + ch.level * 31 + ch.realm);
    const stock = SLOTS.map((s) => makeItem(r, ch.cls, ch.level, { slot: s, rarity: 0, quality: 0.94 }));
    const polearm = ch.cls === 'warden' ? 'halberd' : ch.cls === 'thornguard' ? 'spear' : null;
    if (polearm) stock.push(makeItem(r, ch.cls, 1, { weapon: polearm, rarity: 0, quality: 0.94 }));
    if (ch.cls === 'huskarl') {
      // The two practice weapons together fit a recruit's starting purse.
      for (const weapon of ['greatsword', 'greataxe'] as const) {
        const item = makeItem(r, ch.cls, 1, { weapon, rarity: 0, quality: 0.94 });
        stock.push({ ...item, value: 18 });
      }
    }
    return stock;
  }

  potionPrice(kind: 'health' | 'power') {
    return potion(kind, this.char!.level).value * 3;
  }

  /** What the Merchant asks, and charges, for an item or a draught: less while your realm holds Dun Harrow. */
  priceOf(it: Item | 'health' | 'power') {
    const base = typeof it === 'string' ? this.potionPrice(it) : shopPrice(it);
    return heroPerk(this, 'forges') ? Math.max(1, Math.round(base * FORGES_PRICE)) : base;
  }

  buy(it: Item | 'health' | 'power') {
    const ch = this.char!;
    const price = this.priceOf(it);
    if (ch.copper < price) {
      this.log('You can’t afford that.', 'error');
      return false;
    }
    if (typeof it === 'string') {
      ch.copper -= price;
      ch.potions[it]++;
      this.log(`You buy a ${it === 'health' ? 'Healing Draught' : 'Draught of Clarity'} for ${moneyText(price)}.`, 'loot');
      return true;
    }
    if (ch.bag.length >= BAG_SIZE) {
      this.log('Your backpack is full!', 'error');
      return false;
    }
    ch.copper -= price;
    ch.bag.push({ ...it, uid: it.uid + 100000 + Math.floor(this.rng.next() * 1e6), origin: handedOrigin(this, 'shop') });
    this.log(`You buy the ${it.name} for ${moneyText(price)}.`, 'loot');
    return true;
  }

  drink(kind: 'health' | 'power') {
    const ch = this.char!, p = this.player!;
    if (p.dead) return;
    if (ch.potions[kind] <= 0) return this.log('You have none left.', 'error');
    if ((p.cds.potion ?? 0) > this.t) return this.log(`You must wait ${Math.ceil(p.cds.potion - this.t)} seconds to drink another potion.`, 'error');
    if (kind === 'power' && !p.maxPower) return this.log('You have no use for that.', 'error');
    if (kind === 'health' && p.hp >= p.maxHp) return this.log('You are already at full health.', 'error');
    if (kind === 'power' && p.power >= p.maxPower) return this.log('You are already at full power.', 'error');
    ch.potions[kind]--;
    p.cds.potion = this.t + 25;
    if (kind === 'health') this.heal(p, p, p.maxHp * 0.45);
    else {
      p.power = Math.min(p.maxPower, p.power + p.maxPower * 0.45);
      this.log('You feel your power return.', 'heal');
    }
  }

  toggleAttack() {
    const p = this.player!;
    const t = this.get(p.target);
    if (p.attacking) {
      p.attacking = false;
      this.log('You stop attacking.', 'system');
      return;
    }
    if (!t || !this.hostile(p, t)) return this.log('You need a target!', 'error');
    p.attacking = true;
    this.log(`You prepare to attack ${nm(t)}!`, 'system');
  }

  release() {
    const p = this.player!, ch = this.char!;
    if (!p.dead) return;
    this.fightLog.close('release');
    this.regrouping = false;
    this.rootOrder = null;
    this.incomingHits.length = 0;
    const dest = this.bindPoint();
    if (this.instance === UNDERDEEP.id) this.clearInstance();
    p.dead = false;
    // the Moss healers of Caer Moss see to their realm's fallen
    const share = heroPerk(this, 'healers') ? HEALERS_RELEASE_SHARE : RELEASE_SHARE;
    p.hp = Math.round(p.maxHp * share);
    p.power = Math.round(p.maxPower * share);
    p.endu = 100;
    p.x = dest.x;
    p.z = dest.z;
    p.target = null;
    p.attacking = false;
    p.threat.clear();
    p.dmgBy.clear();
    p.lastCombat = -99;
    ch.x = p.x;
    ch.z = p.z;
    this.log(`You release your spirit and return to ${dest.name}.`, 'system');
    this.gatherParty(true);
  }

  bindPoint(): { x: number; z: number; name: string } {
    const p = this.player!, ch = this.char!;
    const dg = dungeonAt(p.x, p.z);
    if (dg === UNDERDEEP) return this.outsideDungeon(dg);
    if (dg) return { ...startOf(dg), name: `the entrance of ${dg.name}` };
    if (inIsles(p.x, p.z) && islesOpen()) return { x: ISLE_ARRIVAL.x, z: ISLE_ARRIVAL.z, name: 'Ashfall Landing' };
    if (Math.hypot(p.x, p.z) < FRONTIER_R + 30) {
      let best: { x: number; z: number; name: string } | null = null, bd = 1e9;
      for (const k of this.keeps) {
        if (k.owner !== ch.realm || this.t - k.lastAttacked < 20) continue;
        const d = dist(p, k.site);
        if (d < bd) { bd = d; best = { ...this.keepToWorld(k.site, -8, 0), name: k.site.name }; }
      }
      if (best) return best;
      const g = siteById(`gate${ch.realm}`);
      return { x: g.x + Math.cos(g.facing) * 6, z: g.z + Math.sin(g.facing) * 6, name: g.name };
    }
    const t = siteById(`town${ch.realm}`);
    return { x: t.x + Math.cos(t.facing) * TOWN_ARRIVE, z: t.z + Math.sin(t.facing) * TOWN_ARRIVE, name: t.name };
  }

  /** Places the player somewhere instantly (teleporters). */
  teleport(x: number, z: number, name: string, facing?: number) {
    const p = this.player!;
    if (this.t - p.lastCombat < 8) {
      this.log('You can’t travel while in combat!', 'error');
      return false;
    }
    p.x = x;
    p.z = z;
    if (facing !== undefined) p.facing = facing;
    p.target = null;
    p.attacking = false;
    this.log(`You are transported to ${name}.`, 'system');
    this.gatherParty(true);
    if (this.instance && !dungeonAt(x, z)) this.clearInstance();
    return true;
  }

  // ---------- dungeons ----------

  /** Spawns a dungeon's monsters fresh, clearing any other instance. */
  spawnInstance(d: DungeonDef, heroic = false, challenge: HeroicChallenge | null = null) {
    this.clearInstance();
    this.instance = d.id;
    this.heroic = heroic;
    this.challenge = heroic ? challenge?.id ?? null : null;
    let pack = 0;
    // on Heroic: five levels up, 15% more health, and one more of the pack's first kind
    const up = heroic ? HEROIC_UP : 0;
    const tough = (m: Entity) => { if (heroic) m.maxHp = m.hp = Math.round(m.maxHp * HEROIC_HP); };
    for (const s of d.spawns) {
      const mobs = heroic && s.kind === 'pack' ? [...s.mobs, s.mobs[0]] : s.mobs;
      const n = s.kind === 'pack' ? pack++ : -1;
      // Restless Dead: one of each pack, never one that gets up by itself anyway
      const restless = this.challenge === 'restless' && n >= 0 ? restlessPick(mobs.map((id) => MOB_BY_ID[id]), d.id, this.seed, n) : -1;
      // Spiteful Dead: one of each pack whose death does nothing else
      const spiteful = this.challenge === 'spite' && n >= 0 ? spitePick(mobs.map((id) => MOB_BY_ID[id]), d.id, this.seed, n) : -1;
      mobs.forEach((id, i) => {
        const a = (i / Math.max(1, mobs.length)) * Math.PI * 2;
        const r = s.kind === 'pack' ? 3 : 6;
        const m = this.makeMob(MOB_BY_ID[id], s.level + up - (s.kind === 'pack' ? 0 : 1), s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, undefined, { rank: 'elite' });
        m.dungeon = d.id;
        tough(m);
        if (i === restless) Object.assign(m, { restless: true, name: `restless ${m.name}` });
        if (i === spiteful) Object.assign(m, { spiteful: true, name: `spiteful ${m.name}` });
        this.add(m);
      });
      if (s.boss) {
        const b = BOSSES[s.boss];
        const m = this.makeMob(MOB_BY_ID[b.mob], s.level + up, s.x, s.z, undefined, { boss: b });
        m.dungeon = d.id;
        m.facing = Math.PI;
        tough(m);
        this.add(m);
      }
    }
    // Rival Expeditions: two parties of the other realms, on their way
    if (this.challenge === 'expeditions' && this.char) planExpeditions(this, d, this.char.realm);
  }

  clearInstance() {
    this.tombRelief.reset();
    if (!this.instance) return;
    for (const e of this.list.slice()) if (e.dungeon === this.instance) this.remove(e);
    this.rising = this.rising.filter((r) => this.get(r.id));
    this.vent = null;
    this.instance = null;
    this.heroic = false;
    this.challenge = null;
    this.expeditions = [];
    if (this.hazards.length) this.hazards = this.hazards.filter((h) => h.rule !== 'restless' && !h.spite);
    this.patrolAt = null;
  }

  private exitFor(d: DungeonDef) {
    // a trial plan (`?trial`) has no door of its own: it lets out at its realm's first dungeon's
    return this.entrances.find(en => en.dungeon === d && (d !== UNDERDEEP || en.realm === this.char!.realm))
      ?? this.entrances.find(en => en.dungeon.starter && en.realm === d.realm)!;
  }

  private outsideDungeon(d: DungeonDef) {
    const en = this.exitFor(d);
    return { x: en.x + Math.cos(en.facing) * 6, z: en.z + Math.sin(en.facing) * 6, name: `the stair outside ${d.name}` };
  }

  get highcrownOwner(): Team {
    return this.keeps.find(k => k.site.id === 'keepC')!.owner;
  }

  vaultAccessMessage() {
    const owner = this.highcrownOwner;
    return owner === -1 ? 'Highcrown is neutral. Capture it to open your realm’s stair.'
      : `${REALM_DEFS[owner].name} holds Highcrown. Only its stair is open.`;
  }

  vaultEntryBlocked(): string | null {
    const p = this.player;
    if (!p || p.dead || dist(p, this.exitFor(UNDERDEEP)) >= 8) return 'Use the vault stair beside your own frontier gate.';
    return this.highcrownOwner === p.realm ? null : this.vaultAccessMessage();
  }

  highcrownCaptured(owner: RealmId) {
    if (this.instance !== UNDERDEEP.id || !this.player || !this.char) return;
    const inside = this.list.some(e => e.dungeon === UNDERDEEP.id && e.kind === 'guard' && e.realm === owner && !e.dead);
    this.patrolAt = inside ? null : this.t + 12;
    const warning = owner === this.char.realm ? 'Your realm has opened the stair.' : 'Your stair has closed to new arrivals. You can still climb out.';
    const patrol = inside ? 'Their patrol is still in the vault.' : `A ${REALM_DEFS[owner].adjective} patrol is descending in 12 seconds.`;
    this.log(`${warning} ${patrol}`, 'realm');
  }

  private sendVaultPatrol() {
    this.patrolAt = null;
    const owner = this.highcrownOwner;
    if (owner === -1 || this.instance !== UNDERDEEP.id || !this.player) return;
    const boss = UNDERDEEP.spawns.find(s => s.kind === 'boss')!;
    for (const [i, role] of (['tank', 'healer', 'archer'] as const).entries()) {
      const e = this.makeCombatant('guard', classFor(owner, role), owner, 18, UNDERDEEP.ox + 8, UNDERDEEP.oz + (i - 1) * 2,
        `${REALM_DEFS[owner].adjective} vault ${role === 'tank' ? 'captain' : role}`);
      e.dungeon = UNDERDEEP.id;
      e.ai.post = { x: boss.x - 5, z: boss.z + (i - 1) * 2, facing: 0 };
      this.add(e);
    }
    this.log(`Boots echo on the stair. ${REALM_DEFS[owner].name} is sweeping toward the forge.`, 'realm');
  }

  /** The Heroic challenge a dungeon's door offers the hero today, if it offers Heroic at all (heroic.ts). */
  challengeAt(d: DungeonDef): HeroicChallenge | null {
    if (d.starter || d === UNDERDEEP || !this.char) return null;
    return challengeFor(d.id, this.seed, heroDay(this.char.played), this.challengeList);
  }

  /** Goes into a dungeon, fresh: on Heroic if asked, and with the door's challenge as well if asked. */
  enterDungeon(id: string, heroic = false, challenge = false): string | null {
    const p = this.player!, ch = this.char!;
    const d = dungeonById(id);
    if (!d) return 'There is no such place.';
    heroic ||= challenge;
    const notHeroic = heroic ? (d.starter ? `${d.name} has no Heroic.` : heroicBlocked(ch.level, d === UNDERDEEP)) : null;
    if (notHeroic) return notHeroic;
    const taken = challenge ? this.challengeAt(d) : null;
    if (challenge && !taken) return `${d.name} offers no challenge today.`;
    if (d === UNDERDEEP) {
      const blocked = this.vaultEntryBlocked();
      if (blocked) return blocked;
    }
    if (this.t - p.lastCombat < 8) return 'You can’t go in while in combat!';
    this.regrouping = false;
    this.rootOrder = null;
    this.spawnInstance(d, heroic, taken);
    const s = startOf(d);
    p.x = s.x;
    p.z = s.z;
    p.facing = s.facing;
    p.target = null;
    p.attacking = false;
    this.gatherParty(true);
    const [lo, hi] = heroic ? [d.levels[0] + HEROIC_UP, d.levels[1] + HEROIC_UP] : d.levels;
    this.log(`You enter ${d.name}${heroic ? ' on Heroic' : ''}${taken ? `, with ${taken.name}` : ''}. Its monsters are levels ${lo} to ${hi}, and it is ${d.starter ? 'best with two companions' : 'meant for a group of four'}.`, 'system');
    if (taken) this.log(`${taken.name}: ${taken.desc} ${taken.counter}`, 'system');
    if (ch.party.length < 2) this.log('Hire companions from the Captain in town before you go far: few heroes survive this alone.', 'system');
    welcomeBack(this, d.id, heroic);
    return null;
  }

  leaveDungeon(): string | null {
    const p = this.player!;
    const d = dungeonAt(p.x, p.z);
    if (!d) return null;
    if (this.t - p.lastCombat < 8) return 'You can’t leave while in combat!';
    this.regrouping = false;
    this.rootOrder = null;
    const outside = this.outsideDungeon(d);
    p.x = outside.x;
    p.z = outside.z;
    p.target = null;
    p.attacking = false;
    this.clearInstance();
    this.gatherParty(true);
    this.log(`You climb back out of ${d.name}. Its monsters will be waiting again next time.`, 'system');
    return null;
  }

  // ---------- the Shattered Isles ----------

  /** Once, the first time a party is on the isles: their camps, and the Ashwalker's clock. */
  private peopleIsles() {
    populateIsles(this);
    this.isleBoss ??= isleBossState(this);
  }

  /**
   * Sets the party down somewhere far off, as a ferry does: nothing they were doing, fighting,
   * casting or leading comes with them, and fallen companions are back on their feet.
   */
  private crossWater(x: number, z: number, facing: number) {
    const p = this.player!;
    this.regrouping = false;
    this.rootOrder = null;
    if (this.instance) this.clearInstance();
    if (this.war.ledBy(p)) this.war.release(p);
    p.x = x;
    p.z = z;
    p.facing = facing;
    p.target = null;
    p.attacking = false;
    p.cast = null;
    p.threat.clear();
    for (const c of this.companions()) c.cast = null;
    this.gatherParty(true);
    this.char!.x = p.x;
    this.char!.z = p.z;
  }

  /** Why the player can't take a ferry now, or null if they can. */
  private ferryRefusal(): string | null {
    const p = this.player!;
    if (!islesOpen()) return 'No ship sails for the Shattered Isles yet.';
    if (p.dead) return 'You can’t travel while dead.';
    if (this.t - p.lastCombat < 8) return 'You can’t travel while in combat!';
    return null;
  }

  /** Takes the party to the isles' landing (isles.ts). Returns why not, or null. */
  toIsles(): string | null {
    const p = this.player!;
    if (inIsles(p.x, p.z)) return null;
    const why = this.ferryRefusal();
    if (why) return why;
    this.peopleIsles();
    this.crossWater(ISLE_ARRIVAL.x, ISLE_ARRIVAL.z, ISLE_ARRIVAL.facing);
    this.log('You wade ashore at Ashfall Landing. Smoke hangs over Cinder Peak. The boat home waits at the water’s edge.', 'system');
    return null;
  }

  /**
   * Takes the party home from the isles to their own realm's ferry, whichever they sailed from.
   * Returns why not, or null.
   */
  fromIsles(): string | null {
    const p = this.player!, ch = this.char!;
    if (!inIsles(p.x, p.z)) return null;
    // the way home is never shut, even if the isles were closed behind a hero
    if (p.dead) return 'You can’t travel while dead.';
    if (this.t - p.lastCombat < 8) return 'You can’t travel while in combat!';
    const home = homeFerry(this.ferries, ch.realm).home;
    this.crossWater(home.x, home.z, home.facing);
    this.log(`You sail home to ${REALM_DEFS[ch.realm].name}, near ${siteById(`town${ch.realm}`).name}.`, 'system');
    return null;
  }

  // ---------- companions ----------

  canMarkRoot(target: Entity | undefined): target is Entity {
    const p = this.player;
    return !!p && !p.dead && !!target && !target.dead && this.hostile(p, target)
      && target.effects.some(f => f.type === 'root' && f.until > this.t)
      && this.canSee(p, target) && this.los(p, target);
  }

  markedRoot(): Entity | undefined {
    if (!this.rootOrder || !this.player) return;
    const target = this.get(this.rootOrder.target);
    if (this.canMarkRoot(target) && this.geo.zoneAt(this.player.x, this.player.z).name === this.rootOrder.zone) return target;
  }

  setRootOrder(target?: Entity) {
    this.rootOrder = null;
    if (!this.canMarkRoot(target) || !this.companions().length) return;
    const p = this.player!;
    this.rootOrder = { target: target.id, zone: this.geo.zoneAt(p.x, p.z).name };
    for (const c of this.companions()) {
      if (c.cast && this.breaksRootOrder(c, ABILITIES[c.cast.ab], this.get(c.cast.target)))
        this.interrupt(c, 'Leaving the rooted target alone.');
      if (c.target === target.id) {
        c.target = null;
        c.attacking = false;
        c.queuedStyle = null;
        c.queuedCast = null;
      }
    }
  }

  private breaksRootOrder(c: Entity, ab: AbilityDef, target: Entity | undefined): boolean {
    if (!this.rootOrder || c.kind !== 'companion' || c.leader !== this.player?.id) return false;
    const marked = this.markedRoot();
    if (!marked) return false;
    if (ab.target === 'enemy') return target === marked;
    const centre = ab.target === 'pbaoe' ? c : ab.target === 'enemyAoe' ? target : undefined;
    const damages = !!ab.power || ab.bonus !== undefined || ab.effects?.some(f => f.type === 'dot');
    return !!centre && !!damages && dist(centre, marked) <= (ab.radius ?? 8);
  }

  setRegroup(active: boolean) {
    const hires = this.companions();
    this.regrouping = active && hires.length > 0;
    if (!this.regrouping) return;
    for (const c of hires) {
      c.attacking = false;
      c.target = null;
      c.queuedStyle = null;
      c.queuedCast = null;
      if (c.cast && ['enemy', 'enemyAoe', 'pbaoe'].includes(ABILITIES[c.cast.ab].target))
        this.interrupt(c, 'Regrouping.');
    }
  }

  /** The hero asks the company for a heal, an interrupt or protection (asks.ts). */
  ask(kind: AskKind): AskPlan {
    return askFor(this, kind);
  }

  companions(): Entity[] {
    return this.list.filter((e) => e.kind === 'companion' && e.leader === this.player?.id);
  }

  /** The player and their companions. */
  partyIds(): Set<number> {
    const s = new Set<number>();
    if (this.player) s.add(this.player.id);
    for (const c of this.companions()) s.add(c.id);
    return s;
  }

  static hireCost(level: number) {
    return 40 + level * level * 3;
  }

  hire(role: Role, cost = World.hireCost(this.char!.level)): string | null {
    const ch = this.char!;
    if (ch.party.length >= 3) return 'Your party is full: three companions at most.';
    if (ch.copper < cost) return `Hiring costs ${moneyText(cost)}.`;
    ch.copper -= cost;
    const name = realmName(ch.realm, () => this.rng.next());
    ch.party.push({ role, name });
    const c = this.spawnCompanion(ch.party.length - 1);
    this.log(`${name} the ${CLASSES[c.cls!].name} joins you. (${moneyText(cost)})`, 'system');
    return null;
  }

  /** Sends one hireling away. Everyone else stays the same body; later formation slots close up. */
  dismiss(slot: number): string | null {
    const ch = this.char!;
    const m = ch.party[slot];
    if (!m) return null;
    // what they carry comes back first, and they wait if it won't fit
    const no = dismissRefusal(this, slot);
    if (no) { this.log(no, 'error'); return no; }
    takeBack(this, m);
    this.fightLog.dismissed(m);
    const gone = this.companions().find((c) => c.slot === slot);
    if (gone) this.remove(gone);
    ch.party.splice(slot, 1);
    if (!ch.party.length) { this.regrouping = false; this.rootOrder = null; }
    for (const c of this.companions()) if (c.slot != null && c.slot > slot) c.slot -= 1;
    this.log(`${m.name} leaves your company.`, 'system');
    return null;
  }

  /**
   * A home dungeon's boss has fallen to the party: every hireling who was there for it, on their
   * feet or not, and has no epithet yet takes that dungeon's for good. It is kept on the saved
   * member, so it follows them through reloads, new bodies and changes of slot, and it is only a
   * name: nothing in the fighting, the loot, the wages or the experience reads it.
   */
  private nameCompany(boss: Entity) {
    const ch = this.char!;
    const dg = HOME_DUNGEONS.find((h) => h.id === boss.dungeon);
    if (!dg) return;
    const named: string[] = [];
    for (const c of this.companions()) {
      const m = c.slot != null ? ch.party[c.slot] : undefined;
      if (!m || m.deed) continue;
      if (dungeonAt(c.x, c.z) !== dg || dist(c, boss) > DEED_REACH) continue;
      m.deed = dg.id;
      c.title = this.companionTitle(m);
      named.push(`${m.name} ${epithet(m)}`);
    }
    if (!named.length) return;
    const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
    this.log(`${named.length > 1 ? 'Names' : 'A name'} earned in ${dg.name}: ${list}.`, 'realm');
  }

  /** What a hireling's nameplate says under the name: the class, and the epithet once earned. */
  private companionTitle(m: PartyMember): string {
    const e = epithet(m);
    return CLASSES[classFor(this.char!.realm, m.role)].name + (e ? ` ${e}` : '');
  }

  private spawnCompanion(slot: number): Entity {
    const ch = this.char!, p = this.player!;
    const m = ch.party[slot];
    const cls = classFor(ch.realm, m.role);
    const at = this.behind(p, slot);
    const e = this.makeCombatant('companion', cls, ch.realm, ch.level, at.x, at.z, m.name);
    e.leader = p.id;
    e.slot = slot;
    e.title = this.companionTitle(m);
    // now they are known as this member, with what they carry and what they have become
    if (m.gear || m.traits?.length) {
      this.applyDerived(e);
      e.hp = e.maxHp;
    }
    return this.add(e);
  }

  /** A spot a little behind someone, or right on them if a wall is in the way. */
  private behind(p: Entity, slot: number) {
    const x = p.x - Math.cos(p.facing) * (2 + slot), z = p.z - Math.sin(p.facing) * (2 + slot);
    const dg = dungeonAt(p.x, p.z);
    if (inIsles(p.x, p.z) && !wadeable(this.geo.height(x, z))) return { x: p.x, z: p.z };
    return dg && !(walkable(dg, x, z, 0.6) && dungeonLos(dg, p.x, p.z, x, z)) ? { x: p.x, z: p.z } : { x, z };
  }

  private levelCompanion(e: Entity) {
    const ch = this.char!;
    e.level = ch.level;
    e.specs = autoSpec(e.cls!, e.level, buildFor(e));
    this.applyDerived(e);
    e.hp = e.maxHp;
    e.power = e.maxPower;
    e.abilities = knownAbilities(e.cls!, e.specs);
  }

  /** Brings the party to the player; with revive, the fallen get up too. */
  gatherParty(revive: boolean) {
    const p = this.player;
    if (!p) return;
    delete p.focusRune;
    delete p.timedGuard;
    delete p.reinforcedSong;
    this.formationFacing = p.facing;
    for (const c of this.companions()) {
      delete c.focusRune;
      delete c.timedGuard;
      delete c.reinforcedSong;
      if (c.dead) {
        if (!revive) continue;
        this.remove(c);
        const n = this.spawnCompanion(c.slot!);
        n.hp = Math.round(n.maxHp * 0.6);
        continue;
      }
      Object.assign(c, this.behind(p, c.slot!));
      c.target = null;
      c.attacking = false;
      c.threat.clear();
    }
  }

  /** Fallen companions get up once the fighting has stopped for a while. */
  private reviveCompanions() {
    const p = this.player;
    if (!p) return;
    const party = this.partyIds();
    for (const c of this.companions()) {
      if (!c.dead || this.t - c.deadAt < 10 || this.t - p.lastCombat < 10) continue;
      let fighting = false;
      this.near(c.x, c.z, 40, (o) => { if (!o.dead && o.target != null && party.has(o.target) && this.hostile(o, c)) fighting = true; });
      if (fighting) continue;
      this.remove(c);
      const n = this.spawnCompanion(c.slot!);
      n.x = c.x;
      n.z = c.z;
      n.hp = Math.round(n.maxHp * 0.5);
      this.log(`${n.name} gets back up.`, 'system');
    }
  }

  travelOptions(): { label: string; x: number; z: number; name: string; facing?: number }[] {
    const ch = this.char!, p = this.player!;
    const out: { label: string; x: number; z: number; name: string; facing?: number }[] = [];
    const town = siteById(`town${ch.realm}`), gate = siteById(`gate${ch.realm}`);
    const nearTown = dist(p, town) < 80;
    if (!nearTown) out.push({ label: town.name, x: town.x + Math.cos(town.facing) * TOWN_ARRIVE, z: town.z + Math.sin(town.facing) * TOWN_ARRIVE, name: town.name, facing: town.facing });
    // arrive out past the gate's ring of stones, facing the frontier, so the camera behind the
    // hero stands in the open rather than inside the portal arch
    if (dist(p, gate) > 40) out.push({ label: `${gate.name} (the Frontier)`, x: gate.x + Math.cos(gate.facing) * 16, z: gate.z + Math.sin(gate.facing) * 16, name: gate.name, facing: gate.facing });
    if (!nearTown) {
      for (const k of this.keeps) {
        if (k.owner !== ch.realm || dist(p, k.site) < 40) continue;
        const safe = this.t - k.lastAttacked > 20;
        const pt = this.keepToWorld(k.site, -8, 0);
        out.push({ label: `${k.site.name}${safe ? '' : ' (under attack)'}`, ...pt, name: k.site.name });
      }
    }
    return out;
  }

  // ---------- tasks ----------

  offerTask(): Cull | null {
    const ch = this.char!;
    const lv = ch.level;
    const town = siteById(`town${ch.realm}`);
    const cands = Object.values(MOB_BY_ID).filter((m) => m.levels[0] <= lv + 1 && m.levels[1] >= lv && (!m.realms || m.realms.includes(ch.realm)) && m.id !== 'rat' && !m.dungeon && !m.frontier);
    if (!cands.length) return null;
    const r = new Rng(this.seed + ch.kills * 13 + lv);
    const m = r.pick(cands);
    // find where they live
    let zone = 'the wilds';
    let bd = 1e9;
    for (const e of this.list) {
      if (e.mob?.id === m.id && !e.named) {
        const d = dist(e, town);
        if (d < bd && Math.hypot(e.x, e.z) > FRONTIER_R) {
          bd = d;
          zone = this.geo.zoneAt(e.x, e.z).name;
        }
      }
    }
    const need = r.int(5, 8);
    return { kind: 'cull', mob: m.id, mobName: `${m.name}`, need, have: 0, xp: Math.round(mobXp(lv) * need * 0.8), copper: lv * 40 + 60, zone };
  }

  /**
   * The Taskmaster's other work, for heroes of levels 3 to 10: a lookout on the gate road to survey.
   * Each lookout is wanted once, so there is nothing when the hero has seen all they are fit for.
   */
  offerSurvey(): Survey | null {
    return this.survey.offer();
  }

  /** From level 5, on some visits: a relic to recover from a ruin of the homeland. */
  offerRelic(): Relic | null {
    return this.relic.offer();
  }

  /** From level 5 to 20, on some visits: the homeland's farm to defend against a raid. */
  offerDefence(): Defence | null {
    return this.defence.offer();
  }

  /** From level 5, on some visits: a price on a named monster near the hero's level. */
  offerBounty(): Bounty | null {
    return offerBounty(this);
  }

  acceptTask(t: Task) {
    this.char!.task = t;
    this.survey.clear();
    this.relic.clear();
    this.defence.clear();
    if (t.kind === 'survey') this.log(`New task: survey ${t.place}, ${t.heading} along the gate road, and come back to tell of it.`, 'system');
    else if (t.kind === 'relic') this.log(`New task: search ${t.ruinName}, ${t.heading} of town, for ${t.relic}, and bring it back.`, 'system');
    else if (t.kind === 'defence') {
      this.defence.start(t);
      this.log(`New task: reach ${t.farmName}, ${t.heading} of town, before the raiders do, and hold it.`, 'system');
    }
    else if (t.kind === 'bounty') {
      ensureQuarry(this);
      this.log(`New task: hunt down ${t.target}, last seen ${t.place}.`, 'system');
    }
    else this.log(`New task: slay ${t.need} ${plural(t.mobName)} in ${t.zone}.`, 'system');
  }

  /** Gives up the task in hand. Nothing is paid, and the Taskmaster has work again. */
  abandonTask() {
    if (!this.char?.task) return;
    this.char.task = null;
    this.survey.clear();
    this.relic.clear();
    this.defence.clear();
    this.log('You abandon your task.', 'system');
  }

  /** Whether the task in hand is finished and only the Taskmaster's coin is left to collect. */
  taskDone(t: Task | null = this.char?.task ?? null) {
    return !!t && (t.kind === 'survey' ? t.seen : t.kind === 'bounty' ? t.done : t.kind === 'relic' ? t.found : t.kind === 'defence' ? t.stage === 'won' : t.have >= t.need);
  }

  /** The task in hand has had its last requirement met: only the Taskmaster's coin is left. */
  taskMet() {
    this.events.push({ type: 'task', stage: 'done' });
  }

  completeTask() {
    const ch = this.char!;
    const t = ch.task;
    if (!t || !this.taskDone(t)) return;
    ch.task = null;
    if (t.kind === 'survey' && !ch.surveyed.includes(t.place)) ch.surveyed.push(t.place);
    ch.copper += t.copper;
    this.log(`Task complete! You receive ${moneyText(t.copper)}.`, 'loot');
    this.events.push({ type: 'task', stage: 'paid' });
    this.gainXp(t.xp, ' (task)');
    // a bounty's purse comes with a piece of good gear for the hero as they are now
    if (t.kind === 'bounty') this.giveItem(makeItem(this.rng, ch.cls, ch.level, { rarity: 1 }), handedOrigin(this, 'task:bounty'));
    // the realm's thanks for a relic: now and then something from its stores
    if (t.kind === 'relic' && this.rng.chance(RELIC_ITEM)) this.giveItem(makeItem(this.rng, ch.cls, ch.level, { rarity: 1 }), handedOrigin(this, 'task:relic'));
    // a grateful farmer's gift, now and then
    if (t.kind === 'defence' && this.rng.chance(DEFENCE_ITEM)) this.giveItem(makeItem(this.rng, ch.cls, ch.level, { rarity: 1 }), handedOrigin(this, 'task:defence'));
  }

  /** The thing the player can interact with right now, if any. */
  interactable(): Interactable | null {
    const p = this.player;
    if (!p || p.dead) return null;
    for (const en of this.entrances) if (Math.hypot(p.x - en.x, p.z - en.z) < 8) return { portal: 'enter', dungeon: en.dungeon, x: en.x, z: en.z };
    const dg = dungeonAt(p.x, p.z);
    if (dg) {
      const s = startOf(dg);
      if (Math.hypot(p.x - (s.x - 4), p.z - s.z) < 5) return { portal: 'leave', dungeon: dg, x: s.x - 4, z: s.z };
    }
    const ferry = this.ferryNear();
    if (ferry) return ferry;
    for (const k of this.keeps) {
      if (k.owner !== p.realm || dist(p, k.site) > KEEP_HALF + 8) continue;
      const at = winchOf(this, k);
      if (Math.hypot(p.x - at.x, p.z - at.z) <= OIL.reach) return { winch: k.index, ...at };
    }
    let best: Entity | null = null, bd = 7;
    this.near(p.x, p.z, 7, (o) => {
      if ((o.kind === 'npc' || (o.kind === 'soldier' && !o.dead && this.t - o.lastCombat > 3)) && o.realm === p.realm) {
        const d = dist(p, o);
        if (d < bd) { bd = d; best = o; }
      }
    });
    if (best) return best;
    for (const k of this.keeps) {
      if (k.owner === p.realm && dist(p, k.site) < 9) return k;
    }
    return null;
  }

  /** The ferry the player stands by, while the isles are open: none otherwise. */
  ferryNear(): FerryStop | null {
    const p = this.player;
    if (!p || p.dead || !islesOpen()) return null;
    if (inIsles(p.x, p.z)) {
      const d = this.isleDock;
      return Math.hypot(p.x - d.x, p.z - d.z) < FERRY_REACH ? { ferry: 'home', realm: null, x: d.x, z: d.z } : null;
    }
    for (const f of this.ferries) if (Math.hypot(p.x - f.x, p.z - f.z) < FERRY_REACH) return { ferry: 'out', realm: f.realm, x: f.x, z: f.z };
    return null;
  }

  dump(): CharSave {
    const ch = this.char!;
    if (this.player) { ch.x = this.player.x; ch.z = this.player.z; }
    return ch;
  }
}

function segCrossesBox(au: number, av: number, bu: number, bv: number, h: number): boolean {
  // Liang–Barsky against the square |u|,|v| < h
  let t0 = 0, t1 = 1;
  const du = bu - au, dv = bv - av;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-du, au + h) && clip(du, h - au) && clip(-dv, av + h) && clip(dv, h - av) && t0 <= t1;
}

export function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}
/** "the grey wolf" for monsters, a bare name for people. */
export function nm(e: Entity, fallback?: string) {
  if (fallback && e.kind === 'mob' && !e.named) return fallback;
  if (e.kind === 'mob' && !e.named) return `the ${e.name}`;
  if (e.kind === 'door') return `the gate of ${e.name}`;
  if (e.kind === 'engine') return `the ${e.name}`;
  return e.name;
}
export function capNm(e: Entity) {
  return cap(nm(e));
}
export function moneyText(c: number) {
  const g = Math.floor(c / 10000), s = Math.floor((c % 10000) / 100), cc = c % 100;
  const parts = [];
  if (g) parts.push(`${g} gold`);
  if (s) parts.push(`${s} silver`);
  if (cc || !parts.length) parts.push(`${cc} copper`);
  return parts.join(', ');
}
export function plural(s: string) {
  if (s.endsWith('f')) return s.slice(0, -1) + 'ves';
  if (s.endsWith('man')) return s.slice(0, -3) + 'men';
  if (s.endsWith('s')) return s;
  if (s.endsWith('y') && !/[aeiou]y$/.test(s)) return s.slice(0, -1) + 'ies';
  return s + 's';
}
function aOrAn(s: string) {
  return /^[aeiou]/i.test(s) ? 'an' : 'a';
}

/**
 * The race of a computer hero, guard or townsperson: picked from its realm's peoples by a hash
 * of the key, so it draws nothing from the world's random numbers. Races suited to the class come up twice as often.
 */
export function raceFor(realm: RealmId, cls: ClassId | undefined, key: string): RaceId {
  const pool = racesOf(realm).flatMap((r) => (cls && RACES[r].suits.includes(cls) ? [r, r] : [r]));
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return pool[(h >>> 0) % pool.length];
}
