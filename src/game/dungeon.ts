/**
 * Dungeons: one per realm built for a group of four, a small first one in each homeland, and
 * the vault under Highcrown. Each lies far outside the world disc (there is no terrain there) as a set of axis-aligned rooms and corridors. A point is
 * walkable when it lies inside one of them; movement slides along their edges, routing
 * goes doorway to doorway, and walls block sight.
 *
 * A room need not be one rectangle. Rectangles that share a room (`DungeonDef.rooms`) are one
 * space to the eye: it is seen, roofed, mapped and revealed as a whole. That is how a curved
 * burrow (`arc`), an L-shaped hall or a chamber round a solid core of rock is built. Everything
 * else (walking, sliding, sight, routing) works on the union of the rectangles, so a room's
 * shape only has to be written down once.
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
  /**
   * The room each rectangle belongs to, by index into `rects`: rectangles with the same number
   * are one room, revealed together and counted once against the roof's budget. Without it every
   * rectangle is a room of its own.
   */
  rooms?: number[];
  /**
   * How high the ceiling stands over each rectangle, by index into `rects`, in metres above the
   * floor; `WALL_H` where it is not given. Where rectangles overlap the higher ceiling wins, so a
   * low passage running into a vault opens to the vault's full height at the vault's wall, under a
   * lintel. The simulation only uses it to keep the camera on the hero's side of tall walls.
   */
  headroom?: number[];
  /**
   * The floor of each rectangle, by index into `rects` (see `Floor`); level with `DUNGEON_FLOOR`
   * where it is not given. Where rectangles overlap their floors agree, so every point of floor has
   * one height, and a way through is walked without a step. Where two rectangles only touch, edge
   * to edge, at different heights, the edge is a drop: seen and shot across, never walked over.
   */
  floors?: Floor[];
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

/**
 * How high a rectangle's floor stands above `DUNGEON_FLOOR`, in metres: level all over, or a
 * slope along x or z that climbs from `ya` at `a` to `yb` at `b` (world coordinates along that
 * axis) and stays level beyond either end, so a slope's rectangle can run on into the landings at
 * its ends. Heights in between are a straight line. A slope is drawn as a flight of steps unless it
 * is `smooth`; everyone walks it as a ramp, the treads no more than half a riser off.
 */
export type Floor = number | { along: 'x' | 'z'; a: number; b: number; ya: number; yb: number; smooth?: boolean };

/** The steepest a slope may climb: rise over run. */
export const MAX_SLOPE = 0.6;

/** Dungeons start here on the x axis, far past the world's edge. */
export const DUNGEON_X = 2600;
/** The floor every dungeon stands on. */
export const DUNGEON_FLOOR = 2;
/** How high a dungeon's walls stand, and the rock over them, unless a room is given more headroom. */
export const WALL_H = 4.5;

/** A rectangle of floor as [x0, z0, x1, z1], in whole metres. */
export type Box = [number, number, number, number];

/**
 * A dungeon's layout, in metres from the entrance hall's centre: its rooms and corridors as
 * [x0, z0, x1, z1], and where its packs, lieutenants and boss wait, in the order their `Tiers`
 * give levels. Every plan starts with the same entrance hall, whose west wall holds the way out.
 * Neighbouring rectangles overlap by at least 3 m, so anyone up to 1.5 m wide can pass between them.
 * A list of rectangles in place of one is a single room of that shape (see `DungeonDef.rooms`), and
 * `{ room, headroom }` gives a room a ceiling higher than `WALL_H` (see `DungeonDef.headroom`).
 * `floor` raises or sinks a room's floor, and `ramp` makes it a flight of steps (see `Floor`, in
 * metres from the hall's centre like the rest); the entrance hall stays level with `DUNGEON_FLOOR`.
 * Corners must not touch without overlapping, or sight and the map would leak through them; edges
 * may touch only where one floor stands at least `LEDGE` above the other, a drop.
 */
