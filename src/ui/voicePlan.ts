/**
 * Voices: who in a fight raises theirs, and how it sounds. Wordless, but a man, a woman, a brute,
 * a wolf or a wight each sound like themselves, and the same soldier always sounds the same.
 *
 * Which events speak, in whose voice, how far off they carry and how many may sound at once is all
 * decided here, away from any sound; `Snd.voice` in `audio.ts` gives it breath.
 */
import { ABILITIES } from '../game/data';
import type { Entity, GameEvent } from '../game/types';
import type { World } from '../game/world';

export type Vowel = 'a' | 'o' | 'u' | 'e' | 'i';

/** One utterance as the synth makes it. Times in `pitch` and `vowels` are fractions of `dur`. */
export interface VoiceShape {
  at?: number; dur: number; gain: number; attack?: number; hold?: number;
  /** the voice's own pitch, Hz, and how it moves: [when, times the pitch] */
  f0: number; pitch: [number, number][];
  /** the vowels it passes through */
  vowels: [number, Vowel][];
  /** how big the mouth is: 1 a grown man, higher for a woman or a small folk, lower for a brute */
  mouth: number;
  /** how much of it is breath, 0 to 1 */
  breath?: number;
  /** a growl: [beats a second, how deep] */
  growl?: [number, number];
  /** broad formants and a high hiss: a shriek rather than a cry */
  shriek?: boolean;
}

/** What kind of throat: people of three builds, and the monsters'. */
export type Throat = 'man' | 'woman' | 'brute' | 'small' | 'giant' | 'wolf' | 'beast' | 'shriek' | 'undead' | 'wood';
/** What is said: a war cry, a call, a call to fall back, effort, pain, a death, a roar. */
export type Utter = 'cry' | 'call' | 'retreat' | 'grunt' | 'pain' | 'death' | 'roar' | IdleUtter;
/** What a monster says to itself out of a fight, heard before it is seen (`idleCalls.ts`). */
export type IdleUtter = 'growl' | 'pant' | 'snuffle' | 'huff' | 'squeak' | 'rasp' | 'creak' | 'mutter' | 'laugh' | 'screech' | 'whisper';
/** Idle calls that are no voice: claws, bones, wings and a howl, made by `sfx.idle`. */
export type IdleNoise = 'howl' | 'chitter' | 'clack' | 'rattle' | 'hum';

export interface Voice { throat: Throat; f0: number }

export const VOICES = {
  /** never more than this many voices at once */
  most: 2,
  /** one person speaks no oftener than this */
  again: 1.6,
  /** how far each is heard */
  reach: {
    cry: 140, call: 90, retreat: 140, grunt: 28, pain: 34, death: 50, roar: 110,
    growl: 45, pant: 45, snuffle: 45, huff: 45, squeak: 45, rasp: 45, creak: 45, mutter: 45, laugh: 45, screech: 45, whisper: 12,
  } as Record<Utter, number>,
  /** how much a heavy blow must take, of the struck one's health, to draw a cry */
  hurt: 0.15,
  /** how often a heavy swing is grunted, and a heavy blow cried at */
  gruntChance: 0.35, painChance: 0.7,
};

