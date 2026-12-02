import * as THREE from 'three';

let glyph: THREE.CanvasTexture | null = null;

/** One pale "z", drawn once and shared by every sleeper. */
function zTexture() {
  if (glyph) return glyph;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'italic bold 54px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(20, 16, 44, 0.9)';
  g.strokeText('z', 32, 30);
  g.fillStyle = '#d9d2ff';
  g.fillText('z', 32, 30);
  glyph = new THREE.CanvasTexture(c);
  glyph.colorSpace = THREE.SRGBColorSpace;
  return glyph;
}

const COUNT = 3;
/** Seconds for one "z" to drift up and fade. */
const RISE = 2.4;

/** Three small z's that drift up from a mesmerized head, so a sleeper can be told from across a fight. */
export class SleepMotes extends THREE.Group {
  private motes: THREE.Sprite[] = [];
  constructor(private headHeight: number, private phase: number) {
    super();
    for (let i = 0; i < COUNT; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTexture(), transparent: true, depthWrite: false, fog: false }));
      s.renderOrder = 3;
      this.motes.push(s);
      this.add(s);
    }
  }

  /** Where each z is at this moment: smaller and fainter as it starts, larger and gone by the top. */
  pose(now: number) {
    for (let i = 0; i < COUNT; i++) {
      const k = ((now + this.phase) / RISE + i / COUNT) % 1;
      const s = this.motes[i];
      // out to one side, clear of the name over the head
      s.position.set(0.45 + k * 0.5, this.headHeight - 0.25 + k * 1.2, 0.45 + k * 0.5);
      const size = 0.38 + k * 0.42;
      s.scale.set(size, size, 1);
      (s.material as THREE.SpriteMaterial).opacity = Math.sin(Math.min(1, k * 1.15) * Math.PI);
    }
  }

  dispose() {
    for (const s of this.motes) s.material.dispose();
    this.removeFromParent();
  }
}
