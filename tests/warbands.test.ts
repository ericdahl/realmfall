import { describe, expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { BAND_KINDS, COMPANIES, RECALL_AFTER, RECALL_R, RIVAL_RP, RIVAL_STREAK_RP, type BandKind, type Warband } from '../src/game/war';
import { AVENGER, RIVALS, knownRival, lastLine, ledgerLine, markOf, memberId } from '../src/game/rivals';
import { REALM_RANKS, classFor } from '../src/game/data';
import { migrateChar } from '../src/ui/save';
import type { CharSave } from '../src/game/types';
import { CLASSES } from '../src/game/data';
import { KEEPS } from '../src/game/geo';
import type { Entity } from '../src/game/types';

const role = (e: Entity) => CLASSES[e.cls!].arch;

/** A world with no monsters and no groups of its own: the test sends out every group there is. */
function quiet(seed = 3) {
  const w = new World(seed, { headless: true, populate: false });
  Object.assign(w.war as unknown as { nextBand: number[]; nextRoam: number[] }, { nextBand: [1e9, 1e9, 1e9], nextRoam: [1e9, 1e9, 1e9] });
  return w;
}

/** Somewhere out in the frontier, far from every keep. */
function openGround() {
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const p = { x: Math.cos(a) * 220, z: Math.sin(a) * 220 };
    if (KEEPS.every((k) => dist(k, p) > 150)) return p;
  }
  throw new Error('no open ground');
}

const members = (w: World, b: Warband) => b.members.map((id) => w.get(id)!);

/** Sends out a group and stands it, in a loose knot, at (x, z). */
function place(w: World, realm: 0 | 1 | 2, kind: BandKind, x: number, z: number, size?: number) {
  const b = w.war.spawnBand(realm, kind, size);
  members(w, b).forEach((e, i) => { e.x = x + (i % 3) * 2; e.z = z + Math.floor(i / 3) * 2; });
  return b;
}

