"""Original Realmfall frost troll: hunched and long-armed, with a heavy brow, tusks and a shaggy mane.

Build with Blender 4.3.2 (see the README). Built with art/lib/brute.py: skin takes
the monster's colour, and the loincloth, fur and hair take its second colour.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.brute import Build, brute


def mottling(b, at):
    """Dark patches of hide, with smaller raised warts clustered along their edges."""
    def spot(x, y, z, radius, depth, bone):
        b.column([(z - radius, depth * .45, radius * .4, bone),
                  (z, depth, radius, bone),
                  (z + radius, depth * .4, radius * .47, bone)],
                 (2, '617b80'), x=x, y=y, sides=7)

    for side, upper, _, shoulder, _, _ in at['arms']:
        x, y, z = shoulder
        spot(x + .135, y + side * .107, z + .006, .047, .017, upper)
        spot(x + .137, y + side * .137, z + .018, .021, .019, upper)
        spot(x + .129, y + side * .16, z - .044, .022, .021, upper)
        spot(x + .124, y + side * .135, z - .076, .013, .019, upper)
        spot(x - .13, y + side * .075, z + .023, .047, .024, upper)
        spot(x - .13, y + side * .115, z - .021, .024, .022, upper)
        spot(-.02, side * .15, at['neck_z'] - .185, .043, .027, 'Chest')
        spot(-.037, side * .14, at['neck_z'] - .248, .026, .024, 'Chest')


brute(Build('FrostTroll', hunch=.30, shoulders=.29, belly=1.1, arm=1.3, leg=.88, head=1.15,
            hands=1.5, limb_bulk=.76, knee_forward=.048, paunch=.085, nose='long', ears='ragged',
            tusks=True, crest=True, sway=2.6, seed=83, extra=mottling), 'src/assets/frost-troll.glb')
