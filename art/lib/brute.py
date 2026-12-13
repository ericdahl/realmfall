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


SKIN, CLOTH = (0, 'c8bcb0'), (1, 'd8d0c4')
DARK, IVORY = (2, '21191a'), (2, 'e8dcc0')
HIDE, HEM = (1, '846856'), (1, 'a89275')


def torso(b, p, hip, chest, neck):
    """One continuous surface from pelvis to nape. The waist moves with both halves of the spine."""
    g, w, lean = p.belly, p.shoulders, p.hunch
    middle = {'Body': .5, 'Chest': .5}
    throat = {'Chest': .5, 'Head': .5}
    belly = .213 * g
    b.column([
        (-.02, 0, hip - .14, .115 * g, .19 * g, 'Body'),
        (-.03, 0, hip - .07, .18 * g, .275 * g, 'Body'),
        (-.02, 0, hip, .20 * g, .30 * g, 'Body'),
        (.00, 0, hip + .08, .19 * g, .26 * g, 'Body'),
        (lean * .12 + .024 * g, 0, hip + .15, belly, .255 * g, 'Body'),
        (lean * .21 + .042 * g, 0, hip + .24, belly * 1.07, .27 * g, 'Body'),
        (lean * .29 + .032 * g, 0, chest - .03, belly, .25 * g, middle),
        (lean * .35 + .014 * g, 0, chest + .04, .212 * g, .26 * g, middle),
        (lean * .44, 0, chest + .11, w * .72, w * .91, 'Chest'),
        (lean * .51 + .006, 0, chest + .19, w * .775, w, 'Chest'),
        (lean * .57, 0, neck - .185, w * .79, w * 1.04, 'Chest'),
        (lean * .62 - .024, 0, neck - .126, w * .72, w * .94, 'Chest'),
        (lean * .66 - .031, 0, neck - .087, w * .61, w * .76, 'Chest'),
        (lean * .73 - .02, 0, neck - .052, .155, w * .54, 'Chest'),
        (lean * .81, 0, neck - .018, .121, .12, 'Chest'),
        (lean * .9 + .017, 0, neck + .038, .108, .107, throat),
        (lean + .04, 0, neck + .104, .116, .113, 'Head'),
    ], SKIN, sides=16)
    if p.fur:
        b.column([(lean * .55, 0, neck - .235, .29, w + .075, 'Chest'),
                  (lean * .6 - .015, 0, neck - .164, .295, w + .11, 'Chest'),
                  (lean * .68 - .03, 0, neck - .086, .25, w + .055, 'Chest'),
                  (lean * .75, 0, neck - .025, .185, .235, 'Chest'),
                  (lean * .83, 0, neck + .005, .114, .105, 'Chest')], CLOTH, sides=16)
        for i in range(20):
            a = math.tau * i / 20
            x, y = math.cos(a), math.sin(a)
            b.spike((lean * .6 + .25 * x, (w + .056) * y, neck - .174),
                    (lean * .6 + .29 * x, (w + .09) * y, neck - .28 - .05 * (i % 3)),
                    .063, CLOTH, 'Chest', sides=5)


def kilt(b, p, hip):
    g = p.belly
    b.column([(-.015, 0, hip + .005, .218 * g, .309 * g, 'Body'),
              (.002, 0, hip + .022, .224 * g, .31 * g, 'Body'),
              (.015, 0, hip + .09, .218 * g, .292 * g, 'Body'),
              (.026, 0, hip + .107, .214 * g, .28 * g, 'Body')], HIDE, sides=16)
    # Separate front and back panels, flaring clear of the thighs.
    for face in (-1, 1):
        b.column([(face * x * g, 0, hip + z * p.leg, d * g, w * g, 'Body')
                  for x, z, d, w in [(.228, -.36, .012, .054), (.224, -.32, .025, .127),
                                     (.217, -.24, .035, .145), (.19, -.09, .048, .17),
                                     (.179, .04, .036, .19)]],
                 lambda i, _: HEM if i == 0 else CLOTH, sides=10)
    b.profile([(.212 * g, hip + .056, .065, .05, 'Body'), (.242 * g, hip + .056, .058, .044, 'Body'),
               (.25 * g, hip + .056, .025, .022, 'Body')], (2, 'b48b56'), sides=8)


