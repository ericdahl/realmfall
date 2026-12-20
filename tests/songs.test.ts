import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, ALL_ROLES, CLASSES, CLASS_IDS, MOB_BY_ID, RUN_SPEED, SPRINT_SPEED, classFor, type ClassId } from '../src/game/data';
import { REALM_DEFS } from '../src/game/geo';
import { autoSpec, LINES } from '../src/game/specs';
import { migrateChar } from '../src/ui/save';
import type { Entity } from '../src/game/types';

function hero(cls: ClassId, level = 20, seed = 31) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Bot', CLASSES[cls].realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, [0.75, 0.75, 0.75]);
  ch.copper = 100000;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  return { w, ch, p };
}
const mob = (w: World, p: Entity, dx: number, level = 18, id = 'troll') => w.add(w.makeMob(MOB_BY_ID[id], level, p.x + dx, p.z));
const mezzed = (e: Entity) => e.effects.some((f) => f.type === 'mez');
const has = (e: Entity, name: string) => e.effects.some((f) => f.name === name);

describe('song classes', () => {
  it('every realm has one, with a travel song at level 1 and a way to wake a friend', () => {
    for (const r of REALM_DEFS) for (const role of ALL_ROLES) expect(CLASS_IDS.filter((c) => CLASSES[c].realm === r.id && CLASSES[c].arch === role), `${r.name} ${role}`).toHaveLength(1);
    for (const r of REALM_DEFS) {
      const cls = classFor(r.id, 'singer');
      const all = LINES[cls].flatMap((l) => l.abilities).map((a) => ABILITIES[a]);
      const travel = all.filter((a) => a.song && a.effects!.some((f) => f.type === 'buff' && f.travel));
      expect(travel.map((a) => a.level), cls).toEqual([1]);
      expect(all.some((a) => a.effects?.some((f) => f.type === 'cure')), cls).toBe(true);
      expect(all.some((a) => a.effects?.some((f) => f.type === 'silence')), cls).toBe(true);
      expect(all.some((a) => a.effects?.some((f) => f.type === 'mez')), cls).toBe(true);
    }
  });
});

