"""Eldwyn’s Bard. Profiles measured on the 620 by 413 costume study."""
import sys
from pathlib import Path

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
from lib.fitted import Costume
from lib.arms import pilgrim_staff

figure = Costume(ART/'textures/bard.jpg', front=128, back=333, side=507,
                 crown=3, sole=407, height=1.83)
fabric = figure.material('Oak leaf coat and belt', .92)
face = figure.material('Embroidered hood and face', .82)
leather = figure.material('Sleeves, leggings and wrapped boots', .83)

head = figure.part('OakLeafHood', 'Head')
figure.head(head, [
    (4,122,134,495,522),(8,116,140,487,535),(12,112,143,483,535),
    (16,110,145,481,540),(24,106,149,477,539),(28,104,151,477,537),
    (32,102,153,478,537),(36,101,155,479,539),(40,99,157,480,537),
    (48,95,160,478,536),(53,93,162,476,536),(57,92,163,475,525),
    (62,91,164,475,525),(66,93,163,479,526),(71,100,157,484,528),
], face, nose_z=1.673)

coat = figure.part('WoodlandCoat')
figure.tunic(coat, [
    (62,101,155,481,524),(68,94,164,482,529),(76,82,174,479,531),
    (88,85,171,476,536),(104,88,168,476,541),(120,91,165,480,543),
    (136,93,162,484,544),(148,97,160,487,543),(151,96,161,487,546),
    (160,95,162,487,546),(168,93,164,484,542),(184,87,170,478,544),
    (208,81,177,475,546),(232,76,181,475,547),(256,70,186,474,547),
    (280,65,191,469,549),(284,73,183,471,548),(288,84,174,485,545),
], fabric)

arms = figure.part('EmbroideredSleeves')
figure.limbs(arms, [
    (75,81,92,493,514),(80,77,91,489,519),(88,73,90,487,522),
    (104,69,91,487,523),(120,64,90,488,523),(128,59,87,490,522),
    (144,51,78,492,522),(160,45,71,497,524),(176,41,61,501,525),
    (184,39,58,505,527),(192,37,55,508,529),(196,39,54,511,530),
    (200,38,54,511,532),(208,37,56,512,533),(213,40,55,514,531),
    (216,45,50,517,529),
], leather, shoulder_inset=.056)

legs = figure.part('WrappedBootsAndLeggings')
figure.limbs(legs, [
    (267,82,116,484,524),(282,83,114,485,523),(290,83,112,485,521),
    (304,79,109,480,515),(315,76,107,478,513),(328,76,106,477,510),
    (344,76,101,478,507),(360,77,97,481,506),(375,76,97,481,511),
    (384,75,96,479,521),(392,71,96,478,539),(400,68,95,478,542),
    (405,69,91,478,540),(407,72,88,481,536),
], leather, legs=True)

pilgrim_staff(figure, 'rowan', wood='69482a', accent='cda451')
figure.save(ART.parent / 'src/assets/bard.glb')
