import { describe, expect, it } from 'vitest';
import { BOSSES, classFor, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { inside, type Hazard } from '../src/game/hazards';
import { GAZE, GRAVES, KNELL, hideFrom } from '../src/game/bossMoves';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

/** A level-20 tank alone on open grass with one Barrowdeep boss pulled onto it, and any companions hired. */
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
  const b = BOSSES[boss];
  const e = w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 4, p.z, undefined, { boss: b });
  e.y = p.y;
  w.add(e);
  e.target = p.id;
  e.threat.set(p.id, 1);
  e.ai.mode = 'combat';
  w.engage(p, e);
  return { w, p, e };
}

function untilMarked(w: World, e: Entity, secs = 30): Hazard[] {
  for (let i = 0; i < 20 * secs && !w.hazards.some((h) => h.boss === e.id); i++) w.tick(0.05);
  const hs = w.hazards.filter((h) => h.boss === e.id);
  expect(hs.length, 'the boss marked the ground').toBeGreaterThan(0);
  return hs;
}

/** Ghouls lying dead beside the boss: they don't get up by themselves, as skeletons do. */
function corpses(w: World, e: Entity, n: number) {
  const out: Entity[] = [];
  for (let k = 0; k < n; k++) {
    const g = w.makeMob(MOB_BY_ID.ghoul, 15, e.x - 3, e.z + (k - (n - 1) / 2) * 3);
    g.y = e.y;
    w.add(g);
    w.damage(g, w.player!, g.hp + 10, 'melee', false, 'hit');
    expect(g.dead).toBe(true);
    out.push(g);
  }
  return out;
}
const risen = (w: World) => w.list.filter((o) => o.mob?.id === 'ghoul' && !o.dead && Math.hypot(o.x - w.player!.x, o.z - w.player!.z) < 40).length;

describe('Sexton Mord rings the bell', () => {
  it('blows do not stop the bell: the dead round him get up', () => {
    const { w, e } = fight('sexton_mord');
    corpses(w, e, 3);
    const hs = untilMarked(w, e);
    expect(e.cast?.ab).toBe('death_knell');
    expect(hs).toHaveLength(3);
    expect(hs.every((h) => h.rule === 'knell')).toBe(true);
    // the tank keeps swinging at him all the while
    w.run(hs[0].until - w.t + 0.2);
    expect(risen(w)).toBe(3);
    expect(w.logs.some((l) => l.text.includes('the dead get up again'))).toBe(true);
    const g = w.list.find((o) => o.mob?.id === 'ghoul' && !o.dead && o.rose)!;
    expect(g.hp).toBe(Math.round(g.maxHp * 0.5));
  });

  it('a stun breaks it off, and the dead stay down', () => {
    const { w, p, e } = fight('sexton_mord');
    corpses(w, e, 3);
    const hs = untilMarked(w, e);
    w.run(1);
    w.addEffect(e, p, { type: 'stun', dur: 2 });
    expect(e.cast).toBeNull();
    expect(w.hazards.filter((h) => h.rule === 'knell')).toHaveLength(0);
    expect(w.logs.some((l) => l.text.includes('Death Knell is broken off'))).toBe(true);
    w.run(hs[0].until - w.t + 1);
    expect(risen(w)).toBe(0);
  });

  it('with no dead about, the chapel’s own dead climb up out of the floor', () => {
    const { w, e } = fight('sexton_mord');
    const hs = untilMarked(w, e);
    expect(hs).toHaveLength(KNELL.floor);
    w.run(hs[0].until - w.t + 0.2);
    expect(w.list.filter((o) => o.mob?.id === 'skeleton' && !o.dead && o.rose)).toHaveLength(KNELL.floor);
  });
});

