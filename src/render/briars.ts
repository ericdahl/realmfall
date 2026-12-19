import * as THREE from 'three';

// A hooked ivory thorn emerging from a pair of folded green leaves.
// All three buds and every nearby shield share this geometry and material.
function budGeometry() {
  const points: number[] = [], colors: number[] = [];
  function shoot(rings: [number, number, number, number, string][]) {
    let last: THREE.Vector3[] = [];
    for (const [x, y, z, radius, tint] of rings) {
      const color = new THREE.Color(tint);
      const ring = Array.from({ length: 6 }, (_, i) => {
        const a = i * Math.PI / 3;
        return new THREE.Vector3(x + radius * Math.cos(a), y, z + radius * Math.sin(a));
      });
      if (last.length) for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        for (const v of [last[i], ring[i], last[j], last[j], ring[i], ring[j]]) {
          points.push(v.x, v.y, v.z);
          colors.push(color.r, color.g, color.b);
        }
      }
      last = ring;
    }
  }
  for (const side of [-1, 1]) {
    shoot([[0, -0.04, 0, 0.01, '#235432'], [side * 0.038, 0.006, 0.024, 0.022, '#3d692c'],
      [side * 0.077, 0.047, 0.058, 0, '#9ac669']]);
  }
  shoot([[0, -0.06, 0, 0.01, '#33542a'], [0, -0.02, 0.017, 0.039, '#546e30'], [0, 0, 0.02, 0.044, '#80603b'],
    [0, 0.032, 0.032, 0.032, '#cf9143'], [0, 0.084, 0.065, 0.019, '#ffe49c'],
    [0, 0.119, 0.143, 0, '#fffbd0']]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.userData.shared = true;
  return g;
}

const bud = budGeometry();
const leaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#31290f', side: THREE.DoubleSide });

/** The fitted shield (art/lib/arms.py) faces -Z. The simple fallback faces +X. */
export function attachBriars(root: THREE.Object3D) {
  const shield = root.getObjectByName('Shield');
  if (!shield) return;
  const rim = new THREE.Group();
  if (shield instanceof THREE.Mesh) {
    rim.position.set(0.04, 1.08, -0.38);
    rim.rotation.y = Math.PI;
  } else {
    rim.position.x = 0.04;
    rim.rotation.y = Math.PI / 2;
  }
  for (const side of [0, -1, 1]) {
    const thorn = new THREE.Mesh(bud, leaf);
    thorn.position.set(side * 0.22, side ? 0.07 : 0.285, 0);
    thorn.rotation.z = -side * 1.34;
    rim.add(thorn);
  }
  shield.add(rim);
  return (count: number, growth: number) => {
    rim.visible = count > 0;
    rim.children.forEach((thorn, i) => {
      thorn.visible = i < count;
      thorn.scale.setScalar(i === count - 1 ? growth : 1);
    });
  };
}
