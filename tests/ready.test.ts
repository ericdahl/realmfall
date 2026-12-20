import { describe, it, expect } from 'vitest';
import { World, angleTo } from '../src/game/world';
import { ABILITIES, MOB_BY_ID, type ClassId } from '../src/game/data';
import { DUNGEONS, walkable } from '../src/game/dungeon';
import { autoSpec, BUILDS } from '../src/game/specs';
import { angleCue, angleText, blockHint, hotbarProbe, slotBlock } from '../src/game/ready';
import type { Entity } from '../src/game/types';

/** A level-15 hero of `cls` on open ground in Valmora, who knows `ab`, and a wolf that won't come for them. */
function setup(cls: ClassId, ab: string, realm: 0 | 1 | 2 = 0) {
  const w = new World(11, { headless: true, populate: false });
  const ch = World.newChar('Ready', realm, cls, 11);
  ch.level = 15;
  ch.specs = autoSpec(cls, 15, BUILDS[cls][0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  if (!p.abilities.includes(ab)) p.abilities.push(ab);
  p.power = p.maxPower; p.endu = 100;
  const foe = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 15, p.x + 10, p.z));
  foe.ai.mode = 'idle';
  p.target = foe.id;
  p.facing = 0;
  return { w, p, foe };
}

/** Puts `foe` so the gap between the two, edge to edge, is `gap` metres along x. */
function at(p: Entity, foe: Entity, gap: number) {
  foe.x = p.x + gap + p.radius + foe.radius;
  foe.z = p.z;
}

