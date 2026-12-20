"""Original Realmfall moss bear. Build with Blender 4.3.2 (see the README).

Coordinates are metres, nose toward +X and Z up, built the same way as the wolf:
rings in profile that share vertices across joints, so the hide flexes as one
surface. A bear walks on its soles, carries a hump over the shoulders and keeps
its head low. Moss grows over the hump and back; its colour is tinted in game.
"""
import math
import random
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.fps = 24
verts, faces, paint, weights, uvs = [], [], [], [], []
bones = {}


def bone(name, head, tail, parent=None):
    bones[name] = (head, tail, parent)
    return name


bone('Body', (-.62, 0, .80), (.10, 0, .90))
bone('Chest', (.10, 0, .90), (.52, 0, .96), 'Body')
bone('Neck', (.52, 0, .96), (.80, 0, .92), 'Chest')
bone('Head', (.80, 0, .92), (1.20, 0, .84), 'Neck')
bone('Jaw', (.96, 0, .80), (1.24, 0, .76), 'Head')
bone('Brush', (-.74, 0, .84), (-.86, 0, .76), 'Body')
bone('TailTip', (-.86, 0, .76), (-.92, 0, .70), 'Brush')


def ring_surface(sections, axis, pigment, sides=12, angles=None):
    """Each section gives centre, two radii and bone weights; pigment paints each face."""
    first = len(verts)
    for i, (x, y, z, a, b, influence) in enumerate(sections):
        for k in range(sides):
            theta = angles(i, k) if angles else math.tau * k / sides
            u, v = a * math.cos(theta), b * math.sin(theta)
            verts.append((x, y + u, z + v) if axis == 'x' else (x + u, y + v, z))
            weights.append({influence: 1} if isinstance(influence, str) else influence)
    # Follow the profile from root to tip so the painted hairs lie along the limb.
    length = [0.0]
    for a, b in zip(sections, sections[1:]):
        length.append(length[-1] + math.dist(a[:3], b[:3]))
    mean_radius = sum(a+b for _,_,_,a,b,_ in sections) / (2*len(sections))
    wraps = max(1, round(math.tau * mean_radius / .38))

    def face(indices, i, k):
        faces.append([first + n for n in indices])
        uv = []
        for n in indices:
            row, column = divmod(n, sides)
            # The closing face uses the next winding of the tile at the seam.
            if k == sides - 1 and column == 0:
                column = sides
            # Keep fur strokes straight where the moss boundary bends the rings.
            v = angles(row, column) / math.tau if angles else column / sides
            uv.append((-length[row] / .66, wraps * v))
        uvs.append(uv)
        paint.append(pigment(i, math.sin(math.tau * (k + .5) / sides)) if callable(pigment) else pigment)
    face(list(reversed(range(sides))), 0, 0)
    for i in range(len(sections) - 1):
        for k in range(sides):
            n = (k + 1) % sides
            face([i*sides+k, i*sides+n, (i+1)*sides+n, (i+1)*sides+k], i, k)
    end = (len(sections)-1)*sides
    face([end+k for k in range(sides)], len(sections)-1, 0)



# Material 0 is the coat (tinted with the bear's colour), 1 the moss (tinted with
# its second colour) and 2 keeps eyes, nose, claws and lips their own colours.
def coat(i, height):
    if height < -.55:
        return (0, '8a7a68' if i % 2 else '7d6d5c')
    return (0, 'a39380' if height > .2 else '958572')


def profile(rows, pigment=coat, y=0, sides=12):
    ring_surface([(x, y, z, width, depth, inf) for x, z, width, depth, inf in rows], 'x', pigment, sides)


