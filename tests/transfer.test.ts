import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, World } from '../src/game/world';
import { importSave, loadChars, loadWar, loadWarFile, saveChar, saveWar, type WarFile } from '../src/ui/save';
import { bundle, decodeSave, encodeCode } from '../src/ui/transfer';
import type { CharSave } from '../src/game/types';

const war: WarFile = { version: 2, seeds: { 7: { owners: { keep00: 2 }, savedAt: 1000, flips: [], works: {} } } };
const hero = (name = 'Ada', seed = 7) => World.newChar(name, 0, 'warden', seed);

/** A hero as the game saves them after some play: companions, rivals and a task. */
function playedHero() {
  const w = new World(7, { headless: true });
  w.spawnPlayer(World.newChar("Mir' Ada", 0, 'warden', 3));
  w.run(60);
  return JSON.parse(JSON.stringify(w.dump())) as CharSave;
}

let store: Map<string, string>;
let room = Infinity;
beforeEach(() => {
  store = new Map();
  room = Infinity;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => { store.delete(k); },
    setItem: (k: string, v: string) => {
      if (v.length > room) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
  });
});

describe('reading a save', () => {
  it('round-trips heroes and the war through a code, line breaks and all', async () => {
    const b = bundle([playedHero(), hero('Brann', 8)], war);
    const code = await encodeCode(b);
    expect(code.startsWith('RF1.')).toBe(true);
    expect(await decodeSave(code)).toEqual(b);
    expect(await decodeSave(`  ${code.replace(/(.{60})/g, '$1\n')}  `)).toEqual(b);
  });

  it('round-trips through an exported file', async () => {
    const b = bundle([hero()], war);
    expect(await decodeSave(JSON.stringify(b, null, 1))).toEqual(b);
  });

  it('rejects what is not a save, or only part of one', async () => {
    await expect(decodeSave('')).rejects.toThrow(/does not look like/);
    await expect(decodeSave('{"game":"hellforge","chars":[]}')).rejects.toThrow(/does not look like/);
    await expect(decodeSave('RF1.AAAA')).rejects.toThrow(/damaged/);
    const code = await encodeCode(bundle([hero()]));
    await expect(decodeSave(code.slice(0, code.length / 2))).rejects.toThrow(/damaged/);
    await expect(decodeSave(JSON.stringify(bundle([])))).rejects.toThrow(/no heroes/);
  });

  it('rejects heroes the game could not show or play', async () => {
    const bad: Partial<Record<keyof CharSave, unknown>>[] = [{ id: 5 }, { level: '9' }, { realm: 3 }, { cls: 'constructor' }, { race: 'orc' }, { equip: null }, { bag: {} }, { party: undefined }];
    for (const b of bad) await expect(decodeSave(JSON.stringify(bundle([{ ...hero(), ...b } as CharSave]))), JSON.stringify(b)).rejects.toThrow(/damaged/);
    await expect(decodeSave(JSON.stringify(bundle([{ ...hero(), version: SAVE_VERSION + 1 }])))).rejects.toThrow(/newer version/);
  });

  it('rejects markup anywhere in a save', async () => {
    const x = '<img src=x onerror=alert(1)>';
    const h = hero();
    for (const c of [{ ...h, name: x }, { ...h, id: '"x' }, { ...h, party: [{ role: 'tank', name: x }] }, { ...h, bag: [{ ...Object.values(h.equip)[0], name: x }] }]) {
      await expect(decodeSave(JSON.stringify(bundle([c as CharSave])))).rejects.toThrow(/damaged/);
    }
  });
});

