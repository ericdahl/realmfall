import { expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { UNDERDEEP, dungeonAt, startOf } from '../src/game/dungeon';
import { REALMS, type RealmId } from '../src/game/geo';
import { World, dist } from '../src/game/world';

function expedition(realm: RealmId, role: 'tank' | 'healer' = 'tank', seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  w.war.setup();
  const ch = World.newChar('Delver', realm, classFor(realm, role));
  ch.level = 20;
  const p = w.spawnPlayer(ch);
  const crown = w.keeps.find(k => k.site.id === 'keepC')!;
  const stair = w.entrances.find(e => e.dungeon === UNDERDEEP && e.realm === realm)!;
  p.x = stair.x;
  p.z = stair.z;
  function capture(owner: RealmId) {
    const lord = w.get(crown.lordId)!;
    const raider = w.makeCombatant('soldier', classFor(owner, 'tank'), owner, 20, lord.x, lord.z, 'Raider');
    w.damage(lord, raider, lord.hp, 'melee', false, 'hit');
  }
  return { w, p, stair, capture };
}

for (const realm of REALMS) {
  it(`checks Highcrown and the correct stair for realm ${realm}, including after a reload`, () => {
    const { w, p, stair, capture } = expedition(realm);
    expect(w.enterDungeon(UNDERDEEP.id)).toMatch(/neutral/);
    expect(w.instance).toBeNull();
    capture(realm);
    const wrong = w.entrances.find(e => e.dungeon === UNDERDEEP && e.realm !== realm)!;
    p.x = wrong.x;
    p.z = wrong.z;
    expect(w.enterDungeon(UNDERDEEP.id)).toMatch(/own frontier gate/);
    p.x = stair.x;
    p.z = stair.z;
    expect(w.enterDungeon(UNDERDEEP.id)).toBeNull();
    expect(dungeonAt(p.x, p.z)).toBe(UNDERDEEP);
    const fresh = new World(7, { populate: false });
    const restored = fresh.spawnPlayer(structuredClone(w.dump()));
    expect(dist(restored, stair)).toBeCloseTo(6);
    expect(w.leaveDungeon()).toBeNull();
    expect(dist(p, stair)).toBeCloseTo(6);
  });
}

it('keeps the party and the cleared rooms intact as a new owner sends a patrol', () => {
  const { w, p, stair, capture } = expedition(0);
  capture(0);
  w.hire('healer', 0);
  expect(w.enterDungeon(UNDERDEEP.id)).toBeNull();
  const keeper = w.list.find(e => e.boss === 'cinder_keeper')!;
  w.kill(keeper, p);
  const party = w.companions().map(e => e.id);
  const patrol = () => w.list.filter(e => e.dungeon === UNDERDEEP.id && e.kind === 'guard');
  p.x = UNDERDEEP.ox + 53;
  p.z = -50;
  w.gatherParty(true);
  capture(1);
  w.run(8);
  expect(patrol()).toHaveLength(0);
  expect(w.instance).toBe(UNDERDEEP.id);
  expect(w.companions().map(e => e.id)).toEqual(party);
  expect(keeper.dead).toBe(true);
  w.run(16);
  expect(patrol()).toHaveLength(3);
  expect(patrol().every(e => e.realm === 1)).toBe(true);
  expect(patrol().some(e => e.x > UNDERDEEP.ox + 16)).toBe(true);
  Object.assign(p, startOf(UNDERDEEP));
  p.lastCombat = -99;
  expect(w.leaveDungeon()).toBeNull();
  expect(patrol()).toHaveLength(0);
  expect(dist(p, stair)).toBeCloseTo(6);
  expect(w.enterDungeon(UNDERDEEP.id)).toMatch(/Eldwyn/);
});

it('replaces a pending incursion on a quick recapture and releases outside after death', () => {
  const { w, p, stair, capture } = expedition(2);
  capture(2);
  expect(w.enterDungeon(UNDERDEEP.id)).toBeNull();
  capture(1);
  w.run(4);
  capture(0);
  w.run(13);
  const patrols = w.list.filter(e => e.dungeon === UNDERDEEP.id && e.kind === 'guard');
  expect(patrols.map(e => e.realm)).toEqual([0, 0, 0]);
  w.kill(p, patrols[0]);
  w.release();
  expect(w.instance).toBeNull();
  expect(dist(p, stair)).toBeCloseTo(6);
  expect(w.list.some(e => e.dungeon === UNDERDEEP.id)).toBe(false);
});

function regentFight(role: 'tank' | 'healer' = 'tank', seed = 7) {
  const trip = expedition(0, role, seed);
  const { w, p, capture } = trip;
  capture(0);
  w.enterDungeon(UNDERDEEP.id);
  const boss = w.list.find(e => e.boss === 'forge_regent')!;
  p.x = boss.x - 4;
  p.z = boss.z;
  boss.target = p.id;
  boss.ai.mode = 'combat';
  return { ...trip, boss };
}

for (const burst of [false, true]) {
  it(`resolves two separate furnace warnings with ${burst ? 'burst' : 'gradual'} damage`, () => {
    const { w, p, boss } = regentFight();
    w.damage(boss, p, boss.maxHp * (burst ? 0.82 : 0.31), 'melee', false, 'hit');
    const blasts = () => w.events.filter(e => e.type === 'dmg' && e.src === boss.id && e.school === 'fire');
    w.run(0.1);
    expect(w.vent).toMatchObject({ stage: 'warning', side: 0 });
    w.run(2.9);
    expect(blasts()).toHaveLength(0);
    w.run(0.15);
    expect(blasts()).toHaveLength(1);
    expect(p.dead).toBe(false);
    expect(w.vent).toMatchObject({ stage: 'cooling', side: 0 });
    w.events.length = 0;
    w.run(3.85);
    expect(w.events.some(e => e.type === 'dmg' && e.src === boss.id)).toBe(false);
    if (!burst) w.damage(boss, p, boss.maxHp * 0.56, 'melee', false, 'hit');
    w.run(0.2);
    expect(w.vent).toMatchObject({ stage: 'warning', side: 1 });
    w.run(3.1);
    expect(w.vent).toMatchObject({ stage: 'cooling', side: 1 });
    expect(blasts()).toHaveLength(0); // hero stayed in the west
    expect(boss.enraged).toBe(true);
    expect(w.list.filter(e => e.mob?.id === 'wisp' && e.rose)).toHaveLength(2);
    w.run(5);
    expect(w.vent).toBeNull();
  });
}

for (const end of ['leave', 'death', 'victory'] as const) {
  it(`clears the warning on ${end}`, () => {
    const { w, p, boss, stair } = regentFight();
    w.damage(boss, p, boss.maxHp * 0.7, 'melee', false, 'hit');
    w.run(0.1);
    expect(w.vent?.stage).toBe('warning');
    if (end === 'leave') {
      p.lastCombat = -99;
      expect(w.leaveDungeon()).toBeNull();
    } else if (end === 'death') {
      w.kill(p, boss);
      w.release();
    } else {
      w.kill(boss, p);
    }
    expect(w.vent).toBeNull();
    w.run(3.2);
    expect(w.events.some(e => e.type === 'dmg' && e.src === boss.id && e.school === 'fire')).toBe(false);
    Object.assign(p, { x: stair.x, z: stair.z, lastCombat: -99 });
    expect(w.enterDungeon(UNDERDEEP.id)).toBeNull();
    expect(w.list.find(e => e.boss === 'forge_regent')?.phase).toBe(0);
  });
}

it('lets a melee hero cross the seam and resume swinging during recovery', () => {
  const { w, p, boss } = regentFight();
  p.target = boss.id;
  p.attacking = true;
  w.damage(boss, p, boss.maxHp * 0.32, 'melee', false, 'hit');
  w.run(0.1);
  w.input.mx = 1;
  w.run(1.1);
  w.input.mx = 0;
  w.input.face = Math.atan2(boss.z - p.z, boss.x - p.x);
  w.run(2.1);
  expect(w.vent?.stage).toBe('cooling');
  expect(w.events.some(e => e.type === 'dmg' && e.school === 'fire')).toBe(false);
  w.events.length = 0;
  w.run(3.7);
  expect(w.events.some(e => e.type === 'dmg' && e.src === p.id && e.id === boss.id)).toBe(true);
});

// A close fight: one seed's dice can go either way, so it is fought out on several, which takes
// a few seconds on a busy machine.
it('lets a level 20 healer and hired companions finish the Regent most of the time', () => {
  let won = 0;
  for (const seed of [4, 5, 6, 7, 8, 9]) {
    const { w, p, boss } = regentFight('healer', seed);
    for (const role of ['tank', 'archer', 'caster'] as const) w.hire(role, 0);
    const party = [p, ...w.companions()];
    for (const member of party) { member.x = boss.x - 4; member.z = boss.z - 1; }
    p.target = boss.id;
    p.attacking = true;
    const warnings = new Set<number>();
    for (let i = 0; i < 1800 && !p.dead && !boss.dead; i++) {
      const hurt = [...party].sort((a, b) => a.hp/a.maxHp - b.hp/b.maxHp)[0];
      if (!p.cast && hurt.hp < hurt.maxHp * 0.8) w.useAbility(p, 'mend', hurt.id);
      const vent = w.vent;
      if (vent?.stage === 'warning') warnings.add(vent.side);
      w.run(0.1);
    }
    if (boss.dead && !p.dead) {
      won++;
      expect([...warnings]).toEqual([0, 1]);
    }
    expect(w.events.some(e => e.type === 'dmg' && e.school === 'fire' && e.src === boss.id && e.id !== p.id)).toBe(false);
  }
  expect(won).toBeGreaterThanOrEqual(4);
}, 30000);
