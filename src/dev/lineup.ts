import * as THREE from 'three';
import type { Entity } from '../game/types';
import { CREATURES, buildCreature, creatureAssets } from '../render/creatures';
import { FOLK, buildHero, heroAssets, heroModel } from '../render/hero';
import { animate, buildRig, type Rig } from '../render/models';
import { RACE_BODY } from '../render/race';
import { lineup, type Subject } from './lineupSets';

declare global {
  interface Window {
    ready?: boolean;
    failed?: string;
  }
}

const query = new URLSearchParams(location.search);
const angles = { front: -Math.PI / 2, side: 0, three: -Math.PI * .3, back: Math.PI / 2 };

function tryProportions() {
  for (const race of ['troll', 'barkborn', 'ironborn'] as const) {
    const value = query.get(race);
    if (value === null) continue;
    const parts = value.split(',');
    const numbers = parts.map(Number);
    if (parts.length !== 7 || parts.some((p, i) => !p.trim() || !Number.isFinite(numbers[i]) || (i < 6 && numbers[i] <= 0))) {
      throw new Error(`Expected ${race}=size,legs,arms,bulk,head,hands,hunch with six positive scales and a lean angle`);
    }
    const [size, legs, arms, bulk, head, hands, hunch] = numbers;
    Object.assign(RACE_BODY[race], { size, legs, arms, bulk, head, hands, hunch });
  }
}

// As in Scene.makeView, but await the actual asset so a loading frame cannot pass for a comparison.
async function build(e: Entity): Promise<Rig> {
  const variant = e.mob?.variant;
  if (variant && CREATURES[variant]) return buildCreature(e, await creatureAssets.request(variant));
  if (!e.mob || FOLK.has(e.mob.id)) return buildHero(e, await heroAssets.request(heroModel(e)));
  return buildRig(e);
}

function posedBounds(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return;
    // SkinnedMesh.getVertexPosition applies the current bone transforms before the world matrix.
    for (let i = 0; i < node.geometry.attributes.position.count; i++) {
      node.getVertexPosition(i, point);
      bounds.expandByPoint(point.applyMatrix4(node.matrixWorld));
    }
  });
  if (bounds.isEmpty() || !Number.isFinite(bounds.max.y)) throw new Error('Cannot measure visible geometry');
  return bounds;
}

async function pose(subject: Subject, index: number, rotation: number, walking: boolean) {
  const e = { ...subject, id: 11 + index, look: subject.mob?.look, level: 15, x: 0, y: 0, z: 0, facing: 0, dead: false } as Entity;
  const rig = await build(e);
  const holder = new THREE.Group();
  holder.add(rig.root);
  holder.rotation.y = rotation;
  // Settle the animation and race lean at the same instant on every capture.
  for (let step = 1; step <= 40; step++) animate(rig, e, .05, walking ? .25 : 0, step * .05);
  const bounds = posedBounds(holder);
  return { holder, bounds, name: e.name, height: bounds.max.y };
}

type Model = Awaited<ReturnType<typeof pose>>;

function lightStage(scene: THREE.Scene, extent: number, depth: number) {
  scene.background = new THREE.Color('#8d9299');
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
  sun.position.set(-6, 12, 9).setLength(extent * 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, far: extent * 4 });
  sun.shadow.camera.updateProjectionMatrix();
  // The shallow camera angle needs a long floor to reach the bottom of the frame.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(extent * 4, extent * 10),
    new THREE.MeshStandardMaterial({ color: '#71777c', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = extent * 5 - depth;
  ground.receiveShadow = true;
  scene.add(ground, sun, new THREE.HemisphereLight('#bcd6ff', '#5a5040', 1.1));
}

const labels = document.querySelector<HTMLElement>('#labels')!;
function label(text: string, className: string, top: number) {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  element.style.top = `${top}px`;
  labels.append(element);
  return element;
}

// Space by posed width so even extended arms and equipment clear the next model.
function arrange(models: Model[]) {
  const widths = models.map(({ bounds }) => Math.max(1.1, bounds.max.x - bounds.min.x + .28));
  const total = widths.reduce((a, b) => a + b, 0);
  let left = -total / 2;
  const row = models.map((model, i) => {
    const width = widths[i], x = left + width / 2;
    const { min, max } = model.bounds;
    model.holder.position.x = x - (min.x + max.x) / 2;
    left += width;
    return { ...model, x, width };
  });
  return { row, total };
}

function ruler(scene: THREE.Scene, camera: THREE.OrthographicCamera, tallest: number, depth: number, tilt: number) {
  // Offset the ruler behind the row to project each metre at the same height as the models' origins.
  const lines: THREE.Vector3[] = [];
  // Keep even very large experimental scales to at most one mark per pixel.
  const step = Math.max(1, Math.ceil(tallest / innerHeight));
  for (let m = step; m <= Math.ceil(tallest); m += step) {
    const y = m - depth * Math.tan(tilt);
    const a = new THREE.Vector3(camera.position.x + camera.left, y, -depth);
    const top = (1 - a.clone().project(camera).y) * innerHeight / 2;
    if (top < 0 || top > innerHeight) continue;
    lines.push(a, new THREE.Vector3(camera.position.x + camera.right, y, -depth));
    label(`${m} m`, 'tick', top < 17 ? top + 19 : top);
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),
    new THREE.LineBasicMaterial({ color: '#60666d' })));
}

