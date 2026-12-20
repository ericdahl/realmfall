/**
 * The hero's bestiary: the kinds of creature they have met, where they first saw each, how many
 * they have put down, and the moves they have watched each make. Everything is learnt from what
 * happens in front of the hero: a creature out of sight, hidden, buried or only on a map teaches
 * nothing. Kept on the save as ids and counts (`CharSave.bestiary`); the words are worked out when
 * the book is opened. Nothing here draws on the `Rng`.
 */
import { ABILITIES, BOSSES, MOB_BY_ID, NAMED, type MobDef } from './data';
import { heroDay } from './provenance';
import type { CharSave, Entity, GameEvent } from './types';
import { dist, type World } from './world';

/** What the hero knows of one kind of creature. */
export interface BeastRecord {
  /** the broad region where the hero first saw it, as the map names it: never a spot */
  at: string;
  /** the hero's day when they first saw it */
  day: number;
  /** how many the hero, or their party, has been credited with killing */
  kills: number;
  /** what the hero has seen it do, first seen first: ability ids and habits (see `HABITS`) */
  moves?: string[];
}

/** By key: `mob:<mob id>`, `named:<name>` or `boss:<boss id>`, as an item's record names what it came from. */
export type Bestiary = Record<string, BeastRecord>;

/** How far off a creature can be and still be seen well enough to be written down. */
export const BEAST_SIGHT = 45;
/** How often the hero looks round for creatures they have not met. */
export const SIGHT_EVERY = 0.5;
/** Never more than this many moves for one creature, whatever an old or strange save holds. */
export const MAX_MOVES = 16;

/** What a creature does that is not an ability of its own, each seen as it happens. */
export const HABITS = ['lurks', 'burrows', 'charges', 'shielded', 'rises', 'splits', 'explodes', 'enrage', 'summons'] as const;
export type Habit = typeof HABITS[number];

/** The entry a creature is written under, or null for what is not a creature of its own: a boss's mirror image, a briar. */
export function beastKey(e: Entity): string | null {
  if (e.kind !== 'mob' || !e.mob || e.image != null || e.briar != null) return null;
  if (e.boss) return BOSSES[e.boss] ? `boss:${e.boss}` : null;
  if (e.named) return NAMED.some((n) => n.name === e.name) ? `named:${e.name}` : null;
  return MOB_BY_ID[e.mob.id] ? `mob:${e.mob.id}` : null;
}

/** What a key stands for, or null when this version has no such creature (a save from another one). */
export interface BeastInfo {
  key: string;
  name: string;
  kind: 'creature' | 'named' | 'boss';
  /** the kind a named creature or a boss is one of */
  base?: MobDef;
  mob: MobDef;
}

export function beastInfo(key: string): BeastInfo | null {
  const i = key.indexOf(':');
  const kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'mob' && Object.hasOwn(MOB_BY_ID, id)) return { key, name: MOB_BY_ID[id].name, kind: 'creature', mob: MOB_BY_ID[id] };
  if (kind === 'named') {
    const n = NAMED.find((x) => x.name === id);
    if (n && MOB_BY_ID[n.mob]) return { key, name: n.name, kind: 'named', base: MOB_BY_ID[n.mob], mob: MOB_BY_ID[n.mob] };
  }
  if (kind === 'boss' && Object.hasOwn(BOSSES, id) && MOB_BY_ID[BOSSES[id].mob]) {
    const b = BOSSES[id];
    return { key, name: b.name, kind: 'boss', base: MOB_BY_ID[b.mob], mob: MOB_BY_ID[b.mob] };
  }
  return null;
}

/** Whether the hero can see this creature now, well enough to know it again (a creature bursting as it dies included). */
export function inView(w: World, p: Entity, e: Entity): boolean {
  return !p.dead && dist(p, e) <= BEAST_SIGHT && w.canSee(p, e) && w.los(p, e);
}

/** Writes the creature down if the hero has not met its kind before. True when it is new. */
function meet(w: World, ch: CharSave, key: string, e: Entity): boolean {
  if (ch.bestiary[key]) return false;
  ch.bestiary[key] = { at: w.geo.zoneAt(e.x, e.z).name, day: heroDay(ch.played), kills: 0 };
  const info = beastInfo(key);
  if (info) w.log(`New in your bestiary: ${info.kind === 'creature' ? `the ${info.name}` : info.name}. (N)`, 'system');
  return true;
}

/** The hero sees a creature: written down the first time its kind is seen. */
export function sighted(w: World, e: Entity) {
  const p = w.player, ch = w.char;
  if (!p || !ch) return;
  const key = beastKey(e);
  if (key && inView(w, p, e)) meet(w, ch, key, e);
}

/**
 * The hero watches a creature do something: an ability, or one of its habits. Written down only if
 * the hero can see it, and only once.
 */
