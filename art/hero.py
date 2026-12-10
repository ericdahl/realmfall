"""Original Realmfall hero. Build with Blender 4.3.2 (see the README).

Coordinates are metres, facing +X with Z up, so the hero's right hand is on -Y.
One skinned body carries every class; the game dyes it per realm, class and
hero and shows only the gear that hero carries. Gear rides on bones: weapons
in the right hand, the bow in the left, the shield on the left forearm,
headgear, hair and beard on the head, the cape on its own bone off the chest.

Everything is modelled as a low cage of rings and panels and smoothed with one
level of subdivision, so arms, faces and folds come out rounded rather than
boxy. A grain texture gives cloth, leather and metal some surface, and an
ambient-occlusion pass darkens creases (armpits, under the pauldrons, between
the legs) in the vertex paint. Proportions stay a little heroic: broad
shoulders, big hands and boots and a slightly large head, so a hero still
reads at a distance.
"""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.humanoid import Part, animate, blend, build_mesh, export, make_rig

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.fps = 24
bones = {}


def bone(name, head, tail, parent=None):
    bones[name] = (head, tail, parent)


bone('Hips', (0, 0, .95), (0, 0, 1.1))
bone('Spine', (0, 0, 1.1), (0, 0, 1.32), 'Hips')
bone('Chest', (0, 0, 1.32), (0, 0, 1.56), 'Spine')
bone('Neck', (0, 0, 1.56), (0, 0, 1.66), 'Chest')
bone('Head', (0, 0, 1.66), (0, 0, 1.95), 'Neck')
bone('Cape', (-.17, 0, 1.55), (-.22, 0, .95), 'Chest')
for side, s in (('R', -1), ('L', 1)):
    bone(f'UpperArm_{side}', (0, s*.31, 1.52), (0, s*.345, 1.23), 'Chest')
    bone(f'Forearm_{side}', (0, s*.345, 1.23), (.025, s*.36, .96), f'UpperArm_{side}')
    bone(f'Hand_{side}', (.025, s*.36, .96), (.045, s*.365, .82), f'Forearm_{side}')
    bone(f'Thigh_{side}', (0, s*.115, .95), (.01, s*.125, .52), 'Hips')
    bone(f'Shin_{side}', (.01, s*.125, .52), (0, s*.125, .1), f'Thigh_{side}')
    bone(f'Foot_{side}', (0, s*.125, .1), (.17, s*.125, .03), f'Shin_{side}')


def gauss(x, mu, sigma):
    return math.exp(-((x - mu) / sigma) ** 2)


def angdiff(a, b):
    return (a - b + math.pi) % math.tau - math.pi


# ================================================================ the body
body = Part('Body', smooth=True, ao=True)
SKIN = 'ffffff'

# Torso: hips, a narrower waist, a deep chest with pectorals and shoulder blades,
# sloping trapezius into the neck. (z, x offset, depth, width, weights)
torso = [(.84, .0, .07, .1, 'Hips'), (.89, 0, .13, .17, 'Hips'), (.96, 0, .148, .193, 'Hips'),
         (1.04, 0, .145, .185, blend('Hips', 'Spine')), (1.12, .005, .137, .172, 'Spine'),
         (1.2, .012, .145, .188, 'Spine'), (1.28, .02, .156, .21, blend('Spine', 'Chest')),
         (1.36, .024, .166, .236, 'Chest'), (1.43, .02, .163, .257, 'Chest'), (1.49, .01, .15, .262, 'Chest'),
         (1.54, 0, .128, .235, 'Chest'), (1.58, 0, .09, .15, blend('Chest', 'Neck', .3)),
         (1.605, .005, .066, .074, blend('Chest', 'Neck', .6))]


def torso_shape(i, th):
    z = torso[i][0]
    front = math.cos(th)
    # Pectorals either side of the breastbone, shoulder blades behind
    pecs = .014 * gauss(z, 1.38, .06) * max(0, front) * gauss(abs(angdiff(th, 0)), .55, .35)
    blades = .01 * gauss(z, 1.42, .07) * max(0, -front) * gauss(abs(angdiff(th, math.pi)), .6, .35)
    belly = -.008 * gauss(z, 1.12, .06) * max(0, front)
    return pecs + blades + belly


body.tube([((x, 0, z), a, b, w) for z, x, a, b, w in torso], 'Armor', 16, radial=torso_shape,
          paint=lambda i, k: ('Armor', 'f0f0f0' if 3 <= i <= 4 else 'ffffff'))
# Collar (gorget) where the armour meets the neck
body.tube([((0, 0, 1.555), .11, .16, 'Chest'), ((0, 0, 1.585), .105, .15, blend('Chest', 'Neck', .3)),
           ((.005, 0, 1.615), .078, .088, blend('Chest', 'Neck', .6))], 'Armor', 14, caps=(False, False),
          paint=lambda i, k: ('Armor', 'e0e0e0'))
# Neck
body.tube([((.005, 0, 1.58), .056, .06, blend('Chest', 'Neck')), ((.012, 0, 1.64), .055, .058, 'Neck'),
           ((.02, 0, 1.69), .056, .06, blend('Neck', 'Head'))], 'Skin', 10, caps=(False, False))

# Head: a sculpted ring stack. Nose, chin, cheekbones, brow and the back of the skull
# are pushed out of the rings; the eye sockets are pressed in.
head = [(1.65, .035, .04, .045), (1.668, .033, .085, .07), (1.69, .025, .108, .095), (1.715, .018, .122, .108),
        (1.74, .012, .13, .116), (1.765, .008, .136, .121), (1.79, .005, .139, .125), (1.815, .002, .141, .127),
        (1.84, -.002, .14, .127), (1.87, -.007, .135, .123), (1.9, -.012, .123, .113), (1.93, -.016, .103, .095),
        (1.955, -.02, .074, .068), (1.975, -.022, .034, .032)]


