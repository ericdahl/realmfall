import { describe, expect, it } from 'vitest';
import { ABILITIES, BOSSES, MOB_BY_ID, classFor } from '../src/game/data';
import type { GameEvent } from '../src/game/types';
import { World } from '../src/game/world';
import { VOICES, VoiceGate, lineFor, nameHash, utterance, voiceLevel, voiceOf, type Line } from '../src/ui/voicePlan';

function setup(seed = 7) {
  const w = new World(seed, { headless: true });
  const p = w.spawnPlayer(World.newChar('Aldric', 0, classFor(0, 'tank'), seed));
  const field = w.list.find((o) => o.mob?.id === 'boar')!;
  Object.assign(p, { x: field.spawn.x, z: field.spawn.z });
  const mob = (id: string, dx = 5, boss?: string) => {
    const e = w.makeMob(MOB_BY_ID[id], 10, p.x + dx, p.z, undefined, boss ? { boss: BOSSES[boss] } : undefined);
    w.add(e);
    return e;
  };
  return { w, p, mob };
}
const always = () => 0, never = () => 1;

describe('whose voice', () => {
  it('gives people a voice by build, the same every time for the same name', () => {
    const { w, p } = setup();
    const v = voiceOf(p)!;
    expect(['man', 'woman']).toContain(v.throat);
    expect(voiceOf(p)).toEqual(v);
    // the same name in another world, the same voice
    const again = setup(9).p;
    expect(voiceOf(again)).toEqual(v);
    // a troll or an ironborn is a brute, a hearthling small
    expect(voiceOf({ ...p, race: 'troll' })!.throat).toBe('brute');
    expect(voiceOf({ ...p, race: 'hearthling' })!.throat).toBe('small');
    // men and women both, in about the share asked for
    const names = Array.from({ length: 400 }, (_, i) => `Soldier ${i}`);
    const women = names.filter((n) => voiceOf({ ...p, name: n, race: undefined })!.throat === 'woman').length;
    expect(women).toBeGreaterThan(400 * 0.3);
    expect(women).toBeLessThan(400 * 0.55);
    expect(w).toBeDefined();
  });

  it('gives monsters their own: wolves snarl, wights moan, spiders shriek, and a gate or a crab says nothing', () => {
    const { w, mob } = setup();
    expect(voiceOf(mob('grey_wolf'))!.throat).toBe('wolf');
    expect(voiceOf(mob('wight'))!.throat).toBe('undead');
    expect(voiceOf(mob('spider'))!.throat).toBe('shriek');
    expect(voiceOf(mob('treant'))!.throat).toBe('wood');
    expect(voiceOf(mob('ogre'))!.throat).toBe('brute');
    expect(voiceOf(mob('frost_giant'))!.throat).toBe('giant');
    expect(voiceOf(mob('shore_crab'))).toBeNull();
    expect(voiceOf(w.get(w.keeps[0].doorId)!)).toBeNull();
    // a boss of a kind is deeper than the rank and file
    const boss = mob('fallen', 7, 'barrow_king');
    expect(boss.rank).toBe('boss');
    expect(voiceOf(boss)!.throat).toBe('undead');
    expect(voiceOf(boss)!.f0).toBeLessThan(105 * 0.76);
    expect(voiceOf(mob('fallen', 6))!.f0).toBeGreaterThanOrEqual(70);
  });

  it('sounds each utterance in its own shape: a cry rises and holds, a death falls away, a grunt is short', () => {
    const v = { throat: 'man' as const, f0: 110 };
    const cry = utterance(v, 'cry'), death = utterance(v, 'death'), grunt = utterance(v, 'grunt');
    expect(Math.max(...cry.pitch.map(([, f]) => f))).toBeGreaterThan(1.2);
    expect(death.pitch[death.pitch.length - 1][1]).toBeLessThan(death.pitch[0][1]);
    expect(grunt.dur).toBeLessThan(0.3);
    expect(utterance({ throat: 'wolf', f0: 200 }, 'roar').growl).toBeDefined();
    expect(utterance({ throat: 'shriek', f0: 900 }, 'pain').shriek).toBe(true);
    for (const u of ['cry', 'call', 'retreat', 'grunt', 'pain', 'death', 'roar'] as const) {
      const s = utterance(v, u);
      expect(s.dur).toBeLessThan(1.5);
      for (const [t] of [...s.pitch, ...s.vowels]) { expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThanOrEqual(1); }
    }
  });
});

