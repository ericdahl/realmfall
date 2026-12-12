"""A hulking humanoid for the creature scripts: trolls, ogres, giants and the like (Blender 4.3.2).

Built on art/lib/beast.py with the creature clips (Idle, Stride, Bite, Fall), so
the game animates it like any other creature rather than as a hero. `Build`
sets the proportions; every length is in metres for a model about two metres
tall, which the game then scales per monster.
"""
import math
from dataclasses import dataclass

from lib.beast import Beast


@dataclass
class Build:
    name: str
    hunch: float = 0.0        # how far the chest and head sit forward, in metres
    shoulders: float = .30    # half-width at the shoulders
    belly: float = 1.0        # waist girth
    arm: float = 1.0          # arm length
    leg: float = 1.0          # leg length
    head: float = 1.0         # head size
    hands: float = 1.0
    tusks: bool = False
    beard: bool = False
    crest: bool = False       # a shaggy mane down the back of the head
    brow: bool = True
    ears: str = 'round'       # 'round' or 'pointed'
    club: bool = False        # a club in the right hand
    fur: bool = False         # a fur mantle over the shoulders
    seed: int = 1
    materials: tuple = ()     # more materials after Skin, Cloth and Markings, for `extra` to paint with
    extra: object = None      # extra(b, at) adds parts of its own; `at` says where the body's parts are


