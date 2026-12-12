/**
 * Dungeons: one per realm built for a group of four, a small first one in each homeland, and
 * the vault under Highcrown. Each lies far outside the world disc (there is no terrain there) as a set of axis-aligned rooms and corridors. A point is
 * walkable when it lies inside one of them; movement slides along their edges, routing
 * goes doorway to doorway, and walls block sight.
 */
import type { RealmId } from './geo';
import { Rng } from './rng';

export interface Rect { x0: number; z0: number; x1: number; z1: number }

export type Theme = 'crypt' | 'grove' | 'ice' | 'cinder';

/** What waits in a room: a pack, a named mini-boss with escorts, or the boss. */
export interface DungeonSpawn {
  kind: 'pack' | 'mini' | 'boss';
  x: number;
  z: number;
  /** monster ids, one per monster (for mini and boss: the escorts) */
  mobs: string[];
  /** mini-boss or boss, from BOSSES */
  boss?: string;
  level: number;
}

export interface DungeonDef {
  id: string;
  realm: RealmId | -1;
  name: string;
  theme: Theme;
  levels: [number, number];
  blurb: string;
  /** world position of the entrance hall's centre */
  ox: number;
  oz: number;
  rects: Rect[];
  spawns: DungeonSpawn[];
  /**
   * Where the boss chamber's centrepiece stands, against its back wall: a throne, a root mass,
   * a giant's bed, a furnace. Decoration only (nobody collides with it), so `ry` is just the way
   * it faces, toward the chamber's way in.
   */
  seat: { x: number; z: number; ry: number };
  /** solid things standing on the floor: pillars, and the large furniture along the walls */
  pieces: Piece[];
  /** a small first dungeon for levels 7 to 11: one lieutenant, best with two companions */
  starter?: boolean;
}

/**
 * Something solid in a room. Nobody walks through it; a pillar also blocks sight, while a low
 * piece (a sarcophagus, an anvil) can be seen and shot over. The renderer draws each piece in
 * its dungeon's style, facing along its wall (`ry`).
 */
export interface Piece { x: number; z: number; r: number; ry: number; kind: 'pillar' | 'large' }

/** Dungeons start here on the x axis, far past the world's edge. */
export const DUNGEON_X = 2600;
/** The floor every dungeon stands on. */
export const DUNGEON_FLOOR = 2;
export const WALL_H = 4.5;

/**
 * A dungeon's layout, in metres from the entrance hall's centre: its rooms and corridors as
 * [x0, z0, x1, z1], and where its packs, lieutenants and boss wait, in the order their `Tiers`
 * give levels. Every plan starts with the same entrance hall, whose west wall holds the way out.
 * Neighbouring rectangles overlap by at least 3 m, so anyone up to 1.5 m wide can pass between them.
 */
interface Plan {
  rects: [number, number, number, number][];
  packs: [number, number][];
  minis: [number, number][];
  boss: [number, number];
  /** the boss chamber's centrepiece: x, z and facing */
  seat: [number, number, number];
}

const HALL: [number, number, number, number] = [-10, -10, 10, 10];

/** Barrowdeep: a processional with burial crypts off it, an ambulatory looping round the ossuary, and the king beyond. */
const BARROW: Plan = {
  rects: [
    HALL,
    [7, -3, 33, 3], // passage east
    [30, -8, 90, 8], // the processional
    [47, 5, 53, 23], [38, 20, 62, 40], // north crypt (empty but for the dead)
    [47, -23, 53, -5], [38, -40, 62, -20], // south crypt
    [86, -30, 104, 30], // transept
    [101, 23, 141, 30], [101, -30, 141, -23], // north and south ambulatories, round the ossuary
    [118, 11, 124, 26], [110, -14, 132, 14], // the ossuary, entered from the north ambulatory
    [138, -32, 170, 32], // chapel: Sexton Mord
    [151, 29, 157, 60], [128, 57, 182, 95], // the great hall
    [134, 92, 140, 122], [124, 119, 156, 145], // antechamber: Lady Ashgrave
    [153, 129, 185, 135], [182, 112, 226, 160], // the king's barrow
  ],
  packs: [[45, 0], [75, 0], [50, -30], [121, 0], [142, 70], [168, 84]],
  minis: [[154, 0], [140, 132]],
  boss: [206, 136],
  seat: [222, 136, -Math.PI / 2], // the king's throne, on the east wall, facing the way in
};

