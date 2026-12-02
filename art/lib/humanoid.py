"""Shared mesh, skinning and animation code for the humanoid GLB exports."""

import math

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree



class Part:
    """A mesh cage under construction. Faces carry a material, a paint colour and UVs."""

    def __init__(self, name, smooth=True, ao=False, subdivision=1):
        self.name, self.smooth, self.ao = name, smooth, ao
        self.subdivision = subdivision
        self.verts, self.faces, self.weights = [], [], []

    def add_vert(self, p, w):
        self.verts.append(tuple(p))
        self.weights.append({w: 1} if isinstance(w, str) else dict(w))
        return len(self.verts) - 1

    def face(self, idx, material, colour='ffffff', uv=None):
        if uv is None:
            uv = [(self.verts[i][0] * 3, self.verts[i][2] * 3) for i in idx]
        self.faces.append((idx, material, colour, uv))

    def tube(self, rings, material, sides=16, hint=(1, 0, 0), caps=(True, True), paint=None, skip=None,
             radial=None, tile=.3):
        """rings: (centre, radius toward hint, radius across, weights). k = 0 faces the hint.
        radial(i, theta) pushes a vertex out along its ring (metres); paint(i, k) -> (material, colour)."""
        first = len(self.verts)
        pts = [Vector(r[0]) for r in rings]
        for i, (c, a, b, w) in enumerate(rings):
            t = (pts[min(i+1, len(pts)-1)] - pts[max(i-1, 0)]).normalized()
            u = Vector(hint) - t * t.dot(Vector(hint))
            if u.length < 1e-6:
                u = Vector((1, 0, 0)) if abs(t.x) < .9 else Vector((0, 1, 0))
            u.normalize()
            v = t.cross(u).normalized()
            for k in range(sides):
                th = math.tau * k / sides
                d = u * math.cos(th) + v * math.sin(th)
                extra = radial(i, th) if radial else 0
                self.add_vert(Vector(c) + u * (a * math.cos(th)) + v * (b * math.sin(th)) + d * extra, w)
        length = [0.0]
        for p0, p1 in zip(pts, pts[1:]):
            length.append(length[-1] + (p1 - p0).length)
        circ = sum(r[1] + r[2] for r in rings) / len(rings) * math.pi
        wraps = max(1, round(circ / tile))
        n = len(rings)
        for i in range(n - 1):
            for k in range(sides):
                if skip and skip(i, k):
                    continue
                k2 = (k + 1) % sides
                quad = [first + i*sides + k, first + i*sides + k2, first + (i+1)*sides + k2, first + (i+1)*sides + k]
                uvs = [(wraps * k / sides, length[i] / tile), (wraps * (k + 1) / sides, length[i] / tile),
                       (wraps * (k + 1) / sides, length[i+1] / tile), (wraps * k / sides, length[i+1] / tile)]
                m, col = paint(i, k) if paint else (material, 'ffffff')
                self.face(quad, m, col, uvs)
        cap_paint = paint(0, 0) if paint else (material, 'ffffff')
        if caps[0]:
            colour = cap_paint[1]
            self.face([first + k for k in reversed(range(sides))], cap_paint[0],
                      colour if isinstance(colour, str) else colour[0])
        if caps[1]:
            last = paint(n - 2, 0) if paint else (material, 'ffffff')
            colour = last[1]
            self.face([first + (n-1)*sides + k for k in range(sides)], last[0],
                      colour if isinstance(colour, str) else colour[2])

    def sheet(self, grid, material, w, thick, paint=None, tile=.3):
        """A two-sided panel from a grid of points (rows of columns), `thick` apart along each point's normal."""
        rows, cols = len(grid), len(grid[0])
        def normal(r, c):
            a = Vector(grid[min(r+1, rows-1)][c]) - Vector(grid[max(r-1, 0)][c])
            b = Vector(grid[r][min(c+1, cols-1)]) - Vector(grid[r][max(c-1, 0)])
            return a.cross(b).normalized()
        wt = w if callable(w) else (lambda r, c: w)
        front = [[self.add_vert(Vector(grid[r][c]) + normal(r, c) * thick / 2, wt(r, c)) for c in range(cols)] for r in range(rows)]
        back = [[self.add_vert(Vector(grid[r][c]) - normal(r, c) * thick / 2, wt(r, c)) for c in range(cols)] for r in range(rows)]
        for r in range(rows - 1):
            for c in range(cols - 1):
                m, col = paint(r, c) if paint else (material, 'ffffff')
                uv = [(c * .5, r * .5), ((c+1) * .5, r * .5), ((c+1) * .5, (r+1) * .5), (c * .5, (r+1) * .5)]
                self.face([front[r][c], front[r][c+1], front[r+1][c+1], front[r+1][c]], m, col, uv)
                self.face([back[r][c], back[r+1][c], back[r+1][c+1], back[r][c+1]], m, col, uv)
        edge = [(r, 0) for r in range(rows)] + [(rows-1, c) for c in range(1, cols)] + \
               [(r, cols-1) for r in range(rows-2, -1, -1)] + [(0, c) for c in range(cols-2, 0, -1)]
        for (r0, c0), (r1, c1) in zip(edge, edge[1:] + edge[:1]):
            m, col = paint(min(r0, rows-2), min(c0, cols-2)) if paint else (material, 'ffffff')
            self.face([front[r0][c0], back[r0][c0], back[r1][c1], front[r1][c1]], m, col)

    def box(self, centre, size, material, w, colour='ffffff', rot=None):
        cx, cy, cz = centre
        sx, sy, sz = (s / 2 for s in size)
        r = rot or Matrix.Identity(3)
        corners = [self.add_vert(Vector((cx, cy, cz)) + r @ Vector((x, y, z)), w)
                   for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
        for f in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            self.face([corners[i] for i in f], material, colour)

    def ball(self, centre, radius, material, w, colour='ffffff', squash=(1, 1, 1)):
        """A small sphere cage (an octahedral box that subdivides round)."""
        self.box(centre, [radius * 1.7 * s for s in squash], material, w, colour)


def blend(a, b, t=.5):
    return {a: 1 - t, b: t}


def make_rig(scene, bones):
    arm = bpy.data.armatures.new('Hero')
    rig = bpy.data.objects.new('Hero', arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (head_p, tail_p, parent) in bones.items():
        b = arm.edit_bones.new(name)
        b.head, b.tail = head_p, tail_p
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def occlusion(part, strength=.55, reach=.22, rays=24):
    """Darkens each vertex by how much of its hemisphere the mesh itself blocks (deterministic rays)."""
    polys = [f[0] for f in part.faces]
    tree = BVHTree.FromPolygons(part.verts, polys)
    normals = [Vector() for _ in part.verts]
    for poly in polys:
        a, b, c = (Vector(part.verts[i]) for i in poly[:3])
        n = (b - a).cross(c - a)
        for i in poly:
            normals[i] += n
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for j in range(rays):
        z = 1 - (j + .5) / rays
        r = math.sqrt(1 - z * z)
        dirs.append(Vector((math.cos(golden * j) * r, math.sin(golden * j) * r, z)))
    ao = []
    for p, n in zip(part.verts, normals):
        if n.length < 1e-9:
            ao.append(1)
            continue
        n.normalize()
        rot = n.to_track_quat('Z', 'Y')
        hit = 0
        origin = Vector(p) + n * .004
        for d in dirs:
            if tree.ray_cast(origin, rot @ d, reach)[0] is not None:
                hit += 1
        ao.append(1 - strength * hit / rays)
    return ao


def build_mesh(scene, rig, materials, part, bone_name=None):
    mesh = bpy.data.meshes.new(part.name)
    mesh.from_pydata(part.verts, [], [f[0] for f in part.faces])
    mesh.update()
    # Panels and shells are wound by hand; make every face point outward so the game lights them.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(part.name, mesh)
    scene.collection.objects.link(obj)
    order = []
    for _, mname, _, _ in part.faces:
        if mname not in order:
            order.append(mname)
    for mname in order:
        mesh.materials.append(materials[mname])
    ao = occlusion(part) if part.ao else None
    paint = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='CORNER')
    uvs = mesh.uv_layers.new(name='Grain')
    for poly, (idx, mname, colour, uv) in zip(mesh.polygons, part.faces):
        poly.material_index = order.index(mname)
        poly.use_smooth = part.smooth
        if mname == 'Leather' and colour == 'ffffff':
            colour = '6e4f3a'
        colours = [colour] * len(idx) if isinstance(colour, str) else colour
        at = dict(zip(idx, zip(uv, colours)))   # corners may have been reordered when the face was flipped
        for li, vi in zip(poly.loop_indices, poly.vertices):
            t, col = at[vi]
            rgb = [int(col[i:i+2], 16) / 255 for i in (0, 2, 4)]
            shade = ao[vi] if ao else 1
            paint.data[li].color_srgb = (*[c * shade for c in rgb], 1)
            uvs.data[li].uv = t
    if part.smooth and part.subdivision:
        sub = obj.modifiers.new('Smooth', 'SUBSURF')
        sub.levels = sub.render_levels = part.subdivision
    if bone_name:
        # Rigid gear: parent to the bone, keeping the world position it was built at.
        obj.parent = rig
        obj.parent_type = 'BONE'
        obj.parent_bone = bone_name
        bpy.context.view_layer.update()
        obj.matrix_world = Matrix.Identity(4)
    else:
        obj.parent = rig
        groups = {}
        for i, w in enumerate(part.weights):
            for g, value in w.items():
                if g not in groups:
                    groups[g] = obj.vertex_groups.new(name=g)
                groups[g].add([i], value, 'REPLACE')
        obj.modifiers.new('Skeleton', 'ARMATURE').object = rig
    return obj


def animate(scene, rig, extra_clips=()):
    arm = rig.data

    def key(name, frame, pitch=0, roll=0, yaw=0, lift=0, forward=0):
        """Rotates a bone about world axes (pitch about Y, roll about X, yaw about Z).
        Negative pitch swings a limb forward; on the right arm, negative roll lifts it out."""
        joint = rig.pose.bones[name]
        basis = arm.bones[name].matrix_local.to_quaternion().inverted()
        rot = (Quaternion((0, 0, 1), math.radians(yaw)) @ Quaternion((0, 1, 0), math.radians(pitch))
               @ Quaternion((1, 0, 0), math.radians(roll)))
        joint.rotation_mode = 'QUATERNION'
        joint.rotation_quaternion = basis @ rot @ basis.inverted()
        joint.keyframe_insert(data_path='rotation_quaternion', frame=frame)
        if name == 'Hips':
            joint.location = basis @ Vector((forward, 0, lift))
            joint.keyframe_insert(data_path='location', frame=frame)


    rig.animation_data_create()


    def clip(name):
        rig.animation_data.action = bpy.data.actions.new(name)
        for joint in rig.pose.bones:
            joint.rotation_quaternion = Quaternion()
            joint.location = (0, 0, 0)


    def stash():
        action = rig.animation_data.action
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 1, action)
        track.mute = True
        rig.animation_data.action = None


    # Idle: breathing, a slow weight shift and the cape stirring
    clip('Idle')
    for f, b in [(1, 0), (25, 1), (49, 0)]:
        key('Hips', f, lift=-.008 * b)
        key('Spine', f, pitch=-1.5 * b)
        key('Chest', f, pitch=-1 * b)
        key('Neck', f, pitch=1 * b)
        key('Head', f, pitch=1.5 * b, yaw=3 * b)
        key('Cape', f, pitch=-4 - 2 * b)
        for side, s in (('R', -1), ('L', 1)):
            key(f'UpperArm_{side}', f, pitch=2 * b, roll=s * (6 + 2 * b))
            key(f'Forearm_{side}', f, pitch=-14 - 3 * b)
            key(f'Hand_{side}', f)
            key(f'Thigh_{side}', f)
            key(f'Shin_{side}', f)
            key(f'Foot_{side}', f)
    stash()

    # Run: a 16-frame stride with a counter-swing of the arms and a bob
    clip('Run')
    for n in range(17):
        ph = math.tau * n / 16
        f = n + 1
        swing = math.sin(ph)
        key('Hips', f, yaw=8 * swing, lift=.035 * math.cos(ph * 2) - .03)
        key('Spine', f, pitch=-7, yaw=-10 * swing)
        key('Chest', f, yaw=-4 * swing)
        key('Head', f, pitch=4, yaw=6 * swing)
        key('Cape', f, pitch=-28 - 6 * math.cos(ph * 2))
        for side, s, sgn in (('R', -1, 1), ('L', 1, -1)):
            leg = sgn * swing   # +1: this leg forward
            lift = max(0, -math.cos(ph + (0 if sgn > 0 else math.pi)))
            key(f'Thigh_{side}', f, pitch=-38 * leg + 8)
            key(f'Shin_{side}', f, pitch=10 + 70 * lift)
            key(f'Foot_{side}', f, pitch=-10 * lift)
            key(f'UpperArm_{side}', f, pitch=34 * leg, roll=s * 8)
            key(f'Forearm_{side}', f, pitch=-50 - 15 * max(0, -leg))
            key(f'Hand_{side}', f)
    stash()

    # Swing: wind the weapon up over the right shoulder and strike down across
    clip('Swing')
    for f, up, elbow, twist, lean in [(1, 0, -20, 0, 0), (4, -150, -40, 25, -4), (7, -175, -30, 30, -6),
                                      (9, -50, -10, -25, 10), (11, -25, -20, -15, 6), (14, -10, -20, 0, 0)]:
        key('Spine', f, pitch=lean * .5, yaw=twist * .5)
        key('Chest', f, pitch=lean * .5, yaw=twist * .5)
        key('UpperArm_R', f, pitch=up, roll=-12)
        key('Forearm_R', f, pitch=elbow)
        key('Hand_R', f, pitch=-10 if f in (7, 9) else 0)
        key('UpperArm_L', f, pitch=-25 - twist * .3, roll=10)
        key('Forearm_L', f, pitch=-50)
    stash()

    # Cast: both hands raised toward the target, working the spell
    clip('Cast')
    for f, w in [(1, 0), (4, 1), (7, 0), (10, -1), (13, 0)]:
        key('Spine', f, pitch=-3)
        key('Chest', f, pitch=-4)
        key('Head', f, pitch=-4)
        key('UpperArm_R', f, pitch=-68 + 5 * w, roll=-14 + 3 * w)
        key('UpperArm_L', f, pitch=-68 - 5 * w, roll=14 - 3 * w)
        key('Forearm_R', f, pitch=-38 - 6 * w)
        key('Forearm_L', f, pitch=-38 + 6 * w)
        key('Hand_R', f, pitch=-25, roll=-15)
        key('Hand_L', f, pitch=-25, roll=15)
    stash()


    def aim(f, draw=1.0):
        key('Spine', f, yaw=18)
        key('Chest', f, yaw=12)
        key('Head', f, yaw=-28)
        key('UpperArm_L', f, pitch=-88, roll=6, yaw=-14)
        key('Forearm_L', f, pitch=-4)
        key('Hand_L', f, pitch=-80)  # tip the bow upright
        key('UpperArm_R', f, pitch=-80, roll=-6 - 24 * draw, yaw=-10)
        key('Forearm_R', f, pitch=-40 - 95 * draw, yaw=0)
        key('Hand_R', f)


    # Aim: the bow held out in the left hand, string drawn to the cheek
    clip('Aim')
    aim(1)
    aim(13)
    stash()

    # Shoot: from the draw, loose, then lower the bow
    clip('Shoot')
    aim(1)
    aim(3, 1.05)
    key('UpperArm_R', 5, pitch=-70, roll=-40, yaw=-20)
    key('Forearm_R', 5, pitch=-90)
    aim(8, .3)
    aim(11, .1)
    stash()

    # Die: knees buckle and the hero falls back
    clip('Die')
    for f, fall, knee, drop, flop in [(1, 0, 0, 0, 0), (5, -10, 40, -.15, 10), (10, -55, 30, -.55, 30), (16, -88, 8, -.82, 45),
                                      (19, -90, 5, -.85, 50)]:
        key('Hips', f, pitch=fall, lift=drop)
        key('Spine', f, pitch=-fall * .08)
        key('Head', f, pitch=-fall * .1, yaw=flop * .3)
        for side, s in (('R', -1), ('L', 1)):
            key(f'Thigh_{side}', f, pitch=-knee * .6)
            key(f'Shin_{side}', f, pitch=knee)
            key(f'UpperArm_{side}', f, pitch=-flop * .6, roll=s * flop)
            key(f'Forearm_{side}', f, pitch=-20)
    stash()

    for name, pose in extra_clips:
        clip(name)
        pose(key)
        stash()

    for joint in rig.pose.bones:
        joint.rotation_quaternion = Quaternion()
        joint.location = (0, 0, 0)
    scene.frame_set(1)


def export(destination):
    bpy.ops.export_scene.gltf(filepath=str(destination), export_format='GLB', export_animation_mode='NLA_TRACKS',
                              export_vertex_color='MATERIAL', export_skins=True, export_yup=True, export_apply=True,
                              export_optimize_animation_keep_anim_armature=False,
                              export_cameras=False, export_lights=False, export_frame_range=False)
