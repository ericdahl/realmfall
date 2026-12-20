import { beforeEach, describe, it, expect, vi } from 'vitest';
import { World } from '../src/game/world';
import { Rng } from '../src/game/rng';
import { driftWar, driftSeed } from '../src/game/warDrift';
import type { CharSave, Team } from '../src/game/types';
import { classFor } from '../src/game/data';
import { loadWar, resumeWar, saveWar, warRecord } from '../src/ui/save';

const START: Record<string, Team> = { keep00: 0, keep01: 0, keep10: 1, keep11: 1, keep20: 2, keep21: 2, keepC: -1 };

describe('the war kept between visits', () => {
  it('restores a snapshot onto a fresh world, garrisons and all', () => {
    const a = new World(7, { headless: true });
    const taken = a.keeps.find((k) => k.site.id === 'keep00')!;
    const crown = a.keeps.find((k) => k.site.id === 'keepC')!;
    a.war.lordSlain(a.get(taken.lordId)!, a.list.find((e) => e.kind === 'guard' && e.realm === 2)!);
    a.war.lordSlain(a.get(crown.lordId)!, a.list.find((e) => e.kind === 'guard' && e.realm === 1)!);
    const saved = a.war.snapshot();
    expect(saved.keep00).toBe(2);
    expect(saved.keepC).toBe(1);

    const b = new World(7, { headless: true });
    b.war.restore(saved);
    expect(b.war.snapshot()).toEqual(saved);
    for (const k of b.keeps) {
      expect(b.get(k.lordId)!.realm).toBe(k.owner);
      expect(b.get(k.doorId)!.realm).toBe(k.owner);
      for (const g of k.guardIds) expect(b.get(g)!.realm).toBe(k.owner);
    }
    // the vault stair follows Highcrown
    expect(b.highcrownOwner).toBe(1);
    expect(b.vaultAccessMessage()).toContain('Eldwyn');
  });

  it('ignores keeps and owners it does not know', () => {
    const w = new World(7, { headless: true });
    const before = w.war.snapshot();
    w.war.restore({ keepX: 1, keep00: 7 as Team });
    expect(w.war.snapshot()).toEqual(before);
  });

  it('drifts one keep for every twenty minutes away, at most twelve, the same way every time', () => {
    const at = (min: number, seed = 1) => driftWar(START, min, new Rng(driftSeed(7, seed)));
    expect(at(0).flips).toEqual([]);
    expect(at(19.9).flips).toEqual([]);
    expect(at(65).flips).toHaveLength(3);
    expect(at(60 * 24 * 30).flips).toHaveLength(12);
    expect(at(65)).toEqual(at(65));
    // each flip takes a keep from whoever held it, and the result is what the flips say
    const { owners, flips } = at(60 * 5);
    const walk = { ...START };
    for (const f of flips) {
      expect(walk[f.keep]).toBe(f.from);
      expect(f.to).not.toBe(f.from);
      walk[f.keep] = f.to;
    }
    expect(owners).toEqual(walk);
    // the input is left alone
    expect(START.keep00).toBe(0);
  });

  it('favours the realm that holds least', () => {
    // Valmora holds nothing, Eldwyn one, Hroth the rest
    const lopsided: Record<string, Team> = { keep00: 2, keep01: 2, keep10: 1, keep11: 2, keep20: 2, keep21: 2, keepC: 2 };
    const takers = [0, 0, 0];
    for (let s = 0; s < 600; s++) takers[driftWar(lopsided, 20, new Rng(driftSeed(7, s * 1000))).flips[0].to as number]++;
    expect(takers[0]).toBeGreaterThan(takers[1]);
    expect(takers[1]).toBeGreaterThan(takers[2]);
    // a realm takes the keep nearest its own gate first: Valmora its own lost keeps
    const first = driftWar(lopsided, 20, new Rng(3));
    if (first.flips[0].to === 0) expect(first.flips[0].keep.startsWith('keep0')).toBe(true);
  });

  it('brings a hero’s rival company back, the same people in the same places, into a restored or a fresh war', () => {
    const a = new World(7, { headless: true, populate: false });
    const p = a.spawnPlayer(World.newChar('Quarry', 0, 'warden', 3));
    const co = a.war.spawnBand(2, 'elite');
    const people = co.members.map((id) => a.get(id)!);
    a.kill(p, people[2]);
    const ch = JSON.parse(JSON.stringify(a.char)) as CharSave;
    const saved = a.war.snapshot();
    for (const war of [saved, null]) {
      const b = new World(11, { headless: true, populate: false });
      if (war) b.war.restore(war);
      b.spawnPlayer(JSON.parse(JSON.stringify(ch)) as CharSave);
      const back = b.war.spawnBand(2, 'elite').members.map((id) => b.get(id)!);
      expect(back.map((e) => [e.rival, e.name])).toEqual(people.map((e) => [e.rival, e.name]));
      expect(b.char!.rivals[0].roster[2]).toMatchObject({ id: people[2].rival, beat: 1 });
    }
  });

  it('runs on from a restored war', () => {
    const w = new World(7, { headless: true });
    const { owners } = driftWar(w.war.snapshot(), 60 * 4, new Rng(driftSeed(7, 123)));
    w.war.restore(owners);
    expect(() => w.run(300)).not.toThrow();
  }, 60000);
});

