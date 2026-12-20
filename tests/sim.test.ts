import { exit, inside, shun } from '../src/game/hazards';
import { hideFrom } from '../src/game/bossMoves';
import { describe, it, expect } from 'vitest';
import { World, SAVE_VERSION } from '../src/game/world';
import { MOB_BY_ID, ABILITIES, CLASS_IDS, CLASSES, ROLES, RACES, RACE_IDS, STATS, racesOf, classesOf } from '../src/game/data';
import { raceFor } from '../src/game/world';
import { classDerived } from '../src/game/stats';
import { REALM_DEFS } from '../src/game/geo';
import { LINES, autoSpec, BUILDS, freePoints, lineCost, nextUnlock, nextUnlockDetail, pointsAt, respecCost, spent } from '../src/game/specs';
import { migrateChar } from '../src/ui/save';
import { realmLevel, realmLevelText, nextRealmLevelRp, nextRealmLevelNote, raFree } from '../src/game/realm';
import { DUNGEONS, startOf, walkable, los as dungeonLos, route as dungeonRoute } from '../src/game/dungeon';
import { dist } from '../src/game/world';
import { classFor, type ClassId } from '../src/game/data';

describe('realm war', () => {
  it('awards one personal ribbon per keep through the allied capture reward', () => {
    const w = new World(7, { headless: true });
    const ch = World.newChar('Healer', 0, 'cleric', 7);
    const hero = w.spawnPlayer(ch);
    const keep = w.keeps.find(k => k.site.id === 'keepC')!;
    const ally = w.list.find(e => e.kind === 'guard' && e.realm === hero.realm)!;
    const enemy = w.list.find(e => e.kind === 'guard' && e.realm === 1)!;
    const take = (killer: typeof hero) => w.war.lordSlain(w.get(keep.lordId)!, killer);
    hero.x = keep.site.x + 121; hero.z = keep.site.z;
    take(ally);
    hero.x = keep.site.x;
    take(enemy);
    hero.dead = true;
    take(ally);
    hero.dead = false;
    take(enemy);
    expect(ch.campaignRibbons).toEqual([]);
    expect(ch.rp).toBe(0);
    take(ally);
    expect(ch.rp).toBe(400);
    take(enemy);
    take(ally);
    expect(ch.rp).toBe(800);
    expect(ch.campaignRibbons).toEqual([keep.site.id]);
    expect(w.logs.filter(log => log.text.includes('campaign ribbon'))).toHaveLength(1);
    const restored = JSON.parse(JSON.stringify(w.dump()));
    const next = new World(7, { headless: true });
    next.spawnPlayer(restored);
    expect(next.char!.campaignRibbons).toEqual([keep.site.id]);
    expect(next.keeps[keep.index].owner).toBe(-1);
    const legacy = World.newChar('Other', 0, 'warden', 8);
    legacy.version = 7;
    Reflect.deleteProperty(legacy, 'campaignRibbons');
    migrateChar(legacy);
    expect(legacy.campaignRibbons).toEqual([]);
    expect(legacy.version).toBe(SAVE_VERSION);
    const combat = () => [hero.stats, hero.maxHp, hero.maxPower, hero.weapon, hero.af, hero.block, hero.parry, hero.evade];
    const before = structuredClone(combat());
    ch.campaignRibbons = w.keeps.map(k => k.site.id);
    w.applyDerived(hero);
    expect(combat()).toEqual(before);
  });
  it('tracks the nearby contested gate, breach, capture and rebuilt garrison without a target', () => {
    const w = new World(7, { headless: true });
    const hero = w.spawnPlayer(World.newChar('Healer', 0, 'cleric', 7));
    const keep = w.keeps.find(k => k.site.id === 'keepC')!;
    const other = w.keeps.find(k => k !== keep)!;
    const gate = w.get(keep.doorId)!;
    const lord = w.get(keep.lordId)!;
    const current = () => w.war.localSiege(hero)?.target;
    w.war.underAttack(keep.index, hero);
    w.war.underAttack(other.index, lord);
    Object.assign(hero, { x: keep.site.x, z: keep.site.z });
    gate.hp -= 100;
    expect(current()).toBe(gate);
    expect(current()?.hp).toBe(gate.maxHp - 100);
    gate.dead = true;
    w.war.breached(gate);
    expect(current()).toBe(lord);
    hero.x += 121;
    expect(current()).toBeUndefined();
    hero.x -= 121;
    w.war.lordSlain(lord, hero);
    expect(current()).toBeUndefined();
    expect(keep.owner).toBe(hero.realm);
    const enemy = w.list.find(e => e.kind === 'guard' && e.realm !== hero.realm)!;
    w.war.underAttack(keep.index, enemy);
    const replacement = w.get(keep.doorId)!;
    expect(current()).toBe(replacement);
    replacement.dead = true;
    expect(current()).toBe(w.get(keep.lordId));
    expect(current()).not.toBe(lord);
    w.t += 91;
    w.war.everySecond();
    expect(current()).toBeUndefined();
    w.war.underAttack(keep.index, enemy);
    expect(current()).toBe(w.get(keep.doorId));
    expect(current()).not.toBe(replacement);
  });
  it('keeps change hands within twenty minutes, and no realm takes everything', () => {
    const w = new World(1, { headless: true });
    // the war map marks fighting in the field along the way
    let marked = 0;
    for (let m = 0; m < 20; m++) {
      w.run(60);
      marked = Math.max(marked, w.battles.markers.length);
    }
    expect(marked).toBeGreaterThan(0);
    expect(w.war.history.length).toBeGreaterThan(1);
    const owners = new Set(w.keeps.map((k) => k.owner));
    expect(owners.size).toBeGreaterThan(1);
  }, 120000);
});

