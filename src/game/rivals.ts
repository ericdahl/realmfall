/**
 * The people in a rival company (war.ts), each known to the hero by a stable identity: a scar or a
 * plume to know them by, how often they have killed the hero and fallen to the hero's party, and
 * how the last meeting between them ended. All of it is the hero's own record (`RivalRecord`):
 * it rides in the save and an export, and it is the same person whatever level either has reached.
 *
 * An identity is the company's realm and name and the member's place in it, never a display name
 * or an entity id: two people of the same name in two companies are two people. Nothing here pays
 * anything but one cosmetic title (`AVENGER`), once.
 */
import { hash2 } from './rng';
import type { RealmId } from './geo';
import type { RivalMember, RivalRecord } from './types';

export const RIVALS = {
  /** a personal tally stops counting here: a record, not a farm */
  cap: 99,
  /** this many killing blows by one person, then bringing them down, earns `AVENGER` */
  avenge: 2,
};

/** The one title a rivalry can earn: for bringing down someone who had killed you twice or more. */
export const AVENGER = 'Settler of Scores';

/** The member in place `i` of a company, for good. */
export const memberId = (realm: RealmId, company: string, i: number) => `${realm}/${company}/${i}`;

/** Restrained details to know someone by across a battlefield, one to a person. */
export const MARKS = [
  'a red plume', 'a scarred brow', 'a broken nose', 'a braided beard', 'a white forelock', 'a bear-claw necklace',
  'a blackened gauntlet', 'a notched helm', 'a wolf-pelt mantle', 'a missing ear', 'a painted shield', 'a silver torc',
  'a burned cheek', 'an eyepatch', 'a raven feather', 'a chipped tooth', 'a blue cloak', 'a twice-broken jaw',
];

function hashText(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = hash2(h, s.charCodeAt(i), 606);
  return h >>> 0;
}

/**
 * What someone is known by: the same detail for the same identity, always, and no two alike in one
 * company (a company has fewer places than there are details, and a step of 5 visits every one).
 */
export function markOf(id: string) {
  const cut = id.lastIndexOf('/');
  const slot = cut > 0 ? Number(id.slice(cut + 1)) : NaN;
  if (!Number.isInteger(slot) || slot < 0) return MARKS[hashText(id) % MARKS.length];
  return MARKS[(hashText(id.slice(0, cut)) + slot * 5) % MARKS.length];
}

/** Fills in identities an older record lacks, by place in its company (an old save, a new company). */
export function identify(realm: RealmId, company: string, roster: RivalMember[]) {
  roster.forEach((m, i) => { m.id ??= memberId(realm, company, i); });
  return roster;
}

/** Whether the hero has met this one in person: a killing blow either way. */
export const met = (m: RivalMember) => (m.beat ?? 0) + (m.fell ?? 0) > 0;

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** The record's line for one person, for the ledger: "Sigrun, Huskarl, a red plume: killed you twice; fell to you once." */
export function ledgerLine(m: RivalMember, cls: string) {
  const parts = [m.beat ? `killed you ${times(m.beat)}` : '', m.fell ? `fell to you ${times(m.fell)}` : ''].filter(Boolean);
  return `${m.name}, ${cls}, ${markOf(m.id!)}: ${parts.join('; ')}.`;
}

/** The short line under a known rival's name in the target frame: "a red plume · killed you twice · fell to you once". */
export function knownLine(m: RivalMember) {
  return [markOf(m.id!), m.beat ? `killed you ${times(m.beat)}` : '', m.fell ? `fell to you ${times(m.fell)}` : ''].filter(Boolean).join(' · ');
}

/** How the last meeting went, for the ledger. */
export function lastLine(m: RivalMember) {
  const l = m.last;
  if (!l) return '';
  const where = l.where ? ` near ${l.where}` : '';
  return l.what === 'beat' ? `Last met on day ${l.day}${where}: ${m.name} killed you.` : `Last met on day ${l.day}${where}: ${m.name} fell to you.`;
}

/** What someone with a history says on meeting the hero again: from the last time, briefly. */
export function encounterLine(m: RivalMember, hero: string) {
  if (!m.last) return null;
  if (m.last.what === 'beat') return (m.beat ?? 0) > 1 ? `${hero}. That makes ${m.beat} times I’ve put you down. Make it interesting.` : `You again, ${hero}? You went down easy last time.`;
  return (m.fell ?? 0) > 1 ? `${hero}. You’ve dropped me ${m.fell} times. Not today.` : `I remember you, ${hero}. I owe you for last time.`;
}

/** The member of a record with this identity. */
export const memberOf = (rec: RivalRecord | undefined, id: string | undefined) => (id ? rec?.roster.find((m) => m.id === id) : undefined);

/** One more to a personal tally, up to the cap. */
export const bump = (n: number | undefined) => Math.min(RIVALS.cap, (n ?? 0) + 1);

const MAX_TEXT = 60, MAX_ROSTER = 12;
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(RIVALS.cap, Math.floor(v)) : 0);
/** a company's own tallies, kept as they were: only made whole */
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const text = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, MAX_TEXT) : null);

/**
 * A hero's rival records as this version can use them, from any save or imported file: one to a
 * realm, each person in a company with an identity (their place, if the record had none), personal
 * tallies whole numbers no greater than the cap, and nothing else kept.
 */
export function cleanRivals(v: unknown): RivalRecord[] {
  if (!Array.isArray(v)) return [];
  const out: RivalRecord[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const realm = r.realm, company = text(r.company);
    if ((realm !== 0 && realm !== 1 && realm !== 2) || !company || out.some((x) => x.realm === realm) || !Array.isArray(r.roster)) continue;
    const roster: RivalMember[] = [];
    r.roster.slice(0, MAX_ROSTER).forEach((mv: unknown, i: number) => {
      if (!mv || typeof mv !== 'object') return;
      const m = mv as Record<string, unknown>;
      const name = text(m.name), cls = text(m.cls);
      if (!name || !cls) return;
      const level = typeof m.level === 'number' && Number.isFinite(m.level) ? Math.max(1, Math.floor(m.level)) : 1;
      const member: RivalMember = { name, cls, level, id: text(m.id) ?? memberId(realm, company, i) };
      if (count(m.beat)) member.beat = count(m.beat);
      if (count(m.fell)) member.fell = count(m.fell);
      const l = m.last as Record<string, unknown> | undefined;
      if (l && typeof l === 'object' && (l.what === 'beat' || l.what === 'fell')) {
        member.last = { what: l.what, day: Math.max(1, whole(l.day)) };
        const where = text(l.where);
        if (where) member.last.where = where;
      }
      roster.push(member);
    });
    out.push({ realm, company, roster, kills: whole(r.kills), wipes: whole(r.wipes), streak: Math.min(5, whole(r.streak)) });
  }
  return out;
}

/** The title a save holds, if it is one this version knows. */
export const cleanTitle = (v: unknown) => (v === AVENGER ? AVENGER : undefined);

/**
 * Someone the hero has met before, as an entity on the field: what marks them out, for the
 * nameplate and target frame, or nothing for a stranger.
 */
export function knownRival(rivals: RivalRecord[] | undefined, e: { realm: number; rival?: string }) {
  const m = memberOf(rivals?.find((r) => r.realm === e.realm), e.rival);
  return m && met(m) ? m : undefined;
}