describe('Lady Ashgrave’s stare', () => {
  const dread = (w: World, who: Entity, from: number) => who.effects.some((f) => f.type === 'stun') || w.logs.slice(from).some((l) => l.text.includes('dread takes you'));

  it('falls on one hero and follows them: standing in her sight, they are struck with dread', () => {
    const { w, p, e } = fight('lady_ashgrave');
    const [h] = untilMarked(w, e);
    expect(e.cast?.ab).toBe('dread_gaze');
    expect(h.rule).toBe('gaze');
    expect(h.who).toBe(p.id);
    const from = w.logs.length;
    // it follows the hero about
    w.moveToward(p, p.x, p.z + 10, 0.5);
    w.tick(0.05);
    expect(inside(h.shape, p)).toBe(true);
    w.run(h.until - w.t + 0.1);
    expect(dread(w, p, from)).toBe(true);
  });

  it('getting out of her sight answers it', () => {
    const { w, p, e } = fight('lady_ashgrave');
    const [h] = untilMarked(w, e);
    const from = w.logs.length;
    p.attacking = false;
    for (let i = 0; i < 20 * 5 && w.t < h.until + 0.1; i++) {
      const to = hideFrom(w, e, p);
      if (to) w.moveToward(p, to.x, to.z, 0.05);
      w.tick(0.05);
    }
    expect(Math.hypot(p.x - e.x, p.z - e.z)).toBeGreaterThan(GAZE.reach);
    expect(dread(w, p, from)).toBe(false);
    expect(w.logs.slice(from).some((l) => l.text.includes('slip out of Lady Ashgrave’s sight'))).toBe(true);
  });

  it('falls on someone other than the one holding her, and a companion runs out of her sight', () => {
    const { w, p, e } = fight('lady_ashgrave', ['caster']);
    const m = w.list.find((o) => o.kind === 'companion')!;
    // (a caster keeps well back, maybe out of her reach: hold this one near until she stares)
    for (let i = 0; i < 20 * 30 && !w.hazards.length; i++) {
      Object.assign(m, { x: p.x - 6, z: p.z });
      e.threat.set(p.id, 1e9); // and the tank holds her
      w.tick(0.05);
    }
    const [h] = untilMarked(w, e);
    expect(h.who, w.get(h.who!)?.name).toBe(m.id);
    w.run(h.until - w.t + 0.1);
    expect(m.effects.some((f) => f.type === 'stun')).toBe(false);
    expect(m.dead).toBe(false);
  });
});

describe('the Barrow King’s graves', () => {
  /** Hurts him to just under the first threshold and returns the graves that heave. */
  const heave = (w: World, e: Entity) => {
    e.hp = Math.floor(e.maxHp * (GRAVES.at[0] - 0.01));
    w.tick(0.05);
    const hs = w.hazards.filter((h) => h.rule === 'grave');
    expect(hs).toHaveLength(GRAVES.n);
    return hs;
  };
  const skeletons = (w: World) => w.list.filter((o) => o.mob?.id === 'skeleton' && !o.dead && Math.hypot(o.x - w.player!.x, o.z - w.player!.z) < 40).length;

  it('at 60% four graves heave round him: left alone, a skeleton climbs out of each', () => {
    const { w, e } = fight('barrow_king');
    const hs = heave(w, e);
    expect(skeletons(w)).toBe(0);
    w.run(hs[0].until - w.t + 0.2);
    expect(skeletons(w)).toBe(GRAVES.n);
  });

  it('standing on a grave holds it shut', () => {
    const { w, p, e } = fight('barrow_king');
    const hs = heave(w, e);
    p.attacking = false;
    const g = hs[0];
    for (let i = 0; i < 20 * GRAVES.warn + 4; i++) {
      w.moveToward(p, g.shape.x, g.shape.z, 0.05);
      w.tick(0.05);
    }
    expect(skeletons(w)).toBe(GRAVES.n - 1);
    expect(w.logs.some((l) => l.text.includes('You stamp the grave shut'))).toBe(true);
  });

  it('companions each go and stand on a grave', () => {
    const { w, e } = fight('barrow_king', ['healer', 'caster', 'archer']);
    const hs = heave(w, e);
    w.run(hs[0].until - w.t + 0.2);
    expect(skeletons(w)).toBe(1);
    expect(w.logs.filter((l) => l.text.includes('holds a grave shut'))).toHaveLength(3);
  });

  it('and again at 30%', () => {
    const { w, e } = fight('barrow_king');
    heave(w, e);
    w.run(6);
    e.hp = Math.floor(e.maxHp * (GRAVES.at[1] - 0.01));
    w.tick(0.05);
    expect(w.hazards.filter((h) => h.rule === 'grave' && h.stage === 'warning')).toHaveLength(GRAVES.n);
  });
});