describe('songs', () => {
  it('a song starts, reaches realm-mates in earshot, and fades a few seconds after it stops', () => {
    const { w, p } = hero('bard');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    expect(w.useAbility(p, 'wayfarers_air')).toBeNull();
    expect(p.song).toBe('wayfarers_air');
    w.run(0.2);
    expect(has(p, 'Wayfarer’s Air')).toBe(true);
    expect(has(tank, 'Wayfarer’s Air')).toBe(true);
    w.run(20);
    expect(has(tank, 'Wayfarer’s Air')).toBe(true);
    // one song at a time
    expect(w.useAbility(p, 'song_of_breath')).toBeNull();
    expect(p.song).toBe('song_of_breath');
    w.run(6);
    expect(has(tank, 'Wayfarer’s Air')).toBe(false);
    expect(has(tank, 'Song of Breath')).toBe(true);
    // pressing it again stops it
    w.run(2);
    expect(w.useAbility(p, 'song_of_breath')).toBeNull();
    expect(p.song).toBeNull();
    w.run(6);
    expect(has(tank, 'Song of Breath')).toBe(false);
  });

  it('out of earshot it fades, and the stunned or mesmerized can’t keep one up', () => {
    const { w, p } = hero('skald');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    w.useAbility(p, 'march_of_the_north');
    w.run(1);
    expect(has(tank, 'March of the North')).toBe(true);
    const m = mob(w, p, 60);
    m.ai.mode = 'idle';
    w.addEffect(p, m, { type: 'stun', dur: 2 });
    w.run(0.2);
    expect(p.song).toBeNull();
    w.run(8);
    expect(has(p, 'March of the North')).toBe(false);
  });

  it('the travel song matches sprinting near line 11, beats it at 20, and never adds to it or to Charge', () => {
    const { w, p } = hero('minstrel');
    const base = w.speedOf(p);
    expect(base).toBeCloseTo(RUN_SPEED, 5);
    const speedAt = (line: number) => {
      p.specs = { ...p.specs!, ballads: line };
      p.effects = [];
      w.addEffect(p, p, ABILITIES.road_song.effects![0], 0, 0, 'road_song');
      return w.speedOf(p) / base;
    };
    expect(speedAt(1)).toBeCloseTo(1.2, 2);
    expect(speedAt(11)).toBeCloseTo(SPRINT_SPEED, 2);
    expect(speedAt(20)).toBeCloseTo(1.485, 3);
    p.sprinting = true;
    expect(w.speedOf(p) / base).toBeCloseTo(1.485, 3);
    expect(speedAt(1)).toBeCloseTo(SPRINT_SPEED, 3);
    w.addEffect(p, p, { type: 'buff', dur: 15, stat: 'speed', value: 0.5, name: 'Charge' });
    expect(w.speedOf(p) / base).toBeCloseTo(1.5, 3);
    // what slows you still does
    p.effects = [];
    p.sprinting = false;
    speedAt(20);
    w.addEffect(p, p, { type: 'snare', dur: 5, value: 0.5 });
    expect(w.speedOf(p) / base).toBeCloseTo(1.485 * 0.5, 3);
  });

  it('the travel song drops off whoever is in a fight and comes back six seconds after', () => {
    const { w, p } = hero('minstrel');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    w.useAbility(p, 'road_song');
    w.run(1);
    const quick = w.speedOf(p);
    expect(quick).toBeGreaterThan(RUN_SPEED * 1.3);
    const m = mob(w, p, 60);
    m.ai.mode = 'idle';
    w.damage(p, m, 1, 'melee', false, 'hit');
    expect(w.speedOf(p)).toBeCloseTo(RUN_SPEED, 5);
    expect(w.speedOf(tank)).toBeGreaterThan(RUN_SPEED * 1.3); // the tank was not hit
    w.run(5);
    expect(w.speedOf(p)).toBeCloseTo(RUN_SPEED, 5);
    w.run(1.2);
    expect(w.speedOf(p)).toBeCloseTo(quick, 5);
  });

  it('Crescendo keeps the company quick in a fight; songs of power, breath and iron do what they say', () => {
    const { w, p } = hero('bard');
    const m = mob(w, p, 60);
    m.ai.mode = 'idle';
    w.useAbility(p, 'wayfarers_air');
    w.run(1);
    w.damage(p, m, 1, 'melee', false, 'hit');
    expect(w.speedOf(p)).toBeCloseTo(RUN_SPEED, 5);
    expect(w.useAbility(p, 'crescendo')).toBeNull();
    expect(w.speedOf(p)).toBeGreaterThan(RUN_SPEED * 1.3);

    const power = (song: string | null) => {
      const b = hero('bard');
      if (song) expect(b.w.useAbility(b.p, song)).toBeNull();
      b.w.run(1);
      b.p.power = 0;
      b.p.lastCombat = b.w.t + 10; // in a fight throughout, where power comes back slowly
      b.w.run(10);
      return b.p.power / b.p.maxPower;
    };
    expect(power('song_of_the_wellspring')).toBeGreaterThan(power(null) * 1.5);

    const s = hero('skald');
    const before = s.w.statMul(s.p, 'str');
    s.w.run(0.1);
    const base = s.w.statMul(s.p, 'str');
    s.w.useAbility(s.p, 'song_of_iron');
    s.w.run(0.2);
    expect(s.w.statMul(s.p, 'str') / base).toBeCloseTo(1.08, 3);
    expect(before).toBe(base);
  });
});

