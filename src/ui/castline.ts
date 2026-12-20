import { ABILITIES } from '../game/data';
import type { Cast, Kind } from '../game/types';

/** Enough of an entity to name the recipient of a companion's cast. */
export interface CastSubject {
  id: number;
  name: string;
  kind: Kind;
  named?: boolean;
}

export interface CompanionCastLine {
  /** "Mend → You", or just the ability when the target must stay unnamed. */
  label: string;
  /** 0–1 while a spell or shot is timing. Null for an instant, which has no bar. */
  progress: number | null;
  heal: boolean;
}

/**
 * What a hired companion's frame says about the cast they are in.
 * A hidden hostile is passed with `visible` false so their name stays off the line.
 */
export function companionCastLine(
  caster: { id: number },
  cast: Cast,
  now: number,
  playerId: number,
  target: CastSubject | undefined,
  visible: boolean,
): CompanionCastLine {
  const ab = ABILITIES[cast.ab];
  const ability = ab?.name ?? cast.ab;
  const span = cast.end - cast.start;
  const progress = ab?.cast && ab.cast > 0 && span > 0
    ? Math.min(1, Math.max(0, (now - cast.start) / span))
    : null;
  const who = target && visible ? recipientName(caster, target, playerId) : null;
  return { label: who ? `${ability} → ${who}` : ability, progress, heal: !!ab?.heal };
}

export interface TargetCastReadout {
  /** Ability name, with a leading capital so a monster spell still reads as a label. */
  name: string;
  /** A spell and a drawn bow are marked differently on the target frame. */
  kind: 'spell' | 'shot';
  /** 0–1 from the cast’s start and end. */
  progress: number;
  /** Seconds until it lands, from the same start and end; never below zero. */
  left: number;
}

/**
 * The cast to draw under a hostile target’s health.
 * Instants and styles have no bar. The caller hides this when the hero cannot see the target.
 */
export function targetCastReadout(cast: Cast, now: number): TargetCastReadout | null {
  const ab = ABILITIES[cast.ab];
  if (!ab || (ab.kind !== 'spell' && ab.kind !== 'shot') || !ab.cast || ab.cast <= 0) return null;
  const span = cast.end - cast.start;
  if (span <= 0) return null;
  const raw = ab.name;
  return {
    name: raw.length ? raw[0].toUpperCase() + raw.slice(1) : raw,
    kind: ab.kind,
    progress: Math.min(1, Math.max(0, (now - cast.start) / span)),
    left: Math.max(0, cast.end - now),
  };
}

/** How the target frame draws an enemy's cast: the compact bar, a larger one, or a larger one in high contrast. */
export type CastBarStyle = 'standard' | 'large' | 'contrast';

/** The words on an enemy's cast bar: a larger bar says which of the two it is, and time left is in tenths. */
export function castBarText(info: TargetCastReadout, style: CastBarStyle, time: boolean) {
  return {
    label: style === 'standard' ? info.name : `${info.kind === 'shot' ? 'Shot' : 'Spell'}: ${info.name}`,
    left: time ? info.left.toFixed(1) : '',
  };
}

function recipientName(caster: { id: number }, target: CastSubject, playerId: number): string {
  if (target.id === playerId) return 'You';
  if (target.id === caster.id) return 'Self';
  if (target.kind === 'mob' && !target.named) return target.name.length ? target.name[0].toUpperCase() + target.name.slice(1) : target.name;
  if (target.kind === 'door') return `Gate of ${target.name}`;
  return target.name;
}

/** Where an incoming heal sits on a health bar, in percent of its width: just after current health, never past the end. */
export function incomingSegment(hp: number, maxHp: number, incoming: number): { left: number; width: number } | null {
  if (maxHp <= 0 || incoming <= 0) return null;
  const left = Math.min(100, Math.max(0, (hp / maxHp) * 100));
  const width = Math.min(100 - left, (incoming / maxHp) * 100);
  return width > 0 ? { left, width } : null;
}
