"""Original Realmfall wolf. Build with Blender 4.3.2 (see the README).

Coordinates are metres, nose toward +X and Z up. The rings below describe the
animal in profile. Rings share vertices so the spine, legs and tail flex as a
single surface across joints. Corner colours paint the mask and guard hairs.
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


bone('Body', (-.56, 0, .89), (.09, 0, .96))
bone('Chest', (.09, 0, .96), (.54, 0, 1.05), 'Body')
bone('Neck', (.54, 0, 1.05), (.86, 0, 1.30), 'Chest')
bone('Head', (.86, 0, 1.30), (1.32, 0, 1.28), 'Neck')
bone('Jaw', (1.02, 0, 1.19), (1.38, 0, 1.14), 'Head')
bone('Brush', (-.65, 0, .96), (-1.06, 0, .73), 'Body')
bone('TailTip', (-1.06, 0, .73), (-1.48, 0, .39), 'Brush')


def ring_surface(sections, axis, pigment, sides=12):
    """Each section gives centre, two radii and bone weights; pigment paints each face."""
    first = len(verts)
    for x, y, z, a, b, influence in sections:
        for k in range(sides):
            theta = math.tau * k / sides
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
            uv.append((-length[row] / .66, wraps * column / sides))
        uvs.append(uv)
        paint.append(pigment(i, math.sin(math.tau * (k + .5) / sides)) if callable(pigment) else pigment)
    face(list(reversed(range(sides))), 0, 0)
    for i in range(len(sections) - 1):
        for k in range(sides):
            n = (k + 1) % sides
            face([i*sides+k, i*sides+n, (i+1)*sides+n, (i+1)*sides+k], i, k)
    end = (len(sections)-1)*sides
    face([end+k for k in range(sides)], len(sections)-1, 0)


# Coat and throat are tintable in game. The third material preserves amber eyes,
# dark lips and nose leather across the four different coats.
def coat(i, height):
    if i >= 8 and height < .12:
        return (1, 'd9cdb8' if i < 12 else 'e5dbcb')
    if height < -.48:
        return (1, 'd2c9b8' if height > -.82 else 'e6decd')
    if height > .74:
        return (0, '64615e' if i < 6 else '817b73')
    return (0, 'a49c8e' if height > .15 else 'b7ad9d')


def profile(rows, pigment=coat, y=0, sides=12):
    ring_surface([(x, y, z, width, depth, inf) for x, z, width, depth, inf in rows], 'x', pigment, sides)


profile([
    (-.82,.91,.07,.10,'Body'), (-.72,.90,.22,.23,'Body'),
    (-.52,.89,.278,.323,'Body'), (-.31,.93,.235,.252,'Body'),
    (-.10,.92,.226,.248,{'Body':.75,'Chest':.25}),
    (.15,.90,.267,.32,{'Body':.3,'Chest':.7}), (.39,.90,.30,.388,'Chest'),
    (.57,.99,.283,.359,{'Chest':.6,'Neck':.4}), (.69,1.11,.251,.304,'Neck'),
    (.81,1.22,.214,.254,{'Neck':.6,'Head':.4}), (.94,1.29,.204,.211,'Head'),
    (1.06,1.30,.185,.184,'Head'), (1.16,1.275,.14,.124,'Head'),
    (1.32,1.26,.095,.085,'Head'), (1.41,1.265,.065,.056,'Head'),
])
profile([(1.34,1.277,.087,.061,'Head'),(1.414,1.283,.074,.052,'Head'),
         (1.44,1.283,.042,.036,'Head')], (2,'29272b'), sides=10)
profile([(1.01,1.17,.14,.07,'Jaw'),(1.17,1.16,.116,.063,'Jaw'),
         (1.31,1.176,.086,.041,'Jaw'),(1.39,1.197,.046,.025,'Jaw')],
        lambda i,h: (2,'3b3334') if h > .28 else (1,'c7b9a7'), sides=10)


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

    # Ears have a cupped front, dark rim, a red-grey bowl and a pale inner tuft.
    side_patch([(.970,.083,1.453),(.754,.250,1.431),(.815,.237,1.727),(.685,.157,1.486),
                (.923,.113,1.476),(.794,.220,1.468),(.822,.223,1.669)],
               [(0,1,3),(1,2,3),(2,0,3),(0,2,6),(0,6,4),(1,5,6),(1,6,2),(4,6,5),(0,4,5),(0,5,1)],
               [(0,'7d7469'),(0,'56514f'),(0,'76716b'),(0,'837d73'),(1,'d6cbb6'),
                (0,'645f5a'),(0,'545050'),(2,'987e7a'),(1,'e6d5bd'),(1,'d5c6b3')])

    # The eye socket sits on the side plane, angled forward into the muzzle.
    side_patch([(.99,.186,1.342),(1.073,.204,1.383),(1.15,.148,1.322),(1.071,.188,1.302),
                (1.036,.203,1.339),(1.09,.193,1.352),(1.124,.172,1.329),(1.077,.195,1.32),
                (1.085,.197,1.345),(1.101,.188,1.338),(1.087,.197,1.324)],
               [(0,1,2),(0,2,3),(4,5,6),(4,6,7),(8,9,10)],
               [(2,'3a3635'),(2,'453d39'),(2,'e9ac48'),(2,'bb7729'),(2,'211e20')])
    # A canine shows against the dark lip as the lower jaw swings down.
    side_patch([(1.242,.097,1.211),(1.282,.091,1.211),(1.262,.096,1.173),
                (1.261,.075,1.207)],[(0,1,2),(2,1,3),(0,2,3)],
               [(2,'e1d6ba'),(2,'c8bfa8'),(2,'ebe4cf')])
    # Three overlapping wedges give each cheek a broken, pale ruff silhouette.
    for x,y,z,size,parent in [(.99,.169,1.25,.21,'Head'),(.84,.201,1.18,.25,'Neck'),
                              (.69,.236,1.06,.22,'Neck')]:
        side_patch([(x+.06,y-.015,z+.077),(x-.06,y+.037,z+.078),
                    (x-size,y+.069,z-.096),(x-.05,y+.005,z-.046),(x-.07,y+.080,z+.006)],
                   [(0,1,4),(1,2,4),(2,3,4),(3,0,4),(0,3,2),(0,2,1)],
                   [(1,'b7aa96'),(1,'c3b6a2'),(1,'baae99'),(1,'d0c3ac'),(0,'998e80'),(0,'988d80')],parent)

# A brush tail widens in the middle and tapers to a dark tip.
profile([(-1.49,.41,.015,.02,'TailTip'),(-1.37,.46,.096,.13,'TailTip'),
         (-1.19,.56,.151,.188,'TailTip'),(-1.02,.70,.15,.173,{'TailTip':.45,'Brush':.55}),
         (-.86,.84,.125,.138,'Brush'),(-.67,.97,.083,.09,'Brush')],
        lambda i,h: (0,'4c4c4b') if i < 1 else coat(i,h), sides=10)

legs = []
for front in [True, False]:
    for side in [-1, 1]:
        y = side * (.177 if front else .172)
        chain = ([(.41,1.02),(.295,.60),(.34,.16),(.43,.064)] if front else
                 [(-.53,.99),(-.32,.62),(-.61,.335),(-.54,.091)])
        label = ('Fore' if front else 'Hind') + ('Near' if side < 0 else 'Far')
        parent = 'Chest' if front else 'Body'
        joints = []
        for i,(x,z) in enumerate(chain):
            tx,tz = chain[i+1] if i<3 else (x+.135,.047)
            parent = bone(label+str(i), (x,y,z), (tx,y,tz), parent)
            joints.append(parent)
        legs.append((front,side,joints))
        a,b,c,d = joints
        rows = ([(.42,1.075,.155,.105,a),(.387,.86,.164,.118,a),(.295,.60,.081,.072,{a:.48,b:.52}),
                 (.315,.45,.057,.052,b),(.34,.16,.053,.048,{b:.55,c:.45}),(.365,.11,.053,.047,c),
                 (.43,.065,.069,.060,d)] if front else
                [(-.53,1.09,.15,.11,a),(-.50,.86,.196,.135,a),(-.32,.62,.114,.096,{a:.5,b:.5}),
                 (-.47,.51,.083,.067,b),(-.61,.335,.056,.052,{b:.45,c:.55}),
                 (-.59,.22,.041,.037,c),(-.54,.091,.049,.045,{c:.55,d:.45})])
        ring_surface([(x,y,z,rx,ry,inf) for x,z,rx,ry,inf in reversed(rows)],'z',
                     lambda i,h: (1,'baae9e') if i < 3 else (0,'9b9184'),10)
        x,z = chain[-1]
        profile([(x-.048,.057,.042,.044,d),(x+.019,.063,.066,.056,d),
                 (x+.091,.052,.079,.043,d),(x+.148,.038,.049,.021,d)],(1,'b4a99a'),y,10)
        for toe in [-1,0,1]:
            profile([(x+.088,.044,.024,.024,d),(x+.139,.038,.024,.022,d),
                     (x+.156,.029,.015,.014,d)],(0,'92877c'),y+toe*.036,8)

arm = bpy.data.armatures.new('Canine')
rig = bpy.data.objects.new('TimberWolf',arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name,(head,tail,parent) in bones.items():
    joint = arm.edit_bones.new(name)
    joint.head, joint.tail = head, tail
    if parent:
        joint.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

mesh = bpy.data.meshes.new('Wolf hide')
mesh.from_pydata(verts, [], faces)
mesh.update()
hide = bpy.data.objects.new('Pelt',mesh)
scene.collection.objects.link(hide)
hide.parent = rig
def paint_fur_tile():
    # Thin overlapping two-tone strokes. Wrap around both edges so one small
    # embedded tile can follow the back, cheeks, tail and all four legs.
    rng = random.Random(47)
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
    tile = bpy.data.images.new('Guard hairs', width=size, height=size, alpha=False)
    tile.pixels.foreach_set([channel for value in pixels for channel in (value, value, value, 1.0)])
    # Blender keeps the generated pixels as a PNG in both the .blend and GLB.
    tile.pack()
    return tile


tile = paint_fur_tile()
for name in ['GuardHair','Underfur','Markings']:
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
for face,(material,hex_colour),corners in zip(mesh.polygons,paint,uvs):
    face.material_index = material
    # Blend normals along the hide. The triangular ruff and ear tips keep their edges.
    face.use_smooth = len(face.vertices) == 4
    rgb = [int(hex_colour[i:i+2],16)/255 for i in (0,2,4)]
    for index,uv in zip(face.loop_indices,corners):
        colors.data[index].color_srgb = (*rgb,1)
        mapping.data[index].uv = uv
groups = {name:hide.vertex_groups.new(name=name) for name in bones}
for i,influence in enumerate(weights):
    for name,value in influence.items():
        groups[name].add([i],value,'REPLACE')
modifier = hide.modifiers.new('Canine skeleton','ARMATURE')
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
for f,wave in [(1,0),(13,1),(25,0),(37,-1),(49,0)]:
    key('Chest',f,-1.8*wave)
    key('Neck',f,1.1*wave)
    key('Head',f,-.6*wave,yaw=2.5*wave)
    key('Brush',f,2*wave,yaw=4*wave)
    key('TailTip',f,3*wave,yaw=6*wave)
stash()

clip('Stride')
for n in range(17):
    phase = math.tau*n/16
    f = n+1
    key('Body',f,1.8*math.cos(phase*2),lift=-.025*math.cos(phase*2))
    key('Neck',f,-3*math.cos(phase*2))
    key('Brush',f,5*math.sin(phase*2))
    for front,side,(a,b,c,d) in legs:
        # Diagonal pairs trot together. The elbow and hock fold on the return.
        t = phase + (math.pi if front == (side<0) else 0)
        swing = math.sin(t)
        fold = max(0,-math.cos(t))
        upper = 29*swing
        lower = (31 if front else -36)*fold
        ankle = (-44 if front else 62)*fold
        key(a,f,upper)
        key(b,f,lower)
        key(c,f,ankle)
        key(d,f,-upper-lower-ankle+10*fold)
stash()

clip('Bite')
for f,lean,head,jaw,dx,dz in [(1,0,0,0,0,0),(3,-8,-12,19,-.045,-.035),(6,12,10,25,.10,-.07),
                               (8,8,6,1,.09,-.055),(13,0,0,0,0,0)]:
    key('Body',f,lift=dz,forward=dx)
    key('Neck',f,lean)
    key('Head',f,head)
    key('Jaw',f,jaw)
    for front,side,(a,b,c,d) in legs:
        key(a,f,lean*(.7 if front else -.5))
stash()

clip('Howl')
# Plant the feet, draw breath, then stretch the throat upward and part the jaws.
for f,neck,head,jaw in [(1,0,0,0),(9,5,3,2),(20,-27,-20,18),
                       (35,-33,-24,23),(50,-31,-22,19),(73,-33,-23,21)]:
    key('Neck',f,neck)
    key('Head',f,head)
    key('Jaw',f,jaw)
stash()

clip('Fall')
for f,tilt,down,fold in [(1,0,0,0),(6,16,-.16,20),(13,68,-.57,45),(19,83,-.66,55)]:
    key('Body',f,roll=tilt,lift=down)
    key('Neck',f,fold*.25)
    key('Brush',f,-fold*.3)
    for front,side,(a,b,c,d) in legs:
        key(a,f,fold*(.65 if front else -.65))
        key(b,f,fold*(-.85 if front else .85))
stash()

for joint in rig.pose.bones:
    joint.rotation_quaternion = Quaternion()
    joint.location = (0,0,0)
scene.frame_set(1)
destination = Path(__file__).resolve().parents[1] / 'src/assets/timber-wolf.glb'
bpy.ops.export_scene.gltf(filepath=str(destination), export_format='GLB', export_animation_mode='NLA_TRACKS',
                          export_vertex_color='MATERIAL', export_skins=True, export_yup=True,
                          export_optimize_animation_keep_anim_armature=False,
                          export_cameras=False, export_lights=False, export_frame_range=False)
