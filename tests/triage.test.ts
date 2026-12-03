import { describe, expect, it } from 'vitest';
import { TRIAGE_CRITICAL } from '../src/game/ai';
import { ABILITIES, CLASSES, MOB_BY_ID, classFor, type ClassId } from '../src/game/data';
import { DUNGEONS, los as dungeonLos, walkable } from '../src/game/dungeon';
import { BUILDS, autoSpec } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World, dist } from '../src/game/world';

/** A hero with a hired healer and a hired tank, out on open ground with nobody else about. */
const company = (level = 20, cls: ClassId = 'warden') => {
  const w = new World(70, { populate: false, headless: true });
  const ch = World.newChar('Bot', CLASSES[cls].realm, cls, 70);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  ch.copper = 100000;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  for (const role of ['healer', 'tank'] as const) expect(w.hire(role)).toBeNull();
  const [healer, tank] = w.companions().slice().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  w.run(0.5);
  return { w, p, healer, tank };
};

/** Everything `who` goes on to cast, in order. */
const watch = (w: World, who: Entity) => {
  const used: { ab: string; on: number | null }[] = [];
  const cast = w.useAbility.bind(w);
  w.useAbility = (e, ab, target) => {
    const why = cast(e, ab, target);
    if (e === who && why === null) used.push({ ab, on: target ?? null });
    return why;
  };
  return used;
};

const hurt = (e: Entity, share: number) => { e.hp = Math.max(1, Math.floor(e.maxHp * share)); };
const guardBy = (w: World, p: Entity, dx: number, dz: number) => {
  const g = w.add(w.makeCombatant('guard', classFor(p.realm as 0 | 1 | 2, 'tank'), p.realm as 0 | 1 | 2, 18, p.x + dx, p.z + dz, 'Gate Guard'));
  g.ai.post = { x: g.x, z: g.z, facing: 0 };
  return g;
};
const HEALS = new Set(['mend', 'greater_mend', 'renew', 'shield_of_faith', 'fates_ward', 'sanctuary', 'refrain']);

