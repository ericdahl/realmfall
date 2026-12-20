import { describe, it, expect } from 'vitest';
import { DAY_SECONDS, World } from '../src/game/world';
import { BOSSES, MOB_BY_ID, NAMED } from '../src/game/data';
import { DUNGEONS } from '../src/game/dungeon';
import { BAG_SIZE, makeItem } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import { cleanOrigin, dropOrigin, heroDay, itemHistory, originText, sourceText, type ItemOrigin } from '../src/game/provenance';
import { escapeHtml, historyHtml } from '../src/ui/history';
import type { Entity } from '../src/game/types';

type Inner = { loot(d: Entity, con: string): void };

/** A level 20 hero on their twelfth day, standing in the Cinder Vault beside its Keeper of Coals. */
function vault(heroic = false) {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Bearer', 0, 'warden', 7);
  ch.level = 20;
  ch.specs = autoSpec('warden', 20, BUILDS.warden[0]);
  ch.played = DAY_SECONDS * 11 + 30;
  const dg = DUNGEONS.find((d) => d.id === 'cinder_vault')!;
  ch.x = dg.ox; ch.z = dg.oz;
  w.spawnPlayer(ch);
  w.heroic = heroic;
  const keeper = () => {
    const b = BOSSES.cinder_keeper;
    const m = w.add(w.makeMob(MOB_BY_ID[b.mob], 18, dg.ox + 1, dg.oz, undefined, { boss: b }));
    m.dungeon = dg.id;
    return m;
  };
  return { w, ch, keeper, inner: w as unknown as Inner };
}