/** Rotheart Hollow: a crooked root passage, a grotto off the first glade, and a fork that rejoins at the hollow. */
const HOLLOW: Plan = {
  rects: [
    HALL,
    [7, -4, 28, 3], [24, -7, 39, 1], [35, -4, 50, 4], // a crooked passage east
    [47, -14, 72, 10], [55, -20, 80, 2], // the first glade
    [52, -36, 58, -11], [38, -62, 66, -33], [30, -56, 44, -40], // down to the grotto, a dead end
    [77, -6, 89, 0], [86, -10, 104, 8], // the fork
    [92, 5, 98, 36], [92, 30, 124, 36], // the high way round
    [92, -30, 98, -7], [92, -30, 124, -24], // the low way round
    [120, -34, 152, 40], // the hollow: Mother Thistle
    [140, 37, 146, 63], [128, 60, 172, 98], [165, 70, 185, 92], // the root cathedral
    [182, 78, 205, 84], [202, 62, 230, 96], // Gloamwing's roost
    [210, 93, 216, 125], [183, 119, 216, 125], // a root tunnel doubling back
    [150, 112, 186, 160], [144, 125, 153, 150], // the heart of the hollow
  ],
  packs: [[58, -3], [70, -11], [52, -48], [37, -48], [140, 72], [160, 88]],
  minis: [[136, 3], [216, 79]],
  boss: [170, 137],
  seat: [168, 156, Math.PI], // the heart of the hollow, against the north wall
};

/** Hrimgard Deep: wide caverns joined by narrow crevasses, a side cave, and a loop past a frozen chamber. */
const DEEP: Plan = {
  rects: [
    HALL,
    [7, -2, 30, 3], [25, -17, 30, 3], [25, -17, 48, -12], // a crevasse, kinking south
    [45, -30, 85, 8], [55, -40, 78, -25], // the first cavern
    [50, 5, 55, 30], [36, 27, 64, 52], // a side cave, a dead end
    [82, -14, 108, -9], [103, -14, 108, 20], // the short crevasse north-east
    [75, -36, 113, -31], [110, -50, 132, -30], [115, -33, 120, 20], // the long way, past a frozen chamber
    [96, 17, 136, 52], // Skadi’s Hound
    [112, 49, 117, 75], [90, 72, 150, 110], // the great cavern
    [147, 88, 175, 93], [172, 75, 200, 105], // the Pale Seer
    [185, 102, 190, 130], [150, 125, 190, 130], // a crevasse turning back west
    [110, 115, 155, 165], // the giant’s cave
  ],
  packs: [[58, -10], [74, -22], [50, 40], [121, -40], [105, 90], [135, 96]],
  minis: [[116, 35], [186, 90]],
  boss: [132, 142],
  seat: [132, 160, Math.PI], // the giant's bed, along the north wall
};

interface Theme0 {
  pack: string[][];
  mini: [string, string, string[]][];
  boss: [string, string[]];
}

/** The level of each pack and lieutenant, in the plan's order, and of the boss. */
interface Tiers { packs: number[]; minis: number[]; boss: number }

/** The home dungeons: six packs of levels 13 to 16, lieutenants of 16 and 17, a boss of 18. */
const HOME_TIERS: Tiers = { packs: [13, 14, 14, 15, 15, 16], minis: [16, 17], boss: 18 };

