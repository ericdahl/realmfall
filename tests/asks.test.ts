import { describe, expect, it } from 'vitest';
import { ASK_WAIT, askPlan, breakable } from '../src/game/asks';
import { CLASSES, MOB_BY_ID, type Role } from '../src/game/data';
import { DUNGEONS, los as dungeonLos, walkable } from '../src/game/dungeon';
import { BUILDS, autoSpec } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World, dist } from '../src/game/world';

/** A level 20 Valmora hero out on open ground with the companions named, nobody else about. */
const company = (roles: Role[] = ['healer', 'tank']) => {
  const w = new World(70, { populate: false, headless: true });
  const ch = World.newChar('Bot', 0, 'warden', 70);
  ch.level = 20;
  ch.specs = autoSpec('warden', 20, BUILDS.warden[0]);
  ch.copper = 1e7;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  for (const role of roles) expect(w.hire(role)).toBeNull();
  const cs = w.companions().slice().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  w.run(0.5);
  return { w, p, cs };
};

/** Everything `who` goes on to use, in order. */
const watch = (w: World, who: Entity) => {
  const used: { ab: string; on: number | null }[] = [];
  const use = w.useAbility.bind(w);
  w.useAbility = (e, ab, target) => {
    const why = use(e, ab, target);
    if (e === who && why === null) used.push({ ab, on: target ?? null });
    return why;
  };
  return used;
};

const hurt = (e: Entity, share: number) => { e.hp = Math.max(1, Math.floor(e.maxHp * share)); };
const said = (w: World, text: string) => w.logs.some((l) => l.text.includes(text));
const lines = (w: World, from: number) => w.logs.slice(from).map((l) => l.text);

/** A wolf beside the hero, partway into a long spell at them. */
const caster = (w: World, p: Entity, dx = 4) => {
  const m = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + dx, p.z));
  m.maxHp = m.hp = 5000;
  m.cast = { ab: 'sting', start: w.t, end: w.t + 6, target: p.id, focus: false };
  m.target = p.id;
  return m;
};

