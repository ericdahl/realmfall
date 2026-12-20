import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { classFor, MOB_BY_ID } from '../src/game/data';
import { danger, photoRefusal, PHOTO_KEYS } from '../src/ui/photo';
import { DEFAULT_SETTINGS, loadSettings } from '../src/ui/save';
import type { Hazard } from '../src/game/hazards';

function hero() {
  const w = new World(7, { populate: false, headless: true });
  const c = World.newChar('Lens', 0, classFor(0, 'tank'), 7);
  c.level = 20;
  c.x = -606; c.z = 350;
  w.spawnPlayer(c);
  w.tick(0.05);
  return { w, p: w.player! };
}

describe('when screenshot mode will clear the screen', () => {
  it('a quiet hero may; a fight, a fall or a foe coming on says why not', () => {
    const { w, p } = hero();
    expect(photoRefusal(w)).toBeNull();
    p.lastCombat = w.t - 7.9;
    expect(photoRefusal(w)).toBe('Not in the middle of a fight.');
    p.lastCombat = w.t - 8;
    expect(photoRefusal(w)).toBeNull();
    const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 30, p.z));
    wolf.ai.mode = 'idle';
    w.tick(0.05);
    expect(danger(w)).toBeNull();
    wolf.target = p.id;
    expect(danger(w)).toBe('Something is coming for you.');
    expect(photoRefusal(w)).toBe('Not now: something is coming for you.');
    wolf.x = p.x + 45;
    w.tick(0.05);
    wolf.target = p.id;
    expect(danger(w)).toBeNull();
    p.dead = true;
    expect(photoRefusal(w)).toBe('Not while you are dead.');
  });

  it('ground marked for a blow, or a boss fighting close by, is danger', () => {
    const { w, p } = hero();
    w.hazards.push({ id: 1, boss: 0, ab: 'x', shape: { kind: 'circle', x: p.x + 6, z: p.z, r: 3 }, stage: 'warning', start: w.t, until: w.t + 2, y: 0, dmg: 0.1, school: 'fire' } as Hazard);
    expect(danger(w)).toBe('The ground is marked for a blow.');
    w.hazards.length = 0;
    const boss = w.add(w.makeMob(MOB_BY_ID.troll, 20, p.x + 50, p.z));
    boss.rank = 'boss';
    boss.ai.mode = 'idle';
    w.tick(0.05);
    expect(danger(w)).toBeNull();
    boss.lastCombat = w.t;
    expect(danger(w)).toBe(`${boss.name} is fighting close by.`);
  });

  it('the key is saved with the settings, and one this version does not know goes back to P', () => {
    expect(DEFAULT_SETTINGS.photoKey).toBe('KeyP');
    expect(PHOTO_KEYS).toContain(DEFAULT_SETTINGS.photoKey);
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    (globalThis as unknown as { localStorage: typeof ls }).localStorage = ls;
    try {
      store.set('realmfall.settings', JSON.stringify({ music: 0.3 }));
      expect(loadSettings()).toMatchObject({ music: 0.3, photoKey: 'KeyP' });
      store.set('realmfall.settings', JSON.stringify({ photoKey: 'F9' }));
      expect(loadSettings().photoKey).toBe('F9');
      store.set('realmfall.settings', JSON.stringify({ photoKey: 'KeyW' }));
      expect(loadSettings().photoKey).toBe('KeyP');
    } finally {
      delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
    }
  });
});
