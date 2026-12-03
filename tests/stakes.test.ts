import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/world';
import { REALM_DEFS } from '../src/game/geo';
import { classFor } from '../src/game/data';
import { STAKE, SurveyStake, stakeParts } from '../src/render/stakes';
import { groundY } from '../src/render/terrain';

describe('the survey stake', () => {
  it('stands only while there is a survey, where the survey says, in the realm’s colour', () => {
    const w = new World(7, { populate: false, headless: true });
    const ch = World.newChar('Scout', 1, classFor(1, 'tank'), 7);
    ch.level = 6;
    w.spawnPlayer(ch);
    const stake = new SurveyStake(w.geo);
    stake.update(w.survey.task(), ch.realm, 0);
    expect(stake.group.visible).toBe(false);

    const t = w.offerSurvey()!;
    w.acceptTask(t);
    stake.update(w.survey.task(), ch.realm, 1);
    expect(stake.group.visible).toBe(true);
    expect(stake.group.position.x).toBe(t.x);
    expect(stake.group.position.z).toBe(t.z);
    expect(stake.group.position.y).toBeCloseTo(groundY(w.geo, t.x, t.z), 5);
    const pennon = stake.group.getObjectByName('pennon') as THREE.Mesh, ribbon = stake.group.getObjectByName('done ribbon')!;
    const c = pennon.geometry.attributes.color, want = new THREE.Color(REALM_DEFS[1].color);
    [want.r, want.g, want.b].forEach((v, k) => expect(c.getComponent(0, k)).toBeCloseTo(v, 5));
    // the tip is left pale
    expect(c.getX(c.count - 1)).toBeGreaterThan(0.8);
    expect(ribbon.visible).toBe(false);

    // the cloth moves at the fly and is fast at the hoist
    const p = pennon.geometry.attributes.position, before = Array.from(p.array as Float32Array);
    stake.update(w.survey.task(), ch.realm, 1.4);
    expect(p.getZ(0)).toBe(0);
    expect(p.getZ(1)).toBe(0);
    expect(Math.abs(p.getZ(p.count - 1) - before[(p.count - 1) * 3 + 2])).toBeGreaterThan(0.01);
    expect(p.getX(p.count - 1)).toBeCloseTo(STAKE.fly, 5);

    // looked from: a white ribbon under the pennon; paid: gone
    t.seen = true;
    stake.update(w.survey.task(), ch.realm, 2);
    expect(ribbon.visible).toBe(true);
    w.completeTask();
    stake.update(w.survey.task(), ch.realm, 3);
    expect(stake.group.visible).toBe(false);
  });

  it('is a pole taller than a hero with stones at its foot, and cheap to draw', () => {
    const parts = stakeParts();
    const box = new THREE.Box3();
    let tris = 0;
    for (const g of parts) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
      tris += g.attributes.position.count / 3;
      expect(g.attributes.color.count).toBe(g.attributes.position.count);
    }
    expect(box.max.y).toBeGreaterThan(STAKE.tall);
    expect(box.max.y).toBeLessThan(STAKE.tall + 0.4);
    expect(box.min.y).toBeLessThan(0); // driven into the ground
    expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(1.4);
    expect(tris).toBeLessThan(700);
  });
});
