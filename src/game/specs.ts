/**
 * Specialization lines. Every class has three; each starts at 1 and is raised with points
 * earned on levelling (1.5 × the new level). Raising a line from n to n+1 costs n+1 points,
 * and no line can go above your level. A line's level unlocks its abilities and sets how
 * strong they are; a line at your level is as strong as the game was before lines existed.
 */
import { ABILITIES, type ClassId } from './data';

/** What raising the line does besides unlocking abilities. */
/** stealth: how close an enemy must be to see you, and how fast you move hidden. */
export type Passive = 'melee' | 'ranged' | 'parry' | 'block' | 'evade' | 'stealth';

export interface LineDef {
  id: string;
  name: string;
  desc: string;
  passive?: Passive;
  abilities: string[];
}

const BLADES: LineDef = { id: 'blades', name: 'Blades', passive: 'melee', desc: 'Sword styles. Raises the damage of every swing.', abilities: ['slash', 'backhand', 'flank_cut', 'executioner', 'sweeping_blow'] };
const SHIELDS: LineDef = { id: 'shields', name: 'Shields', passive: 'block', desc: 'Shield work. Raises your chance to block.', abilities: ['shield_bash', 'rally', 'shield_slam', 'bulwark'] };
const AXES: LineDef = { id: 'axes', name: 'Axes', passive: 'melee', desc: 'Axe styles. Raises the damage of every swing.', abilities: ['cleave', 'gash', 'hamstring', 'skullsplitter', 'whirling_axe'] };
const ARCHERY: LineDef = { id: 'archery', name: 'Archery', passive: 'ranged', desc: 'The bow. Raises the damage of every arrow.', abilities: ['aimed_shot', 'critical_shot', 'volley', 'piercing_shot'] };
const HUNTING: LineDef = { id: 'hunting', name: 'Hunting', desc: 'Snares, pins and wounds that bleed.', abilities: ['crippling_arrow', 'quick_shot', 'pinning_shot', 'barbed_arrow'] };
const SURVIVAL: LineDef = { id: 'survival', name: 'Survival', passive: 'evade', desc: 'Staying alive in the wild. Raises your chance to evade.', abilities: ['evasion', 'fleet_foot', 'second_wind', 'field_dressing'] };
const FROST: LineDef = { id: 'frost', name: 'Frost', desc: 'Cold that slows, holds and shatters at close range. Raises the power of frost spells.', abilities: ['frost_lance', 'ice_shard', 'frost_nova', 'hoarfrost', 'hailstorm'] };
const DAGGERS: LineDef = { id: 'daggers', name: 'Daggers', passive: 'melee', desc: 'Dagger styles. Raises the damage of every stab.', abilities: ['stab', 'twist', 'low_blow', 'eviscerate', 'fan_of_knives'] };
const SHADOWS: LineDef = { id: 'shadows', name: 'Shadows', passive: 'stealth', desc: 'Hiding and opening from it. Enemies must come closer to see you, and you move faster hidden.', abilities: ['stealth', 'ambush', 'garrote', 'shadowstep', 'vanish'] };
const RESTORATION: LineDef = { id: 'restoration', name: 'Restoration', desc: 'Healing. Raises the power of every heal.', abilities: ['mend', 'renew', 'awaken', 'greater_mend', 'sanctuary'] };
const ENHANCEMENT: LineDef = { id: 'enhancement', name: 'Enhancement', desc: 'Blessings for you and your realm-mates.', abilities: ['blessing', 'ward_of_faith', 'resolve', 'shield_of_faith'] };

