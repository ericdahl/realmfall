import { HOME_DUNGEONS } from './dungeon';
import type { World } from './world';

const barrow = HOME_DUNGEONS[0];
export const PROCESSION = [
  { name: 'crowned king', x: barrow.ox + 46, z: barrow.oz + 32 },
  { name: 'shield bearer', x: barrow.ox + 54, z: barrow.oz + 32 },
  { name: 'bowed mourner', x: barrow.ox + 50, z: barrow.oz + 28 },
];
export const RELIEF = { x: barrow.ox + 50, z: barrow.oz + 37 };

const stones = [...PROCESSION, RELIEF];

export class TombRelief {
  progress = 0;
  visionAt = -Infinity;
  mistakeAt = -Infinity;

  constructor(private world: World) {}

  reset() {
    this.progress = 0;
    this.visionAt = this.mistakeAt = -Infinity;
  }

  private near() {
    const p = this.world.player;
    if (!p || p.dead || this.world.instance !== barrow.id) return;
    return stones.find(stone => Math.hypot(p.x - stone.x, p.z - stone.z) <= 2.3);
  }

  prompt() {
    const stone = this.near();
    if (stone === RELIEF) return this.progress === 3 ? 'Recall the king’s summons' : 'Read the procession relief';
    if (stone && 'name' in stone) return 'Touch the ' + stone.name;
  }

  touch() {
    const stone = this.near();
    if (!stone) return false;
    const w = this.world;
    if (this.progress === 3) {
      this.visionAt = w.t;
      w.log('The king calls. Two buried guards rise to answer him.', 'system');
    } else if (stone === RELIEF) {
      w.log('Three figures follow the cut arrows across the lintel. Their likenesses stand below.', 'system');
    } else if (stone === PROCESSION[this.progress]) {
      this.progress++;
      w.log('A band of pale light traces the carving.', 'spell');
      if (this.progress === 3) {
        this.visionAt = w.t;
        w.log('“Rise, my guard!” Two shapes climb from the stone beside the king.', 'system');
      }
    } else {
      this.progress = 0;
      this.mistakeAt = w.t;
      w.log('The stone sounds a hollow note. The procession goes dark. Begin again.', 'system');
    }
    return true;
  }
}