def head_shape(i, th):
    z = head[i][0]
    a = abs(angdiff(th, 0))
    nose = .036 * gauss(z, 1.768, .018) * gauss(a, 0, .2)
    tip = .01 * gauss(z, 1.752, .01) * gauss(a, 0, .15)
    chin = .016 * gauss(z, 1.672, .018) * gauss(a, 0, .45)
    jaw = .006 * gauss(z, 1.7, .03) * gauss(a, 1.1, .3)
    cheeks = .008 * gauss(z, 1.765, .02) * gauss(a, .75, .25)
    sockets = -.012 * gauss(z, 1.795, .013) * gauss(a, .43, .17)
    brow = .009 * gauss(z, 1.822, .012) * gauss(a, .4, .35)
    skull = .012 * gauss(z, 1.87, .045) * gauss(abs(angdiff(th, math.pi)), 0, .7)
    lips = .005 * gauss(z, 1.722, .008) * gauss(a, 0, .3)
    return nose + tip + chin + jaw + cheeks + sockets + brow + skull + lips


def head_paint(i, k):
    z = head[i][0]
    a = abs(angdiff(math.tau * (k + .5) / 20, 0))
    return ('Skin', SKIN)


body.tube([((x, 0, z), a, b, 'Head') for z, x, a, b in head], 'Skin', 20, radial=head_shape, paint=head_paint)
for s in (-1, 1):
    # Eyeballs with a dark iris, and brows of the hero's hair
    body.ball((.131, s*.043, 1.797), .021, 'EyeWhite', 'Head', squash=(.8, 1.15, .8))
    body.ball((.146, s*.043, 1.797), .011, 'Iris', 'Head', squash=(.5, .9, 1.1))
    body.tube([((.135, s*.018, 1.826), .007, .009, 'Head'), ((.142, s*.045, 1.832), .009, .01, 'Head'),
               ((.132, s*.072, 1.826), .006, .007, 'Head')], 'Hair', 6, hint=(0, 0, 1),
              paint=lambda i, k: ('Hair', 'c8c8c8'))
    # Mouth
    body.tube([((.143, s*.024, 1.724), .0035, .003, 'Head'), ((.149, s*.008, 1.721), .004, .0035, 'Head'),
               ((.15, 0, 1.721), .004, .0035, 'Head')], 'Iris', 6, hint=(0, 0, 1))
    # Ears
    body.tube([((-.002, s*.118, 1.79), .044, .028, 'Head'), ((-.008, s*.137, 1.792), .042, .026, 'Head'),
               ((-.014, s*.146, 1.796), .03, .016, 'Head')], 'Skin', 10, hint=(0, 0, 1),
              paint=lambda i, k: ('Skin', 'f0e2da'))

