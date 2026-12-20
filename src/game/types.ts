import type { Bestiary } from './bestiary';
import type { RealmId } from './geo';
import type { AffixId } from './affixes';
import type { BuffStat, ClassId, EffectDef, Role, MobDef, RaceId, StatId, WeaponKind } from './data';
import type { Specs } from './specs';
import type { RealmAbilities } from './realm';
import type { Item, Slot } from './items';
import type { TraitId } from './companionGear';
import type { Build } from './builds';

export type Team = RealmId | -1;
export type Kind = 'player' | 'mob' | 'soldier' | 'guard' | 'lord' | 'door' | 'npc' | 'adventurer' | 'companion' | 'engine';
export type NpcRole = 'merchant' | 'teleporter' | 'healer' | 'taskmaster' | 'gatekeeper' | 'captain';

export interface Effect {
  type: 'stun' | 'mez' | 'silence' | 'root' | 'snare' | 'dot' | 'hot' | 'buff' | 'absorb' | 'focus' | 'taunt' | 'freedom' | 'thorns' | 'imbue' | 'purge';
  name: string;
  until: number;
  start: number;
  value: number;
  stat?: BuffStat;
  src: number;
  nextTick?: number;
  perTick?: number;
  /** Stored on Thorn Skin so dispelling or replacing it also clears the shield. */
  briars?: { count: number; last: number; until: number };
  /** a travel song's speed: ignored while its bearer is in a fight */
  travel?: boolean;
  /** The stronger pulse ends before the underlying five-second song fades. */
  reinforcedUntil?: number;
  /** imbue: what each melee hit lands on the target */
  proc?: EffectDef;
  /** the ability that put it there, so its ticks can be drawn as that spell's */
  ab?: string;
}

export interface Weapon {
  kind: WeaponKind;
  dps: number;
  speed: number;
  range: number;
  ranged: boolean;
}

export interface Cast {
  ab: string;
  start: number;
  end: number;
  target: number;
  focus: boolean;
}

/** A charge under way: whom it is aimed at, the locked bearing, how far is left, and who has been hit. */
export interface Charge {
  stage: 'backoff' | 'windup' | 'aim' | 'rush' | 'winded';
  until: number;
  target: number;
  dir: number;
  left: number;
  hit: number[];
}

export interface AiState {
  mode: 'idle' | 'wander' | 'combat' | 'return' | 'flee' | 'march' | 'rest' | 'hunt' | 'fetch';
  think: number; // next think time
  goal?: { x: number; z: number };
  wanderAt?: number;
  fled?: boolean;
  post?: { x: number; z: number; facing: number };
  offset?: { x: number; z: number };
  huntId?: number;
  restUntil?: number;
  /** when it may next look for someone to mesmerize */
  mezAt?: number;
  /** Give up on close-range casting for a while after an interruption. */
  blastRetryAt?: number;
  breathUntil?: number;
  hearthUntil?: number;
  /** a slow group's healer: when it next looks round for someone hurt */
  healAt?: number;
  /** a hired stealther's approach on one target: whom, and when it gives up the flank and goes straight in */
  stalk?: { id: number; until: number };
  /** a monster archer: seconds it has spent backing away from melee this fight */
  backed?: number;
  backing?: boolean;
  /** the grave a companion has gone to stand on, to hold it shut */
  grave?: number;
  /** an adventurer far behind its party's leader: since when it has got no nearer, and its nearest */
  apart?: { since: number; best: number };
  /** a wounded beast: the packmate it has called for and runs to fetch; once a fight */
  kin?: number;
  called?: boolean;
}