export const LINES: Record<ClassId, LineDef[]> = {
  // Valmora
  warden: [BLADES, SHIELDS, { id: 'defence', name: 'Defence', passive: 'parry', desc: 'Holding the line. Raises your chance to parry.', abilities: ['riposte', 'taunt', 'second_wind', 'stand_fast'] }],
  yeoman: [ARCHERY, HUNTING, SURVIVAL],
  wizard: [
    { id: 'fire', name: 'Fire', desc: 'Build embers for Flame Ring and Starfall. Raises the power of fire spells.', abilities: ['fire_bolt', 'flame_ring', 'immolate', 'meteor'] },
    FROST,
    { id: 'storm', name: 'Storm', desc: 'Roots, wards, stillness and lightning. Raises the power of storm spells.', abilities: ['root', 'focus', 'stillness', 'arcane_shield', 'lightning'] },
  ],
  cleric: [RESTORATION, { id: 'smiting', name: 'Smiting', desc: 'Holy wrath. Raises the power of holy damage.', abilities: ['smite', 'focus', 'holy_stun', 'holy_fire'] }, ENHANCEMENT],
  // Eldwyn
  thornguard: [BLADES, SHIELDS, { id: 'briar', name: 'Briar', passive: 'parry', desc: 'Thorns and roots. Raises your chance to parry.', abilities: ['thorn_skin', 'entangle', 'second_wind', 'briar_patch'] }],
  ranger: [ARCHERY, HUNTING, { id: 'glamour', name: 'Glamour', passive: 'evade', desc: 'Light and illusion. Raises your chance to evade.', abilities: ['evasion', 'dazzle', 'fleet_foot', 'shimmer'] }],
  mistweaver: [
    { id: 'light', name: 'Light', desc: 'Bolts and lances collapse your Void marks. Raises the power of light spells.', abilities: ['light_bolt', 'sunflare', 'radiant_lance', 'dawnstrike'] },
    { id: 'void', name: 'Void', desc: 'Slows, drains and marks for Light spells. Raises the power of void spells.', abilities: ['void_bolt', 'entropy', 'unmaking', 'oblivion'] },
    { id: 'mana', name: 'Mana', desc: 'Roots, trances, wards and close-range bursts of power.', abilities: ['mana_bind', 'focus', 'mistsleep', 'mana_ward', 'arcane_surge', 'mana_collapse'] },
  ],
  druid: [RESTORATION, { id: 'nature', name: 'Nature', desc: 'The wild’s wrath. Raises the power of nature spells.', abilities: ['sting', 'entangle', 'swarm', 'wrath_of_the_wild'] }, ENHANCEMENT],
  // Hroth
  huskarl: [
    AXES,
    SHIELDS,
    { id: 'fury', name: 'Fury', passive: 'parry', desc: 'Rage and endurance. Raises your chance to parry.', abilities: ['berserk', 'war_cry', 'second_wind', 'stand_fast'] },
  ],
  hunter: [ARCHERY, HUNTING, SURVIVAL],
  runecarver: [
    { id: 'runes', name: 'Runes', desc: 'Runes that burst and bind. Raises the power of rune spells.', abilities: ['rune_bolt', 'focus', 'binding_rune', 'rune_blast', 'great_rune'] },
    FROST,
    { id: 'darkness', name: 'Darkness', desc: 'Drains, rot, nightmares and dread. Raises the power of dark spells.', abilities: ['drain_life', 'wither', 'nightmare', 'dread', 'soul_siphon'] },
  ],
  // stealth
  cutthroat: [DAGGERS, SHADOWS, { id: 'poisons', name: 'Poisons', desc: 'Poisons for your daggers, and smoke to vanish in.', abilities: ['deadly_poison', 'crippling_poison', 'numbing_poison', 'smoke_bomb'] }],
  shade: [DAGGERS, SHADOWS, { id: 'night', name: 'Night', desc: 'The night’s own tricks: veils, blindness and moonlight.', abilities: ['night_veil', 'blind', 'moonblade', 'shadow_dance'] }],
  nightwolf: [DAGGERS, SHADOWS, { id: 'savagery', name: 'Savagery', desc: 'Frenzy, rending and the pounce.', abilities: ['frenzy', 'rend', 'howl', 'pounce'] }],
  // song
  minstrel: [
    BLADES,
    { id: 'ballads', name: 'Ballads', desc: 'A song for the road, another for the mind, and notes that put enemies to sleep.', abilities: ['road_song', 'sleeping_air', 'ballad_of_clarity', 'hush'] },
    { id: 'guile', name: 'Guile', desc: 'Sour notes, short memories and a way out for the whole company.', abilities: ['jarring_note', 'forgotten_face', 'rousing_verse', 'safe_conduct'] },
  ],
  bard: [
    { id: 'songs', name: 'Songs', desc: 'Speed the company on the road, save endurance in a sprint or restore power in a fight.', abilities: ['wayfarers_air', 'song_of_breath', 'song_of_the_wellspring', 'crescendo'] },
    { id: 'lullaby', name: 'Lullaby', desc: 'Sleep, for one enemy or a whole pack, and notes that sting. Makes every lullaby last longer.', abilities: ['sharp_note', 'lullaby', 'discord', 'slumber_chorus', 'forgetting_tune'] },
    { id: 'mending', name: 'Mending', desc: 'A little healing, and a way to wake a friend. Raises the power of every heal.', abilities: ['mend', 'renew', 'awaken', 'refrain'] },
  ],
  skald: [
    AXES,
    { id: 'battlesongs', name: 'Battlesongs', desc: 'Speed the march, strengthen attacks or shield wounded allies.', abilities: ['march_of_the_north', 'song_of_iron', 'song_of_the_hearth', 'onset'] },
    { id: 'warcries', name: 'Warcries', desc: 'Shouts that hurt, halt, silence and rouse. Raises the power of the Skald’s shouts.', abilities: ['bellow', 'halting_cry', 'silencing_shout', 'rousing_shout', 'dirge'] },
  ],
  seer: [
    RESTORATION,
    { id: 'storm', name: 'Storm', desc: 'Lightning and winter wind. Raises the power of storm spells.', abilities: ['spark', 'gale', 'thunderstrike', 'lightning'] },
    { id: 'augury', name: 'Augury', desc: 'Reading the fates for you and your realm-mates.', abilities: ['foresight', 'haste', 'resolve', 'fates_ward'] },
  ],
};