describe('who speaks', () => {
  it('cries out on a charge, a rally and a retreat, and roars on a boss’s words and rage', () => {
    const { w, mob } = setup();
    const s = w.makeCombatant('soldier', classFor(0, 'archer'), 0, 20, 0, 0, 'Bryn');
    w.add(s);
    const ev = (kind: 'charge' | 'rally' | 'retreat' | 'say' | 'enrage', id: number): GameEvent => ({ type: 'shout', id, kind });
    expect(lineFor(ev('charge', s.id), w)).toMatchObject({ id: s.id, utter: 'cry', reach: VOICES.reach.cry });
    expect(lineFor(ev('rally', s.id), w)?.utter).toBe('cry');
    expect(lineFor(ev('retreat', s.id), w)?.utter).toBe('retreat');
    const boss = mob('frost_giant', 8, 'hrimthurs');
    expect(lineFor(ev('say', boss.id), w)).toMatchObject({ utter: 'roar' });
    expect(lineFor(ev('enrage', boss.id), w)!.prio).toBeGreaterThanOrEqual(4);
    // a brigand chief calls his men in words, he does not roar them
    const chief = mob('brigand_chief', 9);
    expect(lineFor(ev('say', chief.id), w)?.utter).toBe('call');
  });

  it('grunts on some heavy swings, cries out on a heavy blow and at death, and never at a scratch', () => {
    const { w, p, mob } = setup();
    const wolf = mob('grey_wolf');
    // a melee ability against an enemy: a grunt, some of the time
    const strike = Object.values(ABILITIES).find((a) => a.school === 'melee' && a.target === 'enemy')!;
    expect(lineFor({ type: 'ability', id: p.id, ab: strike.id }, w, always)?.utter).toBe('grunt');
    expect(lineFor({ type: 'ability', id: p.id, ab: strike.id }, w, never)).toBeNull();
    // a wolf does not grunt with effort
    expect(lineFor({ type: 'ability', id: wolf.id, ab: strike.id }, w, always)).toBeNull();
    const blow = (amount: number, crit = false): GameEvent => ({ type: 'dmg', id: p.id, src: wolf.id, amount, crit, school: 'melee', result: 'hit' });
    expect(lineFor(blow(p.maxHp * 0.02), w, always)).toBeNull();
    expect(lineFor(blow(p.maxHp * 0.2), w, always)).toMatchObject({ utter: 'pain', id: p.id });
    expect(lineFor(blow(p.maxHp * 0.09, true), w, always)?.utter).toBe('pain');
    expect(lineFor({ ...blow(p.maxHp * 0.3), result: 'block' } as GameEvent, w, always)).toBeNull();
    // the hero's own voice counts for more than anyone else's
    expect(lineFor(blow(p.maxHp * 0.2), w, always)!.prio).toBeGreaterThan(lineFor({ type: 'dmg', id: wolf.id, src: p.id, amount: wolf.maxHp * 0.5, crit: false, school: 'melee', result: 'hit' }, w, always)!.prio);
    wolf.dead = true;
    expect(lineFor({ type: 'death', id: wolf.id }, w)).toMatchObject({ utter: 'death', id: wolf.id });
    expect(lineFor({ type: 'death', id: w.keeps[0].doorId }, w)).toBeNull();
  });
});

describe('how many, and how far', () => {
  const line = (id: number, prio = 1, utter: Line['utter'] = 'pain'): Line => ({ id, voice: { throat: 'man', f0: 110 }, utter, reach: VOICES.reach[utter], prio });

  it('lets no more than two speak at once, the ones that matter most and nearest first', () => {
    const g = new VoiceGate();
    const got = g.pick([{ line: line(1), d: 20 }, { line: line(2, 3), d: 30 }, { line: line(3), d: 5 }, { line: line(4), d: 1 }], 0);
    expect(got.map((c) => c.line.id)).toEqual([2, 4]);
    expect(g.busy(0)).toBe(2);
    // while they speak, nobody else does
    expect(g.pick([{ line: line(5, 5), d: 1 }], 0.1)).toEqual([]);
    // once they have finished, others may
    expect(g.pick([{ line: line(5), d: 1 }], 2).length).toBe(1);
  });

  it('never lets one person speak twice in a breath, nor out of earshot', () => {
    const g = new VoiceGate();
    expect(g.pick([{ line: line(1, 1, 'grunt'), d: 2 }], 0).length).toBe(1);
    expect(g.pick([{ line: line(1, 1, 'grunt'), d: 2 }], 0.5)).toEqual([]);
    expect(g.pick([{ line: line(1, 1, 'grunt'), d: 2 }], 0.5 + VOICES.again + 0.1).length).toBe(1);
    expect(g.pick([{ line: line(2, 1, 'grunt'), d: VOICES.reach.grunt + 1 }], 10)).toEqual([]);
    // a war cry carries much farther than a grunt
    expect(g.pick([{ line: line(3, 2, 'cry'), d: 120 }], 20).length).toBe(1);
  });

  it('is loud close by and falls away to nothing at its reach', () => {
    expect(voiceLevel(0, 40)).toBe(1);
    expect(voiceLevel(20, 40)).toBeLessThan(voiceLevel(10, 40));
    expect(voiceLevel(39, 40)).toBeGreaterThan(0);
    expect(voiceLevel(41, 40)).toBe(0);
    expect(nameHash('Bryn')).toBe(nameHash('Bryn'));
  });
});

describe('the war gives voice', () => {
  it('shouts as warbands form, storm and fall back, and bosses speak', () => {
    const w = new World(7, { headless: true });
    const kinds = new Map<string, number>();
    for (let s = 0; s < 600; s += 5) {
      w.run(5);
      for (const ev of w.events.splice(0)) if (ev.type === 'shout') kinds.set(ev.kind, (kinds.get(ev.kind) ?? 0) + 1);
    }
    expect(kinds.get('rally') ?? 0).toBeGreaterThan(0);
    expect(kinds.get('charge') ?? 0).toBeGreaterThan(0);
  }, 300000);
});