for side, s in (('R', -1), ('L', 1)):
    ua, fa, hd = f'UpperArm_{side}', f'Forearm_{side}', f'Hand_{side}'
    arm = [((0, s*.29, 1.535), .078, .082, ua), ((0, s*.318, 1.48), .072, .074, ua),
           ((.002, s*.336, 1.41), .068, .066, ua), ((.004, s*.346, 1.33), .062, .06, ua),
           ((.006, s*.351, 1.255), .055, .055, blend(ua, fa)), ((.012, s*.355, 1.19), .056, .056, fa),
           ((.017, s*.358, 1.11), .054, .052, fa), ((.021, s*.36, 1.03), .046, .044, fa),
           ((.024, s*.361, .975), .04, .038, blend(fa, hd))]
    # Biceps in front and triceps behind the upper arm
    body.tube(arm, 'Armor', 10, radial=lambda i, th: .009 * gauss(i, 2.5, 1) * max(0, math.cos(th)) +
              .006 * gauss(i, 2, 1) * max(0, -math.cos(th)),
              paint=lambda i, k: ('Armor', 'ffffff') if i < 4 else ('ArmorDark', 'ffffff'))
    # Bracer over the forearm, with a rolled rim
    body.tube([((.012, s*.356, 1.18), .066, .065, fa), ((.013, s*.357, 1.165), .07, .069, fa),
               ((.018, s*.359, 1.08), .063, .061, fa), ((.022, s*.36, 1.0), .056, .054, fa),
               ((.023, s*.36, .985), .052, .05, fa)], 'Leather', 10, caps=(False, False),
              paint=lambda i, k: ('Leather', '5b4130' if i in (0, 3) else '6e4f3a'))
    # Fist: a palm, two rolls of curled fingers across the front and a thumb
    body.tube([((.026, s*.362, .97), .038, .038, blend(fa, hd, .7)), ((.03, s*.364, .935), .044, .05, hd),
               ((.035, s*.366, .9), .045, .052, hd), ((.037, s*.366, .87), .038, .047, hd),
               ((.036, s*.366, .852), .012, .02, hd)], 'Skin', 10)
    for x, z, r in ((.068, .893, .016), (.064, .862, .015)):
        body.tube([((x, s*.366 - .042, z), r, r * 1.05, hd), ((x + .006, s*.366, z), r * 1.05, r * 1.1, hd),
                   ((x, s*.366 + .042, z), r, r * 1.05, hd)], 'Skin', 6, hint=(1, 0, 0))
    body.tube([((.035, s*.33, .935), .016, .015, hd), ((.062, s*.327, .9), .0145, .014, hd),
               ((.082, s*.34, .878), .011, .011, hd)], 'Skin', 6, hint=(0, 0, 1))
    # Pauldron: a domed shoulder plate with a turned rim, angled down the arm
    out = Vector((0, s*.07, -.17)).normalized()
    c = Vector((0, s*.318, 1.545))
    body.tube([(c + out * .075, .1, .094, ua), (c + out * .062, .108, .102, ua), (c + out * .04, .11, .104, ua),
               (c, .106, .1, ua), (c + Vector((0, s*.008, .028)), .09, .082, ua), (c + Vector((0, s*.004, .046)), .055, .05, ua),
               (c + Vector((0, 0, .055)), .015, .015, ua)], 'Trim', 12, hint=(1, 0, 0), caps=(False, True))
    # Legs: trousers to the knee, a knee guard, tall boots with a turned cuff
    th, sh, ft = f'Thigh_{side}', f'Shin_{side}', f'Foot_{side}'
    leg = [((0, s*.108, .96), .102, .098, th), ((.004, s*.114, .86), .098, .093, th),
           ((.008, s*.119, .75), .088, .082, th), ((.011, s*.123, .64), .076, .071, th),
           ((.012, s*.125, .55), .068, .064, blend(th, sh)), ((.011, s*.125, .47), .064, .06, sh),
           ((.008, s*.125, .38), .062, .058, sh)]
    body.tube(leg, 'ArmorDark', 10, caps=(False, True),
              radial=lambda i, th: .008 * gauss(i, 1.5, 1) * max(0, math.cos(th)))
    body.tube([((.066, s*.125, .58), .025, .05, blend(th, sh, .3)), ((.08, s*.125, .545), .03, .055, blend(th, sh)),
               ((.07, s*.125, .5), .022, .045, sh)], 'Armor', 10, hint=(0, 0, 1))
    body.tube([((.01, s*.125, .5), .076, .072, sh), ((.011, s*.125, .47), .082, .078, sh),
               ((.009, s*.125, .44), .074, .07, sh), ((.006, s*.125, .37), .07, .065, sh),
               ((.002, s*.125, .27), .061, .056, sh), ((0, s*.125, .17), .054, .05, blend(sh, ft, .3)),
               ((0, s*.125, .1), .058, .054, blend(sh, ft, .6))], 'Leather', 10, caps=(False, False),
              radial=lambda i, th: .009 * gauss(i, 3.4, .9) * max(0, -math.cos(th)),
              paint=lambda i, k: ('Leather', '5a4030' if i <= 1 else '6e4f3a'))
    body.tube([((-.07, s*.125, .07), .05, .058, ft), ((-.01, s*.125, .075), .058, .068, ft),
               ((.08, s*.125, .06), .045, .066, ft), ((.16, s*.125, .045), .033, .057, ft),
               ((.205, s*.125, .035), .022, .038, ft), ((.222, s*.125, .03), .008, .014, ft)],
              'Leather', 10, hint=(0, 0, 1),
              paint=lambda i, k: ('Leather', '3a2a20' if 4 <= k <= 6 else '6e4f3a'))

# Belt, buckle and a pouch on the left hip
body.tube([((0, 0, .985), .159, .202, blend('Hips', 'Spine', .3)), ((0, 0, 1.0), .162, .206, blend('Hips', 'Spine', .35)),
           ((0, 0, 1.055), .16, .203, blend('Hips', 'Spine', .55)), ((0, 0, 1.07), .156, .198, blend('Hips', 'Spine', .6))],
          'Leather', 16, caps=(False, False), paint=lambda i, k: ('Leather', '4e3828'))
body.box((.162, 0, 1.028), (.03, .075, .065), 'Gold', blend('Hips', 'Spine', .45))
body.box((.03, .2, .96), (.08, .045, .09), 'Leather', 'Hips', '6e4f3a')

# Tabard front and back, hemmed in a darker band, falling past the hips
for face_x in (1, -1):
    rows = [(1.47, .1, .175), (1.38, .115, .185), (1.26, .12, .168), (1.14, .118, .148),
            (1.0, .13, .168), (.88, .135, .168), (.76, .14, .162), (.66, .145, .156)]
    grid = []
    for z, half, depth in rows:
        x = face_x * (depth + .016 + (.012 if z < .9 else 0))
        grid.append([(x, y * half, z) for y in (-1, -.8, -.2, .2, .8, 1)])
    w = lambda r, c: 'Chest' if rows[r][0] > 1.32 else ('Spine' if rows[r][0] > 1.08 else 'Hips')
    body.sheet(grid, 'Trim', w, .014,
               paint=lambda r, c: ('Trim', 'a8a8a8' if c in (0, 4) or r == len(rows) - 2 else 'ffffff'))

# ================================================================ the gear
parts = {}


def gear(name, smooth=True):
    parts[name] = [Part(name, smooth=smooth), None]
    return parts[name][0]


def on_bone(name, bone_name):
    parts[name][1] = bone_name


# A cloth robe for casters and healers: folds deepen toward a trimmed hem
robe = gear('Robe')
robe_rings = [(1.08, .005, .158, .207, 'Hips'), (.97, .006, .17, .222, 'Hips'),
              (.82, .01, .195, .245, {'Hips': .7, 'Thigh_L': .15, 'Thigh_R': .15}),
              (.64, .014, .22, .265, {'Hips': .45, 'Thigh_L': .275, 'Thigh_R': .275}),
              (.46, .018, .245, .285, {'Hips': .35, 'Thigh_L': .325, 'Thigh_R': .325}),
              (.34, .02, .258, .296, {'Hips': .3, 'Thigh_L': .35, 'Thigh_R': .35}),
              (.3, .02, .26, .298, {'Hips': .3, 'Thigh_L': .35, 'Thigh_R': .35})]