interface Plan {
  rects: (Box | Box[] | Room)[];
  packs: [number, number][];
  minis: [number, number][];
  boss: [number, number];
  /** the boss chamber's centrepiece: x, z and facing */
  seat: [number, number, number];
}

/** A room with more than its shape: a ceiling of its own, a raised or sunken floor, or a flight of steps. */
interface Room {
  room: Box | Box[];
  headroom?: number;
  floor?: number;
  ramp?: { along: 'x' | 'z'; a: number; b: number; ya: number; yb: number; smooth?: boolean };
}

/** The least drop at an edge where two rectangles touch, so it reads as a ledge and never as a stumble. */
export const LEDGE = 1;

const HALL: Box = [-10, -10, 10, 10];
const isBox = (e: Box | Box[]): e is Box => typeof e[0] === 'number';

/**
 * A curved burrow for a plan: squares `w` metres across, laid at most `step` metres apart along an
 * arc round (cx, cz) of radius r, from angle a0 to a1 (0 along +x, π/2 along +z). Each overlaps
 * the next by at least 3 m both ways, so anyone can pass. Put the list in a plan's `rects` as one
 * entry to make it a single room.
 */
export function arc(cx: number, cz: number, r: number, a0: number, a1: number, w = 7, step = 3): Box[] {
  const n = Math.max(1, Math.ceil((Math.abs(a1 - a0) * r) / step));
  const out: Box[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const x0 = Math.round(cx + Math.cos(a) * r - w / 2), z0 = Math.round(cz + Math.sin(a) * r - w / 2);
    const last = out[out.length - 1];
    if (!last || last[0] !== x0 || last[1] !== z0) out.push([x0, z0, x0 + w, z0 + w]);
  }
  return out;
}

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
  const rects: Rect[] = [], rooms: number[] = [], headroom: number[] = [], floors: Floor[] = [];
  plan.rects.forEach((entry, room) => {
    const e: Room = Array.isArray(entry) ? { room: entry } : entry;
    const r = e.ramp;
    const floor: Floor = r ? { ...r, a: r.a + (r.along === 'x' ? ox : oz), b: r.b + (r.along === 'x' ? ox : oz) } : e.floor ?? 0;
    if (room === 0 && floor !== 0) throw new Error(`${name}: the entrance hall must stand on the dungeon's floor`);
    for (const [x0, z0, x1, z1] of isBox(e.room) ? [e.room] : e.room) {
      rects.push({ x0: x0 + ox, z0: z0 + oz, x1: x1 + ox, z1: z1 + oz });
      rooms.push(room);
      headroom.push(e.headroom ?? WALL_H);
      floors.push(floor);
    }
  });
  const at = ([x, z]: [number, number]) => ({ x: x + ox, z: z + oz });
  const spawns: DungeonSpawn[] = [
    ...plan.packs.map((p, i): DungeonSpawn => ({ kind: 'pack', ...at(p), mobs: t.pack[i], level: tiers.packs[i] })),
    ...plan.minis.map((p, i): DungeonSpawn => ({ kind: 'mini', ...at(p), boss: t.mini[i][0], mobs: t.mini[i][2], level: tiers.minis[i] })),
    { kind: 'boss', ...at(plan.boss), boss: t.boss[0], mobs: t.boss[1], level: tiers.boss },
  ];
  const [sx, sz, sry] = plan.seat;
  const d: DungeonDef & { realm: RealmId } = { id, realm, name, theme, levels: [Math.min(...tiers.packs), tiers.boss], blurb, ox, oz, rects, spawns, seat: { x: sx + ox, z: sz + oz, ry: sry }, pieces: [] };
  if (rooms.some((room, i) => room !== i)) d.rooms = rooms;
  if (headroom.some((h) => h !== WALL_H)) d.headroom = headroom;
  if (floors.some((f) => f !== 0)) d.floors = floors;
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

