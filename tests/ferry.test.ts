import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/game/world';
import { BUILDS, autoSpec } from '../src/game/specs';
import { classFor } from '../src/game/data';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { JETTY, REALM_DEFS, WATER_Y, sectorOf, siteById, type RealmId } from '../src/game/geo';
import { isleDock, planFerries } from '../src/game/ferry';
import { ISLE_ARRIVAL, ISLE_DEEP, inIsles, isleHeight, previewIsles } from '../src/game/isles';
import { importSave, loadChars } from '../src/ui/save';
import { bundle, decodeSave, encodeCode } from '../src/ui/transfer';
import type { CharSave } from '../src/game/types';

/** A level-20 hero of this realm with `hired` companions, standing on their realm's ferry. */
function party(seed: number, realm: RealmId, hired = 3) {
  const w = new World(seed, { headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Sailor', realm, cls, seed);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 20, { slot: s, rarity: 1 });
  ch.copper = 1e6;
  const p = w.spawnPlayer(ch);
  for (const r of (['healer', 'caster', 'archer'] as const).slice(0, hired)) expect(w.hire(r)).toBeNull();
  const f = w.ferries[realm];
  p.x = f.x;
  p.z = f.z;
  w.gatherParty(false);
  return { w, p, ch, f };
}

/** What a trip must not change: the hero's things, purse and company. */
const holdings = (ch: CharSave) => JSON.stringify({ equip: ch.equip, bag: ch.bag, copper: ch.copper, party: ch.party, level: ch.level, xp: ch.xp, realm: ch.realm });

afterEach(() => previewIsles(false));

describe('the ferries', () => {
  for (const seed of [7, 1234, 99, 31337, 5, 2024]) {
    it(`give every realm one departure on its own shore (seed ${seed})`, () => {
      const w = new World(seed, { headless: true });
      expect(w.ferries.map((f) => f.realm)).toEqual(REALM_DEFS.map((r) => r.id));
      for (const f of w.ferries) {
        const j = f.jetty;
        if (j) {
          // the realm's own jetty nearest its town, boarded from its deck
          expect(w.geo.jetties).toContain(j);
          expect(j.realm).toBe(f.realm);
          expect(w.geo.standY(f.x, f.z)).toBeCloseTo(WATER_Y + JETTY.deck, 1);
        }
        expect(sectorOf(f.x, f.z)).toBe(f.realm);
        // home is dry land in the realm, a short walk from the boat
        expect(w.geo.height(f.home.x, f.home.z)).toBeGreaterThan(WATER_Y + 0.05);
        expect(sectorOf(f.home.x, f.home.z)).toBe(f.realm);
        expect(w.geo.zoneAt(f.home.x, f.home.z).kind, 'home country, not the frontier').toBe('home');
        expect(Math.hypot(f.home.x - f.x, f.home.z - f.z)).toBeLessThan(16);
      }
    });
  }

  it('fall back to a post at the edge of town where a realm has no jetty', () => {
    const w = new World(7, { headless: true });
    const ferries = planFerries(w.geo, w.geo.jetties.filter((j) => j.realm !== 1));
    expect(ferries[0].jetty).not.toBeNull();
    const f = ferries[1], town = siteById('town1');
    expect(f.jetty).toBeNull();
    expect(Math.hypot(f.x - town.x, f.z - town.z)).toBeLessThan(25);
    expect(w.geo.height(f.x, f.z)).toBeGreaterThan(WATER_Y + 0.2);
    expect(w.geo.height(f.home.x, f.home.z)).toBeGreaterThan(WATER_Y + 0.2);
    // and a hero of that realm sails from it and back to it
    previewIsles();
    w.ferries = ferries;
    const ch = World.newChar('Post', 1, classFor(1, 'tank'), 7);
    const p = w.spawnPlayer(ch);
    p.x = f.x; p.z = f.z;
    expect(w.ferryNear()).toMatchObject({ ferry: 'out', realm: 1 });
    expect(w.toIsles()).toBeNull();
    expect(w.fromIsles()).toBeNull();
    expect(Math.hypot(p.x - f.home.x, p.z - f.home.z)).toBeLessThan(0.01);
  });

  for (const seed of [7, 1234, 99, 31337, 5]) {
    it(`moor the boat home just below the landing (seed ${seed})`, () => {
      const d = isleDock(seed);
      expect(inIsles(d.x, d.z)).toBe(true);
      expect(Math.hypot(d.x - ISLE_ARRIVAL.x, d.z - ISLE_ARRIVAL.z)).toBeLessThan(35);
      // a hero can stand where they board, and the boat floats
      expect(isleHeight(d.x, d.z, seed)).toBeGreaterThan(ISLE_DEEP);
      expect(isleHeight(d.boat.x, d.boat.z, seed)).toBeLessThan(WATER_Y - 1);
    });
  }

  it('stay shut, and show no ferry, until the isles open', () => {
    const { w } = party(7, 0, 0);
    expect(w.ferryNear()).toBeNull();
    expect(w.interactable()).not.toMatchObject({ ferry: 'out' });
    expect(w.toIsles()).toMatch(/No ship/);
  });

  for (const realm of [0, 1, 2] as RealmId[]) {
    for (const hired of [0, 3]) {
      it(`take a realm ${realm} hero with ${hired} companions there and back`, () => {
        previewIsles();
        const { w, p, ch, f } = party(7, realm, hired);
        const kept = holdings(ch);
        expect(w.interactable()).toMatchObject({ ferry: 'out', realm });
        expect(w.toIsles()).toBeNull();
        expect(inIsles(p.x, p.z)).toBe(true);
        expect(w.zoneAt(p.x, p.z).name).toBe('Ashfall Landing');
        expect(w.companions()).toHaveLength(hired);
        for (const c of w.companions()) expect(inIsles(c.x, c.z), c.name).toBe(true);
        // a second press does nothing more
        expect(w.toIsles()).toBeNull();
        expect(w.companions()).toHaveLength(hired);
        // the boat home is a short walk from the landing
        expect(w.ferryNear()).toBeNull();
        p.x = w.isleDock.x; p.z = w.isleDock.z;
        expect(w.interactable()).toMatchObject({ ferry: 'home' });
        expect(w.fromIsles()).toBeNull();
        expect(Math.hypot(p.x - f.home.x, p.z - f.home.z)).toBeLessThan(0.01);
        expect(w.zoneAt(p.x, p.z).kind).toBe('home');
        expect(w.fromIsles()).toBeNull();
        expect(w.companions()).toHaveLength(hired);
        expect(new Set(w.list.map((e) => e.id)).size).toBe(w.list.length);
        for (const c of w.companions()) expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(10);
        expect(holdings(ch)).toBe(kept);
      });
    }
  }

  it('bring a hero home to their own realm, whichever ferry they took', () => {
    previewIsles();
    const { w, p } = party(1234, 2, 0);
    const foreign = w.ferries[0];
    p.x = foreign.x; p.z = foreign.z;
    expect(w.toIsles()).toBeNull();
    expect(w.fromIsles()).toBeNull();
    const home = w.ferries[2].home;
    expect(Math.hypot(p.x - home.x, p.z - home.z)).toBeLessThan(0.01);
  });

  it('refuse the dead and anyone in a fight, and leave them where they were', () => {
    previewIsles();
    const { w, p } = party(7, 0);
    const at = { x: p.x, z: p.z };
    p.lastCombat = w.t;
    expect(w.toIsles()).toMatch(/combat/);
    expect({ x: p.x, z: p.z }).toEqual(at);
    p.lastCombat = -99;
    p.dead = true;
    expect(w.ferryNear()).toBeNull();
    expect(w.toIsles()).toMatch(/dead/);
    expect({ x: p.x, z: p.z }).toEqual(at);
    p.dead = false;
    expect(w.toIsles()).toBeNull();
    p.lastCombat = w.t;
    expect(w.fromIsles()).toMatch(/combat/);
    expect(inIsles(p.x, p.z)).toBe(true);
  });

  it('carry nothing across: no fight, cast, target or warband, and fallen companions back up', () => {
    previewIsles();
    const { w, p } = party(7, 0);
    const [first] = w.companions();
    first.hp = 0;
    first.dead = true;
    first.deadAt = w.t;
    p.target = first.id;
    p.attacking = true;
    p.cast = { ability: 'x', start: w.t, end: w.t + 2, target: null } as unknown as typeof p.cast;
    expect(w.toIsles()).toBeNull();
    expect(p.target).toBeNull();
    expect(p.attacking).toBe(false);
    expect(p.cast).toBeNull();
    expect(w.companions()).toHaveLength(3);
    for (const c of w.companions()) {
      expect(c.dead).toBe(false);
      expect(c.cast).toBeNull();
      expect(inIsles(c.x, c.z)).toBe(true);
    }
  });

  it('wake a fallen hero at the landing, a short walk from the boat home', () => {
    previewIsles();
    const { w, p } = party(7, 0);
    expect(w.toIsles()).toBeNull();
    p.x += 60;
    p.hp = 0;
    p.dead = true;
    w.release();
    expect(Math.hypot(p.x - ISLE_ARRIVAL.x, p.z - ISLE_ARRIVAL.z)).toBeLessThan(0.01);
    expect(Math.hypot(p.x - w.isleDock.x, p.z - w.isleDock.z)).toBeLessThan(35);
  });
});

describe('a hero saved on the isles', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => { store.delete(k); },
      setItem: (k: string, v: string) => { store.set(k, v); },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('wakes there again, through a reload and an export and import, with their company', async () => {
    previewIsles();
    const { w, ch } = party(7, 1);
    expect(w.toIsles()).toBeNull();
    const kept = holdings(ch);
    const save = JSON.parse(JSON.stringify(w.dump())) as CharSave;
    const moved = await decodeSave(await encodeCode(bundle([save])));
    importSave(moved.chars);
    const [back] = loadChars();
    const w2 = new World(7, { headless: true });
    const p2 = w2.spawnPlayer(back);
    expect(inIsles(p2.x, p2.z)).toBe(true);
    expect(w2.companions()).toHaveLength(3);
    for (const c of w2.companions()) expect(inIsles(c.x, c.z), c.name).toBe(true);
    expect(holdings(back)).toBe(kept);
    // and can sail home from there
    p2.x = w2.isleDock.x; p2.z = w2.isleDock.z;
    expect(w2.fromIsles()).toBeNull();
    expect(sectorOf(p2.x, p2.z)).toBe(1);
  });

  it('wakes at the landing if the save put them out in deep water', () => {
    previewIsles();
    const w = new World(7, { headless: true });
    const ch = World.newChar('Adrift', 0, classFor(0, 'tank'), 7);
    ch.x = ISLE_ARRIVAL.x - 300;
    ch.z = ISLE_ARRIVAL.z + 300;
    expect(inIsles(ch.x, ch.z)).toBe(true);
    expect(isleHeight(ch.x, ch.z, 7)).toBeLessThan(ISLE_DEEP);
    const p = w.spawnPlayer(ch);
    expect(Math.hypot(p.x - ISLE_ARRIVAL.x, p.z - ISLE_ARRIVAL.z)).toBeLessThan(0.01);
    expect(Math.hypot(ch.x - ISLE_ARRIVAL.x, ch.z - ISLE_ARRIVAL.z)).toBeLessThan(0.01);
  });

  it('can always sail home, even if the isles shut behind them', () => {
    previewIsles();
    const { w, p } = party(7, 0);
    expect(w.toIsles()).toBeNull();
    previewIsles(false);
    // still there this session: the boat home still sails
    expect(w.fromIsles()).toBeNull();
    expect(inIsles(p.x, p.z)).toBe(false);
  });
});

