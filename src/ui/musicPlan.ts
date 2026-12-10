/**
 * What the music plays, decided away from any sound: which theme suits where the hero is and what
 * is happening, and the notes of each bar of it. `music.ts` plays what this writes.
 *
 * A theme has its own tempo, mode, chords and instruments, and each realm colours it: Valmora's
 * are bright and lilting, Eldwyn's airy and modal, Hroth's low and dark. A fight lays drums and a
 * driving bass over whatever is playing, and a boss or a keep siege has a theme of its own.
 */
import type { World } from '../game/world';
import { dungeonAt } from '../game/dungeon';
import { KEEP_HALF, REALM_DEFS } from '../game/geo';

export type Theme = 'town' | 'night' | 'wilds' | 'frontier' | 'dungeon' | 'siege' | 'boss';
export const THEMES: Theme[] = ['town', 'night', 'wilds', 'frontier', 'dungeon', 'siege', 'boss'];

/** The instruments, all synthesised: see `music.ts`. */
export type Inst = 'pad' | 'pluck' | 'lead' | 'bass' | 'horn' | 'bell' | 'kick' | 'drum' | 'hat';

export interface Note {
  inst: Inst;
  /** beats from the start of the bar, and how long, in beats */
  at: number; dur: number;
  /** MIDI note (60 is middle C); drums ignore it */
  midi: number;
  /** 0 to 1 */
  vel: number;
  /** the combat layer: drums and bass that come and go with a fight */
  fight?: boolean;
}

/** What the music should be doing now. */
export interface Choice { theme: Theme; realm: number; fight: boolean }

/** What the hero is in the middle of, as the music sees it. */
export interface Situation {
  where: 'town' | 'wilds' | 'frontier' | 'dungeon';
  /** whose land, for the mode: the zone's realm at home, the hero's own on the frontier */
  realm: number;
  night: boolean;
  /** struck or striking in the last few seconds */
  fighting: boolean;
  /** a boss has been pulled and is fighting the hero or the party */
  boss: boolean;
  /** a keep near the hero is being fought for */
  siege: boolean;
  dead: boolean;
}

export const MUSIC = {
  /** the fight layer stays this long after the last blow */
  fightHold: 6,
  /** a keep this near (from its walls) and struck this recently is a siege the hero is in */
  siegeNear: 110, siegeRecent: 20,
  /** a boss this near and in the fight */
  bossNear: 80,
  /** at most this many notes in a bar of any theme, with the fight layer */
  mostNotes: 40,
};

/** The theme for a situation: a boss over a siege, a siege over everything else; the dead hear nothing new. */
export function pickMusic(s: Situation): Choice | null {
  if (s.dead) return null;
  const theme: Theme = s.boss ? 'boss' : s.siege ? 'siege'
    : s.where === 'dungeon' ? 'dungeon' : s.where === 'frontier' ? 'frontier'
      : s.where === 'town' ? (s.night ? 'night' : 'town') : 'wilds';
  return { theme, realm: s.realm, fight: s.fighting || theme === 'boss' || theme === 'siege' };
}

/** What the hero is in the middle of, read off the world. */
export function situation(w: World): Situation | null {
  const p = w.player;
  if (!p) return null;
  const zone = w.geo.zoneAt(p.x, p.z);
  const dungeon = !!dungeonAt(p.x, p.z);
  const where = dungeon ? 'dungeon' : zone.kind === 'frontier' ? 'frontier' : REALM_DEFS.some((r) => r.town === zone.name) ? 'town' : 'wilds';
  const realm = where === 'frontier' || dungeon || zone.realm < 0 ? (p.realm as number) : zone.realm;
  const night = Math.sin((w.dayFrac() - 0.25) * Math.PI * 2) < -0.05;
  const party = w.partyIds();
  let boss = false;
  if (!p.dead) {
    w.near(p.x, p.z, MUSIC.bossNear, (e) => {
      if (boss || e.rank !== 'boss' || e.dead) return;
      const t = e.target;
      if ((t != null && (t === p.id || party.has(t))) || e.threat.has(p.id)) boss = true;
    });
  }
  const siege = !dungeon && w.keeps.some((k) =>
    w.t - k.lastAttacked < MUSIC.siegeRecent && Math.hypot(k.site.x - p.x, k.site.z - p.z) < KEEP_HALF + MUSIC.siegeNear);
  return { where, realm, night, fighting: w.t - p.lastCombat < MUSIC.fightHold, boss, siege, dead: p.dead };
}

