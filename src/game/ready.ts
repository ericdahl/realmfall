import { ABILITIES, REACTIVE_WINDOW, TIMED_GUARD, type AbilityDef } from './data';
import { angDiff, angleTo, dist, type UseBlock, type UseBlockKind, type UseProbe, type World } from './world';
import type { Entity } from './types';

/** The reasons the hotbar marks on a slot: each is put right by moving or by waiting. */
export const MARKED: ReadonlySet<UseBlockKind> = new Set(['range', 'sight', 'resource', 'position']);

/** The target a press would use, as World.useAbility picks it: the caster for an ability that falls off them, and for a friendly one with no friend selected. */
export function pressTarget(w: World, e: Entity, abId: string): Entity | undefined {
  const ab = ABILITIES[abId];
  const target = ab?.falloff ? e : w.get(e.target);
  return ab?.target === 'ally' && (!target || !w.friendly(e, target)) ? e : target;
}

/** What the hotbar knows of the selected target, worked out once for every slot. */
export function hotbarProbe(w: World, e: Entity): UseProbe {
  const target = w.get(e.target);
  if (!target || target === e) return {};
  return { target, seen: !w.hostile(e, target) || w.canSee(e, target), inView: w.los(e, target) };
}

/**
 * Why pressing this ability now would fail, or null. The same checks as the press itself, plus a
 * style's own condition, which is otherwise only tested on the swing. A spell pressed during the
 * player's cast waits behind it, so the cast in progress is passed over. Asks without changing anything.
 */
export function slotBlock(w: World, e: Entity, abId: string, probe: UseProbe = hotbarProbe(w, e)): UseBlock | null {
  const ab = ABILITIES[abId];
  if (!ab) return null;
  const target = pressTarget(w, e, abId);
  const block = w.useBlock(e, abId, target, { ...probe, queue: e === w.player && !!e.cast && ab.kind !== 'style' });
  if (block) return block;
  if (ab.kind === 'style' && target && target !== e && w.hostile(e, target)) return w.styleBlock(e, target, ab);
  return null;
}

/** What to do about a marked reason, in a player's words, or '' for the rest. */
export function blockHint(w: World, e: Entity, abId: string, block: UseBlock): string {
  const ab = ABILITIES[abId];
  if (block.kind === 'range') {
    const target = pressTarget(w, e, abId)!;
    const reach = ab.target === 'ally' ? ab.range ?? 30 : ab.kind === 'style' ? e.weapon.ranged ? 3.6 : e.weapon.range : ab.range ?? 30;
    const gap = ab.target === 'ally' ? dist(e, target) : dist(e, target) - target.radius - e.radius;
    return `Move closer: ${Math.ceil(gap)} m away, ${ab.kind === 'style' ? 'reach' : 'range'} ${+reach.toFixed(1)} m.`;
  }
  if (block.kind === 'sight') return 'Move until you can see it.';
  if (block.kind === 'resource') return ab.costType === 'endu' ? 'Wait for your endurance to come back.' : 'Wait for your power to come back.';
  if (block.kind === 'position') return ab.req?.pos === 'behind' ? 'Move round behind it.' : 'Move round to its side or back, or wait until it turns on someone else.';
  return '';
}

/** The angle a positional style wants, as its slot shows it once it is had: behind the target, or at its side or back. */
export type AngleCue = 'behind' | 'flank';

/**
 * The chevron for a positional style (Ambush, Flank Cut and the like) whose every requirement
 * holds now: angle, hiding, shield, reach, endurance and target. Null for any other ability, and
 * for a positional style something still stops, whose reason the slot shows instead.
 */
export function angleCue(abId: string, block: UseBlock | null): AngleCue | null {
  const pos = ABILITIES[abId]?.req?.pos;
  if (!pos || block) return null;
  return pos === 'behind' ? 'behind' : 'flank';
}

/** What the chevron means, in a player's words: where the hero stands, or that the target is busy with someone else. */
export function angleText(w: World, e: Entity, abId: string, cue: AngleCue): string {
  if (cue === 'behind') return 'In position: you are behind your target.';
  const t = pressTarget(w, e, abId);
  // the same line World.styleBlock draws: a flank style lands from the front on a target fighting someone else
  const front = !!t && Math.abs(angDiff(angleTo(t, e), t.facing)) < Math.PI / 3;
  return front ? 'In position: your target is fighting someone else.' : 'In position: you are at your target’s side or back.';
}

/**
 * A style a moment has opened. A reactive one (Riposte, Shield Slam) is opened by a parry, block
 * or evade and closes by itself; the next link of a chain (Slash, then Backhand, then Executioner)
 * has no clock of its own: it waits for the hero's next swing, and that swing settles it.
 */
export type StyleWindow =
  | { kind: 'reactive'; left: number; total: number; opened: 'parry' | 'block' | 'evade' | 'guard' }
  | { kind: 'chain'; after: string; swingIn: number | null };

/** The window open for this style now, or null. Reads the same state the swing does; changes nothing. */
export function styleWindow(w: World, e: Entity, abId: string): StyleWindow | null {
  const ab = ABILITIES[abId], r = ab?.req;
  if (!r || ab.kind !== 'style') return null;
  if (r.after) {
    if (abId === 'riposte' && e.cls === 'warden') {
      const mode = w.riposteMode(e);
      if (mode === 'counter') return { kind: 'reactive', left: Math.max(0, e.timedGuard!.until - w.t), total: TIMED_GUARD.counter, opened: 'guard' };
      if (mode !== 'parry') return null;
    }
    const d = e.lastDefense;
    if (!d || d.kind !== r.after) return null;
    const left = REACTIVE_WINDOW - (w.t - d.t);
    return left >= 0 ? { kind: 'reactive', left, total: REACTIVE_WINDOW, opened: d.kind } : null;
  }
  if (r.follow) {
    if (e.lastStyle?.id !== r.follow) return null;
    // only while attacking is there a next swing to count down to
    return { kind: 'chain', after: r.follow, swingIn: e.attacking ? Math.max(0, e.swingAt - w.t) : null };
  }
  return null;
}

/** What a window means, in a player's words. */
export function windowText(ab: AbilityDef, win: StyleWindow): string {
  if (win.kind === 'reactive') {
    const what = win.opened === 'guard' ? 'Your guard held' : `You ${win.opened === 'parry' ? 'parried' : win.opened === 'block' ? 'blocked' : 'evaded'}`;
    return `${what}: ${ab.name} is open for ${win.left.toFixed(1)} s more.`;
  }
  const prev = ABILITIES[win.after].name;
  if (win.swingIn == null) return `${prev} landed: ${ab.name} is open for your next swing. Queue it before you attack again.`;
  return `${prev} landed: ${ab.name} is open for your next swing, ${win.swingIn >= 0.05 ? `in ${win.swingIn.toFixed(1)} s` : 'now'}. A plain swing ends the chain.`;
}

/** Styles another style follows: Slash, Backhand, Cleave and the like. */
const OPENERS = new Set(Object.values(ABILITIES).flatMap((a) => (a.req?.follow ? [a.req.follow] : [])));

/** The last link of a chain (Executioner, Skullsplitter, Eviscerate): it follows one style and opens none. */
export function finishesChain(abId: string | undefined): boolean {
  return !!abId && !!ABILITIES[abId]?.req?.follow && !OPENERS.has(abId);
}
