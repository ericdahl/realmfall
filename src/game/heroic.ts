/**
 * Heroic dungeons: the three home dungeons again, for a company at the level cap. Every monster
 * five levels up and 15% tougher, a pack one larger, the bosses' moves a quarter more often and
 * their rage at 30%, and loot that is better but still wearable.
 */
import { hash2 } from './rng';

/** Heroic is offered from this level. */
export const HEROIC_FROM = 20;
/** Every spawn this many levels up, with this much more health. */
export const HEROIC_UP = 5, HEROIC_HP = 1.15;
/** Bosses' and lieutenants' signature moves come a quarter more often: their timings times this. */
export const HEROIC_MOVES = 1 / 1.25;
/** Bosses and lieutenants enrage below this share of their health. */
export const HEROIC_ENRAGE = 0.3;
/** No item dropped on Heroic is above this level, so a level-20 hero can wear all of it. */
export const HEROIC_ITEM_CAP = 22;
/** The boss drops this many Artifacts, and its own named item as one of them this often. */
export const HEROIC_BOSS_ITEMS = 3, HEROIC_BOSS_NAMED = 0.6;
/** A pack's elite drops Fine or better this often, Superior a share of those. */
export const HEROIC_ELITE_DROP = 0.4, HEROIC_ELITE_SUPERIOR = 0.2;

/** What the door says of Heroic. */
export const HEROIC_LINE = 'On Heroic every monster is five levels higher and tougher, each pack has one more, and the lieutenants and boss strike more often and rage sooner. The loot is better, and all of it fits a level-20 hero.';

/** Why a hero of this level can't go in on Heroic, or null if they can. */
export function heroicBlocked(level: number, vault: boolean): string | null {
  if (vault) return 'The Cinder Vault has no Heroic way in.';
  if (level < HEROIC_FROM) return `Heroic is for heroes of level ${HEROIC_FROM}.`;
  return null;
}

/**
 * Heroic challenges: one extra rule a level-20 company may take on at a home dungeon's door, as
 * well as Heroic. Plain Heroic is always there too. Which challenge a door offers turns over every
 * few of the hero's days, by the world's seed and the dungeon, and stays fixed for a run once it has
 * begun. A challenge changes no loot. Only finished, playable entries belong here.
 */
export interface HeroicChallenge {
  id: string;
  name: string;
  /** what it does, for the door and the help */
  desc: string;
  /** how to beat it */
  counter: string;
}

export const CHALLENGES: readonly HeroicChallenge[] = [
  {
    id: 'restless',
    name: 'Restless Dead',
    desc: 'One monster in most packs is restless. Where it falls its grave heaves for four seconds, and unless one of the party stands on it for a whole second, it climbs out again at a third of its health, worth nothing the second time.',
    counter: 'Stand on the grave, or send a companion: they go to graves on their own.',
  },
];

/** How many of the hero's days (24 minutes of play each) one challenge stays at a door. */
export const CHALLENGE_DAYS = 3;

/** A whole-number hash of a word, for mixing a dungeon's id into a seed. */
function wordHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}

/** Which stretch of the hero's days `day` falls in: days 1–3 are the first. */
export const challengeWindow = (day: number) => Math.floor((Math.max(1, day) - 1) / CHALLENGE_DAYS);

/** The last of the hero's days the challenge offered on `day` stays on offer. */
export const challengeEnds = (day: number) => (challengeWindow(day) + 1) * CHALLENGE_DAYS;

/**
 * The challenge a dungeon's door offers on the hero's `day`, from the world's seed: the same seed,
 * door and stretch of days always offer the same one. It draws on no random stream the game plays
 * from, so offering it changes no spawn or drop. Null where there is none.
 */
export function challengeFor(dungeon: string, seed: number, day: number, list: readonly HeroicChallenge[] = CHALLENGES): HeroicChallenge | null {
  if (!list.length) return null;
  return list[Math.floor(hash2(wordHash(dungeon), challengeWindow(day), seed) * list.length)];
}

export const challengeById = (id: string | null | undefined) => CHALLENGES.find((c) => c.id === id);

/** Restless Dead: how long a grave heaves, how long it must be held, its size, and the echo's share of health. */
export const RESTLESS = { warn: 4, hold: 1, r: 1.4, hp: 0.35 };

/**
 * Which of a pack's monsters is restless on this run: one the seed picks, never one that gets up
 * by itself (a skeleton). -1 for a pack of nothing but those. `pack` counts the dungeon's packs.
 */
export function restlessPick(mobs: readonly { rises?: boolean }[], dungeon: string, seed: number, pack: number): number {
  const can = mobs.map((m, i) => (m.rises ? -1 : i)).filter((i) => i >= 0);
  if (!can.length) return -1;
  return can[Math.floor(hash2(wordHash(dungeon), 1000 + pack, seed) * can.length)];
}