describe('combat', () => {
  it('keeps the last three damaging hits for the current life and snapshots the attacker', () => {
    const w = new World(7, { headless: true, populate: false });
    const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
    const wolf = w.makeMob(MOB_BY_ID.grey_wolf, 1, p.x, p.z);
    const mage = w.makeCombatant('soldier', 'wizard', 1, 3, p.x, p.z, 'Ash');
    for (const amount of [1, 2, 3, 4]) w.damage(p, wolf, amount, 'melee', false, 'hit');
    wolf.name = 'renamed wolf';
    p.effects.push({ type: 'absorb', name: 'Ward', value: 12, src: p.id, start: 0, until: 10 });
    w.damage(p, mage, 8, 'fire', false, 'hit');
    expect(w.incomingHits.map(hit => hit.amount)).toEqual([2, 3, 4]);
    const remaining = p.hp;
    w.damage(p, mage, remaining + 4, 'fire', false, 'hit');
    expect(w.incomingHits.map(hit => [hit.amount, hit.finishing])).toEqual([[3, false], [4, false], [remaining, true]]);
    expect(w.incomingHits.map(hit => hit.source)).toEqual(['The grey wolf', 'The grey wolf', 'Ash']);
    w.release();
    expect(w.incomingHits).toEqual([]);
    w.kill(p, wolf);
    expect(w.incomingHits).toEqual([]);
  });
  it('instants announce themselves, and heal-over-time ticks say they are ticks', () => {
    const w = new World(2, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'cleric', 2);
    c.level = 10;
    c.specs = autoSpec('cleric', 10, BUILDS.cleric[0]);
    c.x = -606; c.z = 350;
    const p = w.spawnPlayer(c);
    p.hp = Math.round(p.maxHp * 0.3);
    w.events.length = 0;
    expect(w.useAbility(p, 'renew', p.id)).toBeNull();
    expect(w.events.some((ev) => ev.type === 'ability' && ev.id === p.id && ev.ab === 'renew')).toBe(true);
    w.run(3);
    expect(w.events.some((ev) => ev.type === 'heal' && ev.id === p.id && ev.tick)).toBe(true);
  });

  it('a level 5 warden beats a level 5 grey wolf', () => {
    const w = new World(2, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'warden', 2);
    c.level = 5;
    c.x = -606; c.z = 350;
    const p = w.spawnPlayer(c);
    const m = w.makeMob(MOB_BY_ID.grey_wolf, 5, -606, 345);
    w.add(m);
    p.target = m.id;
    p.attacking = true;
    for (let i = 0; i < 20 * 60 && !m.dead && !p.dead; i++) {
      if (!p.queuedStyle && p.endu > 20) w.useAbility(p, 'slash');
      w.tick(0.05);
    }
    expect(m.dead).toBe(true);
    expect(w.char!.xp).toBeGreaterThan(0);
  });

  it('a hit interrupts a spell, Focus prevents it', () => {
    const w = new World(3, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'wizard', 3);
    c.level = 10;
    c.specs = autoSpec('wizard', 10, BUILDS.wizard[0]);
    c.x = 606; c.z = 350;
    const p = w.spawnPlayer(c);
    const m = w.makeMob(MOB_BY_ID.brigand, 10, 606, 348);
    w.add(m);
    p.target = m.id;
    w.useAbility(p, 'fire_bolt');
    expect(p.cast).not.toBeNull();
    w.damage(p, m, 5, 'melee', false, 'hit');
    expect(p.cast).toBeNull();
    p.cds = {};
    w.useAbility(p, 'focus');
    w.useAbility(p, 'fire_bolt');
    w.damage(p, m, 5, 'melee', false, 'hit');
    expect(p.cast).not.toBeNull();
  });

  it('a spell pressed while casting goes off as the cast ends; a hit drops it', () => {
    const w = new World(3, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'wizard', 3);
    c.level = 10;
    c.specs = autoSpec('wizard', 10, BUILDS.wizard[0]);
    c.x = 606; c.z = 350;
    const p = w.spawnPlayer(c);
    const m = w.makeMob(MOB_BY_ID.brigand, 10, 606, 330);
    w.add(m);
    p.target = m.id;
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    const end = p.cast!.end;
    expect(w.useAbility(p, 'frost_lance')).toBeNull();
    expect(p.queuedCast).toBe('frost_lance');
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    expect(p.queuedCast).toBe('fire_bolt'); // the last press wins
    w.useAbility(p, 'fire_bolt');
    expect(p.queuedCast).toBeNull(); // pressing it again takes it back
    w.useAbility(p, 'fire_bolt');
    while (w.t < end) w.tick(0.05);
    expect(p.cast?.ab).toBe('fire_bolt');
    expect(p.cast!.start).toBeLessThanOrEqual(end + 0.051); // on the same tick, no gap
    expect(p.queuedCast).toBeNull();
    w.useAbility(p, 'frost_lance');
    expect(p.queuedCast).toBe('frost_lance');
    w.damage(p, m, 5, 'melee', false, 'hit');
    expect(p.cast).toBeNull();
    expect(p.queuedCast).toBeNull();
  });

  it('styles chain: Backhand only follows Slash', () => {
    const w = new World(4, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'warden', 4);
    c.level = 8;
    c.x = -606; c.z = 350;
    const p = w.spawnPlayer(c);
    const m = w.makeMob(MOB_BY_ID.boar, 8, -606, 348);
    w.add(m);
    const bh = (w as any).styleBlocked(p, m, { req: { follow: 'slash' } });
    expect(bh).toMatch(/Slash/);
    p.lastStyle = { id: 'slash', t: w.t };
    expect((w as any).styleBlocked(p, m, { req: { follow: 'slash' } })).toBeNull();
  });
});

describe('progression', () => {
  it('levels up, earns points and learns abilities by training a line', () => {
    const w = new World(5, { populate: false, headless: true });
    const p = w.spawnPlayer(World.newChar('Bot', 2, 'hunter', 5));
    expect(p.abilities).toEqual(['aimed_shot', 'crippling_arrow', 'evasion']);
    w.gainXp(100000, '');
    expect(w.char!.level).toBeGreaterThan(5);
    expect(p.maxHp).toBeGreaterThan(100);
    expect(p.abilities).not.toContain('quick_shot');
    expect(freePoints(w.char!.level, w.char!.specs)).toBe(pointsAt(w.char!.level));
    for (let i = 0; i < 3; i++) expect(w.train('hunting')).toBeNull();
    expect(w.char!.specs.hunting).toBe(4);
    expect(p.abilities).toContain('quick_shot');
    expect(w.char!.hotbar).toContain('quick_shot');
  });

  it('lines cost n+1 to raise, stop at your level, and respec refunds them', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'warden', 5);
    c.level = 6;
    w.spawnPlayer(c);
    expect(pointsAt(6)).toBe(Math.floor(1.5 * (2 + 3 + 4 + 5 + 6)));
    expect(pointsAt(20)).toBe(313);
    for (let i = 0; i < 5; i++) expect(w.train('blades')).toBeNull();
    expect(c.specs.blades).toBe(6);
    expect(w.train('blades')).toMatch(/above your level/);
    expect(freePoints(6, c.specs)).toBe(30 - lineCost(6));
    for (let i = 0; i < 3; i++) expect(w.train('shields')).toBeNull(); // 2 + 3 + 4 of the 10 left
    expect(w.train('shields')).toMatch(/need 5 points/);
    c.hotbar[5] = 'backhand';
    expect(w.respec()).toMatch(/costs/); // 720 copper at level 6; a new hero has 150
    c.copper = 1000;
    expect(w.respec()).toBeNull();
    expect(c.copper).toBe(1000 - respecCost(6));
    expect(c.specs).toEqual({ blades: 1, shields: 1, defence: 1 });
    expect(c.hotbar).not.toContain('backhand');
    expect(w.player!.abilities).toEqual(['slash', 'shield_bash', 'riposte']);
  });

  it('spells and weapons hit harder with a higher line', () => {
    const w = new World(8, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'wizard', 8);
    c.level = 15;
    const p = w.spawnPlayer(c);
    const fire = ABILITIES.fire_bolt;
    expect(w.powerLevel(p, fire)).toBe(1);
    c.specs.fire = 15;
    expect(w.powerLevel(p, fire)).toBe(15);
    c.specs.fire = 30;
    expect(w.powerLevel(p, fire)).toBe(15);
    const wd = World.newChar('Bot', 0, 'warden', 9);
    wd.level = 15;
    const q = w.spawnPlayer(wd);
    expect(w.weaponSpec(q, false)).toBeCloseTo(0.75 + 0.25 / 15);
    wd.specs.blades = 15;
    expect(w.weaponSpec(q, false)).toBe(1);
  });

  it('computer heroes spend their points within budget', () => {
    for (const cls of CLASS_IDS) for (const b of BUILDS[cls]) for (const lvl of [1, 5, 12, 20, 30]) {
      const sp = autoSpec(cls, lvl, b);
      expect(spent(sp)).toBeLessThanOrEqual(pointsAt(lvl));
      for (const v of Object.values(sp)) expect(v).toBeLessThanOrEqual(Math.max(1, lvl));
    }
    // a specialist maxes one line and gets the second to 14 by level 20
    expect(autoSpec('warden', 20, [1, 0.7, 0])).toEqual({ blades: 20, shields: 14, defence: 1 });
  });

  it('heroes from before lines get a build and a free respec', () => {
    const old = World.newChar('Old', 0, 'cleric', 10) as any;
    delete old.specs;
    old.version = 1;
    old.level = 14;
    old.hotbar = ['mend', 'smite', 'renew', 'sanctuary', null, null, null, null, null, null];
    migrateChar(old);
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.cls).toBe('cleric');
    expect(old.freeRespec).toBe(true);
    expect(spent(old.specs)).toBeLessThanOrEqual(pointsAt(14));
    expect(old.specs.restoration).toBe(14);
    expect(old.hotbar).toContain('greater_mend');
    expect(old.hotbar).not.toContain('sanctuary'); // restoration 15
    for (const ab of ['mend', 'smite', 'renew']) expect(old.hotbar).toContain(ab);
  });

  it('heroes from before realm classes become their realm’s class of the same role', () => {
    const rc = { ...World.newChar('Old', 2, 'wizard', 11), cls: 'runecaller', version: 2, level: 12, specs: { fire: 12, frost: 1, storm: 9 } } as any;
    rc.hotbar = ['fire_bolt', 'frost_lance', 'root', 'focus', null, null, null, null, null, null];
    migrateChar(rc);
    expect(rc.cls).toBe('runecarver');
    expect(rc.specs).toEqual({ runes: 12, frost: 1, darkness: 9 });
    expect(rc.freeRespec).toBe(true);
    expect(rc.hotbar).toContain('frost_lance');
    expect(rc.hotbar).toContain('rune_bolt');
    expect(rc.hotbar).not.toContain('fire_bolt');
    const rg = { ...World.newChar('Old', 1, 'ranger', 12), version: 2, specs: { archery: 1, hunting: 1, survival: 1 } } as any;
    migrateChar(rg);
    expect(rg.cls).toBe('ranger');
    expect(rg.specs).toEqual({ archery: 1, hunting: 1, glamour: 1 });
    const wd = { ...World.newChar('Old', 0, 'warden', 13), version: 2 } as any;
    migrateChar(wd);
    expect(wd.cls).toBe('warden');
    expect(wd.specs).toEqual({ blades: 1, shields: 1, defence: 1 });
  });

});

