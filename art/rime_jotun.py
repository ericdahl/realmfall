"""Hroth's rime jotun, the frost giant of the Utgard reaches. Build with Blender 4.3.2.

Built with art/lib/brute.py, hunched and leaning hard forward, with long heavy
arms. Plates of ice crust its shoulders, back and forearms, icicles hang from its
jaw for a beard, and of its two horns one is broken short. Hide and fur take the
monster's second colour, darker than a frost giant's, so the ice (its own
material, 'Ice') stands out in the monster's first colour.
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.brute import Build, brute

rng = random.Random(131)
ICE, RIME = (3, 'a6d6ff'), (3, 'dceeff')
HORN, STUMP = (2, 'b4aa98'), (2, 'e2dac8')


def shard(b, base, out, length, r, parent):
    """A plate of ice: a flat-ish shard leaning `out` from `base`."""
    x, y, z = base
    dx, dy, dz = out
    n = math.sqrt(dx * dx + dy * dy + dz * dz)
    tip = (x + dx / n * length, y + dy / n * length, z + dz / n * length)
    b.spike(base, tip, r, ICE if rng.random() < .6 else RIME, parent, sides=4)


def ice(b, at):
    lean, neck_z, h = at['lean'], at['neck_z'], at['h']
    x0, _, z0 = at['head']
    # Shoulders crusted in plates, splaying up and out.
    for side, upper, lower, shoulder, elbow, hand in at['arms']:
        sx, sy, sz = shoulder
        for k in range(8):
            a = -.8 + 1.6 * k / 7
            base = (sx + .155 * math.sin(a), sy + side * (.085 + .02 * math.cos(a)), sz + .026 + .022 * math.cos(a * 2))
            shard(b, base, (.25 * math.sin(a) - .05, side * (.55 + .35 * rng.random()), 1.0), .26 + .16 * rng.random(), .09, upper)
        # and a cap of plates over the upper arm
        for k in range(3):
            t = .2 + .25 * k
            base = (sx + (elbow[0] - sx) * t, sy + (elbow[1] - sy) * t + side * .068, sz + (elbow[2] - sz) * t)
            shard(b, base, (-.2, side * 1, .35), .18 + .06 * rng.random(), .075, upper)
        # Forearms: a row of plates down the outside, pointing back along the arm.
        ex, ey, ez = elbow
        hx, hy, hz = hand
        for k in range(4):
            t = .15 + .22 * k
            base = (ex + (hx - ex) * t - .024, ey + (hy - ey) * t + side * .053, ez + (hz - ez) * t)
            shard(b, base, (-.6, side * .8, .45), .20 + .08 * rng.random(), .075, lower)
    # A ridge of ice down the hunched back.
    for k in range(6):
        z = neck_z - .135 - k * .09
        x = lean * (.64 - .08 * k) - (.185 if k < 4 else .118)
        for side in (-1, 1):
            shard(b, (x, side * (.05 + .03 * (k % 2)), z), (-1, side * .5, .55), .22 + .10 * rng.random(), .07, 'Chest' if k < 4 else 'Body')
    # An icicle beard from the jaw.
    for k in range(9):
        y = (k - 4) * h * .135
        drop = h * (1.1 + .9 * (1 - abs(k - 4) / 4)) + rng.uniform(0, h * .3)
        base = (x0 + h * (1.02 - .045 * abs(k - 4)), y, z0 - h * .76)
        b.spike(base, (x0 + h * (1.06 + .12 * rng.random()), y * 1.05, z0 - h * .75 - drop * 1.3), h * .13, ICE if k % 2 else RIME, 'Jaw', sides=4)
    # Two horns: the near one long and curving, the far one broken short.
    near = [(x0 - h * .15, -h * .80, z0 + h * .55), (x0 - h * .10, -h * 1.45, z0 + h * .95),
            (x0 + h * .30, -h * 1.85, z0 + h * 1.10), (x0 + h * .85, -h * 1.80, z0 + h * .85)]
    b.limb(near, [h * .26, h * .19, h * .12, h * .04], ['Head'] * 4, HORN, sides=7)
    b.limb([(x0 - h * .15, h * .80, z0 + h * .55), (x0 - h * .10, h * 1.25, z0 + h * .85)], [h * .26, h * .21], ['Head'] * 2, HORN, sides=7)
    # the break: a pale cap on the stump
    b.spike((x0 - h * .10, h * 1.25, z0 + h * .85), (x0 - h * .08, h * 1.31, z0 + h * .93), h * .21, STUMP, 'Head', sides=7)


brute(Build('RimeJotun', hunch=.28, shoulders=.37, belly=1.0, arm=1.2, leg=.95, head=.9, hands=1.3, brow=True,
            seed=131, materials=('Ice',), extra=ice), 'src/assets/rime-jotun.glb')
