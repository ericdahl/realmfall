/**
 * What marks a ferry to the Shattered Isles (game/ferry.ts) out from the fishing boats: a mast
 * flying a long ember pennant, the colour of the isles' smoking peak, over a strip of the realm's
 * own colour. The same pennant flies over the boat home off Ashfall Landing, and from a post where
 * a seed gave a realm no jetty.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REALM_DEFS } from '../game/geo';
import { paint } from './doorways';

/** The pennant's ember, the same on every ferry so one reads as the isles' boat from afar. */
export const FERRY_EMBER = '#e2632b';

/** A flag as a fan of triangles from the mast, `len` long, tapering to a point, with a little sag. */
function pennant(len: number, high: number, colour: THREE.ColorRepresentation, y: number) {
  const pos: number[] = [], SEG = 6;
  for (let k = 0; k < SEG; k++) {
    const a = k / SEG, b = (k + 1) / SEG, ha = high * (1 - a), hb = high * (1 - b);
    const sa = -0.18 * a * a, sb = -0.18 * b * b, wa = 0.08 * Math.sin(a * 5), wb = 0.08 * Math.sin(b * 5);
    pos.push(a * len, y + sa + ha / 2, wa, b * len, y + sb - hb / 2, wb, b * len, y + sb + hb / 2, wb);
    pos.push(a * len, y + sa + ha / 2, wa, a * len, y + sa - ha / 2, wa, b * len, y + sb - hb / 2, wb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, colour);
}

/**
 * A mast `tall` metres high, foot at the origin, flying the ferry's pennant out along +x: the ember
 * above, the realm's colour below (or the isles' basalt grey, for the boat home).
 */
export function ferryMastGeometry(realm: number | null, tall = 3.4): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(0.035, 0.05, tall, 6).translate(0, tall / 2, 0), '#4a3a2a'),
    paint(new THREE.SphereGeometry(0.07, 6, 4).translate(0, tall + 0.04, 0), '#c9a65a'),
    pennant(2.2, 0.56, FERRY_EMBER, tall - 0.35),
    pennant(1.4, 0.2, realm === null ? '#3a3a40' : REALM_DEFS[realm].color, tall - 0.75),
  ];
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

/** The material a mast is drawn in: painted, and seen from both sides as a flag is. */
export function ferryMastMaterial() {
  return new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
}