/**
 * A trial plan for developers, not a place in the game: a burrow curving away from the hall into a
 * chamber that splits round a solid core of rock, with a way round either side to the far door,
 * and an antechamber and a den beyond. The burrow is one room of many squares, and the chamber,
 * both ways round and all, is another. The antechamber stands higher than the passages, and the den
 * is a vault three times their height, reached up a low passage. The antechamber's pack stays hidden until someone stands in
 * the far lobe and looks through the door. Open it with `?trial` (see `openTrials`) to try new
 * kinds of plan before building them into a real dungeon.
 */
const LOOPS: Plan = {
  rects: [
    HALL,
    arc(8, 40, 36, -Math.PI / 2, 0), // the burrow, curving north
    [[24, 38, 76, 52], [26, 46, 36, 74], [64, 46, 74, 74], [24, 70, 76, 86]], // the near lobe, the ways round the core, the far lobe
    [47, 83, 53, 92], { room: [38, 89, 62, 105], headroom: 8 }, // through the far door to the antechamber
    [47, 102, 53, 112], { room: [36, 109, 64, 132], headroom: 14 }, // up a low passage into the den, a vault three times its height
  ],
  packs: [[30, 44], [50, 97]],
  minis: [],
  boss: [50, 118],
  seat: [50, 129, Math.PI],
};

/**
 * A second trial plan, for floors at different heights: from the hall, a flight of steps down into a
 * crypt; up another flight out of it to a landing, and back along a gallery that looks down into the
 * crypt over a drop; then out along a raised causeway between two sunken pits to the boss's dais.
 * The pits are only to be looked into: their edges are drops, and nobody walks into them.
 */
const LEVELS: Plan = {
  rects: [
    HALL,
    [7, -3, 24, 3], // a passage east
    { room: [21, -3, 36, 3], ramp: { along: 'x', a: 24, b: 32, ya: 0, yb: -4 } }, // steps down
    { room: [33, -14, 55, 12], floor: -4, headroom: 10 }, // the crypt, vaulted, its ceiling level with the gallery's
    { room: [52, -3, 67, 3], ramp: { along: 'x', a: 55, b: 63, ya: -4, yb: 0 } }, // steps up
    [64, -6, 76, 26], // the landing
    { room: [33, 12, 67, 18], headroom: 6 }, // the gallery, over a drop into the crypt
    { room: [48, 15, 54, 46], headroom: 5 }, // the causeway
    { room: [36, 21, 48, 40], floor: -3, headroom: 8 }, // the pits either side, to look into
    { room: [54, 21, 63, 40], floor: -3, headroom: 8 },
    { room: [38, 43, 64, 62], headroom: 8 }, // the dais
  ],
  packs: [[44, -1], [70, 14]],
  minis: [],
  boss: [51, 53],
  seat: [51, 59, Math.PI],
};

/** Trial plans: never in `DUNGEONS` until `openTrials` puts them there. */
export const TRIAL_DUNGEONS = [
  build('trial_loops', 1, 'The Trial Burrow', 'grove', 'A developer’s trial: a curved burrow, a chamber round a core of rock, and two ways to the far door.', LOOPS, {
    pack: [['spider', 'spider', 'sprite'], ['wisp', 'wisp', 'sprite']],
    mini: [],
    boss: ['bog_king', []],
  }, { ox: DUNGEON_X, oz: -STARTER_Z, tiers: { packs: [7, 8], minis: [], boss: 9 }, starter: true }),
  build('trial_levels', 0, 'The Trial Steps', 'crypt', 'A developer’s trial: steps down into a crypt, a gallery over a drop, and a causeway between two pits.', LEVELS, {
    pack: [['brigand', 'brigand', 'rat'], ['brigand_archer', 'brigand', 'rat']],
    mini: [],
    boss: ['mother_coin', []],
  }, { ox: DUNGEON_X + 600, oz: -STARTER_Z, tiers: { packs: [7, 8], minis: [], boss: 9 }, starter: true }),
];

