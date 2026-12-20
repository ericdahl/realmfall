import { describe, expect, it } from 'vitest';
import { ABILITIES, BOSSES, CLASSES, classFor } from '../src/game/data';
import { HOME_DUNGEONS, UNDERDEEP } from '../src/game/dungeon';
import type { RealmId } from '../src/game/geo';
import { CHALLENGE_DAYS, CHALLENGES, HEROIC_BOSS_ITEMS, HEROIC_ENRAGE, HEROIC_HP, HEROIC_ITEM_CAP, HEROIC_MOVES, RESTLESS, SPITE, challengeById, challengeEnds, challengeFor, spiteFits, type HeroicChallenge } from '../src/game/heroic';
import { exit } from '../src/game/hazards';
import { startOf, walkable } from '../src/game/dungeon';
import { DAY_SECONDS } from '../src/game/world';
import { STARTER_DUNGEONS } from '../src/game/dungeon';
import { MOB_BY_ID } from '../src/game/data';
import { canWear } from '../src/game/items';
import { movesOf } from '../src/game/bossMoves';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';
import { askPlan } from '../src/game/asks';

/** Restless Dead's tests have its doors offer only it; the rotation has its own. */
const ONLY_RESTLESS = [challengeById('restless')!];

function hero(level = 20, realm: RealmId = 0, seed = 70, challenges: readonly HeroicChallenge[] = ONLY_RESTLESS) {
  const w = new World(seed, { populate: false, headless: true });
  w.challengeList = challenges;
  const ch = World.newChar('Bot', realm, classFor(realm, 'tank'), seed);
  ch.level = level;
  ch.specs = autoSpec(ch.cls, level, BUILDS[ch.cls][0]);
  const p = w.spawnPlayer(ch);
  p.lastCombat = -99;
  return { w, ch, p };
}

const inside = (w: World, id: string) => w.list.filter((e) => e.dungeon === id && e.kind === 'mob');

/** Everything a dungeon spawns, normal and Heroic, side by side. */
function both(id: string) {
  const a = hero(), b = hero();
  expect(a.w.enterDungeon(id)).toBeNull();
  expect(b.w.enterDungeon(id, true)).toBeNull();
  return { normal: inside(a.w, id), heroic: inside(b.w, id), w: b.w, p: b.p };
}

