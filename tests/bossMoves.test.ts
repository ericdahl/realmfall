import { describe, expect, it } from 'vitest';
import { BOSSES, classFor, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { exit, inside, type Hazard } from '../src/game/hazards';
import { MOVES, movesOf } from '../src/game/bossMoves';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

/** A level-20 tank alone in an empty world with one boss pulled onto it. */
function fight(boss: string, seed = 5) {
  const w = new World(seed, { headless: true });
  const cls = classFor(0, 'tank');
  const ch = World.newChar('Bot', 0, cls, seed);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  const p = w.spawnPlayer(ch);
  // out on open grass where boars graze, with everyone else gone
  const field = w.list.find((o) => o.mob?.id === 'boar')!;
  Object.assign(p, { x: field.spawn.x, z: field.spawn.z });
  p.y = w.geo.standY(p.x, p.z);
  for (const e of [...w.list]) if (e.kind !== 'player' && e.kind !== 'door' && Math.hypot(e.x - p.x, e.z - p.z) < 150) w.remove(e);
  p.hp = p.maxHp = 100_000;
  const b = BOSSES[boss];
  const e = w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 4, p.z, undefined, { boss: b });
  e.y = p.y;
  w.add(e);
  e.target = p.id;
  e.threat.set(p.id, 1);
  e.ai.mode = 'combat';
  w.engage(p, e);
  return { w, p, e };
}

/** Runs until the boss marks the ground, then returns its first mark. */
function untilMarked(w: World, e: Entity): Hazard {
  for (let i = 0; i < 20 * 30 && !w.hazards.some((h) => h.boss === e.id); i++) w.tick(0.05);
  const h = w.hazards.find((h) => h.boss === e.id);
  expect(h, 'the boss marked the ground').toBeDefined();
  return h!;
}

const caught = (w: World, from: number) => w.logs.slice(from).filter((l) => l.text.includes('catches you')).length;

describe('boss telegraphs', () => {
  // (the bell, the stare, the briars and the wisps ask for something else: barrowBosses and hollowBosses.test.ts)
  // (the world bosses have two moves each, on open ground: worldBoss.test.ts)
  for (const boss of Object.keys(MOVES).filter((b) => !Array.isArray(MOVES[b]) && !['sexton_mord', 'lady_ashgrave', 'mother_thistle', 'gloamwing'].includes(b))) {
    const move = movesOf(boss)[0];
    it(`${BOSSES[boss].name}: the mark comes with a cast bar; standing in it hurts, stepping out does not`, () => {
      // stand still
      {
        const { w, p, e } = fight(boss);
        const h = untilMarked(w, e);
        expect(e.cast?.ab).toBe(move.ab);
        expect(inside(h.shape, p)).toBe(true);
        const from = w.logs.length, hp = p.hp;
        w.run(h.until - w.t + 0.2);
        expect(caught(w, from)).toBe(1);
        expect(p.hp).toBeLessThan(hp);
      }
      // the answer: step out of it while it fills, and keep out
      {
        const { w, p, e } = fight(boss);
        const h = untilMarked(w, e);
        const from = w.logs.length;
        for (let i = 0; i < 20 * 6; i++) {
          const mine = w.hazards.find((o) => o.stage !== 'struck' && inside(o.shape, p, p.radius + 0.3));
          if (mine) { const to = exit(mine.shape, p, 1.5); w.moveToward(p, to.x, to.z, 0.05); }
          w.tick(0.05);
        }
        expect(h.stage).not.toBe('warning');
        expect(caught(w, from)).toBe(0);
      }
    });
  }

  it('the Keeper’s coals leave the ground burning: standing in it keeps hurting', () => {
    const { w, p, e } = fight('cinder_keeper');
    const h = untilMarked(w, e);
    w.run(h.until - w.t + 0.1);
    expect(h.stage).toBe('burning');
    e.dmgMul = 0; // only the fire now
    p.effects = [];
    const hp = p.hp;
    w.run(3);
    expect(p.hp).toBeLessThan(hp);
  });

  it('Skadi’s Hound charges down its lane to where its prey stood', () => {
    const { w, p, e } = fight('skadis_hound');
    const h = untilMarked(w, e);
    const x0 = e.x;
    w.run(h.until - w.t + 0.1);
    expect(Math.abs(e.x - x0)).toBeGreaterThan(3);
    expect(p.effects.some((f) => f.type === 'stun')).toBe(true);
  });

  it('companions step out of a marked lane', () => {
    const { w, p, e } = fight('ash_sentinel');
    w.char!.copper = 1e6;
    expect(w.hire('tank')).toBeNull();
    const m = w.list.find((o) => o.kind === 'companion')!;
    Object.assign(m, { x: p.x + 0.5, z: p.z + 0.4 });
    const h = untilMarked(w, e);
    // put the companion in the lane and see it walk out before the blow
    Object.assign(m, { x: h.shape.x + Math.cos((h.shape as { dir: number }).dir) * 6, z: h.shape.z + Math.sin((h.shape as { dir: number }).dir) * 6 });
    expect(inside(h.shape, m)).toBe(true);
    w.run(h.until - w.t - 0.05);
    expect(inside(h.shape, m, m.radius * 0.5)).toBe(false);
  });
});
