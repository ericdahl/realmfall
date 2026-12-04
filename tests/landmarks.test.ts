import { expect, it } from 'vitest';
import { World, SAVE_VERSION } from '../src/game/world';
import { mobXp } from '../src/game/data';
import { migrateChar } from '../src/ui/save';

it('gives every ruin a distinct repeatable name and a stable map ID', () => {
  const plan = () => new World(7, { headless: true }).landmarks;
  const landmarks = plan();
  expect(landmarks).toHaveLength(20);
  expect(new Set(landmarks.map(r => r.name)).size).toBe(20);
  expect(landmarks.every(r => r.name.trim().length > 0)).toBe(true);
  expect(landmarks.map(r => r.id)).toEqual(landmarks.map((_, i) => 'ruin-' + i));
  expect(plan()).toEqual(landmarks);
});

it('pays a living visitor once, including across a save and reload', () => {
  const w = new World(7, { headless: true });
  const ch = World.newChar('Explorer', 0, 'warden', 7);
  ch.level = 4;
  const p = w.spawnPlayer(ch), ruin = w.landmarks[0];
  p.x = ruin.x + 3; p.z = ruin.z;
  w.run(1);
  expect(ch.found).toEqual([ruin.id]);
  expect(ch.xp).toBe(Math.round(mobXp(4) / 3));
  expect(w.events.filter(e => e.type === 'discover')).toEqual([{ type: 'discover', name: ruin.name }]);
  const xp = ch.xp;
  w.run(5);
  expect(ch.xp).toBe(xp);
  const other = new World(7, { headless: true });
  other.spawnPlayer(JSON.parse(JSON.stringify(w.dump())));
  other.run(1);
  expect(other.char!.found).toEqual([ruin.id]);
  expect(other.char!.xp).toBe(xp);
  expect(other.events.some(e => e.type === 'discover')).toBe(false);
});

it('preserves a version-10 hero’s surveys while starting their list of discoveries', () => {
  const ch = World.newChar('Old hero', 0, 'warden', 7);
  ch.version = 10;
  ch.surveyed = ['Town lookout'];
  Reflect.deleteProperty(ch, 'found');
  const original = structuredClone(ch);
  migrateChar(ch);
  expect(ch).toEqual({ ...original, version: SAVE_VERSION, found: [] });
});
