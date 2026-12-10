import { describe, expect, it } from 'vitest';
import { BOSSES, MOB_BY_ID, classFor } from '../src/game/data';
import { World } from '../src/game/world';
import { MUSIC, THEMES, composeBar, cuePhrase, inScale, pickMusic, scoreOf, situation, type Situation } from '../src/ui/musicPlan';
import { DEFAULT_SETTINGS } from '../src/ui/save';

const calm: Situation = { where: 'wilds', realm: 0, night: false, fighting: false, boss: false, siege: false, dead: false };

function hero(seed = 7) {
  const w = new World(seed, { headless: true });
  const p = w.spawnPlayer(World.newChar('Bard', 0, classFor(0, 'tank'), seed));
  w.dayFrac = () => 0.5;
  return { w, p };
}
const go = (w: World, x: number, z: number) => { const p = w.player!; p.x = x; p.z = z; p.y = w.geo.standY(x, z); };

describe('which music plays', () => {
  it('picks a theme for each place, a boss over a siege over everything, and nothing for the dead', () => {
    expect(pickMusic({ ...calm, where: 'town' })?.theme).toBe('town');
    expect(pickMusic({ ...calm, where: 'town', night: true })?.theme).toBe('night');
    expect(pickMusic(calm)?.theme).toBe('wilds');
    expect(pickMusic({ ...calm, where: 'frontier' })?.theme).toBe('frontier');
    expect(pickMusic({ ...calm, where: 'dungeon' })?.theme).toBe('dungeon');
    expect(pickMusic({ ...calm, where: 'frontier', siege: true })).toEqual({ theme: 'siege', realm: 0, fight: true });
    expect(pickMusic({ ...calm, where: 'dungeon', boss: true, siege: true })).toEqual({ theme: 'boss', realm: 0, fight: true });
    expect(pickMusic({ ...calm, dead: true, boss: true })).toBeNull();
    // a fight lays its layer over the place's own theme
    expect(pickMusic({ ...calm, fighting: true })).toEqual({ theme: 'wilds', realm: 0, fight: true });
    expect(pickMusic({ ...calm, where: 'town', realm: 2 })?.realm).toBe(2);
  });

  it('reads the situation off the world: town, wilds, frontier, dungeon, a fight, a boss and a siege', () => {
    const { w, p } = hero();
    expect(situation(w)).toMatchObject({ where: 'town', realm: 0, night: false, fighting: false, boss: false, siege: false, dead: false });
    w.dayFrac = () => 0;
    expect(situation(w)?.night).toBe(true);
    expect(pickMusic(situation(w)!)?.theme).toBe('night');
    w.dayFrac = () => 0.5;
    const field = w.list.find((o) => o.mob?.id === 'boar')!;
    go(w, field.spawn.x, field.spawn.z);
    expect(pickMusic(situation(w)!)).toEqual({ theme: 'wilds', realm: 0, fight: false });
    // struck: the fight layer comes in, and stays a few seconds after the last blow
    p.lastCombat = w.t;
    expect(pickMusic(situation(w)!)?.fight).toBe(true);
    p.lastCombat = w.t - MUSIC.fightHold - 0.1;
    expect(pickMusic(situation(w)!)?.fight).toBe(false);
    // a boss pulled onto the hero
    const e = Object.values(BOSSES).map((b) => w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 5, p.z, undefined, { boss: b })).find((m) => m.rank === 'boss')!;
    w.add(e);
    e.ai.mode = 'idle';
    w.tick(0.05);
    expect(situation(w)?.boss).toBe(false);
    e.target = p.id;
    expect(pickMusic(situation(w)!)?.theme).toBe('boss');
    w.remove(e);
    // the frontier, before a keep, in the hero's own realm's colours
    const k = w.keeps[3];
    go(w, k.site.x + Math.cos(k.site.facing) * 60, k.site.z + Math.sin(k.site.facing) * 60);
    expect(pickMusic(situation(w)!)).toMatchObject({ theme: 'frontier', realm: 0 });
    // and the keep is attacked
    k.lastAttacked = w.t;
    expect(pickMusic(situation(w)!)?.theme).toBe('siege');
    k.lastAttacked = w.t - MUSIC.siegeRecent - 1;
    expect(pickMusic(situation(w)!)?.theme).toBe('frontier');
    // underground
    go(w, 2600, 0);
    expect(pickMusic(situation(w)!)?.theme).toBe('dungeon');
    p.dead = true;
    expect(pickMusic(situation(w)!)).toBeNull();
  });

  it('keeps the music volume with the other settings, on by default', () => {
    expect(DEFAULT_SETTINGS.music).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.music).toBeLessThanOrEqual(1);
  });
});