/**
 * A dungeon from its plan and what lives in it, at `ox, oz` in the world (a home dungeon's is
 * `DUNGEON_X + realm * 600`, on the x axis).
 */
function build(id: string, realm: RealmId, name: string, theme: Theme, blurb: string, plan: Plan, t: Theme0,
  where: { ox: number; oz: number; tiers: Tiers; starter?: boolean } = { ox: DUNGEON_X + realm * 600, oz: 0, tiers: HOME_TIERS }): DungeonDef & { realm: RealmId } {
  const { ox, oz, tiers } = where;
  if (plan.packs.length !== tiers.packs.length || plan.minis.length !== tiers.minis.length || t.pack.length !== plan.packs.length || t.mini.length !== plan.minis.length) {
    throw new Error(`${name}: its plan, monsters and levels disagree`);
  }
  const rects = plan.rects.map(([x0, z0, x1, z1]) => ({ x0: x0 + ox, z0: z0 + oz, x1: x1 + ox, z1: z1 + oz }));
  const at = ([x, z]: [number, number]) => ({ x: x + ox, z: z + oz });
  const spawns: DungeonSpawn[] = [
    ...plan.packs.map((p, i): DungeonSpawn => ({ kind: 'pack', ...at(p), mobs: t.pack[i], level: tiers.packs[i] })),
    ...plan.minis.map((p, i): DungeonSpawn => ({ kind: 'mini', ...at(p), boss: t.mini[i][0], mobs: t.mini[i][2], level: tiers.minis[i] })),
    { kind: 'boss', ...at(plan.boss), boss: t.boss[0], mobs: t.boss[1], level: tiers.boss },
  ];
  const [sx, sz, sry] = plan.seat;
  const d: DungeonDef & { realm: RealmId } = { id, realm, name, theme, levels: [Math.min(...tiers.packs), tiers.boss], blurb, ox, oz, rects, spawns, seat: { x: sx + ox, z: sz + oz, ry: sry }, pieces: [] };
  if (where.starter) d.starter = true;
  return d;
}

export const HOME_DUNGEONS = [
  build('barrowdeep', 0, 'Barrowdeep', 'crypt', 'An old king’s barrow under the downs, where the dead will not stay buried.', BARROW, {
    pack: [['skeleton', 'skeleton', 'ghoul'], ['ghoul', 'ghoul', 'grave_caller'], ['skeleton', 'skeleton', 'skeleton'], ['ghoul', 'grave_caller', 'skeleton'], ['skeleton', 'ghoul', 'ghoul', 'grave_caller'], ['wight', 'skeleton', 'grave_caller']],
    mini: [['sexton_mord', 'Sexton Mord', ['skeleton', 'skeleton']], ['lady_ashgrave', 'Lady Ashgrave', ['ghoul']]],
    boss: ['barrow_king', []],
  }),
  build('rotheart', 1, 'Rotheart Hollow', 'grove', 'A grove gone sour beneath the old wood, where the roots remember every grudge.', HOLLOW, {
    pack: [['wisp', 'wisp', 'spriggan'], ['spriggan', 'sprite', 'sprite'], ['wisp', 'wisp', 'wisp'], ['spriggan', 'spriggan', 'wisp'], ['sprite', 'spriggan', 'wisp', 'wisp'], ['treant', 'wisp', 'sprite']],
    mini: [['mother_thistle', 'Mother Thistle', ['spriggan', 'wisp']], ['gloamwing', 'Gloamwing', ['wisp', 'wisp']]],
    boss: ['the_rotheart', []],
  }),
  build('hrimgard', 2, 'Hrimgard Deep', 'ice', 'Ice caves under the glacier, where a giant sleeps and the cold has teeth.', DEEP, {
    pack: [['ice_crawler', 'ice_crawler', 'ice_wraith'], ['ice_wolf', 'ice_wolf', 'ice_wraith'], ['ice_crawler', 'ice_crawler', 'ice_crawler'], ['troll', 'ice_wraith'], ['ice_wolf', 'ice_wolf', 'ice_crawler', 'ice_wraith'], ['troll', 'ice_crawler', 'ice_wraith']],
    mini: [['skadis_hound', 'Skadi’s Hound', ['ice_wolf', 'ice_wolf']], ['pale_seer', 'The Pale Seer', ['ice_wraith']]],
    boss: ['hrimthurs', []],
  }),
];

