import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DUNGEONS, DUNGEON_FLOOR, MAX_SLOPE, TRIAL_DUNGEONS, floorAt, layout, los, openTrials, rectsAt, route, slide, startOf, viewClear, walkable } from '../src/game/dungeon';
import { buildOne } from '../src/render/dungeons';
import { World } from '../src/game/world';
import { Geo } from '../src/game/geo';
import { classFor } from '../src/game/data';
import { BUILDS, autoSpec } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { checkPlan, walk } from './planCheck';

openTrials();
const T = TRIAL_DUNGEONS.find((d) => d.id === 'trial_levels')!;
/** A point in the trial, in metres from its entrance hall's centre. */
const P = (x: number, z: number) => ({ x: T.ox + x, z: T.oz + z });
const F = (x: number, z: number) => floorAt(T, P(x, z).x, P(x, z).z);
const Y0 = DUNGEON_FLOOR;
const old = DUNGEONS.filter((d) => !(TRIAL_DUNGEONS as typeof DUNGEONS).includes(d));

/** Walk from a to b by `route`, half a metre at a time, and the floor under each step. */
function path(ax: number, az: number, bx: number, bz: number) {
  const a = P(ax, az), b = P(bx, bz), pts: { x: number; z: number }[] = [a];
  expect(walk(T, a.x, a.z, b.x, b.z, 0.6, pts), `${ax}, ${az} to ${bx}, ${bz}`).toBe(true);
  return pts;
}

describe('floors', () => {
  it('stay level with the dungeon floor wherever a plan does not raise them', () => {
    const geo = new Geo(5);
    for (const d of old) {
      expect(d.floors).toBeUndefined();
      expect(layout(d).elevated).toBe(false);
      for (const r of d.rects) {
        expect(floorAt(d, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)).toBe(0);
        expect(geo.height((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)).toBe(DUNGEON_FLOOR);
      }
    }
  });

  it('passes the plan checks, the hall level with the old floor', () => {
    expect(checkPlan(T)).toEqual([]);
    expect(F(0, 0)).toBe(0);
    expect(walkable(T, startOf(T).x, startOf(T).z, 1.2)).toBe(true);
  });

  it('are held to by the plan checks: no slope too steep, one floor where rectangles overlap, a drop where they touch', () => {
    const fl = T.floors!;
    const with_ = (i: number, f: (typeof fl)[number]) => checkPlan({ ...T, floors: fl.map((g, j) => (j === i ? f : g)) }).join('\n');
    const steps = fl[2] as Exclude<(typeof fl)[number], number>;
    expect(with_(2, { ...steps, yb: -8 })).toContain('rectangle 2\'s slope is steeper');
    expect(with_(3, -3)).toContain('rectangles 2 and 3 overlap with floors at different heights');
    expect(with_(8, 0)).toContain('rectangles 7 and 8 touch with no drop between them');
  });

  it('slope down into the crypt and up out of it, meeting the landings at their own height', () => {
    expect(F(20, 0)).toBe(0); // the passage
    expect(F(28, 0)).toBeCloseTo(-2); // halfway down
    expect(F(34, 0)).toBe(-4); // the foot of the steps, in the crypt
    expect(F(45, 0)).toBe(-4);
    expect(F(59, 0)).toBeCloseTo(-2);
    expect(F(70, 0)).toBe(0); // the landing
    expect(F(45, 15)).toBe(0); // the gallery over the crypt
    expect(F(42, 30)).toBe(-3); // a pit
    expect(F(51, 30)).toBe(0); // the causeway between them
  });

  it('are walked from the hall to the boss and back without a step higher than the slope allows', () => {
    const boss = T.spawns.find((s) => s.kind === 'boss')!;
    for (const pts of [path(0, 0, boss.x - T.ox, boss.z - T.oz), path(boss.x - T.ox, boss.z - T.oz, 0, 0)]) {
      let lowest = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = floorAt(T, pts[i - 1].x, pts[i - 1].z), b = floorAt(T, pts[i].x, pts[i].z);
        const run = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        expect(Math.abs(b - a), `at ${(pts[i].x - T.ox).toFixed(1)}, ${(pts[i].z - T.oz).toFixed(1)}`).toBeLessThanOrEqual(run * MAX_SLOPE + 1e-9);
        lowest = Math.min(lowest, b);
      }
      expect(lowest).toBe(-4); // through the crypt: the only way on
    }
  });

  it('turn a drop into an edge nobody walks over, either way', () => {
    // from the crypt toward the gallery above it, and back down
    const up = P(45, 10), down = P(45, 14);
    expect(slide(T, up.x, up.z, up.x, up.z + 4, 0.55).z).toBeLessThanOrEqual(P(0, 12).z - 0.55 + 1e-9);
    expect(slide(T, down.x, down.z, down.x, down.z - 4, 0.55).z).toBeGreaterThanOrEqual(P(0, 12).z + 0.55 - 1e-9);
    // off either side of the causeway, in one long leap or many short steps
    const lane = P(51, 30);
    for (const dx of [-6, 6]) {
      let q = { ...lane };
      for (let i = 0; i < 20; i++) q = slide(T, q.x, q.z, q.x + dx / 10, q.z, 0.4);
      expect(F(q.x - T.ox, q.z - T.oz)).toBe(0);
      expect(F(slide(T, lane.x, lane.z, lane.x + dx, lane.z, 0.4).x - T.ox, 30)).toBe(0);
    }
    // nobody is ever walkable straddling a drop
    expect(walkable(T, P(48, 30).x, P(48, 30).z, 0.3)).toBe(false);
    expect(walkable(T, P(45, 12).x, P(45, 12).z, 0.3)).toBe(false);
  });

  it('send the way from the crypt to the gallery round by the steps, never up the drop', () => {
    const pts = path(45, 6, 45, 15);
    expect(pts.length * 0.5).toBeGreaterThan(40);
    expect(Math.max(...pts.map((p) => p.x - T.ox))).toBeGreaterThan(60); // out by the east steps
  });

  it('are seen and shot across, from a ledge down to the floor below and back', () => {
    for (const [a, b] of [[[45, 15], [45, 0]], [[51, 30], [42, 30]], [[51, 30], [58, 30]]] as [number, number][][]) {
      expect(los(T, P(a[0], a[1]).x, P(a[0], a[1]).z, P(b[0], b[1]).x, P(b[0], b[1]).z)).toBe(true);
    }
  });

  it('keep the camera off the far side of a drop\'s face, but not over it', () => {
    const hero = P(45, 15), below = P(45, 11);
    // from the gallery, a view from under its lip (in the crypt, below the gallery's floor) is hidden
    expect(viewClear(T, hero.x, Y0 + 1.6, hero.z, below.x, Y0 - 2, below.z)).toBe(false);
    // from above the crypt it is clear
    expect(viewClear(T, hero.x, Y0 + 1.6, hero.z, below.x, Y0 + 3, below.z)).toBe(true);
  });

  it('give the ground a height of their own, with no water in a sunken crypt', () => {
    const geo = new Geo(5);
    const c = P(45, 0);
    expect(geo.height(c.x, c.z)).toBe(DUNGEON_FLOOR - 4);
    expect(geo.standY(c.x, c.z)).toBe(DUNGEON_FLOOR - 4);
    const s = P(28, 0);
    expect(geo.standY(s.x, s.z)).toBeCloseTo(DUNGEON_FLOOR - 2);
  });
});

