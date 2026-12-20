import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { World, DAY_SECONDS } from '../src/game/world';
import { Rng } from '../src/game/rng';
import { driftSeed, driftWar } from '../src/game/warDrift';
import {
  HEROES_MAX, MINE_MAX, SHARED_MAX, chronDay, chronRows, chronicleSave, chronText, cleanChronicle, creditText, heardReports,
  mergeChronicles, newChronicle, type ChronEntry,
} from '../src/game/chronicle';
import type { KeepState } from '../src/game/war';
import type { RealmId } from '../src/game/geo';

/** A world with a level-20 hero of `realm`. */
function world(realm: RealmId = 2, name = 'Ada', seed = 7) {
  const w = new World(seed, { headless: true });
  const ch = World.newChar(name, realm, classFor(realm, 'tank'), seed);
  ch.level = 20;
  const p = w.spawnPlayer(ch);
  return { w, ch, p };
}

const keepOf = (w: World, id = 'keep00') => w.keeps.find((k) => k.site.id === id)!;
const stand = (w: World, k: KeepState, off = 5) => Object.assign(w.player!, { x: k.site.x + off, z: k.site.z });
/** Someone of `realm`, not the hero's party, who can finish a fight. */
const raider = (w: World, realm: RealmId) => w.add(w.makeCombatant('soldier', classFor(realm, 'tank'), realm, 25, 0, 0, 'Raider'));

/** The keep falls to `realm`; `gate` and `lord` say whether the hero's party hurt the gate and the lord first. */
function take(w: World, k: KeepState, realm: RealmId, { gate = false, lord = false } = {}) {
  const p = w.player!;
  const by = raider(w, realm);
  const door = w.get(k.doorId)!;
  if (!door.dead) {
    if (gate) door.dmgBy.set(p.id, 50);
    w.kill(door, by);
  }
  const l = w.get(k.lordId)!;
  if (lord) l.dmgBy.set(p.id, 50);
  w.kill(l, by);
  expect(k.owner).toBe(realm);
}

const keys = (l: ChronEntry[]) => l.map((e) => e.key);

