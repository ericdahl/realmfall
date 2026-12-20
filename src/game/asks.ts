/**
 * Calling on the company: the hero asks for one heal, one interrupt or one ward, and the hired
 * companion best placed to give it answers with a skill of their own, or the hero hears why no one
 * can. Nothing is granted by asking: the skill must be known, off cooldown, affordable, in reach and
 * in sight, and it costs what it always costs. A request waits two seconds for its helper to start on
 * it, then lapses. One request of each kind at a time, and one per companion.
 */
import { ABILITIES } from './data';
import { inert } from './siege';
import type { Entity } from './types';
import { capNm, dist, nm, type World } from './world';

export type AskKind = 'heal' | 'interrupt' | 'protect';
export const ASK_KINDS: readonly AskKind[] = ['heal', 'interrupt', 'protect'];
/** How long a request waits for its helper to start on it, in seconds. */
export const ASK_WAIT = 2;
/** How far from the hero a casting enemy is looked for when none is selected. */
export const ASK_SEEK = 40;
/** How long the HUD shows how a request ended. */
export const ASK_NEWS = 2.5;

/**
 * The skills that answer each kind of request, the first that can be used now chosen. A heal for
 * the whole company goes first when the patient is in its reach; a bigger heal for someone in danger.
 * Challenge protects by drawing off whatever is hitting the one to protect.
 */
export const ASK_SKILLS: Record<AskKind, readonly string[]> = {
  heal: ['sanctuary', 'greater_mend', 'mend', 'renew', 'field_dressing', 'refrain'],
  interrupt: ['shield_bash', 'holy_stun', 'thunderstrike', 'dread', 'jarring_note', 'discord', 'silencing_shout', 'pounce'],
  protect: ['shield_of_faith', 'fates_ward', 'taunt'],
};

/** Below this share of their health a patient gets the bigger heal. */
const DIRE = 0.4;

export interface Ask {
  kind: AskKind;
  /** whom it is for: the friend to heal or protect, or the enemy to interrupt */
  target: number;
  /** the companion answering, and their name, for when they are gone */
  by: number;
  name: string;
  /** the skill they mean to use (another of the kind if that one stops being ready) */
  ab: string;
  at: number;
  /** when it lapses if not yet started */
  until: number;
  /** for an interrupt: when the enemy's cast began, so a new cast isn't taken for the old one */
  their?: number;
  /** a spell started for it: when it began */
  cast?: number;
}

export type AskState = 'asked' | 'done' | 'failed' | 'none';
export interface AskNews { state: AskState; at: number; text: string }

/** What asking would do now: for whom, who would answer and with what, or why no one can. */
export interface AskPlan {
  kind: AskKind;
  target?: Entity;
  helper?: Entity;
  ab?: string;
  why?: string;
}

/** "you" for the hero, a name for anyone else. */
function who(w: World, e: Entity) {
  return e === w.player ? 'you' : nm(e);
}

/** Someone of the hero's side a heal or ward could be for. */
function friendOf(w: World, p: Entity, t: Entity | undefined): t is Entity {
  return !!t && t !== p && !t.dead && t.kind !== 'npc' && !inert(t) && w.friendly(p, t);
}

/** The enemy the hero means: the one selected if it is casting, or else the nearest casting in sight. */
function casterFor(w: World, p: Entity): Entity | undefined {
  const sel = w.get(p.target);
  const casting = (o: Entity) => !o.dead && !!o.cast && w.hostile(p, o) && !inert(o) && w.canSee(p, o);
  if (sel && casting(sel)) return sel;
  let best: Entity | undefined;
  w.near(p.x, p.z, ASK_SEEK, (o) => {
    if (casting(o) && (!best || dist(p, o) < dist(p, best) || (dist(p, o) === dist(p, best) && o.id < best.id))) best = o;
  });
  return best;
}