// ---------- the score ----------

/** Modes as semitones above the root. */
const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};
type Mode = keyof typeof MODES;

export interface Score {
  bpm: number;
  /** MIDI root of the key */
  root: number;
  mode: Mode;
  /** the chord of each bar, as a scale degree from 0, round and round */
  chords: number[];
  /** what plays: how busy each part is, 0 for silent */
  pad: number; pluck: number; lead: number; bass: number; horn: number; bell: number; drums: number;
  /** the melody's instrument */
  voice: 'lead' | 'horn' | 'bell';
  /** how loud the theme sits, so a quiet night is not lost and a fight does not drown the blows */
  level: number;
}

/** Each realm's colour: its key and the mode of its homeland, its frontier and its dark places. */
const REALM_KEY = [
  // Valmora: bright, D major, lydian at home
  { root: 62, home: 'lydian' as Mode, war: 'dorian' as Mode, deep: 'aeolian' as Mode },
  // Eldwyn: airy, E dorian, mixolydian in its towns
  { root: 64, home: 'mixolydian' as Mode, war: 'dorian' as Mode, deep: 'phrygian' as Mode },
  // Hroth: low and dark, C aeolian
  { root: 60, home: 'dorian' as Mode, war: 'aeolian' as Mode, deep: 'phrygian' as Mode },
];

/** Each theme's loudness, set by ear and by measure: see the PR for 0.203.0. */
const LEVELS: Record<Theme, number> = { town: 1, night: 2.4, wilds: 1.8, frontier: 1.05, dungeon: 2, siege: 0.75, boss: 0.7 };

/** The score of a theme in a realm's colours. */
export function scoreOf(theme: Theme, realm: number): Score {
  const k = REALM_KEY[realm] ?? REALM_KEY[0];
  const hroth = realm === 2;
  const base = { pad: 0, pluck: 0, lead: 0, bass: 0, horn: 0, bell: 0, drums: 0, level: LEVELS[theme] };
  switch (theme) {
    case 'town': return { ...base, bpm: realm === 0 ? 92 : realm === 1 ? 84 : 76, root: k.root, mode: realm === 0 ? 'ionian' : k.home, chords: realm === 0 ? [0, 5, 3, 4] : [0, 6, 3, 0], pad: 0.6, pluck: 0.8, lead: 0.6, bass: 0.4, voice: hroth ? 'horn' : 'lead' };
    case 'night': return { ...base, bpm: 62, root: k.root, mode: k.home, chords: [0, 3, 5, 4], pad: 0.5, pluck: 0.35, bell: 0.3, voice: 'bell' };
    case 'wilds': return { ...base, bpm: 70, root: k.root - 2, mode: k.home, chords: [0, 0, 3, 4], pad: 0.6, pluck: 0.3, lead: 0.35, bass: 0.2, voice: hroth ? 'horn' : 'lead' };
    case 'frontier': return { ...base, bpm: 80, root: k.root - 5, mode: k.war, chords: [0, 5, 6, 4], pad: 0.55, pluck: 0.2, horn: 0.45, bass: 0.4, drums: 0.25, voice: 'horn' };
    case 'dungeon': return { ...base, bpm: 54, root: k.root - 7, mode: k.deep, chords: [0, 1, 0, 6], pad: 0.5, bell: 0.45, bass: 0.3, voice: 'bell' };
    case 'siege': return { ...base, bpm: 100, root: k.root - 5, mode: k.war, chords: [0, 6, 5, 4], pad: 0.4, horn: 0.7, bass: 0.7, drums: 0.8, voice: 'horn' };
    case 'boss': return { ...base, bpm: 116, root: k.root - 7, mode: 'harmonic', chords: [0, 5, 3, 4], pad: 0.45, horn: 0.6, bass: 0.9, drums: 0.9, pluck: 0.4, voice: 'horn' };
  }
}

