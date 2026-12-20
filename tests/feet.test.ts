import { expect, it } from 'vitest';
import { Bone, Group, Vector3 } from 'three';
import { plantedFeet } from '../src/render/feet';

function rig(size = 1, legs = 1, yaw = 0) {
  const root = new Group(), body = new Group(), hips = new Bone();
  root.add(body);
  body.add(hips);
  hips.name = 'Hips';
  hips.position.y = 0.94;
  body.position.y = -0.94 * (1 - legs);
  root.scale.setScalar(size);
  root.rotation.y = yaw;
  const boots = ['L', 'R'].map((side, i) => {
    const thigh = new Bone(), shin = new Bone(), foot = new Bone();
    hips.add(thigh); thigh.add(shin); shin.add(foot);
    thigh.name = 'Thigh_' + side;
    shin.name = 'Shin_' + side;
    foot.name = 'Foot_' + side;
    thigh.position.z = i ? 0.106 : -0.106;
    thigh.scale.setScalar(legs);
    shin.position.set(0.025, -0.427, 0);
    foot.position.set(-0.025, -0.419, 0);
    const sole = (x = 0, z = 0) => foot.localToWorld(new Vector3(x, -0.094, z));
    return { thigh, shin, foot, sole };
  });
  const feet = plantedFeet(root)!;
  const pose = () => [root, body, hips, ...boots.flatMap(b => [b.thigh, b.shin, b.foot])]
    .map(o => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]);
  return { root, body, hips, feet, boots, pose };
}

it('leaves flat paving exactly as animated and skips incomplete rigs', () => {
  const { feet, pose, hips } = rig();
  const start = pose();
  feet.update(1 / 60, () => 0);
  expect(pose()).toEqual(start);
  feet.restore();
  hips.getObjectByName('Shin_R')!.removeFromParent();
  expect(plantedFeet(hips.parent!)).toBeUndefined();
  expect(plantedFeet(new Group())).toBeUndefined();
});

it.each([[1, 1, 0], [0.72, 0.8, 2.2], [1.42, 0.96, -1.1]])(
  'plants heel and toe on a tilted plane at scale %f, leg scale %f and yaw %f', (size, legs, yaw) => {
    const { feet, root, pose, boots } = rig(size, legs, yaw);
    root.position.set(100, 15, -20);
    const ground = (x: number, z: number) => 15.05 + (x - 100) * 0.22 + (z + 20) * 0.32;
    const start = pose();
    const length = (o: Bone) => o.getWorldPosition(new Vector3()).distanceTo(o.parent!.getWorldPosition(new Vector3()));
    for (let i = 0; i < 70; i++) {
      feet.update(1 / 60, ground);
      for (const { sole, shin, foot } of boots) {
        for (const p of [sole(-0.09), sole(0.17), sole(0, 0.05)]) expect(p.y).toBeCloseTo(ground(p.x, p.z), 5);
        expect(length(shin)).toBeCloseTo(size * legs * shin.position.length());
        expect(length(foot)).toBeCloseTo(size * legs * foot.position.length());
        expect(shin.getWorldPosition(new Vector3()).applyMatrix4(root.matrixWorld.clone().invert()).x).toBeGreaterThan(0);
      }
      feet.restore();
      expect(pose()).toEqual(start);
    }
  });

it('does not pull the lifted leg down or apply the correction to a jump, step or missing surface', () => {
  const { boots, feet, pose } = rig();
  boots[0].thigh.rotation.z = 1;
  const before = pose();
  feet.update(1 / 60, (_x, z) => z * 0.35);
  expect(boots[0].thigh.rotation.z).toBeCloseTo(1);
  expect(boots[0].foot.quaternion.w).toBe(1);
  feet.restore();
  for (const ground of [undefined, () => NaN, (x: number) => x < 0 ? 0 : 0.17, () => 1]) {
    feet.update(1 / 60, ground);
    expect(pose()).toEqual(before);
  }
});

it('smooths a change in grade consistently at 30 and 120 Hz, then resets on warp', () => {
  function change(fps: number) {
    const { root, boots, feet } = rig();
    feet.update(1 / fps, () => 0);
    for (let i = 0; i < fps / 10; i++) {
      feet.restore();
      feet.update(1 / fps, (_x, z) => 0.4 * z);
    }
    const sole = boots[1].sole();
    const y = sole.y - 0.4 * (sole.z - 0.106);
    expect(y).toBeGreaterThan(0.03);
    expect(y).toBeLessThan(0.0424);
    feet.restore();
    root.position.x = 50;
    feet.update(1 / fps, () => 0);
    expect(boots[1].sole().y).toBeCloseTo(0, 6);
    return y;
  }
  expect(change(30)).toBeCloseTo(change(120), 6);
});

it('keeps a long airborne stride from cancelling the planted boot on a steep hill', () => {
  const { boots, feet } = rig(1.42, 0.96);
  boots[0].thigh.rotation.z = -1.1;
  const ground = (x: number) => 0.45 * x + 0.08;
  expect(ground(boots[0].sole().x)).toBeLessThan(-0.32);
  feet.update(1 / 60, ground);
  const p = boots[1].sole(0.15);
  expect(p.y).toBeCloseTo(ground(p.x), 5);
});