/** Let the trial plans be entered, as if they were dungeons (`?trial`, for developers). */
export function openTrials() {
  for (const d of TRIAL_DUNGEONS) if (!DUNGEONS.includes(d)) DUNGEONS.push(d);
}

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
/** Is the floor level all round a point, out to `r`: no slope and no drop under anything standing there? */
function level(d: DungeonDef, x: number, z: number, r: number) {
  if (!d.floors) return true;
  const y = floorAt(d, x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (Math.abs(floorAt(d, x + Math.cos(a) * r, z + Math.sin(a) * r) - y) > 1e-6) return false;
  }
  return d.floors.every((f, i) => typeof f === 'number' || !inside(d.rects[i], x, z, -r));
}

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
    && Math.hypot(d.seat.x - x, d.seat.z - z) > r + 8
    && level(d, x, z, r + 0.5);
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

/** An opening between two rectangles: where they overlap, and its centre, which routes aim for. */
export interface Door { a: number; b: number; x: number; z: number }

/** Size of the buckets that find the rectangles over a point without looking at all of them. */
const BUCKET = 8;

/**
 * What a dungeon's plan implies, worked out once and kept: which room each rectangle belongs to,
 * the doors between rectangles, the shortest way between every pair of doors, and buckets of
 * rectangles by position. Movement, sight and routing then do a bounded amount of work per call
 * however many rectangles a curved burrow is made of.
 */
export interface Layout {
  /** the room of each rectangle, numbered 0 up in order of first appearance */
  room: Int32Array;
  rooms: number;
  /** the rectangles of each room */
  members: number[][];
  doors: Door[];
  /** the doors on each rectangle */
  byRect: number[][];
  /** shortest walk between doors i and j at [i * doors + j], and the door after i on it */
  dist: Float64Array;
  next: Int32Array;
  minX: number; minZ: number; bw: number; bh: number;
  buckets: number[][];
  /** the most headroom any rectangle has */
  tallest: number;
  /** whether any floor is raised, sunk or sloped (see `DungeonDef.floors`) */
  elevated: boolean;
}

const layouts = new WeakMap<DungeonDef, Layout>();
const NONE: number[] = [];

export function layout(d: DungeonDef): Layout {
  let L = layouts.get(d);
  if (L) return L;
  const n = d.rects.length;
  const room = new Int32Array(n);
  const ids = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const key = d.rooms?.[i] ?? i;
    if (!ids.has(key)) ids.set(key, ids.size);
    room[i] = ids.get(key)!;
  }
  const members: number[][] = Array.from({ length: ids.size }, () => []);
  for (let i = 0; i < n; i++) members[room[i]].push(i);
  const doors: Door[] = [];
  const byRect: number[][] = d.rects.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const o = overlap(d.rects[i], d.rects[j]);
      if (!o) continue;
      byRect[i].push(doors.length);
      byRect[j].push(doors.length);
      doors.push({ a: i, b: j, x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2 });
    }
  // every door to every other, through the rectangles they share (Floyd–Warshall: a few hundred
  // thousand steps at most, once per dungeon)
  const N = doors.length;
  const dist = new Float64Array(N * N).fill(Infinity);
  const next = new Int32Array(N * N).fill(-1);
  for (let i = 0; i < N; i++) { dist[i * N + i] = 0; next[i * N + i] = i; }
  for (const list of byRect)
    for (const i of list)
      for (const j of list) {
        if (i === j) continue;
        const w = Math.hypot(doors[i].x - doors[j].x, doors[i].z - doors[j].z);
        if (w < dist[i * N + j]) { dist[i * N + j] = w; next[i * N + j] = j; }
      }
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const ik = dist[i * N + k];
      if (ik === Infinity) continue;
      for (let j = 0; j < N; j++) {
        const v = ik + dist[k * N + j];
        if (v < dist[i * N + j] - 1e-9) { dist[i * N + j] = v; next[i * N + j] = next[i * N + k]; }
      }
    }
  const minX = Math.floor(Math.min(...d.rects.map((r) => r.x0))), minZ = Math.floor(Math.min(...d.rects.map((r) => r.z0)));
  const bw = Math.floor((Math.max(...d.rects.map((r) => r.x1)) - minX) / BUCKET) + 1;
  const bh = Math.floor((Math.max(...d.rects.map((r) => r.z1)) - minZ) / BUCKET) + 1;
  const buckets: number[][] = Array.from({ length: bw * bh }, () => []);
  d.rects.forEach((r, i) => {
    for (let k = Math.floor((r.z0 - minZ) / BUCKET); k <= Math.floor((r.z1 - minZ) / BUCKET); k++)
      for (let c = Math.floor((r.x0 - minX) / BUCKET); c <= Math.floor((r.x1 - minX) / BUCKET); c++) buckets[k * bw + c].push(i);
  });
  L = { room, rooms: ids.size, members, doors, byRect, dist, next, minX, minZ, bw, bh, buckets, tallest: Math.max(WALL_H, ...(d.headroom ?? [])), elevated: !!d.floors };
  layouts.set(d, L);
  return L;
}

