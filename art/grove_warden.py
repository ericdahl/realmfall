"""Eldwyn's grove warden, the Deepwild's ward-weaver. Build with Blender 4.3.2.

Built with art/lib/beast.py on the walking trees' rig and motion (art/lib/tree.py),
but taller and thinner than a thornback treant, and leafless: a crown of bare,
antler-like branches, long grey lichen hanging from its arms and jaw like a
beard, and a hollow in its chest holding a pale green light. Bark takes the
monster's colour; leaf, eyes and the light ('Ward', which glows) its second.
x faces forward; z is height.
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.beast import Beast
from lib.tree import BARK, LEAF, EYE, DARK, animate_tree

rng = random.Random(97)
WARD = (4, 'ffffff')
# Lichen is pale bark: grey once the warden's colour is laid over it.
LICHEN = (0, 'f2f2ea')


def bark(i, h):
    return (0, 'b4a898' if (i + round(h * 3)) % 5 == 0 else 'd2c8b8')


def lichen(start, length, parent, r=.028):
    """A strand of lichen hanging from `start`, swaying a little."""
    x, y, z = start
    b.spike((x, y, z), (x + rng.uniform(-.04, .02), y + rng.uniform(-.03, .03), z - length), r, LICHEN, parent, sides=4)


b = Beast()
b.bone('Body', (0, 0, 1.15), (0, 0, 2.15))
b.bone('Chest', (0, 0, 2.15), (0, 0, 2.85), 'Body')
b.bone('Head', (0, 0, 2.85), (0, 0, 3.5), 'Chest')

# A tall, thin trunk, leaning a little forward at the shoulders.
b.column([(0, 0, 1.05, .22, .21, 'Body'), (.01, 0, 1.30, .25, .23, 'Body'), (0, 0, 1.65, .21, .20, 'Body'),
          (.02, 0, 1.95, .20, .20, {'Body': .5, 'Chest': .5}), (.04, 0, 2.25, .23, .22, 'Chest'), (.06, 0, 2.55, .27, .26, 'Chest'),
          (.07, 0, 2.80, .24, .22, {'Chest': .4, 'Head': .6}), (.08, 0, 3.05, .19, .17, 'Head'), (.07, 0, 3.30, .15, .14, 'Head'),
          (.05, 0, 3.45, .06, .06, 'Head')], bark, sides=12)

# The hollow: a dark rim of split bark round a pale green light.
for k in range(12):
    a = math.tau * k / 12
    y, z = .17 * math.cos(a), 2.36 + .22 * math.sin(a)
    b.spike((.18, y * .8, z), (.29, y * 1.15, z + .03 * math.sin(a)), .055, DARK, 'Chest', sides=4)
b.column([(.17, 0, 2.14, .02, .02, 'Chest'), (.22, 0, 2.22, .10, .12, 'Chest'), (.25, 0, 2.36, .13, .15, 'Chest'),
          (.22, 0, 2.50, .10, .12, 'Chest'), (.17, 0, 2.58, .02, .02, 'Chest')], WARD, sides=12)

# The face: a heavy brow over two small glowing eyes, high on the trunk.
b.profile([(.14, 3.17, .03, .03, 'Head'), (.20, 3.17, .15, .04, 'Head'), (.23, 3.16, .12, .03, 'Head')], BARK, sides=8)
b.mirrored([(.205, .04, 3.11), (.205, .10, 3.12), (.20, .095, 3.07), (.205, .045, 3.07)], [(0, 1, 2), (0, 2, 3)], [EYE, EYE], 'Head')
b.patch([(.19, -.06, 2.98), (.19, .06, 2.98), (.215, .04, 2.93), (.215, -.04, 2.93)], [(0, 3, 2), (0, 2, 1)], [DARK, DARK], 'Head')
# A beard of lichen from the jaw.
for k in range(9):
    y = (k - 4) * .035
    lichen((.17 + .02 * (1 - abs(k - 4) / 4), y, 2.92), .32 + .22 * (1 - abs(k - 4) / 4) + rng.uniform(0, .08), 'Chest', r=.032)

# The crown: bare branches spreading like antlers, each with a few tines.
for side in (-1, 1):
    for points, radii, tines in [
        ([(.02, side * .06, 3.36), (-.02, side * .30, 3.70), (-.10, side * .58, 3.98), (-.12, side * .86, 4.12)], [.07, .055, .04, .02],
         [(1, (.10, side * .05, .30)), (2, (.05, side * .02, .32)), (2, (-.16, side * .10, .18))]),
        ([(.05, side * .04, 3.40), (.14, side * .16, 3.75), (.20, side * .26, 4.05), (.22, side * .30, 4.30)], [.055, .045, .03, .015],
         [(1, (.12, side * .12, .16)), (2, (-.06, side * .14, .22))]),
    ]:
        b.limb(points, radii, ['Head'] * len(points), bark, sides=6)
        for at, (dx, dy, dz) in tines:
            x, y, z = points[at]
            b.spike((x, y, z), (x + dx, y + dy, z + dz), radii[at] * .7, BARK, 'Head', sides=4)

# Long, thin branch arms hanging low, with lichen trailing off them and twig fingers.
arms = []
for side, name in [(-1, 'ArmNear'), (1, 'Jaw')]:
    shoulder, elbow, hand = (.04, side * .30, 2.62), (.12, side * .60, 2.02), (.24, side * .66, 1.38)
    upper = b.bone(name, shoulder, elbow, 'Chest')
    lower = b.bone(name + 'Fore', elbow, hand, upper)
    arms.append((side, upper, lower))
    b.limb([shoulder, elbow], [.11, .08], [upper, {upper: .5, lower: .5}], bark, sides=7)
    b.limb([elbow, hand], [.08, .05], [{upper: .5, lower: .5}, lower], bark, sides=7)
    for f in range(4):
        a = (f - 1.5) * .32
        b.spike(hand, (hand[0] + .12 + .05 * math.cos(a), hand[1] + side * .10 * math.sin(a), hand[2] - .42), .026, BARK, lower, sides=4)
    for k in range(4):
        t = .2 + .2 * k
        p = [shoulder[i] + (elbow[i] - shoulder[i]) * t for i in range(3)]
        lichen((p[0] - .02, p[1], p[2] - .07), .28 + .12 * rng.random(), upper)
    for k in range(3):
        t = .15 + .28 * k
        p = [elbow[i] + (hand[i] - elbow[i]) * t for i in range(3)]
        lichen((p[0] - .03, p[1], p[2] - .05), .22 + .1 * rng.random(), lower)
    # a last few leaves at the shoulder
    x, y, z = shoulder
    b.column([(x - .04, y + side * .04, z + .02, .02, .02, 'Chest'), (x - .04, y + side * .04, z + .10, .11, .10, 'Chest'),
              (x - .04, y + side * .04, z + .19, .02, .02, 'Chest')], LEAF, sides=7)

# Long root legs with splayed root toes.
legs = []
for side in (-1, 1):
    tag = 'Near' if side < 0 else 'Far'
    hip, knee, foot = (0, side * .19, 1.15), (.10, side * .23, .60), (0, side * .25, .06)
    thigh = b.bone('Leg' + tag + '0', hip, knee, 'Body')
    shin = b.bone('Leg' + tag + '1', knee, foot, thigh)
    legs.append((side, thigh, shin))
    b.limb([hip, knee], [.15, .12], [thigh, {thigh: .5, shin: .5}], bark)
    b.limb([knee, foot], [.12, .16], [{thigh: .5, shin: .5}, shin], bark)
    for t in range(4):
        a = (t - 1.5) * .6
        b.spike((foot[0], foot[1], .08), (foot[0] + .30 * math.cos(a), foot[1] + side * .22 * math.sin(a) + side * .04, .0), .055, BARK, shin, sides=5)

b.build('GroveWarden', ['Bark', 'Leaf', 'Eyes', 'Markings', 'Ward'], textured={'Bark', 'Leaf'}, seed=83, tile='Grain', roughness=.95)
animate_tree(b, arms, legs)
b.export('src/assets/grove-warden.glb')
