import { expect, it } from 'vitest';
import { MOB_BY_ID } from '../src/game/data';
import { World, dist } from '../src/game/world';

function pull() {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Scout', 0, 'warden', 7);
  ch.x = -606; ch.z = 350; ch.level = 8;
  const hero = w.spawnPlayer(ch);
  const wolf = (x: number, name?: string) => w.add(w.makeMob(MOB_BY_ID.grey_wolf, 8, hero.x + x, hero.z, name));
  const greyjaw = wolf(4, 'Old Greyjaw');
  const pack = [wolf(26), wolf(29)];
  for (const mate of pack) {
    mate.greyjawPack = true;
    mate.ai.wanderAt = Infinity;
  }
  greyjaw.target = hero.id;
  greyjaw.threat.set(hero.id, 1);
  greyjaw.ai.mode = 'combat';
  greyjaw.hp = Math.floor(greyjaw.maxHp * 0.6);
  return { w, hero, greyjaw, pack, wolf };
}

it('places Greyjaw within calling distance of two existing camp wolves', () => {
  const w = new World(7, { headless: true });
  const boss = w.list.filter(e => e.name === 'Old Greyjaw');
  expect(boss).toHaveLength(1);
  const mates = w.list.filter(e => e.greyjawPack);
  expect(mates).toHaveLength(2);
  for (const mate of mates) {
    expect(mate.mob?.id).toBe('grey_wolf');
    expect(dist(boss[0], mate)).toBeGreaterThan(12);
    expect(dist(boss[0], mate)).toBeLessThan(40);
  }
});

it.each([0, 1, 2])('calls %i living campmates from their positions and awards each kill once', remaining => {
  const { w, hero, greyjaw, pack, wolf } = pull();
  const outsider = wolf(31);
  outsider.ai.wanderAt = Infinity;
  for (const mate of pack.slice(remaining)) w.kill(mate, hero);
  const before = w.char!.kills, wolves = w.list.filter(e => e.mob?.id === 'grey_wolf').map(e => e.id);
  w.run(2.8);
  expect(greyjaw.cast?.ab).toBe('greyjaw_call');
  for (const mate of pack) expect(mate.target).toBeNull();
  w.run(0.4);
  expect(w.list.filter(e => e.mob?.id === 'grey_wolf').map(e => e.id)).toEqual(wolves);
  expect(outsider.target).toBeNull();
  for (const mate of pack.slice(0, remaining)) {
    expect(mate.target).toBe(hero.id);
    expect(dist(mate, hero)).toBeGreaterThan(20);
    expect(dist(mate, mate.spawn)).toBeGreaterThan(0);
    const xp = w.char!.xp;
    w.damage(mate, hero, mate.maxHp, 'melee', false, 'hit');
    expect(w.char!.xp).toBeGreaterThan(xp);
    const paid = w.char!.xp;
    w.damage(mate, hero, mate.maxHp, 'melee', false, 'hit');
    expect(w.char!.xp).toBe(paid);
  }
  expect(w.char!.kills - before).toBe(remaining);
});

it('a solo hit interrupts the howl once per pull, and leashing restores it', () => {
  const { w, hero, greyjaw, pack } = pull();
  greyjaw.hp = greyjaw.maxHp;
  w.run(0.3);
  expect(greyjaw.cast).toBeNull();
  greyjaw.hp = Math.floor(greyjaw.maxHp / 2);
  w.run(1.5);
  expect(greyjaw.cast?.ab).toBe('greyjaw_call');
  w.damage(greyjaw, hero, 1, 'melee', false, 'hit');
  expect(greyjaw.cast).toBeNull();
  w.run(4);
  expect(pack.every(m => m.target === null)).toBe(true);
  expect(w.events.filter(e => e.type === 'castStart' && e.ab === 'greyjaw_call')).toHaveLength(1);
  hero.x -= 150;
  greyjaw.x = greyjaw.spawn.x + 71;
  w.run(20);
  expect(greyjaw.cds.greyjaw_call).toBeUndefined();
  expect(greyjaw.hp).toBe(greyjaw.maxHp);
});

it('leaves a busy wolf on its own target and abandons the call on a wipe', () => {
  const { w, hero, greyjaw, pack } = pull();
  const other = w.add(w.makeCombatant('soldier', 'warden', 1, 12, pack[0].x + 48, pack[0].z, 'Stranger'));
  pack[0].ai.mode = 'combat';
  pack[0].target = other.id;
  pack[0].threat.set(other.id, 20);
  w.run(3.2);
  expect(pack[0].target).not.toBe(hero.id);
  expect(pack[1].target).toBe(hero.id);
  w.kill(hero, greyjaw);
  w.run(8);
  expect(greyjaw.cast).toBeNull();
  expect(greyjaw.cds.greyjaw_call).toBeUndefined();
});

it('a rooted responder waits in place, and a distant packmate never hears the call', () => {
  const { w, hero, pack } = pull();
  pack[1].x += 50;
  w.run(3.2);
  expect(pack[1].target).toBeNull();
  expect(pack[0].target).toBe(hero.id);
  w.addEffect(pack[0], hero, { type: 'root', dur: 5 });
  const held = { x: pack[0].x, z: pack[0].z };
  hero.x -= 10;
  w.run(1);
  expect(dist(pack[0], held)).toBe(0);
  expect(dist(pack[0], hero)).toBeGreaterThan(26);
});