def mossy_back(rows):
    """Add short spans along the back so the moss can trail down in uneven lobes."""
    rng = random.Random(464)
    sections = []
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        steps = max(1, round((b[0] - a[0]) / .075)) if 1 <= i <= 8 else 1
        for j in range(steps):
            if j == 0:
                sections.append(a)
                continue
            t = j / steps
            left, right = [{w: 1} if isinstance(w, str) else w for w in (a[4], b[4])]
            blend = {bone: (1-t)*left.get(bone, 0) + t*right.get(bone, 0)
                     for bone in bones if bone in left or bone in right}
            sections.append((*Vector(a[:4]).lerp(Vector(b[:4]), t), blend))
    sections.append(rows[-1])

    # Vary the ring angles to keep the moss edge free of square steps.
    # Each flank gets an independent margin, narrowing at the rump and the nape.
    margins = []
    for x, *_ in sections:
        taper = max(0, -x - .52, x - .46) * 2.6
        margins.append([min(78, rng.uniform(14, 46) + 60*taper) for _ in range(2)])

    def angle(i, k):
        if 0 < k < 6 and -.8 < sections[i][0] <= .78:
            flank = 0 if k < 3 else 1
            edge = .16*margins[i-1][flank] + .68*margins[i][flank] + .16*margins[i+1][flank]
            degrees = (0, edge, (90+edge)/2, 90)[min(k, 6-k)]
            return math.radians(degrees if k <= 3 else 180-degrees)
        return math.tau * k / 12

    def pigment(i, height):
        # Nominal face centres select the four spans between the two margins.
        if -.8 < sections[i][0] < .78 and height > .38:
            return (1, rng.choice(('c2d198', 'aabc80', 'acbd88')))
        return coat(i, height)

    ring_surface([(x, 0, z, w, d, inf) for x, z, w, d, inf in sections],
                 'x', pigment, angles=angle)


# Rump, back, the hump over the shoulders, a short thick neck and a low, broad head.
mossy_back([
    (-.90,.80,.06,.08,'Body'), (-.84,.82,.24,.26,'Body'),
    (-.68,.83,.36,.38,'Body'), (-.44,.86,.38,.40,'Body'),
    (-.18,.88,.37,.40,{'Body':.75,'Chest':.25}),
    (.08,.92,.38,.43,{'Body':.3,'Chest':.7}), (.30,.97,.37,.46,'Chest'),
    (.48,.96,.33,.41,{'Chest':.6,'Neck':.4}), (.64,.93,.27,.32,'Neck'),
    (.78,.92,.24,.26,{'Neck':.6,'Head':.4}), (.90,.92,.225,.22,'Head'),
    (1.00,.90,.20,.19,'Head'), (1.10,.86,.14,.13,'Head'),
    (1.20,.83,.10,.09,'Head'), (1.27,.82,.075,.065,'Head'),
])


moss_rng = random.Random(465)
roots = set()


def tuft(x, y, z, radius, height, bone, tilt=0, slope=0):
    """A low cushion of moss, sunk into the hide with a ragged, swept crown."""
    first = len(verts)
    centre = Vector((x, y, z))
    along = Vector((1, 0, slope))
    across = Vector((0, math.cos(tilt), -math.sin(tilt)))
    normal = along.cross(across).normalized()
    sides = 8
    for k in range(sides):
        angle = math.tau * k / sides
        rim = math.cos(angle)*along + .73*math.sin(angle)*across
        roots.add(len(verts))
        verts.append(centre + radius*rim - .05*normal)
        crown = radius * (moss_rng.uniform(.32, .65)*rim - .14*along)
        verts.append(centre + crown + height*moss_rng.uniform(.32, .80)*normal)
    verts.append(centre - .23*radius*along + height*normal)
    weights.extend([{bone: 1}] * (2*sides + 1))
    tips = ('ccda9d', 'b6c789', 'aaba7d') if abs(tilt) < 1 else ('98ac70', '91a061', '7c915c')
    for k in range(sides):
        a, b = first + 2*k, first + 2*((k+1) % sides)
        for face, colour in [([a, b, b+1, a+1], '98ac70'),
                             ([a+1, b+1, first+2*sides], moss_rng.choice(tips))]:
            faces.append(face)
            paint.append((1, colour))
            uvs.append([(-verts[v][0]/.66, (verts[v]-centre).dot(across)/.38) for v in face])


# Low clumps along the ridge, spreading over the two sloping shoulders.
tuft(-.55, .02, 1.224, .131, .042, 'Body', slope=.2)
tuft(-.38, -.09, 1.244, .115, .036, 'Body', -.25)
tuft(-.24, .08, 1.26, .115, .049, 'Body', .22)
tuft(.06, -.03, 1.337, .162, .051, 'Chest', slope=.3)
tuft(.26, .065, 1.398, .136, .078, 'Chest', .2, .035)
tuft(.34, -.11, 1.391, .118, .058, 'Chest', -.37, -.18)
tuft(.43, .18, 1.32, .115, .055, 'Chest', .59, -.26)
tuft(.52, -.02, 1.322, .112, .043, 'Neck', slope=-.7)
# Smaller outliers on both flanks and between the ears.
tuft(-.29, -.342, 1.018, .125, .03, 'Body', -1.2)
tuft(.21, .344, 1.11, .136, .032, 'Chest', 1.15)
tuft(.89, -.02, 1.14, .074, .037, 'Head', -.1, -.32)


