import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Entity } from '../src/game/types';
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
