import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DAY_SECONDS, DAY_START, type World } from '../game/world';
import type { Entity, GameEvent } from '../game/types';
import { ABILITIES } from '../game/data';
import { buildTerrain, buildWater, groundSampler, groundY } from './terrain';
import { IslesView } from './isles';
import { inIsles, islesOpen } from '../game/isles';
import { plantedFeet } from './feet';
import { doorPaved } from './doorways';
import { buildRoads } from './roads';
import { Forest, TREADERS, cloudShadow, sightTo, tread, wind } from './props';
import { Grass, walkers } from './grass';
import { buildFields } from './fields';
import { buildSky, type Sky } from './sky';
import { SpellMarks } from './spellMarks';
import { SpellLights } from './spellLights';
import { NightLights } from './nightLights';
import { Clearings, Lairs } from './lairs';
import { Fish } from './fish';
import { Waterside } from './waterside';
import { Battlefield, planBattlefield } from './battlefield';
import { FARM, Farms } from './farms';
import { planWayside } from './wayside';
import { Life } from './life';
import { skyMoment, type SkyEvent, easeWeather, easeWet, mistAt, rainbowAt, rainOver, showerAt, Storm, wetness } from './weather';
import { ValleyFog } from './valleyFog';
import { installHaze } from './haze';
import { Impacts, showsHit } from './impact';
import { MeleeContacts } from './contact';
import { finishesChain } from '../game/ready';
import { Tracks } from './tracks';
import { Spindrift } from './spindrift';
import { Shafts, shaftStrength } from './shafts';
import { Springs, springClear, springGlades } from './springs';
import { clothMaterial } from './heraldry';
import { companyBadge } from './companyBadge';
import { buildStructures, gateStage, ownerColor, type KeepView } from './structures';
import { DungeonView, THEMES } from './dungeons';
import { dungeonAt, walkable } from '../game/dungeon';
import { WATER_Y, WORLD_R, sectorOf } from '../game/geo';
import { CREATURES, buildCreature, creatureAssets } from './creatures';
import { FOLK, HERO_MODELS, buildHero, heroAssets, heroModel } from './hero';
import { gearKey, gearLook } from '../game/items';
import { BIG, BIG_SPELLS, bigBuild, bigImpact, type BigFx } from './bigSpells';
import { boltImpact } from './boltImpact';
import { LIGHTNING, drainFx, lanceFx, lightningFx } from './strikeFx';
import { buildRig, animate, attachGlow, schoolColor, type Rig } from './models';
import { EntangleVines } from './entangle';
import { apply as applyPose, flinchMag, jolt, pose, type Hit, type Pose } from './react';
import { HazardMarks } from './hazards';
import { SHADOW, focusEngraving, abilityLook, abilityTint, bashFx, dashFx, shoutFx, smokeFx, styleArc, sweepFx } from './abilityFx';
import { arrowFx, boltFlight, boltFx, burstFx, collapseFx, distortionFx, splintersFx, frostLanceFlight, gatherFx, pillarFx, ringGeometry, ringMaterial, setSpellView, twinkleFx, type SpellFx } from './spellFx';
import { AFFIXES } from '../game/affixes';
import { GuardFx, guardKind, guardStance } from './guardFx';
import { STATUS, StatusFx, planStatus, type StatusBody } from './statusFx';
import { ACTOR_RANGE, BattleLights } from './battleLights';
import { SiegeSmoke } from './siegeSmoke';
import { WallFires } from './wallFires';
import { CampSmoke, ROAD_CAMPS, buildRoadCamps, planRoadCamps } from './roadCamps';
import { Waterfalls, fallGlades, planWaterfalls } from './waterfalls';
import { Waterfowl, planWaterfowl } from './waterfowl';
import { attachBriars } from './briars';
import { FireEmbers } from './embers';
import { SleepMotes } from './sleep';
import { plateScale } from './plates';
import { Flocks, planFlocks } from './flocks';
import { farmQuiet } from '../game/defence';
import { Wildlife, planWildlife } from './wildlife';
import { Lanes, planLanes, planPlots, trodden } from './lanes';
import { SurveyStake } from './stakes';
import { Ruins, RUIN_REACH } from './ruins';
import { FIND_GLADE, FIND_REACH, Finds, planFinds } from './finds';
import { Shake, falloff } from './shake';

/** `mark`, an SVG path in a 16 × 16 box, is drawn after the name in its colour: a monster's difficulty band. */
export interface PlateInfo { text: string; sub?: string; color: string; mark?: string; show: boolean }

/** The player's weapon and shield, as their rig shows them. */
const gripKey = (e: Entity) => `${e.weapon.kind}|${e.shield}`;

interface View {
  feet?: ReturnType<typeof plantedFeet>;
  e: Entity;
  rig: Rig;
  /** what the hero held when the rig was built: a change of weapon or shield rebuilds it */
  grip: string;
  /** the player's gear as their body last showed it (`gearKey`) */
  worn?: string;
  pos: THREE.Vector3;
  facing: number;
  vines?: EntangleVines;
  /** the low dome of earth over a buried burrower */
  mound?: THREE.Mesh;
  /** motes being drawn in to the hand while this one casts */
  gather?: Fx;
  sleep?: SleepMotes;
  embers?: FireEmbers;
  briars?: ReturnType<typeof attachBriars>;
  stance?: ReturnType<typeof guardStance>;
  plate?: THREE.Sprite;
  plateKey?: string;
  /** drawn as a shadow: hidden, but seen by us */
  ghost?: boolean;
  /** drawn with a sculpted hero model */
  sculpted?: boolean;
  partySlot?: number;
  /** recent blows the body is still answering (react.ts) */
  hits: Hit[];
}

let moundGeo: THREE.BufferGeometry | null = null;
/** A low dome of earth, a metre and a bit across: where a trapdoor spider lies in wait. */
function moundGeometry() {
  if (!moundGeo) { moundGeo = new THREE.SphereGeometry(1.15, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.28, 1); moundGeo.userData.shared = true; }
  return moundGeo;
}
const moundMaterial = new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: 1 });

/** People, outlaws and cultists included, are drawn with the sculpted class models, near or far. */
const PEOPLE = new Set(['player', 'soldier', 'guard', 'lord', 'npc', 'adventurer', 'companion']);

/** One shared shadowy material for anyone hidden whom we can still see. */
const GHOST = new THREE.MeshLambertMaterial({ color: '#2a2438', transparent: true, opacity: 0.38, depthWrite: false });

function setGhost(v: View, on: boolean) {
  if (!!v.ghost === on) return;
  v.ghost = on;
  v.rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.name === 'CompanyBadge') { m.visible = !on; return; }
    if (on) { m.userData.mat = m.material; m.material = GHOST; } else if (m.userData.mat) m.material = m.userData.mat;
  });
}

interface Fx { obj: THREE.Object3D; t: number; dur: number; update: (f: Fx, k: number) => void; dispose?: () => void; /** one of the big spells (`bigSpells.ts`) */ big?: boolean }

const tmpColor = new THREE.Color(), tmpColor2 = new THREE.Color();
const tmpVec = new THREE.Vector3(), tmpVec2 = new THREE.Vector3();
const shakePos = new THREE.Vector3(), shakeAxis = new THREE.Vector3(), shakeRot = new THREE.Quaternion();
const tmpPose: Pose = { px: 0, pz: 0, rx: 0, rz: 0, ry: 0 };
/** Blows that shove the target back a step (drawn only: no one is moved in the simulation). */
const KNOCKS = new Set(['shield_bash', 'shield_slam', 'pounce', 'rush', 'slam']);
const tmpMat = new THREE.Matrix4();
const WHITE = new THREE.Color('#ffffff'), DUSK_LIGHT = new THREE.Color('#ffc09a');

