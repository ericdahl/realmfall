import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { DOOR_HP } from '../src/game/war';
import { KEEP_PERKS, hasPerk, perksOf, perkSite, type PerkId } from '../src/game/perks';
import { shopPrice } from '../src/game/items';
import { sightAt, SIGHT_R } from '../src/game/spotting';
import type { Team } from '../src/game/types';

const keep = (w: World, site: string) => w.keeps.find((k) => k.site.id === site)!;
const give = (w: World, id: PerkId, realm: Team) => { keep(w, perkSite(id)).owner = realm; };

function hero(realm: 0 | 1 | 2 = 0, level = 10) {
  const w = new World(7, { headless: true });
  const ch = World.newChar('Perky', realm, realm === 0 ? 'warden' : realm === 1 ? 'thornguard' : 'huskarl', 7);
  ch.level = level;
  w.spawnPlayer(ch);
  return w;
}

describe('keep perks', () => {
  it('gives each of the six keeps one perk, and Highcrown none', () => {
    expect(Object.keys(KEEP_PERKS).sort()).toEqual(['keep00', 'keep01', 'keep10', 'keep11', 'keep20', 'keep21']);
    expect(new Set(Object.values(KEEP_PERKS).map((p) => p.id)).size).toBe(6);
    expect(KEEP_PERKS.keepC).toBeUndefined();
  });

  it('belongs to whoever holds the keep, and goes with it', () => {
    const w = new World(7, { headless: true });
    for (const [site, perk] of Object.entries(KEEP_PERKS)) {
      const owner = keep(w, site).owner;
      expect(hasPerk(w, owner, perk.id)).toBe(true);
      for (const r of [0, 1, 2, -1] as Team[]) if (r !== owner) expect(hasPerk(w, r, perk.id)).toBe(false);
      keep(w, site).owner = ((owner as number) + 1) % 3 as Team;
      expect(hasPerk(w, owner, perk.id)).toBe(false);
    }
    give(w, 'hunters', -1);
    expect(hasPerk(w, -1, 'hunters')).toBe(false);
    expect(perksOf(new World(7, { headless: true }), 0).map((p) => p.id)).toEqual(['forges', 'watchfires']);
  });

  it('Harrow forges: the Merchant asks 10% less, and charges what it asks', () => {
    const w = hero(0);
    const ch = w.char!;
    const item = w.shopStock()[0];
    give(w, 'forges', 1);
    expect(w.priceOf(item)).toBe(shopPrice(item));
    give(w, 'forges', 0);
    const price = w.priceOf(item);
    expect(price).toBe(Math.round(shopPrice(item) * 0.9));
    expect(w.priceOf('health')).toBe(Math.round(w.potionPrice('health') * 0.9));
    ch.copper = 1e6;
    w.buy(item);
    expect(ch.copper).toBe(1e6 - price);
    w.buy('health');
    expect(ch.copper).toBe(1e6 - price - w.priceOf('health'));
  });

  it('Moss healers: a fallen hero rises with 85% health and power, 60% without', () => {
    const w = hero(1);
    const p = w.player!;
    const die = () => { p.hp = 0; p.dead = true; w.release(); };
    give(w, 'healers', 1);
    die();
    expect(p.hp).toBe(Math.round(p.maxHp * 0.85));
    give(w, 'healers', 2);
    die();
    expect(p.hp).toBe(Math.round(p.maxHp * 0.6));
  });

  it('Thorn hedges: a gate built for the holder has a quarter more health', () => {
    const w = new World(7, { headless: true });
    give(w, 'hedges', 2);
    expect(w.war.gateHp(2)).toBe(Math.round(DOOR_HP * 1.25));
    expect(w.war.gateHp(0)).toBe(DOOR_HP);
    expect(w.war.gateHp(-1)).toBe(DOOR_HP);
    // a keep handed to Hroth is garrisoned with the stronger gate; its old owner's gates stay as they were
    const k = keep(w, 'keep00');
    k.owner = 2;
    (w.war as unknown as { garrison(k: unknown, full: boolean): void }).garrison(k, true);
    expect(w.get(k.doorId)!.maxHp).toBe(Math.round(DOOR_HP * 1.25));
    expect(w.get(keep(w, 'keep01').doorId)!.maxHp).toBe(DOOR_HP);
  });

  it('Watchfires: the holder sees farther, for the minimap', () => {
    const w = hero(0);
    const p = w.player!;
    // a clear noon: sight is its full 90 m
    while (sightAt(w, 0, 0) < SIGHT_R - 0.5) w.t += 37;
    const foe = w.list.find((e) => e.kind === 'guard' && e.realm === 2)!;
    // nobody else of Valmora about, and no keep of Valmora's watching
    for (const e of w.list) if (e.realm === 0 && e !== p) e.dead = true;
    for (const k of w.keeps) if (k.owner === 0) k.owner = 1;
    const seenFrom = (watch: boolean) => {
      give(w, 'watchfires', watch ? 0 : 1);
      let n = 0;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        p.x = foe.x + Math.cos(a) * 105; p.z = foe.z + Math.sin(a) * 105;
        (w as unknown as { rebuildGrid(): void }).rebuildGrid();
        if (w.spotted(0, foe)) n++;
      }
      return n;
    };
    expect(seenFrom(false)).toBe(0);
    expect(seenFrom(true)).toBeGreaterThan(0);
  });

  it('Jarnfell levy: the holder\'s warbands march out one stronger', () => {
    const first = (swap: boolean) => {
      const w = new World(7, { headless: true });
      // swap Jarnfell for Dun Harrow so every realm still holds two
      if (swap) { keep(w, 'keep20').owner = 0; keep(w, 'keep00').owner = 2; }
      const war = w.war as unknown as { nextBand: number[]; nextRoam: number[]; director(): void };
      war.nextBand = [1e9, 1e9, 0];
      war.nextRoam = [1e9, 1e9, 1e9];
      const sizes: number[] = [];
      const spawn = w.war.spawnBand.bind(w.war);
      w.war.spawnBand = (realm, kind, size) => { sizes.push(size ?? -1); return spawn(realm, kind, size); };
      war.director();
      return sizes[0];
    };
    expect(first(false)).toBe(first(true) + 1);
  });

  it('Wolfmark hunters: a tenth more realm points from kills', () => {
    const rpFor = (hunters: boolean) => {
      const w = hero(2, 20);
      give(w, 'hunters', hunters ? 2 : 0);
      const p = w.player!;
      const foe = w.list.find((e) => e.kind === 'soldier' || (e.kind === 'guard' && e.realm === 0))!;
      foe.dmgBy.set(p.id, foe.maxHp);
      const before = w.char!.rp;
      (w as unknown as { reward(d: unknown, k: unknown): void }).reward(foe, p);
      return w.char!.rp - before;
    };
    const plain = rpFor(false);
    expect(plain).toBeGreaterThan(0);
    expect(rpFor(true)).toBe(Math.round(plain * 1.1));
  });
});
