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
      expect(land).toHaveBeenCalledWith(ev, false);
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
  expect(land.mock.calls).toEqual([[b, false]]);
  queue.update(1, land);
  expect(land.mock.calls).toEqual([[b, false], [a, false]]);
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
  expect(contact.mock.calls[0][0]).toMatchObject({ style: true, crit: true, material: 'plate' });
  expect(contact.mock.calls[0][1]?.combat).toBe('critical');
  playEvents(w, events, queue);
  expect(fallback).toHaveBeenCalledOnce();
});

it('keeps the target material on one hit per nearby attacker, with a neutral fallback after despawn', () => {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
  const a = w.add(w.makeCombatant('soldier', 'huskarl', 2, 1, p.x + 1, p.z, 'Attacker'));
  const b = w.add(w.makeCombatant('soldier', 'warden', 0, 1, p.x + 2, p.z, 'Attacker'));
  const t = w.add(w.makeCombatant('soldier', 'bard', 1, 1, p.x, p.z + 4, 'Target'));
  const sound = vi.spyOn(sfx, 'hit').mockImplementation(() => {});
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 2000);
  playEvents(w, [hit(a.id, t.id), hit(a.id, t.id), hit(b.id, t.id), hit(p.id, -1)]);
  expect(sound.mock.calls.map(([blow]) => blow?.material)).toEqual(['leather', 'leather', undefined]);
  expect(sound.mock.calls[0][1]).toMatchObject({ minor: true, pan: 0.35 });
  expect(sound.mock.calls[1][1]).toEqual(sound.mock.calls[0][1]);
});

it.each([
  ['miss', 'miss'], ['parry', 'parry'], ['evade', 'evade'], ['block', 'block'], ['resist', 'resist'],
  ['arrow', 'arrowHit'], ['fire', 'impact'], ['bleed', 'dot'], ['door', 'door'], ['ram', 'ram'], ['slam', 'monster'],
] as const)(
  'keeps %s on its own sound path', (path, cue) => {
    const w = new World(7, { populate: false, headless: true });
    const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
    const a = w.add(w.makeCombatant('soldier', 'warden', 0, 1, p.x + 1, p.z, 'Attacker'));
    const hitSound = vi.spyOn(sfx, 'hit').mockImplementation(() => {});
    const ev = hit(a.id, p.id);
    const events: GameEvent[] = [];
    switch (path) {
      case 'fire': case 'arrow': case 'bleed': ev.school = path; break;
      case 'door': p.kind = 'door'; break;
      case 'ram': a.kind = 'engine'; break;
      case 'slam':
        a.kind = 'mob';
        events.push({ type: 'swing', id: a.id, target: p.id, style: path });
        break;
      default: ev.result = path; ev.amount = 0;
    }
    const special = vi.spyOn(sfx, cue);
    playEvents(w, [...events, ev]);
    expect(hitSound).not.toHaveBeenCalled();
    expect(special).toHaveBeenCalledOnce();
    expect(special.mock.calls[0][0]).not.toHaveProperty('material');
  },
);

it('a chain’s last link lands with its flourish at contact; defended, it never lands as one', () => {
  const queue = new MeleeContacts(), land = vi.fn();
  const ev = hit();
  queue.start(ev.src, target(), 0.3, true);
  expect(queue.match(ev)).toBe(true);
  queue.update(0.2, land);
  expect(land).not.toHaveBeenCalled();
  queue.update(0.2, land);
  expect(land).toHaveBeenCalledWith(ev, true);
  // parried: nothing waits for contact, so no flourish
  const parried = vi.fn();
  queue.start(ev.src, target(), 0.3, true);
  expect(queue.match({ ...ev, result: 'parry', amount: 0 })).toBe(false);
  queue.update(1, parried);
  expect(parried).not.toHaveBeenCalled();
  // an ordinary swing after it carries no flourish
  queue.start(ev.src, target(), 0.3);
  queue.match(ev);
  queue.update(1, parried);
  expect(parried).toHaveBeenCalledWith(ev, false);
});