/** Whom a request would be for, or why it has no one. */
export function askTarget(w: World, kind: AskKind): { target?: Entity; why?: string } {
  const p = w.player;
  if (!p || p.dead) return { why: 'You are dead.' };
  if (kind === 'interrupt') {
    const t = casterFor(w, p);
    return t ? { target: t } : { why: 'No enemy in sight is casting.' };
  }
  const sel = w.get(p.target);
  const friend = friendOf(w, p, sel) ? sel : undefined;
  if (kind === 'protect') return { target: friend ?? p };
  // a heal: the friend selected if hurt, or else the hero if hurt
  for (const o of [friend, p]) if (o && o.hp < o.maxHp) return { target: o };
  return { target: friend ?? p, why: friend ? `${capNm(friend)} and you are unhurt.` : 'You are unhurt.' };
}

/** What a companion would use the skill on: themselves for a heal or Challenge around them, else the one asked for. */
function aimOf(c: Entity, ab: string, t: Entity): Entity {
  const def = ABILITIES[ab];
  return def.target === 'pbaoeAlly' || def.target === 'pbaoe' || def.target === 'self' ? c : t;
}

/** A reason in the companion's name, from the reason the game would give them. */
function theirReason(w: World, c: Entity, ab: string, t: Entity, kind: string, text: string): string {
  const name = ABILITIES[ab].name;
  switch (kind) {
    case 'cooldown': return `${c.name}’s ${name} is ready in ${Math.ceil((c.cds[ab] ?? w.t) - w.t)} s.`;
    case 'resource': return `${c.name} hasn’t the ${ABILITIES[ab].costType === 'endu' ? 'endurance' : 'power'} for ${name}.`;
    case 'range': return `${c.name} is too far from ${who(w, t)}.`;
    case 'sight': return `${c.name} can’t see ${who(w, t)}.`;
    case 'hidden': return `${c.name} can’t see ${who(w, t)}.`;
    case 'gear': return `${c.name} needs a shield for ${name}.`;
    case 'control': return `${c.name} is ${w.stunned(c) ? 'stunned' : 'not free to act'}.`;
    default: return `${c.name} can’t use ${name}: ${text.replace(/^You /, 'they ')}`;
  }
}

/**
 * Why a skill that could be used wouldn't help here, or null if it would, with how much the reason
 * says (lower says more): see BLOCK_RANK. A rank of -1 is no reason to give the hero.
 */
function noHelp(w: World, c: Entity, kind: AskKind, ab: string, t: Entity): [number, string] | null {
  const def = ABILITIES[ab];
  const has = (type: string) => t.effects.some((f) => f.type === type && (f.ab === ab || f.name === def.name) && f.until > w.t);
  const already = `${t === w.player ? 'You already have' : `${capNm(t)} already has`} ${def.name}.`;
  if (def.target === 'pbaoeAlly' && dist(c, t) > (def.radius ?? 15)) return [6, `${c.name} is too far from ${who(w, t)} for ${def.name}.`];
  if (kind === 'heal' && ab === 'greater_mend' && t.hp / t.maxHp >= DIRE) return [-1, ''];
  if ((ab === 'renew' || ab === 'field_dressing') && has('hot')) return [1, already];
  if (kind === 'protect' && def.effects?.some((f) => f.type === 'absorb') && has('absorb')) return [1, already];
  if (ab === 'taunt') {
    if (t === c) return [-1, ''];
    let any = false;
    w.near(c.x, c.z, def.radius ?? 12, (o) => { if (!any && !o.dead && o.target === t.id && w.hostile(c, o) && !inert(o)) any = true; });
    if (!any) return [6, `Nothing hitting ${who(w, t)} is near enough for ${c.name}’s ${def.name}.`];
  }
  if (kind === 'interrupt' && def.effects?.some((f) => f.type === 'stun') && (w.stunned(t) || (t.immune?.stun ?? 0) > w.t)) return [2, `${capNm(t)} can’t be stunned again yet.`];
  return null;
}

