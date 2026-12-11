import { describe, expect, it } from 'vitest';
import { Rng } from '../src/game/rng';
import { BOSSES, CLASSES, classFor, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Hazard } from '../src/game/hazards';
import { GLOAM, MIRROR, THORNS } from '../src/game/bossMoves';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

/** A level-20 tank alone on open grass with one boss pulled onto it, and any companions hired. */
function fight(boss: string, hire: ('healer' | 'caster' | 'archer')[] = [], seed = 5) {
  const w = new World(seed, { headless: true });
  const cls = classFor(0, 'tank');
  const ch = World.newChar('Bot', 0, cls, seed);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  const p = w.spawnPlayer(ch);
  const field = w.list.find((o) => o.mob?.id === 'boar')!;
  Object.assign(p, { x: field.spawn.x, z: field.spawn.z });
  p.y = w.geo.standY(p.x, p.z);
  for (const e of [...w.list]) if (e.kind !== 'player' && e.kind !== 'door' && Math.hypot(e.x - p.x, e.z - p.z) < 150) w.remove(e);
  p.hp = p.maxHp = 100_000;
  w.char!.copper = 1e6;
  for (const r of hire) expect(w.hire(r)).toBeNull();
  for (const m of w.list) if (m.kind === 'companion') { m.hp = m.maxHp = 100_000; Object.assign(m, { x: p.x - 3, z: p.z + 1 }); }
  const b = BOSSES[boss];
  const e = w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 4, p.z, undefined, { boss: b });
  e.y = p.y;
  w.add(e);
  e.target = p.id;
  e.threat.set(p.id, 1e9);
  e.ai.mode = 'combat';
  w.engage(p, e);
  // the fight's luck is its own, not whatever filling the world left over: a new kind of monster in MOBS shouldn't decide it
  (w as unknown as { rng: Rng }).rng = new Rng(seed * 7 + 3);
  return { w, p, e };
}

function untilMarked(w: World, e: Entity, secs = 30): Hazard[] {
  for (let i = 0; i < 20 * secs && !w.hazards.some((h) => h.boss === e.id); i++) w.tick(0.05);
  const hs = w.hazards.filter((h) => h.boss === e.id);
  expect(hs.length, 'the boss marked the ground').toBeGreaterThan(0);
  return hs;
}
const thorned = (o: Entity) => o.effects.filter((f) => f.ab === 'thorn_snare').map((f) => f.type).sort();
const briars = (w: World) => w.list.filter((o) => o.briar != null && !o.dead);

describe('Mother Thistle’s briars', () => {
  it('snare whoever they follow: held fast and silenced, and blows don’t break them', () => {
    const { w, p, e } = fight('mother_thistle');
    const [h] = untilMarked(w, e);
    expect(e.cast?.ab).toBe('thorn_snare');
    expect(h.rule).toBe('thorns');
    e.cds.next_thorn_snare = 1e9; // (just the one)
    w.run(h.until - w.t + 0.1);
    expect(thorned(p)).toEqual(['root', 'silence']);
    expect(briars(w)).toHaveLength(1);
    w.run(4); // she keeps hitting the tank
    expect(thorned(p)).toEqual(['root', 'silence']);
    w.run(THORNS.dur);
    expect(thorned(p)).toEqual([]);
    expect(briars(w)).toHaveLength(0);
  });

  it('cutting the briar down frees them at once', () => {
    const { w, p, e } = fight('mother_thistle');
    const [h] = untilMarked(w, e);
    w.run(h.until - w.t + 0.1);
    const [b] = briars(w);
    w.damage(b, p, b.hp + 1, 'melee', false, 'hit');
    expect(thorned(p)).toEqual([]);
    expect(w.logs.some((l) => l.text.includes('You are cut free'))).toBe(true);
  });

  it('companions cut the healer free first', () => {
    const { w, e } = fight('mother_thistle', ['healer', 'caster', 'archer']);
    const hs = untilMarked(w, e);
    expect(hs.length).toBe(THORNS.n);
    w.run(hs[0].until - w.t + 0.1);
    const healer = w.list.find((o) => o.kind === 'companion' && CLASSES[o.cls!].arch === 'healer')!;
    expect(thorned(healer)).toEqual(['root', 'silence']);
    let freed = -1;
    for (let i = 0; i < 20 * 8 && freed < 0; i++) {
      w.tick(0.05);
      if (!thorned(healer).length) freed = w.t;
    }
    expect(freed, 'the healer is cut free well before the briars wither').toBeGreaterThan(0);
    expect(briars(w).length, 'and the others are not cut free first').toBeGreaterThan(0);
  });
});

