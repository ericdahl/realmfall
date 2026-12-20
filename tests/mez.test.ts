import { describe, it, expect } from 'vitest';
import { World, dist } from '../src/game/world';
import { ABILITIES, BOSSES, CLASSES, MEZ_IMMUNITY, MOB_BY_ID, type ClassId } from '../src/game/data';
import { autoSpec, BUILDS, LINES } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { harms, sleepersSeen, wakeForecast, wakeText } from '../src/game/mezWake';

const MEZ = { type: 'mez', dur: 30 } as const;

function hero(cls: ClassId = 'wizard', level = 16, seed = 11) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Bot', CLASSES[cls].realm, cls, seed);
  ch.level = level;
  // every line as high as the points allow, so the hero knows its mesmerize
  ch.specs = autoSpec(cls, level, [0.75, 0.75, 0.75]);
  ch.copper = 100000;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  return { w, ch, p };
}
const mob = (w: World, p: Entity, dx: number, level = 14, id = 'brigand', extra?: { rank: 'elite' | 'mini' | 'boss' }) => {
  const m = w.add(w.makeMob(MOB_BY_ID[id], level, p.x + dx, p.z));
  if (extra) m.rank = extra.rank;
  return m;
};
const mezzed = (e: Entity) => e.effects.some((f) => f.type === 'mez');

