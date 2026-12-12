import { describe, expect, it } from 'vitest';
import { BAG_SIZE, makeItem } from '../src/game/items';
import { MOB_BY_ID, REALM_RANKS, classFor } from '../src/game/data';
import { Rng } from '../src/game/rng';
import { LINES } from '../src/game/specs';
import type { GameEvent } from '../src/game/types';
import { World } from '../src/game/world';
import { LOOT_GAP, LootGate } from '../src/ui/sounds';

function hero(level = 5) {
  const w = new World(7, { populate: false, headless: true });
  const ch = World.newChar('Ear', 0, classFor(0, 'tank'), 7);
  ch.level = level;
  const p = w.spawnPlayer(ch);
  w.events.length = 0;
  return { w, ch, p };
}
const of = <T extends GameEvent['type']>(w: World, type: T) => w.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe('the sounds of rewards', () => {
  it('plays one item sound for two pickups 10 ms apart, the rarer one', () => {
    const g = new LootGate();
    g.offer(0, 1);
    g.offer(3, 1.01);
    expect(g.due(1.02)).toBeNull();
    expect(g.due(1.06)).toBe(3);
    expect(g.due(1.1)).toBeNull();
    // the next one waits out the gap from the last
    g.offer(1, 1.12);
    expect(g.due(1.17)).toBeNull();
    expect(g.due(1.06 + LOOT_GAP + 0.001)).toBe(1);
    expect(g.due(2)).toBeNull();
  });

  it('pushes a loot event with the item’s rarity, and a lost one when the backpack is full', () => {
    const { w, ch } = hero();
    const rng = new Rng(3);
    for (const rarity of [0, 1, 2, 3] as const) w.giveItem(makeItem(rng, ch.cls, 5, { rarity }));
    expect(of(w, 'loot').map((e) => [e.rarity, !!e.lost])).toEqual([[0, false], [1, false], [2, false], [3, false]]);
    w.events.length = 0;
    while (ch.bag.length < BAG_SIZE) ch.bag.push(makeItem(rng, ch.cls, 5));
    expect(w.giveItem(makeItem(rng, ch.cls, 5, { rarity: 2 }))).toBe(false);
    expect(of(w, 'loot')).toEqual([{ type: 'loot', rarity: 2, lost: true }]);
  });

  it('says when a task is done and when it is paid for', () => {
    const { w, ch, p } = hero(5);
    const t = w.offerTask()!;
    expect(t.kind).toBe('cull');
    w.acceptTask(t);
    const cull = ch.task as Extract<typeof ch.task, { kind: 'cull' }>;
    for (let i = 0; i < cull.need; i++) {
      w.events.length = 0;
      const m = w.makeMob(MOB_BY_ID[cull.mob], Math.max(1, ch.level - 1), p.x + 3, p.z);
      w.add(m);
      m.dmgBy.set(p.id, m.maxHp);
      w.kill(m, p);
      expect(of(w, 'task').length, `kill ${i + 1}`).toBe(i === cull.need - 1 ? 1 : 0);
    }
    expect(of(w, 'task')).toEqual([{ type: 'task', stage: 'done' }]);
    w.events.length = 0;
    w.completeTask();
    expect(of(w, 'task')).toEqual([{ type: 'task', stage: 'paid' }]);
  });

  it('tells a new realm level from a new realm rank', () => {
    const { w, ch } = hero(20);
    ch.rp = 0;
    const step = Math.ceil(REALM_RANKS[1] / 10);
    w.gainRp(step);
    expect(of(w, 'realmUp')).toEqual([{ type: 'realmUp', rank: false }]);
    expect(w.logs.at(-1)!.text).toMatch(/realm level 1L1/);
    w.events.length = 0;
    w.gainRp(REALM_RANKS[1] - ch.rp);
    expect(of(w, 'realmUp')).toEqual([{ type: 'realmUp', rank: true }]);
    w.events.length = 0;
    w.gainRp(1);
    expect(of(w, 'realmUp')).toEqual([]);
  });

  it('says when training a line teaches an ability, and only then', () => {
    const { w, ch } = hero(12);
    let learned = 0, raised = 0;
    for (let i = 0; i < 40; i++) {
      w.events.length = 0;
      const known = w.player!.abilities.length;
      const line = LINES[ch.cls].find((l) => w.train(l.id) === null);
      if (!line) break;
      raised++;
      const now = w.player!.abilities.length - known;
      expect(of(w, 'learn').length).toBe(now);
      learned += now;
    }
    expect(raised).toBeGreaterThan(3);
    expect(learned).toBeGreaterThan(0);
  });
});
