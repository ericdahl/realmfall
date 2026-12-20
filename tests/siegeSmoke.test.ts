import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BATTLE_FADE, BATTLE_GONE, type BattleMarker } from '../src/game/battles';
import { ACTOR_RANGE, BattleLights, REPORT_LIMIT, battleLight } from '../src/render/battleLights';
import { World } from '../src/game/world';
import { KEEP_HALF } from '../src/game/geo';
import { SIEGE, SIEGE_WIND, SiegeSmoke, siegeSources, siegeState, smokeMote } from '../src/render/siegeSmoke';

describe('siege smoke', () => {
  it('shows nothing over a keep that has never been attacked', () => {
    expect(siegeState({ lastAttacked: -999, capturedAt: -999 }, 0)).toEqual({ smoke: 0, glow: 0, dark: 0 });
    expect(siegeState({ lastAttacked: -999 }, 5000)).toEqual({ smoke: 0, glow: 0, dark: 0 });
  });

  it('smokes fully while a keep is fought for and is clear 110 s after the last blow', () => {
    const k = { lastAttacked: 400, capturedAt: -999 };
    expect(siegeState(k, 400).smoke).toBe(1);
    expect(siegeState(k, 400 + SIEGE.attack).smoke).toBe(1);
    expect(siegeState(k, 400).glow).toBe(1);
    // it thins steadily once the fighting stops
    let last = 1;
    for (let t = 420; t <= 520; t += 10) { const s = siegeState(k, t).smoke; expect(s).toBeLessThanOrEqual(last); last = s; }
    expect(siegeState(k, 400 + 65).smoke).toBeCloseTo(0.5, 5);
    expect(siegeState(k, 400 + 110).smoke).toBe(0);
    // the firelight dies ten seconds after the fighting does
    expect(siegeState(k, 400 + 25).glow).toBeCloseTo(0.5, 5);
    expect(siegeState(k, 400 + 30).glow).toBe(0);
  });

  it('holds a dark column for two minutes over a keep that has fallen', () => {
    const k = { lastAttacked: 300, capturedAt: 310 };
    for (const t of [311, 350, 400]) expect(siegeState(k, t)).toMatchObject({ smoke: 1, dark: 1 });
    // long after the attack's own smoke would have gone, the fallen keep still smokes
    expect(siegeState(k, 415).smoke).toBeGreaterThan(0.5);
    expect(siegeState(k, 310 + SIEGE.fallen)).toEqual({ smoke: 0, glow: 0, dark: 0 });
  });

  it('keeps every mote inside the column', () => {
    for (const keep of [0, 3, 9]) for (const time of [0, 7.3, 61, 333.3, 4000.1]) for (let i = 0; i < SIEGE.motes; i++) {
      const m = smokeMote(i, time, keep);
      expect(m.y).toBeGreaterThanOrEqual(0);
      expect(m.y).toBeLessThanOrEqual(90);
      expect(Math.hypot(m.x, m.z)).toBeLessThanOrEqual(30);
      // and the wind takes it the way it takes the hearth smoke
      if (m.age > 0.7) expect(m.x * SIEGE_WIND.x + m.z * SIEGE_WIND.z).toBeGreaterThan(0);
    }
  });

  it('spreads a column from foot to head at any moment', () => {
    const ys = Array.from({ length: SIEGE.motes }, (_, i) => smokeMote(i, 123.4).y).sort((a, b) => a - b);
    expect(ys[0]).toBeLessThan(15);
    expect(ys[ys.length - 1]).toBeGreaterThan(55);
  });

  it('rises from the gate side of the wall', () => {
    const w = new World(7, { headless: true });
    for (const k of w.keeps) {
      const src = siegeSources(k.site, 10), gate = w.keepToWorld(k.site, KEEP_HALF, 0);
      for (const p of src.smoke) {
        expect(Math.hypot(p.x - gate.x, p.z - gate.z)).toBeLessThan(14);
        expect(Math.hypot(p.x - k.site.x, p.z - k.site.z)).toBeLessThan(KEEP_HALF * 1.2);
        expect(p.y).toBeGreaterThan(15);
      }
      expect(Math.hypot(src.gate.x - gate.x, src.gate.z - gate.z)).toBeLessThan(3);
    }
  });

  it('draws nothing until a keep smokes, then two draws for all of them', () => {
    const w = new World(7, { headless: true }), light = new THREE.Color(1, 1, 1);
    const fx = new SiegeSmoke(w.keeps.map((k) => k.site), () => 10);
    expect((fx.smoke.geometry.attributes.position as THREE.BufferAttribute).count).toBe(w.keeps.length * SIEGE.motes);
    expect((fx.fire.geometry.attributes.position as THREE.BufferAttribute).count).toBe(w.keeps.length * (SIEGE.embers + SIEGE.fires));
    const keeps = w.keeps.map(() => ({ lastAttacked: -999, capturedAt: -999 }));
    fx.update(keeps, 100, 0.05, 100, 800, 0, light);
    expect(fx.draws).toBe(0);
    keeps[2].lastAttacked = 100;
    fx.update(keeps, 100, 0.05, 100, 800, 0, light);
    expect(fx.draws).toBe(2);
    // the smoke builds over half a minute rather than appearing
    expect(fx.shown[2].smoke).toBeLessThan(0.01);
    for (let t = 0; t < SIEGE.build; t += 0.05) fx.update(keeps, 100, 0.05, 100, 800, 0, light);
    expect(fx.shown[2].smoke).toBeCloseTo(1, 2);
    expect(fx.shown[0].smoke).toBe(0);
    // the fire goes out first, the smoke after, and then nothing is drawn again
    fx.update(keeps, 100 + 40, 0.05, 140, 800, 0, light);
    expect(fx.draws).toBe(1);
    fx.update(keeps, 100 + 111, 0.05, 211, 800, 0, light);
    expect(fx.draws).toBe(0);
    // not underground either
    keeps[1].lastAttacked = 300;
    fx.update(keeps, 300, 0.05, 300, 800, 0, light, true);
    expect(fx.draws).toBe(0);
    fx.dispose();
  });
});

