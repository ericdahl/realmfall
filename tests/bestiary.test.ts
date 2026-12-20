import { describe, expect, it } from 'vitest';
import { BOSSES, MOB_BY_ID } from '../src/game/data';
import {
  BEAST_SIGHT, MAX_MOVES, beastInfo, beastKey, beastRegions, cleanBestiary, findBeasts, moveText, shownMoves, type Bestiary,
} from '../src/game/bestiary';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

/** A level-12 warden alone on open ground in Valmora, with nobody else about. */
const hero = (name = 'Ada', w = new World(70, { populate: false, headless: true })) => {
  const ch = World.newChar(name, 0, 'warden', 70);
  ch.level = 12;
  ch.copper = 100000;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  w.run(0.5);
  return { w, ch, p };
};

/** A creature of a kind, `d` metres east of the hero, minding its own business. */
const near = (w: World, p: Entity, id: string, d: number, opts: { named?: string; level?: number } = {}) => {
  const m = w.add(w.makeMob(MOB_BY_ID[id], opts.level ?? p.level, p.x + d, p.z, opts.named));
  m.ai.mode = 'idle';
  m.respawn = undefined;
  return m;
};

const book = (w: World) => w.char!.bestiary;
const newLines = (w: World) => w.logs.filter((l) => l.text.startsWith('New in your bestiary')).map((l) => l.text);

describe('meeting a creature', () => {
  it('writes a kind down the first time the hero sees it, with the region and day, and only once', () => {
    const { w, p } = hero();
    expect(book(w)).toEqual({});
    near(w, p, 'grey_wolf', 25);
    near(w, p, 'grey_wolf', 28);
    w.run(1);
    const r = book(w)['mob:grey_wolf'];
    expect(r).toEqual({ at: w.geo.zoneAt(p.x + 25, p.z).name, day: 1, kills: 0 });
    expect(r.at).not.toBe('');
    w.run(2);
    expect(newLines(w)).toEqual(['New in your bestiary: the grey wolf. (N)']);
  });

  it('does not count a creature too far off, nor one behind a wall the hero hasn’t seen past', () => {
    const { w, p } = hero();
    near(w, p, 'boar', BEAST_SIGHT + 15);
    w.run(2);
    expect(book(w)['mob:boar']).toBeUndefined();
    // walking up to it is what writes it down
    p.x += 30;
    w.run(1);
    expect(book(w)['mob:boar']).toBeDefined();
  });

  it('keeps an invisible stalker out of the book until it shows itself', () => {
    const { w, p } = hero();
    const spider = near(w, p, 'trapdoor_spider', 14);
    expect(spider.stealthed).toBe(true);
    w.run(2);
    expect(book(w)['mob:trapdoor_spider']).toBeUndefined();
    // it comes out of hiding in front of the hero: seen, and seen waiting and bursting out
    w.unhide(spider);
    spider.cds['burrow:pounce'] = 1;
    w.run(0.6);
    expect(book(w)['mob:trapdoor_spider']).toBeDefined();
    expect(book(w)['mob:trapdoor_spider'].moves).toContain('lurks');
  });

  it('writes a named creature on a page of its own, apart from its kind, and a search for the kind finds both', () => {
    const { w, p } = hero();
    near(w, p, 'grey_wolf', 25, { named: 'Old Greyjaw' });
    w.run(1);
    expect(Object.keys(book(w))).toEqual(['named:Old Greyjaw']);
    near(w, p, 'grey_wolf', 30);
    w.run(1);
    expect(Object.keys(book(w)).sort()).toEqual(['mob:grey_wolf', 'named:Old Greyjaw']);
    expect(beastInfo('named:Old Greyjaw')).toMatchObject({ name: 'Old Greyjaw', kind: 'named', base: { id: 'grey_wolf' } });
    expect(findBeasts(book(w), { q: 'wolf', at: '', won: 'all' }).map((x) => x.info.name)).toEqual(['grey wolf', 'Old Greyjaw']);
    expect(findBeasts(book(w), { q: 'GREYJAW', at: '', won: 'all' }).map((x) => x.info.name)).toEqual(['Old Greyjaw']);
  });

  it('leaves out what is not a creature of its own: a boss’s mirror image, a briar', () => {
    const { w, p } = hero();
    const image = near(w, p, 'ice_wraith', 20);
    image.boss = 'pale_seer';
    image.image = 999;
    const briar = near(w, p, 'briar', 22);
    briar.briar = p.id;
    expect(beastKey(image)).toBeNull();
    expect(beastKey(briar)).toBeNull();
    w.run(1);
    expect(book(w)).toEqual({});
  });
});

