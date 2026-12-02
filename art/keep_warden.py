"""Valmora's Keep Warden. Coordinates are metres: +X forward and +Z up.

The bind pose, padded body, fitted armour, and rigid equipment are authored
separately. Another body can keep the same joint names with its own bind pose
and gear fit. Blender 4.3.2 exports the game asset directly from this source.
"""
import math
from functools import partial
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.costume import human_bones, project_shell
from lib.humanoid import Part, animate, blend, build_mesh, export, make_rig

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.fps = 24

# The shorter head and narrower shoulders are built into the bind pose.
# Meshes and attachments below stay in the same coordinate space.
bones = human_bones()


def solid(colour):
    return lambda _row, _col: colour


# The atlas is an original orthographic costume study. Profiles below are in
# its 1200 x 800 logical coordinates (front, back, side from left to right).
# Front and back share a seam underneath each arm. The side study supplies
# the helmet silhouette, projecting visor, and the toes and heels of the boots.
UNIT = 1.86 / 770
SOLE = 779
FRONT = 262
BACK = 718
SIDE = 1054


def painted(name, file, roughness, metal):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if file:
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(str(Path(__file__).parent / 'textures' / file), check_existing=True)
        tex.image.pack()
        mat.node_tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])
    else:
        color = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        color.layer_name = 'Paint'
        mat.node_tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    return mat


atlas = 'warden-harness.jpg'
materials = {m.name: m for m in (
    painted('Field steel', atlas, .68, .12), painted('Livery and mail', atlas, .93, 0),
    painted('ShieldPaint', 'warden-shield.jpg', .90, 0), painted('Blade', None, .53, .20),
    painted('Plate', None, .72, .12), painted('Leather', None, .90, 0),
)}
# A repeating long-grain oak texture. UVs on each plank run up its length.
oak = painted('Oak', None, .91, 0)

# The grain varies slowly across the planks; keep the finer samples along their length.
wood = bpy.data.images.new('Shield oak', width=32, height=128, alpha=False)
pixels = []
for y in range(128):
    for x in range(32):
        u, v = math.tau*x/32, math.tau*y/128
        grain = math.sin(26*v + 6*math.sin(v) + .9*math.cos(u) + .2*math.sin(3*u))
        pore = (.5 + .5*math.sin(51*v + 2*math.sin(u+v)))**8
        tone = .83 + .12*grain - .16*pore + .06*math.cos(3*v)
        pixels.extend((tone*.53, tone*.36, tone*.22, 1))
