"""Original Realmfall treant, also tinted and scaled for the spriggan. Build with Blender 4.3.2.

Built with art/lib/beast.py. A walking tree: a bark trunk on two root legs,
branch arms with twig fingers, a leafy crown, thorns down its back and two
glowing eyes in a knotted face. Bark takes the monster's colour, leaves and
eyes its second colour; the eyes glow.
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.tree import BARK, LEAF, EYE, DARK, bark, tree_rig, tree_limbs, animate_tree

rng = random.Random(73)
b = tree_rig()

# A gnarled trunk, wider at the hips and shoulders.
b.column([(0, 0, .95, .30, .28, 'Body'), (.02, 0, 1.15, .36, .32, 'Body'), (0, 0, 1.45, .32, .30, 'Body'),
          (-.02, 0, 1.75, .30, .29, {'Body': .5, 'Chest': .5}), (0, 0, 2.05, .34, .33, 'Chest'), (.02, 0, 2.35, .38, .34, 'Chest'),
          (0, 0, 2.55, .30, .28, {'Chest': .4, 'Head': .6}), (-.02, 0, 2.70, .20, .20, 'Head')], bark, sides=12)
# The face: a knot of a mouth and two glowing eyes under a heavy brow.
b.patch([(.30, -.12, 2.02), (.30, .12, 2.02), (.36, .09, 1.92), (.36, -.09, 1.92)], [(0, 3, 2), (0, 2, 1)], [DARK, DARK], 'Chest')
b.profile([(.30, 2.27, .04, .03, 'Chest'), (.36, 2.27, .20, .05, 'Chest'), (.40, 2.26, .17, .03, 'Chest')], BARK, sides=8)
b.mirrored([(.355, .06, 2.20), (.355, .14, 2.21), (.35, .13, 2.15), (.355, .07, 2.15)], [(0, 1, 2), (0, 2, 3)], [EYE, EYE], 'Chest')
# The crown: clumps of leaves.
for k in range(9):
    a = math.tau * k / 9
    r = .38 + .12 * (k % 2)
    x, y, z = math.cos(a) * r * .8, math.sin(a) * r, 2.75 + .25 * rng.random()
    s = .32 + .1 * rng.random()
    b.column([(x, y, z - s, .02, .02, 'Head'), (x, y, z - s * .6, s * .8, s * .75, 'Head'), (x, y, z, s, s * .95, 'Head'),
              (x, y, z + s * .6, s * .75, s * .7, 'Head'), (x, y, z + s, .02, .02, 'Head')], LEAF, sides=9)
b.column([(0, 0, 2.85, .02, .02, 'Head'), (0, 0, 3.05, .45, .45, 'Head'), (0, 0, 3.3, .40, .40, 'Head'), (0, 0, 3.55, .02, .02, 'Head')], LEAF, sides=10)
arms, legs = tree_limbs(b)
b.build('Treant', ['Bark', 'Leaf', 'Eyes', 'Markings'], textured={'Bark', 'Leaf'}, seed=79, tile='Grain', roughness=.95)


animate_tree(b, arms, legs)
b.export('src/assets/treant.glb')