describe('storing an import', () => {
  it('adds heroes beside the ones here and replaces the same hero', () => {
    const [mine, both] = [{ ...hero('Mine'), id: 'a' }, { ...hero('Both'), id: 'b' }];
    saveChar(mine);
    saveChar(both);
    importSave([{ ...both, level: 9 }, { ...hero('New'), id: 'c' }]);
    expect(loadChars().map((c) => [c.name, c.level])).toEqual([['Both', 9], ['New', 1], ['Mine', 1]]);
  });

  it('replaces the war only for the worlds that came', () => {
    saveWar(7, { owners: { keep00: 0 }, savedAt: 1, flips: [], works: {} });
    saveWar(8, { owners: { keep00: 1 }, savedAt: 1, flips: [], works: {} });
    importSave([hero()]);
    expect(loadWar(7)!.owners.keep00).toBe(0);
    importSave([hero()], war);
    expect(loadWar(7)!.owners.keep00).toBe(2);
    expect(loadWar(8)!.owners.keep00).toBe(1);
    expect(Object.keys(loadWarFile()!.seeds)).toEqual(['7', '8']);
  });

  it('says so, and keeps the heroes here, when there is no room', () => {
    saveChar(hero('Mine'));
    const before = store.get('realmfall.chars')!;
    room = before.length;
    expect(() => importSave([{ ...hero('New'), id: 'c' }])).toThrow(/no room/);
    expect(store.get('realmfall.chars')).toBe(before);
  });

  it('keeps where each item was won through an export, an import and a reload, odd records and all', async () => {
    const h = hero('Keeper');
    const [first, second] = Object.values(h.equip);
    first.origin = { src: 'boss:cinder_keeper', at: 'The Cinder Vault', day: 12 };
    // a source a later version knows and this one doesn't, and a record with a field gone bad
    second.origin = { src: 'portal:7', name: 'The Unheard-of', at: 'Somewhere New', day: 40 };
    h.bag = [{ ...first, uid: 9001, origin: { src: 'shop', day: 'three' } as unknown as typeof first.origin }];
    importSave((await decodeSave(await encodeCode(bundle([h])))).chars);
    const [c] = loadChars();
    const worn = Object.values(c.equip);
    expect(worn[0].origin).toEqual(first.origin);
    expect(worn[1].origin).toEqual(second.origin);
    expect(c.bag[0].origin).toEqual({ src: 'shop', day: 1 });
    // a version-16 hero, whose items have no record, loads and plays as before
    const { origin: _o, ...plain } = first;
    const old = { ...hero('Elder'), version: 16, bag: [plain] } as CharSave;
    importSave((await decodeSave(JSON.stringify(bundle([old])))).chars);
    const elder = loadChars().find((x) => x.name === 'Elder')!;
    expect(elder.version).toBe(SAVE_VERSION);
    expect(elder.bag[0]).toEqual(plain);
  });

  it('keeps the bestiary through an export, an import and a reload, and gives an older hero an empty one', async () => {
    const h = hero('Hunter');
    const kept = {
      'mob:grey_wolf': { at: 'Lumen Fields', day: 2, kills: 4, moves: ['charges'] },
      'named:Old Greyjaw': { at: 'Lumen Fields', day: 3, kills: 1, moves: ['greyjaw_call'] },
      'boss:cinder_keeper': { at: 'The Cinder Vault', day: 12, kills: 0 },
    };
    // and a creature a later version knows and this one doesn't, which is left out
    h.bestiary = { ...kept, 'mob:sea_serpent': { at: 'The Deep', day: 9, kills: 1 } };
    importSave((await decodeSave(await encodeCode(bundle([h])))).chars);
    expect(loadChars()[0].bestiary).toEqual(kept);
    // a version-18 hero, from before the bestiary, loads with an empty one
    const { bestiary: _b, ...plain } = hero('Elder');
    importSave((await decodeSave(JSON.stringify(bundle([{ ...plain, version: 18 } as CharSave])))).chars);
    const elder = loadChars().find((x) => x.name === 'Elder')!;
    expect(elder.version).toBe(SAVE_VERSION);
    expect(elder.bestiary).toEqual({});
  });

  it('keeps saved builds through an export, an import and a reload, and reads a damaged list as far as it can', async () => {
    const h = hero('Planner');
    h.builds = [{ name: 'Solo', specs: { ...h.specs }, hotbar: [...h.hotbar] }, null];
    importSave((await decodeSave(await encodeCode(bundle([h])))).chars);
    expect(loadChars()[0].builds).toEqual(h.builds);
    // a file with a build gone bad: the bad place empties, the rest is kept
    const odd = { ...hero('Odd'), builds: [{ name: 'Fine', specs: { blades: 2 }, hotbar: [] }, { name: 'Bad', specs: 'none', hotbar: 3 }, 'x', { name: 'Fourth', specs: {}, hotbar: [] }] } as unknown as CharSave;
    importSave((await decodeSave(JSON.stringify(bundle([odd])))).chars);
    const c = loadChars().find((x) => x.name === 'Odd')!;
    expect(c.builds).toEqual([{ name: 'Fine', specs: { blades: 2 }, hotbar: Array(10).fill(null) }, null, null]);
    // a version-17 hero, from before builds, loads with none
    const { builds: _b, ...plain } = hero('Elder');
    importSave((await decodeSave(JSON.stringify(bundle([{ ...plain, version: 17 } as CharSave])))).chars);
    const elder = loadChars().find((x) => x.name === 'Elder')!;
    expect(elder.version).toBe(SAVE_VERSION);
    expect(elder.builds).toEqual([]);
  });

  it('keeps the people of rival companies through an export, an import and a reload, and reads a damaged record as far as it can', async () => {
    const h = hero('Marked');
    const roster = [
      { name: 'Sigrun', cls: 'huskarl', level: 20, id: '2/Iron Wolves/0', beat: 2, fell: 1, last: { what: 'fell' as const, day: 4, where: 'Jarnhold' } },
      { name: 'Bjordar', cls: 'runecarver', level: 20, id: '2/Iron Wolves/1' },
    ];
    h.rivals = [{ realm: 2, company: 'Iron Wolves', roster, kills: 2, wipes: 1, streak: 0 }];
    h.title = 'Settler of Scores';
    importSave((await decodeSave(await encodeCode(bundle([h])))).chars);
    const [back] = loadChars();
    expect(back.rivals).toEqual(h.rivals);
    expect(back.title).toBe('Settler of Scores');
    // a file with a record gone odd: what can be read is kept, a place stands in for a lost identity, the rest goes
    const odd = { ...hero('Odd'), title: 'Emperor', rivals: [
      { realm: 2, company: 'Iron Wolves', roster: [{ name: 'Sigrun', cls: 'huskarl', level: 20, beat: 1e6, fell: -3, last: { what: 'lost', day: 1 } }, 'x', { name: 'Ulf', cls: 'skald', level: 'high', id: '2/Iron Wolves/2', last: { what: 'beat', day: 3.7 } }], kills: 4, wipes: 'none', streak: 9 },
      { realm: 2, company: 'Rimeborn', roster: [], kills: 0, wipes: 0, streak: 0 },
      { realm: 7, company: 'Nobody', roster: [], kills: 0, wipes: 0, streak: 0 },
    ] } as unknown as CharSave;
    importSave((await decodeSave(JSON.stringify(bundle([odd])))).chars);
    const c = loadChars().find((x) => x.name === 'Odd')!;
    expect(c.title).toBeUndefined();
    expect(c.rivals).toEqual([{ realm: 2, company: 'Iron Wolves', kills: 4, wipes: 0, streak: 5, roster: [
      { name: 'Sigrun', cls: 'huskarl', level: 20, id: '2/Iron Wolves/0', beat: 99 },
      { name: 'Ulf', cls: 'skald', level: 1, id: '2/Iron Wolves/2', last: { what: 'beat', day: 3 } },
    ] }]);
    // a version-20 hero, from before identities, has each given the place it holds
    const elder = { ...hero('Elder'), version: 20, rivals: [{ realm: 1 as const, company: 'Thorn Circle', roster: [{ name: 'Aeli', cls: 'thornguard', level: 20 }, { name: 'Brin', cls: 'thornguard', level: 20 }], kills: 1, wipes: 0, streak: 1 }] };
    importSave((await decodeSave(JSON.stringify(bundle([elder])))).chars);
    const e = loadChars().find((x) => x.name === 'Elder')!;
    expect(e.version).toBe(SAVE_VERSION);
    expect(e.rivals[0].roster.map((m) => m.id)).toEqual(['1/Thorn Circle/0', '1/Thorn Circle/1']);
  });

  it('brings a hero from an old version up to date', async () => {
    const { race: _r, party: _p, ras: _a, specs: _s, ...rest } = hero('Old');
    const old = { ...rest, version: 1, cls: 'cleric' } as unknown as CharSave;
    importSave((await decodeSave(JSON.stringify(bundle([old])))).chars);
    const [c] = loadChars();
    expect(c.version).toBe(SAVE_VERSION);
    expect(c.race).toBeTruthy();
    expect(c.party).toEqual([]);
  });
});