describe('the chronicle kept with the war', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
  });
  const MIN = 60000, T0 = 1_000_000_000_000;

  /** Opens the world as the page does: from what this browser saved for its seed, if anything, saved again at once. */
  function open(seed: number, now: number, hero?: string) {
    const w = new World(seed, { headless: true });
    if (hero) w.spawnPlayer(World.newChar(hero, 2, classFor(2, 'tank'), seed));
    const saved = loadWar(seed);
    const news = saved ? resumeWar(w, saved, now) : [];
    saveWar(seed, warRecord(w, news, now));
    return w;
  }
  /** The hero's realm takes a keep with the hero standing by it. */
  function take(w: World, id: string) {
    const k = w.keeps.find((kk) => kk.site.id === id)!;
    Object.assign(w.player!, { x: k.site.x, z: k.site.z });
    w.war.lordSlain(w.get(k.lordId)!, w.player!);
  }

  it('keeps each world\'s apart, and tells an absence once however often the page is opened', () => {
    const a = open(7, T0, 'Ada');
    take(a, 'keep00');
    saveWar(7, warRecord(a, [], T0));
    const b = open(8, T0, 'Brann');
    take(b, 'keep10');
    saveWar(8, warRecord(b, [], T0));

    // an hour and five minutes away: three keeps change hands
    const back = open(7, T0 + 65 * MIN);
    const c = back.chronicle;
    expect(c.shared.map((e) => e.kind)).toEqual(['capture', 'report', 'report', 'report']);
    expect(Object.values(c.heroes).map((l) => l.map((e) => e.keep))).toEqual([['keep00']]);
    const once = JSON.stringify(loadWar(7)!.chronicle);
    // opened again a minute later, and again, and again: nothing new, nothing twice
    for (let i = 1; i <= 3; i++) open(7, T0 + (65 + i) * MIN);
    expect(JSON.stringify(loadWar(7)!.chronicle)).toBe(once);
    // the other world's chronicle is its own
    expect(loadWar(8)!.chronicle!.shared.map((e) => e.keep)).toEqual(['keep10']);
  });

  it('starts an older save\'s chronicle with the captures it has still to tell, and no more', () => {
    saveWar(7, { owners: new World(7, { headless: true }).war.snapshot(), savedAt: T0, flips: [{ keep: 'keep00', from: 0, to: 2 }], works: {} });
    open(7, T0 + MIN);
    expect(loadWar(7)!.chronicle!.shared.map((e) => [e.kind, e.keep, e.realm])).toEqual([['report', 'keep00', 2]]);
    // still untold, it is not written again
    open(7, T0 + 2 * MIN);
    expect(loadWar(7)!.flips).toHaveLength(1);
    expect(loadWar(7)!.chronicle!.shared).toHaveLength(1);
    // a save with no flips starts with nothing
    store.clear();
    saveWar(7, { owners: new World(7, { headless: true }).war.snapshot(), savedAt: T0, flips: [], works: {} });
    expect(open(7, T0 + MIN).chronicle).toMatchObject({ shared: [], heroes: {} });
  });
});