def brute(p: Build, file):
    b = Beast()
    L = p.leg
    hip_z = .95 * L
    chest_z = hip_z + .45
    neck_z = chest_z + .42
    h = .14 * p.head
    lean = p.hunch
    head_c = (lean + .06, 0, neck_z + h * 1.1)

    b.bone('Body', (0, 0, hip_z), (lean * .3, 0, chest_z))
    b.bone('Chest', (lean * .3, 0, chest_z), (lean * .8, 0, neck_z), 'Body')
    b.bone('Head', (lean * .8, 0, neck_z), (head_c[0] + .02, 0, head_c[2] + h * 1.2), 'Chest')
    b.bone('Jaw', (head_c[0] + .02, 0, head_c[2] - h * .45), (head_c[0] + h * 1.1, 0, head_c[2] - h * .9), 'Head')

    SKIN, CLOTH, DARK, IVORY = (0, 'c8bcb0'), (1, 'd8d0c4'), (2, '16120e'), (2, 'e8dcc0')

    def skin(i, hh):
        return (0, 'bcb0a4' if (i % 3 == 0) else 'c8bcb0')

    # Torso: hips, a belly, a deep chest and heavy shoulders, leaning by `hunch`.
    w = p.shoulders
    g = p.belly
    b.column([(0, 0, hip_z - .12, .16 * g, .20 * g, 'Body'), (0, 0, hip_z, .20 * g, .24 * g, 'Body'),
              (lean * .15 + .02 * g, 0, hip_z + .18, .23 * g, .26 * g, 'Body'),
              (lean * .3 + .02 * g, 0, chest_z, .22 * g, .27 * g, {'Body': .5, 'Chest': .5}),
              (lean * .5, 0, chest_z + .18, .21, w * .95, 'Chest'), (lean * .7, 0, neck_z - .10, .18, w, 'Chest'),
              (lean * .8, 0, neck_z - .02, .12, w * .6, 'Chest'), (lean * .8 + .02, 0, neck_z + .03, .09, .10, {'Chest': .5, 'Head': .5})],
             skin, sides=14)
    # A loincloth or kilt.
    b.column([(0, 0, hip_z - .34 * L, .24 * g, .28 * g, 'Body'), (0, 0, hip_z - .12, .22 * g, .26 * g, 'Body'),
              (0, 0, hip_z + .04, .215 * g, .255 * g, 'Body')], CLOTH, sides=12)
    if p.fur:
        b.column([(lean * .6 - .02, 0, neck_z - .24, .24, w * 1.12, 'Chest'), (lean * .7 - .02, 0, neck_z - .08, .23, w * 1.15, 'Chest'),
                  (lean * .8, 0, neck_z + .02, .16, w * .8, 'Chest'), (lean * .8, 0, neck_z + .06, .06, .1, 'Chest')], CLOTH, sides=14)

    # Head with a heavy jaw, brow, ears, eyes and maybe tusks, beard and mane.
    x0, z0 = head_c[0], head_c[2]
    b.column([(x0 - .01, 0, z0 - h * 1.05, h * .7, h * .75, 'Head'), (x0, 0, z0 - h * .5, h * 1.0, h * .95, 'Head'),
              (x0, 0, z0 + h * .2, h * 1.0, h * .92, 'Head'), (x0 - .01, 0, z0 + h * .8, h * .78, h * .72, 'Head'),
              (x0 - .02, 0, z0 + h * 1.15, h * .2, h * .2, 'Head')], SKIN, sides=12)
    b.profile([(x0 + h * .3, z0 - h * .75, h * .5, h * .35, 'Jaw'), (x0 + h * .8, z0 - h * .8, h * .6, h * .3, 'Jaw'),
               (x0 + h * 1.05, z0 - h * .78, h * .45, h * .2, 'Jaw')], SKIN, sides=10)
    if p.brow:
        b.profile([(x0 + h * .65, z0 + h * .35, h * .2, h * .1, 'Head'), (x0 + h * .9, z0 + h * .33, h * .75, h * .14, 'Head'),
                   (x0 + h * 1.02, z0 + h * .3, h * .6, h * .07, 'Head')], SKIN, sides=8)
    b.mirrored([(x0 + h * .96, h * .18, z0 + h * .14), (x0 + h * .96, h * .42, z0 + h * .16), (x0 + h * .94, h * .36, z0 + h * .02)],
               [(0, 1, 2)], [DARK], 'Head')
    b.spike((x0 + h * .9, 0, z0 + h * .05), (x0 + h * 1.35, 0, z0 - h * .2), h * .18, SKIN, 'Head')
    for side in (-1, 1):
        if p.ears == 'pointed':
            b.spike((x0 - h * .1, side * h * .9, z0 + h * .1), (x0 - h * .5, side * h * 1.9, z0 + h * .7), h * .2, SKIN, 'Head', sides=4)
        else:
            b.spike((x0 - h * .1, side * h * .9, z0 + h * .1), (x0 - h * .2, side * h * 1.3, z0 + h * .3), h * .22, SKIN, 'Head', sides=5)
        if p.tusks:
            b.spike((x0 + h * .95, side * h * .35, z0 - h * .7), (x0 + h * 1.2, side * h * .5, z0 - h * .05), h * .1, IVORY, 'Jaw')
    if p.beard:
        b.column([(x0 + h * .7, 0, z0 - h * 2.2, .02, .02, 'Jaw'), (x0 + h * .75, 0, z0 - h * 1.7, h * .5, h * .8, 'Jaw'),
                  (x0 + h * .8, 0, z0 - h * 1.1, h * .55, h * .95, 'Jaw'), (x0 + h * .7, 0, z0 - h * .6, h * .45, h * .9, 'Jaw')], CLOTH, sides=10)
    if p.crest:
        for k in range(6):
            z = z0 + h * (1.1 - .45 * k)
            b.spike((x0 - h * (.5 + .1 * k), 0, z), (x0 - h * (1.4 + .1 * k), 0, z - h * .5), h * .3, CLOTH, 'Head' if k < 3 else 'Chest', sides=5)

    # Arms: long and heavy, hanging forward when hunched.
    arms = []
    arm_at = []
    for side in (-1, 1):
        tag = 'Near' if side < 0 else 'Far'
        shoulder = (lean * .7, side * w, neck_z - .08)
        elbow = (lean * .7 + .05, side * (w + .08), neck_z - .08 - .40 * p.arm)
        hand = (lean * .7 + .14, side * (w + .06), neck_z - .08 - .80 * p.arm)
        upper = b.bone('Arm' + tag + '0', shoulder, elbow, 'Chest')
        lower = b.bone('Arm' + tag + '1', elbow, hand, upper)
        arms.append((side, upper, lower))
        arm_at.append((side, upper, lower, shoulder, elbow, hand))
        b.limb([shoulder, elbow], [.13 * p.hands, .10 * p.hands], [upper, {upper: .5, lower: .5}], skin, sides=10)
        b.limb([elbow, hand], [.10 * p.hands, .085 * p.hands], [{upper: .5, lower: .5}, lower], skin, sides=10)
        hz = hand[2]
        r = .09 * p.hands
        b.column([(hand[0], hand[1], hz + .01, r * .8, r * .7, lower), (hand[0] + .01, hand[1], hz - r * .9, r * 1.1, r * .8, lower),
                  (hand[0] + .02, hand[1], hz - r * 1.9, r * .8, r * .6, lower), (hand[0] + .02, hand[1], hz - r * 2.3, .02, .02, lower)], SKIN, sides=8)
        for f in range(4):
            b.spike((hand[0] + .05, hand[1] + side * (f - 1.5) * r * .4, hz - r * 1.9), (hand[0] + .10, hand[1] + side * (f - 1.5) * r * .45, hz - r * 2.7),
                    .012 * p.hands, DARK, lower, sides=4)
        if p.club and side > 0:
            grip = (hand[0] + .03, hand[1], hz - r * 1.2)
            b.limb([(grip[0], grip[1], grip[2] + .10), (grip[0] + .10, grip[1], grip[2] - .30), (grip[0] + .22, grip[1], grip[2] - .78)],
                   [.035, .06, .12], [lower] * 3, (1, '8a7058'), sides=8)
            for k in range(5):
                a = math.tau * k / 5
                c = (grip[0] + .18, grip[1] + math.cos(a) * .1, grip[2] - .62 + math.sin(a) * .1)
                b.spike(c, (c[0] + .02, grip[1] + math.cos(a) * .2, c[2] + math.sin(a) * .1), .025, DARK, lower, sides=4)
    # Legs: thick, slightly bowed, with broad bare feet.
    legs = []
    for side in (-1, 1):
        tag = 'Near' if side < 0 else 'Far'
        hip = (0, side * .14 * g, hip_z - .05)
        knee = (.06, side * .17 * g, hip_z * .52)
        ankle = (0, side * .16 * g, .09)
        thigh = b.bone('Leg' + tag + '0', hip, knee, 'Body')
        shin = b.bone('Leg' + tag + '1', knee, ankle, thigh)
        legs.append((side, thigh, shin))
        b.limb([hip, knee], [.15 * g, .11], [thigh, {thigh: .5, shin: .5}], skin, sides=10)
        b.limb([knee, ankle], [.11, .085], [{thigh: .5, shin: .5}, shin], skin, sides=10)
        b.profile([(ankle[0] - .08, .06, .07, .06, shin), (ankle[0] + .04, .07, .09, .07, shin), (ankle[0] + .16, .05, .09, .045, shin),
                   (ankle[0] + .22, .03, .06, .025, shin)], SKIN, y=ankle[1], sides=8)

    if p.extra:
        p.extra(b, {'lean': lean, 'hip_z': hip_z, 'chest_z': chest_z, 'neck_z': neck_z, 'head': head_c, 'h': h,
                    'shoulders': w, 'arms': arm_at, 'legs': legs})
    b.build(p.name, ['Skin', 'Cloth', 'Markings', *p.materials], textured={'Skin', 'Cloth'}, seed=p.seed, tile='Hide', roughness=.9)

    def limbs(f, swing, armswing=0):
        for side, thigh, shin in legs:
            t = swing * (1 if side < 0 else -1)
            b.key(thigh, f, pitch=-t)
            b.key(shin, f, pitch=max(0, t) * 1.2)
        for side, upper, lower in arms:
            b.key(upper, f, pitch=armswing * (1 if side < 0 else -1))

    b.clip('Idle')
    for f, wave in [(1, 0), (17, 1), (33, 0), (49, -1), (65, 0)]:
        b.key('Body', f, lift=-.01 * abs(wave))
        b.key('Chest', f, 2 * abs(wave), roll=1.5 * wave)
        b.key('Head', f, -2 * wave, yaw=8 * wave)
        for side, upper, lower in arms:
            b.key(upper, f, roll=side * 3 * abs(wave), pitch=2 * wave)
            b.key(lower, f, pitch=-4 * abs(wave))
    b.stash()

    b.clip('Stride')
    for n in range(17):
        phase = math.tau * n / 16
        f = n + 1
        b.key('Body', f, 3, roll=4 * math.sin(phase), lift=-.03 * abs(math.cos(phase)))
        b.key('Chest', f, 4, yaw=-6 * math.sin(phase))
        b.key('Head', f, -4, yaw=4 * math.sin(phase))
        for side, thigh, shin in legs:
            t = phase + (0 if side < 0 else math.pi)
            b.key(thigh, f, pitch=-26 * math.sin(t))
            b.key(shin, f, pitch=30 * max(0, math.sin(t + 1.3)))
        for side, upper, lower in arms:
            t = phase + (math.pi if side < 0 else 0)
            b.key(upper, f, pitch=-20 * math.sin(t))
            b.key(lower, f, pitch=-10 - 8 * math.sin(t))
    b.stash()

    b.clip('Bite')
    # A heavy overhead blow with the right arm (two-handed without a club), and a roar.
    both = not p.club
    for f, raise_, lean2, roar in [(1, 0, 0, 0), (6, -150, -8, 15), (10, 25, 16, 25), (13, 15, 10, 10), (18, 0, 0, 0)]:
        b.key('Chest', f, lean2)
        b.key('Body', f, lean2 * .3)
        b.key('Jaw', f, roar)
        for side, upper, lower in arms:
            if side > 0 or both:
                b.key(upper, f, pitch=raise_, roll=-side * 8 * (raise_ < 0))
                b.key(lower, f, pitch=raise_ * .2)
    b.stash()

    b.clip('Fall')
    # Toppling backward onto its back.
    for f, tip, down in [(1, 0, 0), (7, -12, -.05), (14, -50, -.40), (20, -84, -.72 * L)]:
        b.key('Body', f, tip, lift=down)
        for side, thigh, shin in legs:
            b.key(thigh, f, pitch=-tip * .4)
        for side, upper, lower in arms:
            b.key(upper, f, roll=side * -tip * .5)
    b.stash()

    b.export(file)
