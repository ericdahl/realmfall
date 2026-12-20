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

it.each([
  ['frost_lance', 'frost_lance', 30, 30 / 44],
  ['ice_shard', 'cold', 30, 30 / 34],
  ['frost_lance', 'frost_lance', 2, 0.12],
  ['ice_shard', 'cold', 2, 0.14],
] as const)('times the %s hit to the projectile at the target (%s, %i m)', (ab, cue, distance, delay) => {
  const { release, impact } = cast(ab, 'hit', distance, true);
  expect(release).toHaveBeenCalledWith(cue, expect.anything(), expect.objectContaining({ delay: 0 }));
  expect(impact).toHaveBeenCalledOnce();
  expect(impact).toHaveBeenCalledWith(cue, true, expect.objectContaining({ delay }));
});

it.each([
  ['void_bolt', 'void', 6, false, false],
  ['oblivion', 'oblivion', 30, true, false],
  ['drain_life', 'void', 19, false, true],
] as const)('keeps the %s pull at the caster and the hit at the target', (ab, cue, distance, big, drain) => {
  const { release, impact } = cast(ab, 'hit', distance, true);
  expect(release).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledWith(cue, expect.objectContaining({ big, drain }), expect.objectContaining({ delay: 0, pan: 0 }));
  expect(impact).toHaveBeenCalledOnce();
  expect(impact).toHaveBeenCalledWith(cue, true, expect.objectContaining({ delay: distance / 38 }));
  expect(impact.mock.calls[0][2]?.pan).toBeGreaterThan(0);
});

it.each(['lightning', 'frost_lance', 'ice_shard', 'void_bolt', 'oblivion', 'drain_life'])('replaces the %s impact with resist feedback', ab => {
  const { release, impact, resist } = cast(ab, 'resist');
  expect(release).toHaveBeenCalledOnce();
  expect(resist).toHaveBeenCalledOnce();
  expect(impact).not.toHaveBeenCalled();
});

it.each(['lightning', 'frost_lance', 'ice_shard', 'void_bolt', 'oblivion', 'drain_life'])('only fizzles an interrupted %s', ab => {
  const { release, impact, resist, fizzle } = cast(ab, 'interrupt');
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

it.each([
  ['mana_collapse', true], ['mana_collapse', false], ['hoarfrost', true], ['hoarfrost', false],
] as const)('times the %s warning to haste and plays only one blast on success (ok=%s)', (ab, ok) => {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 1, 'mistweaver', 7));
  p.cast = { ab, start: 0, end: 1.75, focus: false, target: p.id };
  const stop = vi.fn();
  const windup = vi.spyOn(sfx, ab === 'hoarfrost' ? 'iceCreak' : 'windup').mockReturnValue({ stop });
  const release = vi.spyOn(sfx, 'release').mockImplementation(() => {});
  const impact = vi.spyOn(sfx, 'impact').mockImplementation(() => {});
  const fizzle = vi.spyOn(sfx, 'fizzle').mockImplementation(() => {});
  playEvents(w, [{ type: 'castStart', id: p.id, ab }]);
  expect(windup).toHaveBeenCalledWith(1.75, expect.anything());
  p.cast = null;
  const events: GameEvent[] = [{ type: 'castEnd', id: p.id, ab, ok }];
  if (ok) for (const id of [21, 22, 23]) events.push({ type: 'dmg', id, src: p.id, school: ABILITIES[ab].school, result: 'hit', amount: 100, crit: false });
  playEvents(w, events);
  expect(stop).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledTimes(ok ? 1 : 0);
  if (ok) expect(release).toHaveBeenCalledWith(ab, expect.objectContaining({ aoe: true }), expect.objectContaining({ delay: 0 }));
  expect(impact).not.toHaveBeenCalled();
  expect(fizzle).toHaveBeenCalledTimes(ok ? 0 : 1);
});

it('cracks, rather than fizzles, when the hero breaks an enemy cast', () => {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Tester', 0, 'wizard', 7));
  const foe = w.add(w.makeCombatant('soldier', 'huskarl', 2, 20, p.x, p.z + 6, 'Guard'));
  const fizzle = vi.spyOn(sfx, 'fizzle').mockImplementation(() => {});
  const crack = vi.spyOn(sfx, 'castBreak').mockImplementation(() => {});
  playEvents(w, [{ type: 'castEnd', id: foe.id, ab: 'sting', ok: false, by: p.id }]);
  expect(crack).toHaveBeenCalledOnce();
  expect(fizzle).not.toHaveBeenCalled();
  // someone else's interrupt, or a cast that just stops, makes no crack
  playEvents(w, [{ type: 'castEnd', id: foe.id, ab: 'sting', ok: false, by: foe.id + 1 }, { type: 'castEnd', id: foe.id, ab: 'sting', ok: false }]);
  expect(crack).toHaveBeenCalledOnce();
});