/** How much a reason the game gives says, lower first: not seeing someone says most, a missing shield least. */
const BLOCK_RANK: Record<string, number> = { sight: 0, hidden: 0, range: 2, resource: 3, cooldown: 4, gear: 5 };

/** Is a companion's cast one they may break off to answer? Only a plain attack: never a heal, a ward or a spell that holds someone. */
export function breakable(w: World, c: Entity): boolean {
  if (!c.cast) return true;
  const aim = w.get(c.cast.target);
  if (!aim || !w.hostile(c, aim)) return false;
  return !(ABILITIES[c.cast.ab].effects ?? []).some((f) => f.type === 'mez' || f.type === 'stun' || f.type === 'root' || f.type === 'silence' || f.type === 'snare');
}

/** The first skill of the kind a companion could use on `t` now (hands free), or the reason they can't. */
function skillFor(w: World, c: Entity, kind: AskKind, t: Entity, first?: string): { ab?: string; why?: string; knows: boolean } {
  let why: string | undefined, rank = Infinity, knows = false;
  const note = (r: number, text: string) => { if (r >= 0 && r < rank) { rank = r; why = text; } };
  const order = first ? [first, ...ASK_SKILLS[kind].filter((a) => a !== first)] : ASK_SKILLS[kind];
  for (const ab of order) {
    if (!c.abilities.includes(ab)) continue;
    knows = true;
    // (what it wouldn't help with first: a ward already worn says more than the ward's cooldown)
    const no = noHelp(w, c, kind, ab, t);
    if (no) { note(...no); continue; }
    const block = w.useBlock(c, ab, aimOf(c, ab, t), { queue: true });
    if (block) { note(BLOCK_RANK[block.kind] ?? 7, theirReason(w, c, ab, t, block.kind, block.text)); continue; }
    return { ab, knows };
  }
  return { why, knows };
}

/** Does one ranking come first? Compared item by item, lower first. */
function before(x: number[], y: number[]) {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}

/** True when a companion's spell under way is already the help asked for, on the one it is for. */
function serving(c: Entity, kind: AskKind, target: Entity) {
  return !!c.cast && c.cast.target === target.id && ASK_SKILLS[kind].includes(c.cast.ab);
}

/** True while a companion is on its way to a heaving grave or standing on it: holding it shut comes first. */
function onGrave(w: World, c: Entity) {
  return c.ai.grave != null && w.hazards.some((h) => h.id === c.ai.grave && h.stage === 'warning');
}

/** How soon a companion could start: 0 hands free, 1 breaking off an attack, 2 finishing a heal or a hold first. */
function busy(w: World, c: Entity) {
  return !c.cast ? 0 : breakable(w, c) ? 1 : 2;
}

/**
 * Who would answer a request now, and with what. The one who can start soonest is chosen: free hands
 * before an attack to break off, before a heal or a hold to finish (only if it ends within the wait);
 * then an instant before a spell, then the nearest.
 */
