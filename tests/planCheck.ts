/**
 * Checks any dungeon plan can be held to, old or new: run `checkPlan` on a new plan (see the trial
 * in tests/loops.test.ts) and expect no problems. It walks the plan the way the game does, by
 * `route`, `walkable` and sight, so a plan that passes is one a party can use.
 */
import { LEDGE, MAX_SLOPE, dungeonAt, floorOf, layout, openLine, rectsAt, route, startOf, walkable, type DungeonDef } from '../src/game/dungeon';

/** The broadest monster or companion that must fit through every opening. */
export const BROAD = 1.2;
/** How many rooms the roof can track, and how many may overlap at one spot (src/render/dungeons.ts). */
const MAX_ROOMS = 64, MAX_OVER = 3;

/** Walk from a to b by `route` alone, keeping `radius` clear of the walls; true on arrival. */
export function walk(d: DungeonDef, ax: number, az: number, bx: number, bz: number, radius = BROAD, path?: { x: number; z: number }[]) {
  let x = ax, z = az;
  for (let i = 0; i < 8000; i++) {
    if (Math.hypot(bx - x, bz - z) < 1) return true;
    const wp = route(d, x, z, bx, bz);
    const dd = Math.hypot(wp.x - x, wp.z - z);
    x += ((wp.x - x) / dd) * Math.min(0.5, dd);
    z += ((wp.z - z) / dd) * Math.min(0.5, dd);
    path?.push({ x, z });
    if (!walkable(d, x, z, radius)) return false;
  }
  return false;
}

/** Points spread over a rectangle, half a metre in from its edges. */
function spread(r: { x0: number; z0: number; x1: number; z1: number }) {
  const out: [number, number][] = [];
  const nx = Math.max(1, Math.round((r.x1 - r.x0) / 3)), nz = Math.max(1, Math.round((r.z1 - r.z0) / 3));
  for (let i = 0; i <= nx; i++)
    for (let k = 0; k <= nz; k++) out.push([r.x0 + 0.5 + ((r.x1 - r.x0 - 1) * i) / nx, r.z0 + 0.5 + ((r.z1 - r.z0 - 1) * k) / nz]);
  return out;
}