describe('kills', () => {
  it('counts a revived skeleton once: one kind, one kill, and the rising seen', () => {
    const { w, p } = hero();
    const bones = near(w, p, 'skeleton', 6);
    w.run(0.6);
    w.kill(bones, p);
    expect(book(w)['mob:skeleton'].kills).toBe(1);
    w.run(4);
    const risen = w.list.find((e) => e.mob?.id === 'skeleton' && !e.dead)!;
    expect(risen.rose).toBe(true);
    expect(book(w)['mob:skeleton'].moves).toContain('rises');
    w.kill(risen, p);
    expect(book(w)['mob:skeleton'].kills).toBe(1);
    expect(newLines(w)).toHaveLength(1);
  });

  it('counts a companion’s kill as the party’s, but not one the party had no hand in', () => {
    const { w, p } = hero();
    expect(w.hire('tank')).toBeNull();
    const [tank] = w.companions();
    w.run(0.5);
    const wolf = near(w, p, 'grey_wolf', 8);
    wolf.dmgBy.set(tank.id, 50);
    w.kill(wolf, tank);
    expect(book(w)['mob:grey_wolf'].kills).toBe(1);
    // a passing guard's kill, with no blow from the party: no credit, and so no count
    const guard = w.add(w.makeCombatant('guard', 'warden', 0, 18, p.x + 30, p.z + 30, 'Gate Guard'));
    const boar = near(w, p, 'boar', 12);
    boar.dmgBy.set(guard.id, 80);
    w.kill(boar, guard);
    expect(book(w)['mob:boar']?.kills ?? 0).toBe(0);
  });

  it('writes down a kind the party killed out of the hero’s sight, and counts it', () => {
    const { w, p } = hero();
    const far = near(w, p, 'boar', BEAST_SIGHT + 40);
    far.dmgBy.set(p.id, 100);
    w.kill(far, p);
    expect(book(w)['mob:boar']).toMatchObject({ kills: 1 });
  });
});

describe('moves', () => {
  it('writes down an ability the hero watches a creature use, and not one used out of sight', () => {
    const { w, p } = hero();
    const fight = (m: Entity, foe: Entity) => { m.ai.mode = 'combat'; m.target = foe.id; m.threat.set(foe.id, 1); };
    const piper = near(w, p, 'bone_piper', 18);
    fight(piper, p);
    // a bog sprite fighting a guard, far beyond the hero's sight
    const sprite = near(w, p, 'sprite', BEAST_SIGHT + 60);
    const guard = w.add(w.makeCombatant('guard', 'warden', 0, 18, sprite.x + 8, sprite.z, 'Gate Guard'));
    guard.ai.post = { x: guard.x, z: guard.z, facing: 0 };
    fight(sprite, guard);
    const casts: string[] = [];
    const use = w.useAbility.bind(w);
    w.useAbility = (e, ab, t) => {
      const why = use(e, ab, t);
      if (why === null && (e === piper || e === sprite)) casts.push(`${e.mob!.id}:${ab}`);
      return why;
    };
    w.run(8);
    expect(casts.some((c) => c.startsWith('bone_piper:'))).toBe(true);
    expect(casts.some((c) => c.startsWith('sprite:'))).toBe(true);
    const seen = book(w)['mob:bone_piper'].moves!;
    expect(seen.length).toBeGreaterThan(0);
    for (const m of seen) expect(['shadow_bolt', 'raise_bones', 'rises']).toContain(m);
    expect(book(w)['mob:sprite']).toBeUndefined();
  });

  it('names a summoner’s call and the creatures it calls up', () => {
    const { w, p } = hero();
    const boss = w.add(w.makeMob(MOB_BY_ID.wisp, 14, p.x + 12, p.z, undefined, { boss: BOSSES.gloamwing }));
    boss.respawn = undefined;
    boss.ai.mode = 'combat';
    boss.target = p.id;
    boss.threat.set(p.id, 1);
    w.run(0.6);
    boss.hp = Math.round(boss.maxHp * 0.45);
    w.run(0.6);
    expect(book(w)['boss:gloamwing'].moves).toContain('summons');
    expect(book(w)['mob:wisp']).toBeDefined();
    const page = findBeasts(book(w)).find((x) => x.info.key === 'boss:gloamwing')!;
    expect(page.info).toMatchObject({ name: 'Gloamwing', kind: 'boss', base: { id: 'wisp' } });
    expect(shownMoves(page.rec).map((m) => m.name)).toContain('Calls help');
  });

  it('gives each move a name and a note on what to do about it', () => {
    for (const id of ['venom', 'bog_bolt', 'raise_bones', 'dark_mend', 'pack_howl', 'death_knell', 'coal_throw', 'seer_prophecy', 'rises', 'charges', 'shielded']) {
      const t = moveText(id)!;
      expect(t.name.length, id).toBeGreaterThan(2);
      expect(t.note.length, id).toBeGreaterThan(15);
    }
    expect(moveText('raise_bones')!.note).toMatch(/piper/);
    expect(moveText('death_knell')!.note).toMatch(/stun or a silence/);
    // a plain cast that any blow breaks off says so
    expect(moveText('spark_bolt')!.note).toMatch(/any blow breaks it off/);
    expect(moveText('no_such_move')).toBeNull();
  });
});

