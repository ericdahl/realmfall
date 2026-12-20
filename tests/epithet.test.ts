import { describe, it, expect } from 'vitest';
import { World, SAVE_VERSION } from '../src/game/world';
import { HOME_DUNGEONS, STARTER_DUNGEONS, UNDERDEEP, DEED_REACH, epithet, startOf } from '../src/game/dungeon';
import { listText } from '../src/game/memories';
import { bundle, decodeSave, encodeCode } from '../src/ui/transfer';
import { CLASSES, MOB_BY_ID, classFor } from '../src/game/data';
import type { RealmId } from '../src/game/geo';
import { autoSpec, BUILDS } from '../src/game/specs';
import { migrateChar } from '../src/ui/save';
import type { CharSave, Entity } from '../src/game/types';

/** A level-20 hero with a tank, a healer and a caster on the Captain's coin. */
function company(realm: RealmId = 0, seed = 70) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Bot', realm, classFor(realm, 'tank'), seed);
  ch.level = 20;
  ch.specs = autoSpec(ch.cls, 20, BUILDS[ch.cls][0]);
  w.spawnPlayer(ch);
  for (const role of ['tank', 'healer', 'caster'] as const) expect(w.hire(role, 0)).toBeNull();
  return { w, ch, p: w.player! };
}

const bySlot = (w: World, slot: number) => w.companions().find((c) => c.slot === slot)!;

/** Goes into a dungeon and stands the whole company beside its boss. */
function toBoss(w: World, id: string): Entity {
  w.player!.lastCombat = -99;
  expect(w.enterDungeon(id)).toBeNull();
  const boss = w.list.find((e) => e.dungeon === id && e.rank === 'boss')!;
  for (const e of [w.player!, ...w.companions()]) { e.x = boss.x - 4; e.z = boss.z + (e.slot ?? -1); }
  return boss;
}

const fell = (w: World, d: Entity, by: Entity = w.player!) => w.damage(d, by, d.hp + 1, 'melee', false, 'hit');
const earned = (w: World) => w.logs.filter((l) => /earned in/.test(l.text));