describe('kinds of group on the frontier', () => {
  it('each kind goes out with its own size, levels and roles', () => {
    const w = quiet();
    for (const t of Object.values(BAND_KINDS)) {
      for (let n = 0; n < 4; n++) {
        const b = w.war.spawnBand(1, t.kind);
        const es = members(w, b);
        expect(es.length).toBeGreaterThanOrEqual(t.size[0]);
        expect(es.length).toBeLessThanOrEqual(t.size[1]);
        for (const e of es) {
          expect(e.level).toBeGreaterThanOrEqual(t.levels[0]);
          expect(e.level).toBeLessThanOrEqual(t.levels[1]);
          expect(e.hpMul).toBe(t.hpMul);
          expect(CLASSES[e.cls!].realm === 1 || ['stealther', 'singer'].includes(role(e))).toBe(true);
        }
        const roles = es.map(role);
        if (t.kind === 'elite') {
          expect([...roles].sort()).toEqual(['archer', 'caster', 'caster', 'healer', 'healer', 'singer', 'stealther', 'tank']);
          expect(COMPANIES[1]).toContain(b.company);
          expect(es[0].title).toBe(`Captain of the ${b.company}`);
          expect(es.slice(1).every((e) => e.title === b.company)).toBe(true);
        } else expect(b.company).toBeUndefined();
        if (t.kind === 'pair') {
          expect(roles).toContain('healer');
          expect(['archer', 'caster', 'stealther']).toContain(roles[0]);
        }
        if (t.kind === 'lone') expect(roles).toEqual(['stealther']);
        if (t.kind === 'ambush') expect(roles.every((r) => r === 'stealther' || r === 'archer')).toBe(true);
        if (t.kind === 'warband' || t.kind === 'horde') expect(roles[0]).toBe('tank');
      }
    }
  });

  it('the same seed sends out the same groups, of several kinds, and no more of a kind than its limit', () => {
    const out = () => {
      const w = new World(5, { headless: true, populate: false });
      const seen = new Map<number, Warband>();
      for (let s = 0; s < 400; s++) {
        w.run(1);
        for (const b of w.war.bands) seen.set(b.id, b);
        for (const realm of [0, 1, 2]) for (const t of Object.values(BAND_KINDS)) {
          expect(w.war.bands.filter((b) => b.realm === realm && b.kind === t.kind).length).toBeLessThanOrEqual(t.most);
        }
      }
      return [...seen.values()].map((b) => `${b.realm}:${b.kind}`);
    };
    const a = out();
    expect(out()).toEqual(a);
    expect(new Set(a.map((s) => s.split(':')[1])).size).toBeGreaterThanOrEqual(4);
  }, 60000);

  it('roaming groups keep clear of keeps and never go after one', () => {
    const w = new World(2, { headless: true });
    let roamers = 0;
    for (let s = 0; s < 360; s++) {
      w.run(1);
      for (const b of w.war.bands) {
        // (a wagon's escort goes where its wagon goes: to a keep)
        if (BAND_KINDS[b.kind].aim === 'keep' || BAND_KINDS[b.kind].aim === 'escort' || b.follow !== undefined) continue;
        roamers++;
        expect(b.mode).toBe('march');
        expect(b.goal).toBeDefined();
        for (const k of KEEPS) expect(dist(k, b.goal!)).toBeGreaterThan(90);
        expect(w.keeps[b.objective]).toBeDefined();
      }
    }
    expect(roamers).toBeGreaterThan(0);
  }, 60000);

  it('a roaming group falls on someone it can beat and lets a bigger group pass', () => {
    const w = quiet();
    const at = openGround();
    const pair = place(w, 0, 'pair', at.x, at.z);
    const crowd = place(w, 1, 'warband', at.x + 45, at.z, 8);
    for (const e of members(w, crowd)) e.speed = 0;
    w.run(2);
    expect(pair.prey).toBeUndefined();
    expect(members(w, pair).every((e) => e.target === null)).toBe(true);
    // the eight go home; one of them is left alone
    const [straggler, ...rest] = members(w, crowd);
    for (const e of rest) w.remove(e);
    straggler.x = at.x + 40;
    w.run(2);
    expect(pair.prey).toBe(straggler.id);
    expect(members(w, pair).some((e) => e.target === straggler.id)).toBe(true);
  });

  it('a lone stealther only stalks someone on their own', () => {
    const w = quiet();
    const at = openGround();
    const lone = place(w, 2, 'lone', at.x, at.z);
    const two = place(w, 0, 'pair', at.x + 40, at.z);
    for (const e of members(w, two)) e.speed = 0;
    w.run(2);
    expect(lone.prey).toBeUndefined();
    w.remove(members(w, two)[1]);
    w.run(2);
    expect(lone.prey).toBe(two.members[0]);
  });

  it('an elite group puts the healer out of the fight and all goes for the target it calls; a horde spreads its blows', () => {
    const fight = (kind: BandKind) => {
      const w = quiet(11);
      const at = openGround();
      const us = place(w, 0, kind, at.x, at.z);
      const them = place(w, 1, 'warband', at.x + 14, at.z, 6);
      const healer = w.makeCombatant('soldier', 'druid', 1, 18, at.x + 18, at.z + 4, 'Mender');
      w.add(healer);
      const foes = [...members(w, them), healer];
      const fallen: number[] = [];
      let onCall = 0, swinging = 0, spread = 0, asleep = false;
      for (let s = 0; s < 25; s++) {
        w.run(1);
        for (const e of foes) if (e.dead && !fallen.includes(e.id)) fallen.push(e.id);
        if (s < 3 && w.has(healer, 'mez')) asleep = true;
        // the two an elite group sends after a runner are not part of its focus
        const hitters = members(w, us).filter((e) => !e.dead && role(e) !== 'healer' && e.target !== null && !w.war.chasing(e));
        // focus is measured while the enemy stands; once it breaks, runners are cut down where they are caught
        const standing = !w.war.bands.find((b) => b.id === them.id)?.retreat;
        if (standing) {
          swinging += hitters.length;
          onCall += hitters.filter((e) => e.target === us.call).length;
        }
        spread = Math.max(spread, new Set(hitters.map((e) => e.target)).size);
      }
      const fled = foes.filter((e) => !e.dead && w.war.fleeing(e)).length;
      return { us, healer, fallen, fled, foes, onCall, swinging, spread, asleep };
    };
    // the healer is put to sleep at once, or killed among the first
    const elite = fight('elite');
    expect(elite.asleep || elite.fallen.slice(0, 2).includes(elite.healer.id)).toBe(true);
    // the rest fall, or break and run, with two of the group after them
    expect(elite.fallen.length + elite.fled).toBe(elite.foes.length);
    expect(elite.fallen.length).toBeGreaterThanOrEqual(elite.foes.length - 2);
    expect(elite.onCall / elite.swinging).toBeGreaterThan(0.75);

    const horde = fight('horde');
    expect(horde.us.call).toBeUndefined();
    expect(horde.onCall).toBe(0);
    expect(horde.spread).toBeGreaterThan(1);
  });

  it('a lone stealther goes about hidden while it roams', () => {
    const w = quiet();
    const lone = w.war.spawnBand(0, 'lone');
    const e = members(w, lone)[0];
    w.run(10);
    for (let s = 0; s < 30; s++) {
      w.run(1);
      expect(e.stealthed).toBe(true);
    }
    expect(Math.hypot(e.x, e.z)).toBeLessThan(560); // on its way into the frontier
  });
});

