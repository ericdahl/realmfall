"""Skeleton, root legs, branch arms and motion shared by the walking trees."""
import math

from .beast import Beast

BARK, LEAF, EYE, DARK = (0, 'b8a898'), (1, 'b8c8a0'), (2, 'ffffff'), (3, '1a120c')


def bark(i, h):
    return (0, 'a89888' if (i + round(h * 3)) % 4 == 0 else 'b8a898')


def tree_rig():
    b = Beast()
    b.bone('Body', (0, 0, 1.0), (0, 0, 1.9))
    b.bone('Chest', (0, 0, 1.9), (0, 0, 2.45), 'Body')
    b.bone('Head', (0, 0, 2.45), (0, 0, 3.2), 'Chest')
    return b


def tree_limbs(b):
    # Thorns down the back.
    for k in range(8):
        z = 1.15 + k * .17
        for side in (-1, 1):
            y = side * (.08 + .05 * (k % 2))
            b.spike((-.28, y, z), (-.50, y * 1.6, z + .08), .04, DARK, 'Body' if z < 1.9 else 'Chest', sides=4)
    # Branch arms with twig fingers. The right arm is the Jaw bone.
    arms = []
    for side, name in [(-1, 'ArmNear'), (1, 'Jaw')]:
        shoulder, elbow, hand = (0, side * .36, 2.25), (.15, side * .72, 1.80), (.30, side * .78, 1.30)
        upper = b.bone(name, shoulder, elbow, 'Chest')
        lower = b.bone(name + 'Fore', elbow, hand, upper)
        arms.append((side, upper, lower))
        b.limb([shoulder, elbow], [.15, .11], [upper, {upper: .5, lower: .5}], bark)
        b.limb([elbow, hand], [.11, .07], [{upper: .5, lower: .5}, lower], bark)
        for f in range(4):
            a = (f - 1.5) * .35
            b.spike(hand, (hand[0] + .14 + .05 * math.cos(a), hand[1] + side * .12 * math.sin(a), hand[2] - .38), .035, BARK, lower, sides=4)
        for k in range(3):
            p = [elbow[i] + (hand[i] - elbow[i]) * (.2 + .25 * k) for i in range(3)]
            b.column([(p[0] - .02, p[1] + side * .1, p[2] - .08, .02, .02, lower), (p[0] - .02, p[1] + side * .1, p[2], .12, .11, lower),
                      (p[0] - .02, p[1] + side * .1, p[2] + .08, .02, .02, lower)], LEAF, sides=7)
    # Root legs with splayed root toes.
    legs = []
    for side in (-1, 1):
        tag = 'Near' if side < 0 else 'Far'
        hip, knee, foot = (0, side * .24, 1.0), (.10, side * .30, .52), (0, side * .32, .06)
        thigh = b.bone('Leg' + tag + '0', hip, knee, 'Body')
        shin = b.bone('Leg' + tag + '1', knee, foot, thigh)
        legs.append((side, thigh, shin))
        b.limb([hip, knee], [.21, .17], [thigh, {thigh: .5, shin: .5}], bark)
        b.limb([knee, foot], [.17, .21], [{thigh: .5, shin: .5}, shin], bark)
        for t in range(5):
            a = (t - 2) * .55
            b.spike((foot[0], foot[1], .08), (foot[0] + .34 * math.cos(a), foot[1] + side * .26 * math.sin(a) + side * .05, .0), .07, BARK, shin, sides=5)
    return arms, legs


def animate_tree(b, arms, legs):
    b.clip('Idle')
    for f, wave in [(1, 0), (17, 1), (33, 0), (49, -1), (65, 0)]:
        b.key('Chest', f, 2 * wave, roll=2 * wave)
        b.key('Head', f, roll=5 * wave, yaw=4 * wave)
        for side, upper, lower in arms:
            b.key(upper, f, roll=side * 5 * wave)
            b.key(lower, f, pitch=6 * wave)
    b.stash()

    b.clip('Stride')
    # A slow, rolling stride.
    for n in range(17):
        phase = math.tau * n / 16
        f = n + 1
        b.key('Body', f, 4, roll=4 * math.sin(phase), lift=-.04 * abs(math.cos(phase)))
        b.key('Chest', f, roll=-3 * math.sin(phase), yaw=4 * math.sin(phase))
        b.key('Head', f, roll=4 * math.sin(phase + .6))
        for side, thigh, shin in legs:
            t = phase + (0 if side < 0 else math.pi)
            b.key(thigh, f, pitch=-24 * math.sin(t))
            b.key(shin, f, pitch=26 * max(0, math.sin(t + 1.2)))
        for side, upper, lower in arms:
            t = phase + (math.pi if side < 0 else 0)
            b.key(upper, f, pitch=-14 * math.sin(t))
    b.stash()

    b.clip('Bite')
    # Both arms rise overhead and slam down.
    for f, raise_, lean in [(1, 0, 0), (6, -130, -10), (10, 30, 14), (13, 20, 10), (18, 0, 0)]:
        b.key('Chest', f, lean)
        b.key('Body', f, lean * .4)
        for side, upper, lower in arms:
            b.key(upper, f, pitch=raise_, roll=-side * 10 * (raise_ < 0))
            b.key(lower, f, pitch=raise_ * .3)
    b.stash()

    b.clip('Fall')
    # Toppling backward like a felled tree.
    for f, tip, down in [(1, 0, 0), (8, -15, -.05), (16, -55, -.40), (22, -84, -.72)]:
        b.key('Body', f, tip, lift=down)
        for side, upper, lower in arms:
            b.key(upper, f, pitch=tip * .3, roll=side * tip * .2)
    b.stash()