describe('mesmerize', () => {
  it('holds a monster still and harmless until its time is up, then it cannot be mesmerized for a minute', () => {
    const { w, p } = hero();
    // sturdy enough that the brigand, once awake, can't kill the caster before it closes in
    p.hp = p.maxHp = 1e5;
    const m = mob(w, p, 28);
    p.target = m.id;
    expect(w.useAbility(p, 'stillness')).toBeNull();
    w.run(3.2);
    expect(mezzed(m)).toBe(true);
    expect(m.ai.mode).toBe('combat');
    const at = { x: m.x, z: m.z }, hp = p.hp;
    w.run(10);
    expect(mezzed(m)).toBe(true);
    expect(dist(m, at)).toBeLessThan(0.01);
    expect(p.hp).toBeGreaterThanOrEqual(hp);
    w.run(30);
    expect(mezzed(m)).toBe(false);
    expect(m.immune!.mez).toBeGreaterThan(w.t + MEZ_IMMUNITY - 35);
    // and now it comes for the caster
    expect(m.dead || dist(m, p) < 9).toBe(true);
    w.addEffect(m, p, MEZ);
    expect(mezzed(m)).toBe(false);
    w.run(MEZ_IMMUNITY);
    w.addEffect(m, p, MEZ);
    expect(m.dead || mezzed(m)).toBe(true);
  });

  it('lasts longer with a higher line, and Determination shortens it', () => {
    const { w, p } = hero('wizard', 20);
    const left = (e: Entity) => e.effects.find((f) => f.type === 'mez')!.until - w.t;
    const def = ABILITIES.stillness.effects![0];
    const a = mob(w, p, 10), b = mob(w, p, 14);
    p.specs = { ...p.specs!, storm: 6 };
    w.addEffect(a, p, def, 0, 0, 'stillness');
    p.specs = { ...p.specs!, storm: 20 };
    w.addEffect(b, p, def, 0, 0, 'stillness');
    expect(left(a)).toBeCloseTo(20.2, 1);
    expect(left(b)).toBeCloseTo(30, 1);
    p.ras = { determination: 5 };
    w.addEffect(p, mob(w, p, 20, 20), MEZ);
    expect(left(p)).toBeCloseTo(15, 1);
  });

  it('any damage wakes it at once, a bleed included; a heal does not', () => {
    const { w, p } = hero();
    const m = mob(w, p, 10, 14, 'troll');
    w.addEffect(m, p, MEZ);
    m.hp = m.maxHp / 2;
    w.heal(m, m, 20);
    expect(mezzed(m)).toBe(true);
    w.events.length = 0;
    w.damage(m, p, 1, 'fire', false, 'hit');
    expect(mezzed(m)).toBe(false);
    // the waking is announced, for the sound and the sparkle
    expect(w.events.some((ev) => ev.type === 'buff' && ev.id === m.id && ev.name === 'Woken')).toBe(true);
    expect(m.immune!.mez).toBeCloseTo(w.t + MEZ_IMMUNITY, 3);

    const n = mob(w, p, 14, 14, 'troll');
    w.addEffect(n, p, MEZ);
    w.addEffect(n, p, { type: 'dot', dur: 10, value: 0.1 }, 50);
    expect(mezzed(n)).toBe(true);
    w.run(1.2);
    expect(mezzed(n)).toBe(false);
  });

  it('is halved on dungeon elites and never lands on lieutenants, bosses, named monsters or lords', () => {
    const { w, p } = hero();
    const e = mob(w, p, 10, 14, 'troll', { rank: 'elite' });
    w.addEffect(e, p, MEZ);
    expect(e.effects.find((f) => f.type === 'mez')!.until - w.t).toBeCloseTo(15, 3);
    for (const rank of ['mini', 'boss'] as const) {
      const b = mob(w, p, 12, 14, 'troll', { rank });
      w.addEffect(b, p, MEZ);
      expect(mezzed(b), rank).toBe(false);
      expect(w.canMez(b)).toBe(false);
    }
    const named = mob(w, p, 12);
    named.named = true;
    w.addEffect(named, p, MEZ);
    expect(mezzed(named)).toBe(false);
    expect(Object.keys(BOSSES).length).toBeGreaterThan(0);
  });

  it('a target above the caster may resist, and one far above always does', () => {
    const { w, p } = hero('wizard', 10);
    let landed = 0;
    for (let i = 0; i < 200; i++) {
      const m = mob(w, p, 10, 13);
      w.addEffect(m, p, MEZ);
      if (mezzed(m)) landed++;
      w.remove(m);
    }
    expect(landed).toBeGreaterThan(110);
    expect(landed).toBeLessThan(170);
    const big = mob(w, p, 10, 20);
    for (let i = 0; i < 30; i++) w.addEffect(big, p, MEZ);
    expect(mezzed(big)).toBe(false);
  });

  it('a mesmerized hero cannot act, but Purge still works and starts the immunity', () => {
    const { w, p, ch } = hero();
    ch.rp = 1e6;
    expect(w.buyRealmAbility('purge')).toBeNull();
    const m = mob(w, p, 25, 16);
    w.useAbility(p, 'fire_bolt', m.id);
    expect(p.cast).not.toBeNull();
    w.addEffect(p, m, MEZ);
    expect(p.cast).toBeNull();
    expect(w.speedOf(p)).toBe(0);
    expect(w.useAbility(p, 'fire_bolt', m.id)).toMatch(/mesmerized/);
    expect(w.useAbility(p, 'purge')).toBeNull();
    expect(mezzed(p)).toBe(false);
    w.addEffect(p, m, MEZ);
    expect(mezzed(p)).toBe(false);
  });

  it('Awaken wakes a realm-mate, and a hired healer casts it on the hero', () => {
    const { w, p } = hero('cleric');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    const m = mob(w, p, 30);
    w.addEffect(tank, m, MEZ);
    expect(w.useAbility(p, 'awaken', tank.id)).toBeNull();
    w.run(2.2);
    expect(mezzed(tank)).toBe(false);
    expect(tank.immune!.mez).toBeGreaterThan(w.t);

    const b = hero('warden');
    b.w.hire('healer');
    b.w.run(1);
    b.w.addEffect(b.p, mob(b.w, b.p, 40), MEZ);
    b.w.run(4);
    expect(mezzed(b.p)).toBe(false);
    expect(b.w.events.some((ev) => ev.type === 'castEnd' && ev.ab === 'awaken' && ev.ok)).toBe(true);
  });

  it('every caster has one, in the line that holds its root, and every healer has Awaken', () => {
    for (const [cls, ab] of [['wizard', 'stillness'], ['mistweaver', 'mistsleep'], ['runecarver', 'nightmare']] as const) {
      const line = LINES[cls].find((l) => l.abilities.includes(ab))!;
      expect(line, cls).toBeTruthy();
      expect(ABILITIES[ab].effects![0].type).toBe('mez');
    }
    for (const cls of ['cleric', 'druid', 'seer'] as const) expect(LINES[cls][0].abilities).toContain('awaken');
    expect(BUILDS.wizard.length).toBeGreaterThan(0);
  });
});