describe('leading a warband', () => {
  it('soldiers follow the player and fight the player’s target', () => {
    // Keep wandering enemies off the route. The band stops to fight them by design.
    const w = new World(6, { headless: true, populate: false });
    const c = World.newChar('Bot', 0, 'warden', 6);
    c.level = 18;
    const p = w.spawnPlayer(c);
    const b = w.war.spawnBand(0, 'warband', 8);
    const s = w.get(b.members[0])!;
    p.x = s.x + 3;
    p.z = s.z;
    expect(w.war.lead(s, p)).toBe(b);
    // Walk toward the centre, then let the formation catch up.
    for (let i = 0; i < 20 * 12; i++) {
      const d = Math.hypot(p.x, p.z);
      w.input.mx = -p.x / d;
      w.input.mz = -p.z / d;
      w.tick(0.05);
    }
    w.input.mx = w.input.mz = 0;
    w.run(4);
    const alive = b.members.map((id) => w.get(id)!).filter((e) => !e.dead);
    const near = alive.filter((e) => Math.hypot(e.x - p.x, e.z - p.z) < 15);
    expect(near.length).toBeGreaterThan(alive.length / 2);

    const target = w.add(w.makeMob(MOB_BY_ID.troll, 18, p.x + 6, p.z));
    p.target = target.id;
    p.attacking = true;
    w.run(4);
    expect(alive.some(e => target.dmgBy.has(e.id))).toBe(true);
  });
});

describe('races', () => {
  it('every realm has a small, a medium and a large people, and their stat shifts cancel out', () => {
    for (const realm of [0, 1, 2] as const) {
      expect(racesOf(realm).map((r) => RACES[r].size).sort()).toEqual(['large', 'medium', 'small']);
      for (const r of racesOf(realm)) {
        expect(STATS.reduce((sum, s) => sum + (RACES[r].stats[s] ?? 0), 0)).toBe(0);
        for (const c of RACES[r].suits) expect(CLASSES[c].realm).toBe(realm);
      }
    }
  });

  it('a race shifts its hero’s stats, and a troll has more life than a rimeling', () => {
    const plain = classDerived('huskarl', 20);
    const troll = classDerived('huskarl', 20, undefined, undefined, 'troll');
    const rimeling = classDerived('huskarl', 20, undefined, undefined, 'rimeling');
    expect(troll.stats.str - plain.stats.str).toBe(10);
    expect(rimeling.stats.dex - plain.stats.dex).toBe(6);
    expect(troll.maxHp).toBeGreaterThan(rimeling.maxHp);
  });

  it('new heroes keep the race they chose; computer heroes get one of their realm’s by name', () => {
    const w = new World(4, { populate: false, headless: true });
    const c = World.newChar('Grum', 2, 'huskarl', 4, 'troll');
    const p = w.spawnPlayer(c);
    expect(p.race).toBe('troll');
    expect(p.stats.str).toBe(classDerived('huskarl', 1, c.equip, {}, 'troll').stats.str);
    expect(World.newChar('Plain', 1, 'druid', 4).race).toBe('eldwynn');
    for (const realm of [0, 1, 2] as const) {
      for (const cls of classesOf(realm)) {
        const r = raceFor(realm, cls, `${cls}-hero`);
        expect(RACES[r].realm).toBe(realm);
        expect(raceFor(realm, cls, `${cls}-hero`)).toBe(r);
      }
    }
    // every people turns up among a realm's computer heroes
    const seen = new Set(Array.from({ length: 200 }, (_, i) => raceFor(0, 'warden', `hero${i}`)));
    expect([...seen].sort()).toEqual(racesOf(0).sort());
    expect(RACE_IDS.length).toBe(9);
  });

  it('heroes from before races become their realm’s medium people', () => {
    const c = World.newChar('Old', 2, 'seer', 9) as any;
    delete c.race;
    c.version = 6;
    migrateChar(c);
    expect(c.race).toBe('hrothi');
    expect(c.version).toBe(SAVE_VERSION);
  });
});

describe('realm classes', () => {
  it('every realm has one class of each role', () => {
    for (const r of REALM_DEFS) for (const role of ROLES) expect(CLASS_IDS.filter((c) => CLASSES[c].realm === r.id && CLASSES[c].arch === role)).toHaveLength(1);
  });

  it('every class has three lines whose abilities exist, start at 1 and climb', () => {
    for (const c of CLASS_IDS) {
      expect(LINES[c]).toHaveLength(3);
      expect(BUILDS[c].length).toBeGreaterThan(0);
      for (const l of LINES[c]) {
        const lv = l.abilities.map((a) => ABILITIES[a]?.level);
        expect(lv[0], `${c}/${l.id}`).toBe(1);
        for (let i = 1; i < lv.length; i++) expect(lv[i], `${c}/${l.id}/${l.abilities[i]}`).toBeGreaterThan(lv[i - 1]);
      }
    }
  });

  it('names the next ability a line will unlock, and what it costs from here', () => {
    const blades = LINES.warden.find((l) => l.id === 'blades')!;
    const at1 = nextUnlock(blades, 1)!;
    expect(at1.label).toBe('Backhand at 4');
    expect(at1.points).toBe(9);
    expect(at1.cost).toBe('Ranks 2, 3 and 4 cost 9 points.');
    expect(nextUnlockDetail(blades, 1, 1, 0)).toContain('Reach level 4');
    expect(nextUnlockDetail(blades, 1, 1, 0)).toContain('You have 0 points');
    expect(nextUnlockDetail(blades, 1, 8, 3)).toContain('You have 3 points');
    expect(nextUnlockDetail(blades, 1, 8, 3)).not.toContain('Reach level');
    expect(nextUnlockDetail(blades, 1, 8, 3)).not.toContain('You can train');
    expect(nextUnlockDetail(blades, 1, 8, 9)).toContain('You can train toward it now.');
    expect(nextUnlockDetail(blades, 1, 8, 1)).toContain('You have 1 point');
    expect(nextUnlock(blades, 4)!.label).toBe('Flank Cut at 8');
    expect(nextUnlock(blades, 16)).toBeNull();
    expect(nextUnlockDetail(blades, 16, 16, 0)).toBe('Every ability on this line is unlocked.');
    const axes = LINES.huskarl.find((l) => l.id === 'axes')!;
    expect(nextUnlock(axes, 1)!.label).toBe('Gash at 4');
    const tied = nextUnlock({ id: 'x', name: 'X', desc: '', abilities: ['slash', 'shield_bash'] }, 0)!;
    expect(tied.label).toBe('Slash and Shield Bash at 1');
    expect(tied.cost).toBe('Rank 1 costs 1 point.');
    expect(tied.descriptions).toHaveLength(2);
  });

  it('thorns hurt the attacker, drains heal the caster, dazzles make attacks miss', () => {
    const w = new World(11, { populate: false, headless: true });
    const p = w.spawnPlayer(World.newChar('Bot', 1, 'thornguard', 11));
    const m = w.makeMob(MOB_BY_ID.boar, 1, p.x + 2, p.z);
    w.add(m);
    w.addEffect(p, p, { type: 'thorns', dur: 30, value: 0.5 });
    const before = m.hp;
    (w as any).thorns(p, m, 10);
    expect(m.hp).toBe(before - 5);
    w.addEffect(m, p, { type: 'buff', dur: 10, stat: 'hit', value: -0.3, name: 'Dazzled' });
    expect(w.buffSum(m, 'hit')).toBeCloseTo(-0.3);
    const rc = World.newChar('Bot', 2, 'runecarver', 12);
    rc.level = 10;
    const q = w.spawnPlayer(rc);
    q.hp = 10;
    const foe = w.makeMob(MOB_BY_ID.brigand, 10, q.x + 6, q.z);
    w.add(foe);
    (w as any).resolve(q, ABILITIES.drain_life, foe);
    expect(foe.hp < foe.maxHp || q.hp === 10).toBe(true); // resisted spells do nothing
    if (foe.hp < foe.maxHp) expect(q.hp).toBeGreaterThan(10);
  });

  it('a level 8 hero of every class beats a level 6 wolf', () => {
    for (const c of CLASS_IDS) {
      const w = new World(20, { populate: false, headless: true });
      const ch = World.newChar('Bot', CLASSES[c].realm, c, 20);
      ch.level = 8;
      ch.specs = autoSpec(c, 8, BUILDS[c][0]);
      ch.x = -606; ch.z = 350;
      const p = w.spawnPlayer(ch);
      const m = w.makeMob(MOB_BY_ID.grey_wolf, 6, -606, 346);
      w.add(m);
      p.target = m.id;
      p.attacking = true;
      for (let i = 0; i < 20 * 90 && !m.dead && !p.dead; i++) {
        if (!p.cast) for (const ab of p.abilities) if (w.canUse(p, ab, m) === null && ABILITIES[ab].target === 'enemy') { w.useAbility(p, ab, m.id); break; }
        w.tick(0.05);
      }
      expect(m.dead, c).toBe(true);
    }
  });
});

