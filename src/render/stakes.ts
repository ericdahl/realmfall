/**
 * The survey stake of a scouting contract: a tall ash pole with the realm's pennon, a sighting
 * board at eye height and a few stones heaped at its foot, on the shoulder of the gate road where
 * the Taskmaster said it would be. It stands only while the hero has the contract, and gets a
 * white ribbon once they have looked from it, so a second look shows the work is done.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REALM_DEFS, type Geo, type RealmId } from '../game/geo';
import type { Survey } from '../game/types';
import { lump, paint } from './doorways';
import { box, rough } from './shapes';
import { groundY } from './terrain';
import { spar } from './wayside';

/** The pole's height, where its pennon is laced on, and how long the pennon flies. */
export const STAKE = { tall: 4.3, hoist: 0.78, fly: 1.9, board: 1.45 };

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The pole, its iron, the sighting board and the stones at its foot, standing at the origin. */
export function stakeParts(seed = 7): THREE.BufferGeometry[] {
  const top = V(0.07, STAKE.tall, -0.04);
  const parts = [
    // the pole, a little out of true, and its shod point
    paint(rough(spar(V(0, -0.3, 0), top, 0.06, 6), 0.008, seed), '#8d7754', 1, { colour: '#4d4334', reach: 0.7 }),
    paint(new THREE.ConeGeometry(0.06, 0.2, 6).translate(top.x, top.y + 0.1, top.z), '#3a3632'),
    paint(new THREE.CylinderGeometry(0.066, 0.066, 0.07, 6).translate(top.x, top.y - 0.04, top.z), '#3a3632'),
    paint(new THREE.CylinderGeometry(0.064, 0.064, 0.05, 6).translate(top.x * 0.84, top.y - STAKE.hoist - 0.06, top.z * 0.84), '#3a3632'),
    // the sighting board: a lath pegged across the pole, a notch at each end to look along
    paint(rough(box(0.9, 0.09, 0.03, 0.03, STAKE.board, 0.06), 0.006, seed + 1), '#a48c62'),
    paint(box(0.03, 0.11, 0.04, -0.4, STAKE.board + 0.09, 0.06), '#7a6646'),
    paint(box(0.03, 0.11, 0.04, 0.46, STAKE.board + 0.09, 0.06), '#7a6646'),
    paint(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 5).rotateX(Math.PI / 2).translate(0.03, STAKE.board, 0.07), '#3a3632'),
    // chalk marks cut into the pole for measuring by
    ...[0.5, 1.0, 2.0, 2.5, 3.0].map((y) => paint(new THREE.CylinderGeometry(0.058, 0.058, 0.025, 6).translate(0.07 * (y / STAKE.tall), y, -0.04 * (y / STAKE.tall)), '#e9e2cf')),
  ];
  // stones heaped round the foot to hold it
  const stones: [number, number, number][] = [[0.24, 0, 0.2], [-0.2, 0.16, 0.22], [-0.12, -0.24, 0.24], [0.2, -0.22, 0.17], [0.02, 0.3, 0.15], [-0.34, -0.04, 0.14], [0.1, -0.02, 0.19]];
  stones.forEach(([x, z, r], k) => parts.push(paint(lump(r, seed + 11 + k, 0.62).translate(x, k === 6 ? 0.17 : -0.03, z), k % 2 ? '#8e8a80' : '#7d7a72', 1, { colour: '#5d6148', reach: 0.16 })));
  return parts;
}

/**
 * A strip of cloth laced to the pole between `y0` and `y1`, flying `fly` metres along +x and
 * coming to a point (or, with `tail`, staying a ribbon). Built flat; `flutter` moves it.
 */
function cloth(y0: number, y1: number, fly: number, cuts: number, tail = 0) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= cuts; i++) {
    const u = i / cuts, half = ((y1 - y0) / 2) * (1 - u * (1 - tail)), mid = (y0 + y1) / 2 - u * u * fly * 0.16;
    pos.push(u * fly, mid + half, 0, u * fly, mid - half, 0);
    if (i < cuts) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Dyes a cloth one colour, with the last of its fly left pale so it shows against leaves and sky alike. */
export function dye(g: THREE.BufferGeometry, fly: number, colour: THREE.ColorRepresentation, tip = '#f1ead8') {
  const p = g.attributes.position, c = g.attributes.color as THREE.BufferAttribute;
  const body = new THREE.Color(colour), pale = new THREE.Color(tip);
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) / fly > 0.72 ? pale : body;
    c.setXYZ(i, k.r, k.g, k.b);
  }
  c.needsUpdate = true;
}

/** Moves a cloth in the wind: nothing at the hoist, more toward the fly. */
export function flutter(g: THREE.BufferGeometry, fly: number, time: number, phase = 0) {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / fly;
    p.setZ(i, (Math.sin(time * 5.2 - u * 5.5 + phase) * 0.13 + Math.sin(time * 2.3 - u * 2.1 + phase) * 0.09) * u);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

export class SurveyStake {
  group = new THREE.Group();
  private pennon: THREE.Mesh;
  private ribbon: THREE.Mesh;
  private shown = '';

  constructor(private geo: Geo) {
    this.group.name = 'survey stake';
    this.group.visible = false;
    const parts = stakeParts();
    const post = new THREE.Mesh(mergeGeometries(parts, false)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
    for (const g of parts) g.dispose();
    post.name = 'stake';
    post.castShadow = post.receiveShadow = true;
    const flag = (y0: number, y1: number, fly: number, tail: number, name: string) => {
      const m = new THREE.Mesh(cloth(y0, y1, fly, 9, tail), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }));
      m.name = name;
      m.position.set(0.07, 0, -0.04);
      m.castShadow = true;
      m.userData.fly = fly;
      return m;
    };
    this.pennon = flag(STAKE.tall - STAKE.hoist, STAKE.tall - 0.03, STAKE.fly, 0, 'pennon');
    this.ribbon = flag(STAKE.tall - STAKE.hoist - 0.24, STAKE.tall - STAKE.hoist - 0.1, 1.1, 0.7, 'done ribbon');
    dye(this.ribbon.geometry, 1.1, '#f1ead8');
    this.group.add(post, this.pennon, this.ribbon);
  }

  /** Stands the stake where the hero's survey says, in their realm's colour; hides it otherwise. */
  update(task: Survey | null, realm: RealmId, time: number) {
    this.group.visible = !!task;
    if (!task) { this.shown = ''; return; }
    const key = `${task.x},${task.z},${realm}`;
    if (key !== this.shown) {
      this.shown = key;
      this.group.position.set(task.x, groundY(this.geo, task.x, task.z), task.z);
      this.group.rotation.y = (task.x * 0.37 + task.z * 0.11) % (Math.PI * 2);
      dye(this.pennon.geometry, STAKE.fly, REALM_DEFS[realm].color);
    }
    this.ribbon.visible = task.seen;
    flutter(this.pennon.geometry, STAKE.fly, time);
    if (task.seen) flutter(this.ribbon.geometry, 1.1, time, 1.7);
  }
}
