import { describe, expect, it } from 'vitest';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { MOVES, movesOf } from '../src/game/bossMoves';
import { MONSTER_LEN } from '../src/ui/audio';
import { MONSTER_SOUNDS, WINDUPS, hitMaterial, monsterSound } from '../src/ui/sounds';

/** the issue's table: each monster sound and the abilities that make it */
const TABLE = {
  slam: ['slam', 'cinder_quake'],
  breath: ['frost_breath', 'rime_breath'],
  spit: ['venom'],
  cleave: ['grave_cleave', 'ash_slam'],
  roots: ['strangle', 'strangling_roots', 'root_wave', 'thorn_snare'],
  coals: ['coal_throw'],
  knell: ['death_knell'],
  gaze: ['dread_gaze', 'seer_prophecy'],
  rush: ['rush', 'ash_stride'],
  ward: ['mist_ward', 'grove_ward', 'grove_shelter', 'dark_mend'],
} as const;

describe('monster sounds', () => {
  it('gives every monster ability in the table its own sound', () => {
    for (const [sound, ids] of Object.entries(TABLE)) {
      for (const id of ids) {
        expect(ABILITIES[id], id).toBeDefined();
        expect(monsterSound(id), id).toBe(sound);
      }
    }
    expect(Object.keys(MONSTER_SOUNDS).sort()).toEqual(Object.values(TABLE).flat().sort());
  });

  it('leaves everything else to its school', () => {
    for (const id of ['fire_bolt', 'heal', 'nonsense', 'toString', 'constructor', '', undefined]) expect(monsterSound(id), String(id)).toBeNull();
    // a hero's spells are never a monster's
    expect(monsterSound('aimed_shot')).toBeNull();
  });

  it('has a length for each sound', () => {
    for (const sound of Object.keys(TABLE)) expect(MONSTER_LEN[sound as keyof typeof MONSTER_LEN]).toBeGreaterThan(0.1);
  });

  it('winds up every boss move, and only those', () => {
    const moves = Object.keys(MOVES).flatMap(movesOf).map((m) => m.ab);
    expect(moves.length).toBeGreaterThan(5);
    expect([...WINDUPS].sort()).toEqual([...new Set(moves)].sort());
    for (const ab of WINDUPS) {
      expect(ABILITIES[ab].kind, ab).toBe('spell');
      expect(ABILITIES[ab].cast, ab).toBeGreaterThan(1);
    }
  });
});

describe('melee target material', () => {
  it.each([
    ['warden', 'plate'], ['cleric', 'chain'], ['bard', 'leather'], ['wizard', undefined],
  ] as const)('uses the armour of a %s', (cls, expected) => {
    expect(hitMaterial({ kind: 'soldier', cls })).toBe(expected);
  });

  it.each([['skeleton', 'bone'], ['wight', 'bone'], ['treant', undefined]] as const)(
    'prefers the body of a %s over a class default', (id, expected) => {
      expect(hitMaterial({ kind: 'mob', mob: MOB_BY_ID[id], cls: 'warden' })).toBe(expected);
    },
  );

  it('leaves missing and unclassified targets neutral', () => {
    expect(hitMaterial()).toBeUndefined();
    expect(hitMaterial({ kind: 'mob', cls: 'warden' })).toBeUndefined();
    expect(hitMaterial({ kind: 'npc' })).toBeUndefined();
  });
});
