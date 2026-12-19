import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';

type Ground = (x: number, z: number) => number;
const up = new Vector3(0, 1, 0), identity = new Quaternion();
const delta = new Quaternion(), parent = new Quaternion(), rotation = new Quaternion();
const axis = new Vector3(), pole = new Vector3(), joint = new Vector3(), target = new Vector3();
const a = new Vector3(), b = new Vector3(), scale = new Vector3();

// Convert a world-space swing to the bone's parent frame, retaining the clip's twist.
function aim(bone: Object3D, from: Vector3, to: Vector3) {
  delta.setFromUnitVectors(from.normalize(), to.normalize());
  bone.parent!.getWorldQuaternion(parent);
  delta.multiply(parent).premultiply(parent.invert());
  bone.quaternion.premultiply(delta);
}

function leg(hips: Object3D, side: string) {
  const thigh = hips.getObjectByName('Thigh_' + side);
  const shin = thigh?.getObjectByName('Shin_' + side);
  const foot = shin?.getObjectByName('Foot_' + side);
  if (!thigh || !shin || !foot || thigh.parent !== hips || shin.parent !== thigh || foot.parent !== shin) return;
  const hip = new Vector3(), knee = new Vector3(), ankle = new Vector3();
  const thighQ = new Quaternion(), shinQ = new Quaternion(), footQ = new Quaternion();
  const worldQ = new Quaternion(), normal = new Vector3(), slope = new Vector3();
  // The fitted bones are oblique. Store heel and toe in the ankle's bind frame
  // before the mixer starts. All costumes share the 94 mm ankle in costume.py.
  const bind = foot.getWorldQuaternion(new Quaternion()).invert();
  const heel = new Vector3(-0.09, -0.094, 0).applyQuaternion(bind);
  const toe = new Vector3(0.17, -0.094, 0).applyQuaternion(bind);
  const size = foot.getWorldScale(scale).y;
  if (!(size > 0)) return;
  let base = 0, offset = 0, weight = 0;
  return {
    restore() {
      thigh.quaternion.copy(thighQ);
      shin.quaternion.copy(shinQ);
      foot.quaternion.copy(footQ);
    },
    sample(ground: Ground, pos: Vector3, blend: number) {
      thighQ.copy(thigh.quaternion);
      shinQ.copy(shin.quaternion);
      footQ.copy(foot.quaternion);
      thigh.getWorldPosition(hip);
      shin.getWorldPosition(knee);
      foot.getWorldPosition(ankle);
      foot.getWorldQuaternion(worldQ);
      const { x, z } = ankle, r = 0.16 * size;
      const h = ground(x, z);
      const l = ground(x - r, z), right = ground(x + r, z);
      const back = ground(x, z - r), front = ground(x, z + r);
      const dx = (right - l) / (2 * r), dz = (front - back) / (2 * r);
      const rx = x - pos.x, rz = z - pos.z;
      const intercept = h - pos.y - dx * rx - dz * rz;
      // Reject ledges, missing tiles, and surfaces far from the simulation floor.
      if (!Number.isFinite(h + dx + dz) || Math.abs(intercept) > 0.32 ||
          dx * dx + dz * dz > 0.65 ** 2 ||
          Math.max(Math.abs(l + right - 2 * h), Math.abs(back + front - 2 * h)) > 0.075 * size) return false;
      const lift = (ankle.y - pos.y) / size + Math.min(a.copy(heel).applyQuaternion(worldQ).y, b.copy(toe).applyQuaternion(worldQ).y);
      weight = 1 - MathUtils.smoothstep(lift, 0.018, 0.14);
      // Filtering the plane rather than the animated ankle keeps lift-off prompt.
      slope.set(-dx, 1, -dz);
      normal.lerp(slope, blend);
      base += (intercept - base) * blend;
      offset = base - normal.x * rx - normal.z * rz + 0.094 * size * (normal.length() - 1);
      return true;
    },
    drop() { return offset * weight; },
    solve(pelvis: number) {
      if (!weight || (Math.abs(offset - pelvis) < 1e-7 && normal.lengthSq() < 1.00000001)) return;
      hip.y += pelvis;
      knee.y += pelvis;
      target.copy(ankle);
      target.y += MathUtils.lerp(pelvis, offset, weight);
      ankle.y += pelvis;
      const upper = hip.distanceTo(knee), lower = knee.distanceTo(ankle);
      // Project from the *original* leg axis first. Projecting straight onto
      // the shortened leg can flip an almost straight running knee backwards.
      axis.subVectors(ankle, hip).normalize();
      pole.subVectors(knee, hip);
      pole.addScaledVector(axis, -pole.dot(axis));
      axis.subVectors(target, hip);
      const reach = axis.length();
      if (reach < 0.5 * size || upper < 0.01 || lower < 0.01) return;
      axis.divideScalar(reach);
      // Bend in the authored knee plane. Pull the pelvis down for the lower
      // boot so neither leg needs to stretch. Limit flexion on a steep ascent.
      pole.addScaledVector(axis, -pole.dot(axis));
      if (pole.lengthSq() < 1e-10) return;
      const d = MathUtils.clamp(reach, (upper + lower) * 0.8, upper + lower);
      const along = (upper * upper - lower * lower + d * d) / (2 * d);
      target.copy(hip).addScaledVector(axis, d);
      joint.copy(hip).addScaledVector(axis, along)
        .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)));
      aim(thigh, a.subVectors(knee, hip), b.subVectors(joint, hip));
      foot.getWorldPosition(a);
      shin.getWorldPosition(b);
      aim(shin, a.sub(b), b.subVectors(target, joint));
      // Keep the original toe roll, adding just the tilt of the ground.
      rotation.setFromUnitVectors(up, a.copy(normal).normalize());
      rotation.slerp(identity, 1 - weight).multiply(worldQ);
      foot.quaternion.copy(shin.getWorldQuaternion(parent).invert()).multiply(rotation);
    },
  };
}

/** Construct at bind pose. Restore before the mixer, then solve after hit reactions. */
export function plantedFeet(root: Object3D) {
  const hips = root.getObjectByName('Hips');
  if (!hips?.parent) return;
  const left = leg(hips, 'L'), right = leg(hips, 'R');
  if (!left || !right) return;
  const original = new Vector3(), last = new Vector3();
  let applied = false, tracking = false;
  return {
    restore() {
      if (!applied) return;
      hips.position.copy(original);
      left.restore();
      right.restore();
      applied = false;
    },
    update(dt: number, ground?: Ground) {
      if (!ground) { tracking = false; return; }
      const pos = root.position;
      const blend = !tracking || last.distanceToSquared(pos) > 4 ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 32);
      last.copy(pos);
      tracking = left.sample(ground, pos, blend) && right.sample(ground, pos, blend);
      if (!tracking) return;
      const pelvis = Math.min(left.drop(), right.drop());
      original.copy(hips.position);
      hips.parent!.getWorldQuaternion(parent);
      a.set(0, pelvis, 0).applyQuaternion(parent.invert()).divide(hips.parent!.getWorldScale(scale));
      hips.position.add(a);
      left.solve(pelvis);
      right.solve(pelvis);
      applied = true;
    },
  };
}
