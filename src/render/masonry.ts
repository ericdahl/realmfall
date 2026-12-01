import * as THREE from 'three';
import { Rng } from '../game/rng';

/** Four staggered courses of roughly dressed stone in a four-metre swatch. */
export function masonryMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#726e62';
  ctx.fillRect(0, 0, 256, 128);
  const rng = new Rng(121);
  const palette = ['#a59f90', '#aaa595', '#99988d', '#aaa697', '#9e9b8c'];
  for (let row = 0; row < 4; row++) {
    const top = row * 32;
    let x = row % 2 ? -30 : 0;
    const cuts = [0, 64 + rng.int(-12, 12), 128 + rng.int(-12, 12), 192 + rng.int(-12, 12), 256];
    for (let i = 1; i < cuts.length; i++) {
      const width = cuts[i] - cuts[i - 1];
      const colour = rng.pick(palette);
      // Repeat the split block with the same colour at the opposite tile edge.
      for (const left of [x, x + 256]) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(left + 1, top + 5); ctx.lineTo(left + 5, top + 1);
        ctx.lineTo(left + width - 2, top + 1); ctx.lineTo(left + width - 1, top + 26);
        ctx.lineTo(left + width - 5, top + 30); ctx.lineTo(left + 2, top + 30);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c3bbab';
        ctx.fillRect(left + 6, top + 2, width - 10, 1);
      }
      x += width;
    }
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng.chance(.5) ? 'rgba(35,30,24,.12)' : 'rgba(240,237,218,.18)';
    ctx.fillRect(rng.int(0, 255), rng.int(0, 127), rng.int(1, 3), 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map, flatShading: true });
}

/** Project the stone courses in metres before a wall is turned to face the frontier. */
export function masonryBox(width: number, height: number, depth: number) {
  const box = new THREE.BoxGeometry(width, height, depth);
  const { position, normal, uv } = box.attributes;
  for (let i = 0; i < position.count; i++) {
    const end = Math.abs(normal.getX(i)) > .5, top = Math.abs(normal.getY(i)) > .5;
    uv.setXY(i, (end ? position.getZ(i) : position.getX(i)) / 4,
      (top ? position.getZ(i) : position.getY(i) + height / 2) / 2);
  }
  return box;
}
