import { afterEach, expect, it, vi } from 'vitest';
import { World } from '../src/game/world';
import type { GameEvent } from '../src/game/types';
import { sfx } from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';

afterEach(() => vi.restoreAllMocks());

type Hit = Extract<GameEvent, { type: 'dmg' }>;
const hit = (src: number, id: number, overrides?: Partial<Hit>): Hit =>
  ({ type: 'dmg', src, id, school: 'melee', amount: 20, result: 'hit', crit: true, ...overrides });

function skirmish() {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
  const guard = (distance: number) => w.add(w.makeCombatant('soldier', 'huskarl', 2, 1, p.x, p.z + distance, 'Guard'));
  return { w, p, a: guard(6), b: guard(12) };
}

it('reserves the dip for positive direct critical hits from the player', () => {
  const { w, p, a } = skirmish();
  const strike = vi.spyOn(sfx, 'hit').mockImplementation(() => {});
  const miss = vi.spyOn(sfx, 'miss').mockImplementation(() => {});
  const dot = vi.spyOn(sfx, 'dot').mockImplementation(() => {});
  for (const ev of [
    hit(p.id, a.id), hit(p.id, a.id, { amount: 0 }), hit(p.id, a.id, { crit: false }),
    hit(a.id, p.id), hit(p.id, p.id), hit(p.id, a.id, { result: 'miss' }), hit(p.id, a.id, { school: 'bleed' }),
  ]) playEvents(w, [ev]);
  expect(strike.mock.calls.map(([, place]) => place?.combat)).toEqual(['critical', undefined, undefined, undefined, undefined]);
  expect(miss.mock.calls[0][1]?.combat).toBeUndefined();
  expect(dot.mock.calls[0][0]?.combat).toBeUndefined();
});

it('routes nearby fighting separately from the party and bosses even at identical priority', () => {
  const { w, a, b } = skirmish();
  const strike = vi.spyOn(sfx, 'hit').mockImplementation(() => {});
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 2000);
  const ev = hit(a.id, b.id);
  playEvents(w, [ev]);
  b.kind = 'companion';
  playEvents(w, [ev]);
  playEvents(w, [hit(b.id, a.id)]);
  b.kind = 'soldier';
  a.rank = 'boss';
  playEvents(w, [ev]);
  expect(strike.mock.calls.map(([, place]) => place?.combat)).toEqual(['background', undefined, undefined, undefined]);
  expect(strike.mock.calls.every(([, place]) => place?.minor)).toBe(true);
});

it('uses the same flight time for the critical sound and the dip, once per audible impact', () => {
  const { w, p, b } = skirmish();
  const arrow = vi.spyOn(sfx, 'arrowHit').mockImplementation(() => {});
  const bolt = vi.spyOn(sfx, 'impact').mockImplementation(() => {});
  for (const school of ['arrow', 'fire']) {
    const ev = hit(p.id, b.id, { school });
    playEvents(w, [ev, ev]);
  }
  expect(arrow).toHaveBeenCalledOnce();
  expect(arrow.mock.calls[0][1]).toMatchObject({ combat: 'critical', delay: 12 / 60 });
  expect(bolt).toHaveBeenCalledOnce();
  expect(bolt.mock.calls[0][2]).toMatchObject({ combat: 'critical', delay: 12 / 38 });
});
