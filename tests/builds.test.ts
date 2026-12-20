import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/game/data';
import { MAX_BUILDS, cleanBuildName, cleanBuilds, planBuild } from '../src/game/builds';
import { respecCost } from '../src/game/specs';
import { World } from '../src/game/world';
import { migrateChar } from '../src/ui/save';
import type { CharSave } from '../src/game/types';

/** A level-20 warden in town with lines Blades 15, Shields 10, Defence 1 and money to spare. */
function setup(level = 20) {
  const w = new World(7, { populate: false, headless: true });
  const ch = World.newChar('Builder', CLASSES.warden.realm, 'warden', 7);
  ch.level = level;
  ch.copper = 1_000_000;
  ch.specs = { blades: 15, shields: 10, defence: 1 };
  const p = w.spawnPlayer(ch);
  p.lastCombat = -99;
  return { w, ch, p };
}

/** Everything a failed switch must leave as it was. */
const state = (w: World, ch: CharSave) => JSON.stringify({ copper: ch.copper, specs: ch.specs, hotbar: ch.hotbar, free: ch.freeRespec, known: w.player!.abilities });

describe('saved builds', () => {
  it('switches only the bar for free when the lines are the same', () => {
    const { w, ch } = setup();
    const bar = [...ch.hotbar];
    expect(w.saveBuild(0, 'Solo')).toBeNull();
    ch.hotbar = [...bar].reverse();
    ch.freeRespec = true;
    const plan = w.buildPlan(0)!;
    expect(plan).toMatchObject({ refusal: null, respec: false, cost: 0, usesFree: false, learn: [], forget: [] });
    expect(w.switchBuild(0)).toBeNull();
    expect(ch.hotbar).toEqual(bar);
    expect(ch.copper).toBe(1_000_000);
    // the free respec is kept for a change of lines
    expect(ch.freeRespec).toBe(true);
  });

  it('charges a change of lines as a respec, exactly once, and puts up its abilities and bar', () => {
    const { w, ch, p } = setup();
    expect(w.saveBuild(0, 'Blades')).toBeNull();
    const bladesBar = [...ch.hotbar];
    // a second build: Defence up, Blades down
    expect(w.respec()).toBeNull();
    const afterRespec = ch.copper;
    expect(w.train('defence')).toBeNull();
    for (let i = 0; i < 10; i++) w.train('defence');
    expect(w.saveBuild(1, 'Defence')).toBeNull();
    const plan = w.buildPlan(0)!;
    expect(plan.respec).toBe(true);
    expect(plan.cost).toBe(respecCost(20));
    expect(plan.changes.map((c) => c.line)).toEqual(['Blades', 'Shields', 'Defence']);
    expect(plan.forget.length + plan.learn.length).toBeGreaterThan(0);
    expect(w.switchBuild(0)).toBeNull();
    expect(ch.copper).toBe(afterRespec - respecCost(20));
    expect(ch.specs).toEqual({ blades: 15, shields: 10, defence: 1 });
    expect(ch.hotbar).toEqual(bladesBar);
    expect(p.abilities).toEqual(expect.arrayContaining(plan.learn));
    for (const a of plan.forget) expect(p.abilities).not.toContain(a);
    // and back again, for the fee again
    expect(w.switchBuild(1)).toBeNull();
    expect(ch.copper).toBe(afterRespec - 2 * respecCost(20));
    expect(ch.specs.defence).toBe(12);
  });

  it('uses the free respec for one change of lines, then the fee', () => {
    const { w, ch } = setup();
    w.saveBuild(0, 'A');
    ch.specs = { blades: 1, shields: 1, defence: 15 };
    w.saveBuild(1, 'B');
    ch.freeRespec = true;
    const before = ch.copper;
    const plan = w.buildPlan(0)!;
    expect(plan).toMatchObject({ respec: true, usesFree: true, cost: 0 });
    expect(w.switchBuild(0)).toBeNull();
    expect(ch.copper).toBe(before);
    expect(ch.freeRespec).toBe(false);
    expect(w.buildPlan(1)).toMatchObject({ usesFree: false, cost: respecCost(20) });
    expect(w.switchBuild(1)).toBeNull();
    expect(ch.copper).toBe(before - respecCost(20));
  });

  it('changes nothing at all when the hero cannot pay', () => {
    const { w, ch } = setup();
    w.saveBuild(0, 'A');
    ch.specs = { blades: 1, shields: 1, defence: 15 };
    w.saveBuild(1, 'B');
    ch.copper = respecCost(20) - 1;
    ch.hotbar[0] = null;
    const was = state(w, ch);
    expect(w.switchBuild(0)).toMatch(/respec, which costs .* You have/);
    expect(state(w, ch)).toBe(was);
    // the preview still says what it would have done
    expect(w.buildPlan(0)).toMatchObject({ respec: true, cost: respecCost(20) });
  });

  it('turns down a stale build with a reason, and changes nothing', () => {
    const { w, ch } = setup();
    w.saveBuild(0, 'Old');
    const was = state(w, ch);
    ch.builds[0]!.hotbar[3] = 'a_skill_long_gone';
    expect(w.switchBuild(0)).toMatch(/no longer in the game/);
    ch.builds[0]!.hotbar[3] = null;
    ch.builds[0]!.specs.archery = 5;
    expect(w.switchBuild(0)).toMatch(/lines your class no longer has/);
    delete ch.builds[0]!.specs.archery;
    ch.builds[0]!.specs.blades = 2.5;
    expect(w.switchBuild(0)).toMatch(/damaged/);
    ch.builds[0]!.specs.blades = 21;
    expect(w.switchBuild(0)).toMatch(/above your level/);
    expect(state(w, ch)).toBe(was);
    expect(w.switchBuild(2)).toBe('No build is saved there.');
  });

  it('turns down a build that needs more points than the hero has', () => {
    const { w, ch } = setup();
    ch.builds = [{ name: 'Greedy', specs: { blades: 20, shields: 20, defence: 20 }, hotbar: Array(10).fill(null) }];
    const was = state(w, ch);
    expect(w.switchBuild(0)).toMatch(/needs \d+ points; you have \d+/);
    expect(state(w, ch)).toBe(was);
  });

  it('puts an ability on the bar once, and leaves off one the hero would not have', () => {
    const { w, ch, p } = setup();
    const first = ch.hotbar[0]!;
    ch.builds = [{ name: 'Odd', specs: { ...ch.specs }, hotbar: [first, first, 'purge', null, null, null, null, null, null, null] }];
    const plan = w.buildPlan(0)!;
    expect(plan.hotbar.slice(0, 3)).toEqual([first, null, null]);
    expect(plan.dropped).toEqual(['purge']);
    expect(w.switchBuild(0)).toBeNull();
    expect(ch.hotbar.filter((a) => a === first)).toHaveLength(1);
    expect(w.logs.at(-1)!.text).toMatch(/Purge is left off the bar/);
    // nothing was bought for it
    expect(ch.ras).toEqual({});
    expect(p.abilities).not.toContain('purge');
  });

  it('keeps a build saved at a lower level, with the points since left to spend', () => {
    const { w, ch } = setup(12);
    ch.specs = { blades: 10, shields: 4, defence: 1 };
    w.saveBuild(0, 'At twelve');
    ch.specs = { blades: 1, shields: 1, defence: 12 };
    ch.level = 16;
    const plan = w.buildPlan(0)!;
    expect(plan.refusal).toBeNull();
    expect(plan.total).toBeGreaterThan(plan.points);
    expect(w.switchBuild(0)).toBeNull();
    expect(ch.specs).toEqual({ blades: 10, shields: 4, defence: 1 });
  });

  it('keeps a running cooldown through a switch away and back', () => {
    const { w, ch, p } = setup();
    w.saveBuild(0, 'A');
    const ab = ch.hotbar.find((a) => a && p.abilities.includes(a))!;
    p.cds[ab] = w.t + 30;
    ch.specs = { blades: 15, shields: 9, defence: 1 };
    w.saveBuild(1, 'B');
    expect(w.switchBuild(1)).toBeNull();
    expect(w.switchBuild(0)).toBeNull();
    expect(p.cds[ab]).toBe(w.t + 30);
  });

  it('will not switch in a fight or in the middle of a cast', () => {
    const { w, ch, p } = setup();
    w.saveBuild(0, 'A');
    ch.hotbar[0] = null;
    const was = state(w, ch);
    p.lastCombat = w.t;
    expect(w.switchBuild(0)).toBe('Not in the middle of a fight.');
    p.lastCombat = -99;
    p.cast = { ab: ch.builds[0]!.hotbar[0]!, start: w.t, end: w.t + 2 } as typeof p.cast;
    expect(w.switchBuild(0)).toBe('Not while you are casting.');
    expect(state(w, ch)).toBe(was);
  });

  it('keeps three places, and a forgotten build leaves its place empty', () => {
    const { w, ch } = setup();
    expect(w.saveBuild(MAX_BUILDS, 'Fourth')).toMatch(/no such place/);
    expect(w.saveBuild(2, 'Third')).toBeNull();
    expect(ch.builds).toHaveLength(3);
    expect(ch.builds.slice(0, 2)).toEqual([null, null]);
    w.deleteBuild(2);
    expect(ch.builds[2]).toBeNull();
  });

  it('makes a name safe to keep and show', () => {
    expect(cleanBuildName('  Solo   <b>tank</b>\n ', 0)).toBe('Solo btank/b');
    expect(cleanBuildName('', 1)).toBe('Build 2');
    expect(cleanBuildName(42, 2)).toBe('Build 3');
    expect(cleanBuildName('x'.repeat(60), 0)).toHaveLength(24);
  });

  it('reads a damaged list as far as it can', () => {
    const bar = ['slash', null, 7, 'x'];
    expect(cleanBuilds('nope')).toEqual([]);
    expect(cleanBuilds([null, { name: 'A', specs: { blades: 3, shields: 'two' }, hotbar: bar }, { name: 'B', specs: [], hotbar: [] }, { name: 'C', specs: {}, hotbar: [] }])).toEqual([
      null,
      { name: 'A', specs: { blades: 3 }, hotbar: ['slash', null, null, 'x', null, null, null, null, null, null] },
      null,
    ]);
  });

  it('plans from the hero alone, without a world', () => {
    const { ch } = setup();
    ch.builds = [{ name: 'Same', specs: { ...ch.specs }, hotbar: [...ch.hotbar] }];
    expect(planBuild(ch, ch.builds[0]!, { fighting: false, casting: false })).toMatchObject({ refusal: null, respec: false, cost: 0 });
  });

  it('gives an old hero an empty list, and a new one starts with one', () => {
    const { builds: _b, ...rest } = World.newChar('Elder', 0, 'warden', 7);
    const old = { ...rest, version: 17 } as CharSave;
    migrateChar(old);
    expect(old.builds).toEqual([]);
    expect(World.newChar('New', 0, 'warden', 7).builds).toEqual([]);
  });
});
