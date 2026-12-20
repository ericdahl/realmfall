/**
 * What a companion remembers of their adventures with the hero: a few milestones they were there
 * for, each kept once, as a short id on the saved `PartyMember`. They follow the companion through
 * reloads, deaths and new bodies, and leave with them when they are dismissed. They are memories
 * only: nothing in the fighting, the loot, the wages or the experience reads them.
 *
 * - `boss:<dungeon>`: there when the hero's party brought down a dungeon's boss.
 * - `heroic:<dungeon>`: the same, on Heroic.
 * - `keep:<site>`: there when the hero's realm took a keep; only the first is kept.
 * - `fights:<n>`: on their feet through 10, 50 and 100 fights at the hero's side, counting only fights
 *   against something that was no easy kill for the hero (`MEMORY.fights`).
 * - `giant:<boss>`: there when a world boss, or the Ashwalker, fell and the party had a share in it.
 */
import { BOSSES, conColor } from './data';
import { DEED_REACH, dungeonAt, dungeonById } from './dungeon';
import { siteById } from './geo';
import type { Entity, PartyMember } from './types';
import type { World } from './world';

export type MemoryKind = 'boss' | 'heroic' | 'keep' | 'fights' | 'giant';

export const MEMORY = {
  /** the fights at the hero's side that are remembered, as counted in `PartyMember.shared` */
  fights: [10, 50, 100],
  /** this near the boss, or the keep's flag, is there */
  reach: DEED_REACH,
  /** this many memories and the company badge on their frame wears a gold rim */
  veteran: 3,
  /** the Captain's list names this many, the latest first; the rest are in the hover */
  shown: 3,
};

const NUMBER: Record<number, string> = { 10: 'ten', 50: 'fifty', 100: 'a hundred' };

const kindOf = (id: string) => id.slice(0, id.indexOf(':')) as MemoryKind;
const argOf = (id: string) => id.slice(id.indexOf(':') + 1);

/** A name as said in a sentence: "The Barrow King" → "the Barrow King"; "Bergelmir" stays as it is. */
const inLine = (name: string) => name.replace(/^The /, 'the ');

/** A dungeon's boss, by name. */
function bossOf(dungeon: string) {
  const id = dungeonById(dungeon)?.spawns.find((s) => s.kind === 'boss')?.boss;
  return id ? BOSSES[id]?.name : undefined;
}

const dungeonName = (id: string) => inLine(dungeonById(id)?.name ?? id);

/** What a memory is, to be read after "remembers": "the fall of the Barrow King in Barrowdeep". */
export function memoryText(id: string): string {
  const arg = argOf(id);
  switch (kindOf(id)) {
    case 'boss': {
      const boss = bossOf(arg);
      return boss ? `the fall of ${inLine(boss)} in ${dungeonName(arg)}` : `the clearing of ${dungeonName(arg)}`;
    }
    case 'heroic': return `${dungeonName(arg)} cleared on Heroic`;
    case 'keep': return `the taking of ${siteById(arg)?.name ?? arg}`;
    case 'fights': return `${NUMBER[+arg] ?? arg} fights at your side`;
    case 'giant': return `the fall of ${inLine(BOSSES[arg]?.name ?? 'a giant')}`;
  }
  return id;
}

export const memoriesOf = (m: PartyMember | undefined) => m?.memories ?? [];

/** "a, b and c" */
export function listText(xs: string[]) {
  return xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '';
}

/** Gives each member the memory, once (a keep only if it is their first); the chat names those it is new to. */
export function remember(w: World, members: PartyMember[], id: string): PartyMember[] {
  const keep = kindOf(id) === 'keep';
  const fresh = members.filter((m) => {
    const mem = memoriesOf(m);
    return !mem.includes(id) && !(keep && mem.some((x) => kindOf(x) === 'keep'));
  });
  for (const m of fresh) (m.memories ??= []).push(id);
  if (fresh.length) w.log(`${listText(fresh.map((m) => m.name))} will remember ${memoryText(id)}.`, 'realm');
  return fresh;
}