describe('fighting around the mesmerized', () => {
  it('companions leave a sleeper alone, hold their area spells near it, and join in once the hero wakes it', () => {
    const { w, p } = hero('warden');
    for (const r of ['caster', 'archer', 'tank'] as const) w.hire(r);
    w.run(1);
    const a = mob(w, p, 8, 16, 'troll', { rank: 'elite' }), b = mob(w, p, 10, 16, 'troll', { rank: 'elite' });
    a.hp = a.maxHp = 1e6;
    for (const m of [a, b]) { w.engage(m, p); m.target = p.id; m.threat.set(p.id, 50); }
    w.addEffect(b, p, { type: 'mez', dur: 60 });
    p.target = a.id;
    p.attacking = true;
    w.run(25);
    expect(mezzed(b)).toBe(true);
    expect(b.dmgBy.size).toBe(0);
    expect([...a.dmgBy.keys()].some((id) => id !== p.id)).toBe(true);
    // the hero turns to the sleeper: nobody follows until the first blow lands
    p.target = b.id;
    p.attacking = false;
    w.run(3);
    expect(mezzed(b)).toBe(true);
    w.damage(b, p, 5, 'melee', false, 'hit');
    p.attacking = true;
    w.run(10);
    expect([...b.dmgBy.keys()].some((id) => id !== p.id)).toBe(true);
  });

  it('monsters leave a mesmerized hero asleep while a companion is standing', () => {
    const { w, p } = hero('warden');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    tank.hp = tank.maxHp = 1e6;
    const m = mob(w, p, 6, 14, 'troll');
    m.hp = m.maxHp = 1e6;
    w.engage(m, p);
    m.target = p.id;
    m.threat.set(p.id, 1e9);
    m.threat.set(tank.id, 1);
    w.addEffect(p, m, { type: 'mez', dur: 20 });
    w.run(15);
    expect(mezzed(p)).toBe(true);
    expect(m.target).toBe(tank.id);
    w.run(8);
    expect(mezzed(p)).toBe(false);
  });

  const pull = (n: number, boss: boolean) => {
    const w = new World(5, { populate: false, headless: true });
    const ch = World.newChar('Bot', 0, 'warden', 5);
    ch.level = 16;
    ch.copper = 100000;
    ch.x = -606; ch.z = 350;
    const p = w.spawnPlayer(ch);
    p.hp = p.maxHp = 1e6;
    w.hire('caster');
    w.run(1);
    expect(w.companions()[0].abilities).toContain('stillness');
    // a pack of elite trolls can flatten a hired caster on a bad roll; this is about whom it puts to sleep
    for (const c of w.companions()) c.hp = c.maxHp = 1e6;
    const mobs = Array.from({ length: n }, (_, i) => mob(w, p, 8 + i, 16, 'troll', { rank: i === 0 && boss ? 'mini' : 'elite' }));
    for (const m of mobs) { m.hp = m.maxHp = 1e6; w.engage(m, p); m.target = p.id; m.threat.set(p.id, 1e9); }
    p.target = mobs[0].id;
    p.attacking = true;
    let slept = 0;
    for (let i = 0; i < 20 * 20; i++) { w.tick(0.05); slept = Math.max(slept, mobs.filter(mezzed).length); }
    return { slept, first: mezzed(mobs[0]) };
  };

  it('a hired caster mesmerizes one of a pack of three, never the hero’s target', () => {
    const { slept, first } = pull(3, false);
    expect(slept).toBeGreaterThan(0);
    expect(first).toBe(false);
  });

  it('but leaves a pair alone, and a lieutenant’s adds: those are better killed', () => {
    expect(pull(2, false).slept).toBe(0);
    expect(pull(3, true).slept).toBe(0);
  });

  it('a computer caster of the wider world mesmerizes a second enemy while a friend holds the first', () => {
    const w = new World(5, { populate: false, headless: true });
    const a = w.add(w.makeCombatant('adventurer', 'wizard', 0, 16, -606, 350, 'Mage'));
    const tank = w.add(w.makeCombatant('adventurer', 'warden', 0, 16, -600, 350, 'Shield'));
    tank.hp = tank.maxHp = 1e6;
    const m1 = w.add(w.makeMob(MOB_BY_ID.troll, 14, -598, 350)), m2 = w.add(w.makeMob(MOB_BY_ID.troll, 14, -597, 352));
    for (const m of [m1, m2]) { m.hp = m.maxHp = 1e6; w.engage(m, tank); m.target = tank.id; m.threat.set(tank.id, 1e12); }
    for (const h of [a, tank]) { h.target = m1.id; h.threat.set(m1.id, 10); h.ai.mode = 'combat'; }
    let slept = false;
    for (let i = 0; i < 20 * 30 && !slept; i++) { w.tick(0.05); slept = mezzed(m1) || mezzed(m2); }
    expect(slept).toBe(true);
  });
});

