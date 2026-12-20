import * as THREE from 'three';
import { EMBERS } from '../game/data';
import { Motes } from './spellFx';

const COAL = new THREE.Color('#c32d09');
const CORE = new THREE.Color('#fff4a3');
const FLAME = new THREE.Color('#ff740a');

/** One small draw per marked body. A dark rim keeps each hot centre readable in daylight. */
export class FireEmbers extends Motes {
  constructor() { super(EMBERS.max * 4); }

  pose(count: number, now: number, radius: number, reduced: boolean) {
    const r = Math.max(0.65, radius + 0.32);
    const t = reduced ? 0 : now;
    for (let i = 0; i < count; i++) {
      const angle = t * 1.9 + (i + 0.25) * 2 * Math.PI / count;
      // Keep the tilted orbit on the near side so a large body cannot hide the last spark.
      const x = r * Math.cos(angle), y = 0.37 * r * Math.sin(angle);
      const z = radius + 0.12 - 0.1 * Math.sin(angle);
      const j = i * 4;
      this.put(j, x, y, z, 0.36, COAL, 1, 0);
      this.put(j + 1, x, y, z, 0.49, FLAME, 0.48);
      this.put(j + 2, x, y, z, 0.17, CORE, 1);
      this.put(j + 3, x + 0.1 * Math.sin(angle), y - 0.05 * Math.cos(angle), z, 0.12, FLAME, 0.9);
    }
    this.points.geometry.setDrawRange(0, count * 4);
    this.flush();
  }

  override dispose() {
    this.points.removeFromParent();
    super.dispose();
  }
}
