import { afterEach, describe, expect, it, vi } from 'vitest';
import { classFor } from '../src/game/data';
import { GATE_PER_LEVEL, VETERAN_LORD, WORKS, cleanWorks, emptyWorks, nextCost, patron } from '../src/game/keepWorks';
import type { KeepState } from '../src/game/war';
import { DOOR_HP } from '../src/game/war';
import { World } from '../src/game/world';
import { loadWar, saveWar } from '../src/ui/save';

/** A hero of Valmora standing at keep00, which Valmora holds, with plenty of coin. */
function atKeep(copper = 200_000, seed = 7) {
  const w = new World(seed, { headless: true });
  const ch = World.newChar('Aldric', 0, classFor(0, 'tank'), seed);
  ch.level = 20;
  ch.copper = copper;
  const p = w.spawnPlayer(ch);
  const k = w.keeps.find((x) => x.site.id === 'keep00')!;
  expect(k.owner).toBe(0);
  Object.assign(p, { x: k.site.x, z: k.site.z });
  return { w, ch, p, k };
}

/** Another realm takes the keep. */
function capture(w: World, k: KeepState, by: 1 | 2 = 2) {
  const killer = w.list.find((e) => e.kind === 'guard' && e.realm === by)!;
  k.attackers.set(by, 100);
  w.war.lordSlain(w.get(k.lordId)!, killer);
  expect(k.owner).toBe(by);
}

const guards = (w: World, k: KeepState) => k.guardIds.filter((id) => w.get(id) && !w.get(id)!.dead).length;

afterEach(() => vi.unstubAllGlobals());