robe.tube([((x, 0, z), a, b, w) for z, x, a, b, w in robe_rings], 'Armor', 21, caps=(False, False),
          radial=lambda i, th: .016 * (i / 6) ** 1.3 * math.sin(th * 7 + .5),
          paint=lambda i, k: ('Trim', 'ffffff') if i >= 4 else ('Armor', 'ffffff'))

# Hair: a cap with chunky locks swept back and down, and a short fringe
hair = gear('Hair')
hair.tube([((-.008, 0, 1.815), .148, .136, 'Head'), ((-.012, 0, 1.87), .146, .136, 'Head'),
           ((-.017, 0, 1.92), .126, .116, 'Head'), ((-.021, 0, 1.958), .086, .078, 'Head'),
           ((-.022, 0, 1.985), .03, .028, 'Head')], 'Hair', 18, caps=(False, True),
          skip=lambda i, k: i == 0 and (k <= 3 or k >= 15))
rnd = random.Random(11)
for j in range(14):
    th = math.radians(62 + 236 * j / 13)
    out = Vector((math.cos(th), math.sin(th), 0))
    side = Vector((-math.sin(th), math.cos(th), 0))
    back = gauss(abs(angdiff(th, math.pi)), 0, .9)
    drop = .1 + .07 * back + rnd.uniform(-.012, .012)
    start = Vector((-.015, 0, 1.91)) + out * .125
    pts = [start, start + out * .016 + Vector((0, 0, -drop * .4)), start + out * .014 + Vector((-.004, 0, -drop * .78)),
           start + out * .004 + Vector((-.006, 0, -drop))]
    hair.tube([(p, t, wdt, 'Head') for p, t, wdt in zip(pts, (.016, .015, .012, .003), (.034, .032, .024, .006))], 'Hair', 6,
              hint=tuple(out))
for j, y in enumerate((-.06, -.02, .025, .065)):
    hair.tube([((.08, y, 1.94), .012, .03, 'Head'), ((.125, y - .012, 1.9), .011, .022, 'Head'),
               ((.142, y - .02, 1.865), .003, .006, 'Head')], 'Hair', 6, hint=(0, 0, 1))
on_bone('Hair', 'Head')

# A beard along the jaw with a moustache; the game gives it to some heroes
beard = gear('Beard')
jaw = []
for j in range(9):
    a = math.radians(-78 + 156 * j / 8)
    z = 1.7 - .03 * gauss(a, 0, .7)
    r = .125 - .02 * abs(math.sin(a))
    jaw.append(((.03 + math.cos(a) * r, math.sin(a) * r * .9, z), .02 + .022 * gauss(a, 0, .6), .025, 'Head'))
beard.tube(jaw, 'Hair', 10, hint=(0, 0, 1))
for s in (-1, 1):
    beard.tube([((.152, s*.006, 1.742), .009, .009, 'Head'), ((.148, s*.03, 1.738), .01, .011, 'Head'),
                ((.134, s*.052, 1.72), .006, .006, 'Head')], 'Hair', 8, hint=(0, 0, 1))
on_bone('Beard', 'Head')

helm = gear('Helm')
helm.tube([((-.008, 0, 1.73), .162, .15, 'Head'), ((-.008, 0, 1.79), .166, .155, 'Head'),
           ((-.01, 0, 1.86), .162, .152, 'Head'), ((-.014, 0, 1.92), .14, .13, 'Head'),
           ((-.017, 0, 1.97), .1, .093, 'Head'), ((-.018, 0, 2.0), .035, .033, 'Head')],
          'Metal', 16, caps=(False, True), skip=lambda i, k: i == 0 and (k <= 2 or k >= 14),
          radial=lambda i, th: .006 * gauss(abs(angdiff(th, 0)), 0, .25) if i >= 2 else 0)
helm.tube([((-.008, 0, 1.83), .172, .16, 'Head'), ((-.008, 0, 1.86), .172, .16, 'Head')], 'DarkMetal', 16,
          caps=(False, False))
helm.box((.165, 0, 1.76), (.02, .028, .1), 'Metal', 'Head')                       # nasal
for s in (-1, 1):
    helm.box((.08, s*.155, 1.74), (.12, .02, .11), 'Metal', 'Head')              # cheek guards
helm.tube([((.12, 0, 1.98), .03, .02, 'Head'), ((0, 0, 2.03), .045, .018, 'Head'), ((-.14, 0, 1.97), .03, .016, 'Head')],
          'Trim', 8, hint=(0, 0, 1))                                               # crest
on_bone('Helm', 'Head')

crown = gear('Crown', smooth=False)
crown.tube([((-.008, 0, 1.91), .148, .138, 'Head'), ((-.008, 0, 1.97), .15, .14, 'Head')], 'Gold', 20,
           caps=(False, False))
for k in range(8):
    a = math.tau * k / 8
    p = Vector((-.008 + math.cos(a) * .15, math.sin(a) * .14, 1.965))
    t = Vector((-math.sin(a), math.cos(a), 0))
    crown.tube([(p, .02, .008, 'Head'), (p + Vector((0, 0, .05)), .006, .004, 'Head')], 'Gold', 4, hint=tuple(t))
    crown.ball(p + Vector((0, 0, -.02)) + Vector((math.cos(a), math.sin(a), 0)) * .006, .012, 'Gem', 'Head')
on_bone('Crown', 'Head')

