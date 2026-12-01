"""Rotheart Hollow's split-trunk guardian. x faces forward; z is height."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.tree import BARK, LEAF, bark, tree_rig, tree_limbs, animate_tree

b = tree_rig()
# Keep the rear wall of the hollow, with space in front for the heartwood.
b.column([(0, 0, .89, .34, .34, 'Body'), (0, 0, 1.12, .43, .39, 'Body'),
          (-.14, 0, 1.38, .25, .44, 'Body'), (-.23, 0, 1.80, .18, .48, 'Chest'),
          (-.24, 0, 2.28, .17, .43, 'Chest'), (-.13, 0, 2.59, .20, .40, 'Head')],
         bark, sides=14)
b.column([(-.04, 0, 1.28, .04, .05, 'Chest'), (-.05, 0, 1.61, .12, .15, 'Chest'),
          (-.03, .015, 1.89, .14, .20, 'Chest'), (-.06, .04, 2.16, .10, .12, 'Chest'),
          (-.09, .02, 2.34, .025, .025, 'Chest')], (4, 'd48a38'), sides=9)

# Twisted roots leave a pointed gap round the core. Each lip can draw outward.
for side, name in [(-1, 'RightLip'), (1, 'LeftLip')]:
    b.bone(name, (0, side * .23, 1.48), (0, side * .23, 2.25), 'Chest')
    b.limb([(.13, side*.08, 1.08), (.18, side*.24, 1.38), (.18, side*.39, 1.76),
            (.16, side*.40, 2.06), (.12, side*.28, 2.35), (0, side*.17, 2.60)],
           [.20, .17, .13, .15, .13, .10],
           ['Body', {'Body':.45, name:.55}, name, name, name, 'Head'], bark, sides=9)
    b.spike((.17, side*.27, 2.29), (.22, side*.18, 2.07), .072, BARK, name)
    b.spike((.17, side*.33, 1.53), (.22, side*.19, 1.70), .056, BARK, name)

# One bough still bears leaves. Opposite it the pale broken ends mark old splits.
b.limb([(-.10, .10, 2.38), (-.12, .49, 2.67), (-.20, .80, 2.98),
        (-.12, 1.11, 3.07)], [.24, .20, .15, .08], ['Head']*4, bark)
for x, y, z, radius in [(-.14,.50,2.91,.30),(-.21,.79,3.05,.32),(-.12,1.10,3.11,.27),
                         (.06,.81,2.96,.24),(-.36,1.01,2.99,.22)]:
    b.column([(x,y,z-radius*.6,.04,.04,'Head'),(x,y,z,radius,radius*.95,'Head'),
              (x-.02,y,z+radius*.54,radius*.72,radius*.68,'Head'),
              (x,y,z+radius*.78,.03,.03,'Head')], LEAF, sides=8)
for points, radii in [
    ([(-.12,-.12,2.40),(-.15,-.43,2.69),(-.11,-.64,2.87),(-.07,-.91,2.98)], [.23,.17,.13,.11]),
    ([(-.12,-.56,2.79),(-.19,-.51,3.07),(-.23,-.65,3.24)], [.13,.09,.06]),
]:
    b.limb(points, radii, ['Head']*len(points), bark)
    x,y,z = points[-1]
    for dx,dy,dz in [(.04,-.12,.13),(-.06,-.05,.06),(.0,.01,.10)]:
        b.spike((x+dx,y,z), (x+dx,y+dy,z+dz), .041, (0,'e3b18b'), 'Head', sides=4)

arms, legs = tree_limbs(b)
# With the encounter's 2.5x scale the crown fits under the 4.5 m grove roof.
b.build('Rotheart', ['Bark', 'Leaf', 'Eyes', 'Markings', 'Heartwood'],
        textured={'Bark', 'Leaf'}, seed=79, tile='Grain', roughness=.95, scale=.515)
animate_tree(b, arms, legs)
b.export('src/assets/rotheart.glb')