describe('where an item was won', () => {
  it('a drop says what it came from, where and on which day of the hero’s', () => {
    const { w, ch, keeper, inner } = vault();
    const before = ch.bag.length;
    // a lieutenant drops on every kill (a Superior or an Artifact), so the record can be read off the new piece
    inner.loot(keeper(), 'orange');
    const got = ch.bag.slice(before);
    expect(got.length).toBeGreaterThan(0);
    for (const it of got) expect(it.origin).toEqual({ src: 'boss:cinder_keeper', at: 'The Cinder Vault', day: 12 });
    expect(originText(got[0].origin!)).toBe('Won from the Keeper of Coals · The Cinder Vault · day 12');
    expect(w.heroic).toBe(false);
  });

  it('a Heroic drop says so', () => {
    const { ch, keeper, inner } = vault(true);
    const before = ch.bag.length;
    inner.loot(keeper(), 'orange');
    const it = ch.bag[before];
    expect(it.origin).toMatchObject({ src: 'boss:cinder_keeper', heroic: true });
    expect(originText(it.origin!)).toBe('Won from the Keeper of Coals · The Cinder Vault (Heroic) · day 12');
  });

  it('two copies from two kills keep stories of their own', () => {
    const { ch, keeper, inner } = vault();
    const before = ch.bag.length;
    inner.loot(keeper(), 'orange');
    ch.played += DAY_SECONDS * 3;
    inner.loot(keeper(), 'orange');
    const got = ch.bag.slice(before);
    const first = got.find((it) => it.origin?.day === 12)!, later = got.find((it) => it.origin?.day === 15)!;
    expect(first && later).toBeTruthy();
    expect(first.origin).not.toBe(later.origin);
    later.origin!.at = 'Elsewhere';
    expect(first.origin!.at).toBe('The Cinder Vault');
  });

  it('a full backpack loses the drop and writes no history on anything', () => {
    const { ch, keeper, inner } = vault();
    while (ch.bag.length < BAG_SIZE) ch.bag.push(makeItem(new Rng(ch.bag.length + 1), 'warden', 5, { slot: 'hands' }));
    const was = JSON.stringify(ch.bag);
    inner.loot(keeper(), 'orange');
    expect(JSON.stringify(ch.bag)).toBe(was);
    expect(ch.bag.some((it) => it.origin)).toBe(false);
  });

  it('writing the record draws nothing from the world’s dice', () => {
    const { w, keeper } = vault();
    const k = keeper();
    const state = JSON.stringify(w.rng);
    dropOrigin(w, k);
    expect(JSON.stringify(w.rng)).toBe(state);
  });

  it('a merchant’s piece says it was bought, and where', () => {
    const w = new World(7, { headless: true, populate: false });
    const ch = World.newChar('Buyer', 0, 'warden', 7);
    ch.copper = 1e6;
    w.spawnPlayer(ch);
    const it = makeItem(new Rng(4), 'warden', 1, { slot: 'feet' });
    expect(w.buy(it)).toBe(true);
    const bought = ch.bag.at(-1)!;
    expect(bought.origin?.src).toBe('shop');
    expect(it.origin).toBeUndefined();
    expect(originText(bought.origin!)).toMatch(/^Bought from a merchant · .+ · day 1$/);
  });

  it('names each kind of source in plain words', () => {
    const o = (src: string, extra: Partial<ItemOrigin> = {}): ItemOrigin => ({ src, day: 3, ...extra });
    expect(sourceText(o('boss:ash_sentinel'))).toBe('Won from the Ash Sentinel');
    expect(sourceText(o('boss:sexton_mord'))).toBe('Won from Sexton Mord');
    expect(sourceText(o(`named:${NAMED[0].name}`))).toBe(`Won from ${NAMED[0].name}`);
    expect(sourceText(o('mob:grey_wolf'))).toBe('Won from a grey wolf');
    expect(sourceText(o('mob:grey_wolf:frenzied'))).toBe('Won from a frenzied grey wolf');
    expect(sourceText(o('mob:ice_wolf'))).toMatch(/^Won from an? /);
    expect(sourceText(o('company:2', { name: 'Iron Wolves' }))).toBe('Won from the captain of the Iron Wolves');
    expect(sourceText(o('task:bounty'))).toBe('A bounty’s reward');
    expect(sourceText(o('shop'))).toBe('Bought from a merchant');
  });

  it('a source this version doesn’t know reads as unknown, and markup in a saved name is shown as text', () => {
    for (const src of ['boss:nobody', 'named:Nobody', 'mob:nothing', 'company:1', 'task:none', 'portal:7', ':']) {
      expect(sourceText({ src, day: 1 }), src).toBe('Won from an unknown foe');
    }
    const it = makeItem(new Rng(2), 'warden', 10, { rarity: 3 });
    it.origin = { src: 'boss:nobody', at: '<img src=x onerror=alert(1)>', day: 4 };
    expect(historyHtml(it)).not.toContain('<img');
    expect(historyHtml(it)).toContain(escapeHtml('<img src=x onerror=alert(1)>'));
  });

  it('a piece from before this was kept says so only when it is worth asking after', () => {
    const plain = makeItem(new Rng(2), 'warden', 10, { rarity: 0 });
    const art = makeItem(new Rng(2), 'warden', 10, { rarity: 3 });
    expect(itemHistory(plain)).toBeNull();
    expect(itemHistory(art)).toBe('Where it was won wasn’t written down');
    expect(historyHtml(plain)).toBe('');
  });

  it('a saved record is kept as written when it makes sense, and dropped when it doesn’t', () => {
    const odd = { src: 'portal:7', at: 'Somewhere New', name: 'The Unheard-of', heroic: true, day: 40 };
    expect(cleanOrigin(JSON.parse(JSON.stringify(odd)))).toEqual(odd);
    expect(cleanOrigin({ src: 'shop', day: 'yesterday', at: 5, heroic: 'yes' })).toEqual({ src: 'shop', day: 1 });
    for (const bad of [null, 'boss:cinder_keeper', 7, [], {}, { src: '' }, { src: 3, day: 2 }]) expect(cleanOrigin(bad)).toBeUndefined();
    expect(heroDay(0)).toBe(1);
    expect(heroDay(DAY_SECONDS - 1)).toBe(1);
    expect(heroDay(DAY_SECONDS)).toBe(2);
  });
});