describe('the book', () => {
  const sample: Bestiary = {
    'mob:grey_wolf': { at: 'Lumen Fields', day: 1, kills: 3 },
    'named:Old Greyjaw': { at: 'Lumen Fields', day: 2, kills: 0, moves: ['greyjaw_call'] },
    'boss:barrow_king': { at: 'Barrowdeep', day: 5, kills: 1 },
    'mob:wight': { at: 'Barrow Moor', day: 4, kills: 0 },
  };

  it('is empty for a new hero, and finds by name, region and defeated', () => {
    expect(World.newChar('New', 0, 'warden', 1).bestiary).toEqual({});
    expect(findBeasts({})).toEqual([]);
    // sorted by name, "The" set aside
    expect(findBeasts(sample).map((x) => x.info.name)).toEqual(['The Barrow King', 'barrow wight', 'grey wolf', 'Old Greyjaw']);
    expect(findBeasts(sample, { q: 'barrow', at: '', won: 'all' })).toHaveLength(2);
    expect(findBeasts(sample, { q: '', at: 'Lumen Fields', won: 'all' }).map((x) => x.info.name)).toEqual(['grey wolf', 'Old Greyjaw']);
    expect(findBeasts(sample, { q: '', at: '', won: 'won' }).map((x) => x.info.name)).toEqual(['The Barrow King', 'grey wolf']);
    expect(findBeasts(sample, { q: '', at: '', won: 'not' }).map((x) => x.info.name)).toEqual(['barrow wight', 'Old Greyjaw']);
    expect(findBeasts(sample, { q: 'dragon', at: '', won: 'all' })).toEqual([]);
    expect(beastRegions(sample)).toEqual(['Barrow Moor', 'Barrowdeep', 'Lumen Fields']);
  });

  it('keeps from a save only what this version can show: a creature gone from the game is dropped', () => {
    const odd = {
      ...sample,
      'mob:dragon': { at: 'Nowhere', day: 1, kills: 9 },
      'mob:grey_wolf': { at: 'Lumen Fields', day: 'three', kills: -2, moves: ['charges', 'charges', 'no_such_move', 7] },
      'named:Somebody New': { at: 'There', day: 1, kills: 1 },
      'boss:nobody': { at: 'There', day: 1, kills: 1 },
      'mob:boar': 'not a record',
      'mob:spider': { at: 'x'.repeat(500), day: 3.7, kills: 2.9, moves: Array.from({ length: 40 }, () => 'venom').concat(['shielded', 'rises', 'splits', 'explodes', 'enrage', 'summons', 'lurks', 'burrows', 'charges', 'venom', 'slam', 'rush', 'strangle', 'bog_bolt', 'spark_bolt', 'shadow_bolt', 'raise_bones', 'dark_mend']) },
    };
    const clean = cleanBestiary(odd);
    expect(Object.keys(clean).sort()).toEqual(['boss:barrow_king', 'mob:grey_wolf', 'mob:spider', 'mob:wight', 'named:Old Greyjaw']);
    expect(clean['mob:grey_wolf']).toEqual({ at: 'Lumen Fields', day: 1, kills: 0, moves: ['charges'] });
    expect(clean['mob:spider'].at).toHaveLength(60);
    expect(clean['mob:spider']).toMatchObject({ day: 3, kills: 2 });
    expect(clean['mob:spider'].moves!.length).toBeLessThanOrEqual(MAX_MOVES);
    expect(cleanBestiary(null)).toEqual({});
    expect(cleanBestiary([1, 2])).toEqual({});
  });

  it('keeps two heroes’ books apart, though they fight in one war', () => {
    const w = new World(70, { populate: false, headless: true });
    const a = hero('Ada', w);
    near(w, a.p, 'grey_wolf', 20);
    w.run(1);
    expect(Object.keys(a.ch.bestiary)).toEqual(['mob:grey_wolf']);
    // Ada goes back to the title, and Bram plays on in the same war
    w.remove(a.p);
    w.player = null;
    w.char = null;
    const bram = World.newChar('Bram', 0, 'warden', 71);
    bram.x = -606; bram.z = 350;
    const bp = w.spawnPlayer(bram);
    expect(bram.bestiary).toEqual({});
    near(w, bp, 'boar', 20);
    w.run(1);
    // Bram meets Ada's wolf for himself, and the boar Ada never saw
    expect(Object.keys(bram.bestiary).sort()).toEqual(['mob:boar', 'mob:grey_wolf']);
    expect(Object.keys(a.ch.bestiary)).toEqual(['mob:grey_wolf']);
  });
});
