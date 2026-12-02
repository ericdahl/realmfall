"""Eldwyn’s Thornguard. Profile rows are measured on the 620 by 413 costume study."""
import sys
from pathlib import Path

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from lib.fitted import Costume
from lib.humanoid import blend
from lib.arms import forged_blade, briar_shield
from mathutils import Vector

figure = Costume(ART/'textures/thornguard.jpg', front=122, back=338, side=530,
                 crown=3, sole=408, height=1.85)
fabric = figure.material('LeafHarness cloth and fittings', .92)
face = figure.material('KettleHelm and face', .82)
leather = figure.material('Sleeves, boots and gloves', .83)
# The same neckline ring joins the rigid face to the flexible mail below the chin.
neckline = (50,100,145,499,552)
head = figure.part('KettleHelm', 'Head')
figure.head(head, [
    (5,115,129,518,536),(8,110,134,512,541),(12,106,138,507,544),
    (17,103,141,503,551),(22,100,145,501,560),(27,96,149,500,556),
    (32,91,153,500,552),(36,90,154,501,553),(40,92,151,501,556),
    (45,99,146,501,553),neckline,
], face, nose_z=1.69)

coat = figure.part('LeafHarness')
# Project the mail from the same atlas views as the face. It follows the head
# at the neckline and the chest at the flared hem, including race proportions.
figure.head(coat, [
    neckline,(60,95,150,498.5,546),(69,90,154,498,541),(73,84,161,495,542),(79,75,169,493,546),
], fabric, nose_z=1.69)
# The adjoining rings share a contour. Leave both ends open so an internal
# cap cannot shade the join like a horizontal lip across the jaw.
head.faces.pop()
del coat.faces[-2]
for i, (_, _, z) in enumerate(coat.verts):
    row = figure.sole - z / figure.unit
    chest = min(1, max(0, (row - neckline[0]) / (71 - neckline[0])))
    coat.weights[i] = blend('Head', 'Chest', chest)

figure.tunic(coat, [
    (72,99,145,497,541),(76,98,146,493,545),(87,86,158,491,552),
    (94,87,157,491,555),(95,87,157,491,556),(105,89,155,488,559),
    (116,89,155,497,560),(131,90,153,498,560),(145,88,152,500,560),
    (153,85,156,503,562),(160,82,159,499,560),(166,78,162,496,562),
    (178,75,165,492,565),(188,71,169,491,567),(199,69,170,488,567),
    (215,66,173,489,567),(231,62,177,486,564),(247,58,180,482,565),
    (263,54,185,480,566),(276,52,188,477,568),(279,54,185,477,568),
    (284,68,174,476,568),(290,70,167,488,541),
], fabric)
arms = figure.part('SleevesAndGloves')
figure.limbs(arms, [
    (84,72,84,508,532),(89,68,81,509,533),(94,65,80,509,537),
    (95,64,80,510,537),(106,62,84,507,540),(116,62,84,512,544),
    (128,53,83,515,543),(137,48,77,515,541),(145,44,74,518,542),
    (167,35,58,519,540),(178,30,49,519,538),(184,28,46,519,538),
    (187,27,44,520,538),(192,26,43,520,538),(200,25,44,519,537),
    (205,24,45,519,537),(209,28,44,520,538),
], leather, shoulder_inset=.056, paired_rows=[
    (84,162,174,508,532),(89,162,175,509,533),(94,162,178,509,537),
    (95,162,178,510,537),(106,160,181,507,540),(116,159,181,512,544),
    (128,159,189,515,543),(137,163,192,515,541),(145,166,196,518,542),
    (167,181,204,519,540),(178,190,209,519,538),(184,193,211,519,538),
    (187,195,211,520,538),(192,195,212,520,538),(200,194,213,519,537),
    (205,193,213,519,537),(209,196,208,520,538),
])

legs = figure.part('BootsAndLeggings')
figure.limbs(legs, [
    (275,51,119,477,568),(290,70,103,488,541),(294,69,102,498,538),
    (302,66,98,497,537),(317,64,98,494,535),(332,65,93,496,532),
    (347,65,88,499,530),(362,63,87,500,530),(373,63,87,500,533),
    (377,63,86,500,539),(389,59,85,497,564),(398,54,85,497,567),
    (404,53,80,497,566),(407,54,77,502,565),
], leather, legs=True, paired_rows=[
    (275,125,188,477,568),(290,134,167,488,541),(294,136,169,498,538),
    (302,138,171,497,537),(317,138,173,494,535),(332,144,172,496,532),
    (347,148,172,499,530),(362,149,174,500,530),(373,149,174,500,533),
    (377,150,175,500,539),(389,151,179,497,564),(398,151,184,497,567),
    (404,159,185,497,566),(407,163,183,502,565),
])

forged_blade(figure, 'leaf', length=.80, width=.045, grip='5d3f2a')
briar_shield(figure)


# Point along the facing axis, with the blade's central ridge catching light on either flank.
joint = 'Hand_R'
spear = figure.part('Spear', joint)
ash = figure.material('Pale ash and rawhide', .84, dyed=True)
iron = figure.material('Leaf-forged steel', .42, dyed=True, metalness=.48)
grip = Vector((.035, -.273, .90))
axis = Vector((.98, -.14, .12)).normalized()
wide = Vector((0, .45, 1)).cross(axis).normalized()
ridge = axis.cross(wide)

def section(t, radius):
    return (grip + axis * t, radius, radius, joint)

spear.tube([section(-.60,.016), section(-.55,.022), section(.03,.024), section(1.34,.018)],
           ash, 10, paint=lambda i,k: (ash, ['977652','c3a574','ac8a61'][k % 3]))
for t in [1.22, 1.25, 1.28]:
    spear.tube([section(t,.024), section(t+.021,.023)], ash, 10,
               paint=lambda i,k: (ash, '4e422f'))
spear.tube([section(1.30,.026), section(1.39,.021)], iron, 8,
           paint=lambda i,k: (iron, '8f9898'))
rings = []
for t, width, depth in [(1.36,.019,.014),(1.46,.061,.018),(1.53,.064,.016),(1.66,.039,.012),(1.80,.002,.002)]:
    rings.append([spear.add_vert(grip + axis*t + wide*w + ridge*d, joint)
                  for w,d in [(width,0),(0,depth),(-width,0),(0,-depth)]])
for lower, upper in zip(rings, rings[1:]):
    for k, shade in enumerate(['cad3cd','829599','a5b5b1','6c8081']):
        j = (k + 1) % 4
        spear.face([lower[k],lower[j],upper[j],upper[k]], iron, shade)
spear.face(rings[-1], iron, 'cbd1ce')

def thrust(key):
    # Straighten the elbow and counter-rotate the wrist so the point travels forward.
    for f, shoulder, elbow, pitch, lean in [(1,0,-14,0,0),(5,20,-44,20,-4),
            (8,-68,-17,83,8),(10,-72,-12,82,8),(15,-8,-24,24,1),(19,0,-14,0,0)]:
        key('Spine', f, pitch=lean)
        key('UpperArm_R', f, pitch=shoulder, roll=-8)
        key('Forearm_R', f, pitch=elbow)
        key('Hand_R', f, pitch=pitch)
        key('UpperArm_L', f, pitch=-16, roll=8)
        key('Forearm_L', f, pitch=-28)

figure.save(ART.parent / 'src/assets/thornguard.glb', [('Thrust', thrust)])