describe('the score', () => {
  it('gives every theme its own tempo and key, coloured by the realm', () => {
    for (const t of THEMES) {
      const s = [0, 1, 2].map((r) => scoreOf(t, r));
      expect(new Set(s.map((x) => `${x.root}/${x.mode}/${x.bpm}`)).size, t).toBeGreaterThan(1);
    }
    // the calm themes are slower than a fight's, and the dark places slowest
    expect(scoreOf('boss', 0).bpm).toBeGreaterThan(scoreOf('siege', 0).bpm);
    expect(scoreOf('siege', 0).bpm).toBeGreaterThan(scoreOf('town', 0).bpm);
    expect(scoreOf('dungeon', 0).bpm).toBeLessThan(scoreOf('wilds', 0).bpm);
  });

  it('writes bars in key, the same each time round, light enough to play', () => {
    for (const t of THEMES) for (const r of [0, 1, 2]) {
      const s = scoreOf(t, r);
      for (let bar = 0; bar < 16; bar++) {
        const notes = composeBar(t, r, bar, true);
        expect(notes.length, `${t} ${r} ${bar}`).toBeLessThanOrEqual(MUSIC.mostNotes);
        expect(composeBar(t, r, bar, true)).toEqual(notes);
        for (const n of notes) {
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(4);
          if (!['kick', 'drum', 'hat'].includes(n.inst)) expect(inScale(s, n.midi), `${t} ${n.inst} ${n.midi}`).toBe(true);
          expect(n.midi).toBeLessThan(100);
        }
      }
    }
  });

  it('adds the fight layer only in a fight, and gives each place its own sound', () => {
    const calmBar = composeBar('wilds', 0, 0), fightBar = composeBar('wilds', 0, 0, true);
    expect(calmBar.some((n) => n.fight)).toBe(false);
    expect(fightBar.filter((n) => n.inst === 'kick').length).toBe(4);
    expect(fightBar.filter((n) => n.fight).length).toBeGreaterThan(10);
    const insts = (t: (typeof THEMES)[number]) => new Set(Array.from({ length: 8 }, (_, b) => composeBar(t, 0, b)).flat().map((n) => n.inst));
    expect(insts('dungeon').has('bell')).toBe(true);
    expect(insts('siege').has('horn')).toBe(true);
    expect(insts('siege').has('drum')).toBe(true);
    expect(insts('town').has('pluck')).toBe(true);
    expect(insts('night').has('drum')).toBe(false);
    // the melody moves: a theme's bars are not all the same
    expect(new Set(Array.from({ length: 8 }, (_, b) => JSON.stringify(composeBar('town', 0, b)))).size).toBeGreaterThan(4);
  });

  it('has a phrase for a level, a boss down and a death', () => {
    for (const c of ['level', 'boss', 'death'] as const) {
      const notes = cuePhrase(c, 'wilds', 1);
      expect(notes.length).toBeGreaterThan(3);
      expect(Math.max(...notes.map((n) => n.at + n.dur))).toBeLessThan(8);
    }
    // the level rises, the death falls
    const lead = (c: 'level' | 'death') => cuePhrase(c, 'town', 0).filter((n) => n.inst !== 'pad').map((n) => n.midi);
    expect(lead('level')[3]).toBeGreaterThan(lead('level')[0]);
    expect(lead('death')[4]).toBeLessThan(lead('death')[0]);
  });
});