/** The rectangles that might hold a point: every one that does is among them. */
function near(d: DungeonDef, x: number, z: number): number[] {
  const L = layout(d);
  const c = Math.floor((x - L.minX) / BUCKET), k = Math.floor((z - L.minZ) / BUCKET);
  return c < 0 || k < 0 || c >= L.bw || k >= L.bh ? NONE : L.buckets[k * L.bw + c];
}

/** The rectangles a point lies in (edges included), by index. */
export function rectsAt(d: DungeonDef, x: number, z: number, m = 0): number[] {
  return near(d, x, z).filter((i) => inside(d.rects[i], x, z, m));
}

/** The room a point lies in, or -1 in the rock. */
export function roomAt(d: DungeonDef, x: number, z: number): number {
  const i = near(d, x, z).find((j) => inside(d.rects[j], x, z));
  return i === undefined ? -1 : layout(d).room[i];
}

/** How high the ceiling stands over a point of floor (the highest of the rectangles over it), or 0 in the rock. */
export function headroomAt(d: DungeonDef, x: number, z: number): number {
  let h = 0;
  for (const i of near(d, x, z)) if (inside(d.rects[i], x, z)) h = Math.max(h, d.headroom?.[i] ?? WALL_H);
  return h;
}

/** The height of a floor over a point, above `DUNGEON_FLOOR` (a slope's own line, run on past its rectangle's edges). */
export function floorOf(f: Floor, x: number, z: number): number {
  if (typeof f === 'number') return f;
  const t = (f.along === 'x' ? x : z) - f.a, span = f.b - f.a;
  const u = span === 0 ? 1 : Math.min(1, Math.max(0, t / span));
  return f.ya + (f.yb - f.ya) * u;
}

/**
 * How high the floor stands over a point, in metres above `DUNGEON_FLOOR`: 0 in a dungeon of level
 * floors. Over overlapping rectangles the floors agree (`checkPlan` sees to it), and on an edge where
 * two only touch, the higher counts. In the rock, the floor of the nearest rectangle, so whatever is
 * set into a wall stands on the floor in front of it.
 */
export function floorAt(d: DungeonDef, x: number, z: number): number {
  const fl = d.floors;
  if (!fl) return 0;
  let y = -Infinity;
  for (const i of near(d, x, z)) if (inside(d.rects[i], x, z)) y = Math.max(y, floorOf(fl[i], x, z));
  if (y > -Infinity) return y;
  let best = Infinity;
  d.rects.forEach((r, i) => {
    const cx = Math.min(r.x1, Math.max(r.x0, x)), cz = Math.min(r.z1, Math.max(r.z0, z));
    const dd = (cx - x) ** 2 + (cz - z) ** 2;
    if (dd < best) { best = dd; y = floorOf(fl[i], cx, cz); }
  });
  return y;
}