describe('orders a hero of rank gives the realm', () => {
  /** A Valmoran hero of realm rank `rank` (counted from 1), out on the frontier. */
  function commander(rank: number, seed = 3) {
    const w = quiet(seed);
    const ch = World.newChar('Marshal', 0, 'warden', seed);
    ch.rp = REALM_RANKS[rank - 1];
    const p = w.spawnPlayer(ch);
    const at = openGround();
    p.x = at.x; p.z = at.z;
    return { w, p };
  }
  const keepOf = (w: World, site: string) => w.keeps.find((k) => k.site.id === site)!;

  it('a muster sends the next two bands that go for a keep to the chosen keep, and no more', () => {
    const run = (order: boolean) => {
      const { w } = commander(3);
      const x = keepOf(w, 'keep21').index;
      if (order) expect(w.war.order('muster', x)).toBeNull();
      return { x, objectives: [0, 1, 2].map(() => w.war.spawnBand(0, 'warband', 6).objective), muster: w.war.muster[0] };
    };
    const called = run(true), plain = run(false);
    expect(called.objectives.slice(0, 2)).toEqual([called.x, called.x]);
    expect(called.objectives[2]).toBe(plain.objectives[2]);
    expect(called.muster).toBeUndefined();
    // a roaming group is not a muster's
    const { w } = commander(3);
    w.war.order('muster', keepOf(w, 'keep21').index);
    w.war.spawnBand(0, 'pair');
    expect(w.war.muster[0]!.left).toBe(2);
  });

  it('a recall turns nearby bands to defend the keep, and leaves the far, the led and the fleeing alone', () => {
    const { w, p } = commander(5);
    const k = keepOf(w, 'keep00');
    const toward = (d: number, side = 0) => {
      const a = Math.atan2(-k.site.z, -k.site.x) + side;
      return { x: k.site.x + Math.cos(a) * d, z: k.site.z + Math.sin(a) * d };
    };
    const near = toward(200), far = toward(RECALL_R + 80, 0.3), led = toward(150, 0.5), beaten = toward(160, -0.5);
    const a = place(w, 0, 'warband', near.x, near.z, 6);
    const b = place(w, 0, 'warband', far.x, far.z, 6);
    const c = place(w, 0, 'warband', led.x, led.z, 6);
    const d = place(w, 0, 'warband', beaten.x, beaten.z, 6);
    const foe = place(w, 1, 'warband', near.x + 10, near.z, 6);
    c.follow = p.id;
    d.retreat = { x: 0, z: 0, place: 'somewhere', until: w.t + 60 };
    const before = [b, c, d, foe].map((x) => x.objective);
    expect(w.war.order('recall', k.index)).toBeNull();
    expect(a.objective).toBe(k.index);
    expect(a.defend).toBe(true);
    expect(a.mode).toBe('hold');
    expect([b, c, d, foe].map((x) => x.objective)).toEqual(before);
    expect(b.defend).toBe(false);
    // once its hold is over, with the keep quiet, it goes back to its own plans
    w.t = a.holdUntil + 1;
    (w.war as unknown as { director(): void }).director();
    expect(a.mode).toBe('march');
    expect(a.defend).toBe(false);
  });

  it('summoning the company sends one out if none is, and brings it to the hero for three minutes', () => {
    const { w, p } = commander(7);
    expect(w.war.bands.some((b) => b.kind === 'elite')).toBe(false);
    expect(w.war.order('company')).toBeNull();
    const co = w.war.bands.find((b) => b.kind === 'elite' && b.realm === 0)!;
    expect(co).toBeTruthy();
    expect(co.summon!.by).toBe(p.id);
    expect(dist(co.goal!, p)).toBeLessThan(1);
    // it follows the hero about while the order lasts
    p.x += 60;
    w.t = co.retargetAt! + 0.1;
    (w.war as unknown as { director(): void }).director();
    expect(dist(co.goal!, p)).toBeLessThan(1);
    w.t = co.summon!.until + 1;
    (w.war as unknown as { director(): void }).director();
    expect(co.summon).toBeUndefined();

    // a company already out is called in, not a second one
    const again = commander(7, 5);
    const out = again.w.war.spawnBand(0, 'elite');
    expect(again.w.war.order('company')).toBeNull();
    expect(again.w.war.bands.filter((b) => b.kind === 'elite')).toHaveLength(1);
    expect(out.summon).toBeTruthy();
    expect(dist(out.goal!, again.p)).toBeLessThan(1);
  });

  it('refuses below its rank, during its recast and from the homeland, and says why', () => {
    const low = commander(2);
    expect(low.w.war.orderBlocked('muster', 0)).toBe('Needs realm rank 3');
    expect(low.w.war.orderBlocked('recall', 0)).toBe('Needs realm rank 5');
    expect(low.w.war.orderBlocked('company')).toBe('Needs realm rank 7');
    expect(low.w.war.order('company')).toBe('Needs realm rank 7');

    const { w, p } = commander(7);
    const theirs = keepOf(w, 'keep21').index, ours = keepOf(w, 'keep00').index;
    expect(w.war.orderBlocked('muster', ours)).toBe('Your realm already holds Dun Harrow');
    expect(w.war.orderBlocked('recall', theirs)).toBe('Your realm doesn\'t hold Wolfmark');
    expect(w.war.orderBlocked('recall', ours)).toBe('No band is near enough to answer');
    expect(w.war.order('muster', theirs)).toBeNull();
    expect(w.war.orderBlocked('muster', theirs)).toBe('Ready in 5:00');
    w.t += 100;
    expect(w.war.orderBlocked('muster', theirs)).toBe('Ready in 3:20');
    w.t += 200;
    expect(w.war.orderBlocked('muster', theirs)).toBeNull();
    // in the homeland, away from the gate, there is nobody to hear it
    p.x = -620; p.z = 360;
    expect(Math.hypot(p.x, p.z)).toBeGreaterThan(600);
    expect(w.war.orderBlocked('company')).toBe('Only on the frontier or at your gate');
  });
});

