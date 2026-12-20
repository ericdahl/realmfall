import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { berserkLean, fromZero } from '../src/render/anim';

describe('animation clips', () => {
  it('start at time 0, so a loop doesn’t hold its first pose for a frame', () => {
    const f = 1 / 24;
    const clip = new THREE.AnimationClip('Idle', -1, [
      new THREE.NumberKeyframeTrack('Chest.rotation[x]', [f, 13 * f, 49 * f], [0, 1, 0]),
      new THREE.NumberKeyframeTrack('Neck.rotation[x]', [f, 49 * f], [0, 0]),
    ]);
    expect(clip.duration).toBeCloseTo(49 * f);
    fromZero([clip]);
    expect(clip.tracks.map((t) => t.times[0])).toEqual([0, 0]);
    expect(clip.duration).toBeCloseTo(48 * f);
    expect(clip.tracks[0].times[1]).toBeCloseTo(12 * f);
  });

  it('moves tracks that share one times array only once each', () => {
    const f = 1 / 24, times = new Float32Array([f, 9 * f]);
    const clip = new THREE.AnimationClip('Bite', -1, [
      new THREE.NumberKeyframeTrack('Jaw.rotation[x]', times, [0, 1]),
      new THREE.NumberKeyframeTrack('Neck.rotation[x]', times, [0, 1]),
      new THREE.NumberKeyframeTrack('Head.rotation[x]', times, [0, 1]),
    ]);
    clip.tracks.forEach((t) => { t.times = times; }); // as GLTFLoader leaves them
    fromZero([clip]);
    for (const t of clip.tracks) expect([...t.times].map((x) => +x.toFixed(4))).toEqual([0, +(8 * f).toFixed(4)]);
  });
});

it('deepens the Berserk wind-up and follow-through without offsetting contact or idle', () => {
  for (const contact of [8 / 24, 17 / 24]) {
    for (const t of [0, contact, 1, 2]) expect(berserkLean(t, contact, 1, 1)).toBe(0);
    for (const t of [contact / 2, (1 + contact) / 2]) {
      expect(Math.abs(berserkLean(t, contact, 1, 0))).toBe(0);
      const peak = berserkLean(t, contact, 1, 1);
      expect(t < contact ? peak : -peak).toBeGreaterThan(0);
      expect(berserkLean(t, contact, 1, 0.5)).toBeCloseTo(peak / 2);
    }
  }
});
