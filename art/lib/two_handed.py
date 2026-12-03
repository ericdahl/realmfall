"""Pose two-handed grips on the humanoid bind skeleton."""
import math
from mathutils import Euler, Vector


def grip_pose(bones, key, frame, right, left, twist=0, lean=0):
    """Pose the elbows, then align the haft with the line between the moving wrists."""
    key('Chest', frame, yaw=twist, pitch=lean)
    key('Head', frame, yaw=-twist*.7, pitch=-lean*.6)
    wrists, rotations = {}, {}
    for side, (pitch, roll, bend) in [('R', right), ('L', left)]:
        shoulder, elbow = [Vector(pos) for pos in bones['UpperArm_'+side][:2]]
        wrist = Vector(bones['Hand_'+side][0])
        upper = Euler((math.radians(roll), math.radians(pitch), 0)).to_quaternion()
        fore = upper @ Euler((0, math.radians(bend), 0)).to_quaternion()
        wrists[side] = shoulder + upper @ (elbow-shoulder) + fore @ (wrist-elbow)
        rotations[side] = fore
        key('UpperArm_'+side, frame, pitch=pitch, roll=roll)
        key('Forearm_'+side, frame, pitch=bend)
    grip_rotation = Vector((0,1,0)).rotation_difference((wrists['L']-wrists['R']).normalized())
    for side in ('R','L'):
        roll, pitch, yaw = (rotations[side].inverted() @ grip_rotation).to_euler('XYZ')
        key('Hand_'+side, frame, math.degrees(pitch), math.degrees(roll), math.degrees(yaw))


def grip_stroke(bones, key, poses):
    # Bake the grip through the fast diagonal stroke, including the in-between frames.
    for (start, a), (end, b) in zip(poses, poses[1:]):
        for f in range(start, end+1):
            u = (f-start)/(end-start)
            u = u*u*(3-2*u)
            lerp = lambda x,y: x+(y-x)*u
            arms = [tuple(lerp(x,y) for x,y in zip(a[i],b[i])) for i in (0,1)]
            grip_pose(bones, key, f, *arms, lerp(a[2],b[2]), lerp(a[3],b[3]))
