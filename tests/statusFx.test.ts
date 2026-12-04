import { describe, expect, it } from 'vitest';
import type { Effect } from '../src/game/types';
import { ABILITIES } from '../src/game/data';
import { STATUS, StatusFx, planStatus, statusLook, type StatusBody } from '../src/render/statusFx';

const fx = (type: Effect['type'], ab?: string, over: Partial<Effect> = {}): Effect => ({ type, name: type, start: 0, until: 100, value: 50, src: 1, ...(ab ? { ab } : {}), ...over });
const body = (id: number, x: number, effects: Effect[]): StatusBody => ({ id, x, y: 0, z: 0, radius: 0.5, height: 1.8, effects });

describe('status marks', () => {
  it('maps each effect to its mark and ignores the rest', () => {
    expect(statusLook(fx('absorb', 'arcane_shield'))?.kind).toBe('ward');
    expect(statusLook(fx('stun', 'shield_bash'))?.kind).toBe('stun');
    expect(statusLook(fx('dot', 'immolate'))?.kind).toBe('dot');
    expect(statusLook(fx('snare', 'frost_lance'))?.kind).toBe('snare');
    for (const type of ['buff', 'hot', 'root', 'mez', 'silence', 'taunt'] as const) expect(statusLook(fx(type))).toBeNull();
  });

  it('tells a burn from a bleed and frost from mud', () => {
    const burn = statusLook(fx('dot', 'immolate'))!, bleed = statusLook(fx('dot', 'rend'))!, poison = statusLook(fx('dot', 'deadly_poison'))!;
    expect(burn.falls).toBe(false);
    expect(bleed.falls).toBe(true);
    expect(poison.falls).toBe(true);
    expect(new Set([burn.color, bleed.color, poison.color]).size).toBe(3);
    expect(statusLook(fx('snare', 'frost_lance'))!.color).not.toBe(statusLook(fx('snare', 'hamstring'))!.color);
    // a ward takes its school's colour
    expect(statusLook(fx('absorb', 'arcane_shield'))!.color).not.toBe(statusLook(fx('absorb', 'shield_of_faith'))!.color);
  });

  it('falls back to white when nobody knows which spell it was', () => {
    for (const type of ['absorb', 'dot', 'snare'] as const) expect(statusLook(fx(type))!.color).toBe('#ffffff');
  });

  it('gives every marking ability in the game a look', () => {
    for (const ab of Object.values(ABILITIES)) {
      for (const type of ['absorb', 'stun', 'dot', 'snare'] as const) {
        const look = statusLook(fx(type, ab.id))!;
        expect(look.color, `${ab.id} ${type}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(look.glow).toBeGreaterThanOrEqual(0);
        expect(look.glow).toBeLessThanOrEqual(1);
      }
    }
  });

  it('picks the nearest first and never more than the cap', () => {
    const bodies = Array.from({ length: 40 }, (_, i) => body(i + 1, 40 - i, [fx('stun')]));
    const plan = planStatus(bodies, 0, 0, 10, 5);
    expect(plan).toHaveLength(5);
    expect(plan.map(m => m.id)).toEqual([40, 39, 38, 37, 36]);
    expect(planStatus(bodies, 0, 0, 10).length).toBeLessThanOrEqual(STATUS.max);
  });

  it('skips bodies with nothing to show and those too far off', () => {
    const plan = planStatus([body(1, 2, [fx('buff')]), body(2, 3, []), body(3, STATUS.reach + 5, [fx('stun')]), body(4, 4, [fx('snare', 'hamstring')])], 0, 0, 10);
    expect(plan.map(m => m.id)).toEqual([4]);
  });

  it('draws one mark of each kind for a body that carries several', () => {
    const plan = planStatus([body(1, 2, [fx('dot', 'immolate'), fx('dot', 'rend'), fx('absorb', 'arcane_shield'), fx('stun'), fx('snare')])], 0, 0, 10);
    expect(plan.map(m => m.kind).sort()).toEqual(['dot', 'snare', 'stun', 'ward']);
    // the first of a kind wins
    expect(plan.find(m => m.kind === 'dot')!.falls).toBe(false);
  });

  it('fades in at the start and out at the end', () => {
    const at = (now: number) => planStatus([body(1, 2, [fx('stun', undefined, { start: 10, until: 20 })])], 0, 0, now)[0].fade;
    expect(at(10)).toBe(0);
    expect(at(15)).toBe(1);
    expect(at(20)).toBe(0);
    expect(at(10 + STATUS.fadeIn / 2)).toBeCloseTo(0.5);
  });

  it('costs three draws however many are marked, and flashes a ward that soaks a blow', () => {
    const fxs = new StatusFx();
    expect(fxs.draws).toBeLessThanOrEqual(4);
    const crowd = Array.from({ length: 30 }, (_, i) => body(i + 1, i, [fx('absorb', 'arcane_shield'), fx('stun'), fx('dot', 'immolate'), fx('snare', 'frost_lance')]));
    const counts = fxs.update(planStatus(crowd, 0, 0, 10), 0.016);
    expect(counts).toEqual({ balls: STATUS.max, rings: STATUS.max, motes: STATUS.max * 14 });
    expect(fxs.group.children.length).toBe(3);

    const one = (value: number) => planStatus([body(1, 1, [fx('absorb', 'arcane_shield', { value })])], 0, 0, 10);
    const lit = () => ((fxs.group.children[1] as any).geometry.getAttribute('lit').array as Float32Array)[1];
    fxs.update(one(50), 0.016);
    expect(lit()).toBe(0);
    fxs.update(one(30), 0.016);
    expect(lit()).toBe(1);
    fxs.update(one(30), STATUS.flash * 2);
    expect(lit()).toBe(0);
    // nothing marked: nothing drawn
    expect(fxs.update([], 0.016)).toEqual({ balls: 0, rings: 0, motes: 0 });
    expect(fxs.group.children.every(c => !c.visible)).toBe(true);
    fxs.dispose();
  });
});