export type Specs = Record<string, number>;

/** All points earned by a level: 1.5 × each level from 2, halves carried over. */
export const pointsAt = (level: number) => (level < 2 ? 0 : Math.floor((1.5 * (level * (level + 1))) / 2 - 1.5));

/** Points earned on reaching a level. */
export const pointsForLevel = (level: number) => pointsAt(level) - pointsAt(level - 1);

/** Points it takes to raise a line from 1 to n. */
export const lineCost = (n: number) => (n * (n + 1)) / 2 - 1;

export interface NextUnlock {
  /** "Backhand at 4", or "Backhand and Riposte at 4" when several share the rank. */
  label: string;
  rank: number;
  /** Points to raise the line from its current rank up to `rank`. */
  points: number;
  /** One line per ability that unlocks at `rank`, name then the existing description. */
  descriptions: string[];
  /** "Ranks 2, 3 and 4 cost 9 points." */
  cost: string;
}

/** The next ability a line will unlock, or null once every ability on it is known. */
export function nextUnlock(line: LineDef, rank: number): NextUnlock | null {
  const ahead = line.abilities.map((id) => ABILITIES[id]).filter((a) => a && a.level > rank);
  if (!ahead.length) return null;
  const at = Math.min(...ahead.map((a) => a.level));
  const abilities = ahead.filter((a) => a.level === at);
  const names = abilities.map((a) => a.name);
  const label = names.length === 1 ? `${names[0]} at ${at}` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)} at ${at}`;
  const steps: number[] = [];
  for (let r = rank + 1; r <= at; r++) steps.push(r);
  const points = lineCost(at) - lineCost(rank);
  const listed = steps.length === 1 ? `Rank ${steps[0]}` : `Ranks ${steps.slice(0, -1).join(', ')} and ${steps.at(-1)}`;
  const pointWord = points === 1 ? 'point' : 'points';
  return {
    label,
    rank: at,
    points,
    descriptions: abilities.map((a) => `${a.name}. ${a.desc}`),
    cost: `${listed} cost${steps.length === 1 ? 's' : ''} ${points} ${pointWord}.`,
  };
}

/** The hover text: descriptions, the point cost, and whether level or points are what is missing. */
export function nextUnlockDetail(line: LineDef, rank: number, level: number, free: number): string {
  const next = nextUnlock(line, rank);
  if (!next) return 'Every ability on this line is unlocked.';
  const bits = [...next.descriptions, next.cost];
  if (level < next.rank) bits.push(`Reach level ${next.rank} before the line can go that far.`);
  if (free < next.points) bits.push(`You have ${free} ${free === 1 ? 'point' : 'points'} toward that.`);
  if (level >= next.rank && free >= next.points) bits.push('You can train toward it now.');
  return bits.join(' ');
}

export function spent(specs: Specs) {
  let n = 0;
  for (const v of Object.values(specs)) n += lineCost(v);
  return n;
}

export const freePoints = (level: number, specs: Specs) => pointsAt(level) - spent(specs);

export function baseSpecs(cls: ClassId): Specs {
  return Object.fromEntries(LINES[cls].map((l) => [l.id, 1]));
}

export function lineOf(cls: ClassId, ab: string): LineDef | undefined {
  return LINES[cls].find((l) => l.abilities.includes(ab));
}

/** Abilities a hero of this class knows with these lines, in line order. */
export function knownAbilities(cls: ClassId, specs: Specs): string[] {
  const out: string[] = [];
  for (const l of LINES[cls]) {
    for (const a of l.abilities) if (ABILITIES[a].level <= (specs[l.id] ?? 1) && !out.includes(a)) out.push(a);
  }
  return out;
}

/** How far a line with this passive is towards your level, 0 to 1. Lines start at 1. */
export function passiveFrac(cls: ClassId, specs: Specs, level: number, passive: Passive): number | null {
  const l = LINES[cls].find((x) => x.passive === passive);
  if (!l) return null;
  return Math.min(1, (specs[l.id] ?? 1) / Math.max(1, level));
}

/** Respecs are free while you are finding your feet. */
export const respecCost = (level: number) => (level <= 5 ? 0 : level * level * 20);

/**
 * Builds for computer heroes, soldiers and guards: how high each line goes as a share of
 * level, in line order. The first is what heroes from before lines existed were given.
 */
export const BUILDS: Record<ClassId, number[][]> = {
  warden: [[1, 0.7, 0], [1, 0, 0.7], [0.7, 0.7, 0.7]],
  thornguard: [[1, 0.7, 0], [1, 0, 0.7], [0.7, 0.7, 0.7]],
  huskarl: [[1, 0.7, 0], [1, 0, 0.7], [0.7, 0.7, 0.7]],
  yeoman: [[1, 0.7, 0], [1, 0, 0.7], [0.8, 0.8, 0.4]],
  ranger: [[1, 0.7, 0], [1, 0, 0.7], [0.8, 0.8, 0.4]],
  hunter: [[1, 0.7, 0], [1, 0, 0.7], [0.8, 0.8, 0.4]],
  wizard: [[1, 0, 0.7], [0, 1, 0.7], [0.7, 0, 1]],
  mistweaver: [[1, 0, 0.7], [0, 1, 0.7], [0.7, 1, 0]],
  runecarver: [[1, 0.7, 0], [0, 0.7, 1], [0.7, 0, 1]],
  cleric: [[1, 0, 0.7], [0.7, 1, 0], [1, 0.6, 0.4]],
  druid: [[1, 0, 0.7], [0.7, 1, 0], [1, 0.6, 0.4]],
  seer: [[1, 0, 0.7], [0.7, 1, 0], [1, 0.6, 0.4]],
  cutthroat: [[1, 0.7, 0.5], [0.7, 1, 0.5]],
  shade: [[1, 0.7, 0.5], [0.7, 1, 0.5]],
  nightwolf: [[1, 0.7, 0.5], [1, 0.5, 0.7]],
  // each leaves room for the line that wakes a mesmerized friend
  minstrel: [[0.55, 0.9, 0.65], [0.9, 0.55, 0.65]],
  bard: [[0.5, 1, 0.5], [0.7, 0.85, 0.5]],
  skald: [[0.85, 0.5, 0.75], [0.6, 0.75, 0.75]],
};

/**
 * The one build a hired companion takes, for the job it was hired to do, so hiring the same role
 * always brings the same kit. Healers put most into healing and enough into the line that holds
 * their ward (Shield of Faith, Fate’s Ward: level 16) to learn it at level 20; tanks spread evenly,
 * a little ahead in their third line so a Warden has Challenge from level 6, and keep their shield
 * work; the others take their main damage line.
 * Enemy fighters and warbands still draw from BUILDS for variety.
 */
export const HIRE_BUILD: Record<ClassId, number[]> = {
  warden: [0.7, 0.7, 0.75], thornguard: [0.7, 0.7, 0.75], huskarl: [0.7, 0.7, 0.75],
  cleric: [0.85, 0, 0.8], druid: [0.85, 0, 0.8], seer: [0.85, 0, 0.8],
  yeoman: BUILDS.yeoman[0], ranger: BUILDS.ranger[0], hunter: BUILDS.hunter[0],
  // a wizard leads with Storm, for Lightning and a full-strength Stillness, and stays out of the
  // fire line's close-quarters spells, which pull it into melee and break its three-second casts
  wizard: [0.7, 0, 1], mistweaver: BUILDS.mistweaver[0], runecarver: BUILDS.runecarver[0],
  cutthroat: BUILDS.cutthroat[0], shade: BUILDS.shade[0], nightwolf: BUILDS.nightwolf[0],
  // Leave enough points for Battlesongs 10 at level 20 alongside Warcries 15.
  minstrel: BUILDS.minstrel[0], bard: BUILDS.bard[0], skald: [0.8, 0.5, 0.75],
};

/** Spends a level's points by a build: each line toward its share, the most wanted first. */
export function autoSpec(cls: ClassId, level: number, build: number[]): Specs {
  const lines = LINES[cls];
  const specs = baseSpecs(cls);
  let budget = pointsAt(level);
  const order = lines.map((l, i) => ({ id: l.id, want: build[i] ?? 0 })).sort((a, b) => b.want - a.want);
  const raise = (id: string, to: number) => {
    while (specs[id] < to && budget >= specs[id] + 1) {
      budget -= specs[id] + 1;
      specs[id]++;
    }
  };
  for (const o of order) raise(o.id, Math.max(1, Math.round(level * o.want)));
  for (const o of order) if (o.want > 0) raise(o.id, level);
  return specs;
}