describe('stealth', () => {
  const setup = (cls: 'cutthroat' | 'shade' | 'nightwolf' = 'cutthroat', level = 12, build = 0) => {
    const w = new World(30, { populate: false, headless: true });
    const ch = World.newChar('Bot', CLASSES[cls].realm, cls, 30);
    ch.level = level;
    ch.specs = autoSpec(cls, level, BUILDS[cls][build]);
    ch.x = -606; ch.z = 350;
    const p = w.spawnPlayer(ch);
    return { w, p };
  };

  it('a hidden hero is seen only up close, and attacking brings it out', () => {
    const { w, p } = setup();
    const m = w.makeMob(MOB_BY_ID.grey_wolf, 12, p.x + 20, p.z);
    w.add(m);
    expect(w.useAbility(p, 'stealth')).toBeNull();
    expect(p.stealthed).toBe(true);
    expect(w.canSee(m, p)).toBe(false);
    const r = w.detectRange(m, p);
    expect(r).toBeGreaterThan(1);
    expect(r).toBeLessThan(8);
    p.x = m.x - r + 0.2;
    expect(w.canSee(m, p)).toBe(true);
    p.x = m.x - r - 1;
    w.damage(p, m, 3, 'melee', false, 'hit');
    expect(p.stealthed).toBe(false);
  });

  it('monsters walk past a hidden hero, but not a visible one', () => {
    const { w, p } = setup('shade');
    const m = w.makeMob(MOB_BY_ID.grey_wolf, 12, p.x + 8, p.z);
    w.add(m);
    w.useAbility(p, 'stealth');
    w.run(3);
    expect(m.target).not.toBe(p.id);
    w.unhide(p);
    w.run(3);
    expect(m.target).toBe(p.id);
  });

  it('no hiding mid-fight, but Vanish shakes off pursuers', () => {
    const { w, p } = setup('cutthroat', 16, 1); // the Shadows build
    expect(p.abilities).toContain('vanish');
    const m = w.makeMob(MOB_BY_ID.dire_wolf, 16, p.x + 2, p.z);
    w.add(m);
    w.engage(m, p);
    m.target = p.id;
    m.threat.set(p.id, 50);
    expect(w.useAbility(p, 'stealth')).toMatch(/fight/);
    expect(w.useAbility(p, 'vanish')).toBeNull();
    expect(p.stealthed).toBe(true);
    expect(m.threat.has(p.id)).toBe(false);
    expect(m.target).toBeNull();
  });

  it('Ambush needs hiding and the target’s back; poisons land with every hit', () => {
    const { w, p } = setup('cutthroat', 12);
    const m = w.makeMob(MOB_BY_ID.brigand, 12, p.x + 2, p.z);
    w.add(m);
    m.facing = 0; // facing +x, away from the hero at its back
    expect(w.styleBlocked(p, m, ABILITIES.ambush)).toMatch(/hidden/);
    w.useAbility(p, 'stealth');
    expect(w.styleBlocked(p, m, ABILITIES.ambush)).toBeNull();
    m.facing = Math.PI; // turns to face the hero
    expect(w.styleBlocked(p, m, ABILITIES.ambush)).toMatch(/behind/);
    m.facing = 0;
    w.useAbility(p, 'deadly_poison');
    expect(p.stealthed).toBe(true); // poisons don't break stealth
    (w as any).defenseRoll = () => 'hit';
    p.queuedStyle = 'ambush';
    (w as any).swing(p, m, false);
    expect(p.stealthed).toBe(false);
    expect(w.events.some((ev) => ev.type === 'swing' && ev.style === 'ambush')).toBe(true);
    expect(m.effects.some((f) => f.type === 'dot')).toBe(true);
  });

  it('computer stealthers sneak up and open from hiding', () => {
    let opened = 0;
    for (const cls of ['cutthroat', 'shade', 'nightwolf'] as const) {
      const w = new World(40, { populate: false, headless: true });
      const e = w.makeCombatant('adventurer', cls, CLASSES[cls].realm, 12, -606, 350, 'Sneak');
      e.ai.mode = 'hunt';
      w.add(e);
      const m = w.makeMob(MOB_BY_ID.boar, 11, -606, 372);
      w.add(m);
      e.ai.huntId = m.id;
      w.run(25);
      if (w.events.some((ev) => ev.type === 'swing' && ev.id === e.id && (ev.style === 'ambush' || ev.style === 'garrote'))) opened++;
    }
    expect(opened).toBe(3);
  });
});

describe('realm abilities', () => {
  const hero = (cls: 'warden' | 'wizard' = 'warden', rp = 0) => {
    const w = new World(50, { populate: false, headless: true });
    const ch = World.newChar('Bot', CLASSES[cls].realm, cls, 50);
    ch.level = 20;
    ch.rp = rp;
    ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
    ch.x = -606; ch.z = 350;
    const p = w.spawnPlayer(ch);
    return { w, ch, p };
  };

  it('ten realm levels to a rank, a point for each', () => {
    expect(realmLevel(0)).toEqual({ rank: 0, sub: 0, index: 0 });
    expect(realmLevel(40)).toEqual({ rank: 0, sub: 1, index: 1 });
    expect(realmLevel(399)).toEqual({ rank: 0, sub: 9, index: 9 });
    expect(realmLevel(400)).toEqual({ rank: 1, sub: 0, index: 10 });
    expect(realmLevelText(1200)).toBe('3L0');
    expect(realmLevel(1e9).index).toBe(90);
  });

  it('the next payoff is the next realm level, not the next rank', () => {
    expect(nextRealmLevelRp(0)).toBe(40);
    expect(nextRealmLevelNote(0)).toBe(' · next realm level at 40 RP');
    // 1L4 sits at 160 RP. The next level is 200, while the next rank is still 400.
    expect(realmLevelText(160)).toBe('1L4');
    expect(nextRealmLevelRp(160)).toBe(200);
    expect(nextRealmLevelRp(399)).toBe(400);
    expect(nextRealmLevelRp(400)).toBe(480);
    expect(nextRealmLevelRp(50000)).toBeNull();
    expect(nextRealmLevelNote(50000)).toBe('');
    expect(nextRealmLevelRp(1e9)).toBeNull();
  });

  it('buying levels costs points, and classes can only buy their own', () => {
    const { w, ch, p } = hero('warden', 400); // 10 points
    const hp = p.maxHp;
    expect(w.buyRealmAbility('toughness')).toBeNull(); // 1
    expect(w.buyRealmAbility('toughness')).toBeNull(); // 2
    expect(ch.ras.toughness).toBe(2);
    expect(p.maxHp).toBeGreaterThan(hp);
    expect(raFree(ch.rp, ch.ras)).toBe(7);
    expect(w.buyRealmAbility('mastery_magery')).toMatch(/power/);
    expect(w.buyRealmAbility('purge')).toMatch(/8 realm ability points/);
    expect(w.buyRealmAbility('charge')).toBeNull();
    expect(p.abilities).toContain('charge');
    expect(ch.hotbar).toContain('charge');
    ch.copper = 5000;
    expect(w.respecRealm()).toBeNull();
    expect(ch.ras).toEqual({});
    expect(p.abilities).not.toContain('charge');
    expect(ch.hotbar).not.toContain('charge');
  });

  it('passives do what they say', () => {
    const { w, ch, p } = hero('warden', 1e6);
    const before = { str: p.stats.str, evade: p.evade, weapon: w.weaponSpec(p, false) };
    for (const id of ['aug_str', 'aug_str', 'dodger', 'mastery_arms', 'determination', 'determination', 'avoid_magic'] as const) expect(w.buyRealmAbility(id)).toBeNull();
    expect(p.stats.str).toBe(before.str + 8);
    expect(p.evade).toBeCloseTo(before.evade + 0.01);
    expect(w.weaponSpec(p, false)).toBeCloseTo(before.weapon * 1.03);
    const m = w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z);
    w.add(m);
    w.addEffect(p, m, { type: 'stun', dur: 10 });
    const stun = p.effects.find((f) => f.type === 'stun')!;
    expect(stun.until - stun.start).toBeCloseTo(8);
    expect(ch.ras.avoid_magic).toBe(1);
  });

  it('Purge works while stunned and clears what holds you', () => {
    const { w, p } = hero('wizard', 1e6);
    expect(w.buyRealmAbility('purge')).toBeNull();
    expect(w.buyRealmAbility('raging_power')).toBeNull();
    const m = w.makeMob(MOB_BY_ID.troll, 20, p.x + 2, p.z);
    w.add(m);
    w.addEffect(p, m, { type: 'stun', dur: 6 });
    w.addEffect(p, m, { type: 'dot', dur: 10, value: 0.1 }, 50);
    expect(w.useAbility(p, 'fire_bolt')).toMatch(/stunned/);
    expect(w.useAbility(p, 'purge')).toBeNull();
    expect(p.effects.some((f) => f.type === 'stun' || f.type === 'dot')).toBe(false);
    p.power = 0;
    expect(w.useAbility(p, 'raging_power')).toBeNull();
    expect(p.power).toBe(p.maxPower);
  });

  it('heroes from 0.5 keep their class and lines and start with no realm abilities', () => {
    const old = { ...World.newChar('Old', 1, 'ranger', 51), version: 3, specs: { archery: 12, hunting: 4, glamour: 7 } } as any;
    delete old.ras;
    migrateChar(old);
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.cls).toBe('ranger');
    expect(old.specs).toEqual({ archery: 12, hunting: 4, glamour: 7 });
    expect(old.freeRespec).toBeUndefined();
    expect(old.ras).toEqual({});
  });
});

