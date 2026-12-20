/**
 * The realm chronicle: a short history of the war in one world, kept with that world's war (per
 * seed, in the browser) rather than with any hero, and beside it each hero's own part in it. A
 * hero's part is only ever what the game itself saw them do: hurt the gate that was broken, the lord
 * that fell, the Crownwarden, the world boss, or stand alive by a keep or a crown as it fell.
 *
 * Entries hold ids and numbers only. Their words are made when the window shows them, so a save
 * from elsewhere can't put text in front of the player, and an entry is always told the same way.
 */
import { BOSSES } from './data';
import { KEEPS, REALM_DEFS } from './geo';
import type { Entity, Team } from './types';
import { DAY_SECONDS, dist, type World } from './world';

/** A keep taken, a crown taken, a world boss slain, or a keep taken while nobody was here. */
export type ChronKind = 'capture' | 'crown' | 'boss' | 'report';
const KINDS: ChronKind[] = ['capture', 'crown', 'boss', 'report'];

/**
 * What a hero did, as the game recorded it. `gate`: their party hurt the gate whose breaking let the
 * keep fall. `lord`: their party hurt the lord. `there`: alive near the keep or crown as it fell (what
 * earns the ribbon). `warden`: their party hurt the Crownwarden. `boss`: their party's share of the
 * world boss's wounds earned its reward.
 */
export type Credit = 'gate' | 'lord' | 'there' | 'warden' | 'boss';
const CREDITS: Credit[] = ['gate', 'lord', 'there', 'warden', 'boss'];

export interface ChronEntry {
  /** the same event always has the same key, and a list never holds a key twice */
  key: string;
  kind: ChronKind;
  /** the campaign, counted from 0 as `Crowns.campaign` counts */
  campaign: number;
  /** seconds into that campaign; for a report, when the world was opened again and heard of it */
  age: number;
  /** a keep's site id */
  keep?: string;
  /** who took the keep or the crown */
  realm?: Team;
  /** who held the keep before, or whose crown fell */
  from?: Team;
  /** a boss's id in BOSSES */
  boss?: string;
  /** in a hero's own list: what they did */
  did?: Credit[];
}

/** What the war save keeps: the world's history, and each hero's part in it by hero id. */
export interface ChronicleSave { shared: ChronEntry[]; heroes: Record<string, ChronEntry[]> }

export interface Chronicle extends ChronicleSave {
  /** gates the playing hero's party helped break, by keep index, until that keep falls or the gate is rebuilt */
  gates: Map<number, { hero: string; door: number }>;
}

/** The most the world's history keeps, each hero's own, and how many heroes it keeps them for. */
export const SHARED_MAX = 100;
export const MINE_MAX = 50;
export const HEROES_MAX = 30;

export function newChronicle(save?: ChronicleSave): Chronicle {
  const c = cleanChronicle(save);
  return { ...c, gates: new Map() };
}

/** The part that is saved, copied. */
export function chronicleSave(c: ChronicleSave): ChronicleSave {
  return { shared: c.shared.map(copy), heroes: Object.fromEntries(Object.entries(c.heroes).map(([id, l]) => [id, l.map(copy)])) };
}

const copy = (e: ChronEntry): ChronEntry => ({ ...e, ...(e.did ? { did: [...e.did] } : {}) });

/** The day of its campaign an entry happened on, from 1. */
export function chronDay(e: { age: number }) {
  return Math.floor(Math.max(0, e.age) / DAY_SECONDS) + 1;
}

/** Adds an entry to the end of a list unless the list has its key, keeping only the newest `cap`. */
function record(list: ChronEntry[], e: ChronEntry, cap: number): boolean {
  if (list.some((x) => x.key === e.key)) return false;
  list.push(e);
  if (list.length > cap) list.splice(0, list.length - cap);
  return true;
}

function when(w: World) {
  return { campaign: w.war.crowns.campaign, age: Math.floor(w.war.crowns.age()) };
}

/** How much of an entity's wounds the hero's party dealt. */
function partyShare(w: World, d: Entity) {
  let n = 0;
  for (const id of w.partyIds()) n += d.dmgBy.get(id) ?? 0;
  return n;
}

/** The hero's own entry for a shared one, with what they did, if they did anything. */
function mine(w: World, e: ChronEntry, did: Credit[]) {
  const ch = w.char;
  if (!ch || !did.length) return;
  const c = w.chronicle;
  const list = (c.heroes[ch.id] ??= []);
  record(list, { ...e, did }, MINE_MAX);
  // the heroes kept for longest without a word are let go first
  const ids = Object.keys(c.heroes);
  if (ids.length > HEROES_MAX) {
    const last = (id: string) => newest(c.heroes[id]);
    for (const id of ids.sort((a, b) => order(last(a), last(b))).slice(0, ids.length - HEROES_MAX)) delete c.heroes[id];
  }
}