describe('asking the company for help', () => {
  it('a heal for the hero: the healer says so, casts it from their own skills, and says when it lands', () => {
    const { w, p, cs: [healer] } = company();
    const used = watch(w, healer);
    hurt(p, 0.6);
    const power = healer.power;
    const plan = w.ask('heal');
    expect(plan.helper).toBe(healer);
    expect(plan.target).toBe(p);
    expect(said(w, `${healer.name} will heal you with`)).toBe(true);
    expect(w.asks).toHaveLength(1);
    for (let i = 0; i < 20 * 5 && w.asks.length; i++) w.tick(0.05);
    expect(w.asks).toHaveLength(0);
    // (a heal for everyone near is cast round the healer)
    expect(used[0]?.on).toBe(used[0]?.ab === 'sanctuary' ? healer.id : p.id);
    expect(['sanctuary', 'mend', 'renew']).toContain(used[0]?.ab);
    expect(w.askNews.heal?.state).toBe('done');
    // the heal's own line says it, and no second line repeats it
    expect(w.askNews.heal?.text).toMatch(new RegExp(`^${healer.name} heals you with`));
    expect(said(w, `${healer.name} heals you for`)).toBe(true);
    expect(said(w, `${healer.name} heals you with`)).toBe(false);
    // it cost what it always costs
    expect(healer.power).toBeLessThan(power);
  });

  it('heals the friend selected when hurt, and says who before asking', () => {
    const { w, p, cs: [healer, tank] } = company();
    hurt(tank, 0.3);
    p.target = tank.id;
    const plan = askPlan(w, 'heal');
    expect(plan.target).toBe(tank);
    expect(plan.helper).toBe(healer);
    // a tank at 30% is in danger: the bigger heal, unless one for everyone near is ready and reaches
    expect(['sanctuary', 'greater_mend']).toContain(plan.ab);
    // nobody hurt: nothing to ask, and the reason why
    tank.hp = tank.maxHp;
    p.hp = p.maxHp;
    const none = askPlan(w, 'heal');
    expect(none.helper).toBeUndefined();
    expect(none.why).toBe(`${tank.name} and you are unhurt.`);
    p.target = null;
    expect(askPlan(w, 'heal').why).toBe('You are unhurt.');
  });

  it('two healers: the one with free hands answers, and a heal already under way is never broken', () => {
    const { w, p, cs: [a, b] } = company(['healer', 'healer']);
    hurt(p, 0.6);
    // the first is partway into a heal for the second
    expect(w.useAbility(a, 'mend', b.id)).toBeNull();
    const plan = w.ask('heal');
    expect(plan.helper).toBe(b);
    w.tick(0.05);
    expect(a.cast?.ab).toBe('mend');
    expect(a.cast?.target).toBe(b.id);
  });

  it('a heal already under way for the one asked for is the answer: no “busy”, and it is done when that heal lands', () => {
    const { w, p, cs: [healer] } = company();
    hurt(p, 0.45);
    // the healer has just begun a Mend on the hero, longer than a request waits
    healer.cds = {};
    expect(w.useAbility(healer, 'mend', p.id)).toBeNull();
    expect(healer.cast!.end - w.t).toBeGreaterThan(ASK_WAIT);
    const start = healer.cast!.start;
    const from = w.logs.length;
    const plan = w.ask('heal');
    expect(plan.helper).toBe(healer);
    expect(plan.ab).toBe('mend');
    expect(lines(w, from)).toContain(`${healer.name} is already healing you with Mend.`);
    expect(lines(w, from).some((l) => l.includes('busy'))).toBe(false);
    expect(w.askNews.heal?.state).toBe('asked');
    for (let i = 0; i < 20 * 4 && w.asks.length; i++) w.tick(0.05);
    expect(w.asks).toHaveLength(0);
    expect(w.askNews.heal?.state).toBe('done');
    // the same Mend, never broken off and begun again
    expect(healer.cast?.start === start).toBe(false);
    expect(said(w, 'was broken off')).toBe(false);
  });

  it('an attack is broken off to answer, but never a heal or a spell that holds someone', () => {
    const { w, p, cs: [healer] } = company();
    const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, healer.x + 10, healer.z));
    w.tick(0.05);
    healer.cds = {};
    expect(w.useAbility(healer, 'smite', wolf.id)).toBeNull();
    expect(breakable(w, healer)).toBe(true);
    hurt(p, 0.6);
    const used = watch(w, healer);
    expect(w.ask('heal').helper).toBe(healer);
    w.tick(0.05);
    expect(healer.cast?.ab === 'smite').toBe(false);
    expect(used[0]?.ab).not.toBe('smite');
    // a hold is a commitment, as a heal is
    healer.cast = { ab: 'stillness', start: w.t, end: w.t + 2, target: wolf.id, focus: false };
    expect(breakable(w, healer)).toBe(false);
    healer.cast = { ab: 'mend', start: w.t, end: w.t + 2, target: p.id, focus: false };
    expect(breakable(w, healer)).toBe(false);
  });

  it('a fallen healer can’t answer, and the hero hears it', () => {
    const { w, p, cs: [healer] } = company();
    w.kill(healer, healer);
    hurt(p, 0.5);
    const from = w.logs.length;
    expect(w.ask('heal').helper).toBeUndefined();
    expect(lines(w, from)).toContain(`${healer.name} is down.`);
    expect(w.askNews.heal?.state).toBe('none');
    expect(w.asks).toHaveLength(0);
  });

  it('a hero out of the healer’s sight is out of reach of a heal, and the reason names it', () => {
    const { w, p, cs: [healer, tank] } = company();
    const d = DUNGEONS[0];
    expect(w.enterDungeon(d.id)).toBeNull();
    healer.x = d.ox + 45; healer.z = d.oz;
    tank.x = d.ox + 43; tank.z = d.oz;
    let hidden: { x: number; z: number } | null = null;
    // beyond Sanctuary's 15 m, which heals everyone near whether seen or not
    for (let r = 17; r < 28 && !hidden; r++) for (let i = 0; i < 32 && !hidden; i++) {
      const x = healer.x + Math.cos(i * 0.196) * r, z = healer.z + Math.sin(i * 0.196) * r;
      if (walkable(d, x, z) && !dungeonLos(d, healer.x, healer.z, x, z)) hidden = { x, z };
    }
    expect(hidden).not.toBeNull();
    p.x = hidden!.x; p.z = hidden!.z;
    expect(w.los(healer, p)).toBe(false);
    hurt(p, 0.5);
    const plan = askPlan(w, 'heal');
    expect(plan.helper).toBeUndefined();
    expect(plan.why).toBe(`${healer.name} can’t see you.`);
  });

  it('an interrupt: the tank bashes the caster the hero has selected, and breaks the cast', () => {
    const { w, p, cs: [, tank] } = company();
    const m = caster(w, p);
    tank.x = m.x + 1.5; tank.z = m.z;
    p.target = m.id;
    const plan = w.ask('interrupt');
    expect(plan.helper).toBe(tank);
    expect(plan.ab).toBe('shield_bash');
    for (let i = 0; i < 20 && w.asks.length; i++) w.tick(0.05);
    expect(m.cast).toBeNull();
    expect(w.askNews.interrupt?.state).toBe('done');
    expect(said(w, `${tank.name} interrupts the grey wolf with Shield Bash.`)).toBe(true);
    // the bash is on its cooldown, as ever: asked again, the reason is that
    const m2 = caster(w, p, 3);
    p.target = m2.id;
    const again = askPlan(w, 'interrupt');
    expect(again.helper === tank).toBe(false);
    expect(w.has(m2, 'stun')).toBe(false);
  });

  it('with no caster selected, the nearest casting enemy in sight is the one', () => {
    const { w, p } = company();
    expect(askPlan(w, 'interrupt').why).toBe('No enemy in sight is casting.');
    const far = caster(w, p, 20), near = caster(w, p, 6);
    w.tick(0.05);
    expect(askPlan(w, 'interrupt').target).toBe(near);
    expect(dist(p, far)).toBeGreaterThan(dist(p, near));
  });

  it('a cast that ends before the helper can act makes the request lapse, with a word why', () => {
    const { w, p, cs: [, tank] } = company();
    const m = caster(w, p);
    tank.x = m.x + 1.5; tank.z = m.z;
    p.target = m.id;
    expect(w.ask('interrupt').helper).toBe(tank);
    // the wolf breaks off on its own before the tank's turn comes
    m.cast = null;
    w.tick(0.05);
    expect(w.asks).toHaveLength(0);
    expect(w.askNews.interrupt?.state).toBe('failed');
    expect(said(w, 'Too late: the grey wolf has stopped casting.')).toBe(true);
    // and a new cast by the same wolf isn't taken for the old one
    expect(w.ask('interrupt').helper).toBeUndefined();
  });

  it('a dismissed companion’s request goes with them', () => {
    const { w, p, cs: [healer] } = company();
    hurt(p, 0.6);
    healer.cast = null;
    expect(w.ask('heal').helper).toBe(healer);
    // dismissed in the same moment, before they could start
    expect(w.dismiss(healer.slot!)).toBeNull();
    w.tick(0.05);
    expect(w.asks).toHaveLength(0);
    expect(said(w, `${healer.name} has left your company.`)).toBe(true);
  });

  it('asking again while waiting changes nothing, and a stunned helper lets it lapse after two seconds', () => {
    const { w, p, cs: [healer] } = company();
    hurt(p, 0.6);
    expect(w.ask('heal').helper).toBe(healer);
    // held where they stand: they can't start on it
    w.addEffect(healer, w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, healer.x + 2, healer.z)), { type: 'stun', dur: 5 });
    const from = w.logs.length;
    w.ask('heal');
    w.ask('heal');
    expect(w.asks).toHaveLength(1);
    expect(lines(w, from).filter((t) => t === `${healer.name} is already on it.`)).toHaveLength(2);
    w.run(ASK_WAIT - 0.2);
    expect(w.asks).toHaveLength(1);
    w.run(0.4);
    expect(w.asks).toHaveLength(0);
    expect(w.askNews.heal?.state).toBe('failed');
    expect(w.askNews.heal?.text).toMatch(new RegExp(`^${healer.name} couldn’t answer in time`));
  });

  it('protection: a ward from the healer, or the tank draws off what is hitting the one asked for', () => {
    const { w, p, cs: [healer, tank] } = company();
    const plan = askPlan(w, 'protect');
    expect(plan.target).toBe(p);
    expect(plan.helper).toBe(healer);
    expect(plan.ab).toBe('shield_of_faith');
    w.ask('protect');
    for (let i = 0; i < 20 && w.asks.length; i++) w.tick(0.05);
    expect(p.effects.some((f) => f.type === 'absorb' && f.name === 'Shield of Faith')).toBe(true);
    // asked again, the ward is already there
    expect(askPlan(w, 'protect').why).toBe('You already have Shield of Faith.');
    expect(w.askNews.protect?.state).toBe('done');
    // the ward is spent on its cooldown; a wolf on the hero, and the tank close by, draw it off
    const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 18, p.x + 2, p.z));
    wolf.target = p.id;
    tank.x = p.x + 3; tank.z = p.z + 1;
    w.tick(0.05);
    wolf.target = p.id;
    const next = askPlan(w, 'protect');
    expect(next.helper).toBe(tank);
    expect(next.ab).toBe('taunt');
    w.ask('protect');
    for (let i = 0; i < 20 && w.asks.length; i++) w.tick(0.05);
    expect(wolf.effects.some((f) => f.type === 'taunt' && f.src === tank.id)).toBe(true);
  });

  it('answering keeps to Regroup: the company stays regrouping', () => {
    const { w, p, cs: [healer] } = company();
    w.setRegroup(true);
    hurt(p, 0.6);
    expect(w.ask('heal').helper).toBe(healer);
    for (let i = 0; i < 20 * 4 && w.asks.length; i++) w.tick(0.05);
    expect(w.askNews.heal?.state).toBe('done');
    expect(w.regrouping).toBe(true);
  });

  it('the same seed and the same requests play out the same', () => {
    const play = () => {
      const { w, p } = company();
      hurt(p, 0.5);
      w.ask('heal');
      w.run(4);
      return w.logs.map((l) => l.text).join('\n');
    };
    expect(play()).toBe(play());
  });

  it('orders give no one a skill they lack', () => {
    const { w, p, cs: [archer] } = company(['archer']);
    expect(CLASSES[archer.cls!].arch).toBe('archer');
    hurt(p, 0.5);
    // a level 20 yeoman knows Field Dressing, but only for themselves within its short reach
    const plan = askPlan(w, 'interrupt');
    expect(plan.helper).toBeUndefined();
    caster(w, p);
    w.tick(0.05);
    expect(askPlan(w, 'interrupt').why).toBe('No one in your company can interrupt.');
  });
});