def face(b, p, centre, h):
    """Facial landmarks in head radii, with the chin, tusks and beard hinged at the cheek."""
    x, _, z = centre

    def point(dx, dy, dz):
        return x + dx * h, dy * h, z + dz * h

    def profile(rows, colour=SKIN, bone='Head', y=0, sides=10):
        b.profile([(x + u * h, z + v * h, w * h, d * h, bone) for u, v, w, d in rows],
                  colour, y=y * h, sides=sides)

    b.column([(*point(u, 0, v), d * h, w * h, 'Head') for u, v, d, w in [
        (-.14, -.58, .53, .53), (.04, -.42, .95, .75), (.02, -.21, .99, .85),
        (-.06, .01, .94, .86), (-.04, .28, .99, .88), (-.10, .58, .91, .81),
        (-.13, .84, .71, .64), (-.14, 1.01, .43, .39), (-.14, 1.07, .18, .16)]], SKIN, sides=14)
    profile([(.05, -.59, .59, .30), (.55, -.69, .74, .34), (.98, -.70, .66, .29),
             (1.17, -.65, .48, .207), (1.2, -.63, .28, .147)], SKIN, 'Jaw')
    profile([(.48, -.455, .60, .082), (1.12, -.451, .48, .049)], DARK, 'Jaw')
    profile([(.56, -.28, .68, .19), (1.02, -.31, .59, .14), (1.15, -.34, .46, .101)])
    # A broad bridge widening into a blunt nose.
    b.column([(*point(u, 0, v), d * h, w * h, 'Head') for u, v, d, w in [
        (1.15, -.255, .15, .19), (1.15, -.16, .29, .315), (1.08, -.055, .29, .26),
        (.95, .17, .16, .13), (.89, .32, .10, .14)]], SKIN, sides=10)
    for side in (-1, 1):
        profile([(.42, -.15, .27, .2), (.79, -.14, .23, .16), (.94, -.13, .10, .08)], y=.57 * side)
        profile([(1.31, -.18, .07, .046), (1.36, -.17, .051, .03)], DARK, y=.16 * side, sides=6)
        profile([(.62, .075, .25, .16), (.886, .061, .22, .11), (.969, .058, .15, .073)],
                DARK, y=.405 * side, sides=8)
        profile([(.952, .064, .116, .062), (.99, .062, .08, .045)],
                (2, 'ffcc68'), y=.38 * side, sides=6)
        profile([(.989, .063, .034, .05), (1.002, .062, .02, .031)], DARK, y=.36 * side, sides=6)
        if p.brow:
            b.limb([point(.96, .08 * side, .19), point(.925, .39 * side, .247),
                    point(.74, .66 * side, .31), point(.52, .81 * side, .30)],
                   [h * r for r in (.112, .155, .132, .055)], ['Head'] * 4, SKIN)
        pointed = p.ears == 'pointed'
        b.limb([point(-.1, .69 * side, .02), point(-.14, .994 * side, .12),
                point(-.44 if pointed else -.2, (1.65 if pointed else 1.16) * side, .57 if pointed else .24)],
               [h * .18, h * .22, h * (.017 if pointed else .13)], ['Head'] * 3, SKIN)
        for i in range(2):
            y = (.175 + i * .16) * side
            b.spike(point(1.10, y, -.38), point(1.12, y, -.50 - i * .047), h * .068, IVORY, 'Head')
        if p.tusks:
            b.limb([point(.93, side * .52, -.72), point(1.16, side * .58, -.48),
                    point(1.22, side * .61, -.28), point(1.18, side * .60, -.085)],
                   [h * r for r in (.12, .115, .08, .009)], ['Jaw'] * 4, IVORY, sides=7)
    if p.beard:
        for i in range(-3, 4):
            y = i * .215
            b.limb([point(.94 - y*y, y, -.68), point(1.01 - y*y, y, -1.15),
                    point(1.05, y * .68, -2.32 + abs(y) + .14 * (i % 2))],
                   [h * .24, h * .25, h * .035], ['Jaw'] * 3, CLOTH, sides=7)
    if p.crest:
        for k in range(6):
            v = .95 - .29 * k
            for y in (-.24, .24):
                b.spike(point(-.48 - min(k, 3) * .13, y, v),
                        point(-1.14 - k * .115, y * 1.3, v - .55), h * .31, CLOTH, 'Head', sides=6)