describe('a rival company that remembers the hero', () => {
  const hero = (w: World, ch = World.newChar('Quarry', 0, 'warden', 3)) => { const p = w.spawnPlayer(ch); const at = openGround(); p.x = at.x; p.z = at.z; return p; };
  const names = (w: World, b: Warband) => members(w, b).map((e) => e.name);
  const said = (w: World) => w.logs.filter((l) => l.kind === 'say').map((l) => l.text);

  it('remembers a company that killed the hero, and brings it back by name in a new world', () => {
    const w = quiet();
    const p = hero(w);
    const co = place(w, 2, 'elite', p.x + 10, p.z);
    w.kill(p, members(w, co)[0]);
    const rec = w.char!.rivals.find((r) => r.realm === 2)!;
    expect(rec).toMatchObject({ company: co.company, kills: 1, wipes: 0, streak: 1 });
    expect(rec.roster.map((m) => m.name)).toEqual(names(w, co));

    const saved = JSON.parse(JSON.stringify(w.char)) as CharSave;
    const again = quiet(9);
    hero(again, saved);
    const back = again.war.spawnBand(2, 'elite');
    expect(back.company).toBe(co.company);
    expect(names(again, back)).toEqual(names(w, co));
    expect(members(again, back)[0].title).toBe(`Captain of the ${co.company}`);
  });

  it('goes out tougher for every kill in its streak, up to five', () => {
    const captainHp = (streak: number) => {
      const w = quiet();
      const ch = World.newChar('Quarry', 0, 'warden', 3);
      const roster = [{ name: 'Sigrun', cls: 'huskarl', level: 20 }];
      ch.rivals = [{ realm: 2, company: 'Iron Wolves', roster, kills: streak, wipes: 0, streak }];
      hero(w, ch);
      const e = members(w, w.war.spawnBand(2, 'elite'))[0];
      expect(e.name).toBe('Sigrun');
      return e.maxHp;
    };
    const base = captainHp(0);
    expect(captainHp(1) / base).toBeCloseTo(1.04, 2);
    expect(captainHp(5) / base).toBeCloseTo(1.2, 2);
    expect(captainHp(5)).toBe(captainHp(9));
  });

  it('pays more the longer its streak when it is wiped out, drops an item and starts its streak again', () => {
    const w = quiet();
    const ch = World.newChar('Quarry', 0, 'warden', 3);
    hero(w, ch);
    const p = w.player!;
    const co = place(w, 2, 'elite', p.x + 20, p.z);
    ch.rivals = [{ realm: 2, company: co.company!, roster: [], kills: 3, wipes: 0, streak: 3 }];
    const bag = ch.bag.length;
    const killer = w.add(w.makeCombatant('soldier', 'warden', 0, 20, p.x, p.z, 'Avenger'));
    for (const e of members(w, co)) w.kill(e, killer);
    expect(w.logs.some((l) => l.text === `You get ${RIVAL_RP + RIVAL_STREAK_RP * 3} realm points!`)).toBe(true);
    expect(ch.bag.length).toBe(bag + 1);
    expect(ch.bag[ch.bag.length - 1].rarity).toBe(3);
    expect(ch.rivals[0]).toMatchObject({ wipes: 1, streak: 0, kills: 3 });
  });

  it('has its captain speak once an outing, in words that fit the history', () => {
    const w = quiet();
    const ch = World.newChar('Quarry', 0, 'warden', 3);
    const p = hero(w, ch);
    const co = place(w, 2, 'elite', p.x + 25, p.z);
    for (const e of members(w, co)) e.ai.mode = 'idle';
    w.run(1.5);
    expect(said(w)).toEqual([`${members(w, co)[0].name} says, “You're the one they talk about? Let's see.”`]);
    p.x += 200;
    w.run(1.5);
    p.x -= 200;
    w.run(1.5);
    expect(said(w)).toHaveLength(1);
    expect(w.war.greeting({ realm: 2, company: 'x', roster: [], kills: 1, wipes: 0, streak: 1 }, 'Quarry')).toBe('Quarry! We\'ve met. You lost.');
    expect(w.war.greeting({ realm: 2, company: 'x', roster: [], kills: 3, wipes: 0, streak: 3 }, 'Quarry')).toBe('3 times now, Quarry. You never learn.');
    expect(w.war.greeting({ realm: 2, company: 'x', roster: [], kills: 5, wipes: 0, streak: 5 }, 'Quarry')).toBe('Still here, Quarry? I\'m starting to like you.');
    expect(w.war.greeting({ realm: 2, company: 'x', roster: [], kills: 5, wipes: 1, streak: 0 }, 'Quarry')).toBe('Last time was luck, Quarry.');
  });

  it('starts an old hero with no rivals', () => {
    const old = World.newChar('Elder', 1, 'thornguard', 3) as Omit<CharSave, 'rivals'> & { rivals?: unknown };
    old.version = 12;
    delete old.rivals;
    migrateChar(old as CharSave);
    expect(old.rivals).toEqual([]);
  });
});

