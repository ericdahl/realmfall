import * as THREE from 'three';

// The party frame and the clasp on the wearer's back use the same drawing.
const devices = [
  { name: 'Key', path: 'M11 2a8 8 0 0 0-2 15.7V30h6v-3h4v-4h-4v-5.9A8 8 0 0 0 11 2Zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z' },
  { name: 'Crescent', path: 'M25 3A14 14 0 1 0 28 26C12 28 9 10 25 3Z' },
  { name: 'Three bars', path: 'M4 4h24v5H4z M4 14h24v5H4z M4 24h24v5H4z' },
];
const drawings = new Map<number, { name: string; url: string; material: THREE.MeshBasicMaterial }>();

export function companyBadge(slot: number | undefined) {
  if (slot === undefined || !devices[slot]) return;
  let drawing = drawings.get(slot);
  if (drawing) return drawing;
  const device = devices[slot];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(3.6, 3.6);
  ctx.translate(1.5, 1.5);
  const shape = new Path2D(device.path);
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#211c18';
  ctx.stroke(shape);
  ctx.fillStyle = '#ffe9b5';
  ctx.fill(shape, 'evenodd');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, alphaTest: .35, toneMapped: false });
  drawing = { name: device.name, url: canvas.toDataURL(), material };
  drawings.set(slot, drawing);
  return drawing;
}

export function attachCompanyBadge(slot: number | undefined, body: THREE.Group, chest?: THREE.Object3D) {
  const drawing = companyBadge(slot);
  if (!drawing) return;
  const clasp = new THREE.Mesh(new THREE.PlaneGeometry(.39, .39), drawing.material);
  clasp.name = 'CompanyBadge';
  clasp.position.set(-.275, 1.36, -.035);
  clasp.rotation.set(0, -Math.PI / 2, 0);
  clasp.rotateX(-.19);
  body.add(clasp);
  if (chest) chest.attach(clasp);
}
