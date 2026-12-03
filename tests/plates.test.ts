import { expect, it } from 'vitest';
import { PLATE, plateScale } from '../src/render/plates';

it('a nameplate is its own size beside the hero, grows far off and shrinks close to the camera', () => {
  // at the chase camera's usual distance, someone beside the hero
  expect(plateScale(4, 12)).toBe(1);
  // far across a field the name grows with the distance, as it always did
  expect(plateScale(28, 37)).toBeCloseTo(2, 6);
  expect(plateScale(42, 50)).toBeCloseTo(3, 6);
  // a bystander between the camera and the hero: the same size on the screen from nine metres in
  expect(plateScale(5, 4.5)).toBeCloseTo(0.5, 6);
  expect(plateScale(5, 4.5) / 4.5).toBeCloseTo(plateScale(6, 6.3) / 6.3, 6);
  // but never so small it cannot be read
  expect(plateScale(8, 0.5)).toBe(PLATE.least);
  // wherever the hero stands: someone ten metres from the hero and two from the camera
  expect(plateScale(10, 2)).toBe(PLATE.least);
  // and it never jumps: a step nearer or farther changes it a little
  for (let h = 0; h < 60; h += 0.5) for (let c = 0.5; c < 60; c += 0.5) {
    const here = plateScale(h, c);
    expect(Math.abs(plateScale(h + 0.5, c) - here)).toBeLessThan(0.05 * Math.max(1, here));
    expect(Math.abs(plateScale(h, c + 0.5) - here)).toBeLessThan(0.06 * Math.max(1, h / PLATE.far));
  }
});
