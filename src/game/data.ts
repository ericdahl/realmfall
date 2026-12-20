/** Static game data: classes, abilities, monsters, item bases and progression curves. */
import type { RealmId } from './geo';

/** What a class does in a fight. Every realm has one class of each. */
export type Role = 'tank' | 'archer' | 'caster' | 'healer' | 'stealther' | 'singer';
/** Roles that fight in warbands and garrisons, in the order they're drawn. */
export const ROLES: Role[] = ['tank', 'archer', 'caster', 'healer'];
export const ALL_ROLES: Role[] = [...ROLES, 'stealther', 'singer'];
export type ClassId =
  | 'warden' | 'yeoman' | 'wizard' | 'cleric' // Valmora
  | 'thornguard' | 'ranger' | 'mistweaver' | 'druid' // Eldwyn
  | 'huskarl' | 'hunter' | 'runecarver' | 'seer' // Hroth
  | 'cutthroat' | 'shade' | 'nightwolf' // stealth, one per realm
  | 'minstrel' | 'bard' | 'skald'; // song, one per realm
export type StatId = 'str' | 'con' | 'dex' | 'int' | 'pie';
export const STATS: StatId[] = ['str', 'con', 'dex', 'int', 'pie'];
export const STAT_NAMES: Record<StatId, string> = { str: 'Strength', con: 'Constitution', dex: 'Dexterity', int: 'Intelligence', pie: 'Piety' };

export type WeaponKind =
  | 'sword' | 'axe' | 'dagger' | 'bow' | 'staff' | 'mace'
  | 'spear' | 'halberd' | 'greatsword' | 'greataxe' // realm weapons for frontline fighters
  | 'claws' | 'fangs' | 'fists' | 'branch' | 'spores';
export interface WeaponDef {
  /** seconds between swings */
  speed: number;
  /** metres of reach, beyond both bodies */
  range: number;
  verb: string;
  noun: string;
  ranged?: boolean;
  /** held in both hands, so there is no shield */
  twoHanded?: boolean;
  /** an item of this kind does this much more damage per second than the level's usual weapon */
  dps?: number;
  /** classes that may wield it besides those it is the starting weapon of */
  wielders?: ClassId[];
}
/**
 * Every weapon does the same damage per second at a level and quality, so a slower one hits harder
 * each swing. Two-handers do 15% more, for the shield they give up: its block chance and the
 * shield styles. The spear keeps the shield and the sword's damage, and reaches further.
 */
export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  sword: { speed: 3.4, range: 3.6, verb: 'attack', noun: 'sword' },
  axe: { speed: 3.6, range: 3.6, verb: 'attack', noun: 'axe' },
  dagger: { speed: 2.6, range: 3.2, verb: 'stab', noun: 'daggers' },
  bow: { speed: 4.2, range: 38, verb: 'shoot', noun: 'bow', ranged: true },
  staff: { speed: 4.0, range: 3.8, verb: 'attack', noun: 'staff' },
  mace: { speed: 3.6, range: 3.6, verb: 'attack', noun: 'mace' },
  spear: { speed: 3.6, range: 5.2, verb: 'attack', noun: 'spear', wielders: ['thornguard'] },
  halberd: { speed: 4.4, range: 4.6, verb: 'attack', noun: 'halberd', twoHanded: true, dps: 1.15, wielders: ['warden'] },
  greatsword: { speed: 4.0, range: 4.2, verb: 'attack', noun: 'greatsword', twoHanded: true, dps: 1.15, wielders: ['huskarl'] },
  greataxe: { speed: 4.8, range: 4.0, verb: 'attack', noun: 'greataxe', twoHanded: true, dps: 1.15, wielders: ['huskarl'] },
  claws: { speed: 3.0, range: 3.4, verb: 'claws', noun: 'claws' },
  fangs: { speed: 3.0, range: 3.4, verb: 'bites', noun: 'fangs' },
  fists: { speed: 3.8, range: 4.4, verb: 'pummels', noun: 'fists' },
  branch: { speed: 4.4, range: 4.6, verb: 'lashes', noun: 'branches' },
  spores: { speed: 3.2, range: 3.4, verb: 'stings', noun: 'touch' },
};
/** The realm weapons, which only their realm's frontline fighters can take up. */
export const REALM_WEAPONS = ['spear', 'halberd', 'greatsword', 'greataxe'] as const satisfies readonly WeaponKind[];

/** Whether a class can fight with this kind of weapon: its own, or a realm weapon made for it. */
export function canWield(cls: ClassId, kind: WeaponKind) {
  return CLASSES[cls].weapon === kind || !!WEAPONS[kind].wielders?.includes(cls);
}

/** The classes that can take up a weapon, as a player would say it: "Huskarls". */
export function wieldersText(kind: WeaponKind) {
  const who = CLASS_IDS.filter((c) => canWield(c, kind)).map((c) => `${CLASSES[c].name}s`);
  return who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0] ?? 'nobody';
}

export type ArmorType = 'plate' | 'chain' | 'leather' | 'cloth';
export const ARMOR_MUL: Record<ArmorType, number> = { plate: 1, chain: 0.85, leather: 0.62, cloth: 0.35 };

export interface ClassDef {
  id: ClassId;
  name: string;
  realm: RealmId;
  arch: Role;
  /** a few words for the class picker */
  role: string;
  desc: string;
  hpPerLevel: number;
  powerStat: 'int' | 'pie' | null;
  base: Record<StatId, number>;
  growth: Record<StatId, number>;
  weapon: WeaponKind;
  armor: ArmorType;
  parry: number;
  block: number;
  evade: number;
  /** multiplier on melee swings */
  melee: number;
}

type Template = Omit<ClassDef, 'id' | 'name' | 'realm' | 'arch' | 'role' | 'desc'>;
const TEMPLATES: Record<Role, Template> = {
  tank: {
    hpPerLevel: 21, powerStat: null,
    base: { str: 60, con: 55, dex: 45, int: 30, pie: 35 }, growth: { str: 2.5, con: 2, dex: 1, int: 0, pie: 0.5 },
    weapon: 'sword', armor: 'plate', parry: 0.09, block: 0.14, evade: 0.03, melee: 1.25,
  },
  archer: {
    hpPerLevel: 15, powerStat: null,
    base: { str: 45, con: 45, dex: 60, int: 30, pie: 35 }, growth: { str: 1, con: 1.5, dex: 2.5, int: 0, pie: 0.5 },
    weapon: 'bow', armor: 'leather', parry: 0.04, block: 0, evade: 0.12, melee: 0.5,
  },
  caster: {
    hpPerLevel: 11, powerStat: 'int',
    base: { str: 30, con: 40, dex: 50, int: 65, pie: 35 }, growth: { str: 0, con: 1, dex: 1, int: 3, pie: 0 },
    weapon: 'staff', armor: 'cloth', parry: 0, block: 0, evade: 0.04, melee: 0.55,
  },
  stealther: {
    hpPerLevel: 14, powerStat: null,
    base: { str: 50, con: 45, dex: 60, int: 30, pie: 35 }, growth: { str: 1.5, con: 1.5, dex: 2, int: 0, pie: 0.5 },
    weapon: 'dagger', armor: 'leather', parry: 0.06, block: 0, evade: 0.12, melee: 1.15,
  },
  singer: {
    hpPerLevel: 15, powerStat: 'pie',
    base: { str: 50, con: 48, dex: 45, int: 30, pie: 58 }, growth: { str: 1.5, con: 1.5, dex: 0.5, int: 0, pie: 2 },
    weapon: 'sword', armor: 'chain', parry: 0.06, block: 0, evade: 0.05, melee: 1,
  },
  healer: {
    hpPerLevel: 16, powerStat: 'pie',
    base: { str: 45, con: 50, dex: 40, int: 30, pie: 65 }, growth: { str: 1, con: 1.5, dex: 0.5, int: 0, pie: 2.5 },
    weapon: 'mace', armor: 'chain', parry: 0.03, block: 0.1, evade: 0.03, melee: 1.15,
  },
};

function cls(id: ClassId, name: string, realm: RealmId, arch: Role, role: string, desc: string, over: Partial<Template> = {}): ClassDef {
  return { id, name, realm, arch, role, desc, ...TEMPLATES[arch], ...over };
}

export const CLASSES: Record<ClassId, ClassDef> = {
  // Valmora
  warden: cls('warden', 'Warden', 0, 'tank', 'Sword and shield', 'Heavy armour, a shield and a chain of sword styles. Parries open Riposte; Slash opens Backhand, and Backhand opens Executioner.'),
  yeoman: cls('yeoman', 'Yeoman', 0, 'archer', 'Longbow', 'Leather, a longbow and a soldier’s patience. Draw times are long and any hit spoils the shot, so open from range and snare whatever runs at you.'),
  wizard: cls('wizard', 'Wizard', 0, 'caster', 'Fire, frost and storm', 'Cloth robes and a book of fire. Hits for more than anyone, but a single blow interrupts a spell. Root and Frost Lance keep things at a distance.'),
  cleric: cls('cleric', 'Cleric', 0, 'healer', 'Healing and holy wrath', 'Chain mail, a mace and a prayer for every occasion. Heals itself and its realm-mates, stuns, and smites from range.'),
  // Eldwyn
  thornguard: cls('thornguard', 'Thornguard', 1, 'tank', 'Sword, shield and briars', 'A warden of the deep wood. Sword styles and a shield like any knight, but its skin grows thorns that hurt whoever strikes it, and the briars hold fast what tries to run.', { parry: 0.1, block: 0.13 }),
  ranger: cls('ranger', 'Ranger', 1, 'archer', 'Bow and glamour', 'A forest archer who fights with light and illusion as much as arrows: dazzles the enemy so it misses, then slips away.', { evade: 0.13 }),
  mistweaver: cls('mistweaver', 'Mistweaver', 1, 'caster', 'Light, void and mana', 'Weaves light into lances and the void into hunger. Void spells drain life back to the caster; mana spells root, ward and surge.'),
  druid: cls('druid', 'Druid', 1, 'healer', 'Healing and the wild', 'Heals with the patience of the forest and stings with its wrath: swarms, entangling roots and a staff instead of a shield.', { weapon: 'staff', block: 0, parry: 0.06 }),
  // Hroth
  huskarl: cls('huskarl', 'Huskarl', 2, 'tank', 'Axe, shield and fury', 'An axe and a round shield. Axe styles bleed and split skulls, and Fury trades armour for blood: Berserk, War Cry and a refusal to fall.', { weapon: 'axe', block: 0.12, melee: 1.3 }),
  hunter: cls('hunter', 'Hunter', 2, 'archer', 'Bow', 'A Hroth bow in the snow. Long draws, crippling arrows and the hardiness to outlast what it hunts.'),
  runecarver: cls('runecarver', 'Runecarver', 2, 'caster', 'Runes, frost and darkness', 'Carves runes that bind and burst, freezes what comes close, and drinks the life of its enemies through the dark.'),
  // stealth
  cutthroat: cls('cutthroat', 'Cutthroat', 0, 'stealther', 'Daggers, shadows and poison', 'Works the alleys of the river kingdom: hides, opens from behind with Ambush or Garrote, and coats its daggers in poisons that bleed, slow and numb.'),
  shade: cls('shade', 'Shade', 1, 'stealther', 'Daggers, shadows and night', 'Half in the mists: hides, opens from behind, then blinds and dances out of reach with the night’s own tricks.'),
  nightwolf: cls('nightwolf', 'Nightwolf', 2, 'stealther', 'Daggers, shadows and savagery', 'Hunts the fjords after dark: hides, pounces on its prey, and tears it open in a frenzy.', { melee: 1.2 }),
  seer: cls('seer', 'Seer', 2, 'healer', 'Healing, storm and augury', 'Heals, calls lightning down on the realm’s enemies, and reads the fates for haste and foresight.'),
  // song
  minstrel: cls('minstrel', 'Minstrel', 0, 'singer', 'Blade, ballads and guile', 'A sword, a lute and a quick tongue. Its Road Song speeds the whole company between fights, one note puts an enemy to sleep on the spot, and another makes a foe forget whom it was chasing.'),
  bard: cls('bard', 'Bard', 1, 'singer', 'Songs, lullabies and mending', 'The voice of the deep wood: the longest lullabies in any realm, for one enemy or a whole pack, songs that speed and restore the company, and a little healing. No weapon to speak of, and little use alone.', { weapon: 'staff', armor: 'leather', hpPerLevel: 13, melee: 0.75, parry: 0.03, evade: 0.07, base: { str: 38, con: 45, dex: 48, int: 30, pie: 65 }, growth: { str: 0.5, con: 1.5, dex: 1, int: 0, pie: 2.5 } }),
  skald: cls('skald', 'Skald', 2, 'singer', 'Axe, battlesongs and warcries', 'Fights in the line with an axe and sings while doing it. No lullabies: a Skald shouts spells down, bellows from range, and rouses every mesmerized friend within earshot.', { weapon: 'axe', hpPerLevel: 17, melee: 1.1, parry: 0.08 }),
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const classesOf = (realm: RealmId) => CLASS_IDS.filter((c) => CLASSES[c].realm === realm);
export const classFor = (realm: RealmId, role: Role) => CLASS_IDS.find((c) => CLASSES[c].realm === realm && CLASSES[c].arch === role)!;
/** Each realm has a small, a medium and a large people. Any of them can take up any of their realm's classes. */
export type RaceId =
  | 'hearthling' | 'valmoran' | 'ironborn' // Valmora
  | 'thistlekin' | 'eldwynn' | 'barkborn' // Eldwyn
  | 'rimeling' | 'hrothi' | 'troll'; // Hroth
export type RaceSize = 'small' | 'medium' | 'large';
export interface RaceDef {
  id: RaceId;
  name: string;
  realm: RealmId;
  size: RaceSize;
  desc: string;
  /** a line of lore for the race picker */
  lore: string;
  /** added to the class's stats; each race's add up to nothing */
  stats: Partial<Record<StatId, number>>;
  /** classes it is suited to, for the race picker */
  suits: ClassId[];
}
const race = (id: RaceId, name: string, realm: RealmId, size: RaceSize, stats: Partial<Record<StatId, number>>, suits: ClassId[], desc: string, lore: string): RaceDef =>
  ({ id, name, realm, size, stats, suits, desc, lore });
export const RACES: Record<RaceId, RaceDef> = {
  hearthling: race('hearthling', 'Hearthling', 0, 'small', { str: -4, con: 6, dex: 4, int: -4, pie: -2 }, ['yeoman', 'cutthroat', 'cleric'],
    'Stout little hill folk who keep the river kingdom’s farms and inns. Hard to knock down and harder to frighten.',
    'First to the table, last to flee'),
  valmoran: race('valmoran', 'Valmoran', 0, 'medium', {}, ['warden', 'wizard', 'cleric'],
    'The people of the river kingdom: knights, scholars and priests, good at whatever they are trained to.',
    'Sworn to the river and the old oaths'),
  ironborn: race('ironborn', 'Ironborn', 0, 'large', { str: 8, con: 6, dex: -6, int: -4, pie: -4 }, ['warden', 'cleric'],
    'Giant-blooded mountain folk, head and shoulders above the crowd. Strong as an ox and nearly as patient.',
    'Quarried, some say, not born'),
  thistlekin: race('thistlekin', 'Thistlekin', 1, 'small', { str: -8, con: -4, dex: 6, int: 6 }, ['mistweaver', 'ranger', 'shade'],
    'Knee-high forest folk with ears like leaves and eyes like lanterns. Quick of hand and quicker of wit.',
    'Born under foxglove, raised on dew'),
  eldwynn: race('eldwynn', 'Eldwynn', 1, 'medium', { str: -4, con: -2, dex: 2, int: 4 }, ['ranger', 'mistweaver', 'druid'],
    'Tall, slender folk of the deep wood, long-lived and long-eared, at home with bow and glamour.',
    'They remember when the wood was young'),
  barkborn: race('barkborn', 'Barkborn', 1, 'large', { str: 6, con: 8, dex: -8, int: -4, pie: -2 }, ['thornguard', 'druid'],
    'Tree-blooded giants with bark for skin and moss in their hair. Slow to anger and very hard to fell.',
    'A hundred winters is a short nap'),
  rimeling: race('rimeling', 'Rimeling', 2, 'small', { str: -6, con: -2, dex: 6, int: 2 }, ['hunter', 'nightwolf', 'runecarver'],
    'Wiry snow-goblins of the northern caves, pale blue and sharp-eared. Nimble, crafty and hard to pin down.',
    'The cave-dark is their birthright'),
  hrothi: race('hrothi', 'Hrothi', 2, 'medium', { str: 2, con: 2, int: -2, pie: -2 }, ['huskarl', 'hunter', 'seer'],
    'The fur-clad people of the fjords: raiders, hunters and storm-readers.',
    'Every oar-stroke ends in a saga'),
  troll: race('troll', 'Troll', 2, 'large', { str: 10, con: 8, dex: -8, int: -8, pie: -2 }, ['huskarl', 'seer'],
    'Hulking, stone-grey and tusked, the trolls of Hroth stand a head taller than anyone. What they lack in grace they make up in sheer weight.',
    'Old as the fjord stones, and as stubborn'),
};
export const RACE_IDS = Object.keys(RACES) as RaceId[];
export const racesOf = (realm: RealmId) => RACE_IDS.filter((r) => RACES[r].realm === realm);
/** The medium race of a realm, which heroes from before races become. */
export const defaultRace = (realm: RealmId) => racesOf(realm).find((r) => RACES[r].size === 'medium')!;

/** The class a hero of the four classes before realm classes became in each realm. */
export const OLD_CLASS_ROLE: Record<string, Role> = { warden: 'tank', ranger: 'archer', runecaller: 'caster', cleric: 'healer' };

/** endu: extra endurance regained per second. power: extra power regained per second, as a share of the maximum. hit: added to the chance to hit (dazzles are negative). haste: faster swings and casts. */
export type BuffStat = 'dmg' | 'berserk' | 'armor' | 'evade' | 'speed' | 'endu' | 'sprint' | 'hearth' | 'hit' | 'haste' | 'power';

export type EffectDef =
  | { type: 'stun'; dur: number }
  | { type: 'root'; dur: number }
  | { type: 'mez'; dur: number; perLevel?: number } // can’t move or act; any damage ends it. dur + perLevel × the line’s level
  | { type: 'cure'; dur: 0 } // wakes a mesmerized ally
  | { type: 'snare'; dur: number; value: number }
  | { type: 'dot'; dur: number; value: number; name?: string } // fraction of the hit, per second
  | { type: 'hot'; dur: number; value: number; name?: string } // heal coefficient per tick
  /** perLevel: added to value for each level of the ability’s line. travel: drops off anyone in a fight and comes back six seconds after it. */
  | { type: 'buff'; dur: number; stat: BuffStat; value: number; name: string; perLevel?: number; travel?: boolean }
  | { type: 'silence'; dur: number } // stops a spell or bow draw and any new one
  | { type: 'forget'; dur: 0 } // the target loses track of whom it was fighting
  | { type: 'absorb'; dur: number; value: number; name?: string }
  | { type: 'restore'; dur: 0; value: number; what?: 'endu' | 'hp' | 'power' } // at once: endurance in points, health and power as a share of the maximum
  | { type: 'purge'; dur: 0 } // breaks stuns, mesmerizes, roots, snares, damage over time and debuffs
  | { type: 'freedom'; dur: number; name?: string } // clears and wards off snares and roots
  | { type: 'thorns'; dur: number; value: number } // share of melee damage taken that hurts the attacker
  | { type: 'hide'; dur: 0 } // step into the shadows (or out of them)
  | { type: 'vanish'; dur: 0 } // hide even in a fight, and shake off whoever was after you
  | { type: 'imbue'; dur: number; name: string; proc: EffectDef } // every melee hit lands proc on the target
  | { type: 'step'; dur: 0 } // the caster appears behind the target
  | { type: 'focus'; dur: number }
  | { type: 'taunt'; dur: number };

export interface AbilityDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** the level its specialization line must reach */
  level: number;
  /** style: modifies the next swing. shot/spell: cast or drawn. instant: happens at once. */
  kind: 'style' | 'shot' | 'spell' | 'instant';
  costType: 'endu' | 'power';
  cost: number; // endurance: flat. power: percent of max power
  cast?: number;
  cd?: number;
  range?: number;
  target: 'enemy' | 'self' | 'ally' | 'pbaoe' | 'pbaoeAlly' | 'enemyAoe';
  radius?: number;
  /** Stationary point-blank blast. The budget is measured in full-strength hits. */
  falloff?: { core: number; edge: number; budget: number };
  school: 'melee' | 'ranged' | 'fire' | 'cold' | 'energy' | 'holy' | 'nature' | 'void' | 'light';
  /** style or shot: multiplier added to the swing */
  bonus?: number;
  /** spell damage or heal: a + b * level */
  power?: [number, number];
  heal?: boolean;
  /** pos side: beside or behind a target that faces you. pos behind: behind it, whatever it faces. stealth: only from hiding. */
  req?: { pos?: 'behind' | 'side'; after?: 'parry' | 'block' | 'evade'; follow?: string; shield?: boolean; stealth?: boolean };
  /** using it doesn't bring you out of hiding */
  keepsHidden?: boolean;
  /** usable while stunned or mesmerized */
  whileStunned?: boolean;
  effects?: EffectDef[];
  /** weapon damage that ignores armour */
  pierce?: boolean;
  /** share of the damage dealt that heals the caster */
  drain?: number;
  /** spell can be cast while moving (instants always can) */
  noInterrupt?: boolean;
  /** a song: using it starts it, using it again stops it, and while it plays its effects are renewed on every realm-mate in earshot */
  song?: boolean;
}