/** A starter dungeon's packs are levels 7 to 9, its lieutenant 10 and its boss 11. */
const STARTER_TIERS: Tiers = { packs: [7, 8, 9], minis: [10], boss: 11 };
/** The starter dungeons lie this far north of the home dungeons, well clear of them. */
export const STARTER_Z = 900;

/**
 * The Smugglers' Cellars: a hall, three cellars in a row along a passage, a side store for the
 * lieutenant off the second, and the counting-room down a stair from the third.
 */
const CELLARS: Plan = {
  rects: [
    HALL,
    [7, -3, 30, 3], // passage east
    [27, -12, 55, 12], // the first cellar
    [52, -3, 72, 3],
    [69, -14, 99, 14], // the second cellar
    [80, 11, 86, 32], [70, 29, 100, 55], // the side store: Tam Half-Ear
    [96, -3, 118, 3],
    [115, -16, 145, 16], // the third cellar
    [127, -36, 133, -13], [112, -70, 148, -33], // down to the counting-room: Mother Coin
  ],
  packs: [[41, 0], [84, 0], [130, 0]],
  minis: [[85, 44]],
  boss: [130, -53],
  seat: [130, -65, 0], // her strongbox, on the south wall, facing the stair
};

/**
 * Webwood Burrow: a crooked root tunnel down to three burrows in a row, the silk chamber up a side
 * tunnel off the second, and the Bog King's flooded hollow beyond the third.
 */
const BURROW: Plan = {
  rects: [
    HALL,
    [7, -3, 26, 3], [22, -12, 28, 2], [22, -12, 40, -6], // a tunnel, kinking south
    [37, -26, 63, -2], // the first burrow
    [60, -15, 80, -9],
    [77, -28, 105, 4], // the second burrow
    [86, 1, 92, 24], [74, 21, 104, 48], // the silk chamber: Silkmother
    [102, -8, 122, -2],
    [119, -22, 147, 10], // the third burrow
    [130, 7, 136, 30], [114, 27, 152, 64], // up into the flooded hollow: the Bog King
  ],
  packs: [[50, -14], [91, -12], [133, -6]],
  minis: [[89, 36]],
  boss: [133, 44],
  seat: [133, 58, Math.PI], // his throne of roots, against the north wall
};

/**
 * Frostfang Den: a crevasse up to three ice caves in a row, Skoll's ledge down a side crevasse off
 * the second, and the Den Mother's lair beyond the third.
 */
const DEN: Plan = {
  rects: [
    HALL,
    [7, -2, 30, 3], [27, -2, 32, 20], [27, 15, 45, 20], // a crevasse, turning north
    [42, 4, 68, 30], // the first cave
    [65, 10, 85, 16],
    [82, -2, 110, 28], // the second cave
    [92, -24, 98, 1], [80, -50, 110, -21], // down to the ledge: Skoll One-Eye
    [107, 9, 127, 15],
    [124, -4, 152, 28], // the third cave
    [135, 25, 141, 48], [118, 45, 158, 82], // up into the den: the Den Mother
  ],
  packs: [[55, 17], [96, 13], [138, 12]],
  minis: [[95, -36]],
  boss: [138, 62],
  seat: [138, 76, Math.PI], // her bed of bones and hides, against the north wall
};

