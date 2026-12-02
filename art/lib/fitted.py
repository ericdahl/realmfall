"""Build a wearable costume from measured cross-sections of an orthographic study."""
import math
from pathlib import Path

import bpy

from .costume import human_bones, project_shell
from .humanoid import Part, animate, blend, build_mesh, export, make_rig


class Costume:
    """Trace profiles on a 620 by 413 reference. Coordinates increase down and right."""

    def __init__(self, atlas_path, front, back, side, crown, sole, height):
        bpy.ops.object.select_all(action='SELECT')
        bpy.ops.object.delete(use_global=False)
        self.scene = bpy.context.scene
        self.scene.render.fps = 24
        self.front, self.back, self.side = front, back, side
        self.sole, self.unit = sole, height / (sole - crown)
        atlas = bpy.data.images.load(str(atlas_path))
        atlas.pack()
        self.atlas = atlas
        self.materials = {}
        self.parts = []
        self.rig = make_rig(self.scene, human_bones())

    def material(self, name, roughness, dyed=False, metalness=0):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Metallic'].default_value = metalness
        if dyed:
            tex = mat.node_tree.nodes.new('ShaderNodeVertexColor')
            tex.layer_name = 'Paint'
        else:
            tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = self.atlas
        mat.node_tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])
        self.materials[name] = mat
        return name

    def part(self, name, bone=None):
        obj = Part(name, subdivision=0)
        self.parts.append((obj,bone))
        return obj

    def shell(self, obj, rows, material, fit, *, profile=False, segments=28):
        # project_shell uses a common 1200 x 800 coordinate system for all atlases.
        horizontal, vertical = 1200/620, 800/413
        sections = [(y*vertical,l*horizontal,r*horizontal,n*horizontal,f*horizontal)
                    for y,l,r,n,f in rows]

        def pose(y, fx, sx, across):
            y, fx, sx = y/vertical, fx/horizontal, sx/horizontal
            x = (sx-self.side)*self.unit
            lateral = (fx-self.front)*self.unit
            z = (self.sole-y)*self.unit
            return fit(x, lateral, z, across)

        project_shell(obj, sections, pose, material, front=self.front*horizontal,
                      back=self.back*horizontal, side_uv=profile, count=segments)

    def head(self, obj, rows, material, nose_z):
        def face(x, lateral, z, across):
            if x > 0:
                nose = math.exp(-(lateral/.020)**2 - ((z-nose_z)/.030)**2)
                sockets = math.exp(-((abs(lateral)-.032)/.017)**2 - ((z-nose_z-.030)/.020)**2)
                x += .020*nose - .008*sockets
            return (x,lateral,z), 'Head'
        self.shell(obj, rows, material, face, profile=True, segments=40)

    def tunic(self, obj, rows, material):
        def core(x, lateral, z, across):
            if z > 1.17:
                joint = blend('Spine','Chest',clamp((z-1.17)/.18))
            elif z > .94:
                joint = blend('Hips','Spine',clamp((z-.94)/.23))
            else:
                skirt = clamp((.94-z)/.32)*.85
                left = (1+across)/2
                joint = {'Hips':1-skirt,'Thigh_R':skirt*(1-left),'Thigh_L':skirt*left}
            return (x,lateral,z), joint
        self.shell(obj, rows, material, core, segments=36)

    def limbs(self, obj, rows, material, *, legs=False, paired_rows=None, shoulder_inset=0):
        for suffix, sign in [('R',-1),('L',1)]:
            sections = rows
            if sign > 0:
                sections = paired_rows or [(y,2*self.front-r,2*self.front-l,n,f) for y,l,r,n,f in rows]

            def fit(x, lateral, z, across):
                # Move each A-pose section into the shared bind stance without
                # stretching its circumference or changing its atlas coordinates.
                y = self.sole-z/self.unit
                row = min(sections, key=lambda r: abs(r[0]-y))
                centre = ((row[1]+row[2])/2-self.front)*self.unit
                side_centre = ((row[3]+row[4])/2-self.side)*self.unit
                if legs:
                    offset = .097 + .010*clamp((.9-z)/.6)
                    forward = .038*clamp((.15-z)/.12)
                    a,b,c = (f'{j}_{suffix}' for j in ('Thigh','Shin','Foot'))
                    weights = blend(b,c,clamp((.16-z)/.10)) if z < .30 else blend(a,b,clamp((.60-z)/.17))
                else:
                    reach = clamp((1.46-z)/.52)
                    offset = .209 + .067*reach - shoulder_inset*clamp((z-1.30)/.17)
                    forward = .033*reach
                    a,b,c = (f'{j}_{suffix}' for j in ('UpperArm','Forearm','Hand'))
                    weights = blend(b,c,clamp((1.01-z)/.10)) if z < 1.08 else blend(a,b,clamp((1.28-z)/.14))
                    if shoulder_inset and z > 1.43:
                        chest = .70*clamp((z-1.43)/.08)
                        weights = blend(a,'Chest',chest)
                return (x-side_centre+forward, lateral-centre+sign*offset, z), weights

            self.shell(obj, sections, material, fit, segments=24)

    def save(self, path, extra_clips=()):
        for part,bone in self.parts:
            build_mesh(self.scene,self.rig,self.materials,part,bone)
        animate(self.scene,self.rig,extra_clips)
        export(Path(path))


def clamp(x):
    return max(0,min(1,x))