describe('why a hotbar slot cannot fire', () => {
  it('a spell just inside and just outside its range', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    const range = ABILITIES.fire_bolt.range!;
    at(p, foe, range + 0.35);
    expect(slotBlock(w, p, 'fire_bolt')).toBeNull();
    at(p, foe, range + 0.45);
    const block = slotBlock(w, p, 'fire_bolt')!;
    expect(block.kind).toBe('range');
    expect(block.text).toBe(w.canUse(p, 'fire_bolt', foe));
    expect(blockHint(w, p, 'fire_bolt', block)).toBe(`Move closer: 35 m away, range ${range} m.`);
  });

  it('a bow draw just inside and just outside its range', () => {
    const { w, p, foe } = setup('yeoman', 'aimed_shot');
    const range = ABILITIES.aimed_shot.range!;
    at(p, foe, range + 0.3);
    expect(slotBlock(w, p, 'aimed_shot')).toBeNull();
    at(p, foe, range + 0.5);
    expect(slotBlock(w, p, 'aimed_shot')?.kind).toBe('range');
  });

  it('a wall between hero and target in a dungeon', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    // two rooms of the first dungeon whose middles are within range but out of each other's sight
    const d = DUNGEONS[0];
    const mids = d.rects.map((r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })).filter((c) => walkable(d, c.x, c.z));
    const pair = mids.flatMap((a) => mids.map((b) => [a, b] as const)).find(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) < 25 && !w.los(a, b));
    expect(pair).toBeTruthy();
    Object.assign(p, pair![0]);
    Object.assign(foe, pair![1]);
    const block = slotBlock(w, p, 'fire_bolt')!;
    expect(block.kind).toBe('sight');
    expect(block.text).toBe('Your target is not in view!');
    expect(blockHint(w, p, 'fire_bolt', block)).toBe('Move until you can see it.');
  });

  it('a rear style either side of its two-radian threshold', () => {
    const { w, p, foe } = setup('cutthroat', 'ambush');
    p.stealthed = true;
    at(p, foe, 0.5);
    // the wolf looks along +x, away from the hero, by `off` radians short of straight away
    const look = (off: number) => { foe.facing = angleTo(foe, p) + Math.PI - off; };
    look(Math.PI - 1.95);
    expect(slotBlock(w, p, 'ambush')).toMatchObject({ kind: 'position', text: 'You must be behind your target!' });
    look(Math.PI - 2.05);
    expect(slotBlock(w, p, 'ambush')).toBeNull();
    // out of hiding it isn't the angle that stops it
    p.stealthed = false;
    expect(slotBlock(w, p, 'ambush')?.kind).toBe('stealth');
  });

  it('a side style against a target looking at someone else', () => {
    const { w, p, foe } = setup('cutthroat', 'flank_cut');
    at(p, foe, 0.5);
    foe.facing = angleTo(foe, p);
    foe.target = p.id;
    expect(slotBlock(w, p, 'flank_cut')?.kind).toBe('position');
    foe.target = 9999;
    expect(slotBlock(w, p, 'flank_cut')).toBeNull();
  });

  it('not enough power, and the hint for endurance', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    at(p, foe, 5);
    p.power = 0;
    const block = slotBlock(w, p, 'fire_bolt')!;
    expect(block).toMatchObject({ kind: 'resource', text: 'You don’t have enough power!' });
    expect(blockHint(w, p, 'fire_bolt', block)).toBe('Wait for your power to come back.');
    const bow = setup('yeoman', 'aimed_shot');
    at(bow.p, bow.foe, 5);
    bow.p.endu = 0;
    const tired = slotBlock(bow.w, bow.p, 'aimed_shot')!;
    expect(tired.kind).toBe('resource');
    expect(blockHint(bow.w, bow.p, 'aimed_shot', tired)).toBe('Wait for your endurance to come back.');
  });

  it('a spell pressed during a cast waits behind it, as the press does', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    at(p, foe, 5);
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    expect(p.cast?.ab).toBe('fire_bolt');
    p.cds.fire_bolt = 0;
    expect(slotBlock(w, p, 'fire_bolt')).toBeNull();
    expect(w.useAbility(p, 'fire_bolt')).toBeNull();
    expect(p.queuedCast).toBe('fire_bolt');
  });

  it('a hidden target gives nothing away, however far it is', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    foe.stealthed = true;
    at(p, foe, 60);
    const block = slotBlock(w, p, 'fire_bolt')!;
    expect(block.kind).toBe('hidden');
    expect(blockHint(w, p, 'fire_bolt', block)).toBe('');
  });

  it('a friendly spell with an enemy selected falls back on the caster', () => {
    const { w, p, foe } = setup('cleric', 'mend');
    at(p, foe, 60);
    expect(ABILITIES.mend.target).toBe('ally');
    expect(slotBlock(w, p, 'mend')).toBeNull();
    // a friend out of reach is a reason, though
    const friend = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 15, p.x, p.z + 40));
    friend.realm = p.realm; friend.kind = 'guard';
    expect(w.friendly(p, friend)).toBe(true);
    p.target = friend.id;
    expect(slotBlock(w, p, 'mend')?.kind).toBe('range');
    expect(blockHint(w, p, 'mend', slotBlock(w, p, 'mend')!)).toBe('Move closer: 40 m away, range 30 m.');
  });

  it('changes nothing in the world, and agrees with what pressing says', () => {
    const { w, p, foe } = setup('wizard', 'fire_bolt');
    at(p, foe, 50);
    p.power = 1;
    const before = { logs: w.logs.length, events: w.events.length, rng: w.rng.next.toString(), p: JSON.stringify({ ...p, threat: [], dmgBy: [] }) };
    const probe = hotbarProbe(w, p);
    for (const id of p.abilities) slotBlock(w, p, id, probe);
    expect({ logs: w.logs.length, events: w.events.length, rng: w.rng.next.toString(), p: JSON.stringify({ ...p, threat: [], dmgBy: [] }) }).toEqual(before);
    const block = slotBlock(w, p, 'fire_bolt')!;
    expect(block.text).toBe(w.useAbility(p, 'fire_bolt'));
  });
});