/** One small dungeon in each homeland for a hero's first group: three packs, a lieutenant and a boss. */
export const STARTER_DUNGEONS = [
  build('smugglers_cellars', 0, 'The Smugglers’ Cellars', 'crypt', 'Old wine cellars under the river bluffs, where the smugglers count their coin and cut the throats of anyone who counts it with them.', CELLARS, {
    pack: [['brigand', 'brigand', 'rat', 'rat'], ['brigand_archer', 'brigand', 'brigand_archer'], ['brigand', 'brigand_shieldman', 'brigand_archer', 'rat']],
    mini: [['tam_half_ear', 'Tam Half-Ear', ['brigand']]],
    boss: ['mother_coin', []],
  }, { ox: DUNGEON_X, oz: STARTER_Z, tiers: STARTER_TIERS, starter: true }),
  build('webwood', 1, 'Webwood Burrow', 'grove', 'Under the old wood, tunnels thick with silk, where the bog sprites crown a king of their own.', BURROW, {
    pack: [['spider', 'spider', 'sprite'], ['wisp', 'wisp', 'sprite'], ['spider', 'sprite', 'wisp', 'wisp']],
    mini: [['silkmother', 'Silkmother', ['spider']]],
    boss: ['bog_king', []],
  }, { ox: DUNGEON_X + 600, oz: STARTER_Z, tiers: STARTER_TIERS, starter: true }),
  build('frostfang', 2, 'Frostfang Den', 'ice', 'Ice caves in the fells where the rime wolves den, and an old bear that no hunter has come back from.', DEN, {
    pack: [['ice_wolf', 'ice_wolf', 'shore_crab'], ['storm_harpy', 'storm_harpy', 'shore_crab'], ['ice_wolf', 'storm_harpy', 'shore_crab', 'ice_wolf']],
    mini: [['skoll_one_eye', 'Skoll One-Eye', ['ice_wolf']]],
    boss: ['den_mother', []],
  }, { ox: DUNGEON_X + 1200, oz: STARTER_Z, tiers: STARTER_TIERS, starter: true }),
];

/** What a hireling is called after for their first victory over a home dungeon's boss. */
const EPITHETS: Record<string, string> = {
  barrowdeep: 'of Barrowdeep',
  rotheart: 'of the Hollow',
  hrimgard: 'of Hrimgard',
};

/** A hireling's earned epithet ("of Barrowdeep"), or nothing for one who has not earned any. */
export function epithet(m: { deed?: string }): string {
  return (m.deed && EPITHETS[m.deed]) || '';
}

/** How far from a boss's fall a hireling, standing or fallen, still counts as having been there. */
export const DEED_REACH = 60;

// Three frontier stairs descend to one vault. The north reliquary is an optional detour.
const vaultX = DUNGEON_X + 1800;
const forgeRoom = { x0: vaultX + 94, z0: 49, x1: vaultX + 134, z1: 81 };
export const VENT_WARNING = 3, VENT_COOLING = 4;
export const FORGE_MIDDLE = (forgeRoom.x0 + forgeRoom.x1) / 2;
export const VENTS = [
  { ...forgeRoom, x1: FORGE_MIDDLE },
  { ...forgeRoom, x0: FORGE_MIDDLE },
] as const;
export type VentSide = 0 | 1;

export function onVent(side: VentSide, point: { x: number; z: number }) {
  const rect = VENTS[side];
  return point.x >= rect.x0 && (side === 0 ? point.x < rect.x1 : point.x <= rect.x1)
    && point.z >= rect.z0 && point.z <= rect.z1;
}