describe('dungeons', () => {
  const d0 = DUNGEONS[0];

  it('rooms connect through doorways and walls block sight', () => {
    const s = startOf(d0);
    expect(walkable(d0, s.x, s.z, 0.6)).toBe(true);
    const boss = d0.spawns.find((x) => x.kind === 'boss')!;
    // walk the route from the door to the boss: every step stays inside
    let x = s.x, z = s.z;
    for (let i = 0; i < 4000 && Math.hypot(boss.x - x, boss.z - z) > 1; i++) {
      const wp = dungeonRoute(d0, x, z, boss.x, boss.z);
      const dd = Math.hypot(wp.x - x, wp.z - z);
      x += ((wp.x - x) / dd) * Math.min(0.5, dd);
      z += ((wp.z - z) / dd) * Math.min(0.5, dd);
      expect(walkable(d0, x, z)).toBe(true);
    }
    expect(Math.hypot(boss.x - x, boss.z - z)).toBeLessThan(1.5);
    expect(dungeonLos(d0, s.x, s.z, boss.x, boss.z)).toBe(false);
    expect(dungeonLos(d0, s.x, s.z, s.x + 6, s.z)).toBe(true);
  });

  it('entering spawns it fresh, leaving clears it, and dying inside brings you back to its door', () => {
    const w = new World(60, { populate: false, headless: true });
    const ch = World.newChar('Bot', 0, 'warden', 60);
    ch.level = 15;
    const p = w.spawnPlayer(ch);
    const en = w.entrances[0];
    p.x = en.x + 2; p.z = en.z;
    const it = w.interactable();
    expect(it && 'portal' in it && it.portal).toBe('enter');
    expect(w.enterDungeon(d0.id)).toBeNull();
    expect(w.geo.zoneAt(p.x, p.z).kind).toBe('dungeon');
    const inside = w.list.filter((e) => e.dungeon === d0.id);
    expect(inside.some((e) => e.rank === 'boss')).toBe(true);
    expect(inside.filter((e) => e.rank === 'mini')).toHaveLength(2);
    w.kill(p, inside[0]);
    w.release();
    expect(Math.hypot(p.x - startOf(d0).x, p.z - startOf(d0).z)).toBeLessThan(1);
    p.lastCombat = -99;
    expect(w.leaveDungeon()).toBeNull();
    expect(w.list.some((e) => e.dungeon === d0.id)).toBe(false);
    expect(w.geo.zoneAt(p.x, p.z).kind).toBe('home');
  });

  it('new monsters have their tricks: skeletons rise, wisps burst, wraiths lurk, callers mend, chiefs rage', () => {
    const w = new World(61, { populate: false, headless: true });
    const ch = World.newChar('Bot', 0, 'warden', 61);
    ch.level = 14;
    ch.x = -606; ch.z = 350;
    const p = w.spawnPlayer(ch);
    const sk = w.add(w.makeMob(MOB_BY_ID.skeleton, 12, p.x + 3, p.z));
    w.kill(sk, p);
    w.run(4);
    const risen = w.list.find((e) => e.mob?.id === 'skeleton' && !e.dead)!;
    expect(risen.rose).toBe(true);
    w.kill(risen, p);
    w.run(4);
    expect(w.list.some((e) => e.mob?.id === 'skeleton' && !e.dead)).toBe(false);
    const wisp = w.add(w.makeMob(MOB_BY_ID.wisp, 12, p.x + 2, p.z));
    const hp = p.hp;
    w.kill(wisp, p);
    expect(p.hp).toBeLessThan(hp);
    const wr = w.add(w.makeMob(MOB_BY_ID.ice_wraith, 14, p.x + 10, p.z));
    expect(w.canSee(p, wr)).toBe(false);
    p.x = wr.x - 2;
    expect(w.canSee(p, wr)).toBe(true);
    const gc = w.add(w.makeMob(MOB_BY_ID.grave_caller, 14, -580, 300));
    const pal = w.add(w.makeMob(MOB_BY_ID.ghoul, 14, -582, 300));
    pal.hp = Math.round(pal.maxHp * 0.3);
    gc.ai.mode = 'combat';
    gc.target = p.id;
    p.x = gc.x + 12; p.z = gc.z;
    let healed = false;
    for (let i = 0; i < 20 * 20 && !healed; i++) { w.tick(0.05); healed = pal.hp > pal.maxHp * 0.3 + 5; }
    expect(healed).toBe(true);
    const chief = w.add(w.makeMob(MOB_BY_ID.brigand_chief, 12, -560, 280));
    const dmg = chief.dmgMul;
    chief.hp = Math.round(chief.maxHp * 0.2);
    w.bossTick(chief);
    expect(chief.enraged).toBe(true);
    expect(chief.dmgMul).toBeCloseTo(dmg * 1.5);
  });
});

