import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';
import { MOB_BY_ID } from '../src/game/data';
import { sfx } from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';
import { dressSinger } from '../src/render/models';

// A strap can pass through the empty part of the harp's bounding box. Check the wood itself.
function touchesStrap(instrument: THREE.Mesh, strap: THREE.Mesh) {
  strap.geometry.computeBoundingBox();
  const local = strap.matrixWorld.clone().invert().multiply(instrument.matrixWorld);
  const { index, attributes: { position } } = instrument.geometry;
  const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(local);
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const triangle = new THREE.Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
    if (strap.geometry.boundingBox!.intersectsTriangle(triangle)) return true;
  }
  return false;
}

for (const [cls, name] of [['bard', 'Harp'], ['minstrel', 'Lute']] as const) {
  it(`attaches one shared ${name} to a single strap on both rigs`, () => {
    function instrument(fitted: boolean) {
      const body = new THREE.Group(), chest = new THREE.Bone();
      body.add(chest);
      dressSinger({ kind: 'player', cls } as Entity, body, fitted ? chest : undefined);
      body.updateMatrixWorld(true);
      const gear = body.getObjectByName(name)!;
      expect(gear.parent).toBe(fitted ? chest : body);
      const meshes: THREE.Mesh[] = [];
      body.traverse(o => { if (o instanceof THREE.Mesh) meshes.push(o); });
      expect(meshes).toHaveLength(2);
      const prop = meshes.find(m => m.geometry.hasAttribute('color'))!;
      const strap = meshes.find(m => m !== prop)!;
      expect(touchesStrap(prop, strap)).toBe(true);
      return prop.geometry;
    }
    const shared = instrument(true);
    expect(shared.userData.shared).toBe(true);
    expect(instrument(false)).toBe(shared);

    const npc = new THREE.Group();
    dressSinger({ kind: 'npc', cls } as Entity, npc);
    expect(npc.children).toHaveLength(0);
  });
}

it('a hired Bard holds Breath through a short pause on the approach, then sustains power in a fight', () => {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Leader', 1, 'mistweaver', 7);
  Object.assign(ch, { level: 20, x: -606, z: 350 });
  const p = w.spawnPlayer(ch);
  w.hire('singer', 0);
  const bard = w.companions()[0];
  w.run(2.5);
  expect(bard.song).toBe('wayfarers_air');
  const troll = w.add(w.makeMob(MOB_BY_ID.troll, 18, p.x + 46, p.z));
  troll.hp = troll.maxHp = p.hp = p.maxHp = 1e6;
  troll.ai.think = Infinity;
  p.target = troll.id;
  w.input.sprint = true;
  w.input.mx = 1;
  w.run(0.35);
  expect(bard.song).toBe('song_of_breath');
  w.input.mx = 0;
  w.run(0.5);
  expect(bard.song).toBe('song_of_breath');
  w.input.mx = 1;
  w.run(3.2);
  w.input.sprint = false;
  w.input.mx = 0;
  w.engage(troll, p);
  troll.target = p.id;
  troll.threat.set(p.id, 1e9);
  p.attacking = true;
  w.run(0.1);
  expect(w.events.filter(ev => ev.type === 'breath' && ev.id === p.id)).toHaveLength(1);
  expect(bard.song).toBe('song_of_breath');
  w.run(6);
  expect(bard.song).toBe('song_of_the_wellspring');
  p.power = 0;
  p.lastCombat = w.t;
  w.run(5);
  expect(p.power / p.maxPower).toBeCloseTo(0.12);
  expect(w.events.filter(ev => ev.type === 'ability' && ev.ab === 'song_of_breath')).toHaveLength(1);
});

it('plays a single breath cue only for a real refund on the hero', () => {
  const w = new World(7, { headless: true, populate: false });
  const p = w.spawnPlayer(World.newChar('Singing', 1, 'bard', 7));
  const sound = vi.spyOn(sfx, 'catchBreath').mockImplementation(() => {});
  try {
    playEvents(w, [
      { type: 'song', ab: 'song_of_breath', id: p.id },
      { type: 'breath', id: p.id, amount: 0 },
      { type: 'breath', id: p.id + 1, amount: 10 },
    ]);
    expect(sound).not.toHaveBeenCalled();
    playEvents(w, [{ type: 'breath', id: p.id, amount: 4 }]);
    expect(sound).toHaveBeenCalledOnce();
  } finally {
    sound.mockRestore();
  }
});

it('prefers Iron in a healthy party and keeps Hearth up for two pulses through recovery', () => {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Leader', 2, 'huskarl', 7);
  Object.assign(ch, { level: 20, x: -606, z: 350 });
  const p = w.spawnPlayer(ch);
  for (const role of ['singer', 'tank', 'archer'] as const) w.hire(role, 0);
  const [skald, tank] = w.companions();
  w.run(0.3);
  const troll = w.add(w.makeMob(MOB_BY_ID.troll, 18, p.x + 3, p.z));
  troll.hp = troll.maxHp = p.hp = p.maxHp = 1e6;
  w.engage(troll, p);
  p.target = troll.id;
  p.attacking = true;
  troll.threat.set(p.id, 1e9);
  troll.target = p.id;
  w.run(1);
  expect(skald.song).toBe('song_of_iron');
  tank.hp = tank.maxHp * 0.6;
  w.run(0.3);
  expect(skald.song).toBe('song_of_the_hearth');
  tank.hp = tank.maxHp;
  w.run(4);
  expect(skald.song).toBe('song_of_the_hearth');
  w.run(3);
  expect(skald.song).toBe('song_of_iron');
});

it('sounds one horn for simultaneous friendly wards and none for song pulses or enemies', () => {
  const w = new World(7, { headless: true, populate: false });
  const p = w.spawnPlayer(World.newChar('Singing', 2, 'skald', 7));
  w.hire('tank', 0);
  const enemy = w.add(w.makeMob(MOB_BY_ID.troll, 18, p.x + 3, p.z));
  const ward = { type: 'buff', id: p.id, name: 'Hearth Ward', ab: 'song_of_the_hearth' } as const;
  const sound = vi.spyOn(sfx, 'hearth').mockImplementation(() => {});
  try {
    playEvents(w, [{ ...ward, name: 'Song of the Hearth' }, { ...ward, id: enemy.id }]);
    expect(sound).not.toHaveBeenCalled();
    playEvents(w, [{ ...ward, id: w.companions()[0].id }, ward]);
    expect(sound).toHaveBeenCalledOnce();
  } finally {
    sound.mockRestore();
  }
});

it('sounds one short horn for reinforced friendly pulses in earshot only', () => {
  const w = new World(7, { headless: true, populate: false });
  const p = w.spawnPlayer(World.newChar('Runa', 2, 'skald', 7));
  const other = w.add(w.makeCombatant('soldier', 'skald', 2, 20, p.x + 26, p.z, 'Far'));
  const rival = w.add(w.makeCombatant('soldier', 'skald', 1, 20, p.x + 1, p.z, 'Rival'));
  const ev = { type: 'song', ab: 'song_of_iron', id: p.id, reinforced: true } as const;
  const horn = vi.spyOn(sfx, 'battleHorn').mockImplementation(() => {});
  try {
    playEvents(w, [{ ...ev, reinforced: false }, { ...ev, id: other.id }, { ...ev, id: rival.id }]);
    expect(horn).not.toHaveBeenCalled();
    other.x = p.x + 5;
    playEvents(w, [{ ...ev, id: other.id }, ev]);
    expect(horn).toHaveBeenCalledOnce();
  } finally {
    horn.mockRestore();
  }
});