export interface Entity {
  /**
   * A practice target in the Drill Hall (practice.ts): it never fights, moves, mends or dies. A
   * `friend` is the wounded recruit there to be healed.
   */
  dummy?: { motion: 'still' | 'turning' | 'casting'; resist: number; friend?: boolean; nextCast?: number };
  id: number;
  kind: Kind;
  name: string;
  realm: Team;
  level: number;
  cls?: ClassId;
  race?: RaceId;
  mob?: MobDef;
  named?: boolean;
  greyjawPack?: boolean;
  /** a shard of a splitter: it does not split again (behaviours.ts) */
  shard?: boolean;
  /** risen at a ruin for the night: sinks away at dawn, never respawns, pays a little more */
  night?: boolean;
  /** a burrower underground: out of reach of everything until it comes up (behaviours.ts) */
  burrowed?: boolean;
  /** the bone piper (its id) that raised this skeleton: it falls when the piper does */
  summoner?: number;
  /** an adventurer's party (parties.ts): its place in World.parties */
  party?: number;
  /** a champion: a monster with one trick (src/game/affixes.ts) */
  affix?: AffixId;
  /** Mission troops: killing them pays nothing, or a retried mission could be farmed. */
  noReward?: boolean;
  role?: NpcRole;
  hpMul: number;
  dmgMul: number;
  x: number;
  z: number;
  y: number;
  vy: number;
  facing: number;
  speed: number; // base m/s
  moved: number; // metres moved this tick (for animation)
  /** the ground's height where it last stood, and where that was: only worked out again once it moves */
  ground?: { x: number; z: number; y: number };
  radius: number;
  scale: number;
  hp: number;
  maxHp: number;
  power: number;
  maxPower: number;
  endu: number;
  stats: Record<StatId, number>;
  weapon: Weapon;
  af: number;
  parry: number;
  block: number;
  evade: number;
  shield: boolean;
  target: number | null;
  attacking: boolean;
  swingAt: number;
  queuedStyle: string | null;
  /** The player's next spell, shot or instant, pressed during a cast; it goes off as the cast ends. */
  queuedCast: string | null;
  lastStyle: { id: string; t: number } | null;
  lastDefense: { kind: 'parry' | 'block' | 'evade'; t: number; timed?: boolean } | null;
  timedGuard?: { phase: 'guard' | 'counter' | 'queued'; until: number };
  cast: Cast | null;
  cds: Record<string, number>;
  /** the song it is playing, and when it next renews what the song gives */
  song?: string | null;
  songAt?: number;
  /** Axe finisher earned for this song only, consumed on its next pulse. */
  reinforcedSong?: string;
  /** when each kind of hold (stun, root, mez) can land on it again */
  immune?: Record<string, number>;
  effects: Effect[];
  focusRune?: { x: number; z: number; until: number };
  /** Wizard's live marks, keyed by victim. Never part of a saved build. */
  embers?: Map<number, { count: number; until: number }>;
  /** One distortion per target for this Mistweaver. */
  distortions?: Map<number, { until: number }>;
  dead: boolean;
  deadAt: number;
  lastCombat: number;
  lastHurt: number;
  threat: Map<number, number>;
  dmgBy: Map<number, number>;
  spawn: { x: number; z: number };
  ai: AiState;
  keep?: number; // index into world.keeps for guards, lords and doors
  warband?: number;
  respawn?: number; // seconds until a mob respawns after death (mobs only)
  sprinting: boolean;
  /** Seconds sprinting under Song of Breath. A gap disqualifies the rest of this run. */
  breathRun?: number;
  /** in the shadows: hostiles only see it within their detect range */
  stealthed?: boolean;
  /** dungeon monsters: tougher than field ones, and worth more */
  rank?: 'elite' | 'mini' | 'boss';
  /** BOSSES id, for minis and bosses */
  boss?: string;
  /** a world boss: the realm whose homeland it wakes in (worldBoss.ts) */
  worldBoss?: RealmId;
  /** the Shattered Isles' roaming boss, the Ashwalker (isleBoss.ts) */
  isleBoss?: boolean;
  /** a siege engine (siege.ts) or a supply wagon (supply.ts): it has no mind of its own, and is moved for it */
  engine?: 'ram' | 'wagon';
  /** summons already called, as a bit per entry */
  phase?: number;
  enraged?: boolean;
  /** winds up and charges (Tuskarr the Bristled) */
  charger?: boolean;
  charge?: Charge;
  /** has already got back up once */
  rose?: boolean;
  /** marked by the Restless Dead challenge: its grave heaves when it falls (heroic.ts) */
  restless?: boolean;
  /** one of a Rival Expedition on a Heroic run: which of the run's two (expeditions.ts) */
  expedition?: number;
  /** marked by the Spiteful Dead challenge: the ground where it falls turns on the party (heroic.ts) */
  spiteful?: boolean;
  /** a thorn briar: the one it holds rooted and silenced until it is cut down (Mother Thistle) */
  briar?: number;
  /** a mirror image of a boss (the Pale Seer): whose image it is. It never casts, and one blow shatters it */
  image?: number;
  /** the dungeon it was spawned in */
  dungeon?: string;
  /** companions: whom they follow, and their place in the party */
  leader?: number;
  slot?: number;
  invulnerable?: boolean;
  look?: { body: string; trim: string; weapon?: string; helm?: boolean | 'hood'; bones?: boolean };
  title?: string;
  /** someone in a rival company: who they are for good (`RivalMember.id`) */
  rival?: string;
  abilities: string[];
  /** specialization lines, for heroes, soldiers and guards */
  specs?: Specs;
  /** realm abilities bought (the player's) */
  ras?: RealmAbilities;
}