export function askPlan(w: World, kind: AskKind): AskPlan {
  const { target, why } = askTarget(w, kind);
  if (!target || why) return { kind, target, why };
  const company = w.companions().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  if (!company.length) return { kind, target, why: 'You have no companions.' };
  const reasons: string[] = [];
  let best: { c: Entity; ab: string; rank: number[] } | undefined;
  let anyKnows = false;
  for (const c of company) {
    // someone with no skill for it has nothing to say about it
    if (!ASK_SKILLS[kind].some((ab) => c.abilities.includes(ab))) continue;
    anyKnows = true;
    if (c.dead) { reasons.push(`${c.name} is down.`); continue; }
    if (w.asks.some((a) => a.by === c.id)) { reasons.push(`${c.name} is answering another call.`); continue; }
    if (w.controlled(c)) { reasons.push(`${c.name} is ${w.stunned(c) ? 'stunned' : 'mesmerized'}.`); continue; }
    // already casting this very help on them: that cast is the answer, and no one starts sooner
    if (serving(c, kind, target)) {
      const rank = [-1, 0, dist(c, target), c.id];
      if (!best || before(rank, best.rank)) best = { c, ab: c.cast!.ab, rank };
      continue;
    }
    if (onGrave(w, c)) { reasons.push(`${c.name} is holding a grave shut.`); continue; }
    const s = skillFor(w, c, kind, target);
    if (!s.ab) { if (s.why) reasons.push(s.why); continue; }
    const wait = busy(w, c);
    if (wait === 2 && c.cast!.end - w.t > ASK_WAIT) { reasons.push(`${c.name} is busy casting ${ABILITIES[c.cast!.ab].name}.`); continue; }
    const rank = [wait, ABILITIES[s.ab].kind === 'instant' ? 0 : 1, dist(c, target), c.id];
    if (!best || before(rank, best.rank)) best = { c, ab: s.ab, rank };
  }
  if (best) return { kind, target, helper: best.c, ab: best.ab };
  const verb = kind === 'heal' ? 'heal' : kind === 'interrupt' ? 'interrupt' : 'protect anyone';
  return { kind, target, why: (anyKnows && reasons[0]) || `No one in your company can ${verb}.` };
}

/** What the helper means to do, for the line that says they heard. */
function promise(w: World, a: Ask, c: Entity, t: Entity) {
  const skill = ABILITIES[a.ab].name;
  if (a.kind === 'heal') return `${c.name} will heal ${who(w, t)} with ${skill}.`;
  if (a.kind === 'interrupt') return `${c.name} will interrupt ${nm(t)} with ${skill}.`;
  if (a.ab === 'taunt') return `${c.name} will draw them off ${who(w, t)} with ${skill}.`;
  return `${c.name} will shield ${who(w, t)} with ${skill}.`;
}

function tell(w: World, kind: AskKind, state: AskState, text: string) {
  w.askNews[kind] = { state, at: w.t, text };
  w.log(text, state === 'failed' || state === 'none' ? 'error' : state === 'done' ? (kind === 'interrupt' ? 'hit-out' : 'heal') : 'system');
}

/** The hero asks for help of one kind. */
export function askFor(w: World, kind: AskKind): AskPlan {
  const p = w.player;
  const pending = w.asks.find((a) => a.kind === kind);
  if (pending) {
    // asking again changes nothing: the one already on it carries on
    w.log(`${pending.name} is already on it.`, 'system');
    return { kind, target: w.get(pending.target), helper: w.get(pending.by), ab: pending.ab };
  }
  const plan = askPlan(w, kind);
  if (!p || !plan.helper || !plan.target || !plan.ab) {
    tell(w, kind, 'none', plan.why ?? 'No one can help.');
    return plan;
  }
  const a: Ask = { kind, target: plan.target.id, by: plan.helper.id, name: plan.helper.name, ab: plan.ab, at: w.t, until: w.t + ASK_WAIT };
  if (kind === 'interrupt') a.their = plan.target.cast!.start;
  w.asks.push(a);
  if (serving(plan.helper, kind, plan.target)) {
    // the spell under way answers it: it ends as that spell does
    a.cast = plan.helper.cast!.start;
    tell(w, kind, 'asked', `${plan.helper.name} is already ${kind === 'heal' ? 'healing' : kind === 'interrupt' ? 'interrupting' : 'shielding'} ${who(w, plan.target)} with ${ABILITIES[plan.ab].name}.`);
    return plan;
  }
  tell(w, kind, 'asked', promise(w, a, plan.helper, plan.target));
  return plan;
}