describe('the realm chronicle', () => {
  it('writes a keep taken into the history, and beside it what the hero did there', () => {
    const { w, ch } = world(2);
    const k = keepOf(w);
    stand(w, k);
    w.war.crowns.before = DAY_SECONDS * 13 + 5;
    take(w, k, 2, { gate: true, lord: true });
    const c = w.chronicle;
    expect(c.shared).toHaveLength(1);
    const e = c.shared[0];
    expect(e).toMatchObject({ kind: 'capture', campaign: 0, keep: 'keep00', realm: 2, from: 0 });
    expect(chronDay(e)).toBe(14);
    expect(chronText(e)).toBe(`Hroth took ${k.site.name} from Valmora.`);
    expect(c.heroes[ch.id]).toEqual([{ ...e, did: ['gate', 'lord', 'there'] }]);
    expect(creditText(c.heroes[ch.id][0])).toBe('You helped breach the gate and fought its lord. You were there when it fell.');
    const [row] = chronRows(c, ch.id, 'all');
    expect(row.credit).toBe(creditText(c.heroes[ch.id][0]));
  });

  it('credits no more than the hero did: not another realm’s capture, nor one far off, nor a dead hero’s, nor a gate rebuilt since', () => {
    // another realm takes it, with the hero there and the gate theirs
    let { w, ch } = world(2);
    let k = keepOf(w);
    stand(w, k);
    take(w, k, 1, { gate: true, lord: true });
    expect(w.chronicle.shared).toHaveLength(1);
    expect(w.chronicle.heroes[ch.id]).toBeUndefined();

    // far off, and no blow struck
    ({ w, ch } = world(2));
    k = keepOf(w);
    stand(w, k, 400);
    take(w, k, 2);
    expect(w.chronicle.heroes[ch.id]).toBeUndefined();

    // dead at the gate: the gate is theirs, the fall is not
    ({ w, ch } = world(2));
    k = keepOf(w);
    stand(w, k);
    w.player!.dead = true;
    take(w, k, 2, { gate: true });
    expect(w.chronicle.heroes[ch.id].map((e) => e.did)).toEqual([['gate']]);

    // the gate they broke was rebuilt before the keep fell to someone else's breach
    ({ w, ch } = world(2));
    k = keepOf(w);
    stand(w, k, 400);
    const door = w.get(k.doorId)!;
    door.dmgBy.set(w.player!.id, 50);
    w.kill(door, raider(w, 2));
    expect(w.chronicle.gates.get(k.index)).toEqual({ hero: ch.id, door: door.id });
    w.t += 200;
    w.war.everySecond();
    expect(k.doorId).not.toBe(door.id);
    take(w, k, 2);
    expect(w.chronicle.heroes[ch.id]).toBeUndefined();
    expect(w.chronicle.gates.size).toBe(0);
  });

  it('keeps each event once, and no more than the newest of the war’s and of each hero’s, however long the war runs', () => {
    const { w, ch } = world(2);
    const sizes: number[] = [];
    for (let i = 0; i < 260; i++) {
      const k = w.keeps[i % w.keeps.length];
      stand(w, k);
      w.war.crowns.before += 30;
      take(w, k, (k.owner === 2 ? 1 : 2) as RealmId);
      if (i % 40 === 39) sizes.push(JSON.stringify(chronicleSave(w.chronicle)).length);
    }
    const c = w.chronicle;
    expect(c.shared).toHaveLength(SHARED_MAX);
    expect(new Set(keys(c.shared)).size).toBe(SHARED_MAX);
    expect(c.heroes[ch.id]).toHaveLength(MINE_MAX);
    expect(new Set(keys(c.heroes[ch.id])).size).toBe(MINE_MAX);
    expect(c.heroes[ch.id].every((e) => e.realm === 2 && e.did?.includes('there'))).toBe(true);
    // the newest are the ones kept
    expect(c.shared.at(-1)!.age).toBeGreaterThan(c.shared[0].age);
    // the save stops growing once it is full
    expect(Math.max(...sizes.slice(2)) - Math.min(...sizes.slice(2))).toBeLessThan(200);
  });

  it('keeps two heroes’ parts apart in one world, and lets the longest-quiet go past thirty heroes', () => {
    const a = world(2, 'Ada');
    const k = keepOf(a.w);
    stand(a.w, k);
    take(a.w, k, 2, { lord: true });
    const saved = chronicleSave(a.w.chronicle);
    // Brann opens the same world later, in the same browser
    const b = world(2, 'Brann', 8);
    b.w.chronicle = newChronicle(JSON.parse(JSON.stringify(saved)));
    b.w.war.crowns.before = 600;
    const k2 = keepOf(b.w, 'keep01');
    stand(b.w, k2);
    take(b.w, k2, 2);
    const c = b.w.chronicle;
    expect(c.shared.map((e) => e.keep)).toEqual(['keep00', 'keep01']);
    expect(c.heroes[a.ch.id].map((e) => e.keep)).toEqual(['keep00']);
    expect(c.heroes[b.ch.id].map((e) => e.keep)).toEqual(['keep01']);
    expect(chronRows(c, b.ch.id, 'mine').map((r) => r.e.keep)).toEqual(['keep01']);
    // newest first, Ada's part beside her capture and not Brann's
    expect(chronRows(c, a.ch.id, 'all').map((r) => [r.e.keep, !!r.credit])).toEqual([['keep01', false], ['keep00', true]]);

    const many = cleanChronicle({ shared: [], heroes: Object.fromEntries(Array.from({ length: HEROES_MAX + 5 }, (_, i) => [`h${i}`, [{ key: `cap:0:keep00:${i}`, kind: 'capture', campaign: 0, age: i, keep: 'keep00', realm: 2, from: 0, did: ['there'] }]])) });
    expect(Object.keys(many.heroes)).toHaveLength(HEROES_MAX);
    expect(many.heroes.h0).toBeUndefined();
    expect(many.heroes[`h${HEROES_MAX + 4}`]).toBeDefined();
  });

  it('tells what changed while nobody was here as reports, once however often the world is opened', () => {
    const { w } = world(2);
    const owners = w.war.snapshot();
    const { flips } = driftWar(owners, 65, new Rng(driftSeed(7, 5000)));
    expect(flips).toHaveLength(3);
    heardReports(w, flips, '5000');
    heardReports(w, flips, '5000');
    const c = w.chronicle;
    expect(c.shared.map((e) => e.kind)).toEqual(['report', 'report', 'report']);
    expect(chronText(c.shared[0])).toMatch(/^While you were away, \w+ took .+ from .+\.$/);
    // the reports name no time, no siege and no hero
    expect(c.shared.every((e) => !e.did)).toBe(true);
    // the next absence's are new
    heardReports(w, flips.slice(0, 1), '9000');
    expect(c.shared).toHaveLength(4);
    expect(chronRows(c, undefined, 'mine')).toEqual([]);
  });

  it('sorts a world boss under All only, and a later campaign above an earlier', () => {
    const c = cleanChronicle({
      shared: [
        { key: 'cap:0:keep00:5', kind: 'capture', campaign: 0, age: 5, keep: 'keep00', realm: 2, from: 0 },
        { key: 'crown:0', kind: 'crown', campaign: 0, age: 90, realm: 2, from: 0 },
        { key: 'boss:bergelmir:1:3', kind: 'boss', campaign: 1, age: 3, boss: 'bergelmir' },
        { key: 'cap:1:keep10:7', kind: 'capture', campaign: 1, age: 7, keep: 'keep10', realm: 0, from: 1 },
      ],
      heroes: {},
    });
    expect(chronRows(c, undefined, 'all').map((r) => r.e.key)).toEqual(['cap:1:keep10:7', 'boss:bergelmir:1:3', 'crown:0', 'cap:0:keep00:5']);
    expect(chronRows(c, undefined, 'war').map((r) => r.e.key)).toEqual(['cap:1:keep10:7', 'crown:0', 'cap:0:keep00:5']);
    expect(chronText(c.shared[1])).toBe('Hroth took the crown of Valmora, and won campaign 1.');
    expect(chronText(c.shared[2])).toBe('Bergelmir was slain.');
  });

  it('keeps only what it knows from a save: odd keys, keeps, realms, bosses and credits go', () => {
    const good = { key: 'cap:0:keep00:5', kind: 'capture', campaign: 0, age: 5.7, keep: 'keep00', realm: 2, from: -1 };
    const c = cleanChronicle({
      shared: [
        good, good,
        { ...good, key: 'x y' }, { ...good, key: 'a', keep: 'keepZ' }, { ...good, key: 'b', realm: -1 }, { ...good, key: 'c', realm: 5 },
        { ...good, key: 'd', kind: 'feast' }, { ...good, key: 'e', age: -1 }, { ...good, key: 'f', campaign: 'one' },
        { key: 'g', kind: 'boss', campaign: 0, age: 1, boss: 'nobody' }, null, 'cap',
        { ...good, key: 'h', did: ['there'] },
      ],
      heroes: { 'bad id!': [{ ...good, did: ['there'] }], ok: [{ ...good, did: ['there', 'flew'] }, { ...good, key: 'nothing', did: ['flew'] }] },
    });
    expect(c.shared.map((e) => e.key)).toEqual(['cap:0:keep00:5', 'h']);
    expect(c.shared[0].age).toBe(5);
    expect(c.shared[1].did).toBeUndefined();
    expect(Object.keys(c.heroes)).toEqual(['ok']);
    expect(c.heroes.ok).toEqual([{ ...good, age: 5, did: ['there'] }]);
    for (const v of [undefined, null, 3, 'x', [], { shared: 'x', heroes: [] }]) expect(cleanChronicle(v)).toEqual({ shared: [], heroes: {} });
  });

  it('on an import takes the imported history, and keeps the parts of heroes who stay here', () => {
    const e = (key: string, keep: string): ChronEntry => ({ key, kind: 'capture', campaign: 0, age: 1, keep, realm: 2, from: 0 });
    const here = { shared: [e('here', 'keep00')], heroes: { stay: [{ ...e('here', 'keep00'), did: ['there'] }], both: [{ ...e('old', 'keep01'), did: ['lord'] }] } };
    const came = { shared: [e('came', 'keep10')], heroes: { both: [{ ...e('came', 'keep10'), did: ['gate'] }] } };
    const m = mergeChronicles(here, came);
    expect(keys(m.shared)).toEqual(['came']);
    expect(keys(m.heroes.stay)).toEqual(['here']);
    expect(keys(m.heroes.both)).toEqual(['came']);
  });
});
