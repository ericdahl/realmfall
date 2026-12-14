/**
 * The Shattered Isles' scenery: their ground and their sea, built the first time the camera comes
 * near them and shown only while it is there. Greybox for now: sand, scrub, the Emberwood's dark
 * green, ash and black rock up the peak, and the trails worn into all of it.
 */
import * as THREE from 'three';
import type { Geo } from '../game/geo';
import { smoothstep } from '../game/noise';
import { ISLES, islePoint, trailDist } from '../game/isles';
import { buildGround, buildWater } from './terrain';

/** Metres per ground cell. */
const CELL = 3;
/** How near the isles' square the camera comes before they are built and shown. */
const NEAR = 400;

const SAND = new THREE.Color('#b9a27a'), WET = new THREE.Color('#7d6c52'), SCRUB = new THREE.Color('#66763f');
const WOOD = new THREE.Color('#3d5229'), ASH = new THREE.Color('#5b524b'), BASALT = new THREE.Color('#2e2a28');
const EMBER = new THREE.Color('#5a2a1c'), PATH = new THREE.Color('#7a6247');
const tmp = new THREE.Color();

/** A ground vertex's colour, with how much of it is rock and how much a worn trail. */
export function isleGround(x: number, z: number, h: number, slope: number, out: THREE.Color) {
  const forest = islePoint('forest'), summit = islePoint('summit');
  if (h < 0.4) out.copy(WET);
  else if (h < 2.6) out.copy(SAND).lerp(SCRUB, smoothstep(1.4, 2.6, h));
  else out.copy(SCRUB);
  // the Emberwood's canopy darkens the lowland round it
  const wood = 1 - smoothstep(55, 95, Math.hypot(x - forest.x, z - forest.z));
  out.lerp(WOOD, wood * smoothstep(2.5, 6, h) * (1 - smoothstep(30, 45, h)));
  // ash, then bare basalt, up the peak; the crater still glows dull red
  out.lerp(tmp.copy(ASH), smoothstep(20, 40, h));
  const rock = Math.max(smoothstep(48, 70, h), smoothstep(0.55, 1, slope));
  out.lerp(BASALT, rock * 0.85);
  out.lerp(EMBER, (1 - smoothstep(6, 16, Math.hypot(x - summit.x, z - summit.z + 22))) * smoothstep(60, 80, h) * 0.8);
  const trail = h > 0.2 ? 1 - smoothstep(1.2, 3.2, trailDist(x, z)) : 0;
  out.lerp(PATH, trail * 0.8);
  return { rock: rock * (1 - trail), earth: trail };
}

export class IslesView {
  readonly group = new THREE.Group();
  /** The isles' top-down map, once built, and the square it covers. */
  map: HTMLCanvasElement | null = null;
  readonly frame = { x: ISLES.x, z: ISLES.z, half: ISLES.half };
  water: THREE.Mesh | null = null;
  private built = false;

  constructor(private geo: Geo, private mainWater: THREE.Mesh) {
    this.group.name = 'isles';
    this.group.visible = false;
  }

  /** Whether the camera at (x, z) is near enough the isles to see them. */
  near(x: number, z: number) {
    return Math.abs(x - ISLES.x) < ISLES.half + NEAR && Math.abs(z - ISLES.z) < ISLES.half + NEAR;
  }

  /** Builds the isles if the camera has come near them, and shows them only while it is. */
  update(x: number, z: number) {
    const near = this.near(x, z);
    if (near && !this.built) this.build();
    this.group.visible = near;
  }

  build() {
    if (this.built) return;
    this.built = true;
    const size = ISLES.half * 2, segs = Math.round(size / CELL);
    const ground = buildGround((x, z) => this.geo.height(x, z), isleGround, ISLES.x, ISLES.z, size, segs);
    this.map = ground.userData.map ?? null;
    const water = buildWater(ground.userData.heights, segs, this.frame, 1800);
    // the same sky, sun and clock as the mainland's water: share its uniforms but for the depth
    const own = (water.material as THREE.ShaderMaterial).uniforms, main = (this.mainWater.material as THREE.ShaderMaterial).uniforms;
    for (const k of Object.keys(main)) if (k !== 'depthMap' && k !== 'frame') own[k] = main[k];
    this.water = water;
    this.group.add(ground, water);
  }

}