const newest = (l: ChronEntry[]) => l.reduce<ChronEntry | undefined>((a, e) => (!a || order(a, e) < 0 ? e : a), undefined);
/** Oldest first; a missing entry before any. */
function order(a: ChronEntry | undefined, b: ChronEntry | undefined) {
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  return a.campaign - b.campaign || a.age - b.age;
}

/** From the war, as a gate falls: the playing hero's party gets the credit if it hurt it. */
export function gateBroken(w: World, keep: number, door: Entity) {
  const ch = w.char, p = w.player;
  if (!ch || !p || p.realm === door.realm || partyShare(w, door) <= 0) return;
  w.chronicle.gates.set(keep, { hero: ch.id, door: door.id });
}

/**
 * From the war, as a keep changes hands: into the history, and into the playing hero's own if their
 * realm took it and they had a hand in it. `doorId` is the keep's gate as the lord fell.
 */
export function keepFell(w: World, keep: { index: number; site: { id: string; x: number; z: number }; doorId: number }, from: Team, to: Team, lord: Entity) {
  const c = w.chronicle;
  const t = when(w);
  const e: ChronEntry = { key: `cap:${t.campaign}:${keep.site.id}:${t.age}`, kind: 'capture', ...t, keep: keep.site.id, realm: to, from };
  record(c.shared, e, SHARED_MAX);
  const gate = c.gates.get(keep.index);
  c.gates.delete(keep.index);
  const ch = w.char, p = w.player;
  if (!ch || !p || ch.realm !== to) return;
  const did: Credit[] = [];
  if (gate && gate.hero === ch.id && gate.door === keep.doorId) did.push('gate');
  if (partyShare(w, lord) > 0) did.push('lord');
  if (!p.dead && dist(p, keep.site) < 120) did.push('there');
  mine(w, e, did);
}

/** From the crowns, as one falls and its campaign ends: `rewarded` is whether the hero earned the crown ribbon. */
export function crownFell(w: World, win: Team, fallen: Team, warden: Entity, rewarded: boolean) {
  const t = when(w);
  const e: ChronEntry = { key: `crown:${t.campaign}`, kind: 'crown', ...t, realm: win, from: fallen };
  record(w.chronicle.shared, e, SHARED_MAX);
  if (w.char?.realm !== win) return;
  const did: Credit[] = [];
  if (partyShare(w, warden) > 0) did.push('warden');
  if (rewarded) did.push('there');
  mine(w, e, did);
}

function bossEntry(w: World, d: Entity): ChronEntry | null {
  if (!d.boss || !BOSSES[d.boss]) return null;
  const t = when(w);
  return { key: `boss:${d.boss}:${t.campaign}:${t.age}`, kind: 'boss', ...t, boss: d.boss };
}

/** From the world, as a world boss or the Ashwalker dies. */
export function bossSlain(w: World, d: Entity) {
  const e = bossEntry(w, d);
  if (e) record(w.chronicle.shared, e, SHARED_MAX);
}

/** From the world, as the hero earns a world boss's reward. */
export function bossCredit(w: World, d: Entity) {
  const e = bossEntry(w, d);
  if (e) mine(w, e, ['boss']);
}

/**
 * Keeps that changed hands while nobody was here (warDrift.ts), as reports: the war only guesses at
 * them, so they say no more than who took what from whom, and not when. `from` names the absence,
 * so the same reports read twice are kept once.
 */
export function heardReports(w: World, flips: { keep: string; from: Team; to: Team }[], from: string) {
  const t = when(w);
  flips.forEach((f, i) => record(w.chronicle.shared, { key: `away:${from}:${i}`, kind: 'report', ...t, keep: f.keep, realm: f.to, from: f.from }, SHARED_MAX));
}

const TEAMS: Team[] = [-1, 0, 1, 2];
const KEY = /^[\w:.-]{1,80}$/;

function cleanEntry(v: unknown): ChronEntry | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== 'string' || !KEY.test(o.key) || !KINDS.includes(o.kind as ChronKind)) return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : null);
  const campaign = n(o.campaign), age = n(o.age);
  if (campaign === null || age === null) return null;
  const e: ChronEntry = { key: o.key, kind: o.kind as ChronKind, campaign, age };
  const team = (x: unknown) => (TEAMS.includes(x as Team) ? (x as Team) : undefined);
  if (e.kind === 'capture' || e.kind === 'report') {
    if (!KEEPS.some((k) => k.id === o.keep)) return null;
    e.keep = o.keep as string;
  }
  if (e.kind === 'boss') {
    if (typeof o.boss !== 'string' || !Object.hasOwn(BOSSES, o.boss)) return null;
    e.boss = o.boss;
  } else {
    e.realm = team(o.realm);
    e.from = team(o.from);
    if (e.realm === undefined || e.realm === -1 || e.from === undefined) return null;
  }
  if (Array.isArray(o.did)) {
    const did = CREDITS.filter((k) => (o.did as unknown[]).includes(k));
    if (did.length) e.did = did;
  }
  return e;
}