describe('distant battle light', () => {
  const marker: BattleMarker = { x: -210, z: -30, size: 'large', seen: 85 };
  const camera = new THREE.Vector3(78, 16, 104);
  const clear = new THREE.Fog(0, 140, 900);
  const ground = () => 14;

  it('fades into ordinary actor range, into fog and with the age of the news', () => {
    const at = (d: number, age = 10, fog = clear) => battleLight(marker, marker.seen + age, d, 14, fog);
    const peak = at(300);
    expect(peak).toBeGreaterThan(0.5);
    expect(at(ACTOR_RANGE)).toBe(0);
    expect(at(ACTOR_RANGE + 35)).toBeGreaterThan(0);
    expect(at(ACTOR_RANGE + 35)).toBeLessThan(peak);
    expect(at(300, 10, new THREE.Fog(0, 55, 580))).toBeLessThan(peak);
    expect(at(300, (BATTLE_FADE + BATTLE_GONE) / 2)).toBeCloseTo(peak / 2);
    expect(at(300, BATTLE_GONE)).toBe(0);
    expect(at(530)).toBeLessThan(peak);
    expect(at(600)).toBe(0);
  });

  it('uses only posted cells, with a single depth-tested draw shared by the closest four', () => {
    const lights = new BattleLights(), mesh = lights.mesh;
    const reports = Array.from({ length: 7 }, (_, i) => ({ ...marker, x: marker.x - 40 * i }));
    const draw = (markers: BattleMarker[], t = 92) => lights.update(markers, t, camera, clear, ground, 0, false);
    draw(reports);
    expect(mesh.visible).toBe(true);
    expect(mesh.material.depthTest).toBe(true);
    expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.count).toBe(REPORT_LIMIT * 3);
    const initial = mesh.instanceMatrix.array.slice();
    draw(reports.slice(0, REPORT_LIMIT).reverse());
    expect(mesh.instanceMatrix.array).toEqual(initial);
    draw(reports, marker.seen + BATTLE_GONE);
    expect(mesh.visible).toBe(false);
    draw([marker]);
    expect(mesh.count).toBe(3);
    draw([]); // indoors, low detail or no reports
    expect(mesh.visible).toBe(false);
    expect(mesh.count).toBe(0);
  });

  it('varies activity with the reported size and holds the glow still for reduced motion', () => {
    const lights = new BattleLights(), mesh = lights.mesh;
    const pulse = mesh.geometry.getAttribute('pulse');
    for (const size of ['small', 'medium', 'large'] as const) {
      lights.update([{ ...marker, size }], 91.65, camera, clear, ground, 1, false);
      expect(mesh.count).toBe({ small: 1, medium: 2, large: 3 }[size]);
      expect(pulse.getY(0)).toBeGreaterThan(0);
    }
    lights.update([marker], 91.65, camera, clear, ground, 1, true);
    expect(pulse.getY(0)).toBe(0);
    expect(pulse.getX(0)).toBeGreaterThan(0);
    const held = pulse.array.slice();
    lights.update([marker], 100, camera, clear, ground, 1, true);
    expect(pulse.array).toEqual(held);
  });
});