/** A stable hash to 0..1 for the composer, so a bar of a theme is the same each time round. */
function h(a: number, b: number, c: number) {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/** The MIDI note of scale degree `d` (any integer: below 0 and past 6 go down and up the octaves). */
export function degree(s: Score, d: number) {
  const m = MODES[s.mode], o = Math.floor(d / 7), i = ((d % 7) + 7) % 7;
  return s.root + 12 * o + m[i];
}

/** The notes of the scale, for the tests. */
export function inScale(s: Score, midi: number) {
  return MODES[s.mode].includes((((midi - s.root) % 12) + 12) % 12);
}

const THEME_NO: Record<Theme, number> = { town: 1, night: 2, wilds: 3, frontier: 4, dungeon: 5, siege: 6, boss: 7 };

/**
 * The notes of bar number `bar` of a theme. The chords go round every four bars, the melody
 * takes a new turn every eight, and a quiet theme rests now and then. With `fight` the fight
 * layer is added: kick and drum on the beat, a driving bass under it.
 */
export function composeBar(theme: Theme, realm: number, bar: number, fight = false): Note[] {
  const s = scoreOf(theme, realm), out: Note[] = [];
  const t = THEME_NO[theme] * 10 + realm;
  const chord = s.chords[bar % s.chords.length];
  const tri = [chord, chord + 2, chord + 4];
  const r = (n: number) => h(t, bar, n);
  // the pad holds the chord the whole bar, a little under it
  if (s.pad) for (const d of tri) out.push({ inst: 'pad', at: 0, dur: 4, midi: degree(s, d) - 12, vel: s.pad * 0.6 });
  // the bass: the root on the first beat; on its busier themes the fifth on the third
  if (s.bass) {
    out.push({ inst: 'bass', at: 0, dur: 2, midi: degree(s, chord) - 24, vel: s.bass });
    if (s.bass > 0.35) out.push({ inst: 'bass', at: 2, dur: 2, midi: degree(s, chord + (r(1) < 0.5 ? 4 : 0)) - 24, vel: s.bass * 0.8 });
  }
  // the pluck walks up and down the chord in eighths, leaving gaps where it is sparse
  if (s.pluck) {
    const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
    for (let i = 0; i < 8; i++) {
      if (r(10 + i) > s.pluck + (i % 2 ? 0 : 0.2)) continue;
      out.push({ inst: 'pluck', at: i * 0.5, dur: 0.5, midi: degree(s, tri[pattern[i]] + (i >= 4 && r(30) < 0.4 ? 7 : 0)), vel: 0.45 + 0.3 * (i % 2 ? 0 : 1) * s.pluck });
    }
  }
  // the melody: a phrase of a few notes on chord and passing tones, answered the next bar
  const busy = s.voice === 'lead' ? s.lead : s.voice === 'horn' ? s.horn : s.bell;
  const phrase = Math.floor(bar / 2);
  if (busy && h(t, phrase, 50) < 0.55 + busy * 0.45) {
    const rhythm = RHYTHMS[Math.floor(h(t, phrase, 51) * RHYTHMS.length)];
    let d = tri[Math.floor(r(52) * 3)] + 7;
    for (const [at, dur] of rhythm) {
      if (at >= 4 || r(60 + at * 2) > 0.35 + busy) continue;
      // step by step mostly, a leap now and then, landing on the chord on the strong beats
      const step = r(70 + at * 2);
      d += step < 0.35 ? -1 : step < 0.7 ? 1 : step < 0.85 ? 2 : -2;
      if (at % 2 === 0) d = tri.reduce((best, c) => { const n = c + 7 * Math.round((d - c) / 7); return Math.abs(n - d) < Math.abs(best - d) ? n : best; }, d);
      d = Math.max(chord + 3, Math.min(chord + 12, d));
      out.push({ inst: s.voice, at, dur: s.voice === 'bell' ? Math.max(dur, 1.5) : dur, midi: degree(s, d) - (s.voice === 'horn' ? 12 : 0), vel: 0.5 + 0.3 * busy });
    }
  }
  // the theme's own drums: a frame drum on one and three
  if (s.drums) {
    out.push({ inst: 'drum', at: 0, dur: 1, midi: 0, vel: s.drums });
    if (s.drums > 0.5 || bar % 2) out.push({ inst: 'drum', at: 2, dur: 1, midi: 0, vel: s.drums * 0.7 });
  }
  if (fight) out.push(...fightLayer(s, chord, bar, t));
  return out;
}

const RHYTHMS: [number, number][][] = [
  [[0, 1.5], [1.5, 0.5], [2, 2]],
  [[0, 1], [1, 1], [2, 1], [3, 1]],
  [[0.5, 0.5], [1, 1], [2, 1.5], [3.5, 0.5]],
  [[0, 2], [2, 1], [3, 1]],
  [[1, 1], [2, 0.5], [2.5, 0.5], [3, 1]],
];

/** The fight: kick on every beat, a drum and hats between, the bass driving in eighths. */
function fightLayer(s: Score, chord: number, bar: number, t: number): Note[] {
  const out: Note[] = [];
  for (let b = 0; b < 4; b++) out.push({ inst: 'kick', at: b, dur: 0.5, midi: 0, vel: b === 0 ? 0.9 : 0.65, fight: true });
  for (const at of [1, 3]) out.push({ inst: 'drum', at, dur: 0.5, midi: 0, vel: 0.55, fight: true });
  for (let i = 0; i < 8; i++) if (i % 2 || h(t, bar, 90 + i) < 0.5) out.push({ inst: 'hat', at: i * 0.5, dur: 0.25, midi: 0, vel: 0.25 + 0.15 * (i % 2), fight: true });
  for (let i = 0; i < 8; i++) {
    const d = i === 6 ? chord + 4 : i === 7 ? chord + (bar % 2 ? 5 : 2) : chord;
    out.push({ inst: 'bass', at: i * 0.5, dur: 0.45, midi: degree(s, d) - 24, vel: 0.55 + (i % 2 ? 0 : 0.2), fight: true });
  }
  return out;
}

export type Cue = 'level' | 'boss' | 'death';

/** A short phrase for something that happened, in the key the music is in: a rise for a level, a fanfare for a boss, a fall for a death. */
export function cuePhrase(cue: Cue, theme: Theme, realm: number): Note[] {
  const s = scoreOf(theme, realm);
  const bright = { ...s, mode: 'ionian' as Mode };
  switch (cue) {
    case 'level': return [0, 2, 4, 7].map((d, i) => ({ inst: 'pluck' as Inst, at: i * 0.25, dur: 1, midi: degree(bright, d) + 12, vel: 0.6 }))
      .concat([0, 2, 4].map((d) => ({ inst: 'pad' as Inst, at: 1, dur: 3, midi: degree(bright, d), vel: 0.5 })));
    case 'boss': return [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 4], [1.5, 2.5, 7]].map(([at, dur, d]) => ({ inst: 'horn' as Inst, at, dur, midi: degree(bright, d), vel: 0.8 }))
      .concat([{ inst: 'kick', at: 0, dur: 1, midi: 0, vel: 0.8 }, { inst: 'drum', at: 1.5, dur: 1, midi: 0, vel: 0.9 }], [0, 2, 4].map((d) => ({ inst: 'pad' as Inst, at: 1.5, dur: 4, midi: degree(bright, d) - 12, vel: 0.6 })));
    case 'death': return [7, 5, 4, 2, 0].map((d, i) => ({ inst: 'lead' as Inst, at: i * 0.75, dur: i === 4 ? 3 : 0.75, midi: degree({ ...s, mode: 'aeolian' }, d), vel: 0.5 }))
      .concat([0, 2, 4].map((d) => ({ inst: 'pad' as Inst, at: 0, dur: 6, midi: degree({ ...s, mode: 'aeolian' }, d) - 12, vel: 0.45 })));
  }
}