/** Why a request can no longer be answered, or null while it can. */
function lapsed(w: World, a: Ask): string | null {
  const c = w.get(a.by), t = w.get(a.target);
  if (!c || c.kind !== 'companion' || c.leader !== w.player?.id) return `${a.name} has left your company.`;
  if (c.dead) return `${c.name} fell before answering.`;
  if (!t || t.dead) return a.kind === 'interrupt' ? 'The caster is down: no need.' : `Too late: ${who(w, t ?? c)} ${t === w.player ? 'are' : 'is'} down.`;
  if (a.kind === 'interrupt' && a.cast == null && (!t.cast || t.cast.start !== a.their)) return `Too late: ${nm(t)} has stopped casting.`;
  return null;
}

/**
 * A companion with a request to answer answers it, if their hands are free or what they are casting
 * is only an attack to break off. True when they acted on it this moment.
 */
export function answerAsk(w: World, c: Entity): boolean {
  const a = w.asks.find((x) => x.by === c.id);
  if (!a || a.cast != null || lapsed(w, a)) return false;
  const t = w.get(a.target)!;
  const s = skillFor(w, c, a.kind, t, a.ab);
  if (!s.ab) return false;
  if (c.cast) {
    if (!breakable(w, c)) return false;
    w.interrupt(c, 'You break off to answer.');
  }
  const aim = aimOf(c, s.ab, t);
  if (w.useAbility(c, s.ab, aim.id) !== null) return false;
  a.ab = s.ab;
  if (c.cast && c.cast.ab === s.ab) {
    a.cast = c.cast.start;
    return true;
  }
  finish(w, a, a.kind !== 'interrupt' || !t.cast || t.cast.start !== a.their);
  return true;
}

/** How a request ended, said once. */
function finish(w: World, a: Ask, ok: boolean, why?: string) {
  w.asks.splice(w.asks.indexOf(a), 1);
  const c = w.get(a.by), t = w.get(a.target);
  const skill = ABILITIES[a.ab].name;
  if (!ok) { tell(w, a.kind, 'failed', why ?? `${a.name}’s ${skill} didn’t ${a.kind === 'interrupt' ? `stop ${t ? nm(t) : 'the caster'}` : 'go off'}.`); return; }
  const name = c?.name ?? a.name, them = t ? who(w, t) : 'them';
  const text = a.kind === 'heal' ? `${name} heals ${them} with ${skill}.`
    : a.kind === 'interrupt' ? `${name} interrupts ${t ? nm(t) : 'the caster'} with ${skill}.`
    : a.ab === 'taunt' ? `${name} draws them off ${them} with ${skill}.`
    : `${name} shields ${them} with ${skill}.`;
  // (a heal on the hero already has its line: "Edda heals you for 120 hit points.")
  if (a.kind === 'heal' && t === w.player) w.askNews.heal = { state: 'done', at: w.t, text };
  else tell(w, a.kind, 'done', text);
}

/** A spell started for a request has ended: it answered it, or it was broken off. */
export function askCastEnded(w: World, c: Entity, ab: string, ok: boolean) {
  const a = w.asks.find((x) => x.by === c.id && x.cast != null && x.ab === ab);
  if (a) finish(w, a, ok, ok ? undefined : `${a.name}’s ${ABILITIES[ab].name} was broken off.`);
}

/** Each tick: requests whose helper or target is gone, or that waited too long, lapse with a word why. */
export function tickAsks(w: World) {
  for (const a of w.asks.slice()) {
    const why = lapsed(w, a);
    if (why) { finish(w, a, false, why); continue; }
    const c = w.get(a.by)!;
    if (a.cast != null) {
      // a spell for it that ended without a word (the company was moved, say)
      if (!c.cast || c.cast.start !== a.cast) finish(w, a, false);
      continue;
    }
    if (w.t >= a.until) {
      const t = w.get(a.target)!;
      const s = skillFor(w, c, a.kind, t, a.ab);
      finish(w, a, false, `${c.name} couldn’t answer in time${s.why ? `: ${s.why.charAt(0).toLowerCase()}${s.why.slice(1)}` : '.'}`);
    }
  }
}