/** How far a song carries, how often it renews what it gives, and how long that lasts once out of earshot. */
export const SONG_RADIUS = 25;
export const SONG_PULSE = 3;
export const SONG_HOLD = 5;
export const BATTLESONG = { cooldown: 6, iron: 0.11, hearth: 0.07 };
export function berserkIntensity(e: { hp: number; maxHp: number }) {
  return Math.max(0, Math.min(1, (0.7 - e.hp / e.maxHp) / 0.4));
}
export function berserkBonus(e: { hp: number; maxHp: number }, peak: number) {
  return 0.18 + (peak - 0.18) * berserkIntensity(e);
}
export const TIMED_GUARD = { duration: 0.8, cue: 0.65, reuse: 12, counter: 3, bonus: 0.15 };
/** Seconds a parry, block or evade keeps a reactive style (Riposte, Shield Slam) open. */
export const REACTIVE_WINDOW = 5;
export const BRIARS = { max: 3, interval: 1, duration: 8, bonus: 0.05 };
export const FOCUS_RUNE = { radius: 3, duration: 8, haste: 0.08 };
export const offensiveRune = (id: string) => id === 'rune_bolt' || id === 'great_rune';
export function abilityDescription(ab: AbilityDef, cls?: ClassId) {
  if (cls === 'runecarver' && ab.id === 'focus') {
    return 'Protects your next spell from hits. For 8s, start Rune Bolt or Great Rune within 3 m of your rune to cast 8% faster. Moving still interrupts.';
  }
  if (cls === 'skald' && (ab.id === 'gash' || ab.id === 'skullsplitter')) {
    const when = ab.id === 'gash' ? 'Until you learn Skullsplitter, landing Gash' : 'Landing Skullsplitter';
    return ab.desc + ' ' + when + ' strengthens the next pulse of Iron or Hearth if already singing. Once every 6s.';
  }
  return ab.desc;
}
export const DISTORTION = { duration: 5, bonus: 0.12 };
export const EMBERS = { max: 3, duration: 6, bonus: 0.04 };
export const HEARTH = { threshold: 0.4, ward: 0.06, duration: 4, cooldown: 25, name: 'Hearth Ward' };
export const BREATH = { saving: 0.35, seconds: 3, refund: 10, cooldown: 12 };
/** Seconds after dealing or taking damage before a travel song speeds you again. */
export const TRAVEL_SONG_DELAY = 6;

/** A mesmerize lasts MEZ_BASE + MEZ_PER_LEVEL × its line’s level seconds: 30 with the line at 20. */
export const MEZ_BASE = 16;
export const MEZ_PER_LEVEL = 0.7;
/** After a mesmerize ends, however it ends, the target can’t be mesmerized again for this long. */
export const MEZ_IMMUNITY = 60;

// Fraction of one full hit before the group limit, shared with the caster AI.
export function blastWeight(ab: AbilityDef, distance: number) {
  const r = ab.radius ?? 8, profile = ab.falloff;
  if (distance > r) return 0;
  if (!profile || distance <= profile.core) return 1;
  return 1 - (distance - profile.core) / (r - profile.core) * (1 - profile.edge);
}