describe('the chevron on a positional style', () => {
  /** The slot's chevron and its words for `ab`, as the hotbar works them out. */
  const cueOf = (w: World, p: Entity, ab: string) => {
    const cue = angleCue(ab, slotBlock(w, p, ab));
    return cue && { cue, text: angleText(w, p, ab, cue) };
  };
  /** Turns `foe` so the hero is `off` radians round from straight in front of it. */
  const round = (p: Entity, foe: Entity, off: number) => { foe.facing = angleTo(foe, p) - off; };

  it('Ambush shows it either side of two radians, and only from hiding', () => {
    const { w, p, foe } = setup('cutthroat', 'ambush');
    p.stealthed = true;
    at(p, foe, 0.5);
    round(p, foe, 1.98);
    expect(cueOf(w, p, 'ambush')).toBeNull();
    round(p, foe, 2.02);
    expect(cueOf(w, p, 'ambush')).toEqual({ cue: 'behind', text: 'In position: you are behind your target.' });
    p.stealthed = false;
    expect(cueOf(w, p, 'ambush')).toBeNull();
    expect(slotBlock(w, p, 'ambush')?.kind).toBe('stealth');
  });

  it('Flank Cut shows it either side of sixty degrees while the target faces the hero', () => {
    const { w, p, foe } = setup('cutthroat', 'flank_cut');
    at(p, foe, 0.5);
    foe.target = p.id;
    round(p, foe, Math.PI / 3 - 0.02);
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
    expect(slotBlock(w, p, 'flank_cut')?.kind).toBe('position');
    round(p, foe, Math.PI / 3 + 0.02);
    expect(cueOf(w, p, 'flank_cut')).toEqual({ cue: 'flank', text: 'In position: you are at your target’s side or back.' });
    round(p, foe, -(Math.PI / 3 + 0.02));
    expect(cueOf(w, p, 'flank_cut')?.cue).toBe('flank');
  });

  it('Flank Cut shows it from the front on a target fighting a companion, and says why', () => {
    const { w, p, foe } = setup('cutthroat', 'flank_cut');
    w.char!.copper = 1e9;
    expect(w.hire('tank')).toBeNull();
    const mate = w.companions().at(-1)!;
    at(p, foe, 0.5);
    round(p, foe, 0);
    foe.target = mate.id;
    expect(cueOf(w, p, 'flank_cut')).toEqual({ cue: 'flank', text: 'In position: your target is fighting someone else.' });
    foe.target = p.id;
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
  });

  it('shows only when everything else holds too: reach, endurance, a living target in sight', () => {
    const { w, p, foe } = setup('cutthroat', 'flank_cut');
    at(p, foe, 0.5);
    foe.target = 9999;
    expect(cueOf(w, p, 'flank_cut')?.cue).toBe('flank');
    at(p, foe, 8);
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
    expect(slotBlock(w, p, 'flank_cut')?.kind).toBe('range');
    at(p, foe, 0.5);
    p.endu = 1;
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
    expect(slotBlock(w, p, 'flank_cut')?.kind).toBe('resource');
    p.endu = 100;
    foe.stealthed = true;
    foe.x += 30;
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
    foe.stealthed = false;
    at(p, foe, 0.5);
    foe.dead = true;
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
    foe.dead = false;
    p.target = null;
    expect(cueOf(w, p, 'flank_cut')).toBeNull();
  });

  it('follows a walk round the target, and leaves every other ability alone', () => {
    const { w, p, foe } = setup('cutthroat', 'ambush');
    p.stealthed = true;
    p.abilities.push('flank_cut');
    foe.target = p.id;
    foe.facing = 0;
    const reach = p.radius + foe.radius + 0.5;
    const seen: string[] = [];
    for (let k = 0; k < 24; k++) {
      const a = ((k + 0.5) / 24) * Math.PI * 2;
      p.x = foe.x + Math.cos(a) * reach;
      p.z = foe.z + Math.sin(a) * reach;
      const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      const ambush = cueOf(w, p, 'ambush'), flank = cueOf(w, p, 'flank_cut');
      expect(!!ambush, `ambush at ${k}`).toBe(off >= 2);
      expect(!!flank, `flank at ${k}`).toBe(off >= Math.PI / 3);
      seen.push(`${ambush ? 'B' : '.'}${flank ? 'F' : '.'}`);
    }
    expect(seen.join(' ')).toContain('BF');
    expect(seen.join(' ')).toContain('.F');
    expect(seen.join(' ')).toContain('..');
    for (const ab of ['slash', 'fire_bolt', 'stealth']) expect(angleCue(ab, null)).toBeNull();
  });
});