describe('Heroic dungeons', () => {
  it('is refused below level 20, with a reason, and at the Cinder Vault', () => {
    const { w } = hero(19);
    const why = w.enterDungeon('barrowdeep', true);
    expect(why).toMatch(/level 20/);
    expect(w.instance).toBeNull();
    expect(hero(20).w.enterDungeon(UNDERDEEP.id, true)).toMatch(/no Heroic/);
  });

  for (const d of HOME_DUNGEONS) {
    it(`${d.name}: monsters five levels higher, 15% tougher, and every pack one larger`, () => {
      const { normal, heroic, w } = both(d.id);
      expect(w.heroic).toBe(true);
      expect(Math.min(...normal.map((e) => e.level))).toBe(13);
      expect(Math.max(...normal.map((e) => e.level))).toBe(18);
      expect(Math.min(...heroic.map((e) => e.level))).toBe(18);
      expect(Math.max(...heroic.map((e) => e.level))).toBe(23);
      const packs = d.spawns.filter((s) => s.kind === 'pack');
      expect(heroic.length).toBe(normal.length + packs.length);
      // the same monster, five levels up, with 15% more health than one made at that level
      const boss = heroic.find((e) => e.rank === 'boss')!;
      const plain = hero().w.makeMob(boss.mob!, boss.level, 0, 0, undefined, { boss: BOSSES[boss.boss!] });
      expect(boss.maxHp).toBe(Math.round(plain.maxHp * HEROIC_HP));
      expect(boss.hp).toBe(boss.maxHp);
    });
  }

  it('says Heroic in the zone name, and leaving clears it: the next normal entry is back to 13 to 18', () => {
    const { w, p } = hero();
    expect(w.enterDungeon('rotheart', true)).toBeNull();
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow (Heroic)');
    expect(w.logs.some((l) => /on Heroic\. Its monsters are levels 18 to 23/.test(l.text))).toBe(true);
    expect(w.leaveDungeon()).toBeNull();
    expect(w.heroic).toBe(false);
    p.lastCombat = -99;
    expect(w.enterDungeon('rotheart')).toBeNull();
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow');
    const lv = inside(w, 'rotheart').map((e) => e.level);
    expect([Math.min(...lv), Math.max(...lv)]).toEqual([13, 18]);
  });

  /** The company beside the boss, and the boss on the hero. */
  function atBoss(heroic: boolean, id = 'barrowdeep') {
    const { w, p } = hero(20, HOME_DUNGEONS.find((d) => d.id === id)!.realm as RealmId);
    expect(w.enterDungeon(id, heroic)).toBeNull();
    const boss = inside(w, id).find((e) => e.rank === 'boss')!;
    for (const e of inside(w, id)) if (e !== boss) w.remove(e);
    Object.assign(p, { x: boss.x - 4, z: boss.z, hp: 1e7, maxHp: 1e7 });
    boss.target = p.id; boss.threat.set(p.id, 10); boss.ai.mode = 'combat';
    return { w, p, boss };
  }

  it('brings the boss’s first move round sooner, and its rage at 30%', () => {
    const due = (heroic: boolean) => {
      const { w, boss } = atBoss(heroic, 'hrimgard');
      const t0 = w.t;
      w.tick(0.05);
      return boss.cds[`next_${movesOf('hrimthurs')[0].ab}`] - t0;
    };
    const normal = due(false), heroic = due(true);
    expect(normal).toBeCloseTo(movesOf('hrimthurs')[0].first, 1);
    expect(heroic).toBeCloseTo(movesOf('hrimthurs')[0].first * HEROIC_MOVES, 1);
    // Hrimthurs rages at 25% on normal; on Heroic already at 30%
    expect(BOSSES.hrimthurs.enrageAt).toBeLessThan(HEROIC_ENRAGE);
    for (const h of [false, true]) {
      const { w, boss } = atBoss(h, 'hrimgard');
      boss.hp = boss.maxHp * 0.27;
      w.bossTick(boss);
      expect(!!boss.enraged, `heroic=${h}`).toBe(h);
    }
  });

  it('a boss kill gives three Artifacts, a lieutenant one, and nothing a level-20 hero can’t wear', () => {
    const { w, p } = atBoss(true);
    const c = w.char!;
    c.bag = [];
    const boss = inside(w, 'barrowdeep').find((e) => e.rank === 'boss')!;
    boss.dmgBy.set(p.id, boss.maxHp);
    w.kill(boss, p);
    const arts = c.bag.filter((it) => it.rarity === 3);
    expect(arts.length).toBe(HEROIC_BOSS_ITEMS);
    // the lieutenants and packs, killed over and over: every drop wearable at 20, a lieutenant's always an Artifact
    const minis: Entity[] = [], elites: Entity[] = [];
    for (let k = 0; k < 20; k++) {
      p.lastCombat = -99;
      w.leaveDungeon(); p.lastCombat = -99;
      expect(w.enterDungeon('barrowdeep', true)).toBeNull();
      for (const e of inside(w, 'barrowdeep')) (e.rank === 'mini' ? minis : e.rank === 'elite' ? elites : []).push(e);
      for (const e of inside(w, 'barrowdeep')) {
        if (e.rank === 'boss') continue;
        c.bag = c.bag.slice(-10);
        const had = c.bag.length;
        e.dmgBy.set(p.id, e.maxHp);
        w.kill(e, p);
        if (e.rank === 'mini') expect(c.bag.slice(had).some((it) => it.rarity === 3), e.name).toBe(true);
        for (const it of c.bag) {
          expect(it.level).toBeLessThanOrEqual(HEROIC_ITEM_CAP);
          expect(canWear(it, 20)).toBe(true);
        }
      }
    }
    expect(minis.length).toBe(40);
    expect(elites.length).toBeGreaterThan(0);
  });

  it('is offered for no level below 20 and normal entry is unchanged', () => {
    const { w } = hero(18);
    expect(w.enterDungeon('hrimgard')).toBeNull();
    expect(w.heroic).toBe(false);
    const lv = inside(w, 'hrimgard').map((e) => e.level);
    expect([Math.min(...lv), Math.max(...lv)]).toEqual([13, 18]);
  });
});