export const ABILITIES: Record<string, AbilityDef> = {
  // Warden (Blades, Shields, Defence)
  slash: { id: 'slash', name: 'Slash', icon: 'sword', desc: 'A heavy cut. Opens Backhand.', level: 1, kind: 'style', costType: 'endu', cost: 5, target: 'enemy', school: 'melee', bonus: 0.45 },
  shield_bash: { id: 'shield_bash', name: 'Shield Bash', icon: 'shield', desc: 'Stuns the target for 3 seconds and interrupts any spell. Needs a shield.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 20, range: 4, target: 'enemy', school: 'melee', bonus: -0.5, req: { shield: true }, effects: [{ type: 'stun', dur: 3 }] },
  riposte: { id: 'riposte', name: 'Riposte', icon: 'riposte', desc: 'After a parry, counter within 5s. Otherwise press to guard for 0.8s (12s reuse). Block or parry a melee attack in time, then press again within 3s for one +15% Riposte. Guard does not raise defence chances.', level: 1, kind: 'style', costType: 'endu', cost: 4, target: 'enemy', school: 'melee', bonus: 1.3, req: { after: 'parry' } },
  backhand: { id: 'backhand', name: 'Backhand', icon: 'chain', desc: 'Follows Slash. Hits hard and slows the target by 35% for 8 seconds. Opens Executioner.', level: 4, kind: 'style', costType: 'endu', cost: 6, target: 'enemy', school: 'melee', bonus: 0.95, req: { follow: 'slash' }, effects: [{ type: 'snare', dur: 8, value: 0.35 }] },
  rally: { id: 'rally', name: 'Rally', icon: 'banner', desc: '+25% armour for 30 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 10, cd: 60, target: 'self', school: 'melee', effects: [{ type: 'buff', dur: 30, stat: 'armor', value: 0.25, name: 'Rally' }] },
  flank_cut: { id: 'flank_cut', name: 'Flank Cut', icon: 'flank', desc: 'From the side or behind: a deep cut that bleeds for 10 seconds.', level: 8, kind: 'style', costType: 'endu', cost: 7, target: 'enemy', school: 'melee', bonus: 1.4, req: { pos: 'side' }, effects: [{ type: 'dot', dur: 10, value: 0.06 }] },
  executioner: { id: 'executioner', name: 'Executioner', icon: 'axe', desc: 'Follows Backhand. A brutal finishing blow.', level: 12, kind: 'style', costType: 'endu', cost: 8, target: 'enemy', school: 'melee', bonus: 2.2, req: { follow: 'backhand' } },
  sweeping_blow: { id: 'sweeping_blow', name: 'Sweeping Blow', icon: 'sweep', desc: 'A wide swing that hits every enemy within 5 metres.', level: 16, kind: 'instant', costType: 'endu', cost: 12, cd: 20, radius: 5, target: 'pbaoe', school: 'melee', bonus: 0.3 },
  shield_slam: { id: 'shield_slam', name: 'Shield Slam', icon: 'slam', desc: 'After you block: slams the target with your shield, stunning it for 2 seconds.', level: 9, kind: 'style', costType: 'endu', cost: 6, target: 'enemy', school: 'melee', bonus: 0.6, req: { after: 'block', shield: true }, effects: [{ type: 'stun', dur: 2 }] },
  bulwark: { id: 'bulwark', name: 'Bulwark', icon: 'bulwark', desc: '+50% armour for 20 seconds, but you move 30% slower.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 90, target: 'self', school: 'melee', effects: [{ type: 'buff', dur: 20, stat: 'armor', value: 0.5, name: 'Bulwark' }, { type: 'buff', dur: 20, stat: 'speed', value: -0.3, name: 'Bulwark (slowed)' }] },
  second_wind: { id: 'second_wind', name: 'Second Wind', icon: 'lungs', desc: 'Restores half your endurance at once.', level: 10, kind: 'instant', costType: 'endu', cost: 0, cd: 120, target: 'self', school: 'melee', effects: [{ type: 'restore', dur: 0, value: 50 }] },
  stand_fast: { id: 'stand_fast', name: 'Stand Fast', icon: 'anchor', desc: 'Breaks snares and roots, and none can hold you for 10 seconds.', level: 15, kind: 'instant', costType: 'endu', cost: 8, cd: 60, target: 'self', school: 'melee', effects: [{ type: 'freedom', dur: 10 }] },
  taunt: { id: 'taunt', name: 'Challenge', icon: 'horn', desc: 'Forces nearby monsters and soldiers to attack you for 6 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 6, cd: 20, target: 'pbaoe', radius: 12, school: 'melee', effects: [{ type: 'taunt', dur: 6 }] },

  // Yeoman and Hunter (Archery, Hunting, Survival)
  aimed_shot: { id: 'aimed_shot', name: 'Aimed Shot', icon: 'arrow', desc: 'A long draw for double damage.', level: 1, kind: 'shot', costType: 'endu', cost: 5, cast: 2.6, range: 40, target: 'enemy', school: 'ranged', bonus: 1.0 },
  crippling_arrow: { id: 'crippling_arrow', name: 'Crippling Arrow', icon: 'snarearrow', desc: 'A quick draw that slows the target by 45% for 10 seconds.', level: 1, kind: 'shot', costType: 'endu', cost: 6, cast: 1.5, range: 40, target: 'enemy', school: 'ranged', bonus: 0.1, effects: [{ type: 'snare', dur: 10, value: 0.45 }] },
  quick_shot: { id: 'quick_shot', name: 'Snap Shot', icon: 'quick', desc: 'An instant shot. Usable in melee.', level: 4, kind: 'instant', costType: 'endu', cost: 7, cd: 8, range: 40, target: 'enemy', school: 'ranged', bonus: 0.2 },
  evasion: { id: 'evasion', name: 'Evasion', icon: 'wind', desc: '+25% chance to evade for 15 seconds.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 60, target: 'self', school: 'ranged', effects: [{ type: 'buff', dur: 15, stat: 'evade', value: 0.25, name: 'Evasion' }] },
  critical_shot: { id: 'critical_shot', name: 'Heart-Seeker', icon: 'crit', desc: 'A four-second draw for four times the damage. Patience.', level: 7, kind: 'shot', costType: 'endu', cost: 10, cast: 4, cd: 12, range: 45, target: 'enemy', school: 'ranged', bonus: 3.0 },
  volley: { id: 'volley', name: 'Volley', icon: 'volley', desc: 'Rains arrows on everything within 8 metres of the target.', level: 12, kind: 'shot', costType: 'endu', cost: 12, cast: 2, cd: 25, range: 40, radius: 8, target: 'enemyAoe', school: 'ranged', bonus: 0.6 },
  piercing_shot: { id: 'piercing_shot', name: 'Piercing Shot', icon: 'pierce', desc: 'A heavy arrow that goes straight through armour.', level: 17, kind: 'shot', costType: 'endu', cost: 10, cast: 2.4, cd: 15, range: 40, target: 'enemy', school: 'ranged', bonus: 1.4, pierce: true },
  pinning_shot: { id: 'pinning_shot', name: 'Pinning Shot', icon: 'pin', desc: 'Pins the target to the ground for 8 seconds. Damage frees it after the first two.', level: 9, kind: 'shot', costType: 'endu', cost: 8, cast: 1.8, cd: 20, range: 40, target: 'enemy', school: 'ranged', bonus: -0.5, effects: [{ type: 'root', dur: 8 }] },
  barbed_arrow: { id: 'barbed_arrow', name: 'Barbed Arrow', icon: 'barb', desc: 'An arrow that makes the target bleed for 12 seconds.', level: 14, kind: 'shot', costType: 'endu', cost: 8, cast: 2, range: 40, target: 'enemy', school: 'ranged', bonus: 0.4, effects: [{ type: 'dot', dur: 12, value: 0.08 }] },
  fleet_foot: { id: 'fleet_foot', name: 'Fleet Foot', icon: 'boot', desc: 'Run 40% faster for 8 seconds.', level: 6, kind: 'instant', costType: 'endu', cost: 10, cd: 45, target: 'self', school: 'ranged', effects: [{ type: 'buff', dur: 8, stat: 'speed', value: 0.4, name: 'Fleet Foot' }] },
  field_dressing: { id: 'field_dressing', name: 'Field Dressing', icon: 'bandage', desc: 'Binds your wounds (or a friend’s), healing over 12 seconds.', level: 16, kind: 'instant', costType: 'endu', cost: 10, cd: 60, range: 6, target: 'ally', school: 'ranged', power: [4, 1.6], heal: true, effects: [{ type: 'hot', dur: 12, value: 1, name: 'Field Dressing' }] },

  // Wizard (Fire, Frost, Storm)
  fire_bolt: { id: 'fire_bolt', name: 'Fire Bolt', icon: 'fire', desc: 'Adds 1 ember (max 3) and renews them for 6s. Spend with Flame Ring or Starfall.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.5, range: 34, target: 'enemy', school: 'fire', power: [9, 5.6] },
  frost_lance: { id: 'frost_lance', name: 'Frost Lance', icon: 'frost', desc: 'Cold damage that slows the target by 50% for 10 seconds.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.1, range: 34, target: 'enemy', school: 'cold', power: [6, 3.6], effects: [{ type: 'snare', dur: 10, value: 0.5 }] },
  root: { id: 'root', name: 'Earthbind', icon: 'root', desc: 'Roots the target in place for 15 seconds. Damage frees it after the first two.', level: 1, kind: 'spell', costType: 'power', cost: 8, cast: 1.6, cd: 12, range: 32, target: 'enemy', school: 'energy', effects: [{ type: 'root', dur: 15 }] },
  stillness: { id: 'stillness', name: 'Stillness', icon: 'mez', desc: 'The air itself holds the target: mesmerized, it can’t move or act for 20 to 30 seconds, longer as Storm rises. Any damage wakes it, and it can’t be mesmerized again for a minute.', level: 6, kind: 'spell', costType: 'power', cost: 9, cast: 3, range: 30, target: 'enemy', school: 'energy', effects: [{ type: 'mez', dur: MEZ_BASE, perLevel: MEZ_PER_LEVEL }] },
  focus: { id: 'focus', name: 'Focus', icon: 'eye', desc: 'Your next spell cannot be interrupted.', level: 4, kind: 'instant', costType: 'power', cost: 3, cd: 30, target: 'self', school: 'energy', effects: [{ type: 'focus', dur: 20 }] },
  arcane_shield: { id: 'arcane_shield', name: 'Rune Ward', icon: 'ward', desc: 'Absorbs damage equal to a third of your life for 20 seconds.', level: 8, kind: 'instant', costType: 'power', cost: 12, cd: 45, target: 'self', school: 'energy', effects: [{ type: 'absorb', dur: 20, value: 0.33 }] },
  flame_ring: { id: 'flame_ring', name: 'Flame Ring', icon: 'ring', desc: 'Instant fire around you (8 m). Spends your embers on each enemy hit for +4% damage per ember.', level: 6, kind: 'instant', costType: 'power', cost: 10, cd: 15, radius: 8, target: 'pbaoe', school: 'fire', power: [8, 4] },
  lightning: { id: 'lightning', name: 'Thunderclap', icon: 'bolt', desc: 'A slow cast that strikes very hard.', level: 12, kind: 'spell', costType: 'power', cost: 11, cast: 3.2, range: 36, target: 'enemy', school: 'energy', power: [16, 10] },
  meteor: { id: 'meteor', name: 'Starfall', icon: 'meteor', desc: 'Fire from the sky on everything within 9 m of the target. Spends your embers on each enemy hit for +4% damage per ember.', level: 15, kind: 'spell', costType: 'power', cost: 16, cast: 3.5, cd: 30, range: 36, radius: 9, target: 'enemyAoe', school: 'fire', power: [14, 7.5] },
  immolate: { id: 'immolate', name: 'Immolate', icon: 'burn', desc: 'Burns for 12s. The first hit adds 1 ember (max 3) and renews them for 6s. Spend with Flame Ring or Starfall.', level: 10, kind: 'spell', costType: 'power', cost: 8, cast: 2, range: 34, target: 'enemy', school: 'fire', power: [4, 2.2], effects: [{ type: 'dot', dur: 12, value: 0.12 }] },
  ice_shard: { id: 'ice_shard', name: 'Ice Shard', icon: 'shard', desc: 'A quick, cheap bolt of ice.', level: 5, kind: 'spell', costType: 'power', cost: 5, cast: 1.4, range: 34, target: 'enemy', school: 'cold', power: [5, 3.2] },
  frost_nova: { id: 'frost_nova', name: 'Frost Nova', icon: 'nova', desc: 'Instant cold around you (7 m) that roots everything it hits for 6 seconds.', level: 10, kind: 'instant', costType: 'power', cost: 10, cd: 25, radius: 7, target: 'pbaoe', school: 'cold', power: [3, 1.5], effects: [{ type: 'root', dur: 6 }] },
  hoarfrost: {
    id: 'hoarfrost', name: 'Hoarfrost', icon: 'hoarfrost', level: 13,
    desc: 'Stand still to shatter the ice around you. Hits can interrupt you. Full damage within 2 m falls to 25% at 6 m. Crowds share at most five full hits.',
    kind: 'spell', target: 'pbaoe', school: 'cold', costType: 'power', cost: 14, cast: 2.2,
    radius: 6, falloff: { core: 2, edge: 0.25, budget: 5 }, power: [10, 6.3],
  },
  hailstorm: { id: 'hailstorm', name: 'Hailstorm', icon: 'hail', desc: 'Hail on everything within 9 m of the target, slowing it by 40% for 8 seconds.', level: 15, kind: 'spell', costType: 'power', cost: 15, cast: 3, cd: 30, range: 36, radius: 9, target: 'enemyAoe', school: 'cold', power: [10, 5.5], effects: [{ type: 'snare', dur: 8, value: 0.4 }] },

  // Cleric (Restoration, Smiting, Enhancement)
  smite: { id: 'smite', name: 'Smite', icon: 'sun', desc: 'Holy damage at range.', level: 1, kind: 'spell', costType: 'power', cost: 6, cast: 2.2, range: 32, target: 'enemy', school: 'holy', power: [7, 4.6] },
  mend: { id: 'mend', name: 'Mend', icon: 'heart', desc: 'Heals you or your target.', level: 1, kind: 'spell', costType: 'power', cost: 8, cast: 2.5, range: 30, target: 'ally', school: 'holy', power: [14, 8], heal: true },
  renew: { id: 'renew', name: 'Renew', icon: 'renew', desc: 'Heals over 12 seconds. Instant.', level: 4, kind: 'instant', costType: 'power', cost: 7, cd: 10, range: 30, target: 'ally', school: 'holy', power: [3, 1.4], heal: true, effects: [{ type: 'hot', dur: 12, value: 1 }] },
  blessing: { id: 'blessing', name: 'Blessing of Arms', icon: 'bless', desc: '+15% damage for you and realm-mates within 20 m, for 10 minutes.', level: 1, kind: 'instant', costType: 'power', cost: 10, cd: 10, radius: 20, target: 'pbaoeAlly', school: 'holy', effects: [{ type: 'buff', dur: 600, stat: 'dmg', value: 0.15, name: 'Blessing of Arms' }] },
  holy_stun: { id: 'holy_stun', name: 'Rebuke', icon: 'stun', desc: 'Stuns the target for 4 seconds.', level: 8, kind: 'instant', costType: 'power', cost: 8, cd: 30, range: 20, target: 'enemy', school: 'holy', effects: [{ type: 'stun', dur: 4 }] },
  awaken: { id: 'awaken', name: 'Awaken', icon: 'awaken', desc: 'Wakes a mesmerized realm-mate.', level: 6, kind: 'spell', costType: 'power', cost: 5, cast: 2, cd: 8, range: 30, target: 'ally', school: 'holy', effects: [{ type: 'cure', dur: 0 }] },
  greater_mend: { id: 'greater_mend', name: 'Greater Mend', icon: 'bigheart', desc: 'A slower, much larger heal.', level: 9, kind: 'spell', costType: 'power', cost: 14, cast: 3.2, range: 30, target: 'ally', school: 'holy', power: [30, 17], heal: true },
  sanctuary: { id: 'sanctuary', name: 'Sanctuary', icon: 'sanct', desc: 'Heals you and every realm-mate within 15 m.', level: 15, kind: 'instant', costType: 'power', cost: 18, cd: 30, radius: 15, target: 'pbaoeAlly', school: 'holy', power: [18, 9], heal: true },
  holy_fire: { id: 'holy_fire', name: 'Holy Fire', icon: 'holyfire', desc: 'Holy flame that keeps burning the target for 12 seconds.', level: 13, kind: 'spell', costType: 'power', cost: 9, cast: 2.4, range: 32, target: 'enemy', school: 'holy', power: [6, 3], effects: [{ type: 'dot', dur: 12, value: 0.1 }] },
  ward_of_faith: { id: 'ward_of_faith', name: 'Ward of Faith', icon: 'wardfaith', desc: '+20% armour for you and realm-mates within 20 m, for 10 minutes.', level: 6, kind: 'instant', costType: 'power', cost: 10, cd: 10, radius: 20, target: 'pbaoeAlly', school: 'holy', effects: [{ type: 'buff', dur: 600, stat: 'armor', value: 0.2, name: 'Ward of Faith' }] },
  resolve: { id: 'resolve', name: 'Resolve', icon: 'resolve', desc: 'You and realm-mates within 20 m regain endurance twice as fast, for 10 minutes.', level: 11, kind: 'instant', costType: 'power', cost: 10, cd: 10, radius: 20, target: 'pbaoeAlly', school: 'holy', effects: [{ type: 'buff', dur: 600, stat: 'endu', value: 3.5, name: 'Resolve' }] },
  shield_of_faith: { id: 'shield_of_faith', name: 'Shield of Faith', icon: 'faithshield', desc: 'Wraps you or a friend in light that absorbs damage equal to a quarter of their life, for 20 seconds.', level: 16, kind: 'instant', costType: 'power', cost: 12, cd: 30, range: 30, target: 'ally', school: 'holy', effects: [{ type: 'absorb', dur: 20, value: 0.25, name: 'Shield of Faith' }] },

  // Huskarl: Axes and Fury
  cleave: { id: 'cleave', name: 'Cleave', icon: 'axe', desc: 'A heavy chop. Opens Gash.', level: 1, kind: 'style', costType: 'endu', cost: 5, target: 'enemy', school: 'melee', bonus: 0.45 },
  gash: { id: 'gash', name: 'Gash', icon: 'gash', desc: 'Follows Cleave. A deep cut that bleeds for 10 seconds. Opens Skullsplitter.', level: 4, kind: 'style', costType: 'endu', cost: 6, target: 'enemy', school: 'melee', bonus: 0.8, req: { follow: 'cleave' }, effects: [{ type: 'dot', dur: 10, value: 0.06 }] },
  hamstring: { id: 'hamstring', name: 'Hamstring', icon: 'flank', desc: 'From the side or behind: hits hard and slows the target by 40% for 10 seconds.', level: 8, kind: 'style', costType: 'endu', cost: 7, target: 'enemy', school: 'melee', bonus: 1.1, req: { pos: 'side' }, effects: [{ type: 'snare', dur: 10, value: 0.4 }] },
  skullsplitter: { id: 'skullsplitter', name: 'Skullsplitter', icon: 'skull', desc: 'Follows Gash. A brutal overhead blow.', level: 12, kind: 'style', costType: 'endu', cost: 8, target: 'enemy', school: 'melee', bonus: 2.2, req: { follow: 'gash' } },
  whirling_axe: { id: 'whirling_axe', name: 'Whirling Axe', icon: 'whirl', desc: 'Spins with the axe out, hitting every enemy within 5 metres.', level: 16, kind: 'instant', costType: 'endu', cost: 12, cd: 20, radius: 5, target: 'pbaoe', school: 'melee', bonus: 0.3 },
  berserk: { id: 'berserk', name: 'Berserk', icon: 'rage', desc: 'For 15s, lose 20% armour. Direct melee hits gain 18% damage at 70% health or above, rising to 32% at 30% or below. Healing reduces the bonus.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 60, target: 'self', school: 'melee', effects: [{ type: 'buff', dur: 15, stat: 'berserk', value: 0.32, name: 'Berserk' }, { type: 'buff', dur: 15, stat: 'armor', value: -0.2, name: 'Berserk (reckless)' }] },
  war_cry: { id: 'war_cry', name: 'War Cry', icon: 'warcry', desc: '+10% damage for you and realm-mates within 15 m, for 30 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 10, cd: 60, radius: 15, target: 'pbaoeAlly', school: 'melee', effects: [{ type: 'buff', dur: 30, stat: 'dmg', value: 0.1, name: 'War Cry' }] },

  // Thornguard: Briar
  thorn_skin: { id: 'thorn_skin', name: 'Thorn Skin', icon: 'thorns', desc: 'Reflect 25% of melee damage for 30s. Blocks grow up to 3 briars, one per second. Within 8s, land Shield Bash or Shield Slam for +5% damage per briar.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 40, target: 'self', school: 'nature', effects: [{ type: 'thorns', dur: 30, value: 0.25 }] },
  entangle: { id: 'entangle', name: 'Entangle', icon: 'vines', desc: 'Roots the target in place for 8 seconds. Damage frees it after the first two.', level: 5, kind: 'instant', costType: 'endu', cost: 8, cd: 30, range: 20, target: 'enemy', school: 'nature', effects: [{ type: 'root', dur: 8 }] },
  briar_patch: { id: 'briar_patch', name: 'Briar Patch', icon: 'bramble', desc: 'Briars burst from the ground around you (8 m), slowing every enemy by 50% for 8 seconds.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 25, radius: 8, target: 'pbaoe', school: 'nature', effects: [{ type: 'snare', dur: 8, value: 0.5 }] },

  // Ranger: Glamour
  dazzle: { id: 'dazzle', name: 'Dazzle', icon: 'dazzle', desc: 'A flash of glamour: the target misses 30% more often for 10 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 8, cd: 20, range: 30, target: 'enemy', school: 'nature', effects: [{ type: 'buff', dur: 10, stat: 'hit', value: -0.3, name: 'Dazzled' }] },
  shimmer: { id: 'shimmer', name: 'Shimmer', icon: 'shimmer', desc: 'An illusion takes the blows: absorbs damage equal to a fifth of your life for 20 seconds.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 60, target: 'self', school: 'nature', effects: [{ type: 'absorb', dur: 20, value: 0.2, name: 'Shimmer' }] },

  // Mistweaver: Light, Void, Mana
  light_bolt: { id: 'light_bolt', name: 'Light Bolt', icon: 'sun', desc: 'Collapses your Void Bolt or Entropy mark for 12% more damage.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.5, range: 34, target: 'enemy', school: 'light', power: [9, 5.6] },
  sunflare: { id: 'sunflare', name: 'Sunflare', icon: 'nova', desc: 'Instant light around you (8 m) that burns and dazzles: enemies miss 25% more often for 8 seconds.', level: 6, kind: 'instant', costType: 'power', cost: 10, cd: 20, radius: 8, target: 'pbaoe', school: 'light', power: [6, 3], effects: [{ type: 'buff', dur: 8, stat: 'hit', value: -0.25, name: 'Dazzled' }] },
  radiant_lance: { id: 'radiant_lance', name: 'Radiant Lance', icon: 'lance', desc: 'A heavy strike. Collapses your Void Bolt or Entropy mark for 12% more damage.', level: 10, kind: 'spell', costType: 'power', cost: 11, cast: 3.2, range: 36, target: 'enemy', school: 'light', power: [16, 10] },
  dawnstrike: { id: 'dawnstrike', name: 'Dawnstrike', icon: 'meteor', desc: 'Light from the sky on everything within 9 m of the target.', level: 15, kind: 'spell', costType: 'power', cost: 16, cast: 3.5, cd: 30, range: 36, radius: 9, target: 'enemyAoe', school: 'light', power: [14, 7.5] },
  void_bolt: { id: 'void_bolt', name: 'Void Bolt', icon: 'void', desc: 'Slows by 50% for 10s. Marks for 5s so your next Light Bolt or Radiant Lance hits 12% harder.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.1, range: 34, target: 'enemy', school: 'void', power: [6, 3.6], effects: [{ type: 'snare', dur: 10, value: 0.5 }] },
  entropy: { id: 'entropy', name: 'Entropy', icon: 'entropy', desc: 'Withers for 12s. The first hit marks for 5s so your next Light Bolt or Radiant Lance hits 12% harder.', level: 5, kind: 'spell', costType: 'power', cost: 8, cast: 2, range: 34, target: 'enemy', school: 'void', power: [4, 2.2], effects: [{ type: 'dot', dur: 12, value: 0.12 }] },
  unmaking: { id: 'unmaking', name: 'Unmaking', icon: 'drain', desc: 'Pulls the life out of the target; half of the damage heals you.', level: 10, kind: 'spell', costType: 'power', cost: 10, cast: 2.8, range: 30, target: 'enemy', school: 'void', power: [10, 6], drain: 0.5 },
  oblivion: { id: 'oblivion', name: 'Oblivion', icon: 'oblivion', desc: 'A long cast that tears a hole in the target.', level: 15, kind: 'spell', costType: 'power', cost: 15, cast: 4, cd: 20, range: 36, target: 'enemy', school: 'void', power: [22, 13] },
  mana_bind: { id: 'mana_bind', name: 'Mana Bind', icon: 'root', desc: 'Roots the target in place for 15 seconds. Damage frees it after the first two.', level: 1, kind: 'spell', costType: 'power', cost: 8, cast: 1.6, cd: 12, range: 32, target: 'enemy', school: 'energy', effects: [{ type: 'root', dur: 15 }] },
  mistsleep: { id: 'mistsleep', name: 'Mistsleep', icon: 'mez', desc: 'A trance of drifting light: mesmerized, the target can’t move or act for 20 to 30 seconds, longer as Mana rises. Any damage wakes it, and it can’t be mesmerized again for a minute.', level: 6, kind: 'spell', costType: 'power', cost: 9, cast: 3, range: 30, target: 'enemy', school: 'light', effects: [{ type: 'mez', dur: MEZ_BASE, perLevel: MEZ_PER_LEVEL }] },
  mana_ward: { id: 'mana_ward', name: 'Mana Ward', icon: 'ward', desc: 'Absorbs damage equal to a third of your life for 20 seconds.', level: 8, kind: 'instant', costType: 'power', cost: 12, cd: 45, target: 'self', school: 'energy', effects: [{ type: 'absorb', dur: 20, value: 0.33, name: 'Mana Ward' }] },
  mana_collapse: {
    id: 'mana_collapse', name: 'Mana Collapse', icon: 'ring', level: 14,
    desc: 'Stand still to blast nearby enemies. Hits can interrupt you. Full damage within 2.5 m falls to 25% at 7 m. Crowds share at most five full hits.',
    kind: 'spell', target: 'pbaoe', school: 'energy', costType: 'power', cost: 16, cast: 2.5,
    radius: 7, falloff: { core: 2.5, edge: 0.25, budget: 5 }, power: [12, 7.6],
  },
  arcane_surge: { id: 'arcane_surge', name: 'Arcane Surge', icon: 'surge', desc: '+25% damage for 20 seconds.', level: 12, kind: 'instant', costType: 'power', cost: 8, cd: 90, target: 'self', school: 'energy', effects: [{ type: 'buff', dur: 20, stat: 'dmg', value: 0.25, name: 'Arcane Surge' }] },

  // Runecarver: Runes and Darkness (Frost is shared with the Wizard)
  rune_bolt: { id: 'rune_bolt', name: 'Rune Bolt', icon: 'rune', desc: 'A carved rune that bursts on the target.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.5, range: 34, target: 'enemy', school: 'energy', power: [9, 5.6] },
  binding_rune: { id: 'binding_rune', name: 'Binding Rune', icon: 'binding', desc: 'Roots the target in place for 15 seconds. Damage frees it after the first two.', level: 7, kind: 'spell', costType: 'power', cost: 8, cast: 1.6, cd: 12, range: 32, target: 'enemy', school: 'energy', effects: [{ type: 'root', dur: 15 }] },
  rune_blast: { id: 'rune_blast', name: 'Rune Blast', icon: 'ring', desc: 'The runes on your robes burst: instant damage around you (8 m).', level: 10, kind: 'instant', costType: 'power', cost: 10, cd: 15, radius: 8, target: 'pbaoe', school: 'energy', power: [8, 4] },
  great_rune: { id: 'great_rune', name: 'Great Rune', icon: 'greatrune', desc: 'A rune the size of a hall bursts on everything within 9 m of the target.', level: 15, kind: 'spell', costType: 'power', cost: 16, cast: 3.5, cd: 30, range: 36, radius: 9, target: 'enemyAoe', school: 'energy', power: [14, 7.5] },
  drain_life: { id: 'drain_life', name: 'Drain Life', icon: 'drain', desc: 'Darkness damage; half of it heals you.', level: 1, kind: 'spell', costType: 'power', cost: 7, cast: 2.6, range: 30, target: 'enemy', school: 'void', power: [6, 3.8], drain: 0.5 },
  wither: { id: 'wither', name: 'Wither', icon: 'entropy', desc: 'A small hit, then the target rots for 12 seconds.', level: 5, kind: 'spell', costType: 'power', cost: 8, cast: 2, range: 34, target: 'enemy', school: 'void', power: [4, 2.2], effects: [{ type: 'dot', dur: 12, value: 0.12 }] },
  nightmare: { id: 'nightmare', name: 'Nightmare', icon: 'mez', desc: 'Traps the target in a waking dream: mesmerized, it can’t move or act for 20 to 30 seconds, longer as Darkness rises. Any damage wakes it, and it can’t be mesmerized again for a minute.', level: 7, kind: 'spell', costType: 'power', cost: 9, cast: 3, range: 30, target: 'enemy', school: 'void', effects: [{ type: 'mez', dur: MEZ_BASE, perLevel: MEZ_PER_LEVEL }] },
  dread: { id: 'dread', name: 'Dread', icon: 'skull', desc: 'Terror freezes the target for 3 seconds and stops any spell.', level: 9, kind: 'instant', costType: 'power', cost: 8, cd: 30, range: 20, target: 'enemy', school: 'void', effects: [{ type: 'stun', dur: 3 }] },
  soul_siphon: { id: 'soul_siphon', name: 'Soul Siphon', icon: 'siphon', desc: 'A slow cast that tears out the target’s life; 60% of the damage heals you.', level: 13, kind: 'spell', costType: 'power', cost: 12, cast: 3.2, cd: 15, range: 30, target: 'enemy', school: 'void', power: [14, 8.5], drain: 0.6 },

  // Druid: Nature (Restoration and Enhancement are shared with the Cleric)
  sting: { id: 'sting', name: 'Sting', icon: 'thorns', desc: 'Nature damage at range.', level: 1, kind: 'spell', costType: 'power', cost: 6, cast: 2.2, range: 32, target: 'enemy', school: 'nature', power: [7, 4.6] },
  swarm: { id: 'swarm', name: 'Swarm', icon: 'swarm', desc: 'Insects sting the target for 12 seconds.', level: 9, kind: 'spell', costType: 'power', cost: 9, cast: 2.4, range: 32, target: 'enemy', school: 'nature', power: [6, 3], effects: [{ type: 'dot', dur: 12, value: 0.1 }] },
  wrath_of_the_wild: { id: 'wrath_of_the_wild', name: 'Wrath of the Wild', icon: 'bramble', desc: 'Thorns and stones on everything within 9 m of the target.', level: 13, kind: 'spell', costType: 'power', cost: 15, cast: 3, cd: 30, range: 36, radius: 9, target: 'enemyAoe', school: 'nature', power: [10, 5.5] },

  // Seer: Storm and Augury (Restoration is shared with the Cleric)
  spark: { id: 'spark', name: 'Spark', icon: 'bolt', desc: 'Lightning at range.', level: 1, kind: 'spell', costType: 'power', cost: 6, cast: 2.2, range: 32, target: 'enemy', school: 'energy', power: [7, 4.6] },
  gale: { id: 'gale', name: 'Gale', icon: 'wind', desc: 'A freezing wind that hurts and slows the target by 40% for 10 seconds.', level: 5, kind: 'spell', costType: 'power', cost: 7, cast: 2, range: 32, target: 'enemy', school: 'cold', power: [5, 3], effects: [{ type: 'snare', dur: 10, value: 0.4 }] },
  thunderstrike: { id: 'thunderstrike', name: 'Thunderstrike', icon: 'stun', desc: 'Stuns the target for 4 seconds.', level: 9, kind: 'instant', costType: 'power', cost: 8, cd: 30, range: 20, target: 'enemy', school: 'energy', effects: [{ type: 'stun', dur: 4 }] },
  foresight: { id: 'foresight', name: 'Foresight', icon: 'eye', desc: '+6% chance to evade for you and realm-mates within 20 m, for 10 minutes.', level: 1, kind: 'instant', costType: 'power', cost: 8, cd: 10, radius: 20, target: 'pbaoeAlly', school: 'energy', effects: [{ type: 'buff', dur: 600, stat: 'evade', value: 0.06, name: 'Foresight' }] },
  haste: { id: 'haste', name: 'Haste', icon: 'haste', desc: 'You and realm-mates within 20 m swing and cast 15% faster, for 10 minutes.', level: 5, kind: 'instant', costType: 'power', cost: 10, cd: 10, radius: 20, target: 'pbaoeAlly', school: 'energy', effects: [{ type: 'buff', dur: 600, stat: 'haste', value: 0.15, name: 'Haste' }] },
  fates_ward: { id: 'fates_ward', name: 'Fate’s Ward', icon: 'faithshield', desc: 'The fates turn a blow: absorbs damage equal to a quarter of a friend’s life, for 20 seconds.', level: 16, kind: 'instant', costType: 'power', cost: 12, cd: 30, range: 30, target: 'ally', school: 'energy', effects: [{ type: 'absorb', dur: 20, value: 0.25, name: 'Fate’s Ward' }] },

  // Stealth: Daggers and Shadows (shared), Poisons (Cutthroat), Night (Shade), Savagery (Nightwolf)
  stab: { id: 'stab', name: 'Stab', icon: 'dagger', desc: 'A quick thrust. Opens Twist.', level: 1, kind: 'style', costType: 'endu', cost: 4, target: 'enemy', school: 'melee', bonus: 0.35 },
  twist: { id: 'twist', name: 'Twist the Knife', icon: 'chain', desc: 'Follows Stab. Opens Eviscerate.', level: 4, kind: 'style', costType: 'endu', cost: 5, target: 'enemy', school: 'melee', bonus: 0.9, req: { follow: 'stab' } },
  low_blow: { id: 'low_blow', name: 'Low Blow', icon: 'flank', desc: 'From the side or behind: hits hard and slows the target by 30% for 8 seconds.', level: 8, kind: 'style', costType: 'endu', cost: 6, target: 'enemy', school: 'melee', bonus: 1.2, req: { pos: 'side' }, effects: [{ type: 'snare', dur: 8, value: 0.3 }] },
  eviscerate: { id: 'eviscerate', name: 'Eviscerate', icon: 'gash', desc: 'Follows Twist the Knife. A vicious finishing cut.', level: 12, kind: 'style', costType: 'endu', cost: 8, target: 'enemy', school: 'melee', bonus: 2.3, req: { follow: 'twist' } },
  fan_of_knives: { id: 'fan_of_knives', name: 'Fan of Knives', icon: 'fan', desc: 'Throws knives at every enemy within 5 metres.', level: 16, kind: 'instant', costType: 'endu', cost: 12, cd: 20, radius: 5, target: 'pbaoe', school: 'melee', bonus: 0.25 },
  stealth: { id: 'stealth', name: 'Stealth', icon: 'cloak', desc: 'Step into the shadows. Enemies only see you up close, and you move more slowly. Attacking, casting or being hurt brings you out. Not in a fight.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 2, target: 'self', school: 'melee', keepsHidden: true, effects: [{ type: 'hide', dur: 0 }] },
  ambush: { id: 'ambush', name: 'Ambush', icon: 'ambush', desc: 'From hiding, behind the target: a devastating opening blow.', level: 2, kind: 'style', costType: 'endu', cost: 10, target: 'enemy', school: 'melee', bonus: 2.4, req: { stealth: true, pos: 'behind' } },
  garrote: { id: 'garrote', name: 'Garrote', icon: 'garrote', desc: 'From hiding: chokes the target, stunning it for 4 seconds.', level: 6, kind: 'style', costType: 'endu', cost: 10, target: 'enemy', school: 'melee', bonus: 0.3, req: { stealth: true }, effects: [{ type: 'stun', dur: 4 }] },
  shadowstep: { id: 'shadowstep', name: 'Shadowstep', icon: 'step', desc: 'Step through the shadows to just behind the target, without leaving them.', level: 10, kind: 'instant', costType: 'endu', cost: 8, cd: 30, range: 25, target: 'enemy', school: 'melee', keepsHidden: true, effects: [{ type: 'step', dur: 0 }] },
  vanish: { id: 'vanish', name: 'Vanish', icon: 'vanish', desc: 'Disappear even in the middle of a fight. Whoever was fighting you loses you.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 120, target: 'self', school: 'melee', keepsHidden: true, effects: [{ type: 'vanish', dur: 0 }] },
  deadly_poison: { id: 'deadly_poison', name: 'Deadly Poison', icon: 'vial', desc: 'Coats your daggers for 10 minutes: every hit poisons the target for 9 seconds.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 5, target: 'self', school: 'nature', keepsHidden: true, effects: [{ type: 'imbue', dur: 600, name: 'Deadly Poison', proc: { type: 'dot', dur: 9, value: 0.08 } }] },
  crippling_poison: { id: 'crippling_poison', name: 'Crippling Poison', icon: 'vial2', desc: 'Coats your daggers for 10 minutes: every hit slows the target by 35% for 6 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 0, cd: 5, target: 'self', school: 'nature', keepsHidden: true, effects: [{ type: 'imbue', dur: 600, name: 'Crippling Poison', proc: { type: 'snare', dur: 6, value: 0.35 } }] },
  numbing_poison: { id: 'numbing_poison', name: 'Numbing Poison', icon: 'vial3', desc: 'Coats your daggers for 10 minutes: every hit makes the target swing and cast 25% slower for 8 seconds.', level: 10, kind: 'instant', costType: 'endu', cost: 0, cd: 5, target: 'self', school: 'nature', keepsHidden: true, effects: [{ type: 'imbue', dur: 600, name: 'Numbing Poison', proc: { type: 'buff', dur: 8, stat: 'haste', value: -0.25, name: 'Numbed' } }] },
  smoke_bomb: { id: 'smoke_bomb', name: 'Smoke Bomb', icon: 'smoke', desc: 'Choking smoke around you (8 m): enemies miss 40% more often for 8 seconds.', level: 15, kind: 'instant', costType: 'endu', cost: 10, cd: 45, radius: 8, target: 'pbaoe', school: 'nature', effects: [{ type: 'buff', dur: 8, stat: 'hit', value: -0.4, name: 'Blinded' }] },
  night_veil: { id: 'night_veil', name: 'Night Veil', icon: 'moon', desc: '+15% chance to evade for 20 seconds.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 45, target: 'self', school: 'void', keepsHidden: true, effects: [{ type: 'buff', dur: 20, stat: 'evade', value: 0.15, name: 'Night Veil' }] },
  blind: { id: 'blind', name: 'Blind', icon: 'dazzle', desc: 'Throws darkness in the target’s eyes: it misses 40% more often for 8 seconds.', level: 5, kind: 'instant', costType: 'endu', cost: 8, cd: 25, range: 10, target: 'enemy', school: 'void', effects: [{ type: 'buff', dur: 8, stat: 'hit', value: -0.4, name: 'Blinded' }] },
  moonblade: { id: 'moonblade', name: 'Moonblade', icon: 'moonblade', desc: 'A cut of cold moonlight that keeps burning for 10 seconds.', level: 9, kind: 'style', costType: 'endu', cost: 7, target: 'enemy', school: 'melee', bonus: 1.0, effects: [{ type: 'dot', dur: 10, value: 0.06 }] },
  shadow_dance: { id: 'shadow_dance', name: 'Shadow Dance', icon: 'haste', desc: 'Swing 30% faster and evade 10% more for 15 seconds.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 90, target: 'self', school: 'void', effects: [{ type: 'buff', dur: 15, stat: 'haste', value: 0.3, name: 'Shadow Dance' }, { type: 'buff', dur: 15, stat: 'evade', value: 0.1, name: 'Shadow Dance (evade)' }] },
  frenzy: { id: 'frenzy', name: 'Frenzy', icon: 'rage', desc: 'Swing 20% faster for 20 seconds, but 10% less armour.', level: 1, kind: 'instant', costType: 'endu', cost: 8, cd: 60, target: 'self', school: 'melee', effects: [{ type: 'buff', dur: 20, stat: 'haste', value: 0.2, name: 'Frenzy' }, { type: 'buff', dur: 20, stat: 'armor', value: -0.1, name: 'Frenzy (reckless)' }] },
  rend: { id: 'rend', name: 'Rend', icon: 'claws', desc: 'Tears the target open; it bleeds for 12 seconds.', level: 5, kind: 'style', costType: 'endu', cost: 6, target: 'enemy', school: 'melee', bonus: 0.6, effects: [{ type: 'dot', dur: 12, value: 0.1 }] },
  greyjaw_call: { id: 'greyjaw_call', name: 'Call the Pack', icon: 'warcry', desc: 'Old Greyjaw calls to the wolves of his camp.', level: 1, kind: 'spell', cast: 3, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'nature' },
  howl: { id: 'howl', name: 'Howl', icon: 'warcry', desc: 'A howl that chills the blood: enemies within 10 m slow by 40% for 6 seconds.', level: 9, kind: 'instant', costType: 'endu', cost: 10, cd: 30, radius: 10, target: 'pbaoe', school: 'melee', effects: [{ type: 'snare', dur: 6, value: 0.4 }] },
  pounce: { id: 'pounce', name: 'Pounce', icon: 'pounce', desc: 'Leaps onto a target up to 20 m away and stuns it for 2 seconds.', level: 14, kind: 'instant', costType: 'endu', cost: 10, cd: 30, range: 20, target: 'enemy', school: 'melee', effects: [{ type: 'step', dur: 0 }, { type: 'stun', dur: 2 }] },

  // Minstrel (Blades, Ballads, Guile)
  road_song: { id: 'road_song', name: 'Road Song', icon: 'song_speed', desc: 'A song. You and realm-mates within 25 m run 20% faster, rising to 48% with the line. It drops off anyone in a fight and returns six seconds after. Faster than sprinting once the line passes 11, and the two don’t add up.', level: 1, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'energy', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'speed', value: 0.185, perLevel: 0.015, travel: true, name: 'Road Song' }] },
  sleeping_air: { id: 'sleeping_air', name: 'Sleeping Air', icon: 'mez', desc: 'One note and the target sleeps: mesmerized at once for 14 to 20 seconds, longer as Ballads rise. Any damage wakes it, and it can’t be mesmerized again for a minute.', level: 5, kind: 'instant', costType: 'power', cost: 8, cd: 30, range: 30, target: 'enemy', school: 'energy', effects: [{ type: 'mez', dur: 12, perLevel: 0.4 }] },
  ballad_of_clarity: { id: 'ballad_of_clarity', name: 'Ballad of Clarity', icon: 'song_power', desc: 'A song. You and realm-mates within 25 m regain power faster.', level: 10, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'energy', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'power', value: 0.012, name: 'Ballad of Clarity' }] },
  hush: { id: 'hush', name: 'Hush', icon: 'hush', desc: 'Every enemy within 10 m is mesmerized for 12 seconds. Any damage wakes them.', level: 15, kind: 'instant', costType: 'power', cost: 14, cd: 120, radius: 10, target: 'pbaoe', school: 'energy', effects: [{ type: 'mez', dur: 12, perLevel: 0 }] },
  jarring_note: { id: 'jarring_note', name: 'Jarring Note', icon: 'discord', desc: 'A sour note that stops the target’s spell or bow draw, and any new one for 3 seconds.', level: 1, kind: 'instant', costType: 'power', cost: 5, cd: 20, range: 20, target: 'enemy', school: 'energy', effects: [{ type: 'silence', dur: 3 }] },
  forgotten_face: { id: 'forgotten_face', name: 'Forgotten Face', icon: 'forget', desc: 'The target forgets whom it was fighting, drops its spell, and chooses again.', level: 6, kind: 'instant', costType: 'power', cost: 8, cd: 30, range: 20, target: 'enemy', school: 'energy', effects: [{ type: 'forget', dur: 0 }] },
  rousing_verse: { id: 'rousing_verse', name: 'Rousing Verse', icon: 'awaken', desc: 'Wakes a mesmerized realm-mate at once.', level: 10, kind: 'instant', costType: 'power', cost: 5, cd: 15, range: 30, target: 'ally', school: 'energy', effects: [{ type: 'cure', dur: 0 }] },
  safe_conduct: { id: 'safe_conduct', name: 'Safe Conduct', icon: 'anchor', desc: 'For 8 seconds nothing can slow or root you or realm-mates within 20 m.', level: 14, kind: 'instant', costType: 'power', cost: 12, cd: 120, radius: 20, target: 'pbaoeAlly', school: 'energy', effects: [{ type: 'freedom', dur: 8, name: 'Safe Conduct' }] },
  // Bard (Songs, Lullaby, Mending)
  wayfarers_air: { id: 'wayfarers_air', name: 'Wayfarer’s Air', icon: 'song_speed', desc: 'A song. You and realm-mates within 25 m run 20% faster, rising to 48% with the line. It drops off anyone in a fight and returns six seconds after. Faster than sprinting once the line passes 11, and the two don’t add up.', level: 1, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'nature', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'speed', value: 0.185, perLevel: 0.015, travel: true, name: 'Wayfarer’s Air' }] },
  song_of_breath: { id: 'song_of_breath', name: 'Song of Breath', icon: 'song_endu', desc: 'A song. You and realm-mates within 25 m spend 35% less endurance sprinting. Sprint in earshot for at least 3 seconds and stop to regain up to 10 endurance, once every 12 seconds.', level: 5, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'nature', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'sprint', value: BREATH.saving, name: 'Song of Breath' }] },
  song_of_the_wellspring: { id: 'song_of_the_wellspring', name: 'Song of the Wellspring', icon: 'song_power', desc: 'A song. You and realm-mates within 25 m regain power faster.', level: 10, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'nature', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'power', value: 0.012, name: 'Song of the Wellspring' }] },
  crescendo: { id: 'crescendo', name: 'Crescendo', icon: 'crescendo', desc: 'For 10 seconds you and realm-mates within 25 m run as fast as your travel song gives, even in a fight.', level: 15, kind: 'instant', costType: 'power', cost: 10, cd: 300, radius: 25, target: 'pbaoeAlly', school: 'nature', effects: [{ type: 'buff', dur: 10, stat: 'speed', value: 0.185, perLevel: 0.015, name: 'Crescendo' }] },
  lullaby: { id: 'lullaby', name: 'Lullaby', icon: 'mez', desc: 'Sings the target to sleep: mesmerized for 17 to 30 seconds, longer as Lullaby rises. Any damage wakes it, and it can’t be mesmerized again for a minute.', level: 2, kind: 'spell', costType: 'power', cost: 8, cast: 2.5, range: 30, target: 'enemy', school: 'nature', effects: [{ type: 'mez', dur: MEZ_BASE, perLevel: MEZ_PER_LEVEL }] },
  sharp_note: { id: 'sharp_note', name: 'Sharp Note', icon: 'note', desc: 'A note pitched to hurt, from 25 m away.', level: 1, kind: 'instant', costType: 'power', cost: 6, cd: 8, range: 25, target: 'enemy', school: 'nature', power: [5, 3.4] },
  discord: { id: 'discord', name: 'Discord', icon: 'discord', desc: 'A clashing chord that stops the target’s spell or bow draw, and any new one for 3 seconds.', level: 5, kind: 'instant', costType: 'power', cost: 5, cd: 20, range: 20, target: 'enemy', school: 'nature', effects: [{ type: 'silence', dur: 3 }] },
  slumber_chorus: { id: 'slumber_chorus', name: 'Slumber Chorus', icon: 'hush', desc: 'Everything within 9 m of the target is mesmerized for 14 to 18 seconds, longer as Lullaby rises. Any damage wakes a sleeper.', level: 10, kind: 'spell', costType: 'power', cost: 14, cast: 3, cd: 20, range: 30, radius: 9, target: 'enemyAoe', school: 'nature', effects: [{ type: 'mez', dur: 9.6, perLevel: 0.42 }] },
  forgetting_tune: { id: 'forgetting_tune', name: 'Forgetting Tune', icon: 'forget', desc: 'The target forgets whom it was fighting, drops its spell, and chooses again.', level: 15, kind: 'spell', costType: 'power', cost: 8, cast: 2, cd: 30, range: 30, target: 'enemy', school: 'nature', effects: [{ type: 'forget', dur: 0 }] },
  refrain: { id: 'refrain', name: 'Refrain', icon: 'sanct', desc: 'A small heal for you and every realm-mate within 15 m.', level: 14, kind: 'spell', costType: 'power', cost: 14, cast: 3, cd: 12, radius: 15, target: 'pbaoeAlly', school: 'holy', power: [10, 5], heal: true },
  // Skald (Axes, Battlesongs, Warcries)
  march_of_the_north: { id: 'march_of_the_north', name: 'March of the North', icon: 'song_speed', desc: 'A song. You and realm-mates within 25 m run 20% faster, rising to 48% with the line. It drops off anyone in a fight and returns six seconds after. Faster than sprinting once the line passes 11, and the two don’t add up.', level: 1, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'cold', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'speed', value: 0.185, perLevel: 0.015, travel: true, name: 'March of the North' }] },
  song_of_iron: { id: 'song_of_iron', name: 'Song of Iron', icon: 'song_dmg', desc: 'A song. You and realm-mates within 25 m deal 8% more damage. Land Cleave → Gash (→ Skullsplitter if trained) while singing to raise this to 11% for 3s on the next pulse. Once every 6s.', level: 5, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'cold', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'dmg', value: 0.08, name: 'Song of Iron' }] },
  song_of_the_hearth: { id: 'song_of_the_hearth', name: 'Song of the Hearth', icon: 'song_hearth', desc: 'A song for you and realm-mates within 25 m. Survive an enemy hit that takes you from above 40% health to 40% or less to gain a 4s ward worth 6% of maximum health. Once per ally every 25s. Other shields take priority. Land Cleave → Gash (→ Skullsplitter if trained) while singing to raise new wards to 7% for 3s on the next pulse. Once every 6s.', level: 10, kind: 'instant', costType: 'power', cost: 4, cd: 2, target: 'self', school: 'cold', song: true, effects: [{ type: 'buff', dur: SONG_HOLD, stat: 'hearth', value: HEARTH.ward, name: 'Song of the Hearth' }] },
  onset: { id: 'onset', name: 'Onset', icon: 'crescendo', desc: 'For 12 seconds you and realm-mates within 25 m run as fast as your travel song gives, even in a fight, and nothing can slow or root you.', level: 15, kind: 'instant', costType: 'power', cost: 10, cd: 300, radius: 25, target: 'pbaoeAlly', school: 'cold', effects: [{ type: 'buff', dur: 12, stat: 'speed', value: 0.185, perLevel: 0.015, name: 'Onset' }, { type: 'freedom', dur: 12, name: 'Onset (unbound)' }] },
  bellow: { id: 'bellow', name: 'Bellow', icon: 'warcry', desc: 'A shout that hurts from 25 m away.', level: 1, kind: 'instant', costType: 'power', cost: 6, cd: 8, range: 25, target: 'enemy', school: 'cold', power: [5, 3.4] },
  halting_cry: { id: 'halting_cry', name: 'Halting Cry', icon: 'warcry', desc: 'Slows the target by 50% for 8 seconds.', level: 5, kind: 'instant', costType: 'power', cost: 6, cd: 20, range: 20, target: 'enemy', school: 'cold', effects: [{ type: 'snare', dur: 8, value: 0.5 }] },
  silencing_shout: { id: 'silencing_shout', name: 'Silencing Shout', icon: 'discord', desc: 'Shouts down the target’s spell or bow draw, and any new one for 4 seconds.', level: 9, kind: 'instant', costType: 'power', cost: 5, cd: 20, range: 20, target: 'enemy', school: 'cold', effects: [{ type: 'silence', dur: 4 }] },
  rousing_shout: { id: 'rousing_shout', name: 'Rousing Shout', icon: 'awaken', desc: 'Wakes every mesmerized realm-mate within 15 m.', level: 12, kind: 'instant', costType: 'power', cost: 8, cd: 45, radius: 15, target: 'pbaoeAlly', school: 'cold', effects: [{ type: 'cure', dur: 0 }] },
  dirge: { id: 'dirge', name: 'Dirge', icon: 'hush', desc: 'Every enemy within 8 m is mesmerized for 8 seconds. Any damage wakes them.', level: 15, kind: 'instant', costType: 'power', cost: 12, cd: 90, radius: 8, target: 'pbaoe', school: 'cold', effects: [{ type: 'mez', dur: 8, perLevel: 0 }] },
  // Realm abilities (bought with realm ability points; see realm.ts)
  purge: { id: 'purge', name: 'Purge', icon: 'purge', desc: 'Breaks every stun, mesmerize, root, snare, poison, bleed and curse on you. Works while stunned or mesmerized.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 600, target: 'self', school: 'holy', whileStunned: true, keepsHidden: true, effects: [{ type: 'purge', dur: 0 }] },
  ignore_pain: { id: 'ignore_pain', name: 'Ignore Pain', icon: 'heart', desc: 'Heals 40% of your health at once.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 900, target: 'self', school: 'melee', keepsHidden: true, effects: [{ type: 'restore', dur: 0, value: 0.4, what: 'hp' }] },
  charge: { id: 'charge', name: 'Charge', icon: 'boot', desc: 'Run 50% faster for 15 seconds, and nothing can slow or root you.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 300, target: 'self', school: 'melee', effects: [{ type: 'buff', dur: 15, stat: 'speed', value: 0.5, name: 'Charge' }, { type: 'freedom', dur: 15 }] },
  raging_power: { id: 'raging_power', name: 'Raging Power', icon: 'surge', desc: 'Refills your power at once.', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 900, target: 'self', school: 'energy', keepsHidden: true, effects: [{ type: 'restore', dur: 0, value: 1, what: 'power' }] },

  // Monster abilities
  shadow_bolt: { id: 'shadow_bolt', name: 'shadow bolt', icon: 'void', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2.4, range: 28, target: 'enemy', school: 'void', power: [5, 3.4] },
  spark_bolt: { id: 'spark_bolt', name: 'spark', icon: 'bolt', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2, range: 28, target: 'enemy', school: 'energy', power: [5, 3.2] },
  mist_ward: { id: 'mist_ward', name: 'mist ward', icon: 'ward', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2, cd: 14, range: 25, target: 'ally', school: 'cold', effects: [{ type: 'absorb', dur: 12, value: 0.2, name: 'Mist Ward' }] },
  pack_howl: { id: 'pack_howl', name: 'call to the pack', icon: 'warcry', desc: 'A wounded beast calls to its kin before it runs for them.', level: 1, kind: 'spell', cast: 2.5, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'nature' },
  raise_bones: { id: 'raise_bones', name: 'Raise Bones', icon: 'void', desc: 'A bone piper plays a skeleton up out of the ground.', level: 1, kind: 'spell', cast: 3, costType: 'power', cost: 0, target: 'enemy', range: 40, school: 'void' },
  champion_howl: { id: 'champion_howl', name: 'Howl', icon: 'warcry', desc: 'A howling champion calls its camp into the fight.', level: 1, kind: 'spell', cast: 1.5, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'melee' },
  band_call: { id: 'band_call', name: 'Call the Band', icon: 'warcry', desc: 'A brigand chief calls the outlaws near him into the fight.', level: 1, kind: 'spell', cast: 2, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'melee' },
  dark_mend: { id: 'dark_mend', name: 'dark mending', icon: 'heart', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2.5, cd: 8, range: 25, target: 'ally', school: 'void', power: [10, 6], heal: true },
  rush: { id: 'rush', name: 'rush', icon: 'pounce', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 20, range: 25, target: 'enemy', school: 'melee', effects: [{ type: 'step', dur: 0 }, { type: 'stun', dur: 1.5 }] },
  strangle: { id: 'strangle', name: 'strangling vines', icon: 'vines', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 20, range: 18, target: 'enemy', school: 'nature', effects: [{ type: 'root', dur: 5 }] },
  grave_cleave: { id: 'grave_cleave', name: 'grave cleave', icon: 'axe', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 15, radius: 7, target: 'pbaoe', school: 'void', power: [8, 3.5] },
  strangling_roots: { id: 'strangling_roots', name: 'strangling roots', icon: 'vines', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 25, radius: 14, target: 'pbaoe', school: 'nature', power: [3, 1.5], effects: [{ type: 'root', dur: 4 }] },
  frost_breath: { id: 'frost_breath', name: 'frost breath', icon: 'frost', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 15, radius: 11, target: 'pbaoe', school: 'cold', power: [7, 3], effects: [{ type: 'snare', dur: 6, value: 0.5 }] },
  bog_bolt: { id: 'bog_bolt', name: 'bog bolt', icon: 'frost', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2.4, range: 28, target: 'enemy', school: 'cold', power: [5, 3.2], effects: [{ type: 'snare', dur: 5, value: 0.3 }] },
  venom: { id: 'venom', name: 'venomous bite', icon: 'fangs', desc: '', level: 1, kind: 'style', costType: 'endu', cost: 0, target: 'enemy', school: 'melee', bonus: 0.2, effects: [{ type: 'dot', dur: 9, value: 0.08 }] },
  grove_ward: { id: 'grove_ward', name: 'grove ward', icon: 'ward', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 2.5, cd: 12, range: 25, target: 'ally', school: 'nature', effects: [{ type: 'absorb', dur: 15, value: 0.25, name: 'Grove Ward' }] },
  grove_shelter: { id: 'grove_shelter', name: 'shelter of the grove', icon: 'ward', desc: '', level: 1, kind: 'spell', costType: 'power', cost: 0, cast: 3, cd: 20, radius: 22, target: 'pbaoeAlly', school: 'nature', effects: [{ type: 'absorb', dur: 20, value: 0.35, name: 'Shelter of the Grove' }] },
  // Boss telegraphs: the cast bar runs while the marked ground fills; the blow itself comes from the hazard (game/hazards.ts).
  coal_throw: { id: 'coal_throw', name: 'Hurl Coals', icon: 'fire', desc: 'Burning coals land where the Keeper’s enemies stand and leave the ground alight.', level: 1, kind: 'spell', cast: 2, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'fire', noInterrupt: true },
  ash_slam: { id: 'ash_slam', name: 'Ashfall', icon: 'axe', desc: 'A long wind-up, then an overhead blow that splits the floor in a line.', level: 1, kind: 'spell', cast: 2.6, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'melee', noInterrupt: true },
  rime_breath: { id: 'rime_breath', name: 'Rime Breath', icon: 'frost', desc: 'A cone of freezing breath.', level: 1, kind: 'spell', cast: 2.2, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'cold', noInterrupt: true },
  root_wave: { id: 'root_wave', name: 'Rootquake', icon: 'vines', desc: 'Roots heave up all round the Rotheart and hold fast whoever they catch.', level: 1, kind: 'spell', cast: 2.4, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'nature', noInterrupt: true },
  hunters_mark: { id: 'hunters_mark', name: 'Hunter’s Mark', icon: 'warcry', desc: 'Skadi’s Hound howls, marks its prey and charges down the line.', level: 1, kind: 'spell', cast: 2.4, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'melee', noInterrupt: true },
  cinder_quake: { id: 'cinder_quake', name: 'Cinderquake', icon: 'fire', desc: 'The Ashwalker stamps, and the ground round it splits and spews cinders.', level: 1, kind: 'spell', cast: 2.6, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'fire', noInterrupt: true },
  ash_stride: { id: 'ash_stride', name: 'Ash Stride', icon: 'warcry', desc: 'The Ashwalker turns on someone behind its foe and strides down on them, trampling all in its way.', level: 1, kind: 'spell', cast: 2.4, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'melee', noInterrupt: true },
  death_knell: { id: 'death_knell', name: 'Death Knell', icon: 'skull', desc: 'Sexton Mord tolls the barrow bell, and the dead around him get up. Blows do not stop him; a stun or a silence does.', level: 1, kind: 'spell', cast: 3.5, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'void', noInterrupt: true },
  dread_gaze: { id: 'dread_gaze', name: 'Dread Gaze', icon: 'skull', desc: 'Lady Ashgrave fixes her dead stare on one enemy, who is struck with dread unless they get out of her sight.', level: 1, kind: 'spell', cast: 4, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'void', noInterrupt: true },
  thorn_snare: { id: 'thorn_snare', name: 'Thorn Snare', icon: 'vines', desc: 'Mother Thistle calls up briars round her enemies. Whoever they catch is held fast and can’t cast until someone cuts the briar down.', level: 1, kind: 'spell', cast: 2.5, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'nature', noInterrupt: true },
  gloam_feed: { id: 'gloam_feed', name: 'Gloaming', icon: 'bolt', desc: 'The Gloamwing flickers and draws on every wisp near it, healing itself for each one still alight.', level: 1, kind: 'spell', cast: 3, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'energy', noInterrupt: true },
  seer_prophecy: { id: 'seer_prophecy', name: 'Frozen Prophecy', icon: 'frost', desc: 'The Pale Seer hides among her mirror images and foretells a killing frost. Only the real one casts: one blow breaks it off.', level: 1, kind: 'spell', cast: 5, costType: 'endu', cost: 0, target: 'enemy', range: 40, school: 'cold' },
  forsworn_rally: { id: 'forsworn_rally', name: 'Rally the Forsworn', icon: 'warcry', desc: 'Ser Varric calls the oathbreakers of the marches to him.', level: 1, kind: 'spell', cast: 2.5, costType: 'endu', cost: 0, target: 'enemy', range: 60, school: 'melee', noInterrupt: true },
  slam: { id: 'slam', name: 'ground slam', icon: 'stun', desc: '', level: 1, kind: 'instant', costType: 'endu', cost: 0, cd: 18, range: 5, target: 'enemy', school: 'melee', bonus: 0.6, effects: [{ type: 'stun', dur: 2 }] },
};

export const SPRINT_SPEED = 1.35;
export const RUN_SPEED = 7.2;

// ---------- Monsters ----------

export type Shape = 'humanoid' | 'quadruped' | 'spider' | 'sprite' | 'treant';

/** Costume pieces the hero model carries for humanoid monsters (see art/hero.py). */
export type MobGear = 'Mask' | 'Mantle' | 'Quiver' | 'Tatters' | 'Pauldrons' | 'Lantern';

export interface MobDef {
  id: string;
  name: string;
  shape: Shape;
  /** quadrupeds: 'wolf' | 'boar' | 'bear' | 'rat' */
  variant?: string;
  color: string;
  color2: string;
  scale: number;
  levels: [number, number];
  realms?: RealmId[];
  hp: number; // multiplier
  dmg: number;
  speed: number;
  aggro: number; // metres; 0 = only fights back
  social?: boolean;
  weapon: WeaponKind;
  abilities?: string[];
  armor?: number;
  ranged?: boolean;
  caster?: boolean;
  flees?: boolean;
  look?: {
    body: string; trim: string; weapon?: 'sword' | 'bow' | 'staff' | 'mace' | 'none'; helm?: boolean | 'hood'; shield?: boolean;
    /** costume pieces from the hero model, so each kind of outlaw has its own outline */
    wear?: MobGear[];
    bones?: boolean; bare?: boolean;
  };
  /** gets back up once, a few seconds after dying */
  rises?: boolean;
  /** breaks into two smaller ones when it dies (behaviours.ts) */
  splits?: boolean;
  /** waits buried, bites hard when it bursts out, and digs in when kept away (behaviours.ts) */
  burrows?: boolean;
  /** turns most blows from its front with a shield (behaviours.ts) */
  shielded?: boolean;
  /** bursts when it dies, hurting everything near */
  explodes?: boolean;
  /** hidden until you come close, like a stealther */
  lurks?: boolean;
  /** fights harder below 30% health */
  enrage?: boolean;
  /** a beast that, badly hurt, calls and runs to the nearest of its kind and brings it back */
  fetches?: boolean;
  /** only found in dungeons */
  dungeon?: boolean;
  /** only found in a homeland's outer reaches, always as an elite */
  reaches?: boolean;
  /** the mistborn of the frontier: camps between the keeps, out of the war (frontierWilds.ts) */
  frontier?: boolean;
  /** only found on the Shattered Isles, always as an elite (isleCamps.ts) */
  isles?: boolean;
}

export const MOBS: MobDef[] = [
  { id: 'rat', name: 'river rat', shape: 'quadruped', variant: 'rat', color: '#6d5b4b', color2: '#a1887f', scale: 0.45, levels: [1, 3], hp: 0.8, dmg: 0.8, speed: 5.5, aggro: 0, weapon: 'fangs', flees: true },
  { id: 'young_wolf', name: 'young wolf', shape: 'quadruped', variant: 'wolf', color: '#8d8478', color2: '#cfc6b8', scale: 0.75, levels: [1, 4], hp: 0.9, dmg: 0.95, speed: 6.5, aggro: 0, social: true, weapon: 'fangs' },
  { id: 'boar', name: 'wild boar', shape: 'quadruped', variant: 'boar', color: '#7c5639', color2: '#6e4c36', scale: 0.85, levels: [2, 7], hp: 1.15, dmg: 0.95, speed: 6, aggro: 0, weapon: 'fangs', fetches: true },
  { id: 'grey_wolf', name: 'grey wolf', shape: 'quadruped', variant: 'wolf', color: '#6f6f6f', color2: '#bdbdbd', scale: 0.95, levels: [4, 10], hp: 1, dmg: 1, speed: 6.8, aggro: 11, social: true, weapon: 'fangs', fetches: true },
  { id: 'brigand', name: 'brigand', shape: 'humanoid', color: '#6b4f3a', color2: '#3b2f28', scale: 1, levels: [4, 12], hp: 1, dmg: 1.05, speed: 6.2, aggro: 13, social: true, weapon: 'sword', look: { body: '#5b4636', trim: '#8a2f2f', weapon: 'sword', helm: 'hood', wear: ['Mask'] } },
  { id: 'brigand_shieldman', name: 'brigand shieldman', shape: 'humanoid', color: '#5b5048', color2: '#3b2f28', scale: 1.05, levels: [7, 13], hp: 1.1, dmg: 0.95, speed: 6, aggro: 13, social: true, weapon: 'sword', shielded: true, look: { body: '#4a4038', trim: '#8a2f2f', weapon: 'sword', helm: true, shield: true, wear: ['Mask'] } },
  { id: 'brigand_archer', name: 'brigand bowman', shape: 'humanoid', color: '#5a5a3a', color2: '#3b2f28', scale: 1, levels: [5, 12], hp: 0.85, dmg: 0.9, speed: 6.2, aggro: 18, social: true, weapon: 'bow', ranged: true, look: { body: '#4f5a35', trim: '#8a2f2f', weapon: 'bow', helm: 'hood', wear: ['Mask', 'Quiver'] } },
  { id: 'trapdoor_spider', name: 'trapdoor spider', shape: 'spider', variant: 'spider', color: '#b89a64', color2: '#6a4a2a', scale: 1.05, levels: [8, 14], hp: 1, dmg: 1, speed: 6.5, aggro: 6, weapon: 'fangs', lurks: true, burrows: true },
  { id: 'spider', name: 'cave spider', shape: 'spider', variant: 'spider', color: '#2b2b33', color2: '#7a1f2b', scale: 1, levels: [6, 13], hp: 0.95, dmg: 0.95, speed: 6.5, aggro: 10, weapon: 'fangs', abilities: ['venom'] },
  { id: 'bear', name: 'moss bear', shape: 'quadruped', variant: 'bear', color: '#4e3b2a', color2: '#5f7a3a', scale: 1.3, levels: [9, 16], realms: [1, 2], hp: 1.35, dmg: 1.1, speed: 6, aggro: 0, weapon: 'claws' },
  { id: 'sprite', name: 'bog sprite', shape: 'sprite', variant: 'fae', color: '#6fe3c1', color2: '#1d6b57', scale: 0.8, levels: [6, 14], realms: [1], hp: 0.75, dmg: 0.8, speed: 6, aggro: 16, weapon: 'spores', caster: true, abilities: ['bog_bolt'] },
  { id: 'wight', name: 'barrow wight', shape: 'humanoid', variant: 'wight', color: '#cfc8b0', color2: '#3d4a52', scale: 1.05, levels: [10, 17], realms: [0], hp: 1.1, dmg: 1.05, speed: 6, aggro: 13, weapon: 'sword', look: { body: '#3d4a52', trim: '#9aa7b0', weapon: 'sword', bones: true, helm: true } },
  { id: 'ice_wolf', name: 'rime wolf', shape: 'quadruped', variant: 'wolf', color: '#dfe8ef', color2: '#8fb5d0', scale: 1.05, levels: [8, 15], realms: [2], hp: 1, dmg: 1.05, speed: 7, aggro: 12, social: true, weapon: 'fangs', fetches: true },
  { id: 'treant', name: 'thornback treant', shape: 'treant', variant: 'treant', color: '#5b4030', color2: '#4f7f36', scale: 1.7, levels: [12, 19], realms: [1], hp: 1.6, dmg: 1.1, speed: 4.4, aggro: 9, weapon: 'branch', abilities: ['slam'], armor: 1.3 },
  { id: 'troll', name: 'frost troll', shape: 'humanoid', variant: 'troll', color: '#7fa0a8', color2: '#3e5560', scale: 1.75, levels: [13, 19], realms: [2], hp: 1.55, dmg: 1.15, speed: 5.6, aggro: 12, weapon: 'fists', abilities: ['slam'], look: { body: '#5c7a83', trim: '#d8e4e8', weapon: 'none' } },
  { id: 'dire_wolf', name: 'dire wolf', shape: 'quadruped', variant: 'wolf', color: '#2f2a28', color2: '#6b5f58', scale: 1.25, levels: [12, 19], hp: 1.1, dmg: 1.1, speed: 7.2, aggro: 14, social: true, weapon: 'fangs', fetches: true },
  { id: 'fallen', name: 'fallen knight', shape: 'humanoid', color: '#34363d', color2: '#6b1f24', scale: 1.1, levels: [14, 19], realms: [0], hp: 1.3, dmg: 1.15, speed: 6, aggro: 13, weapon: 'sword', armor: 1.3, look: { body: '#2c2e34', trim: '#6b1f24', weapon: 'sword', helm: true, shield: true, wear: ['Tatters'] } },
  // added with dungeons: each brings a behaviour of its own
  { id: 'shore_crab', name: 'shore crab', shape: 'spider', variant: 'crab', color: '#b5532f', color2: '#e8a070', scale: 0.85, levels: [2, 8], hp: 1.1, dmg: 0.85, speed: 4.6, aggro: 0, weapon: 'claws', armor: 1.6 },
  { id: 'storm_harpy', name: 'storm harpy', shape: 'sprite', variant: 'harpy', color: '#9a7a52', color2: '#e0c88a', scale: 0.95, levels: [7, 13], realms: [0, 2], hp: 0.8, dmg: 0.95, speed: 6.5, aggro: 15, weapon: 'claws', caster: true, abilities: ['spark_bolt'] },
  { id: 'brigand_chief', name: 'brigand chief', shape: 'humanoid', color: '#6b4f3a', color2: '#3b2f28', scale: 1.15, levels: [8, 14], hp: 1.35, dmg: 1.15, speed: 6.2, aggro: 14, weapon: 'sword', enrage: true, abilities: ['band_call'], look: { body: '#3b2f28', trim: '#c9a23a', weapon: 'sword', helm: true, wear: ['Mantle'] } },
  { id: 'ogre', name: 'hill ogre', shape: 'humanoid', variant: 'ogre', color: '#9a8a62', color2: '#4a3a2a', scale: 1.6, levels: [10, 17], hp: 1.5, dmg: 1.2, speed: 5.8, aggro: 12, weapon: 'fists', abilities: ['rush'], look: { body: '#5a4a30', trim: '#3a2a1a', weapon: 'mace', bare: true } },
  { id: 'skeleton', name: 'skeleton', shape: 'humanoid', variant: 'skeleton', color: '#d9d2bc', color2: '#3d3a36', scale: 1, levels: [6, 16], realms: [0], hp: 0.9, dmg: 1, speed: 5.6, aggro: 12, social: true, weapon: 'sword', rises: true, look: { body: '#2e2a26', trim: '#d9d2bc', weapon: 'sword', bones: true } },
  { id: 'ghoul', name: 'ghoul', shape: 'humanoid', variant: 'ghoul', color: '#8a9a72', color2: '#2a2a20', scale: 0.95, levels: [8, 16], realms: [0], hp: 0.9, dmg: 1.05, speed: 7, aggro: 13, social: true, weapon: 'claws', abilities: ['venom'], look: { body: '#4a5440', trim: '#2a2a20', weapon: 'none', bare: true } },
  { id: 'bone_piper', name: 'bone piper', shape: 'humanoid', color: '#4a3a56', color2: '#d9c27a', scale: 1, levels: [11, 17], realms: [0], hp: 0.85, dmg: 0.85, speed: 6, aggro: 14, weapon: 'staff', caster: true, abilities: ['shadow_bolt', 'raise_bones'], look: { body: '#2a2030', trim: '#d9c27a', weapon: 'staff', wear: ['Lantern'] } },
  { id: 'grave_caller', name: 'grave caller', shape: 'humanoid', color: '#4a3a56', color2: '#9a7ac0', scale: 1, levels: [10, 17], realms: [0], hp: 0.85, dmg: 0.9, speed: 6, aggro: 14, weapon: 'staff', caster: true, abilities: ['shadow_bolt', 'dark_mend'], look: { body: '#2a2030', trim: '#9a7ac0', weapon: 'staff', wear: ['Lantern'] } },
  { id: 'rime_shardling', name: 'rime shardling', shape: 'sprite', variant: 'wisp', color: '#e4f4ff', color2: '#3f86c8', scale: 1, levels: [6, 12], realms: [2], hp: 1, dmg: 0.95, speed: 6.2, aggro: 12, weapon: 'spores', splits: true },
  { id: 'wisp', name: 'will-o’-wisp', shape: 'sprite', variant: 'wisp', color: '#c8ecff', color2: '#5a9ad8', scale: 0.55, levels: [5, 15], realms: [1], hp: 0.6, dmg: 0.9, speed: 6.5, aggro: 12, weapon: 'spores', caster: true, explodes: true, abilities: ['spark_bolt'] },
  { id: 'briar', name: 'thorn briar', shape: 'treant', variant: 'treant', color: '#3f3022', color2: '#6f8f2a', scale: 0.5, levels: [1, 20], hp: 0.35, dmg: 0, speed: 0, aggro: 0, weapon: 'branch', armor: 0.6, dungeon: true },
  { id: 'spriggan', name: 'spriggan', shape: 'treant', variant: 'treant', color: '#6b5030', color2: '#9fcf4a', scale: 0.95, levels: [9, 16], realms: [1], hp: 1.1, dmg: 1, speed: 5.4, aggro: 11, weapon: 'branch', abilities: ['strangle'] },
  { id: 'ice_wraith', name: 'ice wraith', shape: 'sprite', variant: 'wraith', color: '#eef6ff', color2: '#8ab8e0', scale: 1, levels: [10, 17], realms: [2], hp: 0.8, dmg: 1, speed: 6, aggro: 14, weapon: 'spores', caster: true, lurks: true, abilities: ['bog_bolt'] },
  { id: 'ice_crawler', name: 'ice crawler', shape: 'spider', variant: 'ice_crawler', color: '#cfe4f0', color2: '#4a7a98', scale: 1.1, levels: [11, 17], realms: [2], hp: 1, dmg: 1, speed: 6.2, aggro: 10, weapon: 'fangs', abilities: ['venom'], armor: 1.2 },
  { id: 'frost_giant', name: 'frost giant', shape: 'humanoid', variant: 'giant', color: '#a8c8d8', color2: '#e0eef4', scale: 2.2, levels: [16, 20], realms: [2], hp: 1.8, dmg: 1.25, speed: 5.4, aggro: 12, weapon: 'fists', abilities: ['slam'], dungeon: true, look: { body: '#5c7a8a', trim: '#e0eef4', weapon: 'none', bare: true } },
  // the outer reaches: each homeland's far country, where a hero at the cap still finds a fight
  { id: 'oathbreaker', name: 'oathbreaker', shape: 'humanoid', color: '#3a3f47', color2: '#b08d3a', scale: 1.15, levels: [19, 21], realms: [0], hp: 0.95, dmg: 0.95, speed: 6, aggro: 15, social: true, weapon: 'mace', armor: 1.35, abilities: ['grave_cleave'], reaches: true, look: { body: '#2f343b', trim: '#b08d3a', weapon: 'mace', helm: true, wear: ['Pauldrons', 'Tatters'] } },
  { id: 'grove_warden', name: 'grove warden', shape: 'treant', variant: 'grove_warden', color: '#6b6650', color2: '#c3d86a', scale: 1.35, levels: [19, 21], realms: [1], hp: 0.85, dmg: 0.85, speed: 4.6, aggro: 15, social: true, weapon: 'branch', caster: true, abilities: ['grove_ward', 'bog_bolt'], armor: 1.1, reaches: true },
  { id: 'rime_jotun', name: 'rime jotun', shape: 'humanoid', variant: 'rime_jotun', color: '#b8cfdc', color2: '#5c7090', scale: 1.9, levels: [19, 21], realms: [2], hp: 1.15, dmg: 1, speed: 5.4, aggro: 14, weapon: 'fists', abilities: ['frost_breath'], reaches: true, look: { body: '#4f6a7a', trim: '#d8e6ee', weapon: 'none', bare: true } },
  { id: 'cultist', name: 'mistcaller', shape: 'humanoid', color: '#4a3a66', color2: '#a58bd6', scale: 1, levels: [9, 18], hp: 0.85, dmg: 0.9, speed: 6, aggro: 15, social: true, weapon: 'staff', caster: true, abilities: ['bog_bolt', 'mist_ward'], look: { body: '#3e2f5c', trim: '#a58bd6', weapon: 'staff', wear: ['Mask', 'Tatters'] } },
  // the mistborn, who hold Highcrown when the war starts, camp on the frontier between the keeps
  { id: 'mist_sentinel', name: 'mistborn sentinel', shape: 'humanoid', color: '#3d4a5a', color2: '#9fb2c8', scale: 1.05, levels: [18, 21], hp: 1.2, dmg: 1, speed: 6, aggro: 14, social: true, weapon: 'sword', armor: 1.3, frontier: true, look: { body: '#3d4a5a', trim: '#9fb2c8', weapon: 'sword', helm: true, shield: true, wear: ['Pauldrons'] } },
  { id: 'mist_archer', name: 'mistborn archer', shape: 'humanoid', color: '#3d4a5a', color2: '#9fb2c8', scale: 1, levels: [18, 21], hp: 0.9, dmg: 0.95, speed: 6.2, aggro: 18, social: true, weapon: 'bow', ranged: true, frontier: true, look: { body: '#3d4a5a', trim: '#9fb2c8', weapon: 'bow', helm: 'hood', wear: ['Quiver'] } },
  { id: 'mist_seer', name: 'mistborn seer', shape: 'humanoid', color: '#3d4a5a', color2: '#9fb2c8', scale: 1, levels: [18, 21], hp: 0.85, dmg: 0.9, speed: 6, aggro: 15, social: true, weapon: 'staff', caster: true, abilities: ['bog_bolt', 'mist_ward'], frontier: true, look: { body: '#3d4a5a', trim: '#9fb2c8', weapon: 'staff', helm: 'hood', wear: ['Mantle'] } },
  // the Shattered Isles' own (isleCamps.ts): wreckers on the coves, the drowned garrison of the fort, and the temple's keepers
  { id: 'wrecker', name: 'wrecker', shape: 'humanoid', color: '#5a5040', color2: '#c8b48a', scale: 1, levels: [18, 19], hp: 1, dmg: 1, speed: 6.2, aggro: 13, social: true, weapon: 'sword', isles: true, look: { body: '#4a5560', trim: '#c8b48a', weapon: 'sword', helm: 'hood', wear: ['Mask'] } },
  { id: 'wreck_lookout', name: 'wreckers’ lookout', shape: 'humanoid', color: '#5a5040', color2: '#c8b48a', scale: 1, levels: [18, 19], hp: 0.85, dmg: 0.95, speed: 6.2, aggro: 22, social: true, weapon: 'bow', ranged: true, isles: true, look: { body: '#4a5560', trim: '#c8b48a', weapon: 'bow', helm: 'hood', wear: ['Quiver'] } },
  { id: 'drowned_legionary', name: 'drowned legionary', shape: 'humanoid', color: '#3a4a48', color2: '#7a8a6a', scale: 1.05, levels: [19, 20], hp: 1.15, dmg: 0.95, speed: 5.8, aggro: 14, social: true, weapon: 'sword', armor: 1.3, shielded: true, isles: true, look: { body: '#34403e', trim: '#8a3a2a', weapon: 'sword', helm: true, shield: true, wear: ['Pauldrons', 'Tatters'] } },
  { id: 'ash_priest', name: 'ash priest', shape: 'humanoid', color: '#3a3430', color2: '#e2632b', scale: 1, levels: [19, 20], hp: 0.85, dmg: 0.9, speed: 6, aggro: 15, social: true, weapon: 'staff', caster: true, abilities: ['spark_bolt', 'dark_mend'], isles: true, look: { body: '#2e2a28', trim: '#e2632b', weapon: 'staff', helm: 'hood', wear: ['Mantle'] } },
  { id: 'basalt_guardian', name: 'basalt guardian', shape: 'humanoid', variant: 'ogre', color: '#4a4648', color2: '#e2632b', scale: 1.9, levels: [19, 20], hp: 2, dmg: 1.25, speed: 4.6, aggro: 11, weapon: 'fists', abilities: ['slam'], armor: 1.4, isles: true, look: { body: '#3a3638', trim: '#e2632b', weapon: 'mace', bare: true } },
  { id: 'cinder_acolyte', name: 'cinder acolyte', shape: 'humanoid', color: '#3a3430', color2: '#e2632b', scale: 0.95, levels: [19, 20], hp: 0.8, dmg: 0.9, speed: 6, aggro: 14, social: true, weapon: 'staff', caster: true, abilities: ['spark_bolt'], isles: true, look: { body: '#4a2a22', trim: '#e2632b', weapon: 'staff', helm: 'hood', wear: ['Tatters'] } },
  // the Ashwalker's body (isleBoss.ts): a giant of basalt with embers in its cracks
  { id: 'cinder_giant', name: 'cinder giant', shape: 'humanoid', variant: 'giant', color: '#4a4440', color2: '#e2632b', scale: 2.2, levels: [20, 22], hp: 1.8, dmg: 1.25, speed: 5.4, aggro: 16, weapon: 'fists', isles: true, look: { body: '#3a3634', trim: '#e2632b', weapon: 'none', bare: true } },
];
export const MOB_BY_ID = Object.fromEntries(MOBS.map((m) => [m.id, m]));

/** Dungeon mini-bosses and bosses: a monster made bigger and given a script. */
export interface BossDef {
  id: string;
  name: string;
  mob: string;
  variant?: string;
  scale: number;
  hpMul: number;
  dmgMul: number;
  abilities: string[];
  /** at these shares of health, call adds */
  summons?: { at: number; mob: string; n: number; say: string }[];
  /** below this share of health, hits harder and moves faster */
  enrageAt?: number;
  /** said on the first blow */
  say?: string;
  boss?: boolean;
}

/**
 * A world boss's health and damage against a plain monster of its level, whatever it is built on:
 * each is divided by its own monster's (and the treant's bark) so the three come out the same. Ser Aldous
 * hits a fifth softer, as his bell brings the dead up to fight beside him.
 */
const HP_WB = 22 * 1.1, DMG_WB = 0.6 * 1.05;

export const BOSSES: Record<string, BossDef> = {
  cinder_keeper: { id: 'cinder_keeper', name: 'Keeper of Coals', mob: 'grave_caller', hpMul: 4, dmgMul: 0.9, scale: 1.4, abilities: ['shadow_bolt', 'dark_mend'], say: 'Leave my coals to burn.' },
  ash_sentinel: { id: 'ash_sentinel', name: 'The Ash Sentinel', mob: 'wight', hpMul: 5, dmgMul: 0.85, scale: 1.5, abilities: ['rush', 'grave_cleave'], enrageAt: 0.25 },
  forge_regent: {
    id: 'forge_regent', name: 'The Forge Regent', mob: 'fallen', hpMul: 8, dmgMul: 0.7, scale: 1.8,
    abilities: ['grave_cleave'], boss: true, enrageAt: 0.2, say: 'Three crowns above. One master below.',
    summons: [{ at: 0.55, mob: 'wisp', n: 2, say: 'The furnace stirs!' }],
  },
  sexton_mord: { id: 'sexton_mord', name: 'Sexton Mord', mob: 'grave_caller', scale: 1.3, hpMul: 5, dmgMul: 0.9, abilities: ['shadow_bolt', 'dark_mend'], summons: [{ at: 0.5, mob: 'skeleton', n: 2, say: 'Up, my children! Up!' }], say: 'More bones for the barrow.' },
  lady_ashgrave: { id: 'lady_ashgrave', name: 'Lady Ashgrave', mob: 'wight', scale: 1.4, hpMul: 6, dmgMul: 0.9, abilities: ['grave_cleave'], enrageAt: 0.25, say: 'You walk on my husband’s grave.' },
  barrow_king: {
    // his guard climbs out of the graves round him at 60% and 30% (bossMoves.ts)
    id: 'barrow_king', name: 'The Barrow King', mob: 'fallen', scale: 1.8, hpMul: 8, dmgMul: 0.7, abilities: ['grave_cleave'], boss: true, enrageAt: 0.2, say: 'Kneel to your king!',
  },
  mother_thistle: { id: 'mother_thistle', name: 'Mother Thistle', mob: 'spriggan', scale: 1.5, hpMul: 6, dmgMul: 0.9, abilities: ['slam'], enrageAt: 0.3, say: 'Mind the thorns, little ones.' },
  gloamwing: { id: 'gloamwing', name: 'Gloamwing', mob: 'wisp', scale: 1.6, hpMul: 9, dmgMul: 0.9, abilities: ['spark_bolt'], summons: [{ at: 0.5, mob: 'wisp', n: 2, say: 'The Gloamwing flickers and splits!' }] },
  the_rotheart: {
    id: 'the_rotheart', name: 'The Rotheart', mob: 'treant', variant: 'rotheart', scale: 2.5, hpMul: 9, dmgMul: 0.8, abilities: ['slam'], boss: true, enrageAt: 0.25, say: 'Root and rot, root and rot…',
    summons: [{ at: 0.66, mob: 'wisp', n: 2, say: 'Lights gather in the dark around the Rotheart!' }, { at: 0.33, mob: 'spriggan', n: 2, say: 'The Rotheart’s children tear free of its bark!' }],
  },
  // the Smugglers' Cellars, Valmora's first dungeon
  tam_half_ear: { id: 'tam_half_ear', name: 'Tam Half-Ear', mob: 'brigand_chief', scale: 1.3, hpMul: 4, dmgMul: 0.9, abilities: ['band_call'], enrageAt: 0.3, say: 'Nobody leaves with what they saw.' },
  mother_coin: {
    id: 'mother_coin', name: 'Mother Coin', mob: 'cultist', scale: 1.4, hpMul: 6, dmgMul: 0.8, abilities: ['bog_bolt', 'mist_ward'], boss: true, say: 'Every coin in this cellar is mine, and so are you.',
    summons: [{ at: 0.5, mob: 'brigand', n: 2, say: 'Boys! Earn your share!' }],
  },
  // Webwood Burrow, Eldwyn's first dungeon
  silkmother: { id: 'silkmother', name: 'Silkmother', mob: 'spider', scale: 1.6, hpMul: 4, dmgMul: 0.9, abilities: ['venom'], say: 'The silk sang of you.' },
  bog_king: {
    id: 'bog_king', name: 'The Bog King', mob: 'sprite', scale: 2, hpMul: 6, dmgMul: 0.8, abilities: ['bog_bolt'], boss: true, say: 'Kneel in the mud, little crown-thief.',
    summons: [{ at: 0.6, mob: 'wisp', n: 2, say: 'Lights rise from the bog to guard their king!' }, { at: 0.3, mob: 'wisp', n: 2, say: 'The Bog King calls his court!' }],
  },
  // Frostfang Den, Hroth's first dungeon
  skoll_one_eye: { id: 'skoll_one_eye', name: 'Skoll One-Eye', mob: 'ice_wolf', scale: 1.6, hpMul: 4, dmgMul: 0.9, abilities: ['rush'] },
  den_mother: {
    id: 'den_mother', name: 'The Den Mother', mob: 'bear', scale: 1.8, hpMul: 6, dmgMul: 0.8, abilities: ['slam'], boss: true, enrageAt: 0.3,
    summons: [{ at: 0.6, mob: 'ice_wolf', n: 2, say: 'The Den Mother roars, and wolves answer from the dark!' }],
  },
  // the world bosses: one great monster to each homeland, woken on a schedule (worldBoss.ts); their moves are in bossMoves.ts
  ser_aldous: { id: 'ser_aldous', name: 'Ser Aldous the Unburied', mob: 'wight', scale: 2.4, hpMul: HP_WB / 1.1, dmgMul: DMG_WB * 0.8 / 1.05, abilities: [], boss: true, enrageAt: 0.2, say: 'Who breaks my rest? Kneel, and be buried with me.' },
  grandfather_thorn: { id: 'grandfather_thorn', name: 'Grandfather Thorn', mob: 'treant', scale: 3.2, hpMul: HP_WB / 1.6 / 1.3, dmgMul: DMG_WB / 1.1, abilities: [], boss: true, enrageAt: 0.2, say: 'Little axes. Little fires. I remember them all.' },
  bergelmir: { id: 'bergelmir', name: 'Bergelmir', mob: 'frost_giant', scale: 3.4, hpMul: HP_WB / 1.8, dmgMul: DMG_WB / 1.25, abilities: [], boss: true, enrageAt: 0.2, say: 'Small, warm things. I will grind you into the snow.' },
  // the Shattered Isles' own, walking a circuit of Cinder Peak (isleBoss.ts)
  ashwalker: { id: 'ashwalker', name: 'The Ashwalker', mob: 'cinder_giant', scale: 3.4, hpMul: HP_WB / 1.8, dmgMul: DMG_WB / 1.25, abilities: [], boss: true, enrageAt: 0.2, say: 'Who walks on my mountain?' },
  skadis_hound: { id: 'skadis_hound', name: 'Skadi’s Hound', mob: 'ice_wolf', scale: 1.9, hpMul: 6, dmgMul: 0.9, abilities: ['rush'], enrageAt: 0.3 },
  pale_seer: { id: 'pale_seer', name: 'The Pale Seer', mob: 'ice_wraith', scale: 1.4, hpMul: 6, dmgMul: 0.9, abilities: ['bog_bolt'], say: 'I saw you coming.' }, // mirror images at 66% and 33% (bossMoves.ts)
  hrimthurs: {
    id: 'hrimthurs', name: 'Hrimthurs', mob: 'frost_giant', scale: 2.6, hpMul: 9, dmgMul: 0.8, abilities: ['slam'], boss: true, enrageAt: 0.25, say: 'Who wakes Hrimthurs?',
    summons: [{ at: 0.5, mob: 'ice_wraith', n: 2, say: 'Hrimthurs bellows, and the walls of ice crack open!' }],
  },
};

/** Unique, rarely seen monsters with better loot. */
export const NAMED: {
  mob: string; name: string; realm?: RealmId;
  /** winds up and charges in a straight line */ charges?: true;
  /** lives in its realm's outer reaches: a long respawn and a Superior drop */ reaches?: true;
  /** what it can do on top of its kind */ abilities?: string[];
  /** rises at one of its realm's ruins on some nights, never in a camp or on a bounty */ night?: true;
  /** stands at one mistborn camp on the frontier, chosen by the seed; never on a bounty */ frontier?: true;
}[] = [
  { mob: 'grey_wolf', name: 'Old Greyjaw' },
  { mob: 'boar', name: 'Tuskarr the Bristled', charges: true },
  { mob: 'brigand', name: 'Black Hesk' },
  { mob: 'spider', name: 'Mother Webb' },
  { mob: 'wight', name: 'The Unquiet Earl', realm: 0 },
  { mob: 'fallen', name: 'Ser Calloway the Lost', realm: 0 },
  { mob: 'treant', name: 'Elderbark', realm: 1 },
  { mob: 'sprite', name: 'Willowisp', realm: 1 },
  { mob: 'troll', name: 'Grundvald', realm: 2 },
  { mob: 'ice_wolf', name: 'Fenra Whitefang', realm: 2 },
  { mob: 'dire_wolf', name: 'Gorehowl' },
  { mob: 'cultist', name: 'Mother Morrow' },
  // one more for the early levels and one for the middle in each homeland, so the Taskmaster always has a name to put a price on
  { mob: 'brigand', name: 'Crooked Ned', realm: 0 },
  { mob: 'ghoul', name: 'The Gnawing Widow', realm: 0 },
  { mob: 'boar', name: 'Old Mossback', realm: 1 },
  { mob: 'spriggan', name: 'Briarback', realm: 1 },
  { mob: 'shore_crab', name: 'Clackjaw', realm: 2 },
  { mob: 'storm_harpy', name: 'Skrieka the Shrill', realm: 2 },
  // one in each realm's outer reaches, each with something to learn
  { mob: 'oathbreaker', name: 'Ser Varric the Forsworn', realm: 0, reaches: true, abilities: ['forsworn_rally'] },
  { mob: 'grove_warden', name: 'Oldroot the Wakeful', realm: 1, reaches: true, abilities: ['grove_shelter', 'strangling_roots'] },
  { mob: 'rime_jotun', name: 'Hrungnir Frostbrow', realm: 2, reaches: true, charges: true },
  // the mistborn's own, at one camp on the frontier
  { mob: 'mist_seer', name: 'The Herald of the Mist', frontier: true },
  // one in each homeland that walks only by night, at a ruin
  { mob: 'grave_caller', name: 'The Lantern Widow', realm: 0, night: true },
  { mob: 'wisp', name: 'Pale Jenny', realm: 1, night: true },
  { mob: 'ice_wraith', name: 'The Rimewalker', realm: 2, night: true },
];

/**
 * The packs of each realm's outer reaches, the first of each the camp's lord: oathbreakers with
 * fallen knights in Valmora, grove wardens shielding thornback treants and dire wolves in Eldwyn,
 * rime jotuns with frost trolls and rime wolves in Hroth. Every one an elite.
 */
export const REACHES_PACKS: Record<RealmId, string[][]> = {
  0: [['oathbreaker', 'oathbreaker'], ['oathbreaker', 'fallen'], ['oathbreaker', 'oathbreaker', 'fallen'], ['fallen', 'oathbreaker']],
  1: [['grove_warden', 'treant'], ['grove_warden', 'treant', 'treant'], ['grove_warden', 'dire_wolf', 'dire_wolf'], ['treant', 'grove_warden']],
  2: [['rime_jotun', 'troll'], ['rime_jotun', 'rime_jotun'], ['rime_jotun', 'ice_wolf', 'ice_wolf'], ['troll', 'troll', 'rime_jotun']],
};
/** Reaches elites come back after this many seconds; their named lords after `REACHES_NAMED_RESPAWN`. */
export const REACHES_RESPAWN: [number, number] = [150, 240];
export const REACHES_NAMED_RESPAWN = 1500;

/**
 * A charger's rhythm, in seconds and metres. It backs off if you are close, paws the ground while it
 * turns to follow you, lowers its head and holds its aim, rushes in a straight line, then stands
 * winded with its flank to whoever stepped aside.
 */
export const CHARGE = {
  /** after the fight starts, and between charges */
  first: 4, cooldown: 14,
  /** it backs off to at least this far before pawing, for up to `backoffTime` */
  backoff: 7, backoffTime: 1.5,
  windup: 1, aim: 0.4,
  speed: 16, overshoot: 6, max: 24,
  winded: 2.5,
  /** times its ordinary swing */
  damage: 2,
  /** what it takes while winded: its flank is open */
  exposed: 1.5,
};

// ---------- Curves ----------

export const MAX_LEVEL = 20;
export const xpToNext = (lvl: number) => Math.round(80 * Math.pow(lvl, 1.9));
export const mobXp = (lvl: number) => Math.round(24 * Math.pow(lvl, 1.5));

export function mobHp(lvl: number) {
  return 30 + lvl * 22;
}
export function mobDps(lvl: number) {
  return 1.4 + lvl * 1.7;
}
export function weaponDps(ilvl: number, quality = 1) {
  return (2.2 + ilvl * 0.95) * quality;
}
export function armorAf(ilvl: number, quality = 1) {
  return (3 + ilvl * 1.7) * quality;
}

export type ConColor = 'grey' | 'green' | 'blue' | 'yellow' | 'orange' | 'red' | 'purple';
export function conColor(viewer: number, target: number): ConColor {
  const d = target - viewer;
  const greyAt = viewer < 10 ? -4 : -5;
  if (d <= greyAt) return 'grey';
  if (d <= -3) return 'green';
  if (d <= -1) return 'blue';
  if (d === 0) return 'yellow';
  if (d <= 2) return 'orange';
  if (d === 3) return 'red';
  return 'purple';
}
export const CON_HEX: Record<ConColor, string> = {
  grey: '#9e9e9e', green: '#4cd964', blue: '#4aa3ff', yellow: '#ffd84a', orange: '#ff9f2e', red: '#ff4b3e', purple: '#c77dff',
};
export const CON_XP: Record<ConColor, number> = { grey: 0, green: 0.45, blue: 0.75, yellow: 1, orange: 1.25, red: 1.5, purple: 1.8 };
/** The bands from the weakest to the strongest. */
export const CON_ORDER: readonly ConColor[] = ['grey', 'green', 'blue', 'yellow', 'orange', 'red', 'purple'];
/**
 * How each band reads without its colour: a name, and a mark drawn as an SVG path in a 16 × 16 box.
 * Chevrons count down below the hero's level and up above it, a diamond is an even match, and a
 * barred ring is a monster that pays nothing. `hint` is the band's place and reward, in a player's words.
 */
export const CON_BANDS: Record<ConColor, { name: string; mark: string; hint: string }> = {
  grey: {
    name: 'Trivial',
    mark: 'M8 1.5 A6.5 6.5 0 1 1 8 14.5 A6.5 6.5 0 1 1 8 1.5 Z M8 4 A4 4 0 1 0 8 12 A4 4 0 1 0 8 4 Z M3.4 11.2 L11.2 3.4 L12.6 4.8 L4.8 12.6 Z',
    hint: 'far below you: no reward',
  },
  green: { name: 'Easy', mark: chevrons(2, 1), hint: 'well below you: little experience' },
  blue: { name: 'Fair', mark: chevrons(1, 1), hint: 'below you: less experience' },
  yellow: { name: 'Even', mark: 'M8 2 L14 8 L8 14 L2 8 Z', hint: 'your level: full experience' },
  orange: { name: 'Tough', mark: chevrons(1, -1), hint: 'above you: more experience' },
  red: { name: 'Dangerous', mark: chevrons(2, -1), hint: 'well above you: much more experience' },
  purple: { name: 'Deadly', mark: chevrons(3, -1), hint: 'far above you: run' },
};
/** `n` stacked chevrons in a 16 × 16 box, pointing down (`dir` 1) or up (-1). */
function chevrons(n: number, dir: 1 | -1) {
  const thick = n === 3 ? 2.3 : 2.8, drop = n === 3 ? 3.6 : 4.4, step = n === 3 ? 4.6 : 6;
  const h = drop + thick, top = (16 - (h + step * (n - 1))) / 2;
  const f = (v: number) => +(dir === 1 ? v : 16 - v).toFixed(2);
  let d = '';
  for (let i = 0; i < n; i++) {
    const y = top + i * step;
    // the arms at y, the point `drop` beyond them, and the inner edge `thick` behind both
    d += `M2 ${f(y)} L8 ${f(y + drop)} L14 ${f(y)} L14 ${f(y + thick)} L8 ${f(y + drop + thick)} L2 ${f(y + thick)} Z `;
  }
  return d.trim();
}

export const REALM_RANKS = [0, 400, 1200, 2800, 5500, 9500, 15000, 23000, 34000, 50000];
export const RANK_TITLES = [
  ['Recruit', 'Squire', 'Sergeant', 'Knight', 'Banneret', 'Captain', 'Lord Protector', 'Paladin', 'Marshal', 'Hero of Valmora'],
  ['Sapling', 'Thorn', 'Bramble', 'Warden of the Glade', 'Mistwalker', 'Elder Thorn', 'Oakheart', 'Champion of the Wood', 'Ard-Laoch', 'Hero of Eldwyn'],
  ['Thrall', 'Karl', 'Huscarl', 'Shieldbreaker', 'Wolfcoat', 'Raven-Feeder', 'Jarl', 'Saga-Sworn', 'Einherjar', 'Hero of Hroth'],
];
export function realmRank(rp: number) {
  let r = 0;
  while (r + 1 < REALM_RANKS.length && rp >= REALM_RANKS[r + 1]) r++;
  return r;
}

// ---------- Names ----------

const SYL: [string[], string[], string[]][] = [
  [['Ald', 'Bran', 'Cor', 'Ed', 'Gar', 'Hal', 'Is', 'Lor', 'Mer', 'Os', 'Per', 'Row', 'Tris', 'Wil', 'Ely', 'Gwen', 'Ros', 'Mar'], ['a', 'e', 'i', 'o', 'ar', 'el', 'en', 'is'], ['ric', 'wyn', 'mund', 'iel', 'ith', 'an', 'ard', 'ine', 'ot', 'ell', 'a']],
  [['Ae', 'Bri', 'Cae', 'Dei', 'Fio', 'Gra', 'Lia', 'Nia', 'Oi', 'Rho', 'Sio', 'Tad', 'Ul', 'Eo', 'Mae', 'Cia'], ['n', 'r', 'l', 'th', 'dh', 'v', 'nn'], ['ach', 'ra', 'wen', 'agh', 'an', 'ith', 'ael', 'id', 'a', 'eth']],
  [['Bjo', 'Dag', 'Ei', 'Gun', 'Hal', 'Ing', 'Kol', 'Rag', 'Sig', 'Thor', 'Ulf', 'Vig', 'Ast', 'Fre', 'Hel', 'Sol'], ['r', 'n', 'nd', 'l', 'rd', 'g'], ['ar', 'a', 'vald', 'rid', 'ulf', 'ny', 'mar', 'leif', 'hild', 'grim', 'is']],
];
export function realmName(realm: RealmId, r: () => number): string {
  const [a, b, c] = SYL[realm];
  const p = (arr: string[]) => arr[Math.floor(r() * arr.length)];
  let n = p(a) + (r() < 0.5 ? p(b) : '') + p(c);
  if (n.length > 11) n = n.slice(0, 11);
  return n[0].toUpperCase() + n.slice(1).toLowerCase();
}
