import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { CLASSES, classFor, type Role } from '../src/game/data';
import { BUILDS, HIRE_BUILD, autoSpec, knownAbilities } from '../src/game/specs';
import type { RealmId } from '../src/game/geo';

/** A hero of a realm at a level, rich enough to hire anyone. */
function captain(realm: RealmId, level: number, seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', realm, classFor(realm, 'tank'), seed);
  c.level = level;
  c.copper = 1e9;
  c.x = -606; c.z = 350;
  w.spawnPlayer(c);
  return { w, c };
}

function hire(w: World, role: Role) {
  expect(w.hire(role)).toBeNull();
  return w.companions().at(-1)!;
}

const WARD = ['shield_of_faith', 'fates_ward'];

describe('hired companions', () => {
  for (const realm of [0, 1, 2] as RealmId[]) {
    it(`a hired ${CLASSES[classFor(realm, 'healer')].name} heals, renews and, from level 20, wards`, () => {
      for (const level of [16, 18, 20]) {
        const h = hire(captain(realm, level).w, 'healer');
        expect(h.abilities).toContain('greater_mend');
        expect(h.abilities).toContain('renew');
        expect(h.abilities.some((a) => WARD.includes(a))).toBe(level >= 20);
      }
    });
  }

  it('a hired Warden can always taunt; every hired tank keeps its shield work', () => {
    for (const level of [8, 16, 20]) {
      for (const realm of [0, 1, 2] as RealmId[]) {
        const t = hire(captain(realm, level).w, 'tank');
        expect(t.abilities).toContain('shield_bash');
        if (t.cls === 'warden') expect(t.abilities).toContain('taunt');
      }
    }
  });

  it('hiring the same role again, or after levelling or reloading, brings the same kit', () => {
    for (const role of ['healer', 'tank', 'caster', 'archer'] as Role[]) {
      const { w, c } = captain(1, 20);
      const first = hire(w, role);
      const kit = { specs: { ...first.specs }, abilities: [...first.abilities] };
      w.dismiss(c.party.length - 1);
      const again = hire(w, role);
      expect(again.id).not.toBe(first.id);
      expect(again.specs).toEqual(kit.specs);
      expect(again.abilities).toEqual(kit.abilities);
      // a reload spawns a new body for the same hireling
      const w2 = new World(8, { populate: false, headless: true });
      w2.spawnPlayer(JSON.parse(JSON.stringify(c)));
      const back = w2.companions().at(-1)!;
      expect(back.specs).toEqual(kit.specs);
    }
    // levelling with the hero follows the same build
    const { w, c } = captain(0, 19);
    const h = hire(w, 'healer');
    c.xp = 1e9;
    w.gainXp(0, '');
    expect(c.level).toBe(20);
    expect(h.specs).toEqual(autoSpec('cleric', 20, HIRE_BUILD.cleric));
    expect(h.abilities).toEqual(knownAbilities('cleric', h.specs!));
  });

  it('enemy fighters still draw from every build', () => {
    const { w } = captain(0, 20);
    const seen = new Set<string>();
    for (let i = 0; i < BUILDS.cleric.length * 2; i++) seen.add(JSON.stringify(w.makeCombatant('soldier', 'cleric', 0, 20, -600, 350, 'S').specs));
    expect(seen.size).toBe(BUILDS.cleric.length);
  });
});