export interface PartyMember {
  role: Role;
  name: string;
  /**
   * The home dungeon (its id) whose boss this hireling first helped bring down. It is theirs for
   * good, and shows as an epithet after the name: see `epithet` in dungeon.ts.
   */
  deed?: string;
  /** what the hero has handed them, by slot (`companionGear.ts`) */
  gear?: Partial<Record<Slot, Item>>;
  /** at most two, the first earned */
  traits?: TraitId[];
  /** what they have lived through, toward traits; `fights` is in a row without falling */
  tally?: { fights: number; falls: number; bosses: number; keeps: number; healed: number };
  /** what they remember of their adventures with the hero, as short ids, each once (`memories.ts`) */
  memories?: string[];
  /** fights against something no easy kill for the hero that they came through on their feet (`memories.ts`) */
  shared?: number;
}

interface TaskPay {
  xp: number;
  copper: number;
}

/** The Taskmaster's usual work: kill so many of one kind of monster. */
export interface Cull extends TaskPay {
  kind: 'cull';
  mob: string;
  mobName: string;
  need: number;
  have: number;
  zone: string;
}

/** A scouting contract: go to a named lookout on the gate road, look from its stake, and come back. */
export interface Survey extends TaskPay {
  kind: 'survey';
  /** the lookout's name */
  place: string;
  /** where its stake stands */
  x: number;
  z: number;
  /** compass point from the town, and roughly how far along the road */
  heading: string;
  metres: number;
  /** which shoulder of the road the stake is on, going out */
  side: 'left' | 'right';
  /** the hero has stood at the stake and looked: only the report is left to make */
  seen: boolean;
}

/** A price on one named monster: hunt it down where it was last seen, and come back for the purse. */
export interface Bounty extends TaskPay {
  kind: 'bounty';
  /** the named monster's name, and what kind of monster it is */
  target: string;
  /** its kind, by id and by name */
  mob: string;
  mobName: string;
  level: number;
  /** where its lair is: where it stands, and where it is raised again after a reload */
  lair: { x: number; z: number };
  /** roughly where it was last seen, and the place's name ("near the Tower of …", "in Barrow Moor") */
  x: number;
  z: number;
  place: string;
  /** it is dead by the hero's hand: only the purse is left to collect */
  done: boolean;
}

/** A relic to recover: search a ruin of the homeland, fight off its guardians, and bring the relic home. */
export interface Relic extends TaskPay {
  kind: 'relic';
  /** the ruin, by id and by name, and what is to be found there */
  ruin: string;
  ruinName: string;
  relic: string;
  /** where in the ruin to search */
  x: number;
  z: number;
  /** compass point of the ruin from the town */
  heading: string;
  /** the guardians are beaten and the relic is in hand: only the Taskmaster is left */
  found: boolean;
}

/** A farm to defend: reach it before the raiders, then hold it against their waves. */
export interface Defence extends TaskPay {
  kind: 'defence';
  /** the farm, by its place in the world's farms, and by name; and where its mill stands */
  farm: number;
  farmName: string;
  x: number;
  z: number;
  /** compass point of the farm from the town */
  heading: string;
  /** how long, in seconds of play, the hero has to reach it; and the `played` time they must by */
  arrive: number;
  deadline: number;
  /** how many waves come, and how many are beaten */
  waves: number;
  wave: number;
  /** on the way, holding the farm, or every wave beaten and only the Taskmaster left */
  stage: 'travel' | 'hold' | 'won';
}

/** A hero has one task at a time. */
export type Task = Cull | Survey | Bounty | Relic | Defence;

/** A hero's history with an enemy realm's elite company: who they are, and how it has gone. */
/**
 * Someone in a rival company, as this hero knows them (src/game/rivals.ts). The tallies are
 * personal: a blow from someone else in the company, or a wipe, is not theirs.
 */
export interface RivalMember {
  name: string;
  cls: string;
  level: number;
  /** who they are for good: realm, company and place in it (`memberId`) */
  id?: string;
  /** times they have dealt this hero the killing blow */
  beat?: number;
  /** times they have fallen with this hero's party having a hand in it */
  fell?: number;
  /** how the last meeting between them ended: on which day of the hero's, and near what */
  last?: { what: 'beat' | 'fell'; day: number; where?: string };
}

export interface RivalRecord {
  realm: RealmId;
  company: string;
  roster: RivalMember[];
  /** times the company has killed this hero */
  kills: number;
  /** times this hero has helped wipe it out */
  wipes: number;
  /** its kills since it was last wiped out, 0 to 5 */
  streak: number;
}