describe('keep works', () => {
  it('takes the right coin, and refuses what the hero cannot pay for, a keep of another realm and a finished work', () => {
    const { w, ch, k } = atKeep();
    const before = ch.copper;
    expect(w.war.buyWork(k.index, 'gate')).toBeNull();
    expect(ch.copper).toBe(before - WORKS.gate.costs[0]);
    expect(k.works.gate).toBe(1);
    expect(w.war.buyWork(k.index, 'gate')).toBeNull();
    expect(w.war.buyWork(k.index, 'gate')).toBeNull();
    expect(k.works.gate).toBe(3);
    expect(ch.copper).toBe(before - WORKS.gate.costs.reduce((a, b) => a + b, 0));
    const left = ch.copper;
    expect(w.war.buyWork(k.index, 'gate')).toBe('Already built');
    expect(ch.copper).toBe(left);

    // not enough coin
    ch.copper = WORKS.lord.costs[0] - 1;
    expect(w.war.buyWork(k.index, 'lord')).toMatch(/^Costs 2 gold/);
    expect(k.works.lord).toBe(false);
    expect(ch.copper).toBe(WORKS.lord.costs[0] - 1);

    // a keep another realm holds
    ch.copper = 1_000_000;
    const theirs = w.keeps.find((x) => x.owner === 1)!;
    expect(w.war.buyWork(theirs.index, 'tent')).toMatch(/doesn't hold/);
    expect(theirs.works.tent).toBe(false);
    expect(ch.copper).toBe(1_000_000);
  });

  it('prices the first level of each within a session and the whole set over several', () => {
    const first = Object.values(WORKS).reduce((a, d) => a + d.costs[0], 0);
    const all = Object.values(WORKS).reduce((a, d) => a + d.costs.reduce((x, y) => x + y, 0), 0);
    expect(first).toBeLessThanOrEqual(50_000);
    expect(all).toBeGreaterThanOrEqual(100_000);
    expect(nextCost(emptyWorks(), 'barracks')).toBe(10_000);
    expect(nextCost({ ...emptyWorks(), barracks: 2 }, 'barracks')).toBeNull();
  });

  it('reinforces a standing gate at once, and a rebuilt one', () => {
    const { w, k } = atKeep();
    const door = w.get(k.doorId)!;
    const base = door.maxHp;
    expect(base).toBe(DOOR_HP);
    door.hp = base - 500;
    w.war.buyWork(k.index, 'gate');
    expect(door.maxHp).toBe(Math.round(DOOR_HP * (1 + GATE_PER_LEVEL)));
    expect(door.hp).toBe(door.maxHp - 500);
    w.war.buyWork(k.index, 'gate');
    expect(door.maxHp).toBe(Math.round(DOOR_HP * (1 + 2 * GATE_PER_LEVEL)));
    // broken, and built again once things are quiet
    door.hp = 0;
    door.dead = true;
    k.lastAttacked = w.t - 100;
    w.war.everySecond();
    const rebuilt = w.get(k.doorId)!;
    expect(rebuilt).not.toBe(door);
    expect(rebuilt.maxHp).toBe(Math.round(DOOR_HP * (1 + 2 * GATE_PER_LEVEL)));
  });

  it('adds a guard for each level of barracks, and refills them', () => {
    const { w, k } = atKeep();
    expect(guards(w, k)).toBe(5);
    w.war.buyWork(k.index, 'barracks');
    expect(guards(w, k)).toBe(6);
    w.war.buyWork(k.index, 'barracks');
    expect(guards(w, k)).toBe(7);
    // every guard falls; when it is quiet they come back, all seven
    for (const id of k.guardIds) { const g = w.get(id)!; g.dead = true; g.hp = 0; }
    k.lastAttacked = -999;
    for (let i = 0; i < 10; i++) { k.refillAt = 0; w.war.everySecond(); }
    expect(guards(w, k)).toBe(7);
    const posts = new Set(k.guardIds.map((id) => (w.get(id) as { slot?: number }).slot));
    expect(posts.size).toBe(7);
    for (let i = 0; i < 5; i++) { k.refillAt = 0; w.war.everySecond(); }
    expect(guards(w, k)).toBe(7);
  });

  it('a keep with no barracks keeps its five guards', () => {
    const { w, k } = atKeep();
    for (let i = 0; i < 5; i++) { k.refillAt = 0; w.war.everySecond(); }
    expect(guards(w, k)).toBe(5);
  });

  it('makes the lord a veteran, now and when a slain lord is replaced', () => {
    const { w, k } = atKeep();
    const lord = w.get(k.lordId)!;
    const base = lord.maxHp;
    w.war.buyWork(k.index, 'lord');
    expect(lord.maxHp).toBe(Math.round(base * VETERAN_LORD));
    // slain, and the keep held: the new lord is a veteran too
    lord.dead = true;
    lord.hp = 0;
    lord.deadAt = w.t - 20;
    w.war.everySecond();
    const next = w.get(k.lordId)!;
    expect(next).not.toBe(lord);
    // (a new lord's health is drawn afresh, a little either way)
    expect(next.hpMul).toBe(lord.hpMul);
    expect(next.maxHp / base).toBeGreaterThan(VETERAN_LORD * 0.95);
  });

  it('puts a healer in the tent, who heals heroes as the town Healer does', () => {
    const { w, k } = atKeep();
    expect(k.tentId).toBe(0);
    w.war.buyWork(k.index, 'tent');
    const healer = w.get(k.tentId)!;
    expect(healer).toBeDefined();
    expect(healer.kind).toBe('npc');
    expect(healer.role).toBe('healer');
    expect(healer.realm).toBe(0);
    expect(Math.hypot(healer.x - k.site.x, healer.z - k.site.z)).toBeLessThan(22);
  });

  it('loses everything when the keep falls, and says so to a hero who paid', () => {
    const { w, k } = atKeep();
    for (const id of ['gate', 'barracks', 'lord', 'tent'] as const) expect(w.war.buyWork(k.index, id)).toBeNull();
    const tent = k.tentId;
    const from = w.logs.length;
    capture(w, k);
    expect(k.works).toEqual(emptyWorks());
    expect(w.get(tent)).toBeUndefined();
    expect(k.tentId).toBe(0);
    expect(w.war.patron(k)).toBeNull();
    expect(w.get(k.doorId)!.maxHp).toBe(w.war.gateHp(2));
    expect(w.logs.slice(from).some((l) => l.text === 'Wolfmark has fallen, and your works with it.' || l.text.endsWith('has fallen, and your works with it.'))).toBe(true);
    // a hero who paid for nothing there is not told
    const other = atKeep();
    const said = other.w.logs.length;
    capture(other.w, other.k);
    expect(other.w.logs.slice(said).some((l) => l.text.includes('your works'))).toBe(false);
  });

  it('names whoever has paid the most as patron', () => {
    const works = emptyWorks();
    expect(patron(works)).toBeNull();
    works.paid = { Aldric: 5_000, Brenna: 15_000, Cade: 15_000 };
    expect(patron(works)).toBe('Brenna');
    works.paid.Aldric = 40_000;
    expect(patron(works)).toBe('Aldric');

    const { w, k } = atKeep();
    k.works.paid.Brenna = 12_000;
    w.war.buyWork(k.index, 'barracks');
    expect(w.war.patron(k)).toBe('Brenna');
    w.war.buyWork(k.index, 'gate');
    expect(w.war.patron(k)).toBe('Aldric');
  });

  it('warns a patron that their keep is under attack, with a banner', () => {
    const { w, k } = atKeep();
    const foe = w.list.find((e) => e.kind === 'guard' && e.realm === 1)!;
    w.events.length = 0;
    w.war.underAttack(k.index, foe);
    expect(w.logs.at(-1)!.text).toBe(`${k.site.name} is under attack!`);
    expect(w.events.some((e) => e.type === 'keepAlarm')).toBe(false);

    w.war.buyWork(k.index, 'gate');
    k.announcedAt = -999;
    w.war.underAttack(k.index, foe);
    expect(w.logs.at(-1)!.text).toBe(`${k.site.name}, your keep, is under attack!`);
    expect(w.events.filter((e) => e.type === 'keepAlarm')).toEqual([{ type: 'keepAlarm', keep: k.index }]);
  });

  it('computer realms buy nothing', () => {
    const w = new World(7, { headless: true });
    w.run(60);
    for (const k of w.keeps) expect(k.works).toEqual(emptyWorks());
  }, 30_000);
});

describe('keep works between visits', () => {
  it('come back for the realm that paid, and not if the keep changed hands', () => {
    const { w, k } = atKeep();
    w.war.buyWork(k.index, 'gate');
    w.war.buyWork(k.index, 'tent');
    const owners = w.war.snapshot();
    const saved = JSON.parse(JSON.stringify(w.war.worksSnapshot()));
    expect(Object.keys(saved)).toEqual(['keep00']);

    const b = new World(7, { headless: true });
    b.war.restore(owners);
    b.war.restoreWorks(saved);
    const kb = b.keeps[k.index];
    expect(kb.works.gate).toBe(1);
    expect(kb.works.tent).toBe(true);
    expect(b.war.patron(kb)).toBe('Aldric');
    expect(b.get(kb.doorId)!.maxHp).toBe(Math.round(DOOR_HP * (1 + GATE_PER_LEVEL)));
    expect(b.get(kb.tentId)?.role).toBe('healer');

    // it fell while the browser was away
    const c = new World(7, { headless: true });
    c.war.restore({ ...owners, keep00: 1 });
    c.war.restoreWorks(saved);
    expect(c.keeps[k.index].works).toEqual(emptyWorks());
    expect(c.keeps[k.index].tentId).toBe(0);
  });

  it('reads junk works as none', () => {
    expect(cleanWorks(null)).toEqual(emptyWorks());
    expect(cleanWorks({ gate: 9, barracks: -2, lord: 'yes', tent: true, paid: { A: 10, B: 'x', C: -5 } }))
      .toEqual({ gate: 3, barracks: 0, lord: false, tent: true, paid: { A: 10 } });
  });

  it('loads an old war record with no works, and saves the new one', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    store.set('realmfall.war', JSON.stringify({ version: 1, seeds: { 7: { owners: { keep00: 1 }, savedAt: 5, flips: [] } } }));
    expect(loadWar(7)).toEqual({ owners: { keep00: 1 }, savedAt: 5, flips: [], works: {} });
    const works = { keep00: { owner: 1 as const, works: { ...emptyWorks(), gate: 2, paid: { Aldric: 20_000 } } } };
    saveWar(7, { owners: { keep00: 1 }, savedAt: 6, flips: [], works });
    expect(JSON.parse(store.get('realmfall.war')!).version).toBe(2);
    expect(loadWar(7)!.works).toEqual(works);
  });
});