# A deep hood that frames the face and drapes over the shoulders to a point behind
hood = gear('Hood')
hood.tube([((-.04, 0, 1.56), .22, .3, 'Head'), ((-.03, 0, 1.62), .19, .21, 'Head'),
           ((-.02, 0, 1.7), .17, .17, 'Head'), ((-.012, 0, 1.79), .168, .162, 'Head'),
           ((-.014, 0, 1.88), .162, .155, 'Head'), ((-.03, 0, 1.96), .14, .13, 'Head'),
           ((-.07, 0, 2.02), .09, .08, 'Head'), ((-.13, 0, 2.03), .025, .025, 'Head')],
          'Hood', 16, caps=(False, True),
          skip=lambda i, k: i in (1, 2, 3) and (k <= 2 or k >= 14),
          radial=lambda i, th: .01 * math.sin(th * 5) * (1 if i <= 1 else 0),
          paint=lambda i, k: ('Hood', 'b8b8b8' if i in (1, 2, 3) and (k == 3 or k == 13) else 'ffffff'))
on_bone('Hood', 'Head')

hat = gear('Hat')
hat.tube([((0, 0, 1.875), .34, .34, 'Head'), ((0, 0, 1.895), .345, .345, 'Head'), ((-.005, 0, 1.91), .17, .165, 'Head'),
          ((-.02, 0, 2.03), .14, .132, 'Head'), ((-.05, 0, 2.17), .095, .09, 'Head'), ((-.11, 0, 2.29), .055, .05, 'Head'),
          ((-.2, 0, 2.34), .025, .024, 'Head'), ((-.27, 0, 2.31), .006, .006, 'Head')], 'Hat', 16,
         radial=lambda i, th: (-.025 * (1 - math.cos(th)) / 2 if i <= 1 else .008 * math.sin(th * 3 + i)),
         paint=lambda i, k: ('Trim', 'ffffff') if i == 2 else ('Hat', 'ffffff'))
on_bone('Hat', 'Head')

# Cape: a heavy cloth falling in folds from a collar wrapped round the shoulders
cape = gear('Cape')
cape_grid = []
for r in range(8):
    z = 1.58 - r * .16
    fold = .025 * (r / 7) ** .8
    row = []
    for c in range(9):
        y = (-1 + 2 * c / 8) * (.25 + .07 * r / 7)
        x = -.2 - .03 * (r / 7) + .045 * (abs(y) / .25) ** 2 * (1 - r / 7) * 2 - fold * math.cos(y * 26)
        row.append((x, y, z))
    cape_grid.append(row)
cape.sheet(cape_grid, 'Cape', 'Cape', .02, paint=lambda r, c: ('Cape', 'b0b0b0' if r == 6 else 'ffffff'))
for s in (-1, 1):
    cape.ball((-.08, s*.19, 1.56), .025, 'Gold', 'Cape')
on_bone('Cape', 'Cape')

# Weapons are built along +X from the grip, then tilted up and placed in the hand.
GRIP_R = Vector((.05, -.366, .88))
GRIP_L = Vector((.05, .366, .88))


def held(part, grip, tilt_deg, roll=0):
    tilt = Matrix.Rotation(math.radians(-tilt_deg), 3, 'Y') @ Matrix.Rotation(math.radians(roll), 3, 'X')
    for i, p in enumerate(part.verts):
        part.verts[i] = tuple(grip + tilt @ Vector(p))


def blade(part, start, length, width, thick, w, material='Steel'):
    """A diamond-section blade along +X with a short taper to the point."""
    part.tube([((start, 0, 0), width, thick, w), ((start + length * .82, 0, 0), width * .9, thick, w),
               ((start + length * .96, 0, 0), width * .35, thick * .6, w), ((start + length, 0, 0), .002, .002, w)],
              material, 4, hint=(0, 0, 1))


sword = gear('Sword', smooth=False)
sword.tube([((-.12, 0, 0), .02, .02, 'Hand_R'), ((.065, 0, 0), .021, .021, 'Hand_R')], 'Leather', 8, hint=(0, 0, 1),
           paint=lambda i, k: ('Leather', '3a2a20'))
sword.tube([((.07, 0, -.11), .016, .02, 'Hand_R'), ((.085, 0, 0), .022, .026, 'Hand_R'), ((.07, 0, .11), .016, .02, 'Hand_R')],
           'Gold', 6, hint=(1, 0, 0))
blade(sword, .09, .86, .036, .009, 'Hand_R')
sword.ball((-.14, 0, 0), .026, 'Gold', 'Hand_R')
held(sword, GRIP_R, 20)
on_bone('Sword', 'Hand_R')

dagger = gear('Dagger', smooth=False)
dagger.tube([((-.08, 0, 0), .018, .018, 'Hand_R'), ((.05, 0, 0), .019, .019, 'Hand_R')], 'Leather', 8, hint=(0, 0, 1),
            paint=lambda i, k: ('Leather', '3a2a20'))
dagger.box((.06, 0, 0), (.025, .03, .13), 'DarkMetal', 'Hand_R')
blade(dagger, .07, .36, .026, .007, 'Hand_R')
held(dagger, GRIP_R, 20)
on_bone('Dagger', 'Hand_R')

axe = gear('Axe', smooth=False)
axe.tube([((-.22, 0, 0), .024, .024, 'Hand_R'), ((.74, 0, 0), .026, .026, 'Hand_R')], 'Wood', 8, hint=(0, 0, 1))
axe.sheet([[(.58, -.03, 0), (.62, -.08, 0), (.66, -.17, 0), (.7, -.24, 0)],
           [(.68, -.03, 0), (.7, -.08, 0), (.74, -.17, 0), (.79, -.27, 0)],
           [(.78, -.03, 0), (.82, -.09, 0), (.88, -.18, 0), (.9, -.25, 0)]], 'Steel', 'Hand_R', .022,
          paint=lambda r, c: ('Steel', 'ffffff'))