it.each(['wizard', 'runecarver'] as const)('loads a pre-Hoarfrost %s and round-trips the new binding', async cls => {
  const old = World.newChar('Winter', cls === 'wizard' ? 0 : 2, cls, 7);
  old.level = 20;
  old.specs.frost = 15;
  old.hotbar[9] = 'hailstorm';
  saveChar(old);
  const w = new World(7, { headless: true, populate: false });
  const [loaded] = loadChars();
  expect(w.spawnPlayer(loaded).abilities).toContain('hoarfrost');
  expect(loaded.hotbar[9]).toBe('hailstorm');
  loaded.hotbar[8] = 'hoarfrost';
  importSave((await decodeSave(JSON.stringify(bundle([w.dump()])))).chars);
  expect(loadChars()[0].hotbar.slice(8, 10)).toEqual(['hoarfrost', 'hailstorm']);
});

describe('the realm chronicle in a save', () => {
  const cap = (key: string, keep: string, did?: string[]) => ({ key, kind: 'capture', campaign: 0, age: 3, keep, realm: 2, from: 0, ...(did ? { did } : {}) });

  it('goes with the war through a code and a file, cleaned of what the game would not write', async () => {
    const chronicle = { shared: [cap('cap:0:keep00:3', 'keep00')], heroes: { ada: [cap('cap:0:keep00:3', 'keep00', ['gate', 'there'])] } };
    const withIt: WarFile = { version: 2, seeds: { 7: { ...war.seeds[7], chronicle } as WarFile['seeds'][string] } };
    const b = bundle([hero()], withIt);
    expect((await decodeSave(await encodeCode(b))).war).toEqual(withIt);
    // a hand-edited one: an unknown keep, a credit nobody earns, a key twice
    const odd = { shared: [...chronicle.shared, cap('x', 'keepZ'), cap('cap:0:keep00:3', 'keep00')], heroes: { ada: [cap('cap:0:keep00:3', 'keep00', ['flew', 'there'])] } };
    const read = await decodeSave(JSON.stringify(bundle([hero()], { version: 2, seeds: { 7: { ...war.seeds[7], chronicle: odd } as WarFile['seeds'][string] } })));
    expect(read.war!.seeds[7].chronicle).toEqual({ shared: chronicle.shared, heroes: { ada: [cap('cap:0:keep00:3', 'keep00', ['there'])] } });
    // markup is refused as anywhere else
    await expect(decodeSave(JSON.stringify(bundle([hero()], { version: 2, seeds: { 7: { ...war.seeds[7], chronicle: { shared: [cap('<b>', 'keep00')], heroes: {} } } as WarFile['seeds'][string] } })))).rejects.toThrow(/damaged/);
  });

  it('on an import takes the imported world’s history and keeps the part of each hero who stays here', () => {
    saveWar(7, { owners: { keep00: 0 }, savedAt: 1, flips: [], works: {}, chronicle: { shared: [cap('here', 'keep01')], heroes: { stay: [cap('here', 'keep01', ['lord'])] } } as never });
    saveWar(8, { owners: { keep00: 1 }, savedAt: 1, flips: [], works: {}, chronicle: { shared: [cap('eight', 'keep10')], heroes: {} } as never });
    importSave([hero()], { version: 2, seeds: { 7: { owners: { keep00: 2 }, savedAt: 2, flips: [], works: {}, chronicle: { shared: [cap('came', 'keep00')], heroes: { came: [cap('came', 'keep00', ['there'])] } } as never } } });
    const seven = loadWar(7)!.chronicle!;
    expect(seven.shared.map((e) => e.key)).toEqual(['came']);
    expect(Object.keys(seven.heroes).sort()).toEqual(['came', 'stay']);
    // another world's is its own
    expect(loadWar(8)!.chronicle!.shared.map((e) => e.key)).toEqual(['eight']);
    // a war that came without one, onto a world that has none, still has none
    importSave([hero()], { version: 2, seeds: { 9: { owners: { keep00: 2 }, savedAt: 2, flips: [], works: {} } } });
    expect(loadWar(9)!.chronicle).toBeUndefined();
  });
});
