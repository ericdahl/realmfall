import { describe, expect, it } from 'vitest';
import { ABILITIES, MAX_LEVEL, MOB_BY_ID, MOBS, NAMED, REACHES_PACKS, classFor, conColor } from '../src/game/data';
import { REACHES_FROM, REACHES_LEVELS, REALMS, SITES, reachesAt, roadDist, siteById, type RealmId } from '../src/game/geo';
import { FARM } from '../src/game/farmland';
import { canWear, makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

const inReaches = (e: { x: number; z: number }) => reachesAt(e.x, e.z) !== null;

/** Open, dry, level ground deep in a realm's reaches: everything within 40 m is reaches too. */
function spot(w: World, realm: RealmId) {
  for (let x = -1150; x <= 1150; x += 10) {
    for (let z = -1150; z <= 1150; z += 10) {
      if (reachesAt(x, z) !== realm || w.geo.ridge(x, z) > 0.05 || w.geo.height(x, z) < 1) continue;
      let ok = true;
      for (let a = 0; a < 16 && ok; a++) for (const r of [20, 40]) if (reachesAt(x + Math.cos(a * Math.PI / 8) * r, z + Math.sin(a * Math.PI / 8) * r) !== realm) ok = false;
      if (ok) return { x, z };
    }
  }
  throw new Error(`no reaches in realm ${realm}`);
}

describe('where the outer reaches are', () => {
  it('is a pure function of the ground, the same every call', () => {
    const pts = Array.from({ length: 400 }, (_, i) => ({ x: ((i * 7919) % 2400) - 1200, z: ((i * 104729) % 2400) - 1200 }));
    expect(pts.map((p) => reachesAt(p.x, p.z))).toEqual(pts.map((p) => reachesAt(p.x, p.z)));
  });

  it('lies on the far flanks of every homeland, off roads and clear of towns, gates and keeps', () => {
    const cells = new Map<RealmId, number>();
    for (let x = -1200; x <= 1200; x += 20) {
      for (let z = -1200; z <= 1200; z += 20) {
        const r = reachesAt(x, z);
        if (r === null) continue;
        cells.set(r, (cells.get(r) ?? 0) + 1);
        const town = siteById(`town${r}`);
        expect(Math.hypot(x - town.x, z - town.z)).toBeGreaterThanOrEqual(REACHES_FROM);
        expect(roadDist(x, z)).toBeGreaterThanOrEqual(35);
        for (const s of SITES) expect(Math.hypot(x - s.x, z - s.z), s.name).toBeGreaterThan(s.kind === 'town' ? REACHES_FROM - 1 : 150);
      }
    }
    for (const r of REALMS) expect(cells.get(r) ?? 0, `realm ${r}`).toBeGreaterThan(300);
  });

  it('names each realm\'s reaches as a zone', () => {
    const w = new World(1, { populate: false, headless: true });
    for (let x = -1200; x <= 1200; x += 40) {
      for (let z = -1200; z <= 1200; z += 40) {
        const zone = w.geo.zoneAt(x, z);
        expect(!!zone.reaches, `${x},${z}`).toBe(inReaches({ x, z }));
      }
    }
    const names = REALMS.map((r) => { const s = spot(w, r); return w.geo.zoneAt(s.x, s.z).name; });
    expect(names).toEqual(['The Oathless Marches', 'The Deepwild', 'Utgard']);
  });
});

describe('the camps of the reaches', () => {
  for (const seed of [1, 7]) {
    const w = new World(seed, { headless: true });
    const camps = w.camps.filter(inReaches);

    it(`seed ${seed}: every realm has reaches camps, all far from town and clear of roads, sites and landmarks`, () => {
      for (const r of REALMS) expect(camps.filter((c) => c.realm === r).length, `realm ${r}`).toBeGreaterThanOrEqual(8);
      for (const c of camps) {
        const town = siteById(`town${c.realm}`);
        expect(Math.hypot(c.x - town.x, c.z - town.z)).toBeGreaterThanOrEqual(REACHES_FROM);
        expect(roadDist(c.x, c.z)).toBeGreaterThanOrEqual(35);
        for (const s of SITES) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThan(150);
        for (const e of w.entrances) expect(Math.hypot(c.x - e.x, c.z - e.z)).toBeGreaterThan(30);
        for (const f of w.farms) expect(Math.hypot(c.x - f.x, c.z - f.z)).toBeGreaterThan(FARM.yard + 10);
        for (const l of w.landmarks) expect(Math.hypot(c.x - l.x, c.z - l.z)).toBeGreaterThan(20);
        for (const j of w.geo.jetties) expect(Math.hypot(c.x - j.x, c.z - j.z)).toBeGreaterThan(20);
        for (const s of w.geo.springs) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThan(s.r + 10);
      }
    });

    it(`seed ${seed}: every monster of the reaches is an elite or a named lord of level 19 to 21, and none lives anywhere else`, () => {
      const mobs = w.list.filter((e) => e.kind === 'mob' && inReaches(e.spawn));
      expect(mobs.length).toBeGreaterThan(60);
      for (const m of mobs) {
        expect(m.rank === 'elite' || m.named, m.name).toBe(true);
        expect(m.level).toBeGreaterThanOrEqual(REACHES_LEVELS[0]);
        expect(m.level).toBeLessThanOrEqual(REACHES_LEVELS[1]);
      }
      for (const m of w.list.filter((e) => e.kind === 'mob' && !inReaches(e.spawn))) expect(m.mob!.reaches, m.name).toBeFalsy();
    });

    it(`seed ${seed}: each realm's named lord of the reaches is out there`, () => {
      for (const n of NAMED.filter((d) => d.reaches)) {
        const lord = w.list.find((e) => e.name === n.name)!;
        expect(lord, n.name).toBeDefined();
        expect(reachesAt(lord.x, lord.z)).toBe(n.realm);
        expect(lord.respawn).toBeGreaterThanOrEqual(1200);
      }
    });
  }

  it('the reaches have kinds of their own, one for each realm, and each realm\'s packs come from its own country', () => {
    for (const r of REALMS) expect(MOBS.filter((m) => m.reaches && m.realms?.includes(r)).length, `realm ${r}`).toBeGreaterThanOrEqual(1);
    for (const r of REALMS) for (const pack of REACHES_PACKS[r]) for (const id of pack) expect(MOB_BY_ID[id].realms ?? [r]).toContain(r);
  });

  it('a level 21 elite cons orange to a hero at the cap, not purple or grey', () => {
    expect(conColor(MAX_LEVEL, 21)).toBe('orange');
    expect(conColor(MAX_LEVEL, 19)).toBe('blue');
  });
});

/** A level-20 hero in level-19 Fine gear, standing in the open, ready to fight. */
function hero(realm: RealmId, seed: number, group: boolean) {
  const w = new World(seed, { populate: false, headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Bot', realm, cls, seed);
  ch.level = MAX_LEVEL;
  ch.specs = autoSpec(cls, MAX_LEVEL, BUILDS[cls][0]);
  ch.copper = 1e6;
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 19, { slot: s, rarity: 1, quality: 0.93 });
  const p = w.spawnPlayer(ch);
  p.x = -700; p.z = 300;
  if (group) for (const r of ['healer', 'caster', 'archer'] as const) w.hire(r);
  w.gatherParty(false);
  return { w, p, cls };
}

/** A plain tank, as in the dungeon boss test: close in, keep swinging, turn on the next. */
function fight(realm: RealmId, seed: number, pack: string[], level: number, group: boolean) {
  const { w, p, cls } = hero(realm, seed, group);
  const mobs = pack.map((id, i) => w.add(w.makeMob(MOB_BY_ID[id], level, p.x + 12 + i * 2, p.z + i * 2, undefined, { rank: 'elite' })));
  p.target = mobs[0].id;
  p.attacking = true;
  const opener = cls === 'huskarl' ? 'cleave' : 'slash';
  for (let i = 0; i < 20 * 180 && mobs.some((m) => !m.dead) && !p.dead; i++) {
    let t: Entity = w.get(p.target!) ?? mobs[0];
    if (t.dead) { t = mobs.find((m) => !m.dead)!; p.target = t.id; p.attacking = true; }
    if (Math.hypot(t.x - p.x, t.z - p.z) > t.radius + 2.5) w.moveToward(p, t.x, t.z, 0.05, t.radius + 2);
    if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
    w.tick(0.05);
  }
  return mobs.every((m) => m.dead) && !p.dead;
}

describe('fights in the reaches', () => {
  const SEEDS = [301, 302, 303];
  for (const realm of REALMS) {
    it(`realm ${realm}: a hero at the cap with three companions beats each pack most of the time; alone, a single elite but not a pack`, () => {
      for (const pack of REACHES_PACKS[realm]) {
        expect(SEEDS.filter((s) => fight(realm, s, pack, 20, true)).length, `group vs ${pack}`).toBeGreaterThanOrEqual(2);
        expect(SEEDS.filter((s) => fight(realm, s, pack, 20, false)).length, `solo vs ${pack}`).toBe(0);
      }
      const own = MOBS.find((m) => m.reaches && m.realms?.includes(realm))!;
      expect(SEEDS.filter((s) => fight(realm, s, [own.id], 20, false)).length, `solo vs one ${own.id}`).toBeGreaterThanOrEqual(2);
    }, 60000);
  }
});

describe('what the reaches give', () => {
  it('each named lord drops a Superior piece a hero at the cap can wear, and sometimes an Artifact', () => {
    let artifacts = 0;
    for (const n of NAMED.filter((d) => d.reaches)) {
      for (let seed = 1; seed <= 12; seed++) {
        const { w, p } = hero(n.realm!, seed, false);
        const lord = w.add(w.makeMob(MOB_BY_ID[n.mob], REACHES_LEVELS[1], p.x + 5, p.z, n.name));
        lord.dmgBy.set(p.id, lord.maxHp);
        w.kill(lord, p);
        const bag = w.char!.bag;
        expect(bag.some((it) => it.rarity === 2 && it.level === lord.level), n.name).toBe(true);
        expect(bag.every((it) => canWear(it, MAX_LEVEL))).toBe(true);
        artifacts += bag.filter((it) => it.rarity === 3).length;
      }
    }
    expect(artifacts).toBeGreaterThan(0);
    expect(artifacts).toBeLessThan(12);
  });

  it('a reaches elite drops Fine or better far more often than an open-country monster', () => {
    const drops = (id: string, level: number, elite: boolean) => {
      const { w, p } = hero(0, 5, false);
      const at = spot(w, 0);
      let fine = 0;
      for (let i = 0; i < 300; i++) {
        const m = w.add(w.makeMob(MOB_BY_ID[id], level, p.x + 5, p.z, undefined, elite ? { rank: 'elite' } : {}));
        m.spawn = { ...at };
        m.dmgBy.set(p.id, m.maxHp);
        const before = w.char!.bag.length;
        w.kill(m, p);
        fine += w.char!.bag.slice(before).filter((it) => it.rarity >= 1 && canWear(it, MAX_LEVEL)).length;
        w.char!.bag.length = 0;
      }
      return fine / 300;
    };
    const reaches = drops('oathbreaker', 20, true), open = drops('fallen', 19, false);
    expect(reaches).toBeGreaterThan(0.3);
    expect(reaches).toBeGreaterThan(open * 2.5);
  });

  it('a hero at the cap gets realm points for a kill instead of wasted experience', () => {
    const { w, p } = hero(0, 9, false);
    const m = w.add(w.makeMob(MOB_BY_ID.oathbreaker, 20, p.x + 5, p.z, undefined, { rank: 'elite' }));
    m.dmgBy.set(p.id, m.maxHp);
    const rp = w.char!.rp;
    w.kill(m, p);
    expect(w.char!.rp).toBeGreaterThan(rp + 30);
    expect(w.char!.xp).toBe(0);
  });
});

describe('the lords of the reaches', () => {
  const lordOf = (realm: RealmId) => NAMED.find((n) => n.reaches && n.realm === realm)!;

  it('Ser Varric calls the oathbreakers of nearby camps once he is hurt', () => {
    const { w, p } = hero(0, 11, false);
    const n = lordOf(0);
    const at = spot(w, 0);
    const varric = w.add(w.makeMob(MOB_BY_ID[n.mob], 21, at.x, at.z, n.name));
    expect(varric.abilities).toContain('forsworn_rally');
    const idle: Entity[] = [];
    for (let i = 0; i < 4; i++) idle.push(w.add(w.makeMob(MOB_BY_ID.oathbreaker, 20, at.x + 26 + i * 3, at.z + 15, undefined, { rank: 'elite' })));
    expect(idle.every((m) => inReaches(m.spawn))).toBe(true);
    Object.assign(p, { x: varric.x + 3, z: varric.z });
    p.lastCombat = w.t;
    varric.hp = varric.maxHp * 0.45;
    varric.target = p.id;
    varric.ai.mode = 'combat';
    varric.threat.set(p.id, 100);
    for (const m of idle) m.ai.mode = 'idle';
    w.run(4);
    expect(idle.filter((m) => m.target === p.id).length).toBe(3);
    expect(w.logs.some((l) => l.text.includes('Forsworn'))).toBe(true);
  });

  it('a grove warden wards a packmate under attack, and a blow breaks the spell', () => {
    const { w, p } = hero(1, 12, false);
    const at = spot(w, 1);
    const warden = w.add(w.makeMob(MOB_BY_ID.grove_warden, 20, at.x, at.z, undefined, { rank: 'elite' }));
    const treant = w.add(w.makeMob(MOB_BY_ID.treant, 20, at.x, at.z + 10, undefined, { rank: 'elite' }));
    Object.assign(p, { x: treant.x + 2, z: treant.z });
    p.maxHp = p.hp = 1e7;
    for (const m of [warden, treant]) { m.target = p.id; m.ai.mode = 'combat'; m.threat.set(p.id, 10); }
    treant.lastCombat = w.t;
    let warded = false, casting = false;
    for (let i = 0; i < 20 * 15 && !warded; i++) {
      w.tick(0.05);
      if (warden.cast?.ab === 'grove_ward') casting = true;
      warded = w.has(treant, 'absorb') || w.has(warden, 'absorb');
    }
    expect(casting).toBe(true);
    expect(warded).toBe(true);
    // the next cast, broken by a hit
    warden.cds.grove_ward = 0;
    warden.effects = [];
    treant.effects = [];
    for (let i = 0; i < 20 * 10 && warden.cast?.ab !== 'grove_ward'; i++) w.tick(0.05);
    expect(warden.cast?.ab).toBe('grove_ward');
    w.damage(warden, p, 5, 'melee', false, 'hit');
    expect(warden.cast).toBeNull();
    expect(ABILITIES.grove_ward.noInterrupt).toBeFalsy();
  });

  it('Oldroot can shelter its whole grove; Hrungnir charges', () => {
    const w = new World(1, { populate: false, headless: true });
    const oldroot = w.makeMob(MOB_BY_ID[lordOf(1).mob], 21, 0, 0, lordOf(1).name);
    expect(oldroot.abilities).toContain('grove_shelter');
    expect(ABILITIES.grove_shelter.target).toBe('pbaoeAlly');
    const hrungnir = w.makeMob(MOB_BY_ID[lordOf(2).mob], 21, 0, 0, lordOf(2).name);
    expect(hrungnir.charger).toBe(true);
  });
});

describe('the war leaves the reaches alone', () => {
  it('no soldier sets foot in the reaches while the war runs', () => {
    const w = new World(3, { headless: true });
    for (let s = 0; s < 18; s++) {
      w.run(10);
      for (const e of w.list) if (e.kind === 'soldier' && !e.dead) expect(inReaches(e), `${e.name} at ${Math.round(e.x)},${Math.round(e.z)}`).toBe(false);
    }
  }, 60000);
});
