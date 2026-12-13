import { afterEach, expect, it, vi } from 'vitest';
import type { Entity, GameEvent } from '../src/game/types';
import { World } from '../src/game/world';
import { contactTime, MeleeContacts } from '../src/render/contact';
import { sfx } from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';

const target = (id = 3) => ({ id, dead: false } as Entity);
const hit = (src = 1, id = 3): Extract<GameEvent, { type: 'dmg' }> =>
  ({ type: 'dmg', src, id, result: 'hit', amount: 20, crit: false, school: 'melee' });

afterEach(() => { vi.restoreAllMocks(); });

it('uses the actual clip and advances contact with the pose at different frame rates', () => {
  expect(contactTime('Unknown')).toBeUndefined();
  expect(contactTime('Shoot')).toBeUndefined();
  for (const [clip, frame] of Object.entries({ Swing: 9, Thrust: 8, Sweep: 9.5, DiagonalCut: 8.5, OverheadChop: 18 })) {
    for (const fps of [30, 60, 144]) {
      const queue = new MeleeContacts(), ev = hit(), land = vi.fn(), sound = vi.fn();
      queue.start(ev.src, target(), contactTime(clip)!);
      expect(queue.match(ev)).toBe(true);
      queue.onContact(ev, sound);
      const ticks = Math.ceil((frame - 1) / 24 * fps);
      for (let i = 1; i < ticks; i++) queue.update(1 / fps, land);
      expect(land).not.toHaveBeenCalled();
      expect(sound).not.toHaveBeenCalled();
      queue.update(1 / fps, land);
      expect(land).toHaveBeenCalledWith(ev);
      expect(sound).toHaveBeenCalledOnce();
      queue.update(2, land);
      expect(land).toHaveBeenCalledOnce();
      expect(sound).toHaveBeenCalledOnce();
    }
  }
});

it('pairs each attacker with its original target and counts time already spent winding up', () => {
  const queue = new MeleeContacts(), land = vi.fn();
  const a = hit(), b = hit(2);
  const victim = target();
  queue.start(a.src, victim, 0.7);
  queue.update(0.2, land);
  queue.start(b.src, victim, 0.3);
  expect(queue.match(hit(1, 99))).toBe(false);
  expect(queue.match({ ...a, school: 'bleed' })).toBe(false);
  expect(queue.match(a)).toBe(true);
  expect(queue.onContact(a, vi.fn())).toBeCloseTo(0.5);
  expect(queue.match(b)).toBe(true);
  queue.update(0.31, land);
  expect(land.mock.calls).toEqual([[b]]);
  queue.update(1, land);
  expect(land.mock.calls).toEqual([[b], [a]]);
});

it('leaves avoidance, spells, arrows, ticks and unpaired hits on their own paths', () => {
  const queue = new MeleeContacts(), land = vi.fn();
  expect(queue.match(hit())).toBe(false);
  for (const result of ['block', 'parry', 'miss', 'evade', 'resist'] as const) {
    queue.start(1, target(), 0.3);
    expect(queue.match({ ...hit(), result, amount: 0 })).toBe(false);
    expect(queue.match(hit())).toBe(false);
  }
  queue.start(1, target(), 0.3);
  for (const school of ['fire', 'energy', 'bleed', 'arrow']) expect(queue.match({ ...hit(), school })).toBe(false);
  queue.update(1, land);
  expect(land).not.toHaveBeenCalled();
});

it('drops stale sounds and effects together on removal, replacement, death or reset', () => {
  for (const reason of ['attacker', 'target', 'restart', 'death', 'reset']) {
    const queue = new MeleeContacts(), land = vi.fn(), sound = vi.fn();
    const victim = target(), ev = hit();
    queue.start(1, victim, 0.3);
    queue.match(ev);
    queue.onContact(ev, sound);
    if (reason === 'attacker') queue.drop(1);
    if (reason === 'target') queue.drop(3);
    if (reason === 'restart') queue.start(1, target(4), 0.4);
    if (reason === 'death') victim.dead = true;
    if (reason === 'reset') queue.clear();
    queue.update(1, land);
    expect(land).not.toHaveBeenCalled();
    expect(sound).not.toHaveBeenCalled();
  }
});

it('plays the styled wind-up immediately and one critical contact even for a killing blow', () => {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
  const t = w.add(w.makeCombatant('soldier', 'huskarl', 2, 1, p.x + 1, p.z, 'Guard'));
  const ev = hit(p.id, t.id);
  ev.crit = true;
  t.dead = true;
  const queue = new MeleeContacts(), land = vi.fn();
  const windup = vi.spyOn(sfx, 'meleeWindup').mockImplementation(() => {});
  const contact = vi.spyOn(sfx, 'contact').mockImplementation(() => {});
  const fallback = vi.spyOn(sfx, 'hit').mockImplementation(() => {});
  const events: GameEvent[] = [{ type: 'swing', id: p.id, target: t.id, style: 'slash' }, ev];
  queue.start(p.id, t, 0.33);
  queue.match(ev);
  playEvents(w, events, queue);
  expect(windup).toHaveBeenCalledOnce();
  expect(fallback).not.toHaveBeenCalled();
  expect(contact).not.toHaveBeenCalled();
  queue.update(0.4, land);
  queue.update(1, land);
  expect(land).toHaveBeenCalledOnce();
  expect(contact).toHaveBeenCalledOnce();
  expect(contact.mock.calls[0][0]).toMatchObject({ style: true, crit: true });
  playEvents(w, events, queue);
  expect(fallback).toHaveBeenCalledOnce();
});