export const UNDERDEEP: DungeonDef = {
  id: 'cinder_vault', realm: -1, name: 'The Cinder Vault', theme: 'cinder', levels: [16, 20],
  blurb: 'Beneath Highcrown, three stairs meet at a drowned forge. Its master still pays his tithe in enchanted steel.',
  ox: vaultX, oz: 0, pieces: [],
  seat: { x: vaultX + 114, z: 77, ry: Math.PI }, // the Regent's furnace, on the north wall
  rects: [
    [-11, -10, 12, 10], [9, -4, 42, 4], [39, -14, 66, 14],
    [49, -44, 56, -11], [37, -66, 69, -41],
    [63, -4, 100, 4], [97, -18, 128, 18],
    [109, 15, 117, 52],
  ].map(([x0, z0, x1, z1]) => ({ x0: vaultX + x0, z0, x1: vaultX + x1, z1 })).concat(forgeRoom),
  spawns: [
    { kind: 'pack', x: vaultX + 52, z: 0, level: 16, mobs: ['skeleton', 'ghoul', 'grave_caller'] },
    { kind: 'mini', x: vaultX + 53, z: -54, level: 18, boss: 'cinder_keeper', mobs: ['wight'] },
    { kind: 'pack', x: vaultX + 109, z: -9, level: 18, mobs: ['wisp', 'skeleton'] },
    { kind: 'mini', x: vaultX + 119, z: 11, level: 19, boss: 'ash_sentinel', mobs: [] },
    { kind: 'boss', x: vaultX + 115, z: 68, level: 20, boss: 'forge_regent', mobs: [] },
  ],
};

export const DUNGEONS: DungeonDef[] = [...HOME_DUNGEONS, UNDERDEEP, ...STARTER_DUNGEONS];

/** How many large pieces a big room gets, and how broad they are, by theme. */
const FURNISH: Record<Theme, { count: number; r: number; pillar: number }> = {
  crypt: { count: 4, r: 1.25, pillar: 1.05 }, // sarcophagi
  cinder: { count: 4, r: 0.85, pillar: 1.15 }, // braziers and anvils
  ice: { count: 3, r: 1.0, pillar: 1.0 }, // crystal clusters
  grove: { count: 3, r: 1.1, pillar: 1.35 }, // root stumps
};

/**
 * Pillars in the big halls, and large pieces set against the walls of the rooms: seeded per
 * dungeon, never on a spawn, in a doorway or near the way in.
 */
function furnish(d: DungeonDef): Piece[] {
  const f = FURNISH[d.theme];
  const rng = new Rng(d.ox * 7 + 3);
  const out: Piece[] = [];
  const start = startOf(d);
  const clear = (x: number, z: number, r: number) =>
    walkableRooms(d, x, z, r + 0.2)
    && Math.hypot(x - start.x, z - start.z) > r + 6
    && d.spawns.every((s) => Math.hypot(s.x - x, s.z - z) > r + (s.kind === 'pack' ? 5 : 8.5))
    && out.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r + 4.5)
    && Math.hypot(d.seat.x - x, d.seat.z - z) > r + 8;
  for (const r of d.rects) {
    const wd = r.x1 - r.x0, dp = r.z1 - r.z0;
    if (wd > 25 && dp > 25)
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const x = r.x0 + wd * u, z = r.z0 + dp * v;
        if (clear(x, z, f.pillar)) out.push({ x, z, r: f.pillar, ry: 0, kind: 'pillar' });
      }
  }
  for (const r of d.rects) {
    const wd = r.x1 - r.x0, dp = r.z1 - r.z0;
    if (wd <= 18 || dp <= 18) continue;
    let placed = 0;
    for (let k = 0; k < 24 && placed < f.count; k++) {
      // against one of the room's walls: there must be wall, not a doorway, just behind it
      const side = rng.int(0, 3), off = f.r + 1.0;
      const x = side < 2 ? r.x0 + 4 + rng.next() * (wd - 8) : side === 2 ? r.x0 + off : r.x1 - off;
      const z = side >= 2 ? r.z0 + 4 + rng.next() * (dp - 8) : side === 0 ? r.z0 + off : r.z1 - off;
      const bx = side === 2 ? -1 : side === 3 ? 1 : 0, bz = side === 0 ? -1 : side === 1 ? 1 : 0;
      const walled = [-2.5, 0, 2.5].every((s) => !walkableRooms(d, x + bx * (off + 0.5) + bz * s, z + bz * (off + 0.5) + bx * s));
      if (!walled || !clear(x, z, f.r)) continue;
      out.push({ x, z, r: f.r, ry: side < 2 ? Math.PI / 2 : 0, kind: 'large' });
      placed++;
    }
  }
  return out;
}
export const dungeonById = (id: string) => DUNGEONS.find((d) => d.id === id);

