"""Hroth’s Seer. Profile rows are measured on the 620 by 413 costume study."""
import math
import sys
from pathlib import Path

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from lib.fitted import Costume, clamp
from lib.humanoid import blend
from lib.arms import antler_crook, plank_shield

figure = Costume(ART/'textures/seer.jpg', front=123, back=331, side=515,
                 crown=4, sole=410, height=1.82)
fabric = figure.material('AugursMantle cloth and fittings', .92)
face = figure.material('WovenHeadwrap and face', .82)
leather = figure.material('Sleeves, boots and gloves', .83)
head = figure.part('WovenHeadwrap', 'Head')
figure.head(head, [
    (6,111,136,501,524),(9,107,139,495,530),(13,103,143,490,535),
    (18,100,147,487,537),(23,99,148,485,539),(28,98,150,484,540),
    (33,99,151,482,545),(37,99,149,481,542),(41,101,148,484,542),
    (46,102,147,481,542),(51,101,148,479,543),(67,97,152,474,527),
    (71,85,163,474,530),(77,78,169,474,534),
], face, nose_z=1.663)

coat = figure.part('AugursMantle')
figure.tunic(coat, [
    (70,100,146,474,529),(74,99,147,474,531),(85,87,159,474,541),
    (93,88,158,472,547),(94,88,158,472,548),(105,90,156,470,555),
    (116,90,156,468,558),(131,92,153,468,559),(145,91,155,466,560),
    (153,87,157,478,560),(160,84,159,477,561),(166,83,160,476,562),
    (178,78,164,473,564),(188,76,166,476,565),(199,74,170,475,567),
    (215,71,172,477,569),(231,67,178,474,571),(247,65,181,473,572),
    (263,62,184,469,574),(279,59,188,469,575),(295,55,190,467,577),
    (311,50,193,465,578),(327,47,195,463,580),(343,48,193,465,570),
    (347,47,193,465,570),(359,58,185,475,569),(365,66,176,487,519),
], fabric)
# The wool falls in six lapped panels over a continuous charcoal lining.
# The opening at the throat leaves the braids and gown visible from the front.
weave = figure.material('Mantle tablet weaving', .96, dyed=True)
panel_count = 6
opening = math.radians(32)
span = (math.tau - 2 * opening) / panel_count
# Neckline, shoulder, two edges of the pale band, and free hem.
profile = [
    (1.515, .143, .155), (1.465, .185, .218), (1.423, .205, .244),
    (1.385, .218, .256), (1.367, .224, .263), (1.275, .238, .277),
]


def mantle_strip(start, end, segments, panel=None):
    lining = panel is None
    rows = []
    shape = [profile[0], profile[1], profile[-1]] if lining else profile
    for row, (z, depth, width) in enumerate(shape):
        vertices = []
        for col in range(segments + 1):
            u = col / segments
            angle = start + (end - start) * u
            across = math.sin(angle)
            # Curl the exposed edge out over its neighbour.
            fold = 0 if lining else .006 + .012 * (1 - u)**3
            drop = 0
            if row == len(shape) - 1:
                drop = .014 if lining else (.044 if panel in (1, 3, 4) else -.012)
            x = (depth + fold) * math.cos(angle)
            y = (width + fold) * across
            arm = clamp((abs(y) - .105) / .15) * clamp((1.51 - z) / .15)
            weights = blend('Chest', 'UpperArm_L' if y > 0 else 'UpperArm_R', arm)
            vertices.append(coat.add_vert((x, y, z - drop), weights))
        rows.append(vertices)

    for row, (upper, lower) in enumerate(zip(rows, rows[1:])):
        for col in range(segments):
            quad = [upper[col], lower[col], lower[col+1], upper[col+1]]
            if lining:
                coat.face(quad, weave, '393037')
            elif row in (2, 3) or (panel == 3 and row == 4 and col in (1, 2)):
                # Oat-coloured tablet band with a russet selvedge. A single
                # stripe turns down the back-left panel to its longer hem.
                colour = '90584c' if row == 3 and not (panel == 3 and col in (1, 2)) else 'dbc9a1'
                coat.face(quad, weave, colour)
            else:
                # Sample the plain wool on the back shoulder of the costume study.
                uv = [((.451 + .021*c/segments), .822 - .066*r/(len(rows)-1))
                      for c, r in ((col,row),(col,row+1),(col+1,row+1),(col+1,row))]
                coat.face(quad, fabric, uv=uv)


mantle_strip(opening, math.tau - opening, panel_count * 5)
for panel in range(panel_count):
    start = opening + panel * span
    mantle_strip(start, start + span + (.025 if panel < panel_count-1 else 0), 6, panel)

arms = figure.part('SleevesAndGloves')
figure.limbs(arms, [
    (82,75,87,494,518),(87,72,85,496,520),(93,68,84,496,523),
    (94,67,83,496,524),(106,60,82,496,529),(116,53,75,497,529),
    (132,47,66,499,528),(141,45,63,498,524),(149,40,57,505,530),
    (172,35,50,507,529),(183,30,44,512,531),(189,29,45,511,530),
    (192,27,43,512,530),(197,24,43,512,530),(205,22,41,512,530),
    (210,24,41,514,532),(214,27,39,514,532),
], leather, shoulder_inset=.056, paired_rows=[
    (82,160,172,494,518),(87,162,175,496,520),(93,163,179,496,523),
    (94,163,179,496,524),(106,164,186,496,529),(116,168,190,497,529),
    (132,177,196,499,528),(141,182,200,498,524),(149,187,204,505,530),
    (172,190,205,507,529),(183,194,208,512,531),(189,193,210,511,530),
    (192,196,213,512,530),(197,196,214,512,530),(205,198,215,512,530),
    (210,197,213,514,532),(214,201,210,514,532),
])

legs = figure.part('BootsAndLeggings')
figure.limbs(legs, [
    (350,66,91,487,519),(365,66,90,487,519),(369,67,88,488,520),
    (375,65,89,488,520),(377,66,89,487,523),(391,62,87,485,549),
    (392,61,87,484,549),(400,57,87,484,548),(406,56,83,484,549),
    (409,59,79,510,544),
], leather, legs=True, paired_rows=[
    (350,150,176,487,519),(365,151,176,487,519),(369,152,175,488,520),
    (375,152,176,488,520),(377,153,175,487,523),(391,153,179,485,549),
    (392,153,179,484,549),(400,152,184,484,548),(406,157,184,484,549),
    (409,162,180,510,544),
])

antler_crook(figure)
plank_shield(figure, field='6f4545', design='rings')

figure.save(ART.parent / 'src/assets/seer.glb')