/** A soft round dot for puffs of dust, so points aren't drawn as squares. */
let dustTex: THREE.Texture | null = null;
function dustDot() {
  if (!dustTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d')!, gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    dustTex = new THREE.CanvasTexture(c);
  }
  return dustTex;
}

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private w: World;
  private grass: Grass;
  private forest: Forest;
  private readonly footGround: (x: number, z: number) => number;
  private views = new Map<number, View>();
  private sun = new THREE.DirectionalLight('#fff3dc', 2.2);
  private hemi = new THREE.HemisphereLight('#bcd6ff', '#5a5040', 1.1);
  private sky: Sky;
  private night: NightLights;
  private readonly reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly spellLights = new SpellLights(this.reducedMotion);
  private lowDetail = false;
  private readonly marks: SpellMarks;
  private life: Life;
  private impacts = new Impacts();
  readonly contacts = new MeleeContacts();
  private tracks = new Tracks();
  private spindrift!: Spindrift;
  private shafts!: Shafts;
  private springs!: Springs;
  /** how long the frame being drawn took */
  private frameDt = 0;
  /** Device pixels per CSS pixel at full sharpness. */
  private fullRatio = 1;
  /** how strongly the northern lights are playing, eased so they never switch on */
  private aurora = 0;
  private readonly valley = new ValleyFog();
  /** how hard it is raining on the hero, 0 to 1, eased */
  rain = 0;
  /** set to hold the weather still (for screenshots and tests): 0 fair, 1 pouring; null lets it run */
  rainOverride: number | null = null;
  /** Likewise, any of these that is set holds that part of the weather where it is put. */
  stage: { wet?: number; rainbow?: number; mist?: number; flash?: number; sky?: number; event?: SkyEvent | 'normal' } = {};
  /** Called when thunder reaches the hero, with how near the strike fell (0 far, 1 overhead). */
  onThunder: (near: number) => void = () => {};
  private storm = new Storm();
  private nightReady = false;
  private water: THREE.Mesh;
  private keepViews: KeepView[] = [];
  private beaconFires: THREE.Object3D[];
  private gateTime = { value: 0 };
  private lairs: Lairs;
  private isleLairs: Lairs;
  private fish: Fish;
  private waterside: Waterside;
  private battlefield: Battlefield;
  private farms: Farms;
  private flocks: Flocks;
  readonly wildlife: Wildlife;
  readonly finds: Finds;
  private lanes: Lanes;
  private stake: SurveyStake;
  /** The ruins in the wild, and where each stands. */
  readonly ruins: Ruins;
  /** 0 by day, 1 once the lamps are lit */
  private dark = 0;
  private ring: THREE.Mesh;
  private fx: Fx[] = [];
  /** big spells being cast, by caster: their build-up, so a broken cast can die away and a landing can end it */
  private bigBuilds = new Map<number, { f: Fx; big: BigFx }>();
  private guardFx: GuardFx;
  private status: StatusFx;
  private engraving?: { rune: NonNullable<Entity['focusRune']>; mesh: ReturnType<typeof focusEngraving> };
  /** smoke over the keeps that are being fought for */
  readonly siege: SiegeSmoke;
  private readonly battleLights = new BattleLights();
  readonly wallFires: WallFires;
  readonly campSmoke: CampSmoke;
  readonly waterfalls: Waterfalls;
  readonly waterfowl: Waterfowl;
  private marked: StatusBody[] = [];
  private dungeons: DungeonView;
  private hazards: HazardMarks;
  private bufSize = new THREE.Vector2();
  plateInfo: (e: Entity) => PlateInfo = (e) => ({ text: e.name, color: '#fff', show: true });
  /** Screenshot mode: no nameplates and no target ring, only the world. */
  clean = false;
  targetColor: (e: Entity) => string = () => '#ffd84a';
  focus = new THREE.Vector3();
  mapCanvas: HTMLCanvasElement | null = null;
  /** The top-down map under (x, z) and the square it covers: the isles' own on the isles. */
  mapAt(x: number, z: number): { canvas: HTMLCanvasElement | null; x: number; z: number; half: number } {
    if (inIsles(x, z)) {
      this.isles.build();
      return { canvas: this.isles.map, ...this.isles.frame };
    }
    return { canvas: this.mapCanvas, x: 0, z: 0, half: WORLD_R };
  }
  /** The Shattered Isles' ground and sea, built when first approached. */
  readonly isles: IslesView;

  constructor(canvas: HTMLCanvasElement, w: World) {
    this.w = w;
    // Fetch every model now; each creature and person appears once its own model is in.
    creatureAssets.preload(Object.keys(CREATURES));
    heroAssets.preload(HERO_MODELS);
    installHaze();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.fullRatio = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.fullRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 2600);
    this.scene.fog = new THREE.Fog('#b9cde0', 140, 900);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 1; sc.far = 500;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.sky = buildSky();
    this.scene.add(this.sky.mesh, this.valley.mesh);

    const terrain = buildTerrain(w.geo);
    this.mapCanvas = terrain.userData.map ?? null;
    this.scene.add(terrain);
    const roads = buildRoads(w.geo);
    if (roads) this.scene.add(roads);
    this.water = buildWater(terrain.userData.heights, terrain.userData.segs);
    this.scene.add(this.water);
    this.isles = new IslesView(w.geo, this.water, w.isleDock);
    const surface = groundSampler(terrain.userData.heights, terrain.userData.segs);
    this.footGround = (x, z) => {
      if (w.geo.onDeck(x, z)) return NaN;
      return inIsles(x, z) ? this.isles.groundY?.(x, z) ?? NaN : surface(x, z);
    };
    this.marks = new SpellMarks((x, z) => dungeonAt(x, z) ? w.geo.standY(x, z) : this.footGround(x, z));
    this.scene.add(this.marks.group);
    this.scene.add(this.isles.group);
    const farms = w.farms;
    const lanes = planLanes(w.houses), plots = planPlots(w.geo, w.houses);
    const ruins = w.landmarks;
    const finds = planFinds(w.geo, [
      ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 14 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 24 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 18 })),
      ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 30 })), ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] + 60 })),
      ...springClear(w.geo.springs, 20),
    ]);
    const falls = planWaterfalls(w.geo, [
      ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 20 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 30 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 40 })),
      ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] + 10 })), ...finds.map((f) => ({ x: f.x, z: f.z, r: FIND_REACH[f.kind] + 10 })),
    ]);
    const roadCamps = planRoadCamps(w.geo, [
      ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 30 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 30 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 20 })),
      ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 30 })), ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] + 15 })), ...finds.map((f) => ({ x: f.x, z: f.z, r: FIND_REACH[f.kind] + 15 })),
      ...planWayside(w.geo).map((s) => ({ x: s.x, z: s.z, r: 8 })),
    ]);
    const camps = new Clearings(w.camps, [...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard })), ...roadCamps.map((c) => ({ x: c.x, z: c.z, r: ROAD_CAMPS.yard }))], trodden(lanes, plots), [
      ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] })), ...finds.map((f) => ({ x: f.x, z: f.z, r: FIND_GLADE[f.kind] })), ...fallGlades(falls), ...springGlades(w.geo.springs),
    ]);
    this.forest = new Forest(w.geo, undefined, { heights: terrain.userData.heights, segs: terrain.userData.segs }, w.entrances, camps);
    this.scene.add(this.forest.group);
    this.grass = new Grass(w.geo, w.entrances, camps);
    this.lairs = new Lairs(w.geo, w.camps);
    this.scene.add(this.lairs.group);
    // the isles' camps, kept apart from the mainland's: made when a party first lands (game/isleCamps.ts)
    this.isleLairs = new Lairs(w.geo, w.isleCamps);
    this.scene.add(this.isleLairs.group);
    this.scene.add(this.grass.group);
    this.scene.add(buildFields(w.geo));
    const st = buildStructures(w);
    this.scene.add(st.group);
    this.lanes = new Lanes(w.geo, lanes, plots);
    this.scene.add(this.lanes.group);
    this.stake = new SurveyStake(w.geo);
    this.scene.add(this.stake.group);
    this.ruins = new Ruins(w.geo, ruins);
    this.scene.add(this.ruins.group);
    this.finds = new Finds(w.geo, finds);
    this.scene.add(this.finds.group);
    this.waterfalls = new Waterfalls(w.geo, falls);
    this.scene.add(this.waterfalls.group);
    this.farms = new Farms(w.geo, st.lit, farms);
    this.scene.add(this.farms.group);
    this.flocks = new Flocks(w.geo, farms, planFlocks(w.geo, farms, [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 9 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 12 }))]));
    this.scene.add(this.flocks.group);
    this.wildlife = new Wildlife(w.geo, planWildlife(w.geo, [
      ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 30 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 30 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 20 })),
      ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 70 })), ...ruins.map((r) => ({ x: r.x, z: r.z, r: RUIN_REACH[r.kind] + 10 })), ...finds.map((f) => ({ x: f.x, z: f.z, r: FIND_REACH[f.kind] + 10 })),
    ]));
    this.scene.add(this.wildlife.group);
    this.waterside = new Waterside(w.geo, st.lit, undefined, islesOpen() ? w.ferries : []);
    this.fish = new Fish((x, z) => this.impacts.splash(x, z), this.waterside.shallows);
    this.waterfowl = new Waterfowl(planWaterfowl(w.geo, falls.map((f) => ({ x: f.x, z: f.z, r: 30 }))), (x, z) => this.impacts.splash(x, z));
    this.scene.add(this.waterside.group, this.fish.group, this.waterfowl.group);
    this.battlefield = new Battlefield(w.geo, planBattlefield(w.geo, [...planWayside(w.geo), ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 9 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 13 }))]));
    this.scene.add(this.battlefield.group);
    this.campSmoke = new CampSmoke(w.geo, roadCamps);
    this.scene.add(buildRoadCamps(w.geo, roadCamps, st.lit), this.campSmoke.group);
    // (over water a pool lies level: on a jetty's deck, not down the lake bed under it)
    this.night = new NightLights(st.lit, (x, z) => Math.max(groundY(w.geo, x, z), WATER_Y));
    this.scene.add(this.night.group);
    for (const light of this.spellLights.lights) this.scene.add(light);
    this.life = new Life(w);
    this.scene.add(this.life.group);
    this.scene.add(this.impacts.group);
    this.scene.add(this.tracks.group);
    this.spindrift = new Spindrift(this.w.geo);
    this.scene.add(this.spindrift.group);
    this.shafts = new Shafts(this.w.geo, this.forest.crowns);
    this.scene.add(this.shafts.group);
    this.springs = new Springs(this.w.geo);
    this.scene.add(this.springs.group);
    this.dungeons = new DungeonView(w);
    // a dungeon built ahead of time gets its shaders compiled for underground light, off the critical path
    this.dungeons.onPrepared = () => this.dungeons.asUnderground(() => this.night.as(false, () => { this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); }));
    this.scene.add(this.dungeons.group);
    // a dungeon's floor is level, unless its plan raises, sinks or slopes it
    this.hazards = new HazardMarks((x, z) => (dungeonAt(x, z) && !dungeonAt(x, z)!.floors ? null : this.w.geo.standY(x, z)));
    this.scene.add(this.hazards.group);
    this.keepViews = st.keepViews;
    this.gateTime = st.gateTime;
    this.beaconFires = st.beaconFires;

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.renderOrder = 2;
    this.scene.add(this.ring);
    this.guardFx = new GuardFx(this.scene);
    this.status = new StatusFx((x, z) => this.w.geo.standY(x, z));
    this.scene.add(this.status.group);
    this.siege = new SiegeSmoke(w.keeps.map((k) => k.site), (x, z) => w.geo.height(x, z));
    this.scene.add(this.siege.group, this.battleLights.mesh);
    this.wallFires = new WallFires(w.keeps.map((k) => k.site), (x, z) => w.geo.height(x, z));
    this.scene.add(this.wallFires.mesh);
  }

  /** Draws this share of each side of the full picture; the browser stretches it to fit. 1 is full sharpness. */
  setSharpness(share: number) {
    this.lowDetail = share < 0.75;
    const ratio = this.fullRatio * share;
    if (Math.abs(ratio - this.renderer.getPixelRatio()) > 1e-4) this.renderer.setPixelRatio(ratio);
  }

  resize(wd: number, ht: number) {
    this.renderer.setSize(wd, ht, false);
    this.camera.aspect = wd / ht;
    this.camera.updateProjectionMatrix();
  }

  /** 0..1 through the day; 0.25 is sunrise, 0.5 noon. */
  dayFrac() {
    return this.w.dayFrac();
  }

  private lighting() {
    const f = this.dayFrac();
    const ang = (f - 0.25) * Math.PI * 2; // 0 at sunrise
    const elev = Math.sin(ang);
    // the sun crosses the sky and goes under; the moon rises opposite as it sets, and rides lower
    const dir = new THREE.Vector3(Math.cos(ang) * 0.8, elev, 0.45).normalize();
    const moonDir = new THREE.Vector3(-Math.cos(ang) * 0.8, 0.2 - elev * 0.3, -0.45).normalize();
    const moon = elev < 0;
    // a sun on the horizon still rakes the ground with light, rather than leaving it in the dark
    const lightDir = moon ? moonDir : new THREE.Vector3(dir.x, Math.max(dir.y, 0.22), dir.z).normalize();
    const day = THREE.MathUtils.smoothstep(elev, -0.15, 0.25);
    // the weather: a shower builds and passes on the world's clock, and the ground stays wet a while after
    const outside = !dungeonAt(this.focus.x, this.focus.z);
    if (this.rainOverride !== null) this.rain = wetness.value = outside ? this.rainOverride : 0;
    else {
      this.rain = easeWeather(this.rain, outside ? showerAt(this.w.t) * rainOver(this.w.geo, this.focus.x, this.focus.z) : 0, this.frameDt);
      wetness.value = easeWet(wetness.value, outside ? this.rain : 0, this.frameDt);
    }
    if (this.stage.wet !== undefined) wetness.value = outside ? this.stage.wet : 0;
    const rain = this.rain;
    this.life.rainfall = rain;
    // in the heaviest of it the cloud flickers, and the thunder comes after
    const struck = this.storm.update(this.frameDt, rain);
    if (struck !== null) this.onThunder(struck);
    const flash = outside ? this.stage.flash ?? this.storm.flash : 0;
    // mist gathers on the low ground before dawn and burns off as the sun climbs
    const mist = this.stage.mist ?? mistAt(f);
    const time = this.stage.sky ?? this.w.t % 36000;
    const moment = skyMoment(this.w.seed, Math.floor(this.w.t / DAY_SECONDS + DAY_START), f,
      this.focus.x, this.focus.z, rain, outside && !inIsles(this.focus.x, this.focus.z), this.stage.event);
    const eclipse = moment?.kind === 'eclipse' ? moment.strength : 0;
    const valley = moment?.kind === 'fog' ? moment.strength : 0;
    this.valley.update(this.w.geo, this.camera.position, valley, this.reducedMotion ? 0 : time, this.lowDetail);
    const dusk = 1 - Math.abs(THREE.MathUtils.smoothstep(elev, -0.2, 0.35) * 2 - 1);
    // one light plays both: it dims to nothing as the sun touches the horizon, so shadows never jump across
    this.sun.intensity = moon ? 0.85 * THREE.MathUtils.smoothstep(-elev, 0, 0.12) : (0.4 + day * 2.0) * THREE.MathUtils.smoothstep(elev, 0, 0.08);
    this.sun.color.set(moon ? '#9db4ff' : '#fff3dc').lerp(new THREE.Color('#ff8a4a'), dusk * 0.7);
    // under rain cloud the sun is a brightness in the grey, and shadows soften away
    this.sun.intensity *= 1 - 0.75 * rain;
    // by night the sky still gives enough light to tell a friend from a foe
    this.hemi.intensity = 1.3 + day * 0.5 + dusk * 0.5;
    this.hemi.color.set('#5a6c9a').lerp(new THREE.Color('#bcd6ff'), day).lerp(new THREE.Color('#ffc09a'), dusk * 0.45);
    const top = new THREE.Color('#0c1838').lerp(new THREE.Color('#3f7fd6'), day).lerp(new THREE.Color('#4a4f96'), dusk * 0.45);
    const hor = new THREE.Color('#24325e').lerp(new THREE.Color('#cfe2f2'), day).lerp(new THREE.Color('#f2a070'), dusk * 0.6);
    const overcastSky = tmpColor.set('#161b26').lerp(tmpColor2.set('#8e99a6'), day);
    top.lerp(overcastSky, rain * 0.85);
    hor.lerp(overcastSky.multiplyScalar(1.22), rain * 0.8);
    this.hemi.color.lerp(overcastSky, rain * 0.45);
    this.hemi.intensity *= (1 - 0.2 * rain) * (1 + 0.3 * flash);
    hor.lerp(tmpColor2.set('#c9cfd6').multiplyScalar(0.3 + 0.7 * day), mist * 0.5);
    if (eclipse) {
      top.lerp(tmpColor.set('#182544'), eclipse);
      hor.lerp(tmpColor.set('#b67a63'), eclipse);
      this.sun.intensity *= 1 - eclipse * 0.72;
      this.hemi.intensity *= 1 - eclipse * 0.24;
    }
    if (valley) hor.lerp(tmpColor.set('#e7c5b9'), valley * 0.55);
    const starsOut = THREE.MathUtils.smoothstep(-elev, -0.04, 0.22) * (1 - rain);
    // the northern lights belong to Hroth: overhead there, a low glow toward it from the other realms
    this.aurora += (starsOut * (sectorOf(this.focus.x, this.focus.z) === 2 ? 1 : 0.22) - this.aurora) * Math.min(1, this.frameDt * 0.5);
    this.sky.update({ time, moment, reducedMotion: this.reducedMotion, lowDetail: this.lowDetail,
      sun: dir, moon: moonDir, day, dusk, stars: starsOut, top, horizon: hor, aurora: this.aurora * (1 - rain), overcast: rain, flash,
      rainbow: this.stage.rainbow ?? rainbowAt(wetness.value, rain, day, dir.y) });
    // a cloud's shadow is deep under the sun and barely there under the moon
    cloudShadow.value = (0.08 + 0.26 * day) * (1 - rain);
    (this.scene.fog as THREE.Fog).color.copy(hor);
    const p = this.focus;
    // underground: no sky, close dark fog, a dim fill, and the torches nearby do the rest
    const dg = dungeonAt(p.x, p.z);
    const fog = this.scene.fog as THREE.Fog;
    this.sky.mesh.visible = !dg;
    this.isles.update(p.x, p.z);
    if (dg) {
      const th = THEMES[dg.theme];
      fog.color.set(th.fog);
      // rooms beyond the next one fall into the dark
      fog.near = 20;
      fog.far = 68;
      this.hemi.intensity = th.hemi;
      this.hemi.color.set(th.ambient);
      this.hemi.groundColor.set(th.ground);
      this.sun.intensity = 0.35;
      this.sun.color.set(th.ambient);
      lightDir.set(0.25, 1, 0.35).normalize();
      this.renderer.setClearColor(th.fog);
    } else {
      // rain draws the far hills in
      fog.near = (140 - 85 * rain) * (1 - 0.8 * mist);
      fog.far = 900 - 320 * rain - 330 * mist * (1 - 0.5 * rain);
      this.hemi.groundColor.set('#5a5040');
    }
    // beyond the reach of the real shadows, shade pools under the trees: as deep as the light is strong
    this.forest.shade.update(p, lightDir, dg || inIsles(p.x, p.z) ? 0 : Math.min(1, this.sun.intensity / 2.2));
    this.sun.position.set(p.x + lightDir.x * 200, p.y + lightDir.y * 200, p.z + lightDir.z * 200);
    this.sun.target.position.copy(p);
    // the water mirrors the same sky: where the sun and moon stand, what colour the air and clouds are
    const wu = (this.water.material as THREE.ShaderMaterial).uniforms;
    wu.sunDir.value.copy(dir);
    wu.moonDir.value.copy(moonDir);
    wu.sunCol.value.set('#fff3dc').lerp(tmpColor.set('#ff8a4a'), dusk * 0.7);
    wu.sunCol.value.multiplyScalar(1 - eclipse * 0.9);
    wu.light.value = (0.3 + 0.7 * day) * (1 - eclipse * 0.33);
    wu.dusk.value = dusk;
    wu.night.value = starsOut;
    wu.overcast.value = rain;
    wu.skyTop.value.copy(top);
    wu.skyHorizon.value.copy(hor);
    wu.cloudLit.value.copy(this.sky.clouds.lit);
    wu.cloudShade.value.copy(this.sky.clouds.shade);
    this.renderer.toneMappingExposure = dg ? 1.0 : 0.85 + day * 0.2;
    const viewHeight = this.renderer.getDrawingBufferSize(this.bufSize).y;
    // well before the first lamp is lit, compile the shaders that take lamplight, so dusk doesn't stutter
    if (!this.nightReady && elev < 0.35 && !dg) {
      this.nightReady = true;
      this.night.as(true, () => { this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); });
    }
    // lamps are lit as the sun nears the hills and put out once it is up
    this.dark = THREE.MathUtils.smoothstep(-elev, -0.2, 0.05);
    // a keep's walls burn while it is hard pressed, and light the night
    this.wallFires.update(this.w.keeps, this.w.t, this.frameDt, wind.value, viewHeight, this.dark, this.camera.position, !!dg);
    this.night.update(p, this.dark, this.w.t, viewHeight, !!dg, this.wallFires.lit);
    // what lives in the open air is lit by the sky: cold and dim at night, warm at dusk
    tmpColor.set('#2c3657').lerp(WHITE, day).lerp(DUSK_LIGHT, dusk * 0.3);
    this.life.update(this.frameDt, wind.value, this.w.player ?? p, this.camera.position, viewHeight, day, THREE.MathUtils.smoothstep(-elev, -0.2, 0.05), tmpColor, !!dg);
    this.impacts.update(this.frameDt, wind.value, viewHeight, tmpColor);
    this.tracks.update(wind.value, tmpColor, !dg);
    this.spindrift.update(wind.value, this.camera.position, tmpColor, !dg);
    // under the trees the sun comes down in beams: none by night or in rain, more in the morning's mist
    this.shafts.update(wind.value, this.camera.position, dir, this.sun.color, moon ? 0 : shaftStrength(elev, rain, mist) * (1 - eclipse), !dg);
    this.springs.update(wind.value, tmpColor, this.dark, !dg);
    // a keep being fought for smokes, and the war's clock says which
    this.siege.update(this.w.keeps, this.w.t, this.frameDt, wind.value, viewHeight, this.dark, tmpColor, !!dg);
    const reports = dg || this.lowDetail || inIsles(p.x, p.z) ? [] : this.w.battles.markers;
    this.battleLights.update(reports, this.w.t, this.camera.position, fog,
      (x, z) => this.w.geo.height(x, z), this.dark, this.reducedMotion);
    this.waterfalls.update(wind.value, viewHeight, tmpColor, !!dg);
    this.campSmoke.update(wind.value, viewHeight, this.dark, tmpColor, !!dg);
    setSpellView(viewHeight);
    this.dungeons.update(dg, p, this.w.t, viewHeight, this.camera.position);
    this.spellLights.update(this.frameDt, p, this.dark, this.lowDetail, (x, z) => this.dungeons.covered(x, z));
    this.hazards.update(this.w.hazards, this.w.t);
  }

  handle(events: GameEvent[]) {
    // A spell's damage is resolved at launch. Only its own projectile should light up the hit.
    let shot: Extract<GameEvent, { type: 'projectile' }> | undefined;
    for (const ev of events) {
      if (ev.type === 'dmg' && this.contacts.match(ev)) continue;
      this.shakeFor(ev);
      switch (ev.type) {
        case 'swing': {
          const v = this.views.get(ev.id);
          if (v) v.rig.swingT = 0;
          // a blade or a club cuts an arc; a bow, a bite and a spell do not
          if (v && v.rig.kind === 'humanoid' && !v.rig.bow && this.nearHero(v.pos)) {
            const arc = styleArc(ev.style ? ABILITIES[ev.style] : undefined);
            const target = this.views.get(ev.target);
            const contact = target && !v.e.mob && !v.e.weapon.ranged && !v.rig.casting ? v.rig.contactTime : undefined;
            if (target && contact !== undefined) this.contacts.start(ev.id, target.e, contact, finishesChain(ev.style));
            this.impacts.swing(v.pos, v.facing, v.rig.height, v.rig.arcTint ? v.rig.arcTint(arc.tint) : arc.tint, arc.wide,
              contact === undefined ? undefined : { id: ev.id, target: ev.target, contact });
          }
          break;
        }
        case 'ability': {
          this.flourish(ev.id, ev.ab, ev.target);
          const by = this.views.get(ev.id), struck = ev.target === undefined ? undefined : this.views.get(ev.target);
          if (by && struck && struck !== by && KNOCKS.has(ev.ab) && this.nearHero(struck.pos)) jolt(struck.hits, 'knock', this.w.t, by.pos.x, by.pos.z, struck.pos.x, struck.pos.z);
          break;
        }
        case 'castStart': {
          const v = this.views.get(ev.id);
          if (v) {
            v.rig.casting = ev.ab;
            v.rig.castT = 0;
            if (ev.ab === 'greyjaw_call') break;
            const style = ev.ab === 'fire_bolt' ? 'coal' : ev.ab === 'frost_lance' ? 'shard' : 'orb';
            const glow = style === 'coal' ? '#ffb347' : style === 'shard' ? '#cfefff' : schoolColor(ABILITIES[ev.ab]?.school ?? 'energy');
            const ab = ABILITIES[ev.ab], cast = v.e.cast;
            const duration = cast ? cast.end - cast.start : ab?.cast ?? 2;
            attachGlow(v.rig, glow, style, duration);
            if (v.gather) v.gather.t = v.gather.dur;
            const rig = v.rig;
            if (ab?.falloff && this.nearHero(v.pos)) {
              v.gather = this.play(collapseFx(v.e.x, v.e.z, ab.radius!, ab.falloff.core, duration, (x, z) => this.w.geo.standY(x, z), ev.ab === 'hoarfrost'));
            } else if (rig.glow && ab?.kind === 'spell' && this.nearHero(v.pos)) {
              v.gather = this.play(gatherFx(glow, () => (rig.glow && rig.casting ? rig.glow.getWorldPosition(tmpVec) : null), duration, Math.random() * 100));
            }
          }
          if (BIG_SPELLS.has(ev.ab)) this.bigCast(ev.id, ev.ab);
          break;
        }
        case 'castEnd': {
          const v = this.views.get(ev.id);
          if (v) {
            v.rig.casting = null;
            if (v.gather) { v.gather.t = v.gather.dur; v.gather = undefined; }
          }
          const b = this.bigBuilds.get(ev.id);
          // a broken cast dies away where it was; a finished one waits for its spell to land
          if (b && !ev.ok) { b.f.dur = b.f.t + b.big.fail(b.f.t); this.bigBuilds.delete(ev.id); }
          break;
        }
        case 'projectile': {
          shot = ev;
          const victim = this.views.get(ev.to);
          const trace = this.marks.onHit(ev, victim?.pos);
          const kind = ev.distortion;
          // Lances land immediately, bolts in flight. Both use the original victim's impact callback.
          const mark = kind && victim && ev.from === this.w.player?.id ? () => {
            trace?.();
            if (!victim.rig.root.visible || this.views.get(ev.to) !== victim) return;
            const centre = victim.pos.clone();
            centre.y += victim.rig.height * 0.55;
            this.play(distortionFx(kind, centre, this.camera.quaternion, victim.e.radius, this.reducedMotion));
          } : trace;
          if (ev.ab === 'fire_bolt') this.fireBolt(ev.from, ev.to, ev.hit !== false, mark);
          else if (ev.ab === 'frost_lance') this.frostLance(ev.from, ev.to, ev.hit !== false, mark);
          else if (ev.ab && LIGHTNING.has(ev.ab)) this.lightning(ev.from, ev.to, ev.ab === 'thunderstrike', ev.hit !== false);
          else if (ev.ab === 'radiant_lance') this.lance(ev.from, ev.to, ev.hit !== false, mark);
          else {
            this.projectile(ev.from, ev.to, ev.school, ev.hit !== false, ev.ab, mark);
            // a drain's life flows back to its caster once the bolt lands
            if (ev.ab && ABILITIES[ev.ab]?.drain && ev.hit !== false) this.drainBack(ev.from, ev.to, ev.school);
          }
          break;
        }
        case 'aoe':
          if (ev.ab === 'volley') this.volley(ev.x, ev.z, ev.r, ev.id);
          else if (ev.ab && BIG_SPELLS.has(ev.ab)) this.bigLand(ev.id, ev.ab, ev.x, ev.z, ev.r, ev.school);
          else if (ev.ab === 'hoarfrost') {
            const cheap = this.farOff(tmpVec.set(ev.x, 0, ev.z));
            this.play(splintersFx(ev.x, ev.z, ev.r, (x, z) => this.w.geo.standY(x, z), ev.id, cheap));
          } else this.aoe(ev.x, ev.z, ev.r, ev.school);
          break;
        case 'levelup': if (this.w.player) this.pillar(this.w.player, ev.level < 0 ? '#ff6b5a' : '#ffe58a'); break;
        case 'heal': {
          const v = this.views.get(ev.id);
          if (!v || ev.amount <= 0) break;
          // a heal only draws a flourish for those near the hero, so distant healers don't catch the eye
          const near = !this.w.player || Math.hypot(v.pos.x - this.w.player.x, v.pos.z - this.w.player.z) < 45;
          if ((ev.ab === 'mend' || ev.ab === 'greater_mend') && !ev.tick) { if (near) this.ribbons(v, ev.ab === 'greater_mend'); }
          else if (ev.ab === 'renew' && ev.tick) { if (near) this.leaf(v, false); }
          else this.sparkle(v, '#7dff9a');
          break;
        }
        case 'buff': {
          const v = this.views.get(ev.id);
          if (!v) break;
          if (ev.ab === 'renew') { if (!this.w.player || Math.hypot(v.pos.x - this.w.player.x, v.pos.z - this.w.player.z) < 45) this.leaf(v, true); }
          else this.sparkle(v, '#9fd0ff');
          break;
        }
        case 'dmg': {
          // Misses, evades and resists share the melee school with a block and a parry.
          const kind = guardKind(ev.result, this.w.player?.id, ev.id, ev.src);
          if (kind) this.guardFx.spawn(kind, ev.id, ev.src, Math.floor(this.w.t * 20) ^ ev.id);
          const hasBurst = shot && shot.hit !== false && shot.from === ev.src && shot.to === ev.id &&
            shot.school === ev.school && this.views.has(ev.src) &&
            (shot.ab === 'fire_bolt' || shot.ab === 'frost_lance' || LIGHTNING.has(shot.ab ?? '') || shot.school === 'void');
          this.showHit(ev, hasBurst);
          shot = undefined;
          break;
        }
        case 'despawn': this.drop(ev.id); break;
      }
    }
  }

  /** `finisher`: the last link of a chain landed, and its spark is the larger one a critical hit gets. */
  private showHit(ev: Extract<GameEvent, { type: 'dmg' }>, hasBurst = false, finisher = false) {
    const struck = this.views.get(ev.id), by = this.views.get(ev.src);
    if (struck && by) this.react(struck, by, ev);
    if (!hasBurst && struck && this.w.player && showsHit(ev.result, ev.amount, Math.hypot(struck.pos.x - this.w.player.x, struck.pos.z - this.w.player.z))) {
      this.impacts.hit(tmpVec.set(struck.pos.x, struck.pos.y + struck.rig.height * 0.6, struck.pos.z), by?.pos.x ?? struck.pos.x, by?.pos.z ?? struck.pos.z, ev.school, ev.crit || finisher);
    }
  }

  /**
   * The struck body answers the blow: a flinch, a brace behind a block, a twist from a parry, a shove
   * from a charge, or, for a heavy killing blow, a throw back before the fall. Bleeding doesn't jolt.
   */
  private react(struck: View, by: View, ev: Extract<GameEvent, { type: 'dmg' }>) {
    if (ev.school === 'bleed' || !this.nearHero(struck.pos)) return;
    const e = struck.e, from = by.pos, to = struck.pos, now = this.w.t;
    if (ev.result === 'block' || ev.result === 'parry') { jolt(struck.hits, ev.result, now, from.x, from.z, to.x, to.z); return; }
    if (ev.result !== 'hit' || ev.amount <= 0) return;
    if (e.dead && (ev.crit || ev.amount >= e.maxHp * 0.2)) { jolt(struck.hits, 'throw', now, from.x, from.z, to.x, to.z); return; }
    if (by.e.charge?.stage === 'rush') { jolt(struck.hits, 'knock', now, from.x, from.z, to.x, to.z); return; }
    jolt(struck.hits, 'flinch', now, from.x, from.z, to.x, to.z, flinchMag(ev.amount, e.maxHp, ev.crit));
  }

  /** Close enough to the hero for a small effect to be worth drawing. */
  private nearHero(at: THREE.Vector3) {
    const p = this.w.player;
    return !!p && Math.hypot(at.x - p.x, at.z - p.z) < 42;
  }

  clearSwings() {
    this.contacts.clear();
    this.impacts.dropSwings();
  }

  private drop(id: number) {
    this.contacts.drop(id);
    this.impacts.dropSwings(id);
    const v = this.views.get(id);
    if (!v) return;
    v.vines?.removeFromParent();
    v.mound?.removeFromParent();
    v.sleep?.dispose();
    v.embers?.dispose();
    this.scene.remove(v.rig.root);
    if (v.plate) {
      this.scene.remove(v.plate);
      (v.plate.material as THREE.SpriteMaterial).map?.dispose();
      v.plate.material.dispose();
    }
    v.rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m instanceof THREE.SkinnedMesh) m.skeleton.dispose();
      if (m.isMesh && m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
      if (m.isMesh && !Array.isArray(m.material) && m.material.userData.raceTint && !m.material.userData.shared) m.material.dispose();
    });
    this.views.delete(id);
  }

  /** Adds one of the spell effects to the scene and lets it run. */
  private play(e: SpellFx): Fx {
    this.scene.add(e.obj);
    const f: Fx = { obj: e.obj, t: 0, dur: e.dur, update: (_f, k) => e.update(k), dispose: () => e.dispose() };
    this.fx.push(f);
    return f;
  }

  /** An instant ability that nothing else draws: a bash, a shout, a leap, a sweep, a vanishing, a second wind. */
  private flourish(id: number, abId: string, targetId?: number) {
    const v = this.views.get(id), ab = ABILITIES[abId], look = abilityLook(ab);
    if (!v || !look || !this.nearHero(v.pos)) return;
    const tint = abilityTint(ab), seed = Math.random() * 100, t = targetId === undefined ? undefined : this.views.get(targetId);
    const head = (w: View) => () => tmpVec.set(w.pos.x, w.pos.y + w.rig.height * 0.85, w.pos.z);
    switch (look) {
      case 'bash': if (t) this.play(bashFx(tint, head(t), seed)); break;
      case 'shout': this.play(shoutFx(tint, head(v), () => v.facing)); break;
      case 'sweep': this.play(sweepFx(tint, () => v.pos, v.rig.height, ab.radius ?? 5)); break;
      case 'vanish': this.play(smokeFx(v.pos, v.rig.height, seed)); break;
      case 'surge': this.sparkle(v, tint); break;
      case 'dash': {
        // the view has yet to catch up with the leap: it still stands where the leap began
        const e = v.e;
        const dark = ab.school === 'void' || !!ab.keepsHidden;
        this.play(dashFx(dark ? SHADOW : tint, v.pos, () => tmpVec.set(e.x, e.y, e.z), v.rig.height, seed, dark));
        if (t && ab.effects?.some((f) => f.type === 'stun')) this.play(bashFx(tint, head(t), seed));
        break;
      }
    }
  }

  /** A fight this far from the hero is drawn with the cheap parts only. */
  private farOff(at: THREE.Vector3) {
    const p = this.w.player;
    return !!p && Math.hypot(at.x - p.x, at.z - p.z) > 70;
  }

  private projectile(from: number, to: number, school: string, hit = true, ab?: string, mark?: () => void) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b) return;
    const { start, end } = this.ends(a, b);
    const cheap = this.farOff(b.pos);
    if (school === 'arrow' || school === 'ranged') this.play(arrowFx(start, end, cheap));
    else {
      // A big area spell gets one pool of light at its centre, not a flash per victim.
      const glow = cheap || (ab && BIG_SPELLS.has(ab)) ? undefined : this.spellLights.bolt(school, from === this.w.player?.id, hit, start);
      this.play(boltFx(school, start, end, hit, Math.random() * 100, cheap, glow, mark));
    }
  }

  /** Lightning, on its target at once: from the hand, or for Thunderstrike from the sky. */
  private lightning(from: number, to: number, sky: boolean, hit: boolean) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b) return;
    const { start, end } = this.ends(a, b), geo = this.w.geo;
    const cheap = this.farFromHero(b.pos.x, b.pos.z, 60);
    if (hit && !cheap) this.spellLights.impact(end(), 'lightning', from === this.w.player?.id, start);
    this.play(lightningFx(() => start, end, { hit, sky, cheap, seed: Math.random() * 100, ground: (x, z) => geo.standY(x, z) }));
  }

  /** Radiant Lance: a beam from hand to target that holds and fades. */
  private lance(from: number, to: number, hit: boolean, mark?: () => void) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b) return;
    const { start, end } = this.ends(a, b);
    if (hit && !this.farOff(b.pos)) this.spellLights.impact(end(), 'light', from === this.w.player?.id, start);
    mark?.();
    this.play(lanceFx(() => start, end, hit, Math.random() * 100));
  }

  /** What a drain takes flows from the target's chest back to the caster's, after the bolt's flight. */
  private drainBack(from: number, to: number, school: string) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b || this.farFromHero(b.pos.x, b.pos.z, 60)) return;
    const chest = (v: View) => () => tmpVec2.set(v.pos.x, v.pos.y + v.rig.height * 0.62, v.pos.z);
    const wait = boltFlight(a.pos.distanceTo(b.pos));
    const back = chest(b), home = chest(a);
    const tgt = new THREE.Vector3(), me = new THREE.Vector3();
    this.play(drainFx(() => tgt.copy(back()), () => me.copy(home()), wait, schoolColor(school), Math.random() * 100));
  }

  /** Where a spell leaves the caster's hand, and where it lands on the target. */
  private ends(a: View, b: View) {
    const start = a.pos.clone().add(new THREE.Vector3(0, a.rig.height * 0.7, 0));
    const end = () => b.pos.clone().add(new THREE.Vector3(0, b.rig.height * 0.55, 0));
    return { start, end };
  }

  /** A soft round dot, so embers aren't drawn as squares. */
  private static dot: THREE.Texture | null = null;
  private emberDot() {
    if (!Renderer.dot) {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const x = c.getContext('2d')!, gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
      Renderer.dot = new THREE.CanvasTexture(c);
    }
    return Renderer.dot;
  }

  private landBolt(kind: 'fire' | 'cold', start: THREE.Vector3, at: THREE.Vector3) {
    this.play(boltImpact(kind, at, at.clone().sub(start).normalize(), Math.random() * 100, this.farOff(at)));
  }

  /** Fire Bolt: a dense coal with a short ragged tail of embers; a low outward puff where it lands. */
  private fireBolt(from: number, to: number, hit: boolean, mark?: () => void) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b) return;
    const { start, end } = this.ends(a, b);
    const o = new THREE.Group();
    const coreG = new THREE.IcosahedronGeometry(0.17, 1), shellG = new THREE.IcosahedronGeometry(0.3, 1);
    const coreM = new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true });
    const shellM = new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
    o.add(new THREE.Mesh(coreG, coreM), new THREE.Mesh(shellG, shellM));
    // the tail: a capped handful of embers dropped behind the coal, each fading as it falls
    const N = 14;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), age = new Float32Array(N).fill(9), vel = new Float32Array(N * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tm = new THREE.PointsMaterial({ size: 0.3, map: this.emberDot(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const tail = new THREE.Points(tg, tm);
    tail.frustumCulled = false;
    this.scene.add(tail);
    const d = start.distanceTo(end());
    const glow = !this.farOff(b.pos) ? this.spellLights.bolt('fire', from === this.w.player?.id, hit, start) : undefined;
    let next = 0, last = -1;
    this.scene.add(o);
    this.fx.push({
      obj: o, t: 0, dur: Math.max(0.12, d / 38),
      update: (f, k) => {
        const e = end();
        o.position.lerpVectors(start, e, k);
        o.position.y += Math.sin(k * Math.PI) * 0.3;
        glow?.(o.position, k);
        const fade = hit ? 1 : 1 - Math.max(0, (k - 0.7) / 0.3);
        coreM.opacity = fade;
        shellM.opacity = 0.6 * fade;
        o.scale.setScalar(hit ? 1 : 0.6 + 0.4 * fade);
        const dt = last < 0 ? 0 : f.t - last;
        last = f.t;
        // shed one ember a frame while time runs, ring-buffered
        if (dt > 0) {
          const i = next++ % N;
          age[i] = 0;
          pos[i * 3] = o.position.x + (Math.random() - 0.5) * 0.15;
          pos[i * 3 + 1] = o.position.y + (Math.random() - 0.5) * 0.15;
          pos[i * 3 + 2] = o.position.z + (Math.random() - 0.5) * 0.15;
          vel[i * 3] = (Math.random() - 0.5) * 0.8; vel[i * 3 + 1] = 0.3 + Math.random() * 0.5; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
        }
        for (let j = 0; j < N; j++) {
          age[j] += dt;
          pos[j * 3] += vel[j * 3] * dt; pos[j * 3 + 1] += vel[j * 3 + 1] * dt; pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
          const life = Math.max(0, 1 - age[j] / 0.45) * fade;
          col[j * 3] = life; col[j * 3 + 1] = life * 0.45; col[j * 3 + 2] = life * 0.1;
        }
        tg.attributes.position.needsUpdate = true;
        tg.attributes.color.needsUpdate = true;
      },
      dispose: () => {
        coreG.dispose(); shellG.dispose(); coreM.dispose(); shellM.dispose();
        this.scene.remove(tail); tg.dispose(); tm.dispose();
        if (hit) this.landBolt('fire', start, end());
        mark?.();
      },
    });
  }

  /** Frost Lance: a long three-faceted shard flying point-first with a thin straight wake; splinters on a hit. */
  private frostLance(from: number, to: number, hit: boolean, mark?: () => void) {
    const a = this.views.get(from), b = this.views.get(to);
    if (!a || !b) return;
    const { start, end } = this.ends(a, b);
    // three faces in three shades, so the shard reads as cut ice
    const sg = new THREE.ConeGeometry(0.1, 1.25, 3).rotateX(Math.PI / 2).toNonIndexed();
    const n = sg.attributes.position.count, sc = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 3) {
      const f = [[0.85, 0.95, 1], [0.6, 0.82, 0.98], [0.75, 0.9, 1]][(i / 3) % 3];
      for (let j = 0; j < 3; j++) sc.set(f, (i + j) * 3);
    }
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const sm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
    const shard = new THREE.Mesh(sg, sm);
    const wg = new THREE.CylinderGeometry(0.018, 0.018, 1, 4).rotateX(Math.PI / 2);
    const wm = new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const wake = new THREE.Mesh(wg, wm);
    const o = new THREE.Group();
    o.add(shard, wake);
    this.scene.add(o);
    const d = start.distanceTo(end());
    const glow = !this.farOff(b.pos) ? this.spellLights.bolt('cold', from === this.w.player?.id, hit, start) : undefined;
    this.fx.push({
      obj: o, t: 0, dur: frostLanceFlight(d),
      update: (_f, k) => {
        const e = end();
        const p = new THREE.Vector3().lerpVectors(start, e, k);
        glow?.(p, k);
        shard.position.copy(p);
        shard.lookAt(e);
        // the wake: up to 3 m of thin straight line behind the point
        const len = Math.max(0.01, Math.min(3, p.distanceTo(start)));
        const dir = e.clone().sub(start).normalize();
        wake.position.copy(p).addScaledVector(dir, -len / 2 - 0.5);
        wake.lookAt(p);
        wake.scale.set(1, 1, len);
        const fade = hit ? 1 : 1 - Math.max(0, (k - 0.7) / 0.3);
        sm.opacity = fade;
        wm.opacity = 0.5 * fade;
      },
      dispose: () => {
        sg.dispose(); sm.dispose(); wg.dispose(); wm.dispose();
        if (hit) this.landBolt('cold', start, end());
        mark?.();
      },
    });
  }

  /**
   * Volley: a handful of arrows come down at a slant from the archer's side, landing over a third
   * of a second across the area, each with a puff of dust, then they fade. The area is fixed
   * where the volley was loosed, and it is one cluster however many it catches.
   */
  private volley(x: number, z: number, r: number, from: number) {
    const N = 10, STAGGER = 0.33, FLIGHT = 0.28, LINGER = 0.5;
    const src = this.views.get(from);
    // the arrows come from the archer's side of the area
    let dx = src ? x - src.pos.x : 1, dz = src ? z - src.pos.z : 0;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const lands: THREE.Vector3[] = [], starts: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      // spread evenly over the disc (sunflower spiral), with a little jitter
      const a = i * 2.39996 + Math.random() * 0.4, rr = r * 0.92 * Math.sqrt((i + 0.5) / N);
      const lx = x + Math.cos(a) * rr, lz = z + Math.sin(a) * rr;
      const land = new THREE.Vector3(lx, this.w.geo.standY(lx, lz), lz);
      lands.push(land);
      starts.push(land.clone().add(new THREE.Vector3(-dx * 5.5, 9, -dz * 5.5)));
    }
    // a pale shaft, an iron head, white fletching: readable against grass and stone alike
    const part = (geo: THREE.BufferGeometry, col: string) => {
      const n = geo.toNonIndexed();
      geo.dispose();
      const c = new THREE.Color(col), a = new Float32Array(n.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
      n.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return n;
    };
    const g = mergeGeometries([
      part(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), '#c8a774'),
      part(new THREE.ConeGeometry(0.08, 0.22, 4).translate(0, 0.76, 0), '#5d6066'),
      part(new THREE.BoxGeometry(0.18, 0.24, 0.012).translate(0, -0.54, 0), '#f2ede2'),
      part(new THREE.BoxGeometry(0.012, 0.24, 0.18).translate(0, -0.54, 0), '#f2ede2'),
    ])!;
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
    const arrows = new THREE.InstancedMesh(g, m, N);
    arrows.frustumCulled = false;
    const dust = new Float32Array(N * 3), dcol = new Float32Array(N * 3);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    dg.setAttribute('color', new THREE.BufferAttribute(dcol, 3));
    const dm = new THREE.PointsMaterial({ size: 1.2, map: dustDot(), vertexColors: true, transparent: true, depthWrite: false });
    const puffs = new THREE.Points(dg, dm);
    puffs.frustumCulled = false;
    const o = new THREE.Group();
    o.add(arrows, puffs);
    this.scene.add(o);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(1, 1, 1), S0 = new THREE.Vector3(0, 0, 0);
    const dir = new THREE.Vector3(), at = new THREE.Vector3();
    const dur = STAGGER + FLIGHT + LINGER;
    this.fx.push({
      obj: o, t: 0, dur,
      update: (_f, k) => {
        const tau = k * dur;
        for (let i = 0; i < N; i++) {
          const t0 = (i / N) * STAGGER, s = (tau - t0) / FLIGHT;
          dir.subVectors(lands[i], starts[i]).normalize();
          if (s < 0) { M.compose(starts[i], Q, S0); arrows.setMatrixAt(i, M); dust.set([lands[i].x, lands[i].y, lands[i].z], i * 3); continue; }
          // in flight, then stuck point-down in the ground
          at.lerpVectors(starts[i], lands[i], Math.min(1, s));
          if (s >= 1) at.addScaledVector(dir, 0.25);
          Q.setFromUnitVectors(UP, dir);
          M.compose(at, Q, S1);
          arrows.setMatrixAt(i, M);
          // the strike: a puff of pale dust that rises a little; hidden until the arrow lands
          const p = s >= 1 ? Math.min(1, (tau - t0 - FLIGHT) / 0.35) : -1;
          dust[i * 3 + 1] = p < 0 ? lands[i].y - 50 : lands[i].y + 0.2 + p * 0.3;
          dcol.set([0.86, 0.78, 0.62], i * 3);
        }
        arrows.instanceMatrix.needsUpdate = true;
        dg.attributes.position.needsUpdate = true;
        dg.attributes.color.needsUpdate = true;
        m.opacity = tau < dur - 0.25 ? 1 : (dur - tau) / 0.25;
        dm.opacity = 0.75 * (tau < dur - 0.35 ? 1 : Math.max(0, (dur - tau) / 0.35));
        dm.size = 0.9 + 0.7 * Math.min(1, tau / dur);
      },
      dispose: () => { g.dispose(); m.dispose(); dg.dispose(); dm.dispose(); arrows.dispose(); },
    });
  }

  /** Big spells playing now, so a siege of casters falls back to plain bursts. */
  private bigLive() {
    let n = 0;
    for (const f of this.fx) if (f.big) n++;
    return n;
  }

  /** Plays one of the big spells' parts, timed in seconds. */
  private playBig(big: BigFx): Fx {
    this.scene.add(big.obj);
    const f: Fx = { obj: big.obj, t: 0, dur: big.dur, big: true, update: (fx) => big.update(fx.t), dispose: () => big.dispose() };
    this.fx.push(f);
    return f;
  }

  /** A big spell's build-up over its target while it is cast, unless it is far off or too many are playing. */
  private bigCast(id: number, ab: string) {
    const e = this.w.get(id);
    if (!e?.cast || this.farFromHero(e.x, e.z, BIG.far) || this.bigLive() >= BIG.most) return;
    const geo = this.w.geo, w = this.w, tid = e.cast.target, last = new THREE.Vector3(e.x, e.y, e.z);
    const t0 = w.get(tid);
    if (t0) last.set(t0.x, geo.standY(t0.x, t0.z), t0.z);
    // it follows the target while it lives, and holds where it was last
    const target = () => {
      const t = w.get(tid);
      if (t && !t.dead) last.set(t.x, geo.standY(t.x, t.z), t.z);
      return last;
    };
    const big = bigBuild(ab, target, Math.max(0.2, e.cast.end - e.cast.start), ABILITIES[ab]?.radius ?? 9, (x, z) => geo.standY(x, z), Math.random() * 100);
    if (big) this.bigBuilds.set(id, { f: this.playBig(big), big });
  }

  /** A big spell landing: its own arrival near the hero, a plain burst far off or in a crowd of them. */
  private bigLand(id: number, ab: string, x: number, z: number, r: number, school: string) {
    const b = this.bigBuilds.get(id);
    if (b) { b.f.t = b.f.dur; this.bigBuilds.delete(id); }
    const geo = this.w.geo;
    const big = this.farFromHero(x, z, BIG.far) || this.bigLive() >= BIG.most ? null : bigImpact(ab, x, z, r, (px, pz) => geo.standY(px, pz), Math.random() * 100);
    if (!this.farFromHero(x, z, BIG.far)) {
      this.spellLights.impact(tmpVec.set(x, geo.standY(x, z) + 1.4, z), school, id === this.w.player?.id);
    }
    if (big) this.playBig(big);
    else this.aoe(x, z, r, school);
  }

  private farFromHero(x: number, z: number, far: number) {
    const p = this.w.player;
    return !!p && Math.hypot(x - p.x, z - p.z) > far;
  }

  private aoe(x: number, z: number, r: number, school: string) {
    const geo = this.w.geo;
    this.play(burstFx(school, x, z, r, (px, pz) => geo.standY(px, pz), Math.random() * 100, this.farOff(tmpVec.set(x, 0, z))));
  }

  private pillar(e: Entity, col: string) {
    const geo = this.w.geo;
    this.play(pillarFx(col, () => tmpVec.set(e.x, e.y, e.z), Math.random() * 100, (x, z) => geo.standY(x, z)));
  }

  private sparkle(v: View, col: string) {
    const geo = this.w.geo;
    this.play(twinkleFx(col, () => v.pos, v.rig.height, Math.random() * 100, (x, z) => geo.standY(x, z)));
  }

  /**
   * Mend: two thin ribbons rise from the recipient's feet, round either side, and meet before
   * the chest. Greater Mend sweeps a broader arc. They follow the recipient and fade.
   */
  private ribbons(v: View, greater: boolean) {
    const o = new THREE.Group();
    const R = greater ? 0.85 : 0.6, h = v.rig.height;
    const chest = h * 0.62, face = -v.facing;
    const mats: THREE.MeshBasicMaterial[] = [], geos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const s = i / 16;
        // from behind the body, round the side, to a point just in front of the chest
        const a = face + Math.PI + side * s * Math.PI * (greater ? 1.1 : 1);
        const r = R * (1 - s) + 0.32 * s;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.08 + chest * Math.pow(s, 0.85), -Math.sin(a) * r));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, greater ? 0.05 : 0.035, 5, false);
      const m = new THREE.MeshBasicMaterial({ color: greater ? '#d6ffc8' : '#b4ffc8', transparent: true, depthWrite: false });
      o.add(new THREE.Mesh(g, m));
      mats.push(m);
      geos.push(g);
    }
    // where they meet, a small bright knot
    const kg = new THREE.OctahedronGeometry(greater ? 0.14 : 0.1, 0), km = new THREE.MeshBasicMaterial({ color: '#eaffe0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const knot = new THREE.Mesh(kg, km);
    knot.position.set(Math.cos(face) * 0.32, 0.08 + chest, -Math.sin(face) * 0.32);
    o.add(knot);
    this.scene.add(o);
    this.fx.push({
      obj: o, t: 0, dur: 1.1,
      update: (_f, k) => {
        o.position.copy(v.pos);
        // climb for the first third, then fade
        const grow = Math.min(1, k / 0.35);
        for (const g of geos) g.setDrawRange(0, Math.floor((g.index!.count * grow) / 6) * 6);
        const fade = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
        for (const m of mats) m.opacity = fade;
        km.opacity = k < 0.3 ? 0 : fade;
        knot.scale.setScalar(k < 0.3 ? 0.01 : 1 + (k - 0.3) * 1.5);
        knot.rotation.y = k * 4;
      },
      dispose: () => { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); kg.dispose(); km.dispose(); },
    });
  }

  private static leafGeo: THREE.BufferGeometry | null = null;
  /**
   * Renew: a small leaf by the recipient's shoulder. It unfurls when Renew is cast and pulses
   * once on each tick that heals. It's a brief mote each time, so nothing lingers once Renew ends.
   */
  private leaf(v: View, unfurl: boolean) {
    if (!Renderer.leafGeo) {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.quadraticCurveTo(0.2, 0.18, 0, 0.42);
      sh.quadraticCurveTo(-0.2, 0.18, 0, 0);
      Renderer.leafGeo = new THREE.ShapeGeometry(sh, 6);
    }
    const m = new THREE.MeshBasicMaterial({ color: '#c6ff9e', transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const rim = new THREE.MeshBasicMaterial({ color: '#1d5a22', transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const vein = new THREE.MeshBasicMaterial({ color: '#2f7a2c', transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const leaf = new THREE.Mesh(Renderer.leafGeo, m);
    leaf.renderOrder = 4;
    // a dark rim behind, so the leaf reads against sky and grass alike
    const back = new THREE.Mesh(Renderer.leafGeo, rim);
    back.scale.set(1.18, 1.12, 1);
    back.position.set(0, -0.025, -0.002);
    back.renderOrder = 3;
    leaf.add(back);
    const vg = new THREE.PlaneGeometry(0.025, 0.34).translate(0, 0.2, 0.002);
    const vm = new THREE.Mesh(vg, vein);
    vm.renderOrder = 5;
    leaf.add(vm);
    const o = new THREE.Group();
    o.add(leaf);
    this.scene.add(o);
    const h = v.rig.height;
    this.fx.push({
      obj: o, t: 0, dur: unfurl ? 1.4 : 0.8,
      update: (_f, k) => {
        // beside the head, over the shoulder: clear of the body and below the nameplate
        const side = -v.facing + Math.PI / 2;
        o.position.set(v.pos.x + Math.cos(side) * 0.5, v.pos.y + h * 0.68, v.pos.z - Math.sin(side) * 0.5);
        o.scale.setScalar(1.5);
        o.lookAt(this.camera.position.x, o.position.y, this.camera.position.z);
        if (unfurl) {
          // opens from a curled bud, sways, fades
          const open = Math.min(1, k / 0.35);
          leaf.scale.set(0.15 + 0.85 * open, 0.4 + 0.6 * open, 1);
          leaf.rotation.z = (1 - open) * 1.2 + Math.sin(k * 9) * 0.1 * open;
        } else {
          // one gentle pulse
          const p = Math.sin(Math.min(1, k / 0.6) * Math.PI);
          leaf.scale.setScalar(0.8 + 0.35 * p);
          leaf.rotation.z = 0.15;
        }
        const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        m.opacity = 0.95 * fade;
        rim.opacity = 0.9 * fade;
        vein.opacity = 0.9 * fade;
      },
      dispose: () => { m.dispose(); rim.dispose(); vein.dispose(); vg.dispose(); },
    });
  }

  private makePlate(info: PlateInfo, marked: boolean): THREE.Sprite {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.font = 'bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.fillStyle = info.color;
    const y = info.sub ? 58 : 80;
    if (marked) {
      // Two tied loops in flax cord, beside the name even after another foe is selected.
      const x = Math.max(26, 256 - ctx.measureText(info.text).width / 2 - 30);
      ctx.save();
      ctx.translate(x, y - 15);
      ctx.lineCap = 'round';
      const cord = new Path2D('M-19 17 L11 -8 C28 -24 28 6 12 5 L-12 -5 C-29 -9 -29 20 -10 8 L18 -15');
      ctx.strokeStyle = '#291e17'; ctx.lineWidth = 13; ctx.stroke(cord);
      ctx.strokeStyle = '#ffda82'; ctx.lineWidth = 6; ctx.stroke(cord);
      ctx.restore();
    }
    ctx.strokeText(info.text, 256, y);
    ctx.fillText(info.text, 256, y);
    if (info.mark) {
      // the difficulty mark after the name, outlined like the name so it holds on snow and in the dark
      const x = Math.min(512 - 30, 256 + ctx.measureText(info.text).width / 2 + 34);
      ctx.save();
      ctx.translate(x - 25, y - 40);
      ctx.scale(3.1, 3.1);
      const mark = new Path2D(info.mark);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.2;
      ctx.stroke(mark);
      ctx.fill(mark);
      ctx.restore();
    }
    if (info.sub) {
      ctx.font = 'italic 32px Georgia, serif';
      ctx.fillStyle = '#e6dcc4';
      ctx.strokeText(info.sub, 256, 104);
      ctx.fillText(info.sub, 256, 104);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    sp.scale.set(4, 1, 1);
    sp.renderOrder = 3;
    return sp;
  }

  /**
   * Use the procedural crawler until its armour loads. Other sculpted models wait for their
   * download, using the procedural rig if the download fails.
   */
  private makeView(e: Entity, partySlot?: number): View | undefined {
    const person = e.mob ? FOLK.has(e.mob.id) : PEOPLE.has(e.kind);
    const creature = e.mob?.variant ? creatureAssets.get(e.mob.variant) : undefined;
    const hero = !creature && person ? heroAssets.get(heroModel(e)) : undefined;
    const waitingForCrawler = e.mob?.variant === 'ice_crawler' && creature === undefined;
    if (!waitingForCrawler && creature === undefined && hero === undefined && (e.mob?.variant || person)) return undefined;
    const worn = e.kind === 'player' && this.w.char ? gearLook(this.w.char.equip) : undefined;
    const rig = creature ? buildCreature(e, creature) : hero ? buildHero(e, hero, partySlot, worn) : buildRig(e, partySlot);
    const v: View = { e, rig, grip: gripKey(e), worn: worn && gearKey(worn), pos: new THREE.Vector3(e.x, e.y, e.z), facing: e.facing, sculpted: !!hero, partySlot, hits: [] };
    if (e.affix) {
      // a champion stands in a thin ring of its trick's colour, to be told from its camp before the pull
      const ring = new THREE.Mesh(ringGeometry(), ringMaterial(AFFIXES[e.affix].colour));
      ring.scale.setScalar(1.15);
      ring.position.y = 0.06;
      ring.renderOrder = 2;
      rig.root.add(ring);
    }
    if (hero && e === this.w.player) v.feet = plantedFeet(rig.root);
    this.views.set(e.id, v);
    this.scene.add(rig.root);
    if (waitingForCrawler) {
      creatureAssets.request('ice_crawler').then(() => {
        // Rebuild on the next visible frame, provided this fallback is still in the scene.
        if (this.views.get(e.id) === v) this.drop(e.id);
      }, () => { /* Keep the procedural spider on a failed download. */ });
    }
    return v;
  }

  /** Brings the scene up to date and draws it. With `draw` false it is only brought up to date (see `driven` in `main.ts`). */
  render(dt: number, draw = true) {
    const w = this.w;
    const now = w.t;
    wind.value += dt;
    this.frameDt = dt;
    // Advance with the animation mixer, before applying this frame's recoil to either actor.
    this.contacts.update(dt, (ev, finisher) => {
      this.shakeFor(ev);
      this.showHit(ev, false, finisher);
    });
    const anchor = w.player ?? this.focus;
    this.marks.update(dt, anchor, this.camera.position, this.lowDetail);
    this.grass.update(anchor.x, anchor.z);
    // whoever is in the grass near the hero parts it
    const treading = walkers(w.list, w.player ?? undefined);
    for (let i = 0; i < TREADERS; i++) tread.value[i].set(treading[i]?.x ?? 0, treading[i]?.z ?? 0, treading[i]?.r ?? 0);
    // and kicks up whatever is underfoot; a dungeon's floor is swept
    if (!dungeonAt(anchor.x, anchor.z)) { this.impacts.tread(treading, w.geo); this.tracks.tread(treading, w.geo, wind.value); }
    const cam = this.camera.position;
    this.forest.update(cam);
    // a tree between the lens and the hero opens a window on them
    const hero = w.player ? this.views.get(w.player.id) : undefined;
    if (hero && !dungeonAt(anchor.x, anchor.z)) {
      this.camera.updateMatrixWorld();
      sightTo.value.set(hero.pos.x, hero.pos.y + hero.rig.height * 0.6, hero.pos.z).applyMatrix4(tmpMat.copy(this.camera.matrixWorld).invert());
    } else sightTo.value.set(0, 0, 0);
    this.lairs.update(cam.x, cam.z, now, this.dark);
    // the camps' list is new once the isles are peopled: follow it
    if (this.isleLairs.camps !== this.w.isleCamps) {
      this.scene.remove(this.isleLairs.group);
      this.isleLairs = new Lairs(this.w.geo, this.w.isleCamps);
      this.scene.add(this.isleLairs.group);
    }
    this.isleLairs.update(cam.x, cam.z, now, this.dark);
    this.waterside.update(now);
    this.isles.bob(now);
    this.fish.update(dt, cam.x, cam.z, w.geo, this.rain > .03 || !!dungeonAt(anchor.x, anchor.z));
    this.battlefield.update(cam.x, cam.z);
    // a plundered farm: its sails hang still and its flock is gone
    const quiet = farmQuiet(w.char) ? w.char!.realm : -1;
    this.farms.update(now, quiet);
    this.lanes.update(cam.x, cam.z);
    this.stake.update(w.survey.task(), w.char?.realm ?? 0, now);
    this.ruins.update(cam.x, cam.z);
    this.finds.update(cam.x, cam.z);
    this.flocks.update(dt, now, w.player ?? null, cam.x, cam.z, Math.random, quiet);
    this.wildlife.update(dt, now, w.player ?? null, cam.x, cam.z);
    this.waterfowl.update(dt, now, w.player ?? null, cam.x, cam.z);
    const p = w.player;
    const tgt = p ? w.get(p.target) : undefined;
    const marked = w.markedRoot();
    const seen = new Set<number>();
    const smooth = 1 - Math.exp(-dt * 18);
    for (const e of w.list) {
      const dx = e.x - cam.x, dz = e.z - cam.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > ACTOR_RANGE * ACTOR_RANGE && e !== p && e !== tgt) continue;
      if (e.kind === 'door') continue;
      seen.add(e.id);
      const partySlot = e.kind === 'companion' && p && e.leader === p.id ? e.slot : undefined;
      let v = this.views.get(e.id);
      if (v && e === p && v.grip !== gripKey(e)) {
        this.drop(e.id);
        v = undefined;
      }
      v ??= this.makeView(e, partySlot);
      if (!v) continue;
      if (e === p && v.rig.dress && w.char) {
        // equipping a piece changes that part of the body; nothing is rebuilt
        const look = gearLook(w.char.equip), key = gearKey(look);
        if (key !== v.worn) { v.rig.dress(look); v.worn = key; }
      }
      // Dismissal shifts the remaining hirelings down one slot in place.
      if (v.partySlot !== partySlot) {
        const clasp = v.rig.body.getObjectByName('CompanyBadge') as THREE.Mesh | undefined;
        const drawing = companyBadge(partySlot);
        if (clasp && drawing) clasp.material = drawing.material;
        if (clasp) clasp.visible = !!drawing && !v.ghost;
        v.partySlot = partySlot;
      }
      const before = v.pos.clone();
      if (v.pos.distanceToSquared(new THREE.Vector3(e.x, e.y, e.z)) > 100) v.pos.set(e.x, e.y, e.z);
      else v.pos.lerp(new THREE.Vector3(e.x, e.y, e.z), e === p ? Math.min(1, smooth * 1.6) : smooth);
      let df = e.facing - v.facing;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      v.facing += df * Math.min(1, smooth * 1.4);
      v.rig.root.position.copy(v.pos);
      v.rig.root.rotation.y = -v.facing;
      const moved = Math.hypot(v.pos.x - before.x, v.pos.z - before.z);
      if (d2 < 110 * 110 || e === p) {
        v.feet?.restore();
        animate(v.rig, e, dt, moved, now);
        const stunned = e.effects.some((f) => f.type === 'stun');
        if (v.hits.length || stunned || v.rig.body.position.x || v.rig.body.rotation.z) {
          applyPose(v.rig.body, pose(v.hits, now, v.facing, stunned, e.dead, tmpPose), e.dead);
        }
        if (v.feet) {
          // Raised sills and dungeon stairs don't follow the outdoor terrain mesh.
          const pos = v.pos;
          const grounded = !e.dead && !e.vy && pos.y > WATER_Y && !dungeonAt(e.x, e.z)
            && !w.entrances.some(d => doorPaved(d, pos.x, pos.z));
          v.feet.update(dt, grounded ? this.footGround : undefined);
        }
      }
      // stealthed, or in a room of the dungeon the hero hasn't seen yet (the party is always shown)
      const unseen = !!p && ((!!e.stealthed && !w.canSee(p, e)) || (e !== p && e.leader !== p.id && this.dungeons.covered(e.x, e.z)));
      v.rig.root.visible = !(e === p && this.hidePlayer) && !unseen;
      setGhost(v, !!e.stealthed && !unseen);
      // a trapdoor spider waiting, or dug in, shows only as a faint mound of earth
      const buried = !!e.mob?.burrows && !e.dead && (unseen || !!e.burrowed);
      if (buried && !v.mound) {
        v.mound = new THREE.Mesh(moundGeometry(), moundMaterial);
        v.mound.scale.setScalar(e.scale);
        this.scene.add(v.mound);
      }
      if (v.mound) {
        v.mound.visible = buried;
        v.mound.position.set(v.pos.x, v.pos.y - 0.05, v.pos.z);
        if (e.burrowed) v.rig.root.visible = false;
      }
      const showVines = v.rig.root.visible && !e.dead;
      const root = showVines && e.effects.find(f => f.type === 'root' && f.ab === 'entangle');
      if (root && !v.vines) {
        v.vines = new EntangleVines(e.radius);
        this.scene.add(v.vines);
      }
      if (v.vines) {
        if (root) v.vines.position.copy(v.pos);
        if (!showVines || !v.vines.pose(root ? now - root.start : undefined, dt)) {
          v.vines.removeFromParent();
          v.vines = undefined;
        }
      }
      // wards, stuns, burns, slows, roots, silences, rage and haste show on whoever carries them
      if (showVines && p && e.effects.length && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < STATUS.reach ** 2) {
        this.marked.push({ id: e.id, x: v.pos.x, y: v.pos.y, z: v.pos.z, radius: e.radius, height: v.rig.height, effects: e.effects, moving: e.moved > 0.01 || e.attacking, facing: v.facing });
      }
      if (showVines && d2 < 40 * 40 && e.timedGuard?.phase === 'guard' && e.timedGuard.until > now) {
        if (!v.stance) {
          v.stance = guardStance();
          v.rig.root.add(v.stance);
        }
        v.stance.visible = true;
      } else if (v.stance) v.stance.visible = false;
      if (e.cls === 'thornguard') {
        const b = showVines && d2 < 30 * 30 && w.briars(e);
        if (b) {
          v.briars ??= attachBriars(v.rig.root);
          v.briars?.(b.count, this.reducedMotion ? 1 : Math.min(1, (now - b.last) * 6));
        } else v.briars?.(0, 0);
      }
      const embers = showVines && p && w.embers(p, e);
      if (embers) {
        if (!v.embers) {
          v.embers = new FireEmbers();
          this.scene.add(v.embers.points);
        }
        v.embers.points.position.copy(v.pos);
        v.embers.points.position.y += 0.62 * v.rig.height;
        v.embers.points.quaternion.copy(this.camera.quaternion);
        v.embers.pose(embers.count, now, e.radius, this.reducedMotion);
      } else if (v.embers) {
        v.embers.dispose();
        v.embers = undefined;
      }
      // z's drift up from anyone mesmerized
      const asleep = showVines && d2 < 70 * 70 && e.effects.some(f => f.type === 'mez');
      if (asleep && !v.sleep) {
        v.sleep = new SleepMotes(v.rig.height, e.id * 0.37);
        this.scene.add(v.sleep);
      } else if (!asleep && v.sleep) {
        v.sleep.dispose();
        v.sleep = undefined;
      }
      if (v.sleep) {
        v.sleep.position.copy(v.pos);
        v.sleep.pose(now);
      }
      // nameplates
      const near = d2 < 45 * 45 || e === tgt || e === marked;
      const info = near && e !== p && !unseen && !this.clean ? this.plateInfo(e) : null;
      if (info && (info.show || e === marked) && !e.dead) {
        const key = `${info.text}|${info.sub}|${info.color}|${info.mark ?? ''}|${e === marked}`;
        if (v.plateKey !== key) {
          if (v.plate) { this.scene.remove(v.plate); (v.plate.material as THREE.SpriteMaterial).map?.dispose(); v.plate.material.dispose(); }
          v.plate = this.makePlate(info, e === marked);
          v.plateKey = key;
          this.scene.add(v.plate);
        }
        const pl = v.plate!;
        pl.visible = true;
        pl.position.set(v.pos.x, v.pos.y + v.rig.height + 0.45, v.pos.z);
        const s = plateScale(Math.sqrt(d2), this.camera.position.distanceTo(pl.position));
        pl.scale.set(2.6 * s, 0.65 * s, 1);
      } else if (v.plate) v.plate.visible = false;
    }
    for (const id of [...this.views.keys()]) if (!seen.has(id)) this.drop(id);
    const rune = p?.focusRune;
    if (this.engraving && this.engraving.rune !== rune) {
      const { mesh } = this.engraving;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      this.engraving = undefined;
    }
    if (rune && !this.engraving) {
      const dungeon = dungeonAt(rune.x, rune.z);
      const mesh = focusEngraving(rune.x, rune.z, (x, z) =>
        dungeon && !walkable(dungeon, x, z) ? null : w.geo.standY(x, z));
      this.scene.add(mesh);
      this.engraving = { rune, mesh };
    }
    if (this.engraving && rune && p) {
      this.engraving.mesh.material.opacity = (w.inFocusRune(p) ? 0.95 : 0.55) * Math.min(1, Math.max(0, rune.until - now) * 2);
    }
    this.status.update(p && !this.clean ? planStatus(this.marked, p.x, p.z, now) : [], dt);
    this.marked.length = 0;
    // target ring
    if (tgt && !tgt.dead && !this.clean) {
      const tv = this.views.get(tgt.id);
      const pos = tv ? tv.pos : new THREE.Vector3(tgt.x, tgt.y, tgt.z);
      this.ring.visible = true;
      this.ring.position.set(pos.x, w.geo.standY(pos.x, pos.z) + 0.12, pos.z);
      this.ring.scale.setScalar(Math.max(0.9, tgt.radius * 1.9));
      (this.ring.material as THREE.MeshBasicMaterial).color.set(this.targetColor(tgt));
    } else this.ring.visible = false;
    // keeps
    this.keepViews.forEach((kv, i) => {
      const k = w.keeps[i];
      if (kv.owner !== k.owner) {
        kv.owner = k.owner;
        kv.roofMat.color.set(ownerColor(k.owner));
        kv.tentMat.color.set(ownerColor(k.owner));
        const banner = clothMaterial(k.owner, 'banner');
        const flag = clothMaterial(k.owner, 'flag');
        for (const b of kv.banners) {
          b.material = b.userData.wave ? flag : banner;
          b.userData.owner = k.owner;
        }
      }
      const door = w.get(k.doorId);
      const open = !door || door.dead;
      if (door && !door.dead) {
        const health = door.hp / door.maxHp;
        kv.door.geometry = kv.doorStages[gateStage(health)];
      }
      kv.door.visible = !open;
      kv.rubble.visible = open;
      kv.tent.visible = k.works.tent;
      for (const b of kv.banners) if (b.userData.wave) b.rotation.x = Math.sin(now * 2 + i) * 0.15;
    });
    this.beaconFires.forEach((fire, realm) => {
      fire.visible = w.char?.realm === realm && w.char.beacon === 'lit';
    });
    this.gateTime.value = now;
    // effects
    this.guardFx.update(dt, (id) => this.views.get(id) ?? null, this.camera);
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.update(f, k);
      if (k >= 1) {
        this.scene.remove(f.obj);
        f.dispose?.();
        this.fx.splice(i, 1);
      }
    }
    const wu = (this.water.material as THREE.ShaderMaterial).uniforms;
    // the same clock the sky's clouds drift by, so the water mirrors them where they are
    wu.time.value = now % 36000;
    this.sky.mesh.position.copy(cam);
    this.lighting();
    if (draw) this.drawShaken(dt);
    else { if (this.rushing.size) this.watchRushes(); this.shake.update(dt); }
  }

  hidePlayer = false;

  /** The camera's shake, and whether the player wants it (Menu → Screen shake). Never under a test driver: specs compare pixels. */
  readonly shake = new Shake();
  shakeOn = true;
  private readonly driven = typeof navigator !== 'undefined' && !!navigator.webdriver;

  /** The few moments that shake the view: a heavy blow on the hero, a boss's ground landing close, a gate breaking, a charge past, the hero's own crit. */
  private shakeFor(ev: GameEvent) {
    const p = this.w.player;
    if (!p || p.dead || !this.shakeOn || this.driven) return;
    const near = (x: number, z: number) => Math.hypot(x - p.x, z - p.z);
    switch (ev.type) {
      case 'dmg':
        if (ev.result !== 'hit' || ev.amount <= 0) return;
        if (ev.id === p.id && ev.src !== p.id && (ev.crit || ev.amount >= p.maxHp * 0.15)) this.shake.add(0.35);
        else if (ev.src === p.id && ev.id !== p.id && ev.crit) this.shake.add(0.12);
        return;
      case 'aoe': {
        const by = this.w.get(ev.id);
        if (by && (by.rank === 'boss' || by.rank === 'mini')) this.shake.add(falloff(0.5, near(ev.x, ev.z), 12));
        return;
      }
      case 'breach': {
        const k = this.w.keeps.find((x) => x.index === ev.keep);
        if (k) this.shake.add(falloff(0.6, near(k.site.x, k.site.z), 60));
        return;
      }
      // a rush starts far off: watched until it comes within 5 m, or ends
      case 'charge':
        if (ev.stage === 'rush' && ev.id !== p.id) this.rushing.add(ev.id);
        return;
    }
  }

  /** Chargers mid-rush, until one passes within 5 m of the hero (one shake) or the rush ends. */
  private readonly rushing = new Set<number>();
  private watchRushes() {
    const p = this.w.player;
    for (const id of this.rushing) {
      const e = this.w.get(id);
      if (!p || !e || e.dead || e.charge?.stage !== 'rush') { this.rushing.delete(id); continue; }
      if (Math.hypot(e.x - p.x, e.z - p.z) <= 5) { this.shake.add(0.3); this.rushing.delete(id); }
    }
  }

  /** Draws the frame with the shake's push and roll on the camera, then takes them off, so the controls never see a shaken camera. */
  private drawShaken(dt: number) {
    if (this.rushing.size) this.watchRushes();
    const s = this.shake.update(dt);
    const cam = this.camera;
    if (!s.x && !s.y && !s.roll) { this.renderer.render(this.scene, cam); return; }
    const pos = shakePos.copy(cam.position), rot = shakeRot.copy(cam.quaternion);
    cam.position.addScaledVector(shakeAxis.set(1, 0, 0).applyQuaternion(rot), s.x).addScaledVector(shakeAxis.set(0, 1, 0).applyQuaternion(rot), s.y);
    cam.rotateZ(s.roll);
    cam.updateMatrixWorld();
    this.renderer.render(this.scene, cam);
    cam.position.copy(pos);
    cam.quaternion.copy(rot);
    cam.updateMatrixWorld();
  }

  /** What the hero has seen of the dungeon they are in, for the minimap (null above ground). */
  get explored() {
    return this.dungeons.explore;
  }

  /** Screen-space position of an entity's head, for floating text. */
  project(id: number, out: { x: number; y: number }, lift = 0.2): boolean {
    const v = this.views.get(id);
    if (!v) return false;
    const p = new THREE.Vector3(v.pos.x, v.pos.y + v.rig.height + lift, v.pos.z).project(this.camera);
    if (p.z > 1) return false;
    const el = this.renderer.domElement;
    out.x = ((p.x + 1) / 2) * el.clientWidth;
    out.y = ((1 - p.y) / 2) * el.clientHeight;
    return true;
  }

  /** The entity under a screen point, if any. */
  pick(sx: number, sy: number): number | null {
    const el = this.renderer.domElement;
    let best: number | null = null, bd = 1e9;
    const v3 = new THREE.Vector3();
    for (const v of this.views.values()) {
      if (v.e === this.w.player || (this.w.player && !this.w.canSee(this.w.player, v.e))) continue;
      const camD = v.pos.distanceTo(this.camera.position);
      if (camD > 150) continue;
      for (const f of [0.2, 0.5, 0.85]) {
        v3.set(v.pos.x, v.pos.y + v.rig.height * f, v.pos.z).project(this.camera);
        if (v3.z > 1) continue;
        const x = ((v3.x + 1) / 2) * el.clientWidth, y = ((1 - v3.y) / 2) * el.clientHeight;
        const r = Math.max(14, (v.rig.height * 0.5 * el.clientHeight) / (camD * 1.15));
        const d = Math.hypot(x - sx, y - sy);
        if (d < r && camD + d * 0.05 < bd) { bd = camD + d * 0.05; best = v.e.id; }
      }
    }
    return best;
  }
}
