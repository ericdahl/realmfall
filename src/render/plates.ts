/**
 * How big a nameplate is drawn, where 1 is its size beside the hero. Far from the hero it grows so
 * the name can still be read; close to the camera it shrinks, so a bystander between the camera and
 * the hero has a name over their head and not a banner across the screen.
 */
export const PLATE = { far: 14, close: 9, least: 0.32 };

export function plateScale(fromHero: number, fromCamera: number) {
  return Math.max(1, fromHero / PLATE.far) * Math.min(1, Math.max(PLATE.least, fromCamera / PLATE.close));
}