describe('notes and shouts', () => {
  it('a sour note stops a spell and any new one for a few seconds', () => {
    const { w, p } = hero('minstrel');
    const foe = w.add(w.makeCombatant('soldier', 'wizard', 1, 20, p.x + 12, p.z, 'Foe'));
    foe.target = p.id;
    expect(w.useAbility(foe, 'fire_bolt', p.id)).toBeNull();
    expect(foe.cast).not.toBeNull();
    expect(w.useAbility(p, 'jarring_note', foe.id)).toBeNull();
    expect(foe.cast).toBeNull();
    expect(w.canUse(foe, 'fire_bolt', p)).toMatch(/wits/);
    expect(w.canUse(foe, 'flame_ring', p)).toBeNull(); // instants still work
    w.run(3.2);
    expect(foe.effects.some((f) => f.type === 'silence')).toBe(false);
  });

  it('a forgetting tune makes a monster choose someone else, if there is anyone else', () => {
    const { w, p } = hero('minstrel');
    w.hire('tank');
    w.run(1);
    const tank = w.companions()[0];
    tank.hp = tank.maxHp = 1e6;
    const m = mob(w, p, 5);
    m.hp = m.maxHp = 1e6;
    w.engage(m, p);
    m.target = p.id;
    m.threat.set(p.id, 1e9);
    m.threat.set(tank.id, 5);
    w.run(1);
    expect(m.target).toBe(p.id);
    expect(w.useAbility(p, 'forgotten_face', m.id)).toBeNull();
    w.run(1);
    expect(m.target).toBe(tank.id);
    expect(m.ai.mode).toBe('combat');
  });

  it('Hush and Dirge put everything near to sleep; a Rousing Shout wakes every friend near', () => {
    const { w, p } = hero('minstrel');
    const a = mob(w, p, 4), b = mob(w, p, -5), far = mob(w, p, 16);
    for (const m of [a, b, far]) m.ai.mode = 'idle';
    w.tick(0.05); // newcomers are found from the next tick
    expect(w.useAbility(p, 'hush')).toBeNull();
    expect(mezzed(a) && mezzed(b)).toBe(true);
    expect(mezzed(far)).toBe(false);
    expect(a.effects.find((f) => f.type === 'mez')!.until - w.t).toBeCloseTo(12, 1);

    const s = hero('skald');
    s.p.specs = { axes: 1, battlesongs: 1, warcries: 20 };
    s.p.abilities = LINES.skald[2].abilities.slice();
    for (const r of ['tank', 'healer'] as const) s.w.hire(r);
    s.w.run(1);
    const foe = mob(s.w, s.p, 50);
    foe.ai.mode = 'idle';
    for (const c of s.w.companions()) s.w.addEffect(c, foe, { type: 'mez', dur: 30 });
    expect(s.w.companions().every(mezzed)).toBe(true);
    expect(s.w.useAbility(s.p, 'rousing_shout')).toBeNull();
    expect(s.w.companions().some(mezzed)).toBe(false);
  });

  it('a lullaby can’t be wasted on someone it won’t land on', () => {
    const { w, p } = hero('bard');
    const m = mob(w, p, 20);
    m.ai.mode = 'idle';
    w.addEffect(m, p, { type: 'mez', dur: 5 });
    expect(w.canUse(p, 'lullaby', m)).toMatch(/already/);
    w.run(5.2);
    expect(w.canUse(p, 'lullaby', m)).toMatch(/another \d+ seconds/);
  });
});

describe('a hired singer', () => {
  it('plays the travel song on the road, changes tune for a fight, and wakes the hero', () => {
    const { w, p } = hero('warden', 16);
    w.hire('singer');
    w.run(4);
    const s = w.companions()[0];
    expect(s.cls).toBe('minstrel');
    expect(s.song).toBe('road_song');
    expect(has(p, 'Road Song')).toBe(true);
    const m = mob(w, p, 8, 16);
    m.hp = m.maxHp = 1e6;
    w.engage(m, p);
    m.target = p.id;
    m.threat.set(p.id, 1e9);
    p.target = m.id;
    p.attacking = true;
    p.hp = p.maxHp = 1e6;
    w.run(4);
    expect(s.song).toBe('ballad_of_clarity');
    const far = mob(w, p, 70);
    far.ai.mode = 'idle';
    w.addEffect(p, far, { type: 'mez', dur: 60 });
    m.threat.set(s.id, 1e12); // the monster turns on the singer, so nothing wakes the hero but the verse
    m.target = s.id;
    s.hp = s.maxHp = 1e6;
    w.run(3);
    expect(mezzed(p)).toBe(false);
  });

  it('a level 16 hero of each song class beats a level 14 brigand alone', () => {
    for (const cls of ['minstrel', 'bard', 'skald'] as const) {
      const { w, p } = hero(cls, 16);
      const m = mob(w, p, 20, 14, 'brigand');
      p.target = m.id;
      p.attacking = true;
      for (let i = 0; i < 20 * 180 && !m.dead && !p.dead; i++) {
        if (!p.cast) for (const ab of p.abilities) if (ABILITIES[ab].target === 'enemy' && !ABILITIES[ab].effects?.some((f) => f.type === 'mez' || f.type === 'forget') && w.canUse(p, ab, m) === null) { w.useAbility(p, ab, m.id); break; }
        if (!p.cast && p.hp < p.maxHp * 0.5 && p.abilities.includes('mend')) w.useAbility(p, 'mend', p.id);
        if (dist2(p, m) > 9) w.moveToward(p, m.x, m.z, 0.05, 2.5);
        w.tick(0.05);
      }
      expect(m.dead, cls).toBe(true);
    }
  });
});

