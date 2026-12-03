"""Hroth’s Huskarl. Profile rows are measured on the 620 by 413 costume study."""
import sys
from pathlib import Path

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from lib.fitted import Costume
from lib.costume import human_bones
from lib.two_handed import grip_pose, grip_stroke
from lib.arms import bearded_axe, plank_shield

figure = Costume(ART/'textures/huskarl.jpg', front=108, back=326, side=508,
                 crown=4, sole=407, height=1.91)
fabric = figure.material('RivetedHarness cloth and fittings', .92)
face = figure.material('NasalHelm and face', .82)
leather = figure.material('Sleeves, boots and gloves', .83)
head = figure.part('NasalHelm', 'Head')
figure.head(head, [
    (6,104,113,509,522),(9,100,117,505,527),(13,96,121,502,532),
    (18,93,124,499,536),(23,91,126,497,539),(28,90,127,496,541),
    (33,90,127,496,542),(37,90,127,496,543),(41,90,127,497,545),
    (46,87,131,493,541),(51,86,132,489,541),(62,87,130,488,528),
    (66,85,132,488,527),(72,85,132,487,529),
], face, nose_z=1.744)

coat = figure.part('RivetedHarness')
figure.tunic(coat, [
    (65,85,131,487,527),(69,84,132,485,528),(80,69,147,476,543),
    (88,70,146,475,544),(94,71,145,473,546),(105,72,144,472,551),
    (116,73,143,469,550),(131,72,147,466,553),(145,69,149,464,553),
    (153,70,151,462,552),(160,69,153,460,558),(166,67,155,459,557),
    (178,64,160,456,555),(188,61,163,455,558),(199,57,162,453,559),
    (215,55,159,463,558),(231,53,162,474,559),(247,52,165,476,559),
    (255,49,164,476,557),(261,48,166,475,558),
], fabric)
arms = figure.part('SleevesAndGloves')
figure.limbs(arms, [
    (77,59,71,498,522),(82,56,69,497,522),(88,52,67,496,523),
    (94,50,67,495,524),(106,45,67,495,528),(116,42,64,493,526),
    (134,35,54,494,523),(143,30,63,496,522),(151,26,58,495,519),
    (175,16,39,496,517),(186,14,33,496,516),(192,13,30,497,515),
    (195,11,30,498,516),(200,11,31,497,515),(208,9,32,498,516),
    (213,12,32,502,520),(217,15,31,502,520),
], leather, shoulder_inset=.056, paired_rows=[
    (77,146,158,498,522),(82,148,161,497,522),(88,151,166,496,523),
    (94,152,169,495,524),(106,150,172,495,528),(116,155,177,493,526),
    (134,166,185,494,523),(143,172,190,496,522),(151,177,194,495,519),
    (175,176,198,496,517),(186,182,201,496,516),(192,184,201,497,515),
    (195,185,201,498,516),(200,183,202,497,515),(208,182,204,498,516),
    (213,182,202,502,520),(217,182,199,502,520),
])

legs = figure.part('BootsAndLeggings')
figure.limbs(legs, [
    (246,53,105,476,559),(261,48,105,475,558),(265,52,105,481,549),
    (273,50,104,480,544),(288,47,100,479,541),(303,44,94,476,539),
    (318,48,80,484,522),(333,48,77,484,518),(348,49,72,485,515),
    (363,48,69,485,515),(372,47,68,486,517),(378,44,68,485,524),
    (388,43,68,484,547),(397,36,68,482,542),(403,35,61,482,548),
    (406,36,57,484,546),
], leather, legs=True, paired_rows=[
    (246,111,165,476,559),(261,111,166,475,558),(265,111,165,481,549),
    (273,112,165,480,544),(288,116,170,479,541),(303,121,169,476,539),
    (318,135,167,484,522),(333,137,167,484,518),(348,141,166,485,515),
    (363,146,166,485,515),(372,146,170,486,517),(378,147,172,485,524),
    (388,146,172,484,547),(397,146,180,482,542),(403,155,180,482,548),
    (406,160,179,484,546),
])