describe('the warning before an attack wakes a sleeper', () => {
  // low monsters, so every bolt lands and the forecast can be checked against what was hit
  const setup = () => {
    const { w, p } = hero('wizard', 20, 7);
    p.hp = p.maxHp = 1e5;
    p.power = p.maxPower = 1e4;
    for (const id of ['fire_bolt', 'flame_ring', 'meteor', 'stillness']) if (!p.abilities.includes(id)) p.abilities.push(id);
    const sleeper = (dx: number, dz = 0) => {
      const m = mob(w, p, dx, 8, 'brigand');
      m.z += dz;
      m.hp = m.maxHp = 1e5;
      w.addEffect(m, p, MEZ);
      return m;
    };
    return { w, p, sleeper };
  };
  /** The grid behind World.near is drawn up each tick. */
  const settle = (w: World) => w.tick(0.05);
  const ids = (list: Entity[] | undefined) => (list ?? []).map((e) => e.id).sort();
  /** Every sleeper the hero's damage landed on since the list was cleared. */
  const struck = (w: World, p: Entity, sleepers: Entity[]) =>
    [...new Set(w.events.flatMap((ev) => ev.type === 'dmg' && ev.src === p.id && sleepers.some((s) => s.id === ev.id) ? [ev.id] : []))].sort();

  it('names the target of a single bolt, and the bolt wakes exactly that one', () => {
    const { w, p, sleeper } = setup();
    const a = sleeper(12), b = sleeper(14, 3);
    settle(w);
    p.target = a.id;
    const f = wakeForecast(w, p, 'fire_bolt', a)!;
    expect(ids(f.wake)).toEqual([a.id]);
    expect(f.anyway).toEqual([]);
    expect(wakeText(f)).toBe('Will wake 1 mesmerized enemy: the brigand.');
    w.events.length = 0;
    // the warning never stands in the way
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    expect(p.cast?.ab).toBe('fire_bolt');
    w.run(3.5);
    expect(struck(w, p, [a, b])).toEqual(ids(f.wake));
    expect(mezzed(a)).toBe(false);
    expect(mezzed(b)).toBe(true);
  });

  it('counts every sleeper inside Flame Ring and none outside it, and follows the hero as they move', () => {
    const { w, p, sleeper } = setup();
    const near = [sleeper(4), sleeper(-6, 2), sleeper(0, 7.9)];
    const far = [sleeper(8.2), sleeper(-3, -9)];
    settle(w);
    const f = wakeForecast(w, p, 'flame_ring', null)!;
    expect(ids(f.wake)).toEqual(ids(near));
    expect(wakeText(f)).toBe('Will wake 3 mesmerized enemies: 3 brigands.');
    // a step back leaves the nearest out of reach
    p.x -= 5;
    settle(w);
    expect(ids(wakeForecast(w, p, 'flame_ring', null)?.wake)).toEqual(ids([near[1]]));
    p.x += 5;
    settle(w);
    const all = [...near, ...far];
    const now = wakeForecast(w, p, 'flame_ring', null)!;
    w.events.length = 0;
    expect(w.useAbility(p, 'flame_ring')).toBeNull();
    expect(struck(w, p, all)).toEqual(ids(now.wake));
    expect(far.every(mezzed)).toBe(true);
  });

  it('measures Starfall from its target, to the edge of its nine metres', () => {
    const { w, p, sleeper } = setup();
    const t = sleeper(24), edge = sleeper(24 + 8.99), out = sleeper(24 + 9.01);
    settle(w);
    p.target = t.id;
    const f = wakeForecast(w, p, 'meteor', t)!;
    expect(ids(f.wake)).toEqual(ids([t, edge]));
    w.events.length = 0;
    expect(w.useAbility(p, 'meteor')).toBeNull();
    w.run(4);
    expect(struck(w, p, [t, edge, out])).toEqual(ids(f.wake));
    expect(mezzed(out)).toBe(true);
  });

  it('says nothing of a spell that does no harm, or of a sleeper that has worn off', () => {
    const { w, p, sleeper } = setup();
    const a = sleeper(5);
    settle(w);
    for (const id of ['root', 'stillness', 'hush', 'dirge', 'briar_patch', 'howl', 'taunt', 'blessing', 'mend']) {
      expect(harms(ABILITIES[id]), id).toBe(false);
      expect(wakeForecast(w, p, id, a), id).toBeNull();
    }
    expect(harms(ABILITIES.immolate)).toBe(true);
    expect(wakeForecast(w, p, 'flame_ring', null)).not.toBeNull();
    a.effects = a.effects.filter((f) => f.type !== 'mez');
    expect(sleepersSeen(w, p)).toEqual([]);
    expect(wakeForecast(w, p, 'flame_ring', null)).toBeNull();
  });

  it('never counts a sleeper the hero cannot see', () => {
    const { w, p, sleeper } = setup();
    const hidden = sleeper(7), seen = sleeper(-5);
    // a cutthroat well above the hero, hiding: seen only from almost on top of it
    hidden.stealthed = true;
    hidden.level = 30;
    settle(w);
    expect(w.canSee(p, hidden)).toBe(false);
    expect(ids(sleepersSeen(w, p))).toEqual([seen.id]);
    expect(ids(wakeForecast(w, p, 'flame_ring', null)?.wake)).toEqual([seen.id]);
  });

  it('tells apart a sleeper a bleed is already waking', () => {
    const { w, p, sleeper } = setup();
    const calm = sleeper(4), bleeding = sleeper(-4);
    w.addEffect(bleeding, p, { type: 'dot', dur: 10, value: 0.1 }, 50);
    settle(w);
    const f = wakeForecast(w, p, 'flame_ring', null)!;
    expect(ids(f.wake)).toEqual([calm.id]);
    expect(ids(f.anyway)).toEqual([bleeding.id]);
    expect(wakeText(f)).toBe('Will wake 1 mesmerized enemy: the brigand. The brigand will wake anyway: it is bleeding.');
  });

  it('names a mixed crowd kind by kind, and counts the rest', () => {
    const { w, p } = setup();
    const kinds = ['brigand', 'brigand', 'troll', 'grey_wolf', 'bear'];
    const made = kinds.map((id, i) => mob(w, p, 2 + i, 8, id));
    const f = { wake: made.slice(0, 3), anyway: [] };
    expect(wakeText(f)).toBe(`Will wake 3 mesmerized enemies: 2 brigands and the ${made[2].name}.`);
    expect(wakeText({ wake: made, anyway: [] })).toBe(`Will wake 5 mesmerized enemies: 2 brigands, the ${made[2].name} and 2 more.`);
  });
});