describe('companions', () => {
  const hero = (cls: ClassId = 'warden', level = 16) => {
    const w = new World(70, { populate: false, headless: true });
    const ch = World.newChar('Bot', CLASSES[cls].realm, cls, 70);
    ch.level = level;
    ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
    ch.copper = 100000;
    ch.x = -606; ch.z = 350;
    const p = w.spawnPlayer(ch);
    return { w, ch, p };
  };

  it('hire up to three, they follow, and dismissing one keeps the rest', () => {
    const { w, ch, p } = hero();
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    expect(w.hire('tank')).toMatch(/full/);
    expect(w.companions()).toHaveLength(3);
    expect(w.companions().map((c) => c.cls).sort()).toEqual(['cleric', 'wizard', 'yeoman']);
    expect(ch.copper).toBe(100000 - 3 * World.hireCost(16));
    for (let i = 0; i < 20 * 8; i++) { w.input.mx = 1; w.input.mz = 0; w.tick(0.05); }
    w.input.mx = 0;
    w.run(4);
    for (const c of w.companions()) expect(dist(c, p)).toBeLessThan(9);
    w.dismiss(1);
    expect(ch.party.map((m) => m.role)).toEqual(['healer', 'archer']);
    expect(w.companions()).toHaveLength(2);
  });

  const bySlot = (w: World) => w.companions().slice().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

  it('reserves one rooted enemy through retargeting, ranged casts and area attacks', () => {
    const { w, p } = hero('warden', 20);
    for (const role of ['tank', 'archer', 'caster'] as const) expect(w.hire(role)).toBeNull();
    const [tank, archer] = bySlot(w);
    const a = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + 10, p.z));
    const b = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + 14, p.z));
    const root = () => w.addEffect(b, p, { type: 'root', dur: 30 });
    root();
    a.target = b.target = p.id;
    p.target = a.id;
    p.attacking = true;
    tank.target = b.id;
    tank.attacking = true;
    tank.queuedStyle = 'slash';
    expect(w.useAbility(archer, 'aimed_shot', b.id)).toBeNull();
    w.setRootOrder(b);
    expect(tank.queuedStyle).toBeNull();
    expect(tank.target).toBeNull();
    expect(archer.cast).toBeNull();
    expect(w.canUse(archer, 'volley', a)).toMatch(/root/);
    w.run(0.25);
    for (const hire of w.companions()) expect(hire.target).toBe(a.id);
    expect(b.hp).toBe(b.maxHp);
    // Move the rooted wolf inside a shot that was safe when the archer drew it.
    w.interrupt(archer, '');
    archer.abilities = [...new Set([...archer.abilities, 'volley'])];
    b.x = a.x + 12;
    archer.cds.volley = 0;
    expect(w.useAbility(archer, 'volley', a.id)).toBeNull();
    b.x = a.x + 2;
    w.events.length = 0;
    w.run(2.5);
    expect(w.events.some(ev => ev.type === 'castEnd' && ev.id === archer.id && ev.ab === 'volley' && !ev.ok)).toBe(true);
    expect(b.hp).toBe(b.maxHp);
    w.kill(a, p);
    p.target = b.id;
    p.attacking = false;
    w.run(0.2);
    for (const hire of w.companions()) expect(hire.attacking).toBe(false);
    // Existing damage is allowed to tick and break the root.
    w.damage(b, archer, 3, 'bleed', false, 'hit');
    expect(w.markedRoot()).toBeUndefined();
    expect(b.hp).toBeLessThan(b.maxHp);
    root();
    w.setRootOrder(b);
    w.setRootOrder();
    expect(w.markedRoot()).toBeUndefined();
    w.setRootOrder(b);
    b.stealthed = true;
    b.x = p.x + 30;
    w.run(0.05);
    expect(w.markedRoot()).toBeUndefined();
    b.stealthed = false;
    expect(w.markedRoot()).toBeUndefined();
    w.setRootOrder(b);
    b.effects.find(f => f.type === 'root')!.until = w.t + 0.05;
    w.run(0.1);
    expect(w.markedRoot()).toBeUndefined();
    root();
    w.setRootOrder(b);
    const oldX = p.x;
    p.x = 0;
    w.run(0.05);
    p.x = oldX;
    expect(w.markedRoot()).toBeUndefined();
    w.setRootOrder(b);
    w.kill(b, p);
    expect(w.markedRoot()).toBeUndefined();
  });

  it('recalls a fighting company around a crypt corner while a root holds one hire in place', () => {
    const { w, p } = hero('warden', 20);
    for (const role of ['tank', 'healer', 'archer'] as const) expect(w.hire(role)).toBeNull();
    const d = DUNGEONS[0];
    w.setRegroup(true);
    expect(w.enterDungeon(d.id)).toBeNull();
    expect(w.regrouping).toBe(false);
    const [tank, healer, archer] = bySlot(w);
    p.x = d.ox + 45; p.z = d.oz;
    w.gatherParty(false);
    const foe = w.list.find(e => e.dungeon && e.kind === 'mob' && dist(e, p) < 10)!;
    w.engage(foe, p);
    foe.target = p.id;
    foe.threat.set(p.id, 50);
    tank.target = archer.target = foe.id;
    tank.attacking = archer.attacking = true;
    expect(w.useAbility(archer, 'aimed_shot', foe.id)).toBeNull();
    tank.queuedStyle = 'slash';
    w.setRegroup(true);
    expect(archer.cast).toBeNull();
    expect(tank.queuedStyle).toBeNull();
    tank.effects.push({ type: 'root', name: 'Root', start: w.t, until: w.t + 2, value: 0, src: foe.id });
    const rootedAt = [tank.x, tank.z];
    p.hp = Math.floor(p.maxHp * 0.35);
    w.run(0.2);
    expect(healer.cast?.target === p.id || p.effects.some(f => f.src === healer.id)).toBe(true);
    p.x = d.ox + 52; p.z = d.oz + 28;
    w.run(1);
    expect([tank.x, tank.z]).toEqual(rootedAt);
    for (let i = 0; i < 220; i++) {
      w.tick(0.05);
      for (const c of [tank, healer, archer]) {
        expect(c.attacking).toBe(false);
        expect(walkable(d, c.x, c.z)).toBe(true);
      }
    }
    expect(dist(tank, p)).toBeLessThan(9);
    expect(dist(archer, p)).toBeLessThan(9);
    expect(foe.target).not.toBeNull();
    w.setRegroup(false);
    p.target = foe.id;
    p.attacking = true;
    w.run(1);
    expect(tank.target).not.toBeNull();
    expect(archer.target).not.toBeNull();
    w.setRegroup(true);
    p.lastCombat = -99;
    expect(w.leaveDungeon()).toBeNull();
    expect(w.regrouping).toBe(false);
    w.setRegroup(true);
    p.dead = true;
    w.release();
    expect(w.regrouping).toBe(false);
    w.setRegroup(true);
    w.spawnPlayer(World.newChar('Next', 0, 'warden', 71));
    expect(w.regrouping).toBe(false);
  });

  it('dismissing the middle hireling keeps the healer and moves the last member to slot 1', () => {
    const { w, ch, p } = hero();
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    const [healer, caster, archer] = bySlot(w);
    const foe = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 5, p.x + 30, p.z));
    healer.hp = 12;
    healer.power = 7;
    healer.cds.blessing = 80;
    healer.target = foe.id;
    w.addEffect(healer, p, ABILITIES.blessing.effects![0]);
    p.target = healer.id;

    w.dismiss(1);

    expect(w.get(caster.id)).toBeUndefined();
    expect(ch.party.map((m) => m.role)).toEqual(['healer', 'archer']);
    expect(w.get(healer.id)).toBe(healer);
    expect(healer.slot).toBe(0);
    expect(healer.hp).toBe(12);
    expect(healer.power).toBe(7);
    expect(healer.cds.blessing).toBe(80);
    expect(healer.target).toBe(foe.id);
    expect(healer.dead).toBe(false);
    expect(healer.effects.map((f) => f.name)).toContain('Blessing of Arms');
    expect(p.target).toBe(healer.id);
    expect(w.get(archer.id)).toBe(archer);
    expect(archer.slot).toBe(1);
    expect(archer.hp).toBe(archer.maxHp);
    expect(archer.power).toBe(archer.maxPower);
  });

  it('a fallen companion stays down, dismissing the selected one clears the target, and the open slot can be filled', () => {
    const { w, ch, p } = hero();
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    const [healer, caster, archer] = bySlot(w);
    w.kill(healer, p);
    p.target = caster.id;

    w.dismiss(1);

    expect(w.get(healer.id)).toBe(healer);
    expect(healer.dead).toBe(true);
    expect(healer.slot).toBe(0);
    expect(w.get(caster.id)).toBeUndefined();
    expect(p.target).toBeNull();
    expect(w.get(archer.id)).toBe(archer);
    expect(archer.slot).toBe(1);
    expect(archer.dead).toBe(false);

    expect(w.hire('tank')).toBeNull();
    const company = bySlot(w);
    expect(company.map((c) => c.slot)).toEqual([0, 1, 2]);
    expect(new Set(company.map((c) => c.id)).size).toBe(3);
    expect(ch.party.map((m) => m.role)).toEqual(['healer', 'archer', 'tank']);
    expect(company[0]).toBe(healer);
    expect(company[0].dead).toBe(true);
    expect(company[1]).toBe(archer);
  });

  it('reloads the revised roster, and the survivors still recover out of combat', () => {
    const { w, ch } = hero();
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    const [healer, , archer] = bySlot(w);
    w.dismiss(1);
    const roster = ch.party.map((m) => ({ role: m.role, name: m.name }));

    const w2 = new World(70, { populate: false, headless: true });
    w2.spawnPlayer(ch);
    const loaded = bySlot(w2);
    expect(loaded.map((c) => c.name)).toEqual(roster.map((m) => m.name));
    expect(loaded.map((c) => c.cls)).toEqual(roster.map((m) => classFor(ch.realm, m.role)));
    expect(w2.char!.party.map((m) => ({ role: m.role, name: m.name }))).toEqual(roster);

    for (const c of w.companions()) for (const ab of c.abilities) c.cds[ab] = w.t + 1000;
    healer.hp = Math.round(healer.maxHp * 0.4);
    healer.power = Math.round(healer.maxPower * 0.2);
    healer.lastCombat = -99;
    const hp = healer.hp, power = healer.power;
    w.run(4);
    expect(w.get(healer.id)).toBe(healer);
    expect(healer.dead).toBe(false);
    expect(healer.hp).toBeGreaterThan(hp);
    expect(healer.hp).toBeLessThan(healer.maxHp);
    expect(healer.power).toBeGreaterThan(power);
    expect(archer.slot).toBe(1);
  });

  it('they fight what you fight, heal you, and get up after the fight', () => {
    const { w, ch, p } = hero();
    for (const r of ['healer', 'caster', 'tank'] as const) w.hire(r);
    w.run(1);
    const m = w.add(w.makeMob(MOB_BY_ID.troll, 17, p.x + 12, p.z, undefined, { rank: 'elite' }));
    p.target = m.id;
    p.attacking = true;
    w.engage(p, m);
    p.hp = Math.round(p.maxHp * 0.7);
    for (let i = 0; i < 20 * 120 && !m.dead; i++) w.tick(0.05);
    const healer = w.companions().find((c) => c.cls === 'cleric')!;
    const healed = w.events.some((ev) => ev.type === 'heal' && ev.id === p.id && ev.src === healer.id && ev.amount > 0);
    expect(m.dead).toBe(true);
    expect(healed).toBe(true);
    const share = [...m.dmgBy.entries()].filter(([id]) => id !== p.id).reduce((a, [, v]) => a + v, 0);
    expect(share).toBeGreaterThan(0);
    expect(ch.xp).toBeGreaterThan(0); // the party's kill is yours
    const c = w.companions()[0];
    w.kill(c, m);
    w.run(25);
    expect(w.companions().every((x) => !x.dead)).toBe(true);
  });

  it('the tank holds what is hitting the others', () => {
    const { w, p } = hero('wizard');
    w.hire('tank');
    w.run(1);
    const m = w.add(w.makeMob(MOB_BY_ID.brigand, 15, p.x + 4, p.z));
    w.engage(m, p);
    m.target = p.id;
    m.threat.set(p.id, 40);
    w.run(10);
    expect(m.dead || m.target === w.companions()[0].id).toBe(true);
  });

  it('heroes from 0.6 come with an empty company', () => {
    const old = { ...World.newChar('Old', 2, 'seer', 71), version: 4 } as any;
    delete old.party;
    migrateChar(old);
    expect(old.party).toEqual([]);
    expect(old.version).toBe(SAVE_VERSION);
  });

  it('a lieutenant falls to a group of four, but not to one hero alone', () => {
    const fight = (group: boolean) => {
      const { w, p } = hero('warden', 16);
      if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
      const d0 = DUNGEONS[0];
      w.spawnInstance(d0);
      const mini = w.list.find((e) => e.boss === 'lady_ashgrave')!;
      p.lastCombat = -99;
      p.x = mini.x - 8; p.z = mini.z;
      w.gatherParty(false);
      p.target = mini.id;
      p.attacking = true;
      for (let i = 0; i < 20 * 240 && !mini.dead && !p.dead; i++) {
        if (!p.queuedStyle && p.endu > 15) w.useAbility(p, p.lastStyle?.id === 'slash' && p.abilities.includes('backhand') ? 'backhand' : 'slash');
        w.tick(0.05);
      }
      return { won: mini.dead, alive: !p.dead };
    };
    const g = fight(true);
    expect(g.won).toBe(true);
    const solo = fight(false);
    expect(solo.won && solo.alive).toBe(false);
  }, 60000);
});

