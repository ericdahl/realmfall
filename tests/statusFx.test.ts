import { describe, expect, it } from 'vitest';
import type { Effect } from '../src/game/types';
import { ABILITIES } from '../src/game/data';
import { STATUS, StatusFx, planStatus, statusLook, type StatusBody } from '../src/render/statusFx';

const fx = (type: Effect['type'], ab?: string, over: Partial<Effect> = {}): Effect => ({ type, name: type, start: 0, until: 100, value: 50, src: 1, ...(ab ? { ab } : {}), ...over });
const body = (id: number, x: number, effects: Effect[]): StatusBody => ({ id, x, y: 0, z: 0, radius: 0.5, height: 1.8, effects });

describe('status marks', () => {
  it('maps each effect to its mark and ignores the rest', () => {
    expect(statusLook(fx('absorb', 'arcane_shield'))?.kind).toBe('ward');
    expect(statusLook(fx('buff', 'song_of_the_hearth', { stat: 'hearth' }))).toBeNull();
    expect(statusLook(fx('absorb', 'song_of_the_hearth'))).toMatchObject({ kind: 'ward', color: '#ffc36c' });
    expect(statusLook(fx('stun', 'shield_bash'))?.kind).toBe('stun');
    expect(statusLook(fx('dot', 'immolate'))?.kind).toBe('dot');
    expect(statusLook(fx('snare', 'frost_lance'))?.kind).toBe('snare');
    expect(statusLook(fx('root', 'frost_nova'))?.kind).toBe('root');
    expect(statusLook(fx('silence', 'kick'))?.kind).toBe('silence');
    for (const type of ['buff', 'hot', 'mez', 'taunt'] as const) expect(statusLook(fx(type))).toBeNull();
  });

  it("shows a fighter's own rage and any quickening, but not a crowd's blessing or a travel song", () => {
    const buff = (ab: string | undefined, stat: Effect['stat'], over: Partial<Effect> = {}) => statusLook(fx('buff', ab, { stat, value: 0.2, ...over }))?.kind ?? null;
    expect(buff('berserk', 'dmg')).toBe('rage');
    expect(buff('arcane_surge', 'dmg')).toBe('rage');
    // a buff cast on oneself or one's allies carries only its name
    expect(buff(undefined, 'dmg', { name: 'Berserk' })).toBe('rage');
    expect(buff(undefined, 'dmg', { name: 'Blessing of Arms' })).toBeNull();
    expect(buff(undefined, 'dmg', { name: 'War Cry' })).toBeNull();
    expect(buff(undefined, 'dmg')).toBeNull();
    expect(buff('blessing', 'dmg')).toBeNull();
    expect(buff('war_cry', 'dmg')).toBeNull();
    expect(buff('song_of_iron', 'dmg')).toBeNull();
    expect(buff('haste', 'haste')).toBe('haste');
    expect(buff('fleet_foot', 'speed')).toBe('haste');
    expect(buff('frenzy', 'haste')).toBe('haste');
    expect(buff(undefined, 'speed', { travel: true })).toBeNull();
    // a slowing poison is no haste
    expect(buff('numbing_poison', 'haste', { value: -0.25 })).toBeNull();
    expect(buff(undefined, 'armor')).toBeNull();
  });

  it('pins a root in the colour of what holds it, and leaves Entangle to its vines', () => {
    const frost = statusLook(fx('root', 'frost_nova'))!, rune = statusLook(fx('root', 'binding_rune'))!, arrow = statusLook(fx('root', 'pinning_shot'))!;
    expect(new Set([frost.color, rune.color, arrow.color]).size).toBe(3);
    expect(statusLook(fx('root', 'entangle'))).toBeNull();
    expect(statusLook(fx('root'))!.color).toBe('#ffffff');
  });

  it('shows haste only on the move', () => {
    const hasted = [fx('buff', 'haste', { stat: 'haste', value: 0.15 })];
    const still = planStatus([{ ...body(1, 2, hasted), moving: false }], 0, 0, 10);
    const running = planStatus([{ ...body(1, 2, hasted), moving: true, facing: 1 }], 0, 0, 10);
    expect(still).toHaveLength(0);
    expect(running.map(m => [m.kind, m.facing])).toEqual([['haste', 1]]);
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
      for (const type of ['absorb', 'stun', 'dot', 'snare', 'root', 'silence'] as const) {
        if (type === 'root' && ab.id === 'entangle') continue;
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
    const plan = planStatus([body(1, 2, [fx('dot', 'immolate'), fx('dot', 'rend'), fx('stun'), fx('snare')])], 0, 0, 10);
    expect(plan.map(m => m.kind).sort()).toEqual(['dot', 'snare', 'stun']);
    // the first of a kind wins
    expect(plan.find(m => m.kind === 'dot')!.falls).toBe(false);
  });

  it('shows at most three marks on one body, the most telling first', () => {
    const all = [fx('dot', 'immolate'), fx('buff', 'haste', { stat: 'haste', value: 0.15 }), fx('snare'), fx('absorb', 'arcane_shield'),
      fx('buff', 'berserk', { stat: 'dmg', value: 0.3 }), fx('stun'), fx('silence'), fx('root', 'frost_nova')];
    const kinds = (effects: Effect[]) => planStatus([{ ...body(1, 2, effects), moving: true }], 0, 0, 10).map(m => m.kind);
    expect(STATUS.most).toBe(3);
    expect(kinds(all)).toEqual(['root', 'silence', 'stun']);
    expect(kinds(all.slice(0, 5))).toEqual(['rage', 'ward', 'snare']);
    expect(kinds(all.slice(0, 2))).toEqual(['dot', 'haste']);
    // a crowd under everything still costs no more than the cap
    const crowd = Array.from({ length: 40 }, (_, i) => ({ ...body(i + 1, i, all), moving: true }));
    const plan = planStatus(crowd, 0, 0, 10);
    expect(new Set(plan.map(m => m.id)).size).toBe(STATUS.max);
    expect(plan.length).toBe(STATUS.max * STATUS.most);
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
    // stun, ward and snare: the burn is the fourth and waits
    expect(counts).toEqual({ balls: STATUS.max, rings: STATUS.max, motes: STATUS.max * 6 });
    expect(fxs.group.children.length).toBe(3);
    // the new marks share those three draws, and every body's marks fit
    const busy = (effects: Effect[]) => fxs.update(planStatus(Array.from({ length: 30 }, (_, i) => ({ ...body(i + 1, i, effects), moving: true, facing: 0 })), 0, 0, 10), 0.016);
    expect(busy([fx('root', 'frost_nova'), fx('buff', 'berserk', { stat: 'dmg', value: 0.3 }), fx('absorb', 'arcane_shield')]))
      .toEqual({ balls: STATUS.max * 2, rings: STATUS.max, motes: 0 });
    expect(busy([fx('stun'), fx('dot', 'immolate'), fx('buff', 'haste', { stat: 'haste', value: 0.15 })]))
      .toEqual({ balls: 0, rings: 0, motes: STATUS.max * 29 });
    expect(busy([fx('silence'), fx('root', 'binding_rune'), fx('snare')]))
      .toEqual({ balls: 0, rings: STATUS.max * 2, motes: STATUS.max * 8 });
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