/**
 * Is there nothing solid on the straight line from a to b, in three dimensions? The rock around
 * the rooms stands `WALL_H` high; a room with more headroom has walls up to its ceiling, a shell of
 * rock round them above the rock's level, and a lintel over each lower passage into it. The camera
 * keeps the line from the hero to itself clear, so tall walls never come between them. Like the
 * renderer, it works in one-metre cells.
 */
export function viewClear(d: DungeonDef, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
  // the height of what stands in a cell: a floor's walls reach its ceiling; rock (negative) its level
  const top = (x: number, z: number) => {
    const cx = Math.floor(x) + 0.5, cz = Math.floor(z) + 0.5, h = headroomAt(d, cx, cz);
    return h > 0 ? DUNGEON_FLOOR + floorAt(d, cx, cz) + h : -(DUNGEON_FLOOR + WALL_H);
  };
  // and the floor it stands on
  const bottom = (x: number, z: number) => DUNGEON_FLOOR + floorAt(d, Math.floor(x) + 0.5, Math.floor(z) + 0.5);
  let ci = Math.floor(ax), ck = Math.floor(az), ct = top(ax, az), cb = bottom(ax, az);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t;
    const ni = Math.floor(x), nk = Math.floor(z);
    if (ni === ci && nk === ck) continue;
    const nt = top(x, z), nb = bottom(x, z);
    // into or out of the rock: a wall up to the taller of the room's ceiling and the rock
    if (ct < 0 || nt < 0) { if (y < Math.max(Math.abs(ct), Math.abs(nt))) return false; }
    // between floors of different heights: the face of a drop, the lintel, and the shell above the lower ceiling
    else if (y < Math.max(cb, nb) - 0.3 || (y > Math.min(ct, nt) && y < Math.max(ct, nt))) return false;
    ci = ni; ck = nk; ct = nt; cb = nb;
  }
  return true;
}

function walkableRooms(d: DungeonDef, x: number, z: number, radius = 0): boolean {
  for (const i of near(d, x, z)) if (inside(d.rects[i], x, z, radius)) return true;
  return false;
}
const clearOf = (p: Piece, x: number, z: number, radius: number) => (p.x - x) ** 2 + (p.z - z) ** 2 >= (p.r + radius) ** 2;

/** Can something of this radius stand here? */
export function walkable(d: DungeonDef, x: number, z: number, radius = 0): boolean {
  return walkableRooms(d, x, z, radius) && d.pieces.every((p) => clearOf(p, x, z, radius));
}

/**
 * Does the straight line from a to b stay on the floor all the way? Exact: each rectangle covers
 * a stretch of the line, and those stretches must join up from end to end, so no corner of rock,
 * however thin, is seen or shot past.
 */
export function openLine(d: DungeonDef, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az;
  const lox = Math.min(ax, bx), hix = Math.max(ax, bx), loz = Math.min(az, bz), hiz = Math.max(az, bz);
  const spans: number[] = [];
  for (const r of d.rects) {
    if (r.x1 < lox || r.x0 > hix || r.z1 < loz || r.z0 > hiz) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-12) { if (ax < r.x0 || ax > r.x1) continue; }
    else {
      const u = (r.x0 - ax) / dx, v = (r.x1 - ax) / dx;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    if (Math.abs(dz) < 1e-12) { if (az < r.z0 || az > r.z1) continue; }
    else {
      const u = (r.z0 - az) / dz, v = (r.z1 - az) / dz;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 <= t1) spans.push(t0, t1);
  }
  // join the stretches from a onward
  let reach = 0;
  for (let grew = true; grew && reach < 1;) {
    grew = false;
    for (let i = 0; i < spans.length; i += 2)
      if (spans[i] <= reach + 1e-9 && spans[i + 1] > reach) { reach = spans[i + 1]; grew = true; }
  }
  return reach >= 1 - 1e-9;
}

