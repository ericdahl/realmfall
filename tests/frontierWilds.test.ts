import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { KEEPS, REALM_DEFS, roadDist, siteById } from '../src/game/geo';
import { classFor, MOB_BY_ID, MOBS } from '../src/game/data';
import { WILDS, outOfWar, wildsSites } from '../src/game/frontierWilds';
import { quarries } from '../src/game/bounty';
import type { Entity } from '../src/game/types';

const worlds = new Map<number, World>();
const world = (seed = 7) => worlds.get(seed) ?? (worlds.set(seed, new World(seed, { headless: true })), worlds.get(seed)!);

const frontierCamps = (w: World) => w.camps.filter((c) => c.frontier);
const mistborn = (w: World) => w.list.filter((e) => e.mob?.frontier);

/** A level-20 hero of a realm standing at a spot. */
function heroAt(w: World, x: number, z: number) {
  const c = World.newChar('Bot', 0, classFor(0, 'tank'), 7);
  c.level = 20;
  c.x = x; c.z = z;
  return w.spawnPlayer(c);
}

describe('the mistborn wilds', () => {
  it('eighteen camps, each between the keeps, off the roads and apart, the same for the same seed', () => {
    for (const seed of [1, 7, 42]) {
      const w = world(seed);
      const camps = frontierCamps(w);
      expect(camps.length).toBe(WILDS.camps);
      const gates = REALM_DEFS.map((r) => siteById(`gate${r.id}`));
      for (const c of camps) {
        const r = Math.hypot(c.x, c.z);
        expect(r).toBeGreaterThanOrEqual(WILDS.inner);
        expect(r).toBeLessThanOrEqual(WILDS.outer);
        for (const k of KEEPS) expect(Math.hypot(k.x - c.x, k.z - c.z)).toBeGreaterThanOrEqual(WILDS.fromKeep);
        for (const g of gates) expect(Math.hypot(g.x - c.x, g.z - c.z)).toBeGreaterThanOrEqual(WILDS.fromGate);
        expect(roadDist(c.x, c.z)).toBeGreaterThanOrEqual(WILDS.fromRoad);
        expect(w.geo.ridge(c.x, c.z)).toBeLessThanOrEqual(0.12);
        expect(w.geo.height(c.x, c.z)).toBeGreaterThanOrEqual(0.6);
        for (const o of camps) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThanOrEqual(WILDS.apart);
        // three to a camp, always a seer
        const here = mistborn(w).filter((e) => !e.named && Math.hypot(e.spawn.x - c.x, e.spawn.z - c.z) < 8);
        expect(here.length).toBe(3);
        expect(here.some((e) => e.mob!.id === 'mist_seer')).toBe(true);
        for (const e of here) expect(e.level).toBeGreaterThanOrEqual(18);
      }
      expect(wildsSites(new World(seed, { headless: true, populate: false }))).toEqual(camps.map(({ x, z }) => ({ x, z })));
    }
  });

  it('the Herald of the Mist stands at one camp, at level 21', () => {
    const w = world();
    const heralds = mistborn(w).filter((e) => e.named);
    expect(heralds.map((e) => e.name)).toEqual(['The Herald of the Mist']);
    expect(heralds[0].level).toBe(WILDS.herald);
    expect(frontierCamps(w).some((c) => Math.hypot(c.x - heralds[0].x, c.z - heralds[0].z) < 1)).toBe(true);
  });

  it('adding the wilds moves nothing else in the world', () => {
    const w = world();
    const homeland = w.list.filter((e) => e.kind === 'mob' && !e.mob?.frontier);
    // every homeland monster is out past the frontier, where it was before
    for (const e of homeland) expect(Math.hypot(e.spawn.x, e.spawn.z)).toBeGreaterThan(500);
  });

  it('a soldier walking through a camp is left alone, and leaves it alone', () => {
    const w = new World(7, { headless: true, populate: false });
    const c = { x: 300, z: 40 };
    const seer = w.add(w.makeMob(MOB_BY_ID.mist_seer, 19, c.x, c.z));
    const guard = w.add(w.makeMob(MOB_BY_ID.mist_sentinel, 19, c.x + 3, c.z));
    const s = w.add(w.makeCombatant('soldier', classFor(1, 'tank'), 1, 20, c.x + 2, c.z + 2, 'Marcher'));
    expect(w.hostile(seer, s)).toBe(false);
    expect(w.hostile(s, guard)).toBe(false);
    w.run(8);
    expect(seer.target).toBeFalsy();
    expect(guard.target).toBeFalsy();
    expect(s.hp).toBe(s.maxHp);
    expect(seer.hp).toBe(seer.maxHp);
  });

  it('a hero who comes near is attacked, companions as well', () => {
    const w = new World(7, { headless: true, populate: false });
    const c = { x: 300, z: 40 };
    const seer = w.add(w.makeMob(MOB_BY_ID.mist_seer, 19, c.x, c.z));
    const p = heroAt(w, c.x + 6, c.z);
    w.run(3);
    expect(seer.target).toBe(p.id);
    // a companion alone in reach is noticed too
    const w2 = new World(7, { headless: true, populate: false });
    const p2 = heroAt(w2, c.x - 30, c.z);
    w2.char!.copper = 1e9;
    expect(w2.hire('healer')).toBeNull();
    const comp = w2.companions()[0];
    const seer2 = w2.add(w2.makeMob(MOB_BY_ID.mist_seer, 19, c.x, c.z));
    comp.x = c.x + 6; comp.z = c.z;
    (w2 as any).rebuildGrid();
    w2.run(1.5);
    expect(seer2.target).toBe(comp.id);
    expect(p2.id).not.toBe(comp.id);
  });

  it('a warband following the hero fights the mistborn with them', () => {
    const w = new World(7, { headless: true, populate: false });
    const seer = w.add(w.makeMob(MOB_BY_ID.mist_seer, 19, 300, 40));
    const s = w.add(w.makeCombatant('soldier', classFor(0, 'tank'), 0, 20, 302, 42, 'Marcher')) as Entity;
    s.warband = 9999;
    w.war.bands.push({ id: 9999, follow: 1 } as any);
    expect(outOfWar(w, seer, s)).toBe(false);
    expect(w.hostile(s, seer)).toBe(true);
    w.war.bands.pop();
    expect(w.hostile(s, seer)).toBe(false);
  });

  it('they pay realm points at level 20, and drop Fine items about 30% of the time', () => {
    const w = new World(7, { headless: true, populate: false });
    const p = heroAt(w, 300, 40);
    let rp = w.char!.rp, drops = 0;
    for (let i = 0; i < 200; i++) {
      const m = w.add(w.makeMob(MOB_BY_ID[i % 2 ? 'mist_archer' : 'mist_sentinel'], 20, 302, 40));
      m.dmgBy.set(p.id, m.maxHp);
      const bag = w.char!.bag.length;
      w.kill(m, p);
      if (w.char!.bag.length > bag) { drops++; expect(w.char!.bag.at(-1)!.rarity).toBe(1); }
      w.char!.bag.length = 0;
    }
    expect(w.char!.rp).toBeGreaterThan(rp);
    expect(drops / 200).toBeGreaterThan(0.18);
    expect(drops / 200).toBeLessThan(0.42);
  });

  it('the Herald drops a Superior piece or better', () => {
    const w = new World(7, { headless: true, populate: false });
    const p = heroAt(w, 300, 40);
    const h = w.add(w.makeMob(MOB_BY_ID.mist_seer, 21, 302, 40, 'The Herald of the Mist'));
    h.dmgBy.set(p.id, h.maxHp);
    w.kill(h, p);
    expect(w.char!.bag.some((it) => it.rarity >= 2)).toBe(true);
  });

  it('the Taskmaster never sends a hero after the mistborn, and no bounty names the Herald', () => {
    const w = world();
    const p = heroAt(w, -606, 350);
    expect(p).toBeTruthy();
    const frontier = new Set(MOBS.filter((m) => m.frontier).map((m) => m.id));
    for (const level of [17, 18, 19, 20]) {
      w.char!.level = level;
      for (let k = 0; k < 60; k++) {
        w.char!.kills = k;
        const t = w.offerTask();
        if (t) expect(frontier.has(t.mob)).toBe(false);
      }
      expect(quarries(w).some((q) => frontier.has(q.mob))).toBe(false);
    }
  });
});