export interface CharSave {
  version: number;
  id: string;
  name: string;
  realm: RealmId;
  race: RaceId;
  cls: ClassId;
  level: number;
  xp: number;
  copper: number;
  rp: number;
  /** Stable site IDs of keeps this hero helped capture. */
  campaignRibbons: string[];
  /** The lookouts this hero has surveyed and been paid for. The Taskmaster wants each looked at once. */
  surveyed: string[];
  found: string[];
  /** specialization line levels */
  specs: Specs;
  /** a free respec, given to heroes from before specialization lines */
  freeRespec?: boolean;
  /** realm abilities bought, by level */
  ras: RealmAbilities;
  /** companions hired, who travel and fight with the hero */
  party: PartyMember[];
  equip: Record<Slot, Item>;
  bag: Item[];
  potions: { health: number; power: number };
  hotbar: (string | null)[];
  /** saved builds (src/game/builds.ts): up to three places, `null` for an empty one */
  builds: (Build | null)[];
  x: number;
  z: number;
  kills: number;
  realmKills: number;
  deaths: number;
  task: Task | null;
  /** until when, in `played` seconds, the homeland's farm lies plundered after a defence was lost */
  farmQuiet: number;
  /** the enemy companies this hero has a history with, one per realm */
  rivals: RivalRecord[];
  /** a title the hero has earned, shown with the name (src/game/rivals.ts) */
  title?: string;
  /** Veteran monsters: harder fights against monsters, better pay (src/game/veteran.ts) */
  veteran: boolean;
  beacon: 'available' | 'warning' | 'lit';
  /** the creatures this hero has met, by kind (src/game/bestiary.ts) */
  bestiary: Bestiary;
  created: number;
  played: number;
}

export type GameEvent =
  | { type: 'swing'; id: number; target: number; style?: string }
  | { type: 'dmg'; id: number; src: number; amount: number; crit: boolean; school: string; result: 'hit' | 'miss' | 'parry' | 'block' | 'evade' | 'resist' }
  | { type: 'heal'; id: number; src: number; amount: number; tick?: boolean; /** the healing spell, if one did it */ ab?: string }
  | { type: 'castStart'; id: number; ab: string }
  /** a cast over: `ok` if it went off; `by`, for a broken one, whoever broke it, when the simulation knows */
  | { type: 'castEnd'; id: number; ab: string; ok: boolean; by?: number }
  /** an instant ability goes off (spells and shots end with castEnd instead) */
  | { type: 'ability'; id: number; ab: string; target?: number }
  | { type: 'projectile'; from: number; to: number; school: string; /** the spell, when one was cast */ ab?: string; /** false when it was resisted or missed */ hit?: boolean; distortion?: 'mark' | 'collapse' }
  | { type: 'aoe'; x: number; z: number; r: number; school: string; id: number; /** the ability, so some can have their own art */ ab?: string }
  /** a charger paws the ground, locks its aim, rushes, or stands winded */
  | { type: 'charge'; id: number; stage: 'windup' | 'aim' | 'rush' | 'winded' }
  | { type: 'death'; id: number }
  | { type: 'discover'; name: string }
  | { type: 'levelup'; level: number }
  /** an item into the backpack (or lost from a full one), or a draught picked up */
  | { type: 'loot'; rarity: number; potion?: boolean; lost?: boolean }
  /** the task in hand: its last requirement met, or paid for */
  | { type: 'task'; stage: 'done' | 'paid' }
  /** a new realm level; `rank` when it is a new realm rank as well */
  | { type: 'realmUp'; rank: boolean }
  /** a new ability learned */
  | { type: 'learn'; ab: string }
  | { type: 'capture'; keep: number; realm: Team; /** who held it before */ from?: Team }
  /** a realm has held no keep long enough that its crown can be taken */
  | { type: 'crownExposed'; realm: number }
  /** a realm has taken another's crown and won the campaign */
  | { type: 'crownTaken'; realm: number; from: number }
  /** a keep the hero is patron of is under attack */
  | { type: 'keepAlarm'; keep: number }
  | { type: 'breach'; keep: number }
  | { type: 'spawn'; id: number }
  | { type: 'despawn'; id: number }
  | { type: 'buff'; id: number; name: string; ab?: string }
  | { type: 'breath'; id: number; amount: number }
  | { type: 'song'; id: number; ab: string; reinforced?: boolean }
  /** someone raises their voice: a war cry, a boss's words, a rage */
  | { type: 'shout'; id: number; kind: ShoutKind };

/** What a shout is: a warband storming or forming up, falling back, a monster's words, or its rage. */
export type ShoutKind = 'charge' | 'rally' | 'retreat' | 'say' | 'enrage';

export type LogKind = 'hit-out' | 'hit-in' | 'miss' | 'spell' | 'heal' | 'xp' | 'loot' | 'system' | 'realm' | 'chat' | 'say' | 'error' | 'death';