/** Everything wrong with a plan, as sentences; none for a good one. The dungeon must be in `DUNGEONS` (see `openTrials`). */
export function checkPlan(d: DungeonDef): string[] {
  const out: string[] = [];
  const L = layout(d);
  const at = (x: number, z: number) => `${+(x - d.ox).toFixed(1)}, ${+(z - d.oz).toFixed(1)}`;
  // the renderer and the map draw the plan on a one-metre grid: whole metres keep them on the walls
  d.rects.forEach((r, i) => {
    if (![r.x0, r.z0, r.x1, r.z1].every(Number.isInteger)) out.push(`rectangle ${i} is not in whole metres`);
    if (r.x1 <= r.x0 || r.z1 <= r.z0) out.push(`rectangle ${i} is empty`);
    for (const [x, z] of [[r.x0 + 0.5, r.z0 + 0.5], [r.x1 - 0.5, r.z1 - 0.5]]) if (dungeonAt(x, z) !== d) out.push(`rectangle ${i} reaches out of the dungeon's bounds`);
  });
  // floors: slopes no steeper than people can walk
  const fl = (i: number, x: number, z: number) => floorOf(d.floors?.[i] ?? 0, x, z);
  d.floors?.forEach((f, i) => {
    if (typeof f === 'number') return;
    if (f.a === f.b || Math.abs(f.yb - f.ya) / Math.abs(f.b - f.a) > MAX_SLOPE + 1e-9) out.push(`rectangle ${i}'s slope is steeper than ${MAX_SLOPE}`);
  });
  // wherever two rectangles meet, the broadest can stand: no corners touching, no slits to see
  // through, and one floor; where they only touch along an edge, it is a drop
  for (let i = 0; i < d.rects.length; i++)
    for (let j = i + 1; j < d.rects.length; j++) {
      const a = d.rects[i], b = d.rects[j];
      const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), z0 = Math.max(a.z0, b.z0), z1 = Math.min(a.z1, b.z1);
      if (x0 > x1 || z0 > z1) continue;
      if (x0 === x1 && z0 === z1) { out.push(`rectangles ${i} and ${j} touch only at a corner, at ${at(x0, z0)}`); continue; }
      if (x0 === x1 || z0 === z1) {
        // edge to edge: a drop all along, or else other rectangles over the seam (as in a curved burrow)
        if (walkable(d, (x0 + x1) / 2, (z0 + z1) / 2, BROAD)) continue;
        for (let t = 0; t <= 1; t += 0.05) {
          const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
          if (Math.abs(fl(i, x, z) - fl(j, x, z)) < LEDGE) { out.push(`rectangles ${i} and ${j} touch with no drop between them, at ${at(x, z)}`); break; }
        }
        continue;
      }
      if (!walkable(d, (x0 + x1) / 2, (z0 + z1) / 2, BROAD)) out.push(`rectangles ${i} and ${j} meet in a gap too narrow to pass, at ${at((x0 + x1) / 2, (z0 + z1) / 2)}`);
      check: for (let x = x0; x <= x1; x += 0.5)
        for (let z = z0; z <= z1; z += 0.5)
          if (Math.abs(fl(i, x, z) - fl(j, x, z)) > 1e-6) { out.push(`rectangles ${i} and ${j} overlap with floors at different heights, at ${at(x, z)}`); break check; }
    }
  // what the roof can track
  if (L.rooms > MAX_ROOMS) out.push(`${L.rooms} rooms, more than the roof's ${MAX_ROOMS}`);
  for (const r of d.rects)
    for (let x = r.x0 + 0.5; x < r.x1; x++)
      for (let z = r.z0 + 0.5; z < r.z1; z++) {
        const over = new Set(d.rects.flatMap((q, j) => (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 ? [L.room[j]] : [])));
        if (over.size > MAX_OVER) { out.push(`${over.size} rooms over ${at(x, z)}`); x = r.x1; break; }
      }
  // each room is one space: its rectangles join up
  L.members.forEach((list, room) => {
    const reached = new Set([list[0]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const j of list) if (!reached.has(j) && L.doors.some((dr) => (dr.a === j && reached.has(dr.b)) || (dr.b === j && reached.has(dr.a)))) { reached.add(j); grew = true; }
    }
    if (reached.size < list.length) out.push(`room ${room}'s rectangles do not join up`);
  });
  // where people stand: on open floor, with room for the boss and the way out
  const s = startOf(d);
  if (!walkable(d, s.x, s.z, BROAD)) out.push('the party arrives in the rock');
  if (!walkable(d, s.x - 4, s.z, 1)) out.push('the way out stands in the rock');
  for (const sp of d.spawns) if (!walkable(d, sp.x, sp.z, 1)) out.push(`the ${sp.kind} at ${at(sp.x, sp.z)} is not on open floor`);
  if (!walkable(d, d.seat.x, d.seat.z, 2)) out.push('the boss chamber\'s centrepiece stands in the rock');
  // every doorway and every spawn can be walked to from the door by the broadest, and back
  for (const dr of L.doors) if (!walk(d, s.x, s.z, dr.x, dr.z)) out.push(`the doorway at ${at(dr.x, dr.z)} cannot be reached`);
  for (const sp of d.spawns) {
    if (!walk(d, s.x, s.z, sp.x, sp.z)) out.push(`the ${sp.kind} at ${at(sp.x, sp.z)} cannot be reached`);
    if (!walk(d, sp.x, sp.z, s.x, s.z)) out.push(`there is no way back from the ${sp.kind} at ${at(sp.x, sp.z)}`);
    // a room is revealed whole, so nothing in it may wait round a corner of rock from part of it
    const room = L.room[rectsAt(d, sp.x, sp.z)[0]];
    for (const j of L.members[room] ?? []) if (!spread(d.rects[j]).some(([x, z]) => openLine(d, x, z, sp.x, sp.z))) out.push(`the ${sp.kind} at ${at(sp.x, sp.z)} is hidden from part of its own room`);
  }
  return out;
}