describe('dungeon bosses', () => {
  const attempt = (dungeon: number, seed: number, level: number, group: boolean) => {
    const d = DUNGEONS[dungeon];
    const w = new World(seed, { populate: false, headless: true });
    const realm = d.realm === -1 ? 0 : d.realm;
    const cls = classFor(realm, 'tank');
    const ch = World.newChar('Bot', realm, cls, seed);
    ch.level = level;
    ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
    ch.copper = 1e6;
    const p = w.spawnPlayer(ch);
    if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
    w.spawnInstance(d);
    const boss = w.list.find((e) => e.rank === 'boss')!;
    p.x = boss.x - 10; p.z = boss.z;
    w.gatherParty(false);
    p.target = boss.id;
    p.attacking = true;
    const opener = cls === 'huskarl' ? 'cleave' : 'slash';
    for (let i = 0; i < 20 * 300 && !boss.dead && !p.dead; i++) {
      // a plain tank: close in, keep swinging, turn on adds once the boss's are dead,
      // and step out of the ground a boss marks, as anyone who has seen it once would
      const t = w.get(p.target) ?? boss;
      if (t.dead) { p.target = (w.list.find((e) => e.dungeon && !e.dead && e.target != null) ?? boss).id; p.attacking = true; }
      // and get out of sight of a stare that falls on them
      const marked = w.hazards.find((h) => shun(h) && inside(h.shape, p, p.radius + 0.3));
      const stare = w.hazards.find((h) => h.rule === 'gaze' && h.who === p.id && h.stage === 'warning');
      const hide = stare && hideFrom(w, w.get(stare.boss)!, p);
      if (marked) { const to = exit(marked.shape, p, 1.5); w.moveToward(p, to.x, to.z, 0.05); }
      else if (hide) w.moveToward(p, hide.x, hide.z, 0.05);
      else if (Math.hypot(t.x - p.x, t.z - p.z) > t.radius + 2.5) w.moveToward(p, t.x, t.z, 0.05, t.radius + 2);
      if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
      w.tick(0.05);
    }
    return boss.dead && !p.dead;
  };

  it('a group of four at the recommended level beats each boss most of the time; a hero alone does not', () => {
    for (let d = 0; d < DUNGEONS.length; d++) {
      const wins = [301, 302, 303].filter((seed) => attempt(d, seed, DUNGEONS[d].levels[1], true)).length;
      expect(wins, DUNGEONS[d].name).toBeGreaterThanOrEqual(2);
      expect(attempt(d, 304, DUNGEONS[d].levels[1], false), `${DUNGEONS[d].name} solo`).toBe(false);
    }
  }, 120000);
});

describe('drinking draughts', () => {
  const hero = (cls: ClassId, seed: number) => {
    const w = new World(seed, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, cls, seed);
    c.level = 16;
    return { w, c, p: w.spawnPlayer(c) };
  };
  const errors = (w: World, from: number) => w.logs.slice(from).filter((l) => l.kind === 'error').map((l) => l.text);
  const onCooldown = (w: World) => (w.player!.cds.potion ?? 0) > w.t;

  it('a full-health warden keeps the draught and gets no cooldown; a wounded one still heals', () => {
    const { w, c, p } = hero('warden', 70);
    expect(p.hp).toBe(p.maxHp);
    let logs = w.logs.length;
    w.drink('health');
    expect(c.potions.health).toBe(3);
    expect(onCooldown(w)).toBe(false);
    expect(errors(w, logs)).toContain('You are already at full health.');

    p.hp -= 50;
    logs = w.logs.length;
    w.drink('health');
    expect(c.potions.health).toBe(2);
    expect(p.hp).toBeGreaterThan(p.maxHp - 50);
    expect(p.hp).toBeLessThanOrEqual(p.maxHp);
    expect(w.logs.slice(logs).some((l) => l.kind === 'heal' && l.text.includes('heal yourself'))).toBe(true);
    expect(onCooldown(w)).toBe(true);
  });

  it('a full-power wizard keeps the draught and gets no cooldown; a thirsty one still recovers', () => {
    const { w, c, p } = hero('wizard', 71);
    expect(p.power).toBe(p.maxPower);
    let logs = w.logs.length;
    w.drink('power');
    expect(c.potions.power).toBe(2);
    expect(onCooldown(w)).toBe(false);
    expect(errors(w, logs)).toContain('You are already at full power.');

    p.power = 1;
    logs = w.logs.length;
    w.drink('power');
    expect(c.potions.power).toBe(1);
    expect(p.power).toBeGreaterThan(1);
    expect(w.logs.slice(logs).some((l) => l.kind === 'heal' && l.text === 'You feel your power return.')).toBe(true);
    expect(onCooldown(w)).toBe(true);
  });

  it('a warden has no use for a power draught, even at full power', () => {
    const { w, c, p } = hero('warden', 72);
    c.potions.power = 1;
    expect(p.maxPower).toBe(0);
    const logs = w.logs.length;
    w.drink('power');
    expect(errors(w, logs)).toContain('You have no use for that.');
    expect(c.potions.power).toBe(1);
    expect(onCooldown(w)).toBe(false);
  });
});

