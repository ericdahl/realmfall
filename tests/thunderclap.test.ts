import { afterEach, expect, it, vi } from 'vitest';
import { ABILITIES } from '../src/game/data';
import type { GameEvent } from '../src/game/types';
import { World } from '../src/game/world';
import { sfx } from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';

afterEach(() => { vi.restoreAllMocks(); });

function cast(ab: string, result: 'hit' | 'resist' | 'interrupt', distance = 6, crit = false) {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 0, 'wizard', 7));
  const target = w.add(w.makeCombatant('soldier', 'huskarl', 2, 20, p.x, p.z + distance, 'Guard'));
  const release = vi.spyOn(sfx, 'release').mockImplementation(() => {});
  const impact = vi.spyOn(sfx, 'impact').mockImplementation(() => {});
  const fizzle = vi.spyOn(sfx, 'fizzle').mockImplementation(() => {});
  const resist = vi.spyOn(sfx, 'resist').mockImplementation(() => {});
  const school = ABILITIES[ab].school;
  const events: GameEvent[] = [{ type: 'castEnd', id: p.id, ab, ok: result !== 'interrupt' }];
  if (result !== 'interrupt') {
    const hit = result === 'hit';
    events.push({ type: 'projectile', from: p.id, to: target.id, ab, school, hit },
      { type: 'dmg', src: p.id, id: target.id, amount: hit ? 1 : 0, crit, school: hit ? school : 'melee', result });
  }
  playEvents(w, events);
  return { release, impact, fizzle, resist };
}

it.each([6, 30])('gives Thunderclap one snap and one immediate, spatial impact at %i m', distance => {
  const { release, impact } = cast('lightning', 'hit', distance, true);
  expect(release).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledWith('thunderclap', expect.anything(), expect.objectContaining({ delay: 0, pan: 0 }));
  expect(impact).toHaveBeenCalledOnce();
  expect(impact).toHaveBeenCalledWith('thunderclap', true, expect.objectContaining({ delay: 0, vol: distance === 6 ? 1 : 0.7 }));
  expect(impact.mock.calls[0][2]?.pan).toBeGreaterThan(0);
});

it('keeps the snap but replaces the thunder with the resist sound on a resist', () => {
  const { release, impact, resist } = cast('lightning', 'resist');
  expect(release).toHaveBeenCalledOnce();
  expect(resist).toHaveBeenCalledOnce();
  expect(impact).not.toHaveBeenCalled();
});

it('only fizzles an interrupted Thunderclap', () => {
  const { release, impact, resist, fizzle } = cast('lightning', 'interrupt');
  expect(fizzle).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();
  expect(resist).not.toHaveBeenCalled();
  expect(impact).not.toHaveBeenCalled();
});

it.each(['spark', 'spark_bolt', 'fire_bolt'])('keeps the school sound and travel time of %s', ab => {
  const { release, impact } = cast(ab, 'hit', 19);
  expect(release.mock.calls[0][0]).toBe(ABILITIES[ab].school);
  expect(impact).toHaveBeenCalledWith(ABILITIES[ab].school, false, expect.objectContaining({ delay: ab === 'fire_bolt' ? 0.5 : 0 }));
});