describe('Heroic challenges', () => {
  /** A test-only registry of four, to see the rotation turn over. */
  const TEST: HeroicChallenge[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, desc: '', counter: '' }));

  it('a door offers the same challenge for the same seed and stretch of days, and turns over between stretches', () => {
    for (const d of HOME_DUNGEONS) {
      for (let day = 1; day <= 30; day++) {
        const first = Math.floor((day - 1) / CHALLENGE_DAYS) * CHALLENGE_DAYS + 1;
        expect(challengeFor(d.id, 7, day, TEST)).toBe(challengeFor(d.id, 7, first, TEST));
      }
      const seen = new Set(Array.from({ length: 30 }, (_, k) => challengeFor(d.id, 7, 1 + k * CHALLENGE_DAYS, TEST)!.id));
      expect(seen.size, d.id).toBeGreaterThan(1);
    }
    // another seed or another door may differ; nothing in the registry means nothing on offer
    const offers = (seed: number) => HOME_DUNGEONS.map((d) => challengeFor(d.id, seed, 1, TEST)!.id).join();
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(offers)).size).toBeGreaterThan(1);
    expect(challengeFor('barrowdeep', 7, 1, [])).toBeNull();
    expect([challengeEnds(1), challengeEnds(3), challengeEnds(4)]).toEqual([3, 3, 6]);
    // only playable entries are registered, and each door offers each of them in its turn
    expect(CHALLENGES.map((c) => c.id)).toEqual(['restless', 'spite', 'expeditions']);
    for (const d of HOME_DUNGEONS) {
      const ids = new Set(Array.from({ length: 30 }, (_, k) => challengeFor(d.id, 70, 1 + k * CHALLENGE_DAYS)!.id));
      expect([...ids].sort(), d.id).toEqual(['expeditions', 'restless', 'spite']);
    }
  });

  it('is offered with Heroic only: not below 20, not at a first dungeon, not at the Cinder Vault', () => {
    expect(hero(19).w.enterDungeon('barrowdeep', true, true)).toMatch(/level 20/);
    const { w } = hero();
    expect(w.challengeAt(UNDERDEEP)).toBeNull();
    expect(w.challengeAt(STARTER_DUNGEONS[0])).toBeNull();
    expect(w.enterDungeon(STARTER_DUNGEONS[0].id, false, true)).toMatch(/no Heroic/);
    expect(w.challengeAt(HOME_DUNGEONS[0])!.id).toBe('restless');
  });

  it('marks one monster in each pack that has one that stays down, the same ones each time, and changes nothing else', () => {
    for (const d of HOME_DUNGEONS) {
      const a = hero(), b = hero(), c = hero();
      expect(a.w.enterDungeon(d.id, true)).toBeNull();
      expect(b.w.enterDungeon(d.id, true, true)).toBeNull();
      expect(c.w.enterDungeon(d.id, true, true)).toBeNull();
      expect(b.w.challenge).toBe('restless');
      expect(b.w.heroic).toBe(true);
      const plain = inside(a.w, d.id), dared = inside(b.w, d.id), again = inside(c.w, d.id);
      // the same monsters, levels and health as plain Heroic, and the game's own dice untouched
      expect(dared.map((e) => [e.mob!.id, e.level, e.maxHp])).toEqual(plain.map((e) => [e.mob!.id, e.level, e.maxHp]));
      expect(b.w.rng.next()).toBe(a.w.rng.next());
      const restless = dared.filter((e) => e.restless);
      expect(again.filter((e) => e.restless).map((e) => dared.indexOf(dared.find((o) => o.x === e.x && o.z === e.z)!))).toEqual(restless.map((e) => dared.indexOf(e)));
      const packs = d.spawns.filter((s) => s.kind === 'pack');
      const able = packs.filter((s) => s.mobs.some((m) => !MOB_BY_ID[m].rises));
      expect(restless.length, d.id).toBe(able.length);
      for (const e of restless) {
        expect(e.rank).toBe('elite');
        expect(e.mob!.rises).toBeFalsy();
        expect(e.name).toBe(`restless ${e.mob!.name}`);
      }
      expect(plain.some((e) => e.restless)).toBe(false);
      expect(b.w.zoneAt(b.p.x, b.p.z).name).toBe(`${d.name} (Heroic: Restless Dead)`);
      expect(b.w.logs.some((l) => l.text.startsWith('Restless Dead: '))).toBe(true);
      // and in every one of them, a restless monster that falls leaves a heaving grave
      const r = restless[0];
      Object.assign(b.p, { x: r.x - 5, z: r.z });
      r.dmgBy.set(b.p.id, r.maxHp);
      b.w.kill(r, b.p);
      expect(b.w.hazards.filter((h) => h.rule === 'restless' && h.who === r.id), d.id).toHaveLength(1);
      expect(b.w.logs.some((l) => l.text === `The ${r.name}’s grave heaves. Stand on it to hold it shut!`), d.id).toBe(true);
    }
  });

  it('stays fixed for the run when the door turns over, and leaving ends it', () => {
    // the two that mark monsters, so the run's marks can be followed
    const { w, p, ch } = hero(20, 0, 70, CHALLENGES.filter((c) => c.id !== 'expeditions'));
    const d = HOME_DUNGEONS.find((x) => x.id === 'rotheart')!;
    const taken = w.challengeAt(d)!.id;
    expect(w.enterDungeon('rotheart', true, true)).toBeNull();
    expect(w.challenge).toBe(taken);
    const marked = inside(w, 'rotheart').filter((e) => e.restless || e.spiteful).map((e) => e.id);
    expect(marked.length).toBeGreaterThan(0);
    // days go by until the door offers the other one
    for (let k = 0; k < 30 && w.challengeAt(d)!.id === taken; k++) ch.played += DAY_SECONDS * CHALLENGE_DAYS;
    expect(w.challengeAt(d)!.id).not.toBe(taken);
    w.tick(0.05);
    expect(w.challenge).toBe(taken);
    expect(inside(w, 'rotheart').filter((e) => e.restless || e.spiteful).map((e) => e.id)).toEqual(marked);
    p.lastCombat = -99;
    expect(w.leaveDungeon()).toBeNull();
    expect(w.challenge).toBeNull();
    p.lastCombat = -99;
    expect(w.enterDungeon('rotheart', true)).toBeNull();
    expect(w.challenge).toBeNull();
    expect(inside(w, 'rotheart').some((e) => e.restless || e.spiteful)).toBe(false);
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow (Heroic)');
  });

  /** In Barrowdeep with the challenge, the hero far from everything but one restless monster, which falls. */
  function felled(hire: ('healer' | 'caster' | 'archer')[] = []) {
    const { w, p, ch } = hero();
    ch.copper = 1e6;
    for (const r of hire) expect(w.hire(r)).toBeNull();
    expect(w.enterDungeon('barrowdeep', true, true)).toBeNull();
    const r = inside(w, 'barrowdeep').find((e) => e.restless && e.mob!.id === 'ghoul')!;
    // the rest of its pack, apart from one skeleton, goes
    const pack = inside(w, 'barrowdeep').filter((e) => e !== r && Math.hypot(e.x - r.x, e.z - r.z) < 8);
    const bones = pack.find((e) => e.mob!.rises);
    for (const e of inside(w, 'barrowdeep')) if (e !== r && e !== bones && e.rank !== 'boss') w.remove(e);
    Object.assign(p, { x: r.x - 6, z: r.z, hp: 1e7, maxHp: 1e7 });
    for (const c of w.companions()) Object.assign(c, { x: r.x - 7, z: r.z + 1 });
    if (bones) Object.assign(bones, { x: r.x + 3, z: r.z + 3 });
    w.tick(0.05);
    const kills = ch.kills;
    r.dmgBy.set(p.id, r.maxHp);
    w.kill(r, p);
    const g = w.hazards.find((h) => h.rule === 'restless')!;
    expect(g, 'its grave heaves').toBeDefined();
    return { w, p, ch, r, g, bones, kills };
  }

  const risen = (w: World) => inside(w, 'barrowdeep').filter((e) => e.name.startsWith('risen '));
  const stand = (p: Entity, g: { shape: { x: number; z: number } }) => Object.assign(p, { x: g.shape.x, z: g.shape.z });
  const away = (p: Entity, g: { shape: { x: number; z: number } }) => Object.assign(p, { x: g.shape.x - 6, z: g.shape.z });

  it('a grave held for a whole second stays shut; the first kill pays as on Heroic', () => {
    const { w, p, ch, g, kills } = felled();
    expect(ch.kills).toBe(kills + 1);
    expect(w.logs.some((l) => l.text === 'The restless ghoul’s grave heaves. Stand on it to hold it shut!')).toBe(true);
    stand(p, g);
    w.run(RESTLESS.hold + 0.1);
    expect(g.stage).toBe('struck');
    expect(w.logs.some((l) => l.text === 'You stamp the grave shut.')).toBe(true);
    away(p, g);
    w.run(RESTLESS.warn + 1);
    expect(risen(w)).toHaveLength(0);
    expect(w.hazards.some((h) => h.rule === 'restless')).toBe(false);
  });

  it('a grave left alone lets out a weaker echo worth nothing, which makes no grave of its own', () => {
    const { w, p, ch, r, g } = felled();
    expect(g.until - g.start).toBe(RESTLESS.warn);
    w.run(RESTLESS.warn + 0.1);
    const [m] = risen(w);
    expect(m, 'it climbs out').toBeDefined();
    expect(m.name).toBe('risen ghoul');
    expect(m.hp).toBe(Math.round(m.maxHp * RESTLESS.hp));
    expect(m.target).toBe(p.id);
    expect(w.get(r.id)).toBeUndefined();
    expect(w.logs.some((l) => l.text === 'The restless ghoul claws its way out of its grave!')).toBe(true);
    const kills = ch.kills, bag = ch.bag.length, xp = ch.xp;
    m.dmgBy.set(p.id, m.maxHp);
    w.kill(m, p);
    expect([ch.kills, ch.bag.length, ch.xp]).toEqual([kills, bag, xp]);
    expect(w.hazards.some((h) => h.rule === 'restless')).toBe(false);
    w.run(RESTLESS.warn + 1);
    expect(risen(w).filter((e) => !e.dead)).toHaveLength(0);
  });

  it('a step off starts the second again, and one who steps on too late can’t hold it', () => {
    const { w, p, g } = felled();
    stand(p, g); w.run(0.6);
    away(p, g); w.run(0.2);
    stand(p, g); w.run(0.6);
    expect(g.stage).toBe('warning');
    away(p, g);
    while (g.until - w.t > 0.5) w.tick(0.05);
    stand(p, g);
    w.run(1);
    expect(risen(w)).toHaveLength(1);
  });

  it('held from a second before the end, it is shut on the very last tick', () => {
    const { w, p, g } = felled();
    while (g.until - w.t > 1.06) w.tick(0.05);
    stand(p, g);
    w.run(1.5);
    expect(w.logs.some((l) => l.text === 'You stamp the grave shut.')).toBe(true);
    expect(risen(w)).toHaveLength(0);
  });

  it('one who falls on the grave holds it no longer', () => {
    const { w, p, g, bones } = felled();
    stand(p, g);
    w.run(0.5);
    w.kill(p, bones ?? p);
    w.run(RESTLESS.warn);
    expect(risen(w)).toHaveLength(1);
  });

  it('a skeleton in the same fight still pulls itself together, once, beside a restless grave', () => {
    const { w, p, g, bones } = felled();
    expect(bones, 'the pack has a skeleton').toBeDefined();
    expect(bones!.restless).toBeFalsy();
    bones!.dmgBy.set(p.id, bones!.maxHp);
    w.kill(bones!, p);
    stand(p, g);
    w.run(4);
    const up = inside(w, 'barrowdeep').filter((e) => e.mob!.id === 'skeleton' && e.rose && !e.dead);
    expect(up).toHaveLength(1);
    expect(risen(w)).toHaveLength(0);
    expect(w.hazards.some((h) => h.rule === 'restless' && h.stage === 'warning')).toBe(false);
  });

  it('a companion goes and holds the grave on their own', () => {
    const { w, p, g } = felled(['caster', 'healer']);
    away(p, g);
    w.run(RESTLESS.warn + 0.5);
    expect(risen(w)).toHaveLength(0);
    expect(w.logs.some((l) => / holds the grave shut\.$/.test(l.text))).toBe(true);
  });

  it('a companion keeps out of a blow about to land, even to hold a grave', () => {
    const { w, p, g, bones } = felled(['caster']);
    away(p, g);
    const [c] = w.companions();
    // the skeleton marks the ground over the grave for longer than the grave heaves
    w.mark(bones!, 'grave_cleave', { kind: 'circle', x: g.shape.x, z: g.shape.z, r: 4 }, RESTLESS.warn + 1, { dmg: 0.5, school: 'void' });
    for (let i = 0; i < 20 * (RESTLESS.warn - 0.2); i++) {
      w.tick(0.05);
      // it doesn't go to the grave and hover at the blow's edge: it leaves it be
      expect(c.ai.grave).toBeUndefined();
      expect(Math.hypot(c.x - g.shape.x, c.z - g.shape.z)).toBeGreaterThan(5.5);
    }
  });

  it('a companion holding a grave is not the one a call for help goes to, and the call says so', () => {
    const { w, p, g } = felled(['healer']);
    away(p, g);
    const [c] = w.companions();
    for (let i = 0; i < 20 && c.ai.grave == null; i++) w.tick(0.05);
    expect(c.ai.grave, 'the healer goes to the grave').toBe(g.id);
    if (c.cast) w.interrupt(c, 'test');
    p.hp = p.maxHp / 2;
    const plan = askPlan(w, 'heal');
    expect(plan.helper).toBeUndefined();
    expect(plan.why).toBe(`${c.name} is holding a grave shut.`);
  });

  it('a companion answering a call for help leaves the grave to another', () => {
    // (the healer hired first thinks first, so it would take the grave before the caster could)
    const { w, p, g } = felled(['healer', 'caster']);
    away(p, g);
    const healer = w.companions().find((c) => CLASSES[c.cls!].arch === 'healer')!;
    const caster = w.companions().find((c) => c !== healer)!;
    // the healer stands nearest the grave, so it would be the one to go
    Object.assign(healer, { x: g.shape.x - 2, z: g.shape.z });
    p.hp = p.maxHp / 2;
    expect(w.ask('heal').helper).toBe(healer);
    w.run(1);
    expect(healer.ai.grave).toBeUndefined();
    expect(caster.ai.grave).toBe(g.id);
    w.run(RESTLESS.warn);
    expect(risen(w)).toHaveLength(0);
    const said = w.logs.map((l) => l.text);
    expect(said).toContain(`${healer.name} will heal you with Sanctuary.`);
    expect(said.some((t) => t.startsWith(`${healer.name} heals you`))).toBe(true);
  });

  it('a pending grave goes with the run: nothing climbs out after leaving', () => {
    const { w, p } = felled();
    p.lastCombat = -99;
    w.clearInstance();
    expect(w.hazards).toHaveLength(0);
    w.run(RESTLESS.warn + 1);
    expect(w.list.some((e) => e.name.startsWith('risen '))).toBe(false);
  });
});

