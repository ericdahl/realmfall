import * as THREE from 'three';
import { Rng } from '../game/rng';

/** One swatch of overlapping reeds, wrapped around each roundhouse roof course. */
export function reedMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a8894f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rng = new Rng(146);
  for (let i = 0; i < 320; i++) {
    const x = rng.range(0, canvas.width), y = rng.range(-120, canvas.height);
    const bend = rng.range(-5, 5), length = rng.range(40, 150);
    ctx.strokeStyle = rng.chance(0.52) ? '#d4b778' : '#745933';
    ctx.globalAlpha = rng.range(0.25, 0.65);
    ctx.lineWidth = rng.range(0.7, 2.8);
    for (const offset of [-canvas.width, 0, canvas.width]) {
      ctx.beginPath();
      ctx.moveTo(x + offset, y);
      ctx.quadraticCurveTo(x + offset + bend, y + length / 2, x + offset + bend * 0.6, y + length);
      ctx.stroke();
    }
  }
  // The cut ends cast a narrow shadow at the lower edge of each course.
  ctx.globalAlpha = 1;
  const edge = ctx.createLinearGradient(0, canvas.height * 0.87, 0, canvas.height);
  edge.addColorStop(0, 'rgba(57,36,17,0)');
  edge.addColorStop(1, 'rgba(57,36,17,0.5)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map, flatShading: true });
}