const dist2 = (a: Entity, b: Entity) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

describe('Song of Breath', () => {
  function sprint(w: World, seconds: number) {
    w.input.mx = 1;
    w.input.sprint = true;
    w.run(seconds);
  }

  function stop(w: World) {
    w.input.mx = 0;
    w.input.sprint = false;
    w.tick(0.05);
  }

  function runner() {
    const { w, p } = hero('bard', 20, 7);
    w.run(0.25);
    p.endu = 60;
    expect(w.useAbility(p, 'song_of_breath')).toBeNull();
    return { w, p };
  }

  it('needs three full seconds in motion and pays only on stopping, once per runner', () => {
    const { w, p } = runner();
    sprint(w, 2.95);
    stop(w);
    expect(p.endu).toBeCloseTo(60 - 3 * 3.25);
    sprint(w, 3);
    expect(p.endu).toBeCloseTo(60 - 6 * 3.25);
    stop(w);
    expect(p.endu).toBeCloseTo(60 - 6 * 3.25 + 10);
    for (let i = 0; i < 3; i++) { sprint(w, 3); stop(w); }
    expect(w.events.filter(ev => ev.type === 'breath')).toEqual([{ type: 'breath', id: p.id, amount: 10 }]);
    sprint(w, 3);
    stop(w);
    expect(w.events.filter(ev => ev.type === 'breath')).toHaveLength(2);
  });

  it.each(['stun', 'root', 'mez', 'exhaustion', 'swap', 'late start'] as const)('rejects a refund on %s', reason => {
    const { w, p } = runner();
    if (reason === 'late start') { w.stopSong(p); p.effects = []; }
    sprint(w, 3.1);
    if (reason === 'swap') expect(w.useAbility(p, 'wayfarers_air')).toBeNull();
    else if (reason === 'late start') expect(w.useAbility(p, 'song_of_breath')).toBeNull();
    else if (reason === 'exhaustion') { p.endu = 1; sprint(w, 1); }
    else w.addEffect(p, p, { type: reason, dur: 1 });
    stop(w);
    expect(w.events.some(ev => ev.type === 'breath')).toBe(false);
  });

  it('leaves normal recovery alone, gives nothing for standing or stuttering and caps the refund', () => {
    const { w, p } = runner();
    p.lastCombat = w.t;
    w.input.sprint = true;
    w.run(4);
    expect(p.endu).toBeCloseTo(74);
    for (let i = 0; i < 10; i++) { sprint(w, 0.15); stop(w); }
    expect(w.events.some(ev => ev.type === 'breath')).toBe(false);
    sprint(w, 3);
    p.endu = 98;
    stop(w);
    expect(p.endu).toBe(100);
    expect(w.events.filter(ev => ev.type === 'breath')).toEqual([{ type: 'breath', id: p.id, amount: 2 }]);
  });

  it.each([10, 20])('compares a long push and opening Slash at level %i on seed 7', level => {
    for (const breath of [false, true]) for (const wind of [0, 5]) {
      const { w, p } = hero('thornguard', level, 7);
      if (breath) expect(w.hire('singer')).toBeNull();
      p.ras = { long_wind: wind };
      p.lastCombat = w.t + 30;
      w.run(0.25);
      p.endu = 100;
      const start = p.x;
      sprint(w, 19.8);
      const left = p.endu;
      stop(w);
      const foe = mob(w, p, 1, level);
      const opening = w.useAbility(p, 'slash', foe.id);
      const cost = 5 * (breath ? 0.65 : 1) * (wind ? 0.25 : 1);
      expect(left).toBeCloseTo(100 - 20 * cost);
      expect(p.endu).toBeCloseTo(left + (breath ? 10 : 0));
      expect(p.x - start).toBeCloseTo(breath || wind ? 192.456 : 192.33, 2);
      expect(opening).toBe(breath || wind ? null : 'You are too fatigued!');
      if (breath) expect(w.companions()[0].song).toBe('song_of_breath');
    }
  });

  it('shares the cooldown across two Bards, even when the last singer to pulse leaves', () => {
    const { w, p } = hero('thornguard', 20, 7);
    w.hire('singer');
    w.hire('singer');
    p.lastCombat = w.t + 20;
    w.run(0.25);
    p.endu = 55;
    sprint(w, 3.15);
    expect(w.companions().map(s => s.song)).toEqual(['song_of_breath', 'song_of_breath']);
    expect(w.buffSum(p, 'sprint')).toBeCloseTo(0.35);
    const last = p.effects.find(f => f.stat === 'sprint')!.src;
    w.dismiss(w.get(last)!.slot!);
    stop(w);
    expect(p.endu).toBeCloseTo(55 - 3 * 3.25 + 10);
    sprint(w, 3.1);
    stop(w);
    expect(w.events.filter(ev => ev.type === 'breath' && ev.id === p.id)).toHaveLength(1);
  });

  it('keeps the drain discount until the pulse fades, but a gap in earshot spoils the refund', () => {
    const { w, p } = hero('thornguard', 20, 7);
    w.hire('singer');
    p.lastCombat = w.t + 20;
    w.run(0.25);
    const bard = w.companions()[0];
    sprint(w, 3.1);
    bard.x = p.x - 30;
    sprint(w, 0.1);
    bard.x = p.x - 3;
    sprint(w, 0.8);
    stop(w);
    expect(p.endu).toBeCloseTo(100 - 4 * 3.25);
    expect(w.events.some(ev => ev.type === 'breath' && ev.id === p.id)).toBe(false);
    w.dismiss(0);
    w.run(5.1);
    expect(w.buffSum(p, 'sprint')).toBe(0);
  });

  it('keeps a saved rank-five hotbar slot and the same power cost', () => {
    const ch = World.newChar('Old Bard', 1, 'bard', 7);
    ch.version = 14;
    ch.level = 10;
    ch.specs.songs = 5;
    ch.hotbar[8] = 'song_of_breath';
    migrateChar(ch);
    const w = new World(7, { populate: false, headless: true });
    const p = w.spawnPlayer(ch);
    expect(ch.hotbar[8]).toBe('song_of_breath');
    expect(w.useAbility(p, ch.hotbar[8]!)).toBeNull();
    expect(p.song).toBe('song_of_breath');
    expect(ABILITIES.song_of_breath).toMatchObject({ level: 5, cost: 4, cd: 2 });
  });
});