describe('a hireling’s epithet', () => {
  it('goes to everyone who was there when a home dungeon’s boss fell, standing or not, and to nobody else', () => {
    for (const dg of HOME_DUNGEONS) {
      const { w, ch, p } = company(dg.realm as RealmId);
      const boss = toBoss(w, dg.id);
      // a lieutenant's death names nobody
      const mini = w.list.find((e) => e.dungeon === dg.id && e.rank === 'mini')!;
      for (const e of [p, ...w.companions()]) { e.x = mini.x - 3; e.z = mini.z; }
      fell(w, mini);
      expect(mini.dead).toBe(true);
      expect(ch.party.map((m) => m.deed)).toEqual([undefined, undefined, undefined]);
      // the boss: the tank is there and standing, the healer went down in the fight, the caster never left the door
      for (const e of [p, ...w.companions()]) { e.x = boss.x - 4; e.z = boss.z + (e.slot ?? -1); }
      w.kill(bySlot(w, 1), boss);
      const door = startOf(dg);
      Object.assign(bySlot(w, 2), { x: door.x, z: door.z });
      expect(Math.hypot(door.x - boss.x, door.z - boss.z)).toBeGreaterThan(DEED_REACH);
      fell(w, boss);
      expect(boss.dead).toBe(true);
      expect(ch.party.map((m) => m.deed)).toEqual([dg.id, dg.id, undefined]);
      expect(epithet(ch.party[0])).toMatch(/^of /);
      expect(epithet(ch.party[2])).toBe('');
      // one line in the log for the two of them, with both names in full
      expect(earned(w)).toHaveLength(1);
      expect(earned(w)[0].text).toContain(`${ch.party[0].name} ${epithet(ch.party[0])}`);
      expect(earned(w)[0].text).toContain(`${ch.party[1].name} ${epithet(ch.party[1])}`);
      expect(earned(w)[0].text).not.toContain(`${ch.party[2].name} of`);
      expect(earned(w)[0].text).toContain(dg.name);
      // the nameplate under the name carries it
      expect(bySlot(w, 0).title).toBe(`${CLASSES[classFor(ch.realm, 'tank')].name} ${epithet(ch.party[0])}`);
      expect(bySlot(w, 2).title).toBe(CLASSES[classFor(ch.realm, 'caster')].name);
    }
  });

  it('is not given for the vault’s master, for an unrelated death, or for a kill the party had no hand in', () => {
    const { w, ch, p } = company();
    // somebody else's kill of something that is no boss
    const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 5, p.z));
    fell(w, wolf);
    const captain = w.list.find((e) => e.kind === 'npc' && e.realm === ch.realm);
    if (captain) w.kill(captain, p);
    expect(wolf.dead).toBe(true);
    expect(ch.kills).toBe(1);
    expect(ch.party.some((m) => m.deed)).toBe(false);
    // a home boss that died to somebody outside the party, with the party looking on
    const boss = toBoss(w, HOME_DUNGEONS[0].id);
    const stranger = w.add(w.makeMob(boss.mob!, 20, boss.x + 3, boss.z));
    fell(w, boss, stranger);
    expect(boss.dead).toBe(true);
    expect(ch.party.some((m) => m.deed)).toBe(false);
    expect(earned(w)).toHaveLength(0);
    // the Cinder Vault is not a home dungeon
    w.player!.lastCombat = -99;
    w.spawnInstance(UNDERDEEP);
    const regent = w.list.find((e) => e.dungeon === UNDERDEEP.id && e.rank === 'boss')!;
    for (const e of [p, ...w.companions()]) { e.x = regent.x - 4; e.z = regent.z; }
    fell(w, regent);
    expect(regent.dead).toBe(true);
    expect(ch.party.some((m) => m.deed)).toBe(false);
  });

  it('is earned once and stays with its owner through a second win, a reload and a dismissal', () => {
    const { w, ch } = company();
    // the caster shares the tank's name, and misses the first win
    ch.party[2].name = ch.party[0].name;
    const first = toBoss(w, 'barrowdeep');
    const door = startOf(HOME_DUNGEONS[0]);
    Object.assign(bySlot(w, 2), { x: door.x, z: door.z });
    fell(w, first);
    expect(ch.party.map((m) => m.deed)).toEqual(['barrowdeep', 'barrowdeep', undefined]);
    // a second dungeon's boss: the two keep the name they have, the caster takes the new one
    fell(w, toBoss(w, 'hrimgard'));
    expect(ch.party.map((m) => m.deed)).toEqual(['barrowdeep', 'barrowdeep', 'hrimgard']);
    expect(earned(w)).toHaveLength(2);
    // and a third time, nobody has anything left to earn: no line
    fell(w, toBoss(w, 'barrowdeep'));
    expect(ch.party.map((m) => m.deed)).toEqual(['barrowdeep', 'barrowdeep', 'hrimgard']);
    expect(earned(w)).toHaveLength(2);

    // release and reload
    const saved = JSON.parse(JSON.stringify(w.dump())) as CharSave;
    const next = new World(71, { populate: false, headless: true });
    next.spawnPlayer(saved);
    const again = next.char!;
    expect(again.party.map((m) => m.deed)).toEqual(['barrowdeep', 'barrowdeep', 'hrimgard']);
    expect(bySlot(next, 0).title).toMatch(/of Barrowdeep$/);
    expect(bySlot(next, 2).title).toMatch(/of Hrimgard$/);
    // two of the same name: sending the first away leaves the second with their own
    expect(again.party[0].name).toBe(again.party[2].name);
    next.dismiss(0);
    expect(again.party.map((m) => [m.role, m.deed])).toEqual([['healer', 'barrowdeep'], ['caster', 'hrimgard']]);
    expect(bySlot(next, 0).title).toMatch(/of Barrowdeep$/);
    expect(bySlot(next, 1).title).toMatch(/of Hrimgard$/);
    // a new hire starts with no name to live up to, whatever the last in the slot had
    expect(next.hire('tank', 0)).toBeNull();
    expect(again.party[2].deed).toBeUndefined();
    expect(bySlot(next, 2).title).toBe(CLASSES[classFor(again.realm, 'tank')].name);
  });

  it('leaves an old hero’s company as it was', () => {
    const old = World.newChar('Old', 1, classFor(1, 'tank'), 9);
    old.version = 8;
    old.party = [{ role: 'healer', name: 'Ffion' }, { role: 'stealther', name: 'Ffion' }];
    migrateChar(old);
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.party).toEqual([{ role: 'healer', name: 'Ffion' }, { role: 'stealther', name: 'Ffion' }]);
    const w = new World(9, { populate: false, headless: true });
    w.spawnPlayer(old);
    expect(w.companions().map((c) => c.title).sort()).toEqual([CLASSES[classFor(1, 'healer')].name, CLASSES[classFor(1, 'stealther')].name].sort());
    expect(old.party.map(epithet)).toEqual(['', '']);
  });

  it('is only a name: the same fight pays and plays the same with it and without', () => {
    const run = (titled: boolean) => {
      const { w, ch } = company(0, 33);
      if (titled) for (const m of ch.party) m.deed = 'hrimgard';
      const stats = w.companions().sort((a, b) => a.slot! - b.slot!).map((c) => [c.maxHp, c.maxPower, c.stats, c.abilities, c.level]);
      const boss = toBoss(w, 'barrowdeep');
      w.run(4);
      fell(w, boss);
      return { stats, xp: ch.xp, level: ch.level, copper: ch.copper, bag: ch.bag.map((i) => i?.name), kills: ch.kills, cost: World.hireCost(ch.level), hp: w.companions().map((c) => c.hp) };
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe('what a hireling remembers of the dungeons', () => {
  const remembered = (w: World) => w.logs.filter((l) => /will remember/.test(l.text)).map((l) => l.text);
  const lines = (w: World) => w.logs.filter((l) => /says, “/.test(l.text)).map((l) => l.text);

  it('each boss brought down is remembered once by those there, starter dungeons and the vault too', () => {
    const { w, ch } = company();
    const boss = toBoss(w, 'barrowdeep');
    const door = startOf(HOME_DUNGEONS[0]);
    Object.assign(bySlot(w, 2), { x: door.x, z: door.z });
    w.kill(bySlot(w, 1), boss);
    fell(w, boss);
    // the tank standing and the healer who fell were there; the caster at the door was not
    expect(ch.party.map((m) => m.memories)).toEqual([['boss:barrowdeep'], ['boss:barrowdeep'], undefined]);
    expect(remembered(w)).toEqual([`${ch.party[0].name} and ${ch.party[1].name} will remember the fall of the Barrow King in Barrowdeep.`]);
    // a second time adds nothing, and says nothing, for the two; the caster is there now
    fell(w, toBoss(w, 'barrowdeep'));
    expect(ch.party.map((m) => m.memories)).toEqual([['boss:barrowdeep'], ['boss:barrowdeep'], ['boss:barrowdeep']]);
    expect(remembered(w)).toHaveLength(2);
    // a first dungeon's and the vault's bosses are remembered as well, though they give no epithet
    fell(w, toBoss(w, STARTER_DUNGEONS[0].id));
    w.player!.lastCombat = -99;
    w.spawnInstance(UNDERDEEP);
    const regent = w.list.find((e) => e.dungeon === UNDERDEEP.id && e.rank === 'boss')!;
    for (const e of [w.player!, ...w.companions()]) { e.x = regent.x - 4; e.z = regent.z + (e.slot ?? -1); }
    fell(w, regent);
    expect(ch.party[0].memories).toEqual(['boss:barrowdeep', `boss:${STARTER_DUNGEONS[0].id}`, `boss:${UNDERDEEP.id}`]);
    expect(remembered(w).at(-1)).toBe(`${listText(ch.party.map((m) => m.name))} will remember the fall of the Forge Regent in the Cinder Vault.`);
    expect(ch.party[0].deed).toBe('barrowdeep');
  });

  it('Heroic is remembered on its own, and a lieutenant or a kill the party had no hand in is not remembered', () => {
    const { w, ch, p } = company();
    // a stranger's kill
    const boss = toBoss(w, 'barrowdeep');
    fell(w, boss, w.add(w.makeMob(boss.mob!, 20, boss.x + 3, boss.z)));
    const mini = w.list.find((e) => e.dungeon === 'barrowdeep' && e.rank === 'mini')!;
    for (const e of [p, ...w.companions()]) { e.x = mini.x - 3; e.z = mini.z; }
    fell(w, mini);
    expect(ch.party.some((m) => m.memories)).toBe(false);
    // Heroic: both the boss and the clear on Heroic
    p.lastCombat = -99;
    expect(w.enterDungeon('barrowdeep', true)).toBeNull();
    const hb = w.list.find((e) => e.dungeon === 'barrowdeep' && e.rank === 'boss')!;
    for (const e of [p, ...w.companions()]) { e.x = hb.x - 4; e.z = hb.z + (e.slot ?? -1); }
    fell(w, hb);
    expect(ch.party.map((m) => m.memories)).toEqual(ch.party.map(() => ['boss:barrowdeep', 'heroic:barrowdeep']));
    expect(remembered(w).at(-1)).toBe(`${listText(ch.party.map((m) => m.name))} will remember Barrowdeep cleared on Heroic.`);
  });

  it('one who remembers a dungeon says so on coming back to it, once and alone; nobody does the first time', () => {
    const { w, ch } = company();
    toBoss(w, 'barrowdeep');
    expect(lines(w)).toEqual([]);
    ch.party[1].memories = ['boss:barrowdeep'];
    ch.party[2].memories = ['boss:barrowdeep', 'heroic:barrowdeep'];
    toBoss(w, 'barrowdeep');
    expect(lines(w)).toEqual([`${ch.party[1].name} says, “Barrowdeep again. I remember how the Barrow King fell.”`]);
    // on Heroic, the one who cleared it on Heroic speaks
    w.player!.lastCombat = -99;
    expect(w.enterDungeon('barrowdeep', true)).toBeNull();
    expect(lines(w).at(-1)).toBe(`${ch.party[2].name} says, “Barrowdeep on Heroic again. We’ve done it before; we’ll do it again.”`);
    expect(lines(w)).toHaveLength(2);
    // somewhere none of them remembers: nothing
    toBoss(w, 'hrimgard');
    expect(lines(w)).toHaveLength(2);
  });

  it('memories stay with their owner through a reload and the dismissal of another; a new hire of the same name has none', () => {
    const { w, ch } = company();
    ch.party[2].name = ch.party[0].name;
    ch.party[0].memories = ['boss:barrowdeep', 'keep:keep00', 'fights:10'];
    ch.party[0].shared = 12;
    const saved = JSON.parse(JSON.stringify(w.dump())) as CharSave;
    const next = new World(71, { populate: false, headless: true });
    next.spawnPlayer(saved);
    const again = next.char!;
    expect(again.party[0].memories).toEqual(['boss:barrowdeep', 'keep:keep00', 'fights:10']);
    expect(again.party[0].shared).toBe(12);
    next.dismiss(1);
    expect(again.party.map((m) => m.memories)).toEqual([['boss:barrowdeep', 'keep:keep00', 'fights:10'], undefined]);
    next.dismiss(0);
    expect(next.hire('tank', 0)).toBeNull();
    again.party[1].name = saved.party[0].name;
    expect(again.party[1].memories).toBeUndefined();
    expect(again.party[1].shared).toBeUndefined();
  });

  it('memories go out with an exported hero and come back the same', async () => {
    const { w, ch } = company();
    ch.party[1].memories = ['boss:barrowdeep', 'heroic:barrowdeep', 'fights:10'];
    ch.party[1].shared = 14;
    const saved = JSON.parse(JSON.stringify(w.dump())) as CharSave;
    const back = await decodeSave(await encodeCode(bundle([saved])));
    expect(back.chars[0].party.map((m) => [m.memories, m.shared])).toEqual([[undefined, undefined], [['boss:barrowdeep', 'heroic:barrowdeep', 'fights:10'], 14], [undefined, undefined]]);
  });

  it('an old hero’s company keeps its epithets and traits and remembers nothing yet', () => {
    const old = World.newChar('Old', 0, classFor(0, 'tank'), 9);
    old.version = 19;
    old.party = [{ role: 'healer', name: 'Ffion', deed: 'barrowdeep', traits: ['steady'], tally: { fights: 31, falls: 0, bosses: 1, keeps: 0, healed: 0 } }];
    const before = JSON.parse(JSON.stringify(old.party));
    migrateChar(old);
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.party).toEqual(before);
    const w = new World(9, { populate: false, headless: true });
    w.spawnPlayer(old);
    expect(old.party[0].memories).toBeUndefined();
    expect(w.companions()[0].title).toMatch(/of Barrowdeep$/);
  });

  it('is only a memory: the same fight pays and plays the same with them and without', () => {
    const run = (remembering: boolean) => {
      const { w, ch } = company(0, 33);
      if (remembering) for (const m of ch.party) { m.memories = ['boss:hrimgard', 'keep:keep00', 'fights:10', 'fights:50', 'giant:bergelmir']; m.shared = 60; }
      const stats = w.companions().sort((a, b) => a.slot! - b.slot!).map((c) => [c.maxHp, c.maxPower, c.stats, c.abilities, c.level, c.weapon.dps]);
      const boss = toBoss(w, 'barrowdeep');
      w.run(4);
      fell(w, boss);
      w.run(12);
      return { stats, xp: ch.xp, level: ch.level, copper: ch.copper, bag: ch.bag.map((i) => i?.name), kills: ch.kills, cost: World.hireCost(ch.level), hp: w.companions().map((c) => c.hp), tally: ch.party.map((m) => m.tally) };
    };
    expect(run(true)).toEqual(run(false));
  });
});