describe('Spiteful Dead', () => {
  const ONLY_SPITE = [challengeById('spite')!];
  const spiteHero = (seed = 70) => hero(20, 0, seed, ONLY_SPITE);
  const patches = (w: World) => w.hazards.filter((h) => h.spite);

  /**
   * In a home dungeon with the challenge, the party far from everything but one spiteful monster,
   * which falls where it stands: in its pack's room.
   */
  function fallen(id = 'barrowdeep', hire: ('healer' | 'caster' | 'archer')[] = []) {
    const { w, p, ch } = spiteHero();
    ch.copper = 1e6;
    for (const r of hire) expect(w.hire(r)).toBeNull();
    expect(w.enterDungeon(id, true, true)).toBeNull();
    const s = inside(w, id).find((e) => e.spiteful && spiteFits(dungeonOf(id), e.x, e.z))!;
    expect(s, 'a spiteful monster in a room').toBeDefined();
    for (const e of inside(w, id)) if (e !== s && e.rank !== 'boss') w.remove(e);
    Object.assign(p, { x: s.x - 8, z: s.z, hp: 1e6, maxHp: 1e6 });
    for (const c of w.companions()) Object.assign(c, { x: s.x - 9, z: s.z + 1 });
    w.tick(0.05);
    s.dmgBy.set(p.id, s.maxHp);
    w.kill(s, p);
    const g = patches(w)[0];
    expect(g, 'its ground is marked').toBeDefined();
    return { w, p, ch, s, g };
  }
  const dungeonOf = (id: string) => HOME_DUNGEONS.find((d) => d.id === id)!;
  /** Each blow the spite has landed on someone: when, and how much. */
  const bites = (w: World, who: Entity) => {
    const out: { t: number; amount: number }[] = [];
    const hit = w.damage.bind(w);
    w.damage = (t, a, amount, ...rest) => {
      if (t === who && a.spiteful) out.push({ t: w.t, amount });
      return hit(t, a, amount, ...rest);
    };
    return out;
  };

  it('marks one monster in each pack whose death does nothing else, the same ones each time, and changes nothing else', () => {
    for (const d of HOME_DUNGEONS) {
      const a = hero(), b = spiteHero(), c = spiteHero();
      expect(a.w.enterDungeon(d.id, true)).toBeNull();
      expect(b.w.enterDungeon(d.id, true, true)).toBeNull();
      expect(c.w.enterDungeon(d.id, true, true)).toBeNull();
      expect(b.w.challenge).toBe('spite');
      const plain = inside(a.w, d.id), dared = inside(b.w, d.id), again = inside(c.w, d.id);
      expect(dared.map((e) => [e.mob!.id, e.level, e.maxHp])).toEqual(plain.map((e) => [e.mob!.id, e.level, e.maxHp]));
      expect(b.w.rng.next()).toBe(a.w.rng.next());
      const spiteful = dared.filter((e) => e.spiteful);
      expect(again.filter((e) => e.spiteful).map((e) => [e.x, e.z])).toEqual(spiteful.map((e) => [e.x, e.z]));
      const packs = d.spawns.filter((s) => s.kind === 'pack');
      const able = packs.filter((s) => s.mobs.some((m) => !MOB_BY_ID[m].rises && !MOB_BY_ID[m].explodes && !MOB_BY_ID[m].splits));
      expect(spiteful.length, d.id).toBe(able.length);
      expect(spiteful.length, d.id).toBeGreaterThan(2);
      for (const e of spiteful) {
        expect(e.rank).toBe('elite');
        expect(e.mob!.rises || e.mob!.explodes || e.mob!.splits).toBeFalsy();
        expect(e.name).toBe(`spiteful ${e.mob!.name}`);
        expect(e.restless).toBeFalsy();
      }
      expect(b.w.zoneAt(b.p.x, b.p.z).name).toBe(`${d.name} (Heroic: Spiteful Dead)`);
      expect(b.w.logs.some((l) => l.text.startsWith('Spiteful Dead: '))).toBe(true);
    }
  });

  it('its ground is marked for a second and a half, then bites three times a second apart, and is gone', () => {
    const { w, p, g } = fallen();
    expect(g.shape).toMatchObject({ kind: 'circle', r: SPITE.r });
    expect(g.school).toBe('void');
    expect(w.logs.some((l) => l.text === 'The spiteful ghoul curses the ground where it falls. Get out of it!')).toBe(true);
    const at = w.t;
    // the warning the renderer fills is the time to the first bite
    expect(g.until - g.start).toBeCloseTo(SPITE.warn, 5);
    const got = bites(w, p);
    Object.assign(p, { x: g.shape.x, z: g.shape.z });
    w.run(5);
    expect(got.map((b) => Math.round((b.t - at) * 10) / 10)).toEqual([1.5, 2.5, 3.5]);
    for (const b of got) expect(b.amount).toBe(Math.round(p.maxHp * SPITE.dmg));
    expect(w.logs.filter((l) => l.text === 'The spiteful ground bites at you!')).toHaveLength(1);
    expect(patches(w)).toHaveLength(0);
  });

  it('there is always a way out: one step clear before the warning ends, and nothing bites', () => {
    const { w, p, g } = fallen();
    const dg = dungeonOf('barrowdeep');
    const got = bites(w, p);
    Object.assign(p, { x: g.shape.x + 0.5, z: g.shape.z });
    w.run(0.5);
    const out = exit(g.shape, p, 1);
    expect(walkable(dg, out.x, out.z, p.radius)).toBe(true);
    Object.assign(p, out);
    w.run(4);
    expect(got).toEqual([]);
  });

  it('companions step out on their own, before it bites', () => {
    const { w, g } = fallen('barrowdeep', ['caster', 'archer']);
    const cs = w.companions();
    const got = cs.map((c) => bites(w, c));
    cs.forEach((c, i) => Object.assign(c, { x: g.shape.x + (i ? 0.6 : -0.6), z: g.shape.z }));
    w.run(4);
    for (const c of cs) expect(Math.hypot(c.x - g.shape.x, c.z - g.shape.z), c.name).toBeGreaterThan(SPITE.r);
    expect(got.flat()).toEqual([]);
  });

  /** In Barrowdeep with the challenge and the companions named, one spiteful monster left, in its room. */
  function before(hire: ('healer' | 'caster' | 'archer')[]) {
    const { w, p, ch } = spiteHero();
    ch.copper = 1e6;
    for (const r of hire) expect(w.hire(r)).toBeNull();
    expect(w.enterDungeon('barrowdeep', true, true)).toBeNull();
    const s = inside(w, 'barrowdeep').find((e) => e.spiteful && spiteFits(dungeonOf('barrowdeep'), e.x, e.z))!;
    for (const e of inside(w, 'barrowdeep')) if (e !== s && e.rank !== 'boss') w.remove(e);
    s.ai.think = Infinity;
    Object.assign(p, { x: s.x - 8, z: s.z, hp: 5e5, maxHp: 1e6 });
    const cs = w.companions().slice().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    for (const c of cs) Object.assign(c, { x: s.x + 0.4, z: s.z });
    w.tick(0.05);
    return { w, p, s, cs };
  }
  const watchBreaks = (w: World) => {
    const broken: string[] = [];
    const interrupt = w.interrupt.bind(w);
    w.interrupt = (e, ...rest) => { if (e.cast) broken.push(`${e.name}: ${e.cast.ab}`); return interrupt(e, ...rest); };
    return broken;
  };

  it('a healer finishes a heal that lands before the ground bites, then steps out; a caster drops its spell and goes', () => {
    const { w, p, s, cs } = before(['healer', 'caster']);
    const [healer, caster] = cs;
    healer.cds = {};
    caster.cds = {};
    expect(w.useAbility(healer, 'mend', p.id)).toBeNull();
    const mend = healer.cast!;
    // the Mend nearly done, the healer near the edge of where the ground will be marked: it lands a
    // moment after the spiteful one falls, with time to step out after
    while (w.t < mend.end - 0.3) w.tick(0.05);
    Object.assign(healer, { x: s.x + 1.8, z: s.z });
    expect(healer.cast?.start).toBe(mend.start);
    // the caster starts a spell, and the spiteful one falls
    const foe = w.add(w.makeMob(MOB_BY_ID.ghoul, 20, caster.x + 15, caster.z));
    foe.ai.think = Infinity;
    const nuke = caster.abilities.find((ab) => ABILITIES[ab]?.kind === 'spell' && !ABILITIES[ab].heal && w.useBlock(caster, ab, foe) === null)!;
    expect(w.useAbility(caster, nuke, foe.id)).toBeNull();
    // (it had wandered after the hero meanwhile)
    Object.assign(caster, { x: s.x + 0.4, z: s.z + 0.4 });
    const broken = watchBreaks(w);
    const got = cs.map((c) => bites(w, c));
    const hp = p.hp;
    s.dmgBy.set(p.id, s.maxHp);
    w.kill(s, p);
    const g = patches(w)[0];
    expect(g.until).toBeGreaterThan(mend.end);
    // (each thinks a few times a second)
    w.run(0.3);
    expect(broken).toEqual([`${caster.name}: ${nuke}`]);
    expect(healer.cast?.start).toBe(mend.start);
    w.run(3.2);
    // the Mend landed, and neither was bitten
    expect(broken).toHaveLength(1);
    expect(p.hp).toBeGreaterThan(hp);
    expect(got.flat()).toEqual([]);
    expect(Math.hypot(healer.x - g.shape.x, healer.z - g.shape.z)).toBeGreaterThan(SPITE.r);
  });

  it('a heal that would land after the bite is dropped: the healer steps out at once', () => {
    const { w, p, s, cs: [healer] } = before(['healer']);
    healer.cds = {};
    expect(w.useAbility(healer, 'mend', p.id)).toBeNull();
    const broken = watchBreaks(w);
    const got = bites(w, healer);
    s.dmgBy.set(p.id, s.maxHp);
    w.kill(s, p);
    w.run(0.5);
    expect(broken).toEqual([`${healer.name}: mend`]);
    w.run(4);
    expect(got).toEqual([]);
  });

  it('one held where it stands, stunned, takes every bite', () => {
    const { w, g } = fallen('barrowdeep', ['caster']);
    const [c] = w.companions();
    Object.assign(c, { x: g.shape.x, z: g.shape.z });
    w.addEffect(c, c, { type: 'stun', dur: 6 }, 0, 0, 'test');
    const got = bites(w, c);
    w.run(4);
    expect(got).toHaveLength(SPITE.pulses);
  });

  it('where two overlap, one standing in both is bitten once a pulse; and no more than three lie at once', () => {
    const { w, p, ch, g } = fallen();
    // three more spiteful deaths on the same spot, one after another
    const more = [0, 1, 2].map(() => {
      const m = w.add(w.makeMob(MOB_BY_ID.ghoul, 20, g.shape.x + 0.5, g.shape.z));
      Object.assign(m, { spiteful: true, name: 'spiteful ghoul', dungeon: 'barrowdeep' });
      return m;
    });
    w.kill(more[0], p);
    expect(patches(w)).toHaveLength(2);
    w.kill(more[1], p);
    const from = w.logs.length;
    w.kill(more[2], p);
    expect(patches(w)).toHaveLength(SPITE.most);
    expect(w.logs.slice(from).some((l) => l.text === 'The spiteful ghoul’s spite finds no ground to take.')).toBe(true);
    const got = bites(w, p);
    Object.assign(p, { x: g.shape.x + 0.2, z: g.shape.z });
    w.run(5);
    // the patches' bites fall on the same moments: one each
    const times = got.map((b) => b.t);
    expect(new Set(times).size).toBe(times.length);
    expect(got.length).toBe(SPITE.pulses);
    expect(ch.kills).toBeGreaterThan(0);
  });

  it('never shuts the way: not in a corridor or a doorway, not by the way in or out', () => {
    for (const d of HOME_DUNGEONS) {
      const s = startOf(d);
      expect(spiteFits(d, s.x, s.z), d.id).toBe(false);
      expect(spiteFits(d, d.ox - 8, d.oz), d.id).toBe(false);
      // a corridor: a rectangle at most 6 m across, at its middle
      const narrow = d.rects.filter((r) => Math.min(r.x1 - r.x0, r.z1 - r.z0) <= 6 && Math.max(r.x1 - r.x0, r.z1 - r.z0) >= 14);
      expect(narrow.length, d.id).toBeGreaterThan(0);
      for (const r of narrow) {
        const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
        if (!walkable(d, x, z, 0.5)) continue;
        expect(spiteFits(d, x, z), `${d.id} corridor at ${x},${z}`).toBe(false);
      }
      // while each pack's own room has room for it
      const packs = d.spawns.filter((sp) => sp.kind === 'pack');
      expect(packs.filter((sp) => spiteFits(d, sp.x, sp.z)).length, d.id).toBeGreaterThanOrEqual(packs.length - 1);
    }
  });

  it('a spiteful monster felled in a doorway curses nothing, and says so', () => {
    const { w, p } = spiteHero();
    expect(w.enterDungeon('barrowdeep', true, true)).toBeNull();
    const d = dungeonOf('barrowdeep');
    const r = d.rects.find((x) => Math.min(x.x1 - x.x0, x.z1 - x.z0) <= 6 && Math.max(x.x1 - x.x0, x.z1 - x.z0) >= 14 && walkable(d, (x.x0 + x.x1) / 2, (x.z0 + x.z1) / 2, 0.5))!;
    const m = inside(w, 'barrowdeep').find((e) => e.spiteful)!;
    Object.assign(m, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
    Object.assign(p, { x: m.x - 5, z: m.z });
    w.kill(m, p);
    expect(patches(w)).toHaveLength(0);
    expect(w.logs.some((l) => l.text === `The ${m.name}’s spite finds no ground to take.`)).toBe(true);
  });

  it('bites only the party, and only on its own level: not monsters, not one on the floor below', () => {
    const { w, p, g } = fallen('barrowdeep', ['caster']);
    const [c] = w.companions();
    const m = w.add(w.makeMob(MOB_BY_ID.ghoul, 20, g.shape.x, g.shape.z + 0.5));
    m.ai.think = Infinity;
    Object.assign(c, { x: g.shape.x + 0.5, z: g.shape.z });
    expect(w.harms(g, c)).toBe(true);
    expect(w.harms(g, m)).toBe(false);
    c.y = g.y - 1.5;
    expect(w.harms(g, c)).toBe(false);
    c.y = g.y;
    w.kill(c, m);
    expect(w.harms(g, c)).toBe(false);
    expect(w.harms(g, p)).toBe(true);
  });

  it('goes with the run: leaving or a wipe takes it, and the same seed lays it the same', () => {
    const a = fallen(), b = fallen();
    expect(b.g.shape).toEqual(a.g.shape);
    a.p.lastCombat = -99;
    expect(a.w.leaveDungeon()).toBeNull();
    expect(patches(a.w)).toHaveLength(0);
    const got = bites(a.w, a.p);
    a.w.run(4);
    expect(got).toEqual([]);
  });

  it('a monster that gets up again is never spiteful, and one raised from the dead curses nothing', () => {
    const { w, p } = spiteHero();
    expect(w.enterDungeon('barrowdeep', true, true)).toBeNull();
    expect(inside(w, 'barrowdeep').some((e) => e.spiteful && e.mob!.rises)).toBe(false);
    const m = inside(w, 'barrowdeep').find((e) => e.spiteful)!;
    Object.assign(p, { x: m.x - 5, z: m.z });
    m.rose = true;
    w.kill(m, p);
    expect(patches(w)).toHaveLength(0);
  });
});