export function watched(w: World, e: Entity, move: string) {
  const p = w.player, ch = w.char;
  if (!p || !ch) return;
  const key = beastKey(e);
  if (!key || !inView(w, p, e)) return;
  meet(w, ch, key, e);
  const r = ch.bestiary[key];
  const moves = r.moves ??= [];
  if (!moves.includes(move) && moves.length < MAX_MOVES) moves.push(move);
}

/** A kill the hero is credited with, theirs or their party's: counted, and the kind written down if it was not. */
export function slain(w: World, d: Entity) {
  const ch = w.char;
  if (!ch) return;
  const key = beastKey(d);
  if (!key) return;
  if (!ch.bestiary[key]) {
    ch.bestiary[key] = { at: w.geo.zoneAt(d.x, d.z).name, day: heroDay(ch.played), kills: 0 };
  }
  ch.bestiary[key].kills++;
}

/**
 * One tick's watching: what the creatures in view did this tick (from the events since `from`),
 * and, every SIGHT_EVERY seconds, a look round for any the hero has not met.
 */
export function watchBeasts(w: World, from: number, look: boolean) {
  const p = w.player, ch = w.char;
  if (!p || !ch || p.dead) return;
  for (let i = from; i < w.events.length; i++) {
    const ev = w.events[i];
    const move = moveOf(ev);
    if (!move) continue;
    const e = w.get(move.id);
    // any shield turns a blow now and then; a shieldman's turns most from its front
    if (e && (move.move !== 'shielded' || e.mob?.shielded)) watched(w, e, move.move);
  }
  if (!look) return;
  w.near(p.x, p.z, BEAST_SIGHT, (o) => {
    if (o.kind !== 'mob' || o.dead) return;
    const key = beastKey(o);
    if (!key || !inView(w, p, o)) return;
    meet(w, ch, key, o);
    // caught still hidden: the hero has seen how it waits
    if (o.stealthed && o.mob?.lurks) watched(w, o, 'lurks');
  });
}

/** The creature and the move an event shows, if it shows one. */
function moveOf(ev: GameEvent): { id: number; move: string } | null {
  switch (ev.type) {
    case 'castStart': case 'ability': return { id: ev.id, move: ev.ab };
    case 'swing': return ev.style ? { id: ev.id, move: ev.style } : null;
    case 'charge': return ev.stage === 'windup' ? { id: ev.id, move: 'charges' } : null;
    case 'shout': return ev.kind === 'enrage' ? { id: ev.id, move: 'enrage' } : null;
    case 'dmg': return ev.result === 'block' ? { id: ev.id, move: 'shielded' } : null;
    default: return null;
  }
}

// ---------- what the book says ----------

/** What each habit is called in the book, and what to do about it. */
export const HABIT_TEXT: Record<Habit, { name: string; note: string }> = {
  lurks: { name: 'Lies in wait', note: 'Hidden until you come close. Expect it where the ground looks empty.' },
  burrows: { name: 'Burrows', note: 'Bursts out of the ground with a bite that roots. Kept out of its reach it digs in and heals, so fight it up close.' },
  charges: { name: 'Charges', note: 'Paws the ground, then rushes in a straight line. Step out of its path; winded afterwards, it takes more damage.' },
  shielded: { name: 'Shield', note: 'Turns most blows that come from its front. Strike from the side or behind.' },
  rises: { name: 'Rises again', note: 'Gets back up once, at half health, a few seconds after it falls. Be ready to put it down twice.' },
  splits: { name: 'Splits', note: 'Breaks into two smaller pieces when it dies. Save something for them.' },
  explodes: { name: 'Bursts', note: 'Bursts when it dies, hurting everyone near it. Step back before the last blow lands.' },
  enrage: { name: 'Rage', note: 'Hits harder and moves faster once badly hurt. Keep something in hand for the end.' },
  summons: { name: 'Calls help', note: 'Calls others to its side as it weakens. Be ready for them.' },
};

/** What to do about an ability, where its description alone doesn't say. */
const COUNTER: Record<string, string> = {
  venom: 'Its venom keeps hurting after the bite. Keep your health up for a while after.',
  slam: 'Stuns whoever it hits. Keep the fight short, or let your tank take it.',
  rush: 'Rushes in and stuns. You can’t stop it; be ready to act again after.',
  strangle: 'Holds you in place. Fight it where you stand.',
  raise_bones: 'Its skeletons fall with it. Break off the tune, or kill the piper first.',
  dark_mend: 'Heals its friends. Break off the spell, or kill it first.',
  grove_ward: 'Shields a friend against harm. Break off the spell, or kill it first.',
  mist_ward: 'Shields a friend against harm. Break off the spell, or kill it first.',
  grove_shelter: 'Shields every friend near it. Break off the spell.',
  pack_howl: 'Break off the howl, or finish it before it runs for help.',
  band_call: 'Break off the call.',
  greyjaw_call: 'Break off the call, or draw him away from his camp.',
  forsworn_rally: 'Break off the call.',
  coal_throw: 'Step out of the marked circles before the coals land.',
  ash_slam: 'Step out of the marked line before the blow lands.',
  rime_breath: 'Get out of the marked cone before the breath comes.',
  root_wave: 'Get out of the marked ring before the roots heave.',
  // (their descriptions already say what to do)
  death_knell: '',
  dread_gaze: '',
  thorn_snare: '',
  gloam_feed: 'Put out the wisps near it first.',
  hunters_mark: 'Step out of the marked lane before it charges.',
  cinder_quake: 'Get clear of the marked ring.',
  ash_stride: 'Step out of the marked lane before it strides.',
  seer_prophecy: '',
};

