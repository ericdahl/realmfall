"""Valmora’s Minstrel. Profiles measured on the 620 by 413 costume study."""
import sys
from pathlib import Path

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from lib.fitted import Costume
from lib.arms import forged_blade

figure = Costume(ART/'textures/minstrel.jpg', front=124, back=336, side=501,
                 crown=3, sole=408, height=1.84)
fabric = figure.material('Quilted doublet and capelet', .92)
face = figure.material('Velvet cap and face', .82)
leather = figure.material('Slashed sleeves, hose and boots', .83)

head = figure.part('FeatheredCap', 'Head')
# Keep the front projection inside the hairline. The profile supplies the ears.
figure.head(head, [
    (4,115,132,492,513),(8,108,137,484,521),(12,102,145,478,522),
    (20,97,146,473,524),(24,96,146,471,524),(27,98,145,470,524),
    (30,102,144,470,523),(33,105,142,471,523),(36,106,141,473,523),
    (39,106,141,475,524),(42,106,141,476,523),(46,107,140,477,523),
    (49,108,139,478,524),(52,110,137,479,523),(54,111,136,480,521),
    (56,111,136,481,517),(59,110,137,482,514),(63,106,141,482,515),
    (68,97,151,479,515),
], face, nose_z=1.683)

# Both sides share one profile painting, but the front lights one
# more strongly. Multiply the texture by the existing per-corner Paint
# layer so each profile can fade to the matching shade at the join.
tree = figure.materials[face].node_tree
paint = tree.nodes.new('ShaderNodeVertexColor')
paint.layer_name = 'Paint'
mix = tree.nodes.new('ShaderNodeMix')
mix.data_type = 'RGBA'
mix.blend_type = 'MULTIPLY'
mix.inputs[0].default_value = 1
tree.links.new(tree.nodes['Image Texture'].outputs['Color'], mix.inputs[6])
tree.links.new(paint.outputs['Color'], mix.inputs[7])
tree.links.new(mix.outputs[2], tree.nodes['Principled BSDF'].inputs['Base Color'])

# For each face row, pick (profile x, y, shade) on either side of the
# nose. Follow the sideburn around the temple, then the edge of the jaw.
cheeks = {
    30: ((510.5, 29,   'd4cbd0'), (511,   28,   'ffffff')),
    33: ((511.6, 32,   'ddc6bf'), (511.8, 32.5, 'fff0ea')),
    36: ((513.2, 35.5, 'e0d3c6'), (513.5, 35,   'fff7f5')),
    39: ((516,   38.5, 'c0b7ae'), (516,   38,   'e2e8e9')),
    42: ((514,   43,   'bdb0a3'), (516,   41,   'e9e8e7')),
    46: ((512.7, 47.3, 'd9d0d1'), (514,   46,   'fbfbf8')),
    49: ((513.4, 48.7, 'edebe8'), (513.5, 48.2, 'ede8e8')),
    52: ((514.5, 51,   'f5f8f8'), (514.2, 49.8, 'ffffff')),
    54: ((513.5, 54.5, 'e6e5df'), (510,   54.8, 'ffffff')),
    56: ((513,   55.5, 'f6e8f6'), (509,   57,   'ffffff')),
}
# The atlas has front, back and profile in successive thirds. Adjust only
# profile corners that share a vertex with the front, keeping the eyes,
# mouth and all mesh positions untouched.
front_vertices = {i for indices, _, _, uv in head.faces if uv[0][0] < 1/3 for i in indices}
for j, (corners, material, colour, uv) in enumerate(head.faces):
    if uv[0][0] < 2/3:
        continue
    colours = [colour] * len(corners)
    for i, vertex in enumerate(corners):
        row = round((1-uv[i][1])*413)
        if vertex in front_vertices and row in cheeks:
            lateral = head.verts[vertex][1]
            x, y, colours[i] = cheeks[row][1 if lateral > 0 else 0]
            uv[i] = (x/620, 1-y/413)
    head.faces[j] = corners, material, colours, uv

coat = figure.part('RiverDoublet')
figure.tunic(coat, [
    (58,108,139,483,513),(64,102,143,482,515),(68,93,152,479,515),
    (74,81,167,476,515),(80,78,170,473,519),(96,77,171,469,532),
    (104,76,172,468,535),(107,85,163,474,532),(120,86,162,474,534),
    (136,89,156,478,534),(152,91,154,483,533),(157,90,155,482,535),
    (166,90,155,481,534),(176,87,160,476,534),(192,82,165,470,537),
    (203,79,169,468,539),(208,84,164,474,540),(213,93,155,476,528),
], fabric)

arms = figure.part('PartiColouredSleeves')
figure.limbs(arms, [
    (74,80,91,491,510),(80,71,88,486,511),(96,63,86,481,514),
    (104,60,86,478,515),(108,64,85,480,512),(128,54,85,480,514),
    (136,55,82,483,512),(144,50,75,485,512),(160,45,69,488,514),
    (176,41,61,493,516),(182,42,58,498,517),(196,40,55,504,519),
    (200,41,56,505,522),(208,40,59,506,526),(216,41,58,507,527),
    (219,46,54,510,524),
], leather, shoulder_inset=.056, paired_rows=[
    (74,157,168,491,510),(80,160,175,486,511),(96,162,184,481,514),
    (104,162,186,478,515),(108,163,182,480,512),(128,160,191,480,514),
    (136,163,191,483,512),(144,168,196,485,512),(160,174,200,488,514),
    (176,183,202,493,516),(182,187,202,498,517),(196,189,204,504,519),
    (200,188,203,505,522),(208,185,204,506,526),(216,186,202,507,527),
    (219,191,199,510,524),
])

legs = figure.part('HoseAndLowBoots')
figure.limbs(legs, [
    (201,84,122,478,528),(216,82,122,477,529),(232,81,121,478,525),
    (248,81,115,477,520),(264,83,111,479,515),(280,81,107,477,512),
    (296,76,102,473,504),(312,74,102,470,503),(328,74,97,473,501),
    (347,74,93,475,499),(350,71,95,476,503),(366,70,94,471,504),
    (369,73,91,475,502),(382,70,90,475,515),(392,67,91,474,536),
    (400,62,91,474,538),(407,63,85,475,534),
], leather, legs=True)

forged_blade(figure, 'leaf', length=.80, width=.045, grip='583728')
figure.save(ART.parent / 'src/assets/minstrel.glb')