/** A stable 0..1 from a name, so the same soldier always has the same voice. */
export function nameHash(s: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const BRUTE_RACES = new Set(['troll', 'ironborn', 'barkborn']);
const SMALL_RACES = new Set(['hearthling', 'thistlekin', 'rimeling']);
const PEOPLE = new Set(['player', 'soldier', 'guard', 'lord', 'adventurer', 'companion', 'npc']);
const MOB_THROAT: Record<string, Throat | null> = {
  young_wolf: 'wolf', grey_wolf: 'wolf', ice_wolf: 'wolf', dire_wolf: 'wolf',
  boar: 'beast', bear: 'beast', rat: 'shriek',
  spider: 'shriek', ice_crawler: 'shriek', shore_crab: null,
  sprite: 'shriek', storm_harpy: 'shriek', wisp: null, ice_wraith: 'shriek',
  treant: 'wood', spriggan: 'wood', grove_warden: 'wood', briar: null,
  wight: 'undead', skeleton: 'undead', ghoul: 'undead', grave_caller: 'undead', fallen: 'undead', oathbreaker: 'undead',
  troll: 'brute', ogre: 'brute', frost_giant: 'giant', rime_jotun: 'giant',
  drowned_legionary: 'undead', basalt_guardian: 'giant', cinder_giant: 'giant',
};
/** Each throat's pitch range, Hz. */
const PITCH: Record<Throat, [number, number]> = {
  man: [92, 138], woman: [180, 245], brute: [68, 92], small: [215, 290], giant: [48, 64],
  wolf: [170, 230], beast: [80, 120], shriek: [700, 1100], undead: [70, 105], wood: [38, 55],
};

/** Whose voice an entity has, or null if it has none (a gate, a crab, a wisp). */
export function voiceOf(e: Entity): Voice | null {
  let throat: Throat | null;
  if (PEOPLE.has(e.kind)) {
    throat = e.race && BRUTE_RACES.has(e.race) ? 'brute' : e.race && SMALL_RACES.has(e.race) ? 'small' : nameHash(e.name, 7) < 0.42 ? 'woman' : 'man';
  } else if (e.kind === 'mob' && e.mob) {
    const m = MOB_THROAT[e.mob.id];
    throat = m === undefined ? (e.mob.shape === 'humanoid' ? (nameHash(e.name, 7) < 0.35 ? 'woman' : 'man') : null) : m;
  } else throat = null;
  if (!throat) return null;
  const [lo, hi] = PITCH[throat];
  // a monster's kind shares a name, so its number sets it apart; a person's name is enough
  const h = e.kind === 'mob' ? nameHash(`${e.name}#${e.id}`, 3) : nameHash(e.name, 3);
  // the bigger the beast, the deeper
  const big = e.rank === 'boss' ? 0.75 : e.rank === 'mini' || e.named ? 0.85 : 1;
  return { throat, f0: (lo + (hi - lo) * h) * big };
}

/** The mouth's size for a throat: formants scale with it. */
const MOUTH: Record<Throat, number> = { man: 1, woman: 1.17, brute: 0.88, small: 1.3, giant: 0.76, wolf: 1.25, beast: 0.95, shriek: 1.9, undead: 0.92, wood: 0.7 };

/** How an utterance sounds in a voice. */
export function utterance(v: Voice, u: Utter): VoiceShape {
  const mouth = MOUTH[v.throat], f0 = v.f0;
  const rough = v.throat === 'brute' || v.throat === 'giant' || v.throat === 'beast' || v.throat === 'wolf';
  const growl: [number, number] | undefined = v.throat === 'wood' ? [11, 0.7] : rough ? [v.throat === 'wolf' ? 38 : 28, 0.45] : v.throat === 'undead' ? [7, 0.3] : undefined;
  const base = { f0, mouth, growl, shriek: v.throat === 'shriek', breath: v.throat === 'undead' ? 0.65 : v.throat === 'shriek' ? 0.5 : 0.22 };
  switch (u) {
    case 'cry': return { ...base, dur: 0.95, gain: 0.5, attack: 0.07, hold: 0.45, pitch: [[0, 1], [0.25, 1.35], [0.7, 1.25], [1, 0.95]], vowels: [[0, 'a'], [0.8, 'a'], [1, 'o']] };
    case 'call': return { ...base, dur: 0.8, gain: 0.45, attack: 0.05, hold: 0.3, pitch: [[0, 1.1], [0.35, 1.1], [0.45, 1.3], [1, 1.2]], vowels: [[0, 'o'], [0.4, 'o'], [0.5, 'a'], [1, 'a']] };
    case 'retreat': return { ...base, dur: 0.8, gain: 0.45, attack: 0.04, hold: 0.25, pitch: [[0, 1.35], [0.4, 1.35], [0.5, 1.05], [1, 0.95]], vowels: [[0, 'a'], [0.45, 'a'], [0.55, 'o'], [1, 'u']] };
    case 'grunt': return { ...base, breath: Math.max(base.breath, 0.45), dur: 0.2, gain: 0.35, attack: 0.015, pitch: [[0, 0.95], [1, 0.75]], vowels: [[0, 'u'], [1, 'u']] };
    case 'pain': return { ...base, dur: 0.38, gain: 0.45, attack: 0.008, pitch: [[0, 1.6], [0.2, 1.7], [1, 1.1]], vowels: [[0, 'a'], [0.6, 'e'], [1, 'e']] };
    case 'death': return { ...base, breath: Math.max(base.breath, 0.35), dur: 0.95, gain: 0.45, attack: 0.02, hold: 0.15, pitch: [[0, 1.35], [0.3, 1.2], [1, 0.6]], vowels: [[0, 'a'], [0.5, 'o'], [1, 'u']] };
    case 'roar': return { ...base, growl: base.growl ?? [24, 0.35], dur: 1.3, gain: 0.55, attack: 0.12, hold: 0.5, pitch: [[0, 0.8], [0.3, 1.05], [0.75, 1], [1, 0.7]], vowels: [[0, 'o'], [0.3, 'a'], [1, 'o']] };
    // out of a fight, low and to itself
    case 'growl': return { ...base, growl: [base.growl?.[0] ?? 30, 0.7], breath: 0.4, dur: 1.1, gain: 0.32, attack: 0.2, hold: 0.4, pitch: [[0, 0.62], [0.5, 0.7], [1, 0.58]], vowels: [[0, 'u'], [0.5, 'o'], [1, 'u']] };
    case 'pant': return { ...base, growl: undefined, breath: 0.95, dur: 0.42, gain: 0.26, attack: 0.04, pitch: [[0, 1], [1, 0.9]], vowels: [[0, 'a'], [1, 'e']] };
    case 'snuffle': return { ...base, breath: 0.85, dur: 0.55, gain: 0.3, attack: 0.03, pitch: [[0, 0.9], [0.4, 1.15], [1, 0.85]], vowels: [[0, 'u'], [0.4, 'i'], [1, 'u']] };
    case 'huff': return { ...base, breath: 0.9, dur: 0.38, gain: 0.38, attack: 0.02, pitch: [[0, 0.8], [1, 0.65]], vowels: [[0, 'o'], [1, 'u']] };
    case 'squeak': return { ...base, breath: 0.25, dur: 0.16, gain: 0.34, attack: 0.01, pitch: [[0, 1.2], [0.5, 1.5], [1, 1.35]], vowels: [[0, 'i'], [1, 'i']] };
    case 'rasp': return { ...base, growl: [7, 0.45], breath: 0.95, dur: 0.85, gain: 0.3, attack: 0.08, pitch: [[0, 0.8], [1, 0.68]], vowels: [[0, 'a'], [0.5, 'e'], [1, 'u']] };
    case 'creak': return { ...base, growl: [5, 0.8], breath: 0.3, dur: 1.3, gain: 0.34, attack: 0.25, hold: 0.4, pitch: [[0, 1], [0.4, 1.3], [0.8, 1.1], [1, 0.9]], vowels: [[0, 'o'], [1, 'u']] };
    case 'mutter': return { ...base, breath: Math.max(base.breath, 0.35), dur: 1.15, gain: 0.24, attack: 0.05, pitch: [[0, 1], [0.2, 0.9], [0.35, 1.06], [0.55, 0.88], [0.75, 1.02], [1, 0.84]], vowels: [[0, 'u'], [0.2, 'o'], [0.4, 'e'], [0.6, 'o'], [0.8, 'a'], [1, 'u']] };
    // a laugh: the breath chopped into ha-ha-ha
    case 'laugh': return { ...base, growl: [6.5, 0.85], breath: 0.45, dur: 0.95, gain: 0.34, attack: 0.02, hold: 0.5, pitch: [[0, 1.35], [1, 1]], vowels: [[0, 'a'], [1, 'a']] };
    case 'screech': return { ...base, dur: 0.7, gain: 0.32, attack: 0.03, pitch: [[0, 1], [0.3, 1.3], [1, 0.9]], vowels: [[0, 'i'], [0.6, 'e'], [1, 'e']] };
    // a whisper is all breath
    case 'whisper': return { ...base, growl: undefined, shriek: false, breath: 1.6, dur: 1.1, gain: 0.11, attack: 0.25, hold: 0.3, pitch: [[0, 1], [1, 1]], vowels: [[0, 'e'], [0.4, 'i'], [1, 'u']] };
  }
}

/** Someone about to speak: who, in what voice, saying what, how far off it carries, and how much it matters. */
export interface Line {
  id: number; voice: Voice; utter: Utter; reach: number; prio: number;
  /** an idle call that is no voice; then `voice` and `utter` are unused and `dur` is how long it lasts */
  noise?: IdleNoise; dur?: number;
}

const PEOPLE_UTTER = new Set<Throat>(['man', 'woman', 'brute', 'small', 'giant']);

/**
 * Whether an event makes someone speak, and what. `roll` is a 0..1 for the chances (a grunt is not
 * on every swing); the tests pass their own.
 */
export function lineFor(ev: GameEvent, w: World, roll: () => number = Math.random): Line | null {
  const p = w.player;
  const make = (e: Entity | undefined, utter: Utter, prio: number): Line | null => {
    if (!e) return null;
    const voice = voiceOf(e);
    if (!voice) return null;
    // the hero's own voice, and a boss's, matter most
    const mine = e === p || e.rank === 'boss';
    return { id: e.id, voice, utter, reach: VOICES.reach[utter], prio: prio + (mine ? 2 : 0) };
  };
  switch (ev.type) {
    case 'shout': {
      const e = w.get(ev.id);
      if (!e || e.dead) return null;
      if (ev.kind === 'charge' || ev.kind === 'rally') return make(e, 'cry', 2);
      if (ev.kind === 'retreat') return make(e, 'retreat', 2);
      if (ev.kind === 'enrage') return make(e, 'roar', 3);
      // a monster's words: a beast or a brute of a boss roars them, anyone else calls out
      const v = voiceOf(e);
      if (!v) return null;
      return make(e, PEOPLE_UTTER.has(v.throat) && v.throat !== 'giant' ? 'call' : 'roar', e.rank === 'boss' || e.rank === 'mini' ? 3 : 1);
    }
    case 'ability': {
      const ab = ABILITIES[ev.ab];
      if (!ab || ab.school !== 'melee' || (ab.target !== 'enemy' && ab.target !== 'pbaoe')) return null;
      const e = w.get(ev.id);
      const v = e && voiceOf(e);
      if (!v || !PEOPLE_UTTER.has(v.throat) || roll() > VOICES.gruntChance) return null;
      return make(e, 'grunt', 0);
    }
    case 'dmg': {
      if (ev.result !== 'hit') return null;
      const e = w.get(ev.id);
      if (!e || e.dead || e.kind === 'door' || e.kind === 'engine' || e.maxHp <= 0) return null;
      const share = ev.amount / e.maxHp;
      if (share < VOICES.hurt && !(ev.crit && share >= VOICES.hurt / 2)) return null;
      if (roll() > VOICES.painChance) return null;
      return make(e, 'pain', 1);
    }
    case 'death': return make(w.get(ev.id), 'death', 2);
    default: return null;
  }
}

/**
 * How many are speaking, so no more than `VOICES.most` sound at once and nobody speaks twice in a
 * breath. Of the lines that want to be heard, the ones that matter most and are nearest win.
 */
export class VoiceGate {
  private speaking: { id: number; until: number }[] = [];
  private lastBy = new Map<number, number>();

  /** Of this frame's candidates (with how far off each is), those that may speak now; the rest are dropped. */
  pick(lines: { line: Line; d: number }[], now: number): { line: Line; d: number }[] {
    this.speaking = this.speaking.filter((s) => s.until > now);
    for (const [id, t] of this.lastBy) if (now - t > VOICES.again) this.lastBy.delete(id);
    const out: { line: Line; d: number }[] = [];
    const sorted = lines.filter((c) => c.d <= c.line.reach).sort((a, b) => b.line.prio - a.line.prio || a.d - b.d);
    for (const c of sorted) {
      if (this.speaking.length >= VOICES.most) break;
      if (this.lastBy.has(c.line.id) || out.some((o) => o.line.id === c.line.id)) continue;
      out.push(c);
      this.speaking.push({ id: c.line.id, until: now + (c.line.dur ?? utterance(c.line.voice, c.line.utter).dur) });
      this.lastBy.set(c.line.id, now);
    }
    return out;
  }

  /** How many are speaking at `now`. */
  busy(now: number) { return this.speaking.filter((s) => s.until > now).length; }
}

/** How loud a voice `d` metres off is, of its own reach: full close by, falling away to a whisper at the edge. */
export function voiceLevel(d: number, reach: number) {
  if (d > reach) return 0;
  const f = 1 - d / reach;
  return 0.12 + 0.88 * f * f;
}
