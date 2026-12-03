import * as THREE from 'three';
import { DUNGEON_FLOOR } from '../game/dungeon';
import { PROCESSION, RELIEF, type TombRelief } from '../game/relief';

type Point = [number, number];
type Figure = 'king' | 'shield' | 'mourner';
const figures: Figure[] = ['king', 'shield', 'mourner'];

function cut(points: Point[], depth = 0.08) {
  const s = new THREE.Shape();
  s.moveTo(...points[0]);
  for (const p of points.slice(1)) s.lineTo(...p);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .018, bevelThickness: .015, bevelSegments: 1 });
}

// Raised profiles cast a shadow under torchlight. The same dies mark the lintel and touchstones.
const dies = {
  king: cut([[-.43,0],[-.23,.76],[-.26,1.03],[-.14,1.12],[-.24,1.48],[-.07,1.36],[.01,1.57],[.12,1.36],[.3,1.48],[.21,1.13],[.27,1.04],[.21,.91],[.09,.85],[.36,.7],[.44,.93],[.56,.91],[.44,.52],[.21,.58],[.38,0]]),
  shield: cut([[-.32,0],[-.22,.57],[-.42,.76],[-.29,.93],[-.18,.99],[-.24,1.12],[-.15,1.31],[.03,1.38],[.23,1.24],[.25,1.14],[.15,1.11],[.15,.97],[.32,.88],[.37,.58],[.2,.17],[.3,0],[.07,0],[-.03,.42],[-.12,0]]),
  mourner: cut([[-.49,0],[-.32,.56],[-.24,.93],[-.12,1.13],[.07,1.23],[.28,1.13],[.39,.96],[.32,.87],[.15,.91],[.13,.8],[.34,.65],[.49,.66],[.47,.54],[.26,.5],[.1,.6],[.31,0]]),
};
const shieldFace = cut([[-.32,.97],[0,1.03],[.29,.96],[.24,.59],[.13,.38],[0,.27],[-.17,.41],[-.27,.62]], .07);
const arrow = cut([[-.23,.04],[.06,.04],[.02,.14],[.25,0],[.02,-.14],[.06,-.04],[-.23,-.04]], .04);

const shieldBoss = new THREE.SphereGeometry(.105, 8, 5);
const inlay = new THREE.MeshStandardMaterial({ color: '#7d664b', roughness: .82 });
const fold = cut([[-.14,.09],[.03,.72],[-.01,.35],[-.09,.09]], .015);
const crownBand = new THREE.BoxGeometry(.45,.045,.04);

function figure(id: Figure, material: THREE.Material) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(dies[id], material));
  if (id === 'shield') {
    const shield = new THREE.Mesh(shieldFace, material);
    shield.position.set(.18, -.06, .12);
    g.add(shield);
    const boss = new THREE.Mesh(shieldBoss, inlay);
    boss.scale.z = .55;
    boss.position.set(.18,.65,.23);
    g.add(boss);
  } else if (id === 'king') {
    const band = new THREE.Mesh(crownBand, inlay);
    band.position.set(.02,1.19,.11);
    g.add(band);
  } else {
    const pleat = new THREE.Mesh(fold, inlay);
    pleat.position.z = .1;
    g.add(pleat);
  }
  return g;
}

function block(g: THREE.Group, mat: THREE.Material, w: number, h: number, depth: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,depth),mat);
  mesh.position.set(x,y,z);
  g.add(mesh);
}

export function tombReliefView() {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#605b56', roughness: .97 });
  const edge = new THREE.MeshStandardMaterial({ color: '#91795e', roughness: .9 });
  const limestone = new THREE.MeshStandardMaterial({ color: '#decca3', emissive: '#362818' });
  const runes = figures.map(() => limestone.clone());
  const lintel = new THREE.Group();
  lintel.position.set(RELIEF.x,DUNGEON_FLOOR,RELIEF.z);
  lintel.rotation.y = Math.PI;
  group.add(lintel);
  block(lintel,stone,6.3,2.35,.65,0,1.38,0);
  block(lintel,edge,6.55,.24,.87,0,.25,0);
  block(lintel,edge,6.6,.2,.9,0,2.62,0);
  figures.forEach((id,i) => {
    block(lintel,edge,.06,1.76,.07,(i-1)*1.93-.78,1.4,.34);
    const carving = figure(id,limestone);
    carving.position.set((i-1)*1.93,.62,.34);
    lintel.add(carving);
    if (i < 2) {
      const sign = new THREE.Mesh(arrow,limestone);
      sign.position.set((i-.5)*1.93,1.38,.36);
      lintel.add(sign);
    }
    const stonework = new THREE.Group();
    stonework.rotation.y = Math.PI;
    stonework.position.set(PROCESSION[i].x,DUNGEON_FLOOR,PROCESSION[i].z);
    group.add(stonework);
    block(stonework,stone,1.26,1.55,.48,0,.77,0);
    block(stonework,edge,1.5,.24,.8,0,.12,0);
    const seal = figure(id,runes[i]);
    seal.scale.setScalar(.76);
    seal.position.set(0,.25,.25);
    stonework.add(seal);
  });

  const mist = new THREE.MeshBasicMaterial({ color: '#a5eddb', transparent: true, opacity: .48, depthWrite: false });
  const ghosts = figures.map((_,i) => {
    const g = figure(i === 1 ? 'king' : 'shield',mist);
    g.traverse(child => { if (child instanceof THREE.Mesh) child.material = mist; });
    g.visible = false;
    g.position.set((i-1)*1.65,0,1.45);
    g.scale.setScalar(1.4);
    lintel.add(g);
    return g;
  });
  return { group, update(state: TombRelief, t: number) {
    runes.forEach((m,i) => m.emissive.setHex(i < state.progress ? 0x89dcc7 : t-state.mistakeAt < .6 ? 0xa54631 : 0x362818));
    const age = t-state.visionAt;
    ghosts.forEach((g,i) => {
      const rise = Math.min(1,Math.max(0,(age-(i===1 ? 0 : 1.15))/.95));
      g.visible = age < 6 && rise > 0;
      g.position.y = .08 + 1.32*rise;
      g.scale.y = 1.4*rise;
    });
    mist.opacity = .48*Math.min(1,Math.max(0,6-age));
  } };
}