/** A move as the book shows it: its name, what it does and what to do about it. */
export interface MoveText { id: string; name: string; note: string }

export function moveText(id: string): MoveText | null {
  if ((HABITS as readonly string[]).includes(id)) return { id, ...HABIT_TEXT[id as Habit] };
  const ab = Object.hasOwn(ABILITIES, id) ? ABILITIES[id] : undefined;
  if (!ab) return null;
  const parts: string[] = [];
  if (ab.desc) parts.push(ab.desc);
  else if (ab.target === 'pbaoe' && ab.radius) parts.push(`Hits everyone within ${ab.radius} metres of it.`);
  const counter = COUNTER[id];
  if (counter) parts.push(counter);
  else if (counter === '') { /* the description says it */ }
  else if (ab.kind === 'spell' && ab.cast) parts.push(ab.noInterrupt ? 'Blows don’t break it off.' : `A ${ab.cast}-second cast: any blow breaks it off.`);
  return { id, name: ab.name.charAt(0).toUpperCase() + ab.name.slice(1), note: parts.join(' ') };
}

/** The moves of a record the book can show, in the order they were seen, each once. */
export function shownMoves(r: BeastRecord): MoveText[] {
  const out: MoveText[] = [];
  for (const id of r.moves ?? []) {
    const t = moveText(id);
    if (t && !out.some((o) => o.name === t.name)) out.push(t);
  }
  return out;
}

// ---------- reading a save ----------

const MAX_AT = 60;

/**
 * A bestiary from a save, kept only in a shape this version can show: entries for creatures it
 * knows, a place's name, a day and a count each, and moves it knows. Anything else is dropped.
 */
export function cleanBestiary(v: unknown): Bestiary {
  const out: Bestiary = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [key, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!beastInfo(key) || !raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const at = typeof r.at === 'string' ? r.at.slice(0, MAX_AT) : '';
    const day = typeof r.day === 'number' && Number.isFinite(r.day) && r.day >= 1 ? Math.floor(r.day) : 1;
    const kills = typeof r.kills === 'number' && Number.isFinite(r.kills) && r.kills > 0 ? Math.floor(r.kills) : 0;
    const rec: BeastRecord = { at, day, kills };
    if (Array.isArray(r.moves)) {
      const moves = [...new Set(r.moves.filter((m): m is string => typeof m === 'string' && !!moveText(m)))].slice(0, MAX_MOVES);
      if (moves.length) rec.moves = moves;
    }
    out[key] = rec;
  }
  return out;
}

// ---------- finding a page ----------

/** What the book is asked for: words in a name, a region where first seen, and defeated or not. */
export interface BeastQuery { q: string; at: string; won: 'all' | 'won' | 'not' }
export const ANY_BEAST: BeastQuery = { q: '', at: '', won: 'all' };

export interface BeastPage { info: BeastInfo; rec: BeastRecord }

/** For sorting: "The Barrow King" goes under B. */
const sortName = (s: string) => s.replace(/^the /i, '').toLowerCase();

/**
 * The pages of the book that answer a query, by name. A search matches the creature's name or the
 * kind it is one of ("wolf" finds Old Greyjaw). Entries this version can't name are left out.
 */
export function findBeasts(book: Bestiary, query: BeastQuery = ANY_BEAST): BeastPage[] {
  const q = query.q.trim().toLowerCase();
  const out: BeastPage[] = [];
  for (const [key, rec] of Object.entries(book)) {
    const info = beastInfo(key);
    if (!info) continue;
    if (q && !info.name.toLowerCase().includes(q) && !(info.base && info.base.name.toLowerCase().includes(q))) continue;
    if (query.at && rec.at !== query.at) continue;
    if (query.won === 'won' && rec.kills < 1) continue;
    if (query.won === 'not' && rec.kills > 0) continue;
    out.push({ info, rec });
  }
  return out.sort((a, b) => sortName(a.info.name).localeCompare(sortName(b.info.name)));
}

/** The regions the hero has first seen something in, for the book's filter. */
export function beastRegions(book: Bestiary): string[] {
  return [...new Set(findBeasts(book).map((p) => p.rec.at).filter(Boolean))].sort((a, b) => sortName(a).localeCompare(sortName(b)));
}