axe.tube([((.66, 0, 0), .05, .035, 'Hand_R'), ((.8, 0, 0), .05, .035, 'Hand_R')], 'DarkMetal', 6, hint=(0, 0, 1))
held(axe, GRIP_R, 20, roll=-90)
on_bone('Axe', 'Hand_R')

mace = gear('Mace', smooth=False)
mace.tube([((-.16, 0, 0), .022, .022, 'Hand_R'), ((.62, 0, 0), .027, .027, 'Hand_R')], 'Wood', 8, hint=(0, 0, 1))
mace.tube([((.58, 0, 0), .04, .04, 'Hand_R'), ((.64, 0, 0), .085, .085, 'Hand_R'), ((.74, 0, 0), .09, .09, 'Hand_R'),
           ((.8, 0, 0), .05, .05, 'Hand_R'), ((.82, 0, 0), .01, .01, 'Hand_R')], 'DarkMetal', 10, hint=(0, 0, 1))
for k in range(6):
    a = math.tau * k / 6
    d = Vector((0, math.cos(a), math.sin(a)))
    mace.tube([(Vector((.69, 0, 0)) + d * .07, .03, .012, 'Hand_R'), (Vector((.69, 0, 0)) + d * .14, .004, .003, 'Hand_R')],
              'Steel', 4, hint=(1, 0, 0))
held(mace, GRIP_R, 20)
on_bone('Mace', 'Hand_R')

staff = gear('Staff', smooth=False)
staff.tube([((0, 0, -.75), .028, .028, 'Hand_R'), ((.01, 0, 0), .033, .033, 'Hand_R'), ((0, 0, .85), .036, .036, 'Hand_R'),
            ((0, 0, .95), .05, .05, 'Hand_R')], 'Wood', 8, radial=lambda i, th: .004 * math.sin(th * 3 + i * 2))
for k in range(3):
    a = math.tau * k / 3
    staff.tube([((math.cos(a) * .04, math.sin(a) * .04, .93), .012, .012, 'Hand_R'),
                ((math.cos(a) * .07, math.sin(a) * .07, 1.05), .01, .01, 'Hand_R'),
                ((math.cos(a) * .035, math.sin(a) * .035, 1.18), .006, .006, 'Hand_R')], 'Wood', 6)
staff.tube([((0, 0, .98), .02, .02, 'Hand_R'), ((0, 0, 1.06), .062, .062, 'Hand_R'), ((0, 0, 1.13), .05, .05, 'Hand_R'),
            ((0, 0, 1.18), .008, .008, 'Hand_R')], 'Gem', 6)
for i, p in enumerate(staff.verts):
    staff.verts[i] = tuple(GRIP_R + Vector(p))
on_bone('Staff', 'Hand_R')

bow = gear('Bow', smooth=False)
arc = [(math.cos(t) * .1 - .1 + .015 * math.sin(t * 3) ** 2, 0, math.sin(t) * .62)
       for t in [math.pi * (-.45 + .9 * j / 12) for j in range(13)]]
bow.tube([((x, y, z), .02 if abs(z) > .12 else .03, .016 if abs(z) > .12 else .026, 'Hand_L') for x, y, z in arc],
         'Wood', 6, hint=(0, 1, 0), paint=lambda i, k: ('Leather', '3a2a20') if 5 <= i <= 6 else ('Wood', 'ffffff'))
bow.tube([((arc[0][0], 0, arc[0][2]), .003, .003, 'Hand_L'), ((arc[-1][0], 0, arc[-1][2]), .003, .003, 'Hand_L')],
         'String', 4, hint=(1, 0, 0))
for i, p in enumerate(bow.verts):
    bow.verts[i] = tuple(GRIP_L + Vector(p))
on_bone('Bow', 'Hand_L')

shield = gear('Shield', smooth=False)
outline = [(-.24, .2), (.24, .2), (.25, -.05), (.17, -.25), (0, -.36), (-.17, -.25), (-.25, -.05)]
cols = 7
grid = [[(.04 + outline[c][0] * f, .47 - .05 * (outline[c][0] * f / .25) ** 2, 1.12 + outline[c][1] * f)
         for c in list(range(cols)) + [0]] for f in (1.0, .66, .33, .02)]
shield.sheet(grid, 'Trim', 'Forearm_L', .035, paint=lambda r, c: ('Steel', 'ffffff') if r == 0 else ('Trim', 'ffffff'))
shield.tube([((.04, .49, 1.12), .07, .07, 'Forearm_L'), ((.04, .515, 1.12), .055, .055, 'Forearm_L'),
             ((.04, .53, 1.12), .01, .01, 'Forearm_L')], 'Gold', 12)
on_bone('Shield', 'Forearm_L')

# ---------------------------------------------------------- monster costume
# Pieces worn only by the humanoid monsters, so outlaws, cultists and fallen knights
# don't share one silhouette.

