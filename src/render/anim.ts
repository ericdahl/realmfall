import type * as THREE from 'three';

/**
 * Moves each clip's keys so it starts at time 0. Blender keys our clips from frame 1, which
 * exports as 1/24 s; three.js would hold the first pose for that long, so every loop hitched for
 * a frame at the wrap and every one-shot started a frame late.
 */
export function fromZero(clips: THREE.AnimationClip[]) {
  for (const clip of clips) {
    const start = Math.min(...clip.tracks.map((t) => t.times[0] ?? 0));
    if (start > 0) {
      for (const t of clip.tracks) {
        // glTF tracks often share one times array; give each its own before moving it
        t.times = t.times.slice();
        t.shift(-start);
      }
    }
    clip.resetDuration();
  }
  return clips;
}

/** Add a backswing and follow-through, leaving the original contact pose and clip clock intact. */
export function berserkLean(time: number, contact: number, duration: number, intensity: number) {
  if (time <= 0 || time >= duration || time === contact) return 0;
  const winding = time < contact;
  const phase = winding ? time / contact : (time - contact) / (duration - contact);
  return (winding ? 0.16 : -0.24) * intensity * Math.sin(Math.PI * phase) ** 2;
}
