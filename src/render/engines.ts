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

/**
 * A supply wagon (`src/game/supply.ts`): a two-wheeled cart under a canvas tilt, loaded with sacks
 * and casks, drawn by an ox between its shafts. It is built pointing along +x. The wheels turn with
 * the distance it covers and the ox walks; burned, the tilt falls in, the cart tips onto its shafts
 * and the ox is gone.
 */
const CART = 2.8, CART_W = 1.9, BIG_WHEEL = 0.8, BED = 1.0;

export function wagonRig(e: Entity): Rig {
  const realm = REALM_DEFS[(e.realm === -1 ? 0 : e.realm) as number];
  const wood = mat(C.wood), dark = mat(shade(C.wood, 0.7)), iron = mat(C.darkMetal);
  // the canvas is seen from inside too, so it has a material of its own
  const canvas = new THREE.MeshLambertMaterial({ color: '#d9ccae', flatShading: true, side: THREE.DoubleSide }), sack = mat('#b49a6c'), trim = mat(realm.color);
  const hideM = mat('#6b4a30'), hideDark = mat('#4a3220'), horn = mat('#e6dcc4');
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  // the cart, behind the axle's middle so the shafts reach forward to the ox
  const cart = new THREE.Group();
  cart.position.x = -1.6;
  cart.add(m(box(CART, 0.14, CART_W), wood, 0, BED, 0));
  for (const s of [-1, 1]) cart.add(m(box(CART, 0.45, 0.08), dark, 0, BED + 0.28, s * (CART_W / 2 - 0.04)));
  for (const s of [-1, 1]) cart.add(m(box(0.08, 0.45, CART_W), dark, s * (CART / 2 - 0.04), BED + 0.28, 0));
  // the load: sacks and two casks
  for (const [x, z] of [[-0.8, -0.45], [-0.8, 0.45], [0.1, -0.4]]) cart.add(m(box(0.75, 0.5, 0.6), sack, x, BED + 0.33, z));
  for (const z of [-0.45, 0.45]) cart.add(m(new THREE.CylinderGeometry(0.3, 0.3, 0.7, 10), dark, 0.85, BED + 0.43, z));
  // the tilt: hoops under a canvas, its edge in the realm's colour
  const tilt = new THREE.Group();
  const cover = new THREE.CylinderGeometry(CART_W / 2 + 0.05, CART_W / 2 + 0.05, CART - 0.4, 12, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
  // (alone in its group, so baking the rig leaves it two-sided)
  const cloth = new THREE.Group();
  cloth.add(m(cover, canvas, 0, BED + 0.55, 0));
  tilt.add(cloth);
  for (const x of [-(CART - 0.4) / 2, (CART - 0.4) / 2]) {
    const hoop = new THREE.TorusGeometry(CART_W / 2 + 0.07, 0.05, 4, 12, Math.PI).rotateY(Math.PI / 2);
    tilt.add(m(hoop, trim, x, BED + 0.55, 0));
  }
  cart.add(tilt);
  // the axle and its two big wheels
  const wheels: THREE.Object3D[] = [];
  cart.add(m(box(0.14, 0.14, CART_W + 0.5), dark, 0.2, BIG_WHEEL, 0));
  for (const s of [-1, 1]) {
    const wh = new THREE.Group();
    wh.position.set(0.2, BIG_WHEEL, s * (CART_W / 2 + 0.2));
    wh.add(m(new THREE.TorusGeometry(BIG_WHEEL - 0.06, 0.07, 5, 14), dark));
    for (let i = 0; i < 3; i++) {
      const spoke = m(box(BIG_WHEEL * 1.9, 0.08, 0.08), wood);
      spoke.rotation.z = (i * Math.PI) / 3;
      wh.add(spoke);
    }
    wh.add(m(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8).rotateX(Math.PI / 2), iron));
    cart.add(wh);
    wheels.push(wh);
  }
  // the shafts, forward and down to the ox's yoke
  for (const s of [-1, 1]) {
    const shaft = m(box(2.6, 0.1, 0.1), wood, CART / 2 + 1.2, BED - 0.05, s * 0.55);
    shaft.rotation.z = -0.06;
    cart.add(shaft);
  }
  body.add(cart);
  // the ox
  const ox = new THREE.Group();
  ox.position.x = 1.85;
  ox.add(m(box(1.9, 0.95, 0.9), hideM, 0, 1.25, 0));
  ox.add(m(box(0.6, 0.35, 0.7), hideDark, 0.75, 1.68, 0));
  const head = new THREE.Group();
  head.position.set(1.15, 1.35, 0);
  head.add(m(box(0.55, 0.5, 0.48), hideM, 0.15, 0, 0));
  head.add(m(box(0.25, 0.3, 0.4), hideDark, 0.48, -0.1, 0));
  for (const s of [-1, 1]) {
    const hn = m(new THREE.ConeGeometry(0.06, 0.4, 5), horn, 0.05, 0.3, s * 0.32);
    hn.rotation.x = s * 0.9;
    head.add(hn);
  }
  ox.add(head);
  // the yoke over its neck
  ox.add(m(box(0.16, 0.14, 1.3), dark, 0.9, 1.72, 0));
  ox.add(m(box(0.1, 0.8, 0.08), dark, -0.85, 0.95, 0));
  const legs: THREE.Object3D[] = [];
  for (const x of [-0.7, 0.7]) for (const z of [-0.3, 0.3]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.8, z);
    leg.add(m(box(0.22, 0.8, 0.22), hideM, 0, -0.4, 0));
    leg.add(m(box(0.24, 0.12, 0.24), hideDark, 0, -0.76, 0));
    ox.add(leg);
    legs.push(leg);
  }
  body.add(ox);
  let rolled = 0, walked = 0;
  const rig: Rig = {
    root, body, legs: wheels, arms: [], height: BED + 1.6, kind: 'none', phase: 0, swingT: 9, castT: 0, casting: null, dieT: -1,
    updatePose(dt, moved, dead) {
      if (dead) {
        rig.dieT = rig.dieT < 0 ? 0 : rig.dieT + dt;
        const t = Math.min(1, rig.dieT / 1.2);
        // the tilt burns through and falls in, the cart tips forward onto its shafts; the ox has bolted
        tilt.scale.y = 1 - 0.75 * t;
        tilt.position.y = -0.2 * t;
        cart.rotation.z = -0.2 * t;
        cart.position.y = -0.15 * t;
        ox.visible = t < 0.2;
        return;
      }
      if (rig.dieT >= 0) {
        rig.dieT = -1;
        tilt.scale.y = 1; tilt.position.y = 0;
        cart.rotation.z = 0; cart.position.y = 0;
        ox.visible = true;
      }
      rolled += moved / BIG_WHEEL;
      for (const w of wheels) w.rotation.z = -rolled;
      walked += moved * 1.6;
      legs.forEach((l, i) => { l.rotation.z = Math.sin(walked + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.35; });
      head.rotation.z = Math.sin(walked * 0.5) * 0.04;
    },
  };
  return rig;
}