/** The hero's own companions within reach of `at`, fallen or not (or only those on their feet), with their saved member. */
function near(w: World, at: { x: number; z: number }, alive = false): { m: PartyMember; c: Entity }[] {
  const ch = w.char, p = w.player;
  if (!ch || !p) return [];
  const out: { m: PartyMember; c: Entity }[] = [];
  for (const c of w.companions()) {
    const m = c.slot != null && c.leader === p.id ? ch.party[c.slot] : undefined;
    if (!m || (alive && c.dead) || Math.hypot(c.x - at.x, c.z - at.z) > MEMORY.reach) continue;
    out.push({ m, c });
  }
  // in the company's order, for the line that names them
  return out.sort((a, b) => a.c.slot! - b.c.slot!);
}

/** The hero's party was credited with a dungeon's boss: those in the dungeon and near it remember it. */
export function bossRemembered(w: World, boss: Entity) {
  const dg = boss.dungeon ? dungeonById(boss.dungeon) : undefined;
  if (!dg || boss.rank !== 'boss') return;
  const there = near(w, boss).filter(({ c }) => dungeonAt(c.x, c.z) === dg).map(({ m }) => m);
  remember(w, there, `boss:${dg.id}`);
  if (w.heroic) remember(w, there, `heroic:${dg.id}`);
}

/** The hero's realm has taken a keep: those on their feet near its flag remember it, if it is their first. */
export function keepRemembered(w: World, site: { id: string; x: number; z: number }) {
  remember(w, near(w, site, true).map(({ m }) => m), `keep:${site.id}`);
}

/** A world boss or the Ashwalker fell with the hero's party having a share in it: those near remember it. */
export function giantRemembered(w: World, boss: Entity) {
  if (boss.boss) remember(w, near(w, boss).map(({ m }) => m), `giant:${boss.boss}`);
}

/**
 * Whether the party is fighting something that is no easy kill for the hero (not grey to them):
 * the target of one of them, or something that has one of them as its target.
 */
export function worthyFight(w: World): boolean {
  const p = w.player;
  if (!p) return false;
  const party = w.partyIds();
  const worthy = (o: Entity | undefined, of: Entity) => !!o && !o.dead && w.hostile(of, o) && conColor(p.level, o.level) !== 'grey';
  for (const id of party) {
    const e = w.get(id);
    if (e && worthy(w.get(e.target), e)) return true;
  }
  for (const o of w.list) {
    if (o.target == null || !party.has(o.target)) continue;
    if (worthy(o, w.get(o.target)!)) return true;
  }
  return false;
}

/** A worthy fight is over: each member on their feet through it has one more behind them, and remembers a round number. */
export function fightRemembered(w: World, stood: PartyMember[]) {
  for (const m of stood) m.shared = (m.shared ?? 0) + 1;
  for (const n of MEMORY.fights) remember(w, stood.filter((m) => m.shared === n), `fights:${n}`);
}

/**
 * On coming back into a dungeon, one companion who remembers it says so: on Heroic, the first in
 * the company who cleared it on Heroic, or else the first who was there when its boss fell.
 * Nobody says anything the first time.
 */
export function welcomeBack(w: World, dungeon: string, heroic: boolean) {
  const d = dungeonById(dungeon), ch = w.char;
  if (!d || !ch) return;
  const company = w.companions().filter((c) => c.slot != null && ch.party[c.slot]).sort((a, b) => a.slot! - b.slot!);
  const holds = (id: string) => company.find((c) => memoriesOf(ch.party[c.slot!]).includes(id));
  const onHeroic = heroic ? holds(`heroic:${dungeon}`) : undefined;
  if (onHeroic) { w.say(onHeroic, `${d.name} on Heroic again. We’ve done it before; we’ll do it again.`); return; }
  const was = holds(`boss:${dungeon}`);
  const boss = bossOf(dungeon);
  if (was) w.say(was, boss ? `${d.name} again. I remember how ${inLine(boss)} fell.` : `${d.name} again. I remember the way.`);
}