describe('Song of the Hearth', () => {
  const song = 'song_of_the_hearth';
  const ward = (e: Entity) => e.effects.find(f => f.type === 'absorb' && f.ab === song && f.value > 0);
  const start = () => {
    const { w, p } = hero('skald', 20, 7);
    const foe = mob(w, p, 70);
    p.hp = p.maxHp = 1000;
    expect(w.useAbility(p, song)).toBeNull();
    const hit = (amount: number, target = p, attacker = foe, school = 'melee') =>
      w.damage(target, attacker, amount, school, false, 'hit');
    return { w, p, foe, hit };
  };

  it('only wards a surviving crossing, then spends the ward on later hits in the same tick', () => {
    const { w, p, hit } = start();
    hit(599);
    expect(ward(p)).toBeUndefined();
    hit(1);
    expect(p.hp).toBe(400);
    expect(ward(p)).toMatchObject({ value: 60, until: w.t + 4 });
    hit(25);
    expect(ward(p)?.value).toBe(35);
    hit(55);
    expect(p.hp).toBe(380);
    expect(ward(p)).toBeUndefined();
    expect(w.events.filter(ev => ev.type === 'buff' && ev.name === 'Hearth Ward')).toHaveLength(1);
  });

  it('expires independently of the song and requires a new crossing after the cooldown', () => {
    const { w, p, hit } = start();
    hit(610);
    w.run(4.1);
    expect(ward(p)).toBeUndefined();
    expect(has(p, 'Song of the Hearth')).toBe(true);
    w.heal(p, p, 100);
    hit(150);
    expect(ward(p)).toBeUndefined();
    w.run(21);
    p.hp = 400;
    hit(20);
    expect(ward(p)).toBeUndefined();
    w.heal(p, p, 100);
    hit(100);
    expect(ward(p)?.value).toBe(60);
  });

  it.each(['death', 'bleed', 'self', 'friendly', 'door', 'engine'] as const)('ignores %s', reason => {
    const { w, p, hit, foe } = start();
    if (reason === 'door' || reason === 'engine') p.kind = reason;
    if (reason === 'friendly') foe.realm = p.realm;
    hit(reason === 'death' ? 1000 : 610, p, reason === 'self' ? p : foe, reason === 'bleed' ? 'bleed' : 'melee');
    expect(ward(p)).toBeUndefined();
    expect(p.cds['song:hearth']).toBeUndefined();
    expect(p.dead).toBe(reason === 'death');
    expect(w.events.some(ev => ev.type === 'buff' && ev.name === 'Hearth Ward')).toBe(false);
  });

  it('does not stack or reset when two singers swap songs around a wounded ally', () => {
    const { w, p, hit } = start();
    w.hire('singer', 0);
    w.hire('tank', 0);
    w.hire('healer', 0);
    const [second, tank] = w.companions();
    w.run(0.1);
    expect(w.useAbility(second, song)).toBeNull();
    tank.hp = tank.maxHp = 1000;
    hit(620, tank);
    expect(ward(tank)?.value).toBe(60);
    hit(65, tank);
    w.heal(tank, p, 200);
    expect(w.useAbility(p, 'song_of_iron')).toBeNull();
    w.run(2.1);
    expect(w.useAbility(p, song)).toBeNull();
    expect(tank.hp).toBeGreaterThan(400);
    hit(tank.hp - 400, tank);
    expect(tank.hp).toBe(400);
    expect(ward(tank)).toBeUndefined();
    hit(610);
    expect(ward(p)?.value).toBe(60);
  });

  it('keeps a saved Battlesongs 10 hotbar slot and its power cost', () => {
    const ch = World.newChar('Old Skald', 2, 'skald', 7);
    ch.version = 14;
    ch.level = 20;
    ch.specs.battlesongs = 10;
    ch.hotbar[7] = song;
    migrateChar(ch);
    const w = new World(7, { populate: false, headless: true });
    const p = w.spawnPlayer(ch);
    expect(ch.hotbar[7]).toBe(song);
    expect(w.useAbility(p, ch.hotbar[7]!)).toBeNull();
    expect(p.song).toBe(song);
    expect(ABILITIES[song]).toMatchObject({ level: 10, cost: 4, cd: 2 });
  });

  it('covers a warband by pulse radius and preserves the five-second fade', () => {
    const { w, p, hit } = start();
    const band = w.war.spawnBand(2, 'warband', 8);
    const soldiers = band.members.map(id => w.get(id)!);
    soldiers.forEach((s, i) => { s.x = p.x + (i === 7 ? 35 : i); s.z = p.z; s.hp = s.maxHp = 1000; });
    w.tick(0.05);
    p.songAt = w.t;
    w.tick(0.05);
    w.stopSong(p);
    soldiers.slice(0, 6).forEach(s => hit(610, s));
    hit(610, soldiers[7]);
    expect(soldiers.filter(ward)).toHaveLength(6);
    w.run(5.1);
    hit(610, soldiers[6]);
    expect(ward(soldiers[6])).toBeUndefined();
  });
});