/** The dungeon containing a point, if any. */
export function dungeonAt(x: number, z: number): DungeonDef | undefined {
  if (x < DUNGEON_X - 200) return undefined;
  return DUNGEONS.find((d) => x > d.ox - 60 && x < d.ox + 260 && z > d.oz - 120 && z < d.oz + 190);
}

const inside = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 + m && x <= r.x1 - m && z >= r.z0 + m && z <= r.z1 - m;

function walkableRooms(d: DungeonDef, x: number, z: number, radius = 0): boolean {
  return d.rects.some((r) => inside(r, x, z, radius));
}
const clearOf = (p: Piece, x: number, z: number, radius: number) => (p.x - x) ** 2 + (p.z - z) ** 2 >= (p.r + radius) ** 2;

/** Can something of this radius stand here? */
export function walkable(d: DungeonDef, x: number, z: number, radius = 0): boolean {
  return walkableRooms(d, x, z, radius) && d.pieces.every((p) => clearOf(p, x, z, radius));
}

/** Nothing but open floor between two points (low furniture can be seen over; pillars can't). */
export function los(d: DungeonDef, ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / 0.7));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    if (!walkableRooms(d, x, z)) return false;
  }
  for (const p of d.pieces) if (p.kind === 'pillar' && segmentNear(ax, az, bx, bz, p.x, p.z) < p.r) return false;
  return true;
}

/** How close the segment a–b passes to (px, pz). */
function segmentNear(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}

/**
 * Move something of radius r from (x, z) toward (nx, nz): it slides round pieces and along walls,
 * and stops rather than ending up inside either.
 */
export function slide(d: DungeonDef, x: number, z: number, nx: number, nz: number, r: number): { x: number; z: number } {
  // round the pieces: pushed out to their edge, so a head-on walk slips to one side
  for (const p of d.pieces) {
    const ox = nx - p.x, oz = nz - p.z, dd = Math.hypot(ox, oz);
    if (dd >= p.r + r) continue;
    if (dd > 1e-4) { nx = p.x + (ox / dd) * (p.r + r); nz = p.z + (oz / dd) * (p.r + r); }
    else { nx = x; nz = z; }
  }
  // along the walls
  if (walkableRooms(d, x, z, r) && !walkableRooms(d, nx, nz, r)) {
    if (walkableRooms(d, nx, z, r)) nz = z;
    else if (walkableRooms(d, x, nz, r)) nx = x;
    else { nx = x; nz = z; }
  }
  if (!d.pieces.every((p) => clearOf(p, nx, nz, r - 0.01)) && d.pieces.every((p) => clearOf(p, x, z, r - 0.01))) return { x, z };
  return { x: nx, z: nz };
}

/** If the way from (x, z) to (wx, wz) runs into a piece, a point beside it to aim for instead. */
function around(d: DungeonDef, x: number, z: number, wx: number, wz: number): { x: number; z: number } | null {
  let best: Piece | null = null, bestT = Infinity;
  const dx = wx - x, dz = wz - z, len = Math.hypot(dx, dz);
  if (len < 0.5) return null;
  for (const p of d.pieces) {
    const t = ((p.x - x) * dx + (p.z - z) * dz) / (len * len);
    if (t <= 0 || t >= 1 + p.r / len) continue;
    if (segmentNear(x, z, wx, wz, p.x, p.z) >= p.r + 1.2) continue;
    // already beside it and able to see past: no detour
    if (Math.hypot(p.x - x, p.z - z) < p.r + 1.3 && segmentNear(x, z, wx, wz, p.x, p.z) >= p.r + 0.7) continue;
    if (t < bestT) { bestT = t; best = p; }
  }
  if (!best) return null;
  // pass on the side the walker is already on
  const ux = dx / len, uz = dz / len;
  const side = (best.x - x) * -uz + (best.z - z) * ux > 0 ? -1 : 1;
  for (const gap of [2, 1.6, 1.3])
    for (const s of [side, -side]) {
      const px = best.x - uz * s * (best.r + gap), pz = best.z + ux * s * (best.r + gap);
      if (walkable(d, px, pz, 0.8)) return { x: px, z: pz };
    }
  return null;
}