bearded_axe(figure)
plank_shield(figure, field='414f64', design='schooled')

# Both grips run from the right palm towards the left in bind space.
steel = figure.material('Fjord steel', .45, dyed=True, metalness=.32)
wrap = figure.material('Haft and grip leather', .85, dyed=True)
joint = 'Hand_R'
sword = figure.part('Greatsword', joint)
axe = figure.part('Greataxe', joint)

def point(t, edge=0, face=0):
    return (.035 + face, -.274 + t, .90 + edge)

def shaft(part, sections, mat, colour, sides=8):
    part.tube([(point(t), r, r*.86, joint) for t,r in sections], mat, sides,
              hint=(0,0,1), paint=lambda i,k: (mat, colour))

shaft(sword, [(-.12,.032),(-.08,.049),(-.04,.033)], steel, 'c6ba92')
shaft(sword, [(-.055,.031),(.56,.026)], wrap, '52413c')
for t in (0, .11, .22, .33, .44):
    shaft(sword, [(t,.034),(t+.019,.032)], wrap, '887058')
sword.tube([(point(t,e), r, r, joint) for t,e,r in
            [(.53,-.25,.016),(.56,-.19,.025),(.57,0,.034),(.56,.19,.025),(.53,.25,.016)]],
           steel, 8, hint=(1,0,0), paint=lambda i,k: (steel,'c2b18d'))
rings = []
for t,width,ridge in [(.57,.042,.015),(.64,.074,.019),(1.47,.057,.016),(1.77,.040,.013),(1.94,.002,.002)]:
    rings.append([sword.add_vert(point(t,e,f),joint) for e,f in
                  [(width,0),(0,ridge),(-width,0),(0,-ridge)]])
for lower, upper in zip(rings,rings[1:]):
    for i,colour in enumerate(['c9d7de','8498a8','d9e2e5','8fa1ae']):
        j=(i+1)%4
        sword.face([lower[i],lower[j],upper[j],upper[i]],steel,colour)
sword.face(rings[-1],steel,'c9d7de')

shaft(axe, [(-.30,.030),(-.25,.035),(.40,.030),(1.20,.034),(1.43,.029)], wrap, '69513b')
shaft(axe, [(1.18,.038),(1.44,.041)], steel, '8b979e')
# The beard drops well below the socket, leaving a gap between blade and haft.
axe.sheet([[point(t,inner),point(t,inner*.25+outer*.75,.018),point(t,outer)] for t,inner,outer in
           [(.93,.26,.267),(1.05,.22,.35),(1.18,.15,.414),(1.24,-.045,.43),
            (1.40,-.055,.43),(1.48,.055,.38),(1.54,.32,.33)]],
          steel,joint,.022,paint=lambda row,col: (steel,'798d97' if col==0 else 'c5d4d8'))

bones = human_bones()
ready = ((-14, 18, -30), (-57, -27, -65), -18, -2)

def guard(key):
    for frame,lean in ((1,-2),(23,-3.5),(45,-2)):
        grip_pose(bones,key,frame,*ready[:3],lean)

def diagonal_cut(key):
    grip_stroke(bones,key,[(1,ready),(6,((-16,10,-42),(-82,-30,-68),-46,-6)),
                (10,((-60,22,-36),(-32,-13,-30),37,9)),(13,((-64,22,-30),(-27,-8,-23),44,9)),(22,ready)])

def overhead_chop(key):
    grip_stroke(bones,key,[(1,ready),(9,((-85,24,-52),(-125,-28,-72),-8,-12)),
                (13,((-94,26,-44),(-137,-32,-68),-9,-14)),
                (18,((-33,28,-32),(-51,-24,-20),9,17)),(23,((-26,27,-35),(-45,-22,-22),12,20)),
                (35,ready)])

figure.save(ART.parent / 'src/assets/huskarl.glb',
            [('HeavyGuard',guard),('DiagonalCut',diagonal_cut),('OverheadChop',overhead_chop)])