/** Nothing but open floor between two points (low furniture can be seen over; pillars can't). */
export function los(d: DungeonDef, ax: number, az: number, bx: number, bz: number): boolean {
  if (!openLine(d, ax, az, bx, bz)) return false;
  for (const p of d.pieces) if (p.kind === 'pillar' && segmentNear(ax, az, bx, bz, p.x, p.z) < p.r) return false;
  return true;
}

/** How close the segment a–b passes to (px, pz). */
function segmentNear(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}

/** The longest step `slide` takes at once: a leap or a long frame is cut into steps this long, so nothing passes through a thin wall or a corner. */
const STEP = 0.5;

/**
 * Move something of radius r from (x, z) toward (nx, nz): it slides round pieces and along walls,
 * and stops rather than ending up inside either.
 */
export function slide(d: DungeonDef, x: number, z: number, nx: number, nz: number, r: number): { x: number; z: number } {
  const n = Math.ceil(Math.hypot(nx - x, nz - z) / STEP);
  if (n <= 1) return slideStep(d, x, z, nx, nz, r);
  const sx = (nx - x) / n, sz = (nz - z) / n;
  let p = { x, z };
  for (let i = 0; i < n; i++) p = slideStep(d, p.x, p.z, p.x + sx, p.z + sz, r);
  return p;
}

function slideStep(d: DungeonDef, x: number, z: number, nx: number, nz: number, r: number): { x: number; z: number } {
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

const IN = 1.5;
/** Standing this close to a doorway's middle is standing in it. */
const ON_DOOR = 0.3;

/** The next point to walk to on the way from (x, z) to (tx, tz): a doorway, the target itself, or a step round a piece in the way. */
export function route(d: DungeonDef, x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const w = routeRooms(d, x, z, tx, tz);
  return around(d, x, z, w.x, w.z) ?? w;
}

/** The rectangle two doors both open onto. */
const shared = (p: Door, q: Door) => (p.a === q.a || p.a === q.b ? p.a : p.b);

function routeRooms(d: DungeonDef, x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const L = layout(d);
  // a rectangle counts as entered only once we are well inside it, so nobody cuts a corner on the
  // way to the next doorway (a doorway's centre is always this far inside both its rectangles)
  const deep = rectsAt(d, x, z, IN);
  const from = deep.length ? deep : rectsAt(d, x, z);
  const goal = rectsAt(d, tx, tz);
  if (!from.length || !goal.length || from.some((i) => goal.includes(i))) return { x: tx, z: tz };
  // the shortest walk: out through one of our doors, door to door, in through one of the goal's
  const N = L.doors.length;
  let best = Infinity, bu = -1, bv = -1, bg = -1;
  for (const f of from)
    for (const u of L.byRect[f]) {
      const du = Math.hypot(L.doors[u].x - x, L.doors[u].z - z);
      for (const g of goal)
        for (const v of L.byRect[g]) {
          const c = du + L.dist[u * N + v] + Math.hypot(tx - L.doors[v].x, tz - L.doors[v].z);
          if (c < best) { best = c; bu = u; bv = v; bg = g; }
        }
    }
  if (bu < 0) return { x: tx, z: tz };
  const path = [bu];
  while (path[path.length - 1] !== bv) path.push(L.next[path[path.length - 1] * N + bv]);
  // the first door on it whose far side we are not already well inside, and that we are not
  // standing in already (a doorway narrower than the margin is never "well inside" its far side)
  for (let k = 0; k < path.length; k++) {
    const door = L.doors[path[k]];
    const into = k + 1 < path.length ? shared(door, L.doors[path[k + 1]]) : bg;
    if (!inside(d.rects[into], x, z, IN) && Math.hypot(door.x - x, door.z - z) > ON_DOOR) return { x: door.x, z: door.z };
  }
  return { x: tx, z: tz };
}

/** Where a group arrives and the portal out stands. */
export const startOf = (d: DungeonDef) => ({ x: d.ox - 4, z: d.oz, facing: 0 });

// furnished last: placing pieces needs the helpers above
for (const d of [...DUNGEONS, ...TRIAL_DUNGEONS]) d.pieces = furnish(d);