def hand(b, wrist, side, bone, size, club):
    x, y, z = wrist

    def at(u, v, drop):
        return x + size * u, y + side * size * v, z - size * drop

    def digit(points, widths):
        path = [at(*point) for point in points]
        b.limb(path, [size * r for r in widths], [bone] * len(path), SKIN, sides=7)
        base = path[-1]
        b.spike(base, (base[0], base[1] - side * size * .019, base[2] - size * .032), .014 * size, IVORY, bone)

    for i in (-1, 0, 1):
        u = .03 + i * .061
        drop = .232 - .017 * abs(i)
        digit([(u, 0, .105), (u + .01, .004, .159), (u + .012, -.012, drop - .032),
               (u + .008, -.045, drop)], [.032, .031, .026, .019])
    digit([(.07, -.017, .044), (.113, -.04, .08), (.125, -.071, .12),
           (.11, -.086, .153)], [.036, .035, .026, .019])
    grip = at(.046, -.052, .124)
    if club:
        gx, gy, gz = grip
        b.limb([(gx - .046, gy, gz + .12), grip, (gx + .12, gy, gz - .21),
                (gx + .26, gy, gz - .37), (gx + .34, gy, gz - .46)],
               [.033, .03, .053, .117, .094], [bone] * 5, (1, '96775b'), sides=9)
        for k in range(6):
            a = math.tau * k / 6
            c, s = math.cos(a), math.sin(a)
            b.spike((gx + .26 + .075 * c, gy + .09 * s, gz - .37 + .055 * c),
                    (gx + .26 + .16 * c, gy + .19 * s, gz - .37 + .115 * c), .026, DARK, bone)
    return grip


def arm(b, p, side, tag, neck):
    w, s = p.shoulders, p.hands
    shoulder = (p.hunch * .62, side * (w - .07), neck - .162)
    x, _, z = shoulder
    # Leave room for the forearm to swing past the pelvis on either side of the belt.
    reach = max(w + .098, .31 * p.belly + .076 * s)
    elbow = (x - .045, side * reach, z - .347 * p.arm)
    wrist = (x + .137, side * (reach + .03), z - .67 * p.arm)
    upper = b.bone('Arm' + tag + '0', shoulder, elbow, 'Chest')
    lower = b.bone('Arm' + tag + '1', elbow, wrist, upper)
    # Model from the knuckles up to the deltoid, sharing rings at the wrist and elbow.
    ex, ey, ez = elbow
    hx, hy, hz = wrist
    blend = {upper: .5, lower: .5}
    b.column([
        (hx + .03 * s, hy - side * .01 * s, hz - .142 * s, .073 * s, .035 * s, lower),
        (hx + .03 * s, hy, hz - .105 * s, .097 * s, .054 * s, lower),
        (hx + .018 * s, hy, hz - .055 * s, .081 * s, .05 * s, lower),
        (hx, hy, hz, .061 * s, .048 * s, lower),
        (hx - .018, hy, hz + .044, .058 * s, .053 * s, lower),
        (hx - .067, hy, hz + .134 * p.arm, .082 * s, .072 * s, lower),
        (ex + .055, ey + side * .021, ez - .121 * p.arm, .109 * s, .093 * s, lower),
        (ex + .019, ey + side * .014, ez - .062, .098 * s, .085 * s, lower),
        (ex, ey, ez, .081 * s, .069 * s, blend),
        (ex + .018, ey - side * .008, ez + .053, .083 * s, .079 * s, upper),
        (ex + .04, ey - side * .024, ez + .134 * p.arm, .105 * s, .09 * s, upper),
        (x, side * (w + .077), z - .119, .106 * s, .092 * s, upper),
        (x, side * (w + .047), z - .055, .124 * s, .113 * s, upper),
        (x, side * (w + .004), z + .014, .135 * s, .136 * s, upper),
        (x, side * (w - .028), z + .079, .112 * s, .113 * s, {upper: .8, 'Chest': .2}),
        (x, side * (w - .082), z + .114, .073 * s, .06 * s, {upper: .5, 'Chest': .5}),
    ], SKIN)
    grip = hand(b, wrist, side, lower, s, p.club and side > 0)
    return (side, upper, lower, shoulder, elbow, wrist), grip


def foot(b, ankle, shin, size):
    y = ankle[1]
    b.profile([(x * size, z, w * size, d, shin) for x, z, w, d in [
        (-.105, .053, .046, .037), (-.07, .068, .085, .068), (.005, .08, .09, .08),
        (.066, .082, .082, .063), (.136, .055, .113, .055), (.19, .041, .098, .041)]],
        SKIN, y=y, sides=10)
    for i in (-1, 0, 1):
        tip = (.279 - .02 * abs(i)) * size
        b.profile([(.137 * size, .04, .038 * size, .036, shin), (.204 * size, .04, .042 * size, .04, shin),
                   (tip - .02, .034, .033 * size, .032, shin), (tip, .028, .02, .02, shin)],
                  SKIN, y=y + .073 * i * size, sides=8)
        b.spike((tip - .016, y + .073 * i * size, .044),
                (tip + .035, y + .075 * i * size, .018), .021, IVORY, shin)


