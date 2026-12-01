"""Shared eight-legged rig, profiles and clips for the cave spider and ice crawler."""
import math
import random
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


def arachnid(file, crawler=False):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.fps = 24
    verts, faces, paint, weights, uvs = [], [], [], [], []
    bones = {}


    def bone(name, head, tail, parent=None):
        bones[name] = (head, tail, parent)
        return name


    bone('Body', (-.06, 0, .44), (.26, 0, .44))
    bone('Head', (.26, 0, .44), (.44, 0, .41), 'Body')
    bone('Jaw', (.40, 0, .38), (.50, 0, .26), 'Head')
    bone('Brush', (-.06, 0, .46), (-.50, 0, .56), 'Body')


    def ring_surface(sections, axis, pigment, sides=12):
        """Each section gives centre, two radii and bone weights; pigment paints each face."""
        first = len(verts)
        for x, y, z, a, b, influence in sections:
            for k in range(sides):
                theta = math.tau * k / sides
                u, v = a * math.cos(theta), b * math.sin(theta)
                verts.append((x, y + u, z + v) if axis == 'x' else (x + u, y, z + v) if axis == 'y' else (x + u, y + v, z))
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




    def coat(i, height):
        return (0, '9a948e' if height > .2 else '86807a')


    def abdomen(i, height):
        # Chevrons down the back, the classic warning pattern.
        if height > .55 and i in (3, 5, 7):
            return (1, 'd8d0c8')
        if height > .82 and i in (2, 4, 6, 8):
            return (1, 'c8c0b8')
        return coat(i, height)


    def profile(rows, pigment=coat, y=0, sides=12):
        ring_surface([(x, y, z, width, depth, inf) for x, z, width, depth, inf in rows], 'x', pigment, sides)


    if crawler:
        # A low, tapering bed of dark chitin is visible between the overlapping plates.
        profile([(-.89,.44,.025,.025,'Brush'), (-.68,.48,.18,.09,'Brush'),
                 (-.36,.5,.25,.13,'Brush'), (-.07,.48,.16,.11,'Body')],
                (1, '617589'), sides=8)
    else:
        # The abdomen: a big egg behind, lifted a little.
        profile([
            (-.70,.56,.03,.03,'Brush'), (-.66,.57,.13,.12,'Brush'), (-.58,.57,.22,.20,'Brush'),
            (-.46,.56,.28,.25,'Brush'), (-.34,.54,.29,.26,'Brush'), (-.22,.52,.26,.23,'Brush'),
            (-.12,.49,.19,.17,{'Brush':.6,'Body':.4}), (-.06,.47,.10,.09,'Body'),
        ], abdomen)
    # The cephalothorax, low and broad, narrowing to the eyes.
    profile([
        (-.06,.45,.08,.07,'Body'), (.00,.44,.15,.11,'Body'), (.10,.44,.18,.12,'Body'),
        (.20,.44,.17,.115,'Body'), (.30,.43,.13,.10,{'Body':.4,'Head':.6}),
        (.38,.42,.09,.08,'Head'), (.43,.41,.05,.05,'Head'),
    ])


    def patch(points, triangles, colours, parent):
        first = len(verts)
        verts.extend(points)
        weights.extend([{parent:1} for _ in points])
        for tri, colour in zip(triangles, colours):
            faces.append([first+j for j in tri])
            paint.append(colour)
            uvs.append([(-points[j][0] / .66, points[j][2] / .38) for j in tri])




    if crawler:
        # Three shingled scutes. Each has a chipped rear lip, a narrow ice rim and
        # a dark bevel below it. The front plate covers the foot of the one behind.
        for x, width, ridge in [(-.63, .23, .68), (-.42, .29, .78), (-.19, .30, .86)]:
            points = []
            for dx, half, top in [(-.25, width * .68, ridge - .09),
                                  (-.21, width, ridge), (-.17, width * .99, ridge - .018),
                                  (.13, width * .61, ridge - .20)]:
                points.extend([(x+dx, -half, top-.16), (x+dx-.03, -half*.54, top-.038),
                               (x+dx+.025, half*.16, top), (x+dx, half*.68, top-.06),
                               (x+dx+.04, half, top-.17)])
            triangles, colours = [], []
            for row, colour in enumerate(['69859b', 'e1f4fd', '92adc0']):
                for col in range(4):
                    j = row*5 + col
                    triangles.extend([(j,j+6,j+1), (j,j+5,j+6)])
                    colours.extend([(0, colour)] * 2)
                triangles.extend([(row*5, row*5+4, row*5+9), (row*5, row*5+9, row*5+5)])
                colours.extend([(1, '506372')] * 2)
            triangles.extend([(0,1,2), (0,2,3), (0,3,4), (15,17,16), (15,18,17), (15,19,18)])
            colours.extend([(1, '667889')] * 6)
            patch(points, triangles, colours, 'Brush')
        for side in [-1, 1]:
            # Broad sockets narrow to short faceted points ahead of the eyes.
            ring_surface([(.24,side*.10,.44,.052,.06,'Head'), (.39,side*.14,.46,.078,.085,'Head'),
                          (.48,side*.16,.49,.055,.067,'Head'), (.68,side*.20,.56,.004,.004,'Head')],
                         'x', lambda row,h: (1,'64869f') if row == 0 else (0,'daedf6'), 5)

    for side in [-1, 1]:
        def side_patch(points, tris, colors, parent='Head'):
            winding = tris if side > 0 else [tuple(reversed(tri)) for tri in tris]
            patch([(x, y*side, z) for x,y,z in points], winding, colors, parent)

        # Eight glossy eyes in two rows: little pyramids on the brow.
        for (x, y, z, r) in [(.40,.035,.475,.02),(.37,.075,.47,.017),(.42,.02,.45,.014),(.39,.06,.452,.013)]:
            side_patch([(x-r,y-r,z),(x+r,y-r,z),(x+r,y+r,z),(x-r,y+r,z),(x,y,z+r*1.4)],
                       [(0,1,4),(1,2,4),(2,3,4),(3,0,4)], [(2,'0e0c10'),(2,'2a1c24'),(2,'0e0c10'),(2,'3a2a30')])

    # Fangs: two curved chelicerae under the face, on the jaw bone.
    for side in [-1, 1]:
        profile([(.40,.37,.035,.035,'Jaw'),(.45,.33,.03,.03,'Jaw'),(.48,.28,.02,.022,'Jaw'),(.47,.23,.008,.008,'Jaw')],
                lambda i,h: (2,'2a2020') if i < 2 else (2,'c8b89a'), y=side*.04, sides=6)

    legs = []
    # Four legs a side, splayed from front to back, each rising to a high knee and down to the foot.
    for k, (hx, spread) in enumerate([(.24, .55), (.15, .25), (.06, -.10), (-.03, -.45)]):
        for side in [-1, 1]:
            label = f'Leg{k}' + ('Near' if side < 0 else 'Far')
            hip = (hx, side*.10, .44)
            reach = .62 if k in (0, 3) else .55
            knee = (hx + spread*.35, side*(.10 + reach*.48), .70)
            foot = (hx + spread*.75, side*(.10 + reach), .0)
            a = bone(label+'0', hip, knee, 'Body')
            b = bone(label+'1', knee, foot, a)
            legs.append((k, side, (a, b)))
            rows = []
            n = 7
            for j in range(n + 1):
                t = j / n
                if t <= .45:
                    u = t / .45
                    p = [hip[i] + (knee[i]-hip[i])*u for i in range(3)]
                    w = a if u < .8 else {a:.5, b:.5}
                    r = .045 - .012*u
                else:
                    u = (t - .45) / .55
                    p = [knee[i] + (foot[i]-knee[i])*u for i in range(3)]
                    w = b
                    r = .033 - .026*u
                rows.append((p[0], p[1], p[2], r, r, w))
            if side < 0:
                rows = list(reversed(rows))
            if crawler:
                def joint_colour(i, height):
                    segment = n - 1 - i if side < 0 else i
                    return (1, '434e5b') if segment in (2, 3) else (0, '839bac')
                ring_surface(rows, 'y', joint_colour, 8)
            else:
                ring_surface(rows, 'y', lambda i,h: (0,'7d7771') if (i % 3) else (1,'8f8780'), 8)

    arm = bpy.data.armatures.new('Arachnid')
    rig = bpy.data.objects.new('IceCrawler' if crawler else 'CaveSpider',arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(head,tail,parent) in bones.items():
        joint = arm.edit_bones.new(name)
        joint.head, joint.tail = head, tail
        if parent:
            joint.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    mesh = bpy.data.meshes.new('Spider body')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    hide = bpy.data.objects.new('Pelt',mesh)
    scene.collection.objects.link(hide)
    hide.parent = rig
    def paint_fur_tile():
        # Thin overlapping two-tone strokes. Wrap around both edges so one small
        # embedded tile can follow the back, cheeks, tail and all four legs.
        rng = random.Random(61)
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
        tile = bpy.data.images.new('Bristles', width=size, height=size, alpha=False)
        tile.pixels.foreach_set([channel for value in pixels for channel in (value, value, value, 1.0)])
        # Blender keeps the generated pixels as a PNG in both the .blend and GLB.
        tile.pack()
        return tile


    tile = None if crawler else paint_fur_tile()
    for name in ['Coat','Pattern','Markings']:
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = .48 if crawler else .91
        colour = material.node_tree.nodes.new('ShaderNodeVertexColor')
        colour.layer_name = 'Pelt'
        pigment = colour.outputs['Color']
        if tile and name != 'Markings':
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
    modifier = hide.modifiers.new('Arachnid skeleton','ARMATURE')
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

    def leg_key(f, k, side, swing=0, lift=0, bend=0):
        a, b = next(j for kk, s, j in legs if kk == k and s == side)
        # Swing forward or back about the vertical, lift by rolling about the long axis.
        key(a, f, roll=side*lift, yaw=-side*swing)
        key(b, f, roll=side*bend)


    clip('Idle')
    for f,wave in [(1,0),(13,1),(25,0),(37,-1),(49,0)]:
        key('Body',f,lift=.01*wave)
        key('Brush',f,2*wave)
        key('Jaw',f,8*max(0,wave))
        for k in range(4):
            for side in [-1,1]:
                leg_key(f,k,side,swing=2*wave*(1 if k%2 else -1))
    stash()

    clip('Stride')
    # Alternating tetrapod: legs 0 and 2 of one side step with 1 and 3 of the other.
    for n in range(13):
        phase = math.tau*n/12
        f = n+1
        key('Body',f,lift=.015*math.cos(phase*2),roll=2*math.sin(phase))
        key('Brush',f,3*math.sin(phase),yaw=3*math.cos(phase))
        for k in range(4):
            for side in [-1,1]:
                group = (k % 2 == 0) == (side < 0)
                t = phase + (0 if group else math.pi)
                leg_key(f,k,side,swing=16*math.sin(t),lift=14*max(0,math.cos(t)))
    stash()

    clip('Bite')
    for f,rear,fang,dx in [(1,0,0,0),(4,22,-15,-.05),(7,8,40,.12),(10,4,10,.08),(14,0,0,0)]:
        key('Body',f,-rear*.4,forward=dx,lift=rear*.002)
        key('Jaw',f,fang)
        for side in [-1,1]:
            leg_key(f,0,side,lift=rear*1.6,swing=rear*.4)
            leg_key(f,1,side,lift=rear*.6)
    stash()

    clip('Fall')
    # Dead spiders curl their legs in.
    for f,down,curl in [(1,0,0),(5,-.10,20),(10,-.28,50),(16,-.34,70)]:
        key('Body',f,lift=down,roll=8*curl/70)
        key('Brush',f,-6*curl/70)
        for k in range(4):
            for side in [-1,1]:
                leg_key(f,k,side,lift=curl*.6,bend=-curl*1.1)
    stash()

    for joint in rig.pose.bones:
        joint.rotation_quaternion = Quaternion()
        joint.location = (0,0,0)
    scene.frame_set(1)
    destination = Path(__file__).resolve().parents[2] / file
    bpy.ops.export_scene.gltf(filepath=str(destination), export_format='GLB', export_animation_mode='NLA_TRACKS',
                              export_vertex_color='MATERIAL', export_skins=True, export_yup=True,
                              export_optimize_animation_keep_anim_armature=False,
                              export_cameras=False, export_lights=False, export_frame_range=False)
