import { describe, it, expect } from 'vitest';
import { World, angleTo } from '../src/game/world';
import { MOBS, MOB_BY_ID } from '../src/game/data';
import { SHIELD_BLOCK } from '../src/game/behaviours';
import { autoSpec, BUILDS } from '../src/game/specs';
import { plural } from '../src/game/world';
import type { Entity } from '../src/game/types';

type Inner = { defenseRoll(a: Entity, d: Entity, kind: 'melee' | 'ranged'): string };

/** A level-10 hero and a shieldman of its level beside it, in a quiet homeland. */
function setup(id = 'brigand_shieldman') {
  const w = new World(3, { headless: true, populate: false });
  const ch = World.newChar('Breaker', 0, 'warden', 3);
  ch.level = 10;
  ch.specs = autoSpec('warden', 10, BUILDS.warden[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  const m = w.add(w.makeMob(MOB_BY_ID[id], 10, p.x + 2, p.z));
  return { w, p, m, inner: w as unknown as Inner };
}

/** Of `n` blows from `a` at `d`, how many are turned by a block. */
function blocked(inner: Inner, a: Entity, d: Entity, kind: 'melee' | 'ranged', n = 600) {
  let b = 0;
  for (let i = 0; i < n; i++) if (inner.defenseRoll(a, d, kind) === 'block') b++;
  return b / n;
}

describe('the brigand shieldman', () => {
  it('is a brigand of levels 7 to 13 with a shield, in every realm', () => {
    const def = MOB_BY_ID.brigand_shieldman;
    expect(def).toMatchObject({ levels: [7, 13], social: true, shielded: true });
    expect(def.realms).toBeUndefined();
    expect(def.look?.shield).toBe(true);
    // the only one on the mainland; the drowned legionaries of the Shattered Isles carry shields too (isleCamps.ts)
    expect(MOBS.filter((m) => m.shielded && !m.isles)).toHaveLength(1);
    expect(plural(def.name)).toBe('brigand shieldmen');
  });

  it('turns most blows from its front, melee and arrows alike, and none from behind', () => {
    const { p, m, inner } = setup();
    m.facing = angleTo(m, p);
    const front = blocked(inner, p, m, 'melee'), arrows = blocked(inner, p, m, 'ranged');
    // a little under the share: some blows miss before the shield is reached
    expect(front).toBeGreaterThan(SHIELD_BLOCK * 0.75);
    expect(arrows).toBeGreaterThan(SHIELD_BLOCK * 0.75);
    m.facing = angleTo(m, p) + Math.PI;
    expect(blocked(inner, p, m, 'melee')).toBe(0);
    // from the side, past 60 degrees, the shield is no use either
    m.facing = angleTo(m, p) + Math.PI * 0.4;
    expect(blocked(inner, p, m, 'melee')).toBe(0);
  });

  it('far fewer blows land from the front than from behind', () => {
    const { p, m, inner } = setup();
    const landed = (facing: number) => {
      m.facing = facing;
      let n = 0;
      for (let i = 0; i < 600; i++) if (inner.defenseRoll(p, m, 'melee') === 'hit') n++;
      return n;
    };
    expect(landed(angleTo(m, p))).toBeLessThan(landed(angleTo(m, p) + Math.PI) * 0.4);
  });

  it('blocks nothing while stunned', () => {
    const { w, p, m, inner } = setup();
    m.facing = angleTo(m, p);
    w.addEffect(m, p, { type: 'stun', dur: 30 });
    expect(blocked(inner, p, m, 'melee')).toBe(0);
  });

  it('an ordinary brigand has no shield to turn blows with', () => {
    const { p, m, inner } = setup('brigand');
    m.facing = angleTo(m, p);
    expect(blocked(inner, p, m, 'melee')).toBe(0);
  });
});