# Mask: a cloth scarf wrapped over the nose and mouth, knotted behind with two tails
mask = gear('Mask')
mask.tube([((.0, 0, 1.6), .085, .095, blend('Chest', 'Neck', .7)), ((.02, 0, 1.655), .125, .12, blend('Neck', 'Head')),
           ((.022, 0, 1.7), .152, .132, 'Head'), ((.02, 0, 1.74), .166, .14, 'Head'),
           ((.016, 0, 1.775), .172, .146, 'Head'), ((.012, 0, 1.79), .165, .145, 'Head')],
          'Hood', 16, caps=(False, False),
          radial=lambda i, th: .006 * math.sin(th * 6 + i) + .012 * gauss(abs(angdiff(th, 0)), 0, .35) * (i >= 3),
          paint=lambda i, k: ('Hood', 'b0b0b0' if i == 5 else 'ffffff'))
mask.ball((-.15, 0, 1.75), .028, 'Hood', 'Head')
for s in (-1, 1):
    mask.sheet([[(-.155, s * .01, 1.75), (-.155, s * .045, 1.75)],
                [(-.18, s * .02, 1.66), (-.178, s * .055, 1.665)],
                [(-.2, s * .03, 1.56), (-.198, s * .06, 1.575)]], 'Hood', 'Head', .008)
on_bone('Mask', 'Head')

# Mantle: a shaggy fur collar over the shoulders, the mark of a chieftain
mantle = gear('Mantle')
mantle.tube([((-.01, 0, 1.39), .2, .33, 'Chest'), ((-.01, 0, 1.47), .205, .35, 'Chest'),
             ((-.01, 0, 1.54), .18, .3, 'Chest'), ((-.005, 0, 1.6), .12, .17, blend('Chest', 'Neck', .4)),
             ((0, 0, 1.63), .09, .11, blend('Chest', 'Neck', .6))], 'Leather', 20, caps=(False, False),
            radial=lambda i, th: (.022 * abs(math.sin(th * 9 + i * 1.3)) + .01 * math.sin(th * 23)) * (1 if i < 4 else .4),
            paint=lambda i, k: ('Leather', ('8a7a66', 'a8987e', 'bcae94', 'a49680', '8c7c68')[i]))
for s in (-1, 1):
    mantle.ball((.17, s * .09, 1.5), .03, 'Gold', 'Chest')
on_bone('Mantle', 'Chest')

# Quiver: a leather tube slung across the back, arrows over the right shoulder
quiver = gear('Quiver', smooth=False)
q_bottom, q_top = Vector((-.235, .12, .97)), Vector((-.27, -.15, 1.5))
q_axis = (q_top - q_bottom).normalized()
quiver.tube([(q_bottom, .058, .058, 'Spine'), (q_bottom + q_axis * .02, .066, .066, 'Spine'),
             (q_top - q_axis * .03, .07, .07, 'Chest'), (q_top, .064, .064, 'Chest')], 'Leather', 10,
            caps=(True, False), hint=(1, 0, 0),
            paint=lambda i, k: ('Leather', '4a3424' if i in (0, 2) else '8a6440'))
for j, (dx, dy) in enumerate(((.015, .01), (-.015, .012), (0, -.015), (.02, -.01), (-.02, -.005))):
    base = q_top + Vector((dx, dy, 0)) - q_axis * .1
    tip = base + q_axis * (.32 + .025 * j)
    quiver.tube([(base, .005, .005, 'Chest'), (tip, .005, .005, 'Chest')], 'Wood', 4, hint=(1, 0, 0))
    quiver.sheet([[tip - q_axis * .09, tip - q_axis * .015],
                  [tip - q_axis * .08 + Vector((0, 0, .022)), tip + Vector((0, 0, .016))]], 'Trim', 'Chest', .004)
strap = [(q_top + Vector((.02, 0, .0)), 'Chest'), (Vector((.05, -.17, 1.56)), 'Chest'), (Vector((.165, -.05, 1.38)), 'Chest'),
         (Vector((.16, .1, 1.18)), 'Spine'), (Vector((.06, .19, 1.05)), 'Spine'), (q_bottom + Vector((.03, 0, .02)), 'Spine')]
quiver.tube([(p, .012, .004, w) for p, w in strap], 'Leather', 4, caps=(False, False),
            paint=lambda i, k: ('Leather', '3a2a20'))
on_bone('Quiver', 'Chest')

# Tatters: a cloak torn into ragged strips of different lengths
tatters = gear('Tatters', smooth=False)
rnd = random.Random(7)
for j in range(8):
    y0, y1 = -.27 + .54 * j / 8, -.27 + .54 * (j + 1) / 8 - .008
    drop = rnd.uniform(.55, 1.05)
    rows = []
    for r in range(5):
        t = r / 4
        z = 1.57 - drop * t
        x = -.19 - .05 * t + .04 * (abs((y0 + y1) / 2) / .27) ** 2 * (1 - t) * 2 - .012 * math.sin(j * 2.1 + r)
        nar = .3 * t * t
        rows.append([(x, y0 + (y1 - y0) * nar / 2, z), (x, y1 - (y1 - y0) * nar / 2, z)])
    tatters.sheet(rows, 'Hood', 'Cape', .012, paint=lambda r, c: ('Hood', 'a0a0a0' if r >= 3 else 'ffffff'))
on_bone('Tatters', 'Cape')