describe('a hired healer triages the company', () => {
  it('heals the hero at 35% before a friendly guard at 10%, and the guard once the party is sound', () => {
    const { w, p, healer } = company();
    const guard = guardBy(w, p, 6, 4), used = watch(w, healer);
    hurt(p, 0.35);
    hurt(guard, 0.1);
    for (let i = 0; i < 20 * 4; i++) {
      w.tick(0.05);
      // held in danger, so that every cast in this stretch is a choice between the two
      hurt(p, 0.35);
      hurt(guard, 0.1);
    }
    expect(used.length).toBeGreaterThan(1);
    expect(used.every((u) => u.on === p.id), JSON.stringify(used)).toBe(true);
    expect(used[0].ab).toBe('renew');
    expect(used[1].ab).toBe('greater_mend');
    // the party is sound: now the guard is looked to
    used.length = 0;
    p.hp = p.maxHp;
    for (let i = 0; i < 20 * 6 && !used.some((u) => u.on === guard.id); i++) { w.tick(0.05); p.hp = p.maxHp; hurt(guard, 0.1); }
    expect(used.some((u) => u.on === guard.id), JSON.stringify(used)).toBe(true);
  });

  it('a soldier of the realm who heals keeps to the old way: whoever is worst off', () => {
    const { w, p, healer } = company();
    w.dismiss(healer.slot!);
    const guard = guardBy(w, p, 6, 4);
    const cleric = w.add(w.makeCombatant('soldier', classFor(p.realm as 0 | 1 | 2, 'healer'), p.realm as 0 | 1 | 2, 20, p.x + 3, p.z - 4, 'Field Cleric'));
    const used = watch(w, cleric);
    for (let i = 0; i < 20 * 4 && !used.length; i++) {
      hurt(p, 0.35);
      hurt(guard, 0.1);
      cleric.lastCombat = w.t;
      w.tick(0.05);
    }
    expect(used[0]?.on, JSON.stringify(used)).toBe(guard.id);
  });

  it('the same holds while the company is called back to the hero', () => {
    const { w, p, healer } = company();
    const guard = guardBy(w, p, 6, 4), used = watch(w, healer);
    w.setRegroup(true);
    hurt(p, 0.35);
    hurt(guard, 0.1);
    for (let i = 0; i < 20 * 2; i++) { w.tick(0.05); hurt(p, 0.35); hurt(guard, 0.1); }
    expect(used.length).toBeGreaterThan(0);
    expect(used.every((u) => u.on === p.id), JSON.stringify(used)).toBe(true);
  });

  it('a healer in danger heals itself, and the worst off of the party goes first', () => {
    const { w, p, healer, tank } = company();
    const used = watch(w, healer);
    hurt(healer, 0.3);
    hurt(p, 0.6);
    hurt(tank, 0.5);
    for (let i = 0; i < 20 * 1.5 && !used.length; i++) w.tick(0.05);
    expect(used[0].on).toBe(healer.id);
    // two in danger: the lower first, the hero given a little the better of it
    for (const [heroAt, tankAt, first] of [[0.3, 0.2, 'tank'], [0.2, 0.3, 'hero'], [0.3, 0.25, 'hero']] as const) {
      const c = company(), seen = watch(c.w, c.healer);
      hurt(c.p, heroAt);
      hurt(c.tank, tankAt);
      for (let i = 0; i < 30 && !seen.length; i++) c.w.tick(0.05);
      expect(seen[0].on, `${heroAt} ${tankAt}`).toBe(first === 'hero' ? c.p.id : c.tank.id);
    }
    expect(TRIAGE_CRITICAL).toBe(0.4);
  });

  it('nobody who cannot be healed holds up someone who can: the fallen, the far, the out of sight', () => {
    // a fallen tank
    let c = company(), used = watch(c.w, c.healer);
    c.w.kill(c.tank, c.tank);
    expect(c.tank.dead).toBe(true);
    hurt(c.p, 0.5);
    for (let i = 0; i < 30 && !used.length; i++) c.w.tick(0.05);
    expect(used[0]?.on).toBe(c.p.id);

    // the hero far off and nearly gone, the tank beside the healer and hurt
    c = company(); used = watch(c.w, c.healer);
    c.p.x += 44;
    hurt(c.p, 0.2);
    hurt(c.tank, 0.5);
    expect(dist(c.healer, c.p)).toBeGreaterThan(31);
    c.w.tick(0.05);
    expect(used[0]?.on).toBe(c.tank.id);

    // the hero round a dungeon corner, the tank in plain sight
    c = company(); used = watch(c.w, c.healer);
    const d = DUNGEONS[0];
    expect(c.w.enterDungeon(d.id)).toBeNull();
    c.healer.x = d.ox + 45; c.healer.z = d.oz;
    c.tank.x = d.ox + 43; c.tank.z = d.oz;
    // somewhere within a heal's reach that the healer cannot see
    let hidden: { x: number; z: number } | null = null;
    for (let r = 4; r < 28 && !hidden; r++) for (let a = 0; a < 32 && !hidden; a++) {
      const x = c.healer.x + Math.cos(a * 0.196) * r, z = c.healer.z + Math.sin(a * 0.196) * r;
      if (walkable(d, x, z) && !dungeonLos(d, c.healer.x, c.healer.z, x, z)) hidden = { x, z };
    }
    expect(hidden).not.toBeNull();
    c.p.x = hidden!.x; c.p.z = hidden!.z;
    expect(dist(c.healer, c.p)).toBeLessThan(30);
    expect(c.w.los(c.healer, c.p)).toBe(false);
    expect(c.w.los(c.healer, c.tank)).toBe(true);
    hurt(c.p, 0.2);
    hurt(c.tank, 0.5);
    c.w.tick(0.05);
    expect(used[0]?.on, JSON.stringify(used)).toBe(c.tank.id);
  });

  it('a heal for everyone near is only called on for those it would reach', () => {
    const three = (far: boolean) => {
      const c = company(), used = watch(c.w, c.healer);
      const guard = guardBy(c.w, c.healer, far ? 21 : 5, 0);
      for (let i = 0; i < 20 * 3; i++) {
        // the healer, the tank and a guard hurt; nobody in danger
        hurt(c.healer, 0.6);
        hurt(c.tank, 0.6);
        hurt(guard, 0.6);
        c.tank.x = c.healer.x + 2; c.tank.z = c.healer.z + 2;
        c.w.tick(0.05);
      }
      return used.map((u) => u.ab);
    };
    expect(three(false)).toContain('sanctuary');
    expect(three(true)).not.toContain('sanctuary');
    // the fallen are not counted either
    const c = company(), used = watch(c.w, c.healer);
    const guard = guardBy(c.w, c.healer, 5, 0);
    c.w.kill(guard, guard);
    for (let i = 0; i < 20 * 3; i++) { hurt(c.healer, 0.6); hurt(c.tank, 0.6); c.w.tick(0.05); }
    expect(used.map((u) => u.ab)).not.toContain('sanctuary');
  });

  it('a new healer and a veteran each use what they know, when it is ready and they can pay for it', () => {
    // a new healer knows Mend and nothing else that heals
    const low = company(3), few = watch(low.w, low.healer);
    expect(low.healer.abilities.filter((ab) => HEALS.has(ab))).toEqual(['mend']);
    hurt(low.p, 0.3);
    for (let i = 0; i < 20 * 4; i++) { low.w.tick(0.05); hurt(low.p, 0.3); }
    expect(few.length).toBeGreaterThan(0);
    for (const u of few) expect(u).toEqual({ ab: 'mend', on: low.p.id });

    // a veteran renews, then casts the big heal; a ward is not theirs to cast
    const vet = company(20), many = watch(vet.w, vet.healer);
    for (const ab of ['renew', 'greater_mend', 'mend', 'sanctuary']) expect(vet.healer.abilities, ab).toContain(ab);
    expect(vet.healer.abilities).not.toContain('shield_of_faith');
    hurt(vet.p, 0.3);
    for (let i = 0; i < 20 * 2; i++) { vet.w.tick(0.05); hurt(vet.p, 0.3); }
    expect(many.slice(0, 2)).toEqual([{ ab: 'renew', on: vet.p.id }, { ab: 'greater_mend', on: vet.p.id }]);
    for (const u of many) expect(vet.healer.abilities).toContain(u.ab);

    // one who has learned the ward throws it first on someone nearly gone
    const warded = company(20), first = watch(warded.w, warded.healer);
    warded.healer.abilities.push('shield_of_faith');
    hurt(warded.p, 0.3);
    warded.w.tick(0.05);
    expect(first[0]).toEqual({ ab: 'shield_of_faith', on: warded.p.id });

    // with Renew spent, straight to the big heal; nothing is cast before its time
    const cd = company(20), next = watch(cd.w, cd.healer);
    cd.healer.cds.renew = cd.w.t + 30;
    hurt(cd.p, 0.3);
    cd.w.tick(0.05);
    expect(next).toEqual([{ ab: 'greater_mend', on: cd.p.id }]);
    for (let i = 0; i < 20 * 5; i++) { cd.w.tick(0.05); hurt(cd.p, 0.3); }
    expect(next.map((u) => u.ab)).not.toContain('renew');

    // and with no power there is nothing to be done
    const dry = company(20), none = watch(dry.w, dry.healer);
    hurt(dry.p, 0.3);
    for (let i = 0; i < 20; i++) { dry.healer.power = 0; dry.w.tick(0.05); hurt(dry.p, 0.3); }
    expect(none.filter((u) => HEALS.has(u.ab))).toEqual([]);
  });

  it('breaks off a spell at the enemy for someone in danger, and lets a heal under way land', () => {
    const { w, p, healer, tank } = company();
    const foe = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 12, p.z));
    foe.maxHp *= 50; foe.hp = foe.maxHp;
    w.addEffect(foe, p, { type: 'root', dur: 60 });
    const bolt = healer.abilities.find((ab) => ABILITIES[ab].target === 'enemy' && ABILITIES[ab].kind === 'spell' && (ABILITIES[ab].cast ?? 0) >= 2)!;
    expect(bolt).toBeDefined();
    expect(w.useAbility(healer, bolt, foe.id)).toBeNull();
    expect(healer.cast?.ab).toBe(bolt);
    const used = watch(w, healer);
    // a scratch is not worth breaking off for
    hurt(tank, 0.6);
    w.tick(0.05);
    expect(healer.cast?.ab).toBe(bolt);
    hurt(p, 0.3);
    w.tick(0.05);
    expect(healer.cast?.ab).not.toBe(bolt);
    expect(w.events.some((ev) => ev.type === 'castEnd' && ev.id === healer.id && ev.ab === bolt && !ev.ok)).toBe(true);
    expect(used[0]).toEqual({ ab: 'renew', on: p.id });

    // a heal already on its way to the tank is not thrown away
    const c = company(), seen = watch(c.w, c.healer);
    c.healer.cds.renew = c.w.t + 30;
    hurt(c.tank, 0.6);
    c.w.tick(0.05);
    expect(c.healer.cast).toMatchObject({ ab: 'mend', target: c.tank.id });
    hurt(c.p, 0.3);
    c.w.tick(0.05);
    expect(c.healer.cast).toMatchObject({ ab: 'mend', target: c.tank.id });
    for (let i = 0; i < 20 * 4 && seen.length < 2; i++) c.w.tick(0.05);
    expect(seen[1]?.on).toBe(c.p.id);

    // and with nothing ready to cast on them, the spell at the enemy goes on
    const e = company();
    const wolf = e.w.add(e.w.makeMob(MOB_BY_ID.grey_wolf, 20, e.p.x + 12, e.p.z));
    wolf.maxHp *= 50; wolf.hp = wolf.maxHp;
    e.w.addEffect(wolf, e.p, { type: 'root', dur: 60 });
    expect(e.w.useAbility(e.healer, bolt, wolf.id)).toBeNull();
    for (const ab of e.healer.abilities) if (HEALS.has(ab)) e.healer.cds[ab] = e.w.t + 30;
    hurt(e.p, 0.3);
    e.w.tick(0.05);
    expect(e.healer.cast?.ab).toBe(bolt);
  });
});