describe('people in a rival company, each known for who they are', () => {
  const hero = (w: World, ch = World.newChar('Quarry', 0, 'warden', 3)) => { const p = w.spawnPlayer(ch); const at = openGround(); p.x = at.x; p.z = at.z; return p; };
  const said = (w: World) => w.logs.filter((l) => l.kind === 'say').map((l) => l.text);
  /** The hero's party has a hand in this one's fall: it has taken damage from the hero. */
  const struck = (e: Entity, by: Entity) => { e.dmgBy.set(by.id, 100); return e; };
  const record = (w: World, realm = 2) => w.char!.rivals.find((r) => r.realm === realm)!;

  it('knows the one who killed the hero again after a save and six levels, by place, mark and record, and keeps the rematch', () => {
    const w = quiet();
    const ch = World.newChar('Quarry', 0, 'warden', 3);
    ch.level = 12;
    const p = hero(w, ch);
    const co = place(w, 2, 'elite', p.x + 10, p.z);
    const killer = members(w, co)[1];
    expect(killer.rival).toBe(memberId(2, co.company!, 1));
    w.kill(p, killer);
    const met = record(w).roster[1];
    expect(met).toMatchObject({ name: killer.name, id: killer.rival, beat: 1, last: { what: 'beat', day: 1 } });
    expect(met.fell).toBeUndefined();
    // the others in the company were there, but the blow was one person's
    expect(record(w).roster.filter((m) => m.beat)).toHaveLength(1);
    expect(knownRival(ch.rivals, killer)).toBe(met);
    expect(knownRival(ch.rivals, members(w, co)[2])).toBeUndefined();
    const mark = markOf(killer.rival!);
    // no two in a company are marked alike
    expect(new Set(members(w, co).map((e) => markOf(e.rival!))).size).toBe(members(w, co).length);

    // saved, and six levels later in another world
    const saved = JSON.parse(JSON.stringify(w.char)) as CharSave;
    saved.level = 18;
    const again = quiet(9);
    const q = hero(again, saved);
    expect(q.level).toBe(18);
    const back = again.war.spawnBand(2, 'elite');
    const same = members(again, back)[1];
    expect(same.rival).toBe(killer.rival);
    expect([same.name, same.cls, same.level]).toEqual([killer.name, killer.cls, killer.level]);
    expect(markOf(same.rival!)).toBe(mark);
    expect(knownRival(saved.rivals, same)).toMatchObject({ beat: 1 });

    // the rematch goes the hero's way, and both meetings stay on the record
    again.kill(struck(same, q), q);
    const now = record(again).roster[1];
    expect(now).toMatchObject({ beat: 1, fell: 1, last: { what: 'fell' } });
    expect(ledgerLine(now, 'Huskarl')).toBe(`${same.name}, Huskarl, ${mark}: killed you once; fell to you once.`);
    expect(lastLine(now)).toMatch(new RegExp(`^Last met on day 1 near .+: ${same.name} fell to you\\.$`));
    // the company itself is neither broken by one fall nor any the worse
    expect(record(again)).toMatchObject({ kills: 1, wipes: 0, streak: 1 });
  });

  it('tells apart two of one name in different companies, and starts a new company of a realm afresh', () => {
    const w = quiet();
    const ch = World.newChar('Quarry', 0, 'warden', 3);
    ch.rivals = [
      { realm: 1, company: 'Thorn Circle', roster: [{ name: 'Sigrun', cls: classFor(1, 'tank'), level: 20 }], kills: 0, wipes: 0, streak: 0 },
      { realm: 2, company: 'Iron Wolves', roster: [{ name: 'Sigrun', cls: classFor(2, 'tank'), level: 20 }], kills: 0, wipes: 0, streak: 0 },
    ];
    ch.version = 20;
    migrateChar(ch);
    const p = hero(w, ch);
    const thorn = members(w, w.war.spawnBand(1, 'elite'))[0], wolf = members(w, w.war.spawnBand(2, 'elite'))[0];
    expect([thorn.name, wolf.name]).toEqual(['Sigrun', 'Sigrun']);
    expect(thorn.rival).not.toBe(wolf.rival);
    w.kill(p, wolf);
    expect(record(w, 2).roster[0]).toMatchObject({ beat: 1 });
    expect(record(w, 1).roster[0].beat).toBeUndefined();
    expect(knownRival(ch.rivals, thorn)).toBeUndefined();
    expect(knownRival(ch.rivals, wolf)).toBeDefined();

    // another company of the same realm, with a Sigrun of its own, owes the hero nothing
    const fresh = quiet(5);
    const saved = JSON.parse(JSON.stringify(ch)) as CharSave;
    const r = hero(fresh, saved);
    (fresh.war.rivals as unknown[])[2] = { realm: 2, company: 'Rimeborn', roster: [{ name: 'Sigrun', cls: classFor(2, 'tank'), level: 20 }], defeats: 0 };
    const other = members(fresh, fresh.war.spawnBand(2, 'elite'))[0];
    expect(other.rival).toBe(memberId(2, 'Rimeborn', 0));
    expect(knownRival(saved.rivals, other)).toBeUndefined();
    fresh.kill(r, other);
    expect(record(fresh, 2)).toMatchObject({ company: 'Rimeborn', kills: 1 });
    expect(record(fresh, 2).roster[0]).toMatchObject({ id: other.rival, beat: 1 });
  });

  it('credits a fall without a wipe, an ally’s finishing blow and a wipe each once, and nobody the party never touched', () => {
    const w = quiet();
    const p = hero(w);
    const co = place(w, 2, 'elite', p.x + 20, p.z);
    const ally = w.add(w.makeCombatant('soldier', 'warden', 0, 20, p.x, p.z, 'Avenger'));
    const [a, b, c, ...rest] = members(w, co);
    // the hero's own kill, the company still standing
    w.kill(struck(a, p), p);
    // the hero's blows, an ally's last one
    w.kill(struck(b, p), ally);
    // an ally's alone: not the hero's to count
    w.kill(c, ally);
    const roster = () => record(w).roster;
    expect(roster().map((m) => m.fell ?? 0).slice(0, 3)).toEqual([1, 1, 0]);
    expect(record(w)).toMatchObject({ wipes: 0 });
    // the rest of the company goes down, the last of them with the hero's help: a wipe, counted once, and that fall once
    rest.slice(0, -1).forEach((e) => w.kill(e, ally));
    const last = rest[rest.length - 1];
    w.kill(struck(last, p), ally);
    expect(record(w)).toMatchObject({ wipes: 1, streak: 0, kills: 0 });
    expect(roster().map((m) => m.fell ?? 0)).toEqual([1, 1, 0, 0, 0, 0, 0, 1]);
    expect(roster().every((m) => !m.beat)).toBe(true);
    expect(w.char!.title).toBeUndefined();
  });

  it('has one the hero has met say a word about the last time, once an outing, and only in plain sight', () => {
    // the company's stealther (its last place) is the one the hero has met
    const outing = (hidden: boolean) => {
      const w = quiet();
      const ch = World.newChar('Quarry', 0, 'warden', 3);
      ch.rivals = [{ realm: 2, company: 'Iron Wolves', roster: [], kills: 1, wipes: 0, streak: 1 }];
      const p = hero(w, ch);
      (w.war.rivals as unknown[])[2] = undefined;
      const co = place(w, 2, 'elite', p.x + 25, p.z);
      ch.rivals = [{ realm: 2, company: co.company!, roster: members(w, co).map((e, i) => ({ name: e.name, cls: e.cls!, level: e.level, id: e.rival, ...(i === 7 ? { beat: 1, last: { what: 'beat' as const, day: 2 } } : {}) })), kills: 1, wipes: 0, streak: 1 }];
      // held where they stand: a company of twentieth-level fighters would cut a new hero down at once
      for (const e of members(w, co)) e.effects.push({ type: 'stun', name: 'Held', start: 0, until: 1e9, value: 0, src: e.id });
      const one = members(w, co)[7];
      if (hidden) one.stealthed = true;
      w.run(1.5);
      w.run(RECALL_AFTER + 1);
      p.x += 200;
      w.run(1.5);
      p.x -= 200;
      w.run(RECALL_AFTER + 2);
      return { lines: said(w), one, w };
    };
    const seen = outing(false);
    expect(seen.lines).toHaveLength(2);
    expect(seen.lines[1]).toBe(`${seen.one.name} says, “You again, Quarry? You went down easy last time.”`);
    // the captain speaks; the one hidden from sight keeps quiet, and gives nothing away
    const hid = outing(true);
    expect(hid.one.stealthed).toBe(true);
    expect(hid.lines).toHaveLength(1);
  });

  it('gives one title, once, for bringing down one who has killed the hero twice, and nothing else besides', () => {
    const fight = (beat: number) => {
      const w = quiet();
      const ch = World.newChar('Quarry', 0, 'warden', 3);
      const p = hero(w, ch);
      const co = place(w, 2, 'elite', p.x + 20, p.z);
      ch.rivals = [{ realm: 2, company: co.company!, roster: members(w, co).map((e) => ({ name: e.name, cls: e.cls!, level: e.level, id: e.rival, beat })), kills: beat, wipes: 0, streak: Math.min(5, beat) }];
      const before = { rp: ch.rp, bag: ch.bag.length, kills: ch.kills, realmKills: ch.realmKills };
      const [a, b] = members(w, co);
      w.kill(struck(a, p), p);
      w.kill(struck(b, p), p);
      const titled = w.logs.filter((l) => l.text.includes(AVENGER));
      return { ch, before, titled };
    };
    const once = fight(1), twice = fight(2);
    expect(once.ch.title).toBeUndefined();
    expect(twice.ch.title).toBe(AVENGER);
    // earned with the first of them, and said once
    expect(twice.titled).toHaveLength(1);
    // the same realm points, items and tallies as the same fight against people with less history
    const after = (f: typeof once) => ({ rp: f.ch.rp - f.before.rp, bag: f.ch.bag.length - f.before.bag, kills: f.ch.kills - f.before.kills, realmKills: f.ch.realmKills - f.before.realmKills });
    expect(after(twice)).toEqual(after(once));
  });

  it('counts each tally no further than its cap', () => {
    const w = quiet();
    const ch = World.newChar('Quarry', 0, 'warden', 3);
    const p = hero(w, ch);
    const co = place(w, 2, 'elite', p.x + 20, p.z);
    ch.rivals = [{ realm: 2, company: co.company!, roster: members(w, co).map((e) => ({ name: e.name, cls: e.cls!, level: e.level, id: e.rival, beat: RIVALS.cap, fell: RIVALS.cap })), kills: 0, wipes: 0, streak: 0 }];
    w.kill(struck(members(w, co)[0], p), p);
    w.kill(p, members(w, co)[1]);
    expect(record(w).roster.slice(0, 2).map((m) => [m.beat, m.fell])).toEqual([[RIVALS.cap, RIVALS.cap], [RIVALS.cap, RIVALS.cap]]);
  });

  it('gives an old save’s companies identities by place, the ones a company going out now would have', () => {
    const w = quiet();
    const p = hero(w);
    const co = place(w, 2, 'elite', p.x + 10, p.z);
    w.kill(p, members(w, co)[0]);
    const old = JSON.parse(JSON.stringify(w.char)) as CharSave;
    old.version = 20;
    for (const m of old.rivals[0].roster) { delete m.id; delete m.beat; delete m.last; }
    migrateChar(old);
    expect(old.rivals[0].roster.map((m) => m.id)).toEqual(members(w, co).map((e) => e.rival));
    expect(old.rivals[0].roster.every((m) => !m.beat && !m.fell && !m.last)).toBe(true);
  });
});