function cleanList(v: unknown, cap: number, own: boolean): ChronEntry[] {
  if (!Array.isArray(v)) return [];
  const out: ChronEntry[] = [];
  for (const x of v) {
    const e = cleanEntry(x);
    if (!e || (own && !e.did)) continue;
    if (!own) delete e.did;
    record(out, e, Infinity);
  }
  return out.sort(order).slice(-cap);
}

/** A saved chronicle as the game can trust it: known entries only, each once, within the caps. */
export function cleanChronicle(v: unknown): ChronicleSave {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const heroes: Record<string, ChronEntry[]> = {};
  if (o.heroes && typeof o.heroes === 'object' && !Array.isArray(o.heroes)) {
    for (const [id, l] of Object.entries(o.heroes)) {
      if (!/^[\w-]{1,64}$/.test(id)) continue;
      const list = cleanList(l, MINE_MAX, true);
      if (list.length) heroes[id] = list;
    }
  }
  const ids = Object.keys(heroes).sort((a, b) => order(newest(heroes[b]), newest(heroes[a])));
  for (const id of ids.slice(HEROES_MAX)) delete heroes[id];
  return { shared: cleanList(o.shared, SHARED_MAX, false), heroes };
}

/**
 * An imported war's chronicle over this browser's for the same world: its history replaces this one,
 * as its keeps do, but heroes who stay here keep their own parts in it.
 */
export function mergeChronicles(here: unknown, came: unknown): ChronicleSave {
  const a = cleanChronicle(here), b = cleanChronicle(came);
  return cleanChronicle({ shared: b.shared, heroes: { ...a.heroes, ...b.heroes } });
}

// ---------- words ----------

const realmName = (t: Team | undefined) => (t === undefined || t === -1 ? 'the mistborn' : REALM_DEFS[t].name);
const keepName = (id: string | undefined) => KEEPS.find((k) => k.id === id)?.name ?? 'a keep';
/** A boss's name: "Bergelmir", "The Ashwalker". */
export const bossName = (id: string | undefined) => (id && BOSSES[id]?.name) || 'A world boss';

/** What happened, in a sentence. */
export function chronText(e: ChronEntry): string {
  switch (e.kind) {
    case 'capture': return `${realmName(e.realm)} took ${keepName(e.keep)} from ${realmName(e.from)}.`;
    case 'report': return `While you were away, ${realmName(e.realm)} took ${keepName(e.keep)} from ${realmName(e.from)}.`;
    case 'crown': return `${realmName(e.realm)} took the crown of ${realmName(e.from)}, and won campaign ${e.campaign + 1}.`;
    case 'boss': return `${bossName(e.boss)} was slain.`;
  }
}

/** What the hero did, in a sentence or two, or '' for nothing. */
export function creditText(e: ChronEntry): string {
  const did = e.did ?? [];
  const parts: string[] = [];
  if (did.includes('gate')) parts.push('helped breach the gate');
  if (did.includes('lord')) parts.push('fought its lord');
  if (did.includes('warden')) parts.push('fought the Crownwarden');
  if (did.includes('boss')) parts.push('helped bring it down');
  const first = parts.length ? `You ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}.` : '';
  const there = did.includes('there') ? (e.kind === 'crown' ? 'You were there when the crown fell.' : 'You were there when it fell.') : '';
  return [first, there].filter(Boolean).join(' ');
}

/** Which of the window's filters an entry shows under. */
export type ChronFilter = 'all' | 'war' | 'mine';

export interface ChronRow { e: ChronEntry; credit: string }

/**
 * The entries a filter shows, newest first: `all` is the world's history with the hero's part beside
 * each entry it had one in, and their own entries the history has since let go; `war` the keeps and
 * crowns alone; `mine` only the hero's own.
 */
export function chronRows(c: ChronicleSave, hero: string | undefined, filter: ChronFilter): ChronRow[] {
  const own = hero ? c.heroes[hero] ?? [] : [];
  const byKey = new Map(own.map((e) => [e.key, e]));
  let rows: ChronRow[];
  if (filter === 'mine') rows = own.map((e) => ({ e, credit: creditText(e) }));
  else {
    rows = c.shared.filter((e) => filter === 'all' || e.kind !== 'boss').map((e) => ({ e, credit: byKey.has(e.key) ? creditText(byKey.get(e.key)!) : '' }));
    if (filter === 'all') {
      const shown = new Set(c.shared.map((e) => e.key));
      rows.push(...own.filter((e) => !shown.has(e.key)).map((e) => ({ e, credit: creditText(e) })));
    }
  }
  return rows.sort((a, b) => order(b.e, a.e));
}
