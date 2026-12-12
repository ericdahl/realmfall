import * as THREE from 'three';
import { mat, C, shade } from './palette';
import { box, pitched } from './shapes';
import { REALM_DEFS } from '../game/geo';
import type { Entity } from '../game/types';
import type { Rig } from './models';

/**
 * A siege ram (`src/game/siege.ts`): a tree trunk with an iron head, slung on ropes under a pitched
 * hide roof on four wheels, trimmed in its realm's colours. It is built pointing along +x, the way
 * an entity faces. The wheels turn as it rolls, the trunk draws back and drives forward on each
 * blow, and when it breaks the roof comes down and it sags onto one side.
 */

const LEN = 4.4, WIDE = 2.3, WHEEL = 0.65, EAVE = 2.4;
/** the trunk runs from `TAIL` behind the middle to `HEAD` before it, well out past the roof */
const TAIL = -2.6, HEAD = 3.8;

function m(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, material);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

export function ramRig(e: Entity): Rig {
  const realm = REALM_DEFS[(e.realm === -1 ? 0 : e.realm) as number];
  const wood = mat(C.wood), dark = mat(shade(C.wood, 0.7)), iron = mat(C.darkMetal), hide = mat('#8a6a48');
  const trim = mat(realm.color), band = mat(realm.dark), rope = mat('#b59a6a');
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  // the bed: two long beams on three cross-beams
  const bed = new THREE.Group();
  for (const s of [-1, 1]) bed.add(m(box(LEN, 0.26, 0.24), wood, 0, WHEEL + 0.1, s * (WIDE / 2 - 0.15)));
  for (const x of [-LEN / 2 + 0.3, 0, LEN / 2 - 0.3]) bed.add(m(box(0.22, 0.2, WIDE), dark, x, WHEEL + 0.1, 0));
  // four posts up to the roof, braced along each side
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bed.add(m(box(0.2, EAVE - WHEEL, 0.2), wood, sx * (LEN / 2 - 0.3), (EAVE + WHEEL) / 2 + 0.1, sz * (WIDE / 2 - 0.15)));
  for (const sz of [-1, 1]) {
    const brace = m(box(LEN - 0.6, 0.14, 0.12), dark, 0, EAVE - 0.15, sz * (WIDE / 2 - 0.15));
    bed.add(brace);
  }
  // the roof: hides over a pitched frame, its eaves and ridge in the realm's colours
  const roof = new THREE.Group();
  const slope = pitched(WIDE + 0.6, LEN + 0.5, 1.1, 0.12);
  slope.rotateY(Math.PI / 2);
  roof.add(m(slope, hide, 0, EAVE, 0));
  roof.add(m(box(LEN + 0.6, 0.12, 0.14), trim, 0, EAVE + 1.18, 0));
  for (const s of [-1, 1]) roof.add(m(box(LEN + 0.5, 0.1, 0.1), band, 0, EAVE + 0.05, s * (WIDE / 2 + 0.3)));
  // a pennon at the back
  roof.add(m(box(0.06, 1.0, 0.06), dark, -LEN / 2 - 0.1, EAVE + 1.6, 0));
  roof.add(m(box(0.5, 0.34, 0.03), trim, -LEN / 2 + 0.17, EAVE + 1.9, 0));
  bed.add(roof);
  body.add(bed);
  // the wheels, each turning on its own
  const wheels: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(sx * (LEN / 2 - 0.75), WHEEL, sz * (WIDE / 2 + 0.05));
    const rim = new THREE.CylinderGeometry(WHEEL, WHEEL, 0.18, 10).rotateX(Math.PI / 2);
    w.add(m(rim, dark));
    w.add(m(box(WHEEL * 1.9, 0.12, 0.2), wood));
    w.add(m(box(0.12, WHEEL * 1.9, 0.2), wood));
    w.add(m(new THREE.CylinderGeometry(0.12, 0.12, 0.26, 6).rotateX(Math.PI / 2), iron));
    body.add(w);
    wheels.push(w);
  }
  // the trunk, slung from the roof beam on two ropes, its iron head forward
  const trunk = new THREE.Group();
  trunk.position.set(0, 1.45, 0);
  const log = new THREE.CylinderGeometry(0.27, 0.32, HEAD - TAIL, 8).rotateZ(Math.PI / 2).translate((HEAD + TAIL) / 2, 0, 0);
  trunk.add(m(log, mat('#5d4128')));
  trunk.add(m(new THREE.CylinderGeometry(0.34, 0.38, 0.6, 8).rotateZ(Math.PI / 2), iron, HEAD + 0.25, 0, 0));
  trunk.add(m(new THREE.ConeGeometry(0.38, 0.6, 8).rotateZ(-Math.PI / 2), iron, HEAD + 0.85, 0, 0));
  for (const x of [-1.2, 0.2, 1.4]) trunk.add(m(box(0.1, 0.66, 0.66), band, x, 0, 0));
  for (const x of [-0.9, 0.9]) trunk.add(m(box(0.05, EAVE + 0.95 - 1.45, 0.05), rope, x, (EAVE + 0.95 - 1.45) / 2, 0));
  body.add(trunk);
  let rolled = 0;
  const rig: Rig = {
    root, body, legs: wheels, arms: [trunk], height: EAVE + 1.4, kind: 'none', phase: 0, swingT: 9, castT: 0, casting: null, dieT: -1,
    updatePose(dt, moved, dead, swingT) {
      if (dead) {
        rig.dieT = rig.dieT < 0 ? 0 : rig.dieT + dt;
        const t = Math.min(1, rig.dieT / 1.2);
        // the roof falls in, the near wheels give and it lists onto one side
        roof.position.y = -1.1 * t;
        roof.rotation.x = 0.35 * t;
        body.rotation.x = 0.3 * t;
        body.position.y = -0.25 * t;
        trunk.position.y = 1.45 - 0.9 * t;
        trunk.rotation.z = -0.25 * t;
        return;
      }
      if (rig.dieT >= 0) {
        rig.dieT = -1;
        roof.position.y = 0; roof.rotation.x = 0;
        body.rotation.x = 0; body.position.y = 0;
        trunk.rotation.z = 0;
      }
      rolled += moved / WHEEL;
      for (const w of wheels) w.rotation.z = -rolled;
      // the blow lands as a swing starts: a shudder, a rest, drawn back slowly, then driven home for the next
      const t = swingT;
      const back = t < 0.25 ? -0.25 * (1 - t / 0.25) : t < 1.2 ? 0 : t < 3.6 ? Math.sin(((t - 1.2) / 2.4) * Math.PI / 2) : t < 4 ? 1 - (t - 3.6) / 0.4 : 0;
      trunk.position.x = -0.9 * back;
      trunk.position.y = 1.45 + 0.12 * Math.abs(back);
      trunk.rotation.z = 0.08 * back;
    },
  };
  return rig;
}