describe('the Gloamwing feeds on its wisps', () => {
  const lit = (w: World) => w.list.filter((o) => o.mob?.id === 'wisp' && !o.boss && !o.dead && Math.hypot(o.x - w.player!.x, o.z - w.player!.z) < 40);

  /** two of its wisps beside it, as in its glade */
  const light = (w: World, e: Entity) => {
    for (const dz of [-4, 4]) {
      const o = w.makeMob(MOB_BY_ID.wisp, 15, e.x, e.z + dz);
      o.y = e.y;
      w.add(o);
    }
  };

  it('with no wisps about it waits', () => {
    const { w, e } = fight('gloamwing');
    e.phase = 0xff; // (not its own summons)
    w.run(20);
    expect(w.hazards.some((h) => h.boss === e.id)).toBe(false);
  });

  it('flickers and heals for each wisp still alight', () => {
    const { w, e } = fight('gloamwing');
    light(w, e);
    e.hp = Math.round(e.maxHp * 0.7);
    e.phase = 0xff;
    const hs = untilMarked(w, e);
    expect(hs.every((h) => h.rule === 'wisp')).toBe(true);
    expect(hs).toHaveLength(2);
    expect(e.cast?.ab).toBe('gloam_feed');
    const hp = e.hp;
    w.run(hs[0].until - w.t + 0.1);
    expect(e.hp - hp).toBeGreaterThanOrEqual(Math.round(e.maxHp * GLOAM.heal * 2) - 50);
    expect(w.logs.some((l) => l.text.includes('drinks the light of 2 wisps'))).toBe(true);
  });

  it('put the wisps out and it gets nothing', () => {
    const { w, p, e } = fight('gloamwing');
    light(w, e);
    e.hp = Math.round(e.maxHp * 0.7);
    e.phase = 0xff;
    const hs = untilMarked(w, e);
    for (const o of lit(w)) w.damage(o, p, o.hp + 1, 'melee', false, 'hit');
    const hp = e.hp;
    e.dmgMul = 0;
    w.run(hs[0].until - w.t + 0.1);
    expect(e.hp - hp, 'no more than it regenerates anyway').toBeLessThan(e.maxHp * GLOAM.heal * 0.5);
    expect(w.logs.some((l) => l.text.includes('no light left for it'))).toBe(true);
  });
});

describe('the Pale Seer’s mirror images', () => {
  const images = (w: World) => w.list.filter((o) => o.image != null && !o.dead);
  const split = (w: World, e: Entity) => {
    e.hp = Math.floor(e.maxHp * (MIRROR.at[0] - 0.01));
    w.tick(0.05);
    expect(images(w)).toHaveLength(2);
    expect(e.cast?.ab).toBe('seer_prophecy');
    expect(w.hazards.filter((h) => h.rule === 'mirror')).toHaveLength(3);
  };

  it('at 66% she hides among two images; left alone, her prophecy freezes everyone', () => {
    const { w, p, e } = fight('pale_seer');
    split(w, e);
    expect(p.target).toBeNull();
    for (const im of images(w)) {
      expect(im.name).toBe(e.name);
      expect(im.cast).toBeNull();
      expect(im.stealthed, 'an image is in plain sight, like her').toBeFalsy();
    }
    const hp = p.hp;
    w.run(ABILITIES_CAST + 0.2);
    expect(hp - p.hp).toBeGreaterThanOrEqual(p.maxHp * MIRROR.dmg * 0.9);
    expect(images(w)).toHaveLength(0);
  });

  it('an image shatters at one blow and changes nothing; a blow on the real one breaks it off', () => {
    const { w, p, e } = fight('pale_seer');
    split(w, e);
    const [im] = images(w);
    w.damage(im, p, 1, 'melee', false, 'hit');
    expect(im.dead).toBe(true);
    expect(e.cast?.ab).toBe('seer_prophecy');
    w.damage(e, p, 1, 'melee', false, 'hit');
    expect(e.cast).toBeNull();
    expect(w.hazards.filter((h) => h.rule === 'mirror')).toHaveLength(0);
    const hp = p.hp;
    e.dmgMul = 0;
    w.run(ABILITIES_CAST);
    expect(p.hp).toBeGreaterThanOrEqual(hp);
    expect(images(w)).toHaveLength(0);
  });

  it('companions find the real one and break it off', () => {
    const { w, e } = fight('pale_seer', ['caster', 'archer']);
    split(w, e);
    w.run(ABILITIES_CAST - 0.5);
    expect(e.cast).toBeNull();
    expect(w.logs.some((l) => l.text.includes('Frozen Prophecy is broken off'))).toBe(true);
  });

  it('and again at 33%', () => {
    const { w, e } = fight('pale_seer');
    split(w, e);
    w.run(ABILITIES_CAST + 1);
    e.hp = Math.floor(e.maxHp * (MIRROR.at[1] - 0.01));
    for (let i = 0; i < 20 * 4 && !images(w).length; i++) w.tick(0.05); // (once she finishes any bolt)
    expect(images(w)).toHaveLength(2);
  });
});

const ABILITIES_CAST = 5;