# Pauldrons: heavy shoulder plates, each with a row of spikes
pauldrons = gear('Pauldrons', smooth=False)
for s, side in ((-1, 'R'), (1, 'L')):
    bone_w = {f'UpperArm_{side}': .7, 'Chest': .3}
    c = Vector((0, s * .3, 0))
    pauldrons.tube([(c + Vector((0, s * .02, 1.38)), .13, .11, bone_w), (c + Vector((0, s * .01, 1.46)), .14, .12, bone_w),
                    (c + Vector((0, 0, 1.54)), .12, .1, bone_w), (c + Vector((0, -s * .02, 1.6)), .07, .06, bone_w),
                    (c + Vector((0, -s * .03, 1.62)), .02, .02, bone_w)], 'Metal', 10, caps=(False, True),
                   paint=lambda i, k: ('Trim', 'ffffff') if i == 0 else ('Metal', 'ffffff'))
    for k, dx in enumerate((-.07, 0, .07)):
        base = c + Vector((dx, s * .03, 1.56 - abs(dx) * .4))
        pauldrons.tube([(base, .025, .025, bone_w), (base + Vector((0, s * .05, .1 - abs(dx) * .3)), .003, .003, bone_w)],
                       'DarkMetal', 4)

# Lantern: a little caged lamp hung from the belt, burning in the wearer's colour
lantern = gear('Lantern', smooth=False)
lc = Vector((.07, .33, .86))
lantern.tube([(Vector((.05, .22, 1.03)), .006, .006, 'Hips'), (lc + Vector((0, 0, .17)), .006, .006, 'Hips'),
              (lc + Vector((0, 0, .1)), .006, .006, 'Hips')], 'DarkMetal', 4)
lantern.tube([(lc + Vector((0, 0, .1)), .04, .04, 'Hips'), (lc + Vector((0, 0, .075)), .058, .058, 'Hips')], 'DarkMetal', 8,
             caps=(True, True))
lantern.ball(lc, .045, 'Gem', 'Hips', squash=(1, 1, 1.3))
for k in range(4):
    a = math.tau * (k + .5) / 4
    d = Vector((math.cos(a), math.sin(a), 0)) * .055
    lantern.tube([(lc + d + Vector((0, 0, .075)), .004, .004, 'Hips'), (lc + d + Vector((0, 0, -.06)), .004, .004, 'Hips')],
                 'DarkMetal', 4)
lantern.tube([(lc + Vector((0, 0, -.06)), .058, .058, 'Hips'), (lc + Vector((0, 0, -.08)), .04, .04, 'Hips')], 'DarkMetal', 8)
on_bone('Lantern', 'Hips')

# ================================================================= armature
rig = make_rig(scene, bones)


def grain_tile():
    """A tiling grain: fine fibres and a little mottling, so cloth, leather and metal aren't flat."""
    rng = random.Random(23)
    size = 128
    px = [rng.uniform(.88, .94) for _ in range(size * size)]
    for _ in range(26):
        cx, cy, rad, sh = rng.randrange(size), rng.randrange(size), rng.uniform(8, 22), rng.uniform(.9, 1.04)
        for y in range(int(cy - rad), int(cy + rad)):
            for x in range(int(cx - rad), int(cx + rad)):
                d = math.hypot(x - cx, y - cy) / rad
                if d < 1:
                    i = (y % size) * size + x % size
                    px[i] *= 1 + (sh - 1) * (1 - d * d)
    for _ in range(1500):
        x, y = rng.randrange(size), rng.randrange(size)
        length = rng.randrange(3, 10)
        shade = rng.choice((.8, .86, 1.0, 1.04))
        horizontal = rng.random() < .5
        for d in range(length):
            i = ((y + (0 if horizontal else d)) % size) * size + (x + (d if horizontal else 0)) % size
            px[i] += (shade - px[i]) * .5
    tile = bpy.data.images.new('Grain', width=size, height=size, alpha=False)
    tile.pixels.foreach_set([c for v in px for c in (min(v, 1), min(v, 1), min(v, 1), 1.0)])
    tile.pack()
    return tile


grain = grain_tile()
# Dyed by the game per hero (the paint shades the dye; white takes it as is), then
# painted-in colours (leather), then plain fixed materials.
DYED = ['Armor', 'ArmorDark', 'Trim', 'Skin', 'Hair', 'Hood', 'Hat', 'Cape', 'Gem']
GRAINED = {'Armor', 'ArmorDark', 'Trim', 'Hood', 'Hat', 'Cape', 'Leather', 'Hair'}
# The game has no reflections to show, so metals stay mostly diffuse to keep their colour.
FIXED = {'Gold': ('d4af37', .4, .3), 'Metal': ('a8adb5', .45, .3), 'DarkMetal': ('4a4d55', .5, .25),
         'Steel': ('d7dce2', .35, .3), 'Wood': ('6a4a2c', .8, 0), 'EyeWhite': ('eeeae4', .4, 0),
         'Iris': ('2b1d14', .3, 0), 'String': ('e8dcc0', .9, 0)}
materials = {}
for name in DYED + ['Leather'] + list(FIXED):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    hexc, rough, metal = FIXED.get(name, ('ffffff', .82, 0))
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if name in FIXED:
        bsdf.inputs['Base Color'].default_value = (*[(int(hexc[i:i+2], 16) / 255) ** 2.2 for i in (0, 2, 4)], 1)
    else:
        colour = m.node_tree.nodes.new('ShaderNodeVertexColor')
        colour.layer_name = 'Paint'
        out = colour.outputs['Color']
        if name in GRAINED:
            tex = m.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = grain
            mix = m.node_tree.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            m.node_tree.links.new(out, mix.inputs[6])
            m.node_tree.links.new(tex.outputs['Color'], mix.inputs[7])
            out = mix.outputs[2]
        m.node_tree.links.new(out, bsdf.inputs['Base Color'])
    materials[name] = m


build_mesh(scene, rig, materials, body)
for name, (part, bone_name) in parts.items():
    build_mesh(scene, rig, materials, part, bone_name)

# ================================================================ animation


animate(scene, rig)
destination = Path(__file__).resolve().parents[1] / 'src/assets/hero.glb'
export(destination)