# Nose leather and the lower jaw.
profile([(1.22,.835,.085,.066,'Head'),(1.285,.84,.07,.055,'Head'),
         (1.31,.84,.04,.034,'Head')], (2,'231f1e'), sides=10)
profile([(.95,.78,.13,.06,'Jaw'),(1.08,.765,.105,.055,'Jaw'),
         (1.19,.775,.075,.037,'Jaw'),(1.26,.79,.04,.022,'Jaw')],
        lambda i,h: (2,'3b3132') if h > .28 else (0,'7d6d5c'), sides=10)
# A short tail.
profile([(-.95,.70,.02,.02,'TailTip'),(-.91,.74,.06,.06,'TailTip'),
         (-.85,.78,.07,.075,'Brush'),(-.80,.81,.05,.05,'Brush')], coat, sides=8)


def patch(points, triangles, colours, parent):
    first = len(verts)
    verts.extend(points)
    weights.extend([{parent:1} for _ in points])
    for tri, colour in zip(triangles, colours):
        faces.append([first+j for j in tri])
        paint.append(colour)
        uvs.append([(-points[j][0] / .66, points[j][2] / .38) for j in tri])



for side in [-1, 1]:
    def side_patch(points, tris, colors, parent='Head'):
        winding = tris if side > 0 else [tuple(reversed(tri)) for tri in tris]
        patch([(x, y*side, z) for x,y,z in points], winding, colors, parent)

    # Round ears: a short fan of triangles cupped forward, darker inside.
    cx, cy, cz, r = .86, .15, 1.12, .075
    rim = [(cx - .02 + r*.35*math.cos(a), cy + .03*math.sin(a) + r*.25, cz + r*math.sin(a))
           for a in [math.pi*k/6 for k in range(7)]]
    base = (cx, cy - .01, cz - .02)
    pts = [base] + rim
    side_patch(pts, [(0, k, k+1) for k in range(1, 7)] + [(0, k+1, k) for k in range(1, 7)],
               [(0,'857563')]*6 + [(2,'4a3c33')]*6)
    # Small dark eyes set forward on the face.
    side_patch([(1.02,.155,.95),(1.07,.14,.955),(1.06,.145,.92),(1.025,.152,.925)],
               [(0,1,2),(0,2,3)], [(2,'1b1715'),(2,'2a211c')])

legs = []
for front in [True, False]:
    for side in [-1, 1]:
        y = side * (.24 if front else .23)
        # Forelegs come down nearly straight under the hump; hind legs angle back to a flat sole.
        chain = ([(.36,.96),(.32,.50),(.34,.14),(.40,.05)] if front else
                 [(-.58,.92),(-.50,.50),(-.62,.16),(-.55,.05)])
        label = ('Fore' if front else 'Hind') + ('Near' if side < 0 else 'Far')
        parent = 'Chest' if front else 'Body'
        joints = []
        for i,(x,z) in enumerate(chain):
            tx,tz = chain[i+1] if i<3 else (x+.16,.04)
            parent = bone(label+str(i), (x,y,z), (tx,y,tz), parent)
            joints.append(parent)
        legs.append((front,side,joints))
        a,b,c,d = joints
        rows = ([(.37,1.02,.20,.15,a),(.35,.78,.18,.14,a),(.32,.50,.13,.115,{a:.5,b:.5}),
                 (.33,.32,.115,.105,b),(.34,.15,.11,.10,{b:.5,c:.5}),(.37,.09,.11,.10,c),
                 (.42,.05,.12,.10,d)] if front else
                [(-.58,1.00,.22,.17,a),(-.55,.76,.21,.16,a),(-.50,.50,.15,.13,{a:.5,b:.5}),
                 (-.56,.34,.12,.11,b),(-.62,.16,.11,.10,{b:.5,c:.5}),
                 (-.60,.09,.11,.10,c),(-.55,.05,.12,.10,{c:.5,d:.5})])
        ring_surface([(x,y,z,rx,ry,inf) for x,z,rx,ry,inf in reversed(rows)],'z',
                      lambda i,h: (0,'7d6d5c') if i < 3 else (0,'928270'),10)
        x,z = chain[-1]
        # A broad flat paw with five pale claws.
        profile([(x-.10,.045,.10,.045,d),(x,.05,.12,.05,d),
                 (x+.10,.045,.11,.04,d),(x+.16,.035,.08,.025,d)],(0,'6f604f'),y,10)
        for toe in [-2,-1,0,1,2]:
            profile([(x+.15,.035,.016,.016,d),(x+.20,.025,.012,.01,d),
                     (x+.22,.012,.005,.005,d)],(2,'d8cdb4'),y+toe*.038,6)