describe('heals', () => {
  const wounded = () => {
    const w = new World(9, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'cleric', 9);
    c.level = 20;
    const p = w.spawnPlayer(c);
    const wolf = w.makeMob(MOB_BY_ID.grey_wolf, 5, p.x + 2, p.z);
    return { w, p, wolf };
  };
  const said = (w: World, from: number) => w.logs.slice(from).filter((l) => l.kind === 'heal').map((l) => l.text);
  const heals = (w: World, from: number) => w.events.slice(from).filter((e) => e.type === 'heal');

  it('a top-up to full reports whole hit points and still fills you exactly', () => {
    const { w, p } = wounded();
    p.hp = p.maxHp - 6.396000000000015;
    const logs = w.logs.length, ev = w.events.length;
    w.heal(p, p, 80);
    expect(p.hp).toBe(p.maxHp);
    expect(said(w, logs)).toEqual(['You heal yourself for 6 hit points.']);
    expect(heals(w, ev)).toEqual([{ type: 'heal', id: p.id, src: p.id, amount: 6 }]);
  });

  it('keeps a fractional remainder when the heal does not fill you', () => {
    const { w, p } = wounded();
    p.hp = 50.2;
    const logs = w.logs.length, ev = w.events.length;
    w.heal(p, p, 10.2);
    expect(p.hp).toBe(60.2);
    expect(said(w, logs)).toEqual(['You heal yourself for 10 hit points.']);
    expect(heals(w, ev)).toEqual([{ type: 'heal', id: p.id, src: p.id, amount: 10 }]);
  });

  it('rounds a half up, and says nothing for a top-up under half a point or no heal at all', () => {
    const { w, p, wolf } = wounded();
    p.hp = p.maxHp - 6.6;
    let logs = w.logs.length;
    w.heal(p, wolf, 20);
    expect(p.hp).toBe(p.maxHp);
    expect(said(w, logs)).toEqual(['The grey wolf heals you for 7 hit points.']);

    p.hp = p.maxHp - 0.5;
    logs = w.logs.length;
    w.heal(p, p, 4, true);
    expect(p.hp).toBe(p.maxHp);
    expect(said(w, logs)).toEqual(['You heal yourself for 1 hit points.']);

    p.hp = p.maxHp - 0.4;
    logs = w.logs.length;
    const ev = w.events.length;
    w.heal(p, p, 30);
    expect(p.hp).toBe(p.maxHp);
    expect(said(w, logs)).toEqual([]);
    expect(heals(w, ev)).toEqual([{ type: 'heal', id: p.id, src: p.id, amount: 0 }]);

    logs = w.logs.length;
    w.heal(p, p, 12);
    expect(p.hp).toBe(p.maxHp);
    expect(said(w, logs)).toEqual([]);
  });

  it('reports a whole number when you heal someone else, and does nothing to the dead', () => {
    const { w, p, wolf } = wounded();
    wolf.hp = wolf.maxHp - 6.396000000000015;
    const logs = w.logs.length, ev = w.events.length;
    w.heal(wolf, p, 40);
    expect(wolf.hp).toBe(wolf.maxHp);
    expect(said(w, logs)).toEqual(['You heal grey wolf for 6 hit points.']);
    expect(heals(w, ev)).toEqual([{ type: 'heal', id: wolf.id, src: p.id, amount: 6 }]);

    wolf.dead = true;
    wolf.hp = 10;
    const after = w.logs.length;
    w.heal(wolf, p, 8);
    expect(wolf.hp).toBe(10);
    expect(said(w, after)).toEqual([]);
  });
});

describe('backpack', () => {
  it('sorts upgrades first, then by slot and strength, and skips what is too high to wear', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Packer', 0, 'warden', 4);
    w.spawnPlayer(c);
    const worn = c.equip;
    c.bag = [
      { ...worn.feet, uid: 101, af: 0.5 },
      { ...worn.weapon, uid: 102, dps: 0.5 },
      { ...worn.weapon, uid: 103, dps: 90, level: 40 },
      { ...worn.helm, uid: 104, af: 90 },
      { ...worn.weapon, uid: 105, dps: 1 },
    ];
    w.sortBag();
    expect(c.bag.map((it) => it.uid)).toEqual([104, 103, 105, 102, 101]);
    w.equip(103);
    expect(c.equip.weapon.uid).not.toBe(103);
  });

  it('keeps a pin on one of two identical copies through sorting, equipping and a save', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Packer', 0, 'warden', 4);
    w.spawnPlayer(c);
    const worn = c.equip.weapon;
    c.bag = [
      { ...worn, uid: 201, name: 'Side Sword', dps: 1, value: 40 },
      { ...worn, uid: 202, name: 'Side Sword', dps: 1, value: 40 },
    ];
    expect(w.pin(201)).toBe(true);
    w.sortBag();
    expect(c.bag.find((it) => it.uid === 201)!.pinned).toBe(true);
    expect(c.bag.find((it) => it.uid === 202)!.pinned).toBeUndefined();
    w.equip(201);
    expect(c.equip.weapon.uid).toBe(201);
    expect(c.equip.weapon.pinned).toBe(true);
    const saved = JSON.parse(JSON.stringify(w.dump()));
    const again = new World(9, { populate: false, headless: true });
    again.spawnPlayer(saved);
    expect(again.char!.equip.weapon.pinned).toBe(true);
    expect(again.char!.bag.find((it) => it.uid === 202)!.pinned).toBeUndefined();
    expect(again.char!.equip.weapon.uid).toBe(201);
  });

  it('bulk-sells the spare and refuses the pinned sidegrade until it is unpinned', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Packer', 0, 'warden', 4);
    w.spawnPlayer(c);
    const worn = c.equip;
    c.copper = 0;
    c.bag = [
      { ...worn.weapon, uid: 301, name: 'Side Sword', dps: 0.4, value: 50, pinned: true },
      { ...worn.helm, uid: 302, name: 'Spare Helm', af: 0.2, value: 30 },
      { ...worn.helm, uid: 303, name: 'Fine Helm', af: (worn.helm.af ?? 0) + 20, value: 80 },
    ];
    expect(w.sellSpares()).toBe(30);
    expect(c.copper).toBe(30);
    expect(c.bag.map((it) => it.uid).sort()).toEqual([301, 303]);
    expect(w.sell(301)).toBe(false);
    expect(c.copper).toBe(30);
    expect(w.logs.at(-1)!.text).toBe('Unpin the Side Sword before selling it.');
    expect(w.pin(301)).toBe(false);
    expect(w.pin(999)).toBeNull();
    expect(w.sell(301)).toBe(true);
    expect(c.copper).toBe(80);
    expect(c.bag.map((it) => it.uid)).toEqual([303]);
  });

  it('sells nothing when every backpack item is pinned', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Packer', 0, 'warden', 4);
    w.spawnPlayer(c);
    const worn = c.equip;
    c.copper = 100;
    c.bag = [
      { ...worn.weapon, uid: 401, dps: 0.2, value: 10, pinned: true },
      { ...worn.helm, uid: 402, af: 0.1, value: 12, pinned: true },
    ];
    expect(w.sellSpares()).toBe(0);
    expect(c.copper).toBe(100);
    expect(c.bag.map((it) => it.uid)).toEqual([401, 402]);
    expect(c.bag.every((it) => it.pinned)).toBe(true);
  });

  it('returns a pinned weapon to the bag still pinned when something else is equipped', () => {
    const w = new World(5, { populate: false, headless: true });
    const c = World.newChar('Packer', 0, 'warden', 4);
    w.spawnPlayer(c);
    const wornUid = c.equip.weapon.uid;
    expect(w.pin(wornUid)).toBe(true);
    const spare = { ...c.equip.weapon, uid: 501, name: 'Spare Sword', dps: 0.5, value: 10 };
    delete spare.pinned;
    c.bag = [spare];
    w.equip(501);
    expect(c.equip.weapon.uid).toBe(501);
    expect(c.equip.weapon.pinned).toBeUndefined();
    expect(c.bag.find((it) => it.uid === wornUid)!.pinned).toBe(true);
  });
});