wood.pixels.foreach_set(pixels)
wood.pack()
grain_node = oak.node_tree.nodes.new('ShaderNodeTexImage')
grain_node.image = wood
oak.node_tree.links.new(grain_node.outputs['Color'], oak.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
materials['Oak'] = oak
body = Part('Body', subdivision=0)
armour = Part('Harness', subdivision=0)
cloth = Part('Tabard', subdivision=0)
helmet = Part('Sallet', subdivision=0)
sword = Part('Sword', smooth=False)
shield = Part('Shield', smooth=False)


shell = partial(project_shell, front=FRONT, back=BACK)


def standing(y, fx, sx):
    return ((sx - SIDE)*UNIT, (fx - FRONT)*UNIT, (SOLE - y)*UNIT)


def torso_pose(y, fx, sx, across):
    if y < 218:
        joint = 'Chest'
    elif y < 260:
        joint = blend('Chest', 'Spine', (y-218)/42)
    elif y < 290:
        joint = 'Spine'
    else:
        joint = blend('Spine', 'Hips', min(1, (y-290)/34))
    return standing(y, fx, sx), joint


# Crown, brow ledge, recessed ocular slit, pointed visor and flared nape.
shell(helmet, [
    (11,260,264,1040,1051), (19,247,277,1027,1074), (33,236,287,1013,1088),
    (49,226,295,1010,1101), (57,225,296,1014,1112), (61,226,295,1016,1113),
    (65,230,293,1018,1100), (70,228,295,1016,1109), (84,227,297,1014,1118),
    (94,225,299,1008,1122), (104,228,296,1001,1113), (112,235,291,994,1104),
    (119,242,284,988,1095), (124,255,269,1030,1083),
], lambda y, fx, sx, a: (standing(y, fx, sx), 'Head'), 'Field steel', side_uv=True)

# Gorget, jupon, leather belt and upper tassets follow the thorax and pelvis.
shell(armour, [
    (109,242,283,1027,1080), (121,233,291,1022,1091),
    (131,211,313,1011,1101), (143,201,323,999,1107),
    (160,195,330,993,1114), (180,191,333,992,1118),
    (203,193,331,995,1121), (231,198,326,999,1121),
    (258,203,321,1003,1117), (273,204,320,1007,1114),
    (278,201,322,1004,1117), (293,200,324,1002,1118),
    (300,201,323,1004,1118), (317,194,331,999,1124),
    (338,185,339,995,1127), (353,178,346,995,1128),
    (360,179,345,998,1126),
], torso_pose, 'Livery and mail')


def skirt_pose(y, fx, sx, across):
    # The center of the hem follows both legs; each side follows its own thigh.
    swing = max(0, min(.80, (y-345)/146))
    left = (1 + across) / 2
    return standing(y, fx, sx), {'Hips': 1-swing, 'Thigh_L': swing*left, 'Thigh_R': swing*(1-left)}


shell(cloth, [
    (336,187,336,1002,1123), (354,181,344,998,1126),
    (377,178,347,996,1128), (407,170,354,994,1130), (432,162,361,991,1132),
    (440,164,358,992,1131), (445,174,348,1001,1126), (472,174,349,1002,1126),
], skirt_pose, 'Livery and mail')


def mirrored(sections, sign):
    if sign < 0:
        return sections
    return [(y, 2*FRONT-right, 2*FRONT-left, near, far) for y, left, right, near, far in sections]


for side, sign in (('R', -1), ('L', 1)):
    upper, forearm, hand = (f'{part}_{side}' for part in ('UpperArm', 'Forearm', 'Hand'))

    def arm_pose(y, fx, sx, across):
        # Bring the arm inward from the cloth study's A-pose, retaining volume.
        if y <= 244:
            distance = (164-y)*.25
            bone = upper if y < 231 else blend(upper, forearm, (y-231)/28)
        else:
            distance = (164-244)*.25 - (y-244)*.37
            bone = forearm if y < 342 else blend(forearm, hand, min(1, (y-342)/21))
        x, lateral, z = standing(y, fx, sx)
        return (x+.038*min(1,max(0,(y-244)/106)), lateral+sign*distance*UNIT, z-.055*max(0,(y-165)/231)), bone

    # Contours and stepped rims of the overlapping shoulder lames, elbow,
    # vambrace and articulated knuckles. Separate pauldron follows the humerus.
    sleeve = [
        (143,177,204,1021,1076), (158,163,206,1012,1086), (185,151,195,1006,1094),
        (215,135,183,1008,1087), (235,121,171,1014,1082), (246,118,161,1019,1077),
        (260,115,151,1026,1073), (266,107,148,1025,1075), (275,105,142,1026,1074),
        (305,88,120,1030,1069), (316,83,113,1030,1069), (326,80,109,1028,1071),
        (345,72,100,1030,1068), (352,72,99,1033,1066), (360,69,96,1031,1069),
        (370,63,96,1030,1072), (384,57,96,1031,1074), (395,62,91,1035,1071),
        (401,70,82,1042,1063),
    ]
    shell(body, mirrored(sleeve, sign), arm_pose, 'Field steel')
    shoulder = [
        (132,191,202,1035,1069), (141,174,206,1020,1081), (154,163,207,1008,1096),
        (162,160,204,1005,1098), (166,160,199,1008,1093), (178,152,199,1006,1095),
        (185,151,194,1009,1091), (198,141,190,1009,1093), (204,140,186,1011,1088),
        (216,132,180,1013,1086), (230,125,169,1018,1082),
    ]
    shell(armour, mirrored(shoulder, sign), arm_pose, 'Field steel')

    thigh, shin, foot = (f'{part}_{side}' for part in ('Thigh', 'Shin', 'Foot'))

    def leg_pose(y, fx, sx, across):
        x, lateral, z = standing(y, fx, sx)
        # Narrow the stance below the hip to place the soles under the joints.
        inward = min(1,max(0,(y-430)/275))*.061
        if y < 498:
            w = thigh
        elif y < 560:
            w = blend(thigh, shin, (y-498)/62)
        elif y < 690:
            w = shin
        else:
            w = blend(shin, foot, min(1, (y-690)/38))
        return (x, lateral-sign*inward, z), w

    leg = [
        (397,181,252,1017,1108), (446,179,248,1014,1112), (472,178,244,1015,1111),
        (486,180,240,1019,1103), (506,184,236,1020,1107), (519,177,233,1019,1116),
        (541,179,231,1012,1122), (562,178,227,1011,1111), (574,179,225,1012,1095),
        (582,173,225,1007,1090), (601,172,224,1004,1089), (627,173,219,1003,1082),
        (666,175,212,1006,1070), (682,172,210,1005,1067), (706,171,207,1007,1064),
        (714,170,206,1007,1061), (722,173,204,1011,1070), (740,171,205,1008,1090),
        (752,166,205,1007,1111), (762,157,204,1009,1138), (772,155,204,1010,1139),
        (777,155,201,1011,1136),
    ]
    shell(body, mirrored(leg, sign), leg_pose, 'Field steel', side_uv=True)

# One-handed sword with a distinct bevel, dark grip and a short iron guard.
sword.tube([
    ((-.115, 0, 0), .017, .017, 'Hand_R'), ((.040, 0, 0), .017, .017, 'Hand_R'),
], 'Leather', 8, hint=(0, 0, 1), paint=solid(('Leather', '44372e')))
sword.tube([
    ((.043, 0, -.082), .010, .013, 'Hand_R'), ((.054, 0, -.056), .014, .013, 'Hand_R'),
    ((.058, 0, 0), .015, .015, 'Hand_R'), ((.054, 0, .056), .014, .013, 'Hand_R'),
    ((.043, 0, .082), .010, .013, 'Hand_R'),
], 'Plate', 8, hint=(1, 0, 0), paint=solid(('Plate', '999888')))
sword.tube([
    ((.065, 0, 0), .027, .007, 'Hand_R'), ((.68, 0, 0), .022, .006, 'Hand_R'),
    ((.815, 0, 0), .014, .004, 'Hand_R'), ((.872, 0, 0), .001, .001, 'Hand_R'),
], 'Blade', 6, hint=(0, 0, 1), paint=lambda r, c: ('Blade', 'c0c6c4' if c in (0, 2, 3, 5) else '838c8f'))
sword.tube([
    ((-.137, 0, 0), .016, .015, 'Hand_R'), ((-.124, 0, 0), .024, .021, 'Hand_R'),
    ((-.103, 0, 0), .018, .017, 'Hand_R'),
], 'Plate', 8, hint=(0, 0, 1), paint=solid(('Plate', 'a5a69a')))
grip = Vector((.034, -.277, .910))
tilt = Matrix.Rotation(math.radians(34), 3, 'Y')
sword.verts = [tuple(grip + tilt @ Vector(p)) for p in sword.verts]

# A cambered heater shield, lightly bowed to sit out from the left arm.
outline = [(-.22, .29), (.22, .29), (.237, .257), (.221, .045),
           (.151, -.161), (.069, -.269), (0, -.340), (-.069, -.269),
           (-.151, -.161), (-.221, .045), (-.237, .257)]
shield_bone = 'Forearm_L'


def shield_point(x, z, depth):
    return (.020 + x + .21 * z, depth - .038 * (x / .237) ** 2, 1.101 + z)


def shield_uv(x, z):
    return (.5 + x / .50, (z + .350) / .65)


border = [shield.add_vert(shield_point(x, z, .366), shield_bone) for x, z in outline]
inner = [shield.add_vert(shield_point(x*.934, z*.956, .372), shield_bone) for x, z in outline]
back = [shield.add_vert(shield_point(x, z, .341), shield_bone) for x, z in outline]
centre = shield.add_vert(shield_point(0, 0, .372), shield_bone)
for i, (x, z) in enumerate(outline):
    j = (i + 1) % len(outline)
    xx, zz = outline[j]
    shield.face([inner[i], inner[j], centre], 'ShieldPaint', uv=[
        shield_uv(x*.934, z*.956), shield_uv(xx*.934, zz*.956), shield_uv(0, 0)])
    shield.face([inner[j], inner[i], border[i], border[j]], 'Plate', '92948b')
    shield.face([border[j], border[i], back[i], back[j]], 'Plate', '666b67')
# Five fitted oak boards follow the same taper as the metal rim. Sample the
# outline at each board boundary and curve the back clear of the forearm.
def board_limits(x):
    hits = []
    for (a, za), (b, zb) in zip(outline, outline[1:] + outline[:1]):
        if a != b and min(a, b) <= x <= max(a, b):
            hits.append(za + (zb-za)*(x-a)/(b-a))
    return min(hits), max(hits)


board_cuts = (-.236, -.158, -.064, .029, .126, .236)
for a, b in zip(board_cuts, board_cuts[1:]):
    # Keep all contour vertices in each strip, including the point of the shield.
    xs = sorted({a+.001, b-.001, *(x for x, z in outline if a+.001 < x < b-.001)})
    grid = []
    for x in xs:
        bottom, top = board_limits(x)
        grid.append([shield_point(x, z, .338) for z in (bottom, top)])
    shield.sheet(grid, 'Oak', shield_bone, .005)
for x, z in outline:
    # A shallow domed head, seated within the rim.
    cx, cy, cz = shield_point(x*.955, z*.969, .369)
    shield.tube([((cx,cy,cz),.006,.006,shield_bone),
                 ((cx,cy+.003,cz),.004,.004,shield_bone),
                 ((cx,cy+.004,cz),.001,.001,shield_bone)],
                'Plate', 8, paint=solid(('Plate','a79d86')))
for z in (-.085, .075):
    shield.tube([(shield_point(x, z, y), .018, .006, shield_bone)
                 for x, y in ((-.076,.334),(-.055,.263),(.004,.222),(.061,.263),(.078,.334))],
                'Leather', 8, hint=(0,0,1), paint=solid(('Leather', '886747')))

# The haft lies between the palms in bind space. The animation turns both wrists
# together, keeping the forward glove on the shaft throughout the sweep.
halberd = Part('Halberd', smooth=True, subdivision=0)
joint = 'Hand_R'

def haft_point(along, edge=0, face=0):
    return grip + Vector((face, along, edge))

def socket(start, end, r0, r1, material, colour):
    halberd.tube([(haft_point(start), r0, r0, joint), (haft_point(end), r1, r1, joint)],
                 material, 6, hint=(0, 0, 1), paint=solid((material, colour)))

socket(-.46, 1.42, .023, .018, 'Leather', '634632')
socket(-.48, -.42, .026, .027, 'Plate', '767976')
socket(1.14, 1.25, .025, .025, 'Blade', '9b322c')
socket(1.26, 1.53, .030, .026, 'Plate', '859094')
socket(1.49, 1.58, .042, .035, 'Blade', 'bfccd1')
socket(1.58, 1.88, .035, .002, 'Blade', 'dce5eb')

# Long crescent edge, reinforced cheek and a tapered hook behind the socket.
for profile in (
        [(1.25, .015, .20), (1.30, .024, .18), (1.40, .028, .21), (1.52, .020, .29), (1.60, .27, .30)],
        [(1.28, -.012, -.16), (1.35, -.018, -.13), (1.43, -.018, -.085), (1.48, -.012, -.035)]):
    grid = [[haft_point(t, inner), haft_point(t, inner*.28+outer*.72, .012), haft_point(t, outer)]
            for t, inner, outer in profile]
    halberd.sheet(grid, 'Blade', joint, .014, paint=lambda row,col: ('Blade', '89979f' if col == 0 else 'e0e5e4'))


def polearm_pose(key, frame, right, left, twist=0, lean=0):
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


ready = ((-12, 13, -26), (-47, -20, -47), -12, 0)

def polearm_guard(key):
    for frame, lean in [(1,0), (25,-1.5), (49,0)]:
        polearm_pose(key, frame, *ready[:3], lean)

def polearm_sweep(key):
    poses = [(1, ready), (7, ((-15, 4, -30), (-75, -42, -57), -58, -8)),
             (11, ((-45, 16, -45), (-30, -10, -15), 34, 8)),
             (14, ((-54, 18, -44), (-22, -6, -15), 43, 9)), (24, ready)]
    # Bake the grip through the fast diagonal stroke, including the in-between frames.
    for (start, a), (end, b) in zip(poses, poses[1:]):
        for f in range(start, end+1):
            u = (f-start)/(end-start)
            u = u*u*(3-2*u)
            lerp = lambda x,y: x+(y-x)*u
            arms = [tuple(lerp(x,y) for x,y in zip(a[i],b[i])) for i in (0,1)]
            polearm_pose(key, f, *arms, lerp(a[2],b[2]), lerp(a[3],b[3]))


rig = make_rig(scene, bones)
for part, joint in ((body, None), (armour, None), (cloth, None), (helmet, 'Head'),
                    (sword, 'Hand_R'), (halberd, 'Hand_R'), (shield, shield_bone)):
    build_mesh(scene, rig, materials, part, joint)
animate(scene, rig, [('PolearmGuard', polearm_guard), ('Sweep', polearm_sweep)])
destination = Path(__file__).resolve().parents[1] / 'src/assets/keep-warden.glb'
export(destination)