arm = bpy.data.armatures.new('Ursine')
rig = bpy.data.objects.new('MossBear',arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name,(head,tail,parent) in bones.items():
    joint = arm.edit_bones.new(name)
    joint.head, joint.tail = head, tail
    if parent:
        joint.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

mesh = bpy.data.meshes.new('Bear hide')
mesh.from_pydata(verts, [], faces)
mesh.update()
hide = bpy.data.objects.new('Pelt',mesh)
scene.collection.objects.link(hide)
hide.parent = rig
def paint_fur_tile():
    # Thin overlapping two-tone strokes. Wrap around both edges so one small
    # embedded tile can follow the back, cheeks, tail and all four legs.
    rng = random.Random(53)
    size = 128
    pixels = [rng.uniform(.925, .945) for _ in range(size * size)]
    for _ in range(840):
        x, y = rng.randrange(size), rng.randrange(size)
        length = rng.randrange(8, 32)
        slope, arch = rng.uniform(-.20, .20), rng.uniform(-1.3, 1.3)
        shade = rng.choice((.70, .77, .84, .99, 1.0))
        for dx in range(length):
            t = dx / (length - 1)
            fade = math.sin(math.pi * t) ** .65
            centre = y + dx * slope + arch * fade
            lo = math.floor(centre)
            for iy in (lo, lo + 1):
                amount = (1 - abs(iy - centre)) * fade * .68
                idx = (iy % size) * size + (x + dx) % size
                pixels[idx] += (shade - pixels[idx]) * amount
    tile = bpy.data.images.new('Shaggy coat', width=size, height=size, alpha=False)
    tile.pixels.foreach_set([channel for value in pixels for channel in (value, value, value, 1.0)])
    # Blender keeps the generated pixels as a PNG in both the .blend and GLB.
    tile.pack()
    return tile


tile = paint_fur_tile()
for name in ['Coat','Moss','Markings']:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .91
    colour = material.node_tree.nodes.new('ShaderNodeVertexColor')
    colour.layer_name = 'Pelt'
    pigment = colour.outputs['Color']
    if name != 'Markings':
        texture = material.node_tree.nodes.new('ShaderNodeTexImage')
        texture.image = tile
        multiply = material.node_tree.nodes.new('ShaderNodeMix')
        multiply.data_type = 'RGBA'
        multiply.blend_type = 'MULTIPLY'
        multiply.inputs[0].default_value = 1
        material.node_tree.links.new(pigment, multiply.inputs[6])
        material.node_tree.links.new(texture.outputs['Color'], multiply.inputs[7])
        pigment = multiply.outputs[2]
    material.node_tree.links.new(pigment, shader.inputs['Base Color'])
    mesh.materials.append(material)
colors = mesh.color_attributes.new(name='Pelt',type='BYTE_COLOR',domain='CORNER')
mapping = mesh.uv_layers.new(name='Coat')
# Shade the bases of the tufts and the moss corners that meet the coat.
roots.update(v for face, (material, _) in zip(faces, paint) if material == 0 for v in face)
for face,(material,hex_colour),corners in zip(mesh.polygons,paint,uvs):
    face.material_index = material
    # Blend normals along the hide. The tuft and ear tips keep their edges.
    face.use_smooth = len(face.vertices) == 4
    rgb = [int(hex_colour[i:i+2],16)/255 for i in (0,2,4)]
    for index,uv in zip(face.loop_indices,corners):
        edge = material == 1 and mesh.loops[index].vertex_index in roots
        colors.data[index].color_srgb = (.49, .43, .29, 1) if edge else (*rgb,1)
        mapping.data[index].uv = uv
groups = {name:hide.vertex_groups.new(name=name) for name in bones}
for i,influence in enumerate(weights):
    for name,value in influence.items():
        groups[name].add([i],value,'REPLACE')
modifier = hide.modifiers.new('Ursine skeleton','ARMATURE')
modifier.object = rig

def key(name, frame, pitch=0, roll=0, yaw=0, lift=0, forward=0):
    joint = rig.pose.bones[name]
    basis = arm.bones[name].matrix_local.to_quaternion().inverted()
    rot = Quaternion((0,1,0),math.radians(pitch)) @ Quaternion((1,0,0),math.radians(roll)) @ Quaternion((0,0,1),math.radians(yaw))
    joint.rotation_quaternion = basis @ rot @ basis.inverted()
    joint.keyframe_insert(data_path='rotation_quaternion',frame=frame)
    if name == 'Body':
        joint.location = basis @ Vector((forward,0,lift))
        joint.keyframe_insert(data_path='location',frame=frame)

rig.animation_data_create()
def clip(name):
    rig.animation_data.action = bpy.data.actions.new(name)
    for joint in rig.pose.bones:
        joint.rotation_quaternion = Quaternion()
        joint.location = (0,0,0)

def stash():
    action = rig.animation_data.action
    track = rig.animation_data.nla_tracks.new()
    track.name = action.name
    track.strips.new(action.name,1,action)
    track.mute = True
    rig.animation_data.action = None

clip('Idle')
# Slow breathing and a swaying head that tests the air.
for f,wave in [(1,0),(17,1),(33,0),(49,-1),(65,0)]:
    key('Body',f,lift=.012*abs(wave))
    key('Chest',f,-1.2*wave)
    key('Neck',f,2.5*wave,yaw=4*wave)
    key('Head',f,-1.5*wave,yaw=5*wave)
stash()

clip('Stride')
# A rolling amble: each side's legs move close together, so the body sways.
for n in range(19):
    phase = math.tau*n/18
    f = n+1
    key('Body',f,roll=3.5*math.sin(phase),lift=-.03*math.cos(phase*2))
    key('Chest',f,roll=-2*math.sin(phase))
    key('Neck',f,-2.5*math.cos(phase*2),yaw=-3*math.sin(phase))
    for front,side,(a,b,c,d) in legs:
        t = phase + (0 if side < 0 else math.pi) + (.5 if front else 0)
        swing = math.sin(t)
        fold = max(0,-math.cos(t))
        upper = 24*swing
        lower = (26 if front else -30)*fold
        ankle = (-34 if front else 44)*fold
        key(a,f,upper)
        key(b,f,lower)
        key(c,f,ankle)
        key(d,f,-upper-lower-ankle+12*fold)
stash()

clip('Bite')
# Rear back, then a heavy forward swipe and bite.
for f,lean,head,jaw,dx,dz,paw in [(1,0,0,0,0,0,0),(4,-10,-8,10,-.06,.05,-40),(8,14,12,30,.14,-.06,35),
                                   (11,8,6,4,.10,-.04,15),(15,0,0,0,0,0,0)]:
    key('Body',f,lift=dz,forward=dx)
    key('Neck',f,lean)
    key('Head',f,head)
    key('Jaw',f,jaw)
    for front,side,(a,b,c,d) in legs:
        if front and side > 0:
            key(a,f,paw)
            key(b,f,max(0,-paw)*.8)
        else:
            key(a,f,lean*(.6 if front else -.4))
stash()

clip('Fall')
for f,tilt,down,fold in [(1,0,0,0),(7,14,-.12,18),(15,72,-.50,42),(22,86,-.58,52)]:
    key('Body',f,roll=tilt,lift=down)
    key('Neck',f,fold*.3)
    for front,side,(a,b,c,d) in legs:
        key(a,f,fold*(.6 if front else -.6))
        key(b,f,fold*(-.8 if front else .8))
stash()

for joint in rig.pose.bones:
    joint.rotation_quaternion = Quaternion()
    joint.location = (0,0,0)
scene.frame_set(1)
destination = Path(__file__).resolve().parents[1] / 'src/assets/moss-bear.glb'
bpy.ops.export_scene.gltf(filepath=str(destination), export_format='GLB', export_animation_mode='NLA_TRACKS',
                          export_vertex_color='MATERIAL', export_skins=True, export_yup=True,
                          export_optimize_animation_keep_anim_armature=False,
                          export_cameras=False, export_lights=False, export_frame_range=False)