function draw(renderer: THREE.WebGLRenderer, models: Model[], span?: number) {
  const scene = new THREE.Scene();
  const width = innerWidth, height = innerHeight;
  renderer.setSize(width, height);
  labels.replaceChildren();

  const { row, total } = arrange(models);
  for (const model of row) scene.add(model.holder);
  const tallest = Math.max(...models.map(m => m.height));
  const depth = Math.max(...models.map(m => -m.bounds.min.z)) + .5;
  const close = span !== undefined;
  const tilt = close ? 0 : .07;
  const frame = close ? span : Math.max(tallest * 1.25 + .15, (total + .5) * height / width);
  const halfWidth = frame * width / height / 2;
  const centre = new THREE.Vector3(0, tallest / 2 - frame * .035, 0);
  if (close) {
    const { holder, bounds } = row[0];
    const head = holder.getObjectByName('Head');
    if (head) head.getWorldPosition(centre);
    else centre.set(holder.position.x, bounds.max.y - span * .4, 0);
  }
  const extent = Math.max(total, tallest, depth, frame, halfWidth) + 1;
  lightStage(scene, extent, depth);
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, frame / 2, -frame / 2, .01, extent * 24);
  camera.position.set(0, Math.sin(tilt), Math.cos(tilt)).multiplyScalar(extent * 12).add(centre);
  camera.lookAt(centre);
  camera.updateMatrixWorld();

  ruler(scene, camera, tallest, depth, tilt);
  const floor = (1 - new THREE.Vector3().project(camera).y) * height / 2;
  for (const model of row) {
    const tag = label(model.name, 'lab', close ? height - 65 : Math.min(height - 68, floor + 22));
    tag.style.left = `${width / 2 + model.x * height / frame}px`;
    if (!close) tag.style.maxWidth = `${model.width * height / frame - 4}px`;
    const measure = document.createElement('small');
    measure.textContent = `${model.height.toFixed(2)} m`;
    tag.append(measure);
  }
  renderer.render(scene, camera);
}

async function main() {
  const view = query.get('view') ?? 'front', stance = query.get('pose') ?? 'idle';
  if (!Object.hasOwn(angles, view)) throw new Error(`Unknown view "${view}"`);
  if (stance !== 'idle' && stance !== 'walk') throw new Error(`Unknown pose "${stance}"`);
  const subjects = lineup(query);
  const focus = query.has('focus') ? Number(query.get('focus')) : undefined;
  if (focus !== undefined && (!Number.isInteger(focus) || !subjects[focus])) throw new Error('Invalid focus index');
  const span = Number(query.get('span') ?? .9);
  if (!Number.isFinite(span) || span <= 0) throw new Error('Expected a positive span in metres');
  tryProportions();
  const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  const rotation = angles[view as keyof typeof angles];
  const show = (i: number) => pose(subjects[i], i, rotation, stance === 'walk');
  if (focus !== undefined) draw(renderer, [await show(focus)], span);
  else draw(renderer, await Promise.all(subjects.map((_, i) => show(i))));
  window.ready = true;
}

main().catch(error => {
  window.failed = String(error);
  const message = document.querySelector<HTMLElement>('#error')!;
  message.textContent = window.failed;
  message.hidden = false;
});