def leg(b, p, side, tag, hip_z):
    g, l = p.belly, p.leg
    hip = (0, side * .149 * g, hip_z - .032)
    knee = (.079, side * .197 * g, hip_z * .52)
    ankle = (0, side * .175 * g, .091)
    thigh = b.bone('Leg' + tag + '0', hip, knee, 'Body')
    shin = b.bone('Leg' + tag + '1', knee, ankle, thigh)
    y, z = knee[1:]
    a = ankle[1]
    b.column([
        (0, a, .073, .071 * g, .069 * g, shin),
        (0, a, .139, .081 * g, .073 * g, shin),
        (.004, a, .195 * l, .073 * g, .067 * g, shin),
        (-.012, a, .284 * l, .106 * g, .092 * g, shin),
        (.006, y, z - .105 * l, .114 * g, .104 * g, shin),
        (.052, y, z - .054 * l, .094 * g, .086 * g, shin),
        (.079, y, z, .105 * g, .093 * g, {thigh: .5, shin: .5}),
        (.066, y, z + .064 * l, .109 * g, .095 * g, thigh),
        (.056, y, z + .145 * l, .136 * g, .12 * g, thigh),
        (.025, side * .17 * g, hip_z - .167 * l, .157 * g, .145 * g, thigh),
        (-.012, hip[1], hip_z - .086 * l, .165 * g, .15 * g, thigh),
        (-.019, hip[1], hip_z + .015, .138 * g, .121 * g, {thigh: .6, 'Body': .4}),
    ], SKIN)
    foot(b, ankle, shin, math.sqrt(g))
    return (side, thigh, shin), ankle


def brute(p: Build, file):
    b = Beast()
    hip_z = .93 * p.leg
    chest_z = hip_z + .36
    neck_z = chest_z + .423
    h, lean = .18 * p.head, p.hunch
    head = (lean + .091, 0, neck_z + h * .88 - lean * .12)
    x, _, z = head
    neck = (lean * .8, 0, neck_z)
    b.bone('Body', (0, 0, hip_z), (lean * .3, 0, chest_z))
    b.bone('Chest', (lean * .3, 0, chest_z), neck, 'Body')
    b.bone('Head', neck, (x, 0, z + h), 'Chest')
    b.bone('Jaw', (x + h * .05, 0, z - h * .35), (x + h, 0, z - h * .74), 'Head')

    torso(b, p, hip_z, chest_z, neck_z)
    kilt(b, p, hip_z)
    face(b, p, head, h)
    arms, legs, hands, feet = [], [], [], []
    for side, tag in [(-1, 'Near'), (1, 'Far')]:
        arm_at, grip = arm(b, p, side, tag, neck_z)
        leg_at, ankle = leg(b, p, side, tag, hip_z)
        arms.append(arm_at)
        legs.append(leg_at)
        hands.append(grip)
        feet.append(ankle)

    if p.extra:
        p.extra(b, {'lean': lean, 'hip_z': hip_z, 'chest_z': chest_z, 'neck_z': neck_z, 'head': head, 'h': h,
                    'shoulders': p.shoulders, 'arms': arms, 'legs': legs, 'neck': neck, 'hands': hands, 'feet': feet})
    b.build(p.name, ['Skin', 'Cloth', 'Markings', *p.materials], textured={'Skin', 'Cloth'}, seed=p.seed, tile='Hide', roughness=.9)
    animate(b, p, [a[:3] for a in arms], legs)
    b.export(file)


def animate(b, p, arms, legs):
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
            b.key(upper, f, pitch=-20 * math.sin(t), roll=side * 3)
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
                b.key(upper, f, pitch=raise_, roll=side * 9 * (raise_ < 0))
                b.key(lower, f, pitch=raise_ * .2)
    b.stash()

    b.clip('Fall')
    # Uncurl the hunch on landing. Keep the knees slightly bent with heels on the ground.
    uncurl = math.degrees(math.atan2(p.hunch + .035, .53))
    floor = .18 * p.belly
    for f, tip, down in [(1, 0, 0), (7, -12, -.05), (14, -50, -.40), (20, -90, floor - .93 * p.leg)]:
        b.key('Body', f, tip, lift=down)
        b.key('Chest', f, pitch=uncurl * tip / 90)
        b.key('Head', f, pitch=-uncurl * tip / 130)
        for side, thigh, shin in legs:
            b.key(thigh, f, pitch=tip * .08)
            b.key(shin, f, pitch=-tip * .16)
        for side, upper, lower in arms:
            b.key(upper, f, pitch=-uncurl * tip / 90, roll=side * -tip * .5)
            b.key(lower, f, pitch=-tip * .18)
    b.stash()
