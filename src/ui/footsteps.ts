/** The hero's footfalls: when one lands, and on what. No sound is made here, so it can be tested without a sound device. */
import { dungeonAt } from '../game/dungeon';
import { WATER_Y, type Geo } from '../game/geo';
import { groundColor } from '../render/terrain';
import * as THREE from 'three';

/** What a foot comes down on, as it sounds. */
export type Tread = 'grass' | 'stone' | 'snow' | 'earth' | 'water';

const surf = new Float32Array(6), colour = new THREE.Color();

/**
 * What is underfoot at a place, from the same ground the player sees: a dungeon's flags, the
 * paving of a square and bare rock are stone; then snow, the earth of roads and strands, the
 * shallows, and grass everywhere else. Null out of one's depth, where nobody walks.
 */
export function treadAt(geo: Geo, x: number, z: number): Tread | null {
  if (dungeonAt(x, z)) return 'stone';
  const h = geo.height(x, z);
  if (h < WATER_Y - 0.9) return null;
  if (h < WATER_Y + 0.05) return 'water';
  groundColor(geo, x, z, h, 0, colour, surf);
  if (surf[0] + surf[1] + surf[2] > 0.5 || surf[3] > 0.5) return 'stone';
  if (surf[4] > 0.45) return 'snow';
  if (surf[5] > 0.4) return 'earth';
  return 'grass';
}

/** Metres of ground between one footfall and the next: about three a second at a run, fewer at a walk. */
export const STRIDE = 2.1;
/** Farther than this in one frame is not walking: travel, a dungeon door, a respawn. */
const LEAP = 3;
export const VARIANTS = 3;

export interface Step { tread: Tread; /** 0 left, 1 right */ foot: 0 | 1; /** which of the surface's few sounds */ variant: number; /** coming down from a jump */ landing: boolean }

export class Footsteps {
  private last: { x: number; z: number } | null = null;
  private far = 0;
  private foot: 0 | 1 = 0;
  private count = 0;
  private airborne = false;

  /** Call once a frame with the hero. Returns the step that lands this frame, if one does. */
  update(p: { x: number; z: number; vy: number; dead: boolean } | undefined | null, geo: Geo): Step | null {
    if (!p || p.dead) { this.last = null; this.far = 0; this.airborne = false; return null; }
    const last = this.last;
    this.last = { x: p.x, z: p.z };
    if (!last) return null;
    const d = Math.hypot(p.x - last.x, p.z - last.z);
    if (d > LEAP) { this.far = 0; this.airborne = false; return null; }
    // in the air no foot lands; coming down, both do
    if (p.vy !== 0) { this.airborne = true; return null; }
    if (this.airborne) { this.airborne = false; this.far = 0; return this.land(p, geo, true); }
    this.far += d;
    if (this.far < STRIDE) return null;
    // one step at most, however long the frame took: a stall must not become a drum roll
    this.far %= STRIDE;
    return this.land(p, geo, false);
  }

  private land(p: { x: number; z: number }, geo: Geo, landing: boolean): Step | null {
    const tread = treadAt(geo, p.x, p.z);
    if (!tread) return null;
    this.foot = this.foot ? 0 : 1;
    // never the same sound twice running
    const variant = (this.count += 1 + (this.count * 7 + 3) % (VARIANTS - 1)) % VARIANTS;
    return { tread, foot: this.foot, variant, landing };
  }
}