describe('drawing floors', () => {
  const built = buildOne(T);
  const meshes: THREE.Mesh[] = [];
  built.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'flames') meshes.push(o as THREE.Mesh); });
  const solid = meshes.filter((m) => !(m.material as THREE.Material).transparent);
  const floorMesh = meshes[0];
  const ray = new THREE.Raycaster();
  const hit = (x: number, y: number, z: number, dx: number, dy: number, dz: number, among = solid) => {
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize());
    ray.far = 200;
    return ray.intersectObjects(among, false)[0];
  };
  /** the floor's drawn height under a point */
  const drawn = (x: number, z: number) => hit(P(x, z).x, Y0 + 12, P(x, z).z, 0, -1, 0, [floorMesh])?.point.y;

  it('lays the floor at each cell\'s own height, and the steps as treads within half a riser of the slope', () => {
    for (const [x, z] of [[15, 0], [45, 0], [45, 15], [42, 30], [51, 30], [70, 10], [28, 0], [29.3, 1], [59, -2]])
      expect(Math.abs(drawn(x, z)! - (Y0 + F(x, z))), `${x}, ${z}`).toBeLessThanOrEqual(0.125 + 1e-6);
    // the flight down has a tread for every riser: sixteen of a quarter metre over four metres
    const ys = new Set<number>();
    for (let x = 23.05; x <= 33; x += 0.1) ys.add(Math.round(drawn(x, 0)! * 1000));
    expect(ys.size).toBe(17);
  });

  it('faces each drop from below, so nobody in the pit or the crypt sees through it', () => {
    // from a pit toward the causeway, below its top: the causeway's side
    const pit = P(44, 30);
    expect(hit(pit.x, Y0 - 1.5, pit.z, 1, 0, 0)!.distance).toBeCloseTo(4, 1);
    // from the crypt toward the gallery: the face under the gallery's edge
    const crypt = P(45, 6);
    expect(hit(crypt.x, Y0 - 2, crypt.z, 0, 0, 1)!.distance).toBeCloseTo(6, 1);
    // and over the drop, the way is open to the gallery's back wall
    expect(hit(crypt.x, Y0 + 1, crypt.z, 0, 0, 1)!.distance).toBeGreaterThan(11.9);
  });

  it('sets nothing in the dungeon floating over its floor or sunk into it', () => {
    for (const m of meshes.slice(4)) {
      const pos = m.geometry.attributes.position;
      // the lowest point of the dressing near each spot of floor is never below that floor
      for (let i = 0; i < pos.count; i += 97) {
        const x = pos.getX(i), z = pos.getZ(i);
        if (!rectsAt(T, x, z, 0.6).length) continue; // set into a wall
        expect(pos.getY(i), `${m.name} at ${(x - T.ox).toFixed(1)}, ${(z - T.oz).toFixed(1)}`).toBeGreaterThan(Y0 + floorAt(T, x, z) - 0.35);
      }
    }
  });

  it('costs no more draws than an ordinary dungeon, and builds as quickly', () => {
    const rot = buildOne(DUNGEONS.find((d) => d.id === 'rotheart')!);
    let n = 0;
    rot.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    expect(meshes.length + 1).toBeLessThanOrEqual(n + 1);
    const t0 = performance.now();
    buildOne(T);
    const ms = performance.now() - t0;
    let tris = 0;
    for (const m of meshes) tris += m.geometry.attributes.position.count / 3;
    console.log(`trial_levels: ${meshes.length} meshes, ${Math.round(tris)} triangles, built in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });
});

describe('a party on the steps', () => {
  it('goes down into the crypt, fights, climbs out by the far steps, crosses the causeway and comes back together', () => {
    const w = new World(11, { headless: true });
    const cls = classFor(0, 'tank');
    const ch = World.newChar('Warder', 0, cls, 11);
    ch.level = 14;
    ch.specs = autoSpec(cls, 14, BUILDS[cls][0]);
    const rng = new Rng(11);
    for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 13, { slot: s, rarity: 1, quality: 0.93 });
    ch.copper = 1e6;
    const p = w.spawnPlayer(ch);
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    expect(w.enterDungeon(T.id)).toBeNull();
    const dt = 0.05;
    const mobs = () => w.list.filter((e) => e.dungeon === T.id && !e.dead && e.kind === 'mob');
    const party = () => [p, ...w.companions()].filter((e) => !e.dead);
    const check = () => {
      for (const e of [...party(), ...mobs()]) {
        expect(walkable(T, e.x, e.z, 0), `${e.name} at ${(e.x - T.ox).toFixed(1)}, ${(e.z - T.oz).toFixed(1)}`).toBe(true);
        // standing on the floor under them: never floating, never buried
        expect(Math.abs(e.y - (Y0 + floorAt(T, e.x, e.z))), e.name).toBeLessThan(0.6);
      }
    };
    // a stop halfway down the steps, then each spawn in turn, fighting whatever comes
    for (const stop of [P(28, 0), T.spawns[0], P(59, 0), T.spawns[1], P(51, 30), T.spawns[2]]) {
      for (let i = 0; i < 20 * 240; i++) {
        expect(p.dead).toBe(false);
        const foes = mobs().filter((m) => m.ai.mode === 'combat' || m.target);
        const near = mobs().filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 14);
        const next = [...foes, ...near].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (!next && Math.hypot(stop.x - p.x, stop.z - p.z) < 2) break;
        if (next) {
          p.target = next.id;
          p.attacking = true;
          const reach = next.radius + 2;
          const wp = route(T, p.x, p.z, next.x, next.z);
          if (Math.hypot(next.x - p.x, next.z - p.z) > reach + 0.5) w.moveToward(p, wp.x, wp.z, dt, Math.hypot(wp.x - next.x, wp.z - next.z) < 0.1 ? reach : 0);
          else if (!p.queuedStyle && p.endu > 15) w.useAbility(p, 'slash');
        } else {
          p.attacking = false;
          const wp = route(T, p.x, p.z, stop.x, stop.z);
          w.moveToward(p, wp.x, wp.z, dt);
        }
        w.tick(dt);
        check();
      }
    }
    expect(mobs().length).toBe(0);
    // home: back over the causeway, the gallery, down the far steps, through the crypt and up
    const s = startOf(T);
    for (let i = 0; i < 20 * 180 && Math.hypot(s.x - p.x, s.z - p.z) > 1.5; i++) {
      const wp = route(T, p.x, p.z, s.x, s.z);
      w.moveToward(p, wp.x, wp.z, dt);
      w.tick(dt);
      check();
    }
    for (let i = 0; i < 20 * 8; i++) w.tick(dt);
    expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeLessThan(1.5);
    for (const c of w.companions()) {
      expect(c.dead).toBe(false);
      expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(14);
    }
    expect(w.leaveDungeon()).toBeNull();
  }, 120000);
});
