import { describe, expect, it } from 'vitest';
import type { Cast } from '../src/game/types';
import { castBarText, companionCastLine, targetCastReadout, type CastSubject } from '../src/ui/castline';

const caster = { id: 2 };
const player: CastSubject = { id: 1, name: 'Tester', kind: 'player' };
const ally: CastSubject = { id: 3, name: 'Bram', kind: 'companion' };
const wolf: CastSubject = { id: 4, name: 'grey wolf', kind: 'mob' };
const named: CastSubject = { id: 5, name: 'Old Greyjaw', kind: 'mob', named: true };

function cast(ab: string, target: number, start = 10, end = 12.5): Cast {
  return { ab, start, end, target, focus: false };
}

describe('companion cast line', () => {
  it('names the player as You and fills in over a mend', () => {
    const atStart = companionCastLine(caster, cast('mend', player.id), 10, player.id, player, true);
    expect(atStart).toMatchObject({ label: 'Mend → You', progress: 0, heal: true });
    const mid = companionCastLine(caster, cast('mend', player.id), 11.25, player.id, player, true);
    expect(mid.progress).toBeCloseTo(0.5);
    const done = companionCastLine(caster, cast('mend', player.id), 20, player.id, player, true);
    expect(done.progress).toBe(1);
  });

  it('names another companion, and Self when the healer is the recipient', () => {
    expect(companionCastLine(caster, cast('mend', ally.id), 10, player.id, ally, true).label).toBe('Mend → Bram');
    expect(companionCastLine(caster, cast('mend', caster.id), 10, player.id, { id: caster.id, name: 'Sera', kind: 'companion' }, true).label).toBe('Mend → Self');
  });

  it('shows a hostile spell or shot with its target, and only a timed cast has progress', () => {
    const bolt = companionCastLine(caster, cast('fire_bolt', wolf.id, 0, 2.5), 1, player.id, wolf, true);
    expect(bolt.label).toBe('Fire Bolt → Grey wolf');
    expect(bolt.heal).toBe(false);
    expect(bolt.progress).toBeCloseTo(0.4);
    expect(companionCastLine(caster, cast('fire_bolt', named.id), 10, player.id, named, true).label).toBe('Fire Bolt → Old Greyjaw');
    const shot = companionCastLine(caster, cast('aimed_shot', wolf.id, 0, 2.6), 1.3, player.id, wolf, true);
    expect(shot.label).toBe('Aimed Shot → Grey wolf');
    expect(shot.progress).toBeCloseTo(0.5);
    // An instant never times a bar, even if a cast record is handed in.
    const instant = companionCastLine(caster, cast('renew', ally.id, 5, 5), 5, player.id, ally, true);
    expect(instant.label).toBe('Renew → Bram');
    expect(instant.progress).toBeNull();
  });

  it('leaves a hidden hostile unnamed, and drops a missing target', () => {
    const hidden = companionCastLine(caster, cast('fire_bolt', wolf.id), 11, player.id, wolf, false);
    expect(hidden.label).toBe('Fire Bolt');
    expect(hidden.label).not.toContain('wolf');
    expect(hidden.label).not.toContain('grey');
    const gone = companionCastLine(caster, cast('smite', 99), 11, player.id, undefined, false);
    expect(gone.label).toBe('Smite');
    expect(companionCastLine(caster, cast('smite', wolf.id), 11, player.id, undefined, true).label).toBe('Smite');
  });

  it('does not move the bar backwards when the clock is before the cast', () => {
    expect(companionCastLine(caster, cast('mend', player.id, 10, 12.5), 9, player.id, player, true).progress).toBe(0);
  });
});

describe('target cast readout', () => {
  it('names a grave caller’s Dark Mending and how far along it is, including mid-cast', () => {
    const mid = targetCastReadout(cast('dark_mend', 9, 0, 2.5), 1);
    expect(mid).toMatchObject({ name: 'Dark mending', kind: 'spell', progress: 0.4 });
    expect(targetCastReadout(cast('dark_mend', 9, 0, 2.5), 0)?.progress).toBe(0);
    expect(targetCastReadout(cast('dark_mend', 9, 0, 2.5), 9)?.progress).toBe(1);
  });

  it('marks a bow draw as a shot and gives an instant no bar', () => {
    const shot = targetCastReadout(cast('aimed_shot', 4, 0, 2.6), 1.3);
    expect(shot).toMatchObject({ name: 'Aimed Shot', kind: 'shot' });
    expect(shot?.progress).toBeCloseTo(0.5);
    expect(targetCastReadout(cast('rush', 4, 0, 1), 0.5)).toBeNull();
    expect(targetCastReadout(cast('mend', 4, 5, 5), 5)).toBeNull();
  });

  it('counts down from the same start and end as the bar, never below nothing', () => {
    expect(targetCastReadout(cast('dark_mend', 9, 0, 2.5), 0)?.left).toBe(2.5);
    expect(targetCastReadout(cast('dark_mend', 9, 0, 2.5), 1)?.left).toBeCloseTo(1.5);
    expect(targetCastReadout(cast('dark_mend', 9, 0, 2.5), 9)?.left).toBe(0);
    // the fill and the count agree: what is gone and what is left make the whole cast
    for (const t of [0, 0.4, 1.7, 2.5]) {
      const r = targetCastReadout(cast('aimed_shot', 4, 0, 2.6), t)!;
      expect(r.progress * 2.6 + r.left).toBeCloseTo(2.6);
    }
  });
});

describe('cast bar words', () => {
  const spell = targetCastReadout(cast('dark_mend', 9, 0, 2.5), 1.04)!;
  const shot = targetCastReadout(cast('aimed_shot', 4, 0, 2.6), 0.5)!;

  it('the standard bar keeps its name alone, and a larger one says spell or shot', () => {
    expect(castBarText(spell, 'standard', false)).toEqual({ label: 'Dark mending', left: '' });
    expect(castBarText(spell, 'large', false).label).toBe('Spell: Dark mending');
    expect(castBarText(shot, 'contrast', false).label).toBe('Shot: Aimed Shot');
  });

  it('time left is in tenths, on any layout, and only when asked for', () => {
    expect(castBarText(spell, 'standard', true).left).toBe('1.5');
    expect(castBarText(shot, 'large', true).left).toBe('2.1');
    expect(castBarText(shot, 'contrast', false).left).toBe('');
  });
});