function overlap(a: Rect, b: Rect): Rect | null {
  const r = { x0: Math.max(a.x0, b.x0), z0: Math.max(a.z0, b.z0), x1: Math.min(a.x1, b.x1), z1: Math.min(a.z1, b.z1) };
  return r.x0 < r.x1 && r.z0 < r.z1 ? r : null;
}

const links = new Map<string, { to: number; x: number; z: number }[][]>();
function graph(d: DungeonDef) {
  let g = links.get(d.id);
  if (!g) {
    g = d.rects.map(() => []);
    for (let i = 0; i < d.rects.length; i++)
      for (let j = 0; j < d.rects.length; j++) {
        if (i === j) continue;
        const o = overlap(d.rects[i], d.rects[j]);
        if (o) g[i].push({ to: j, x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2 });
      }
    links.set(d.id, g);
  }
  return g;
}

const IN = 1.5;

/** The next point to walk to on the way from (x, z) to (tx, tz): a doorway, the target itself, or a step round a piece in the way. */
export function route(d: DungeonDef, x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const w = routeRooms(d, x, z, tx, tz);
  return around(d, x, z, w.x, w.z) ?? w;
}

function routeRooms(d: DungeonDef, x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const g = graph(d);
  // a room counts as entered only once we are well inside it, so nobody cuts a corner on the way
  // to the next doorway (a doorway's centre is always this far inside both its rooms)
  const deep = d.rects.map((r, i) => (inside(r, x, z, IN) ? i : -1)).filter((i) => i >= 0);
  const from = deep.length ? deep : d.rects.map((r, i) => (inside(r, x, z) ? i : -1)).filter((i) => i >= 0);
  const goal = new Set(d.rects.map((r, i) => (inside(r, tx, tz) ? i : -1)).filter((i) => i >= 0));
  if (!from.length || !goal.size || from.some((i) => goal.has(i))) return { x: tx, z: tz };
  // breadth-first over the rooms, remembering each room's doorway in
  const prev = new Map<number, { from: number; x: number; z: number }>();
  const queue = [...from];
  const seen = new Set(from);
  let end = -1;
  while (queue.length) {
    const i = queue.shift()!;
    if (goal.has(i)) { end = i; break; }
    for (const l of g[i]) {
      if (seen.has(l.to)) continue;
      seen.add(l.to);
      prev.set(l.to, { from: i, x: l.x, z: l.z });
      queue.push(l.to);
    }
  }
  if (end < 0) return { x: tx, z: tz };
  // walk back to the first doorway we are not already standing in
  const steps: { room: number; x: number; z: number }[] = [];
  for (let i = end; prev.has(i); i = prev.get(i)!.from) steps.unshift({ room: i, ...prev.get(i)! });
  for (const s of steps) if (!inside(d.rects[s.room], x, z, IN)) return { x: s.x, z: s.z };
  return { x: tx, z: tz };
}

/** Where a group arrives and the portal out stands. */
export const startOf = (d: DungeonDef) => ({ x: d.ox - 4, z: d.oz, facing: 0 });

// furnished last: placing pieces needs the helpers above
for (const d of DUNGEONS) d.pieces = furnish(d);
