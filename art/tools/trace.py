#!/usr/bin/env python3
"""Measure a three-view costume study for `Costume` in art/lib/fitted.py.

Plain Python 3 with Pillow; it does not need Blender. See art/README.md.

    python3 art/tools/trace.py runs art/textures/cleric.jpg --every 8
    python3 art/tools/trace.py runs art/textures/cleric.jpg --rows 62,68,76
    python3 art/tools/trace.py overlay art/textures/cleric.jpg rows.txt out.png
    python3 art/tools/trace.py overlay art/textures/cleric.jpg art/cleric.py out.png
    python3 art/tools/trace.py selftest

Everything is measured on the 620 by 413 grid the scripts use, whatever the
file's real size. Coordinates increase down and right.

The atlases have a pale, streaky fringe round each figure: the painted edge
smeared outwards about ten grid units, so the texture never samples the white
background. A colour test cannot tell the fringe from pale cloth, but the
fringe has the same width all round, so the tool finds everything that is not
white and then trims that width off the outline. Two things follow:

- A gap narrower than twice the fringe (between an arm and the body, or
  between the legs) is filled by the fringe and reads as one run. Where parts
  touch on the painting, they are one run anyway. Split such a run by eye,
  with `overlay`.
- The fringe runs off the top and bottom of every existing atlas, so crown
  and sole are found from colour instead: down the middle of each head, the
  fringe repeats the colour of the painted edge it was smeared from, so the
  crown is where that colour first changes. Soles are found the same way,
  up from the bottom of each foot.
"""
import argparse
import math
import re
import sys
from collections import deque
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw
except ImportError:  # pragma: no cover - explained to the person running it
    sys.exit('trace.py needs Pillow: python3 -m pip install --user Pillow')

GRID_W, GRID_H = 620, 413
LUMINANCE = 225   # a background pixel is brighter than this (0-255)
SATURATION = .12  # and less saturated than this (0-1)
FRINGE = 10       # width of the smeared fringe, in grid units
CLOSE = 2         # gaps in the fringe narrower than this are bridged before trimming
COLOUR_STEP = 40  # summed RGB change that ends the fringe when finding crown and sole

ART = Path(__file__).resolve().parent.parent
CLERIC = ART / 'textures/cleric.jpg'


class Study:
    """A costume study: the figure's outline on the grid and its three views."""

    def __init__(self, path, luminance=LUMINANCE, saturation=SATURATION, fringe=FRINGE):
        self.path = Path(path)
        self.image = Image.open(path).convert('RGB')
        self.width, self.height = self.image.size
        self.fringe = fringe
        self.painted = self._painted(luminance, saturation)
        if sum(self.painted) > .85 * GRID_W * GRID_H:
            raise SystemExit(f'{self.path}: most of the image is not white background, so it '
                             'is not a three-view study (or --luminance and --saturation are off).')
        self.figure = self._trim(self.painted, fringe)
        self.views = self._views()
        self.crown = self._crown()
        self.sole = self._sole()
        # Above the crown and below the sole is only fringe running off the image.
        for y in list(range(self.crown)) + list(range(self.sole + 1, GRID_H)):
            self.figure[y * GRID_W:(y + 1) * GRID_W] = bytes(GRID_W)
        self.centres = [self._head_centre(self.views[0]), self._head_centre(self.views[1]),
                        self._centre(self.views[2])]

    # Outline -----------------------------------------------------------

    def _painted(self, luminance, saturation):
        """Grid cells that are mostly not background, with enclosed holes filled."""
        light = self.image.convert('L').point(lambda v: 255 if v > luminance else 0)
        grey = self.image.convert('HSV').getchannel('S').point(
            lambda v: 255 if v < saturation * 255 else 0)
        paint = ImageChops.invert(ImageChops.multiply(light, grey))
        cells = paint.resize((GRID_W, GRID_H), Image.BOX).point(lambda v: 1 if v >= 128 else 0)
        mask = bytearray(cells.tobytes())
        # Background that the outside cannot reach is a highlight inside the figure.
        outside = bytearray(GRID_W * GRID_H)
        queue = deque(i for i in range(GRID_W * GRID_H)
                      if not mask[i] and (i < GRID_W or i >= GRID_W * (GRID_H - 1)
                                          or i % GRID_W in (0, GRID_W - 1)))
        for i in queue:
            outside[i] = 1
        while queue:
            i = queue.popleft()
            x = i % GRID_W
            for j in (i - GRID_W, i + GRID_W, i - 1 if x else -1, i + 1 if x < GRID_W - 1 else -1):
                if 0 <= j < GRID_W * GRID_H and not mask[j] and not outside[j]:
                    outside[j] = 1
                    queue.append(j)
        return bytearray(0 if outside[i] else 1 for i in range(GRID_W * GRID_H))

    @staticmethod
    def _trim(mask, width, close=CLOSE):
        """Cells further than `width` from the background. The fringe's paler streaks fall
        below the background threshold here and there, so gaps narrower than `close` are
        bridged first. Off the image counts as figure: the fringe, not the figure, runs off."""
        gaps = squared_distance(bytearray(1 - v for v in mask))
        bridged = bytearray(1 if v or gaps[i] <= close * close else 0 for i, v in enumerate(mask))
        inside = squared_distance(bridged)
        limit = (width + close) ** 2
        return bytearray(1 if d > limit else 0 for d in inside)

    def _views(self):
        """The three widest groups of columns, separated by empty columns."""
        filled = [any(self.figure[y * GRID_W + x] for y in range(GRID_H)) for x in range(GRID_W)]
        spans, x = [], 0
        while x < GRID_W:
            if filled[x]:
                start = x
                while x < GRID_W and filled[x]:
                    x += 1
                spans.append((start, x - 1))
            else:
                x += 1
        height = [sum(self.figure[y * GRID_W + x] for y in range(GRID_H)) for x in range(GRID_W)]
        while 0 < len(spans) < 3:
            # Two views touch (a hand reaching a cape, say): split the widest group at
            # its thinnest column, away from its ends.
            a, b = max(spans, key=lambda s: s[1] - s[0])
            inner = range(a + (b - a) // 4, b - (b - a) // 4 + 1)
            cut = min(inner, key=lambda x: (height[x], abs(x - (a + b) / 2)))
            spans.remove((a, b))
            spans += [(a, cut - 1), (cut + 1, b)]
        if len(spans) < 3:
            raise SystemExit(f'{self.path}: found no figures. Check --luminance and --saturation.')
        spans.sort(key=lambda s: s[1] - s[0], reverse=True)
        return sorted(spans[:3])

    def _head_centre(self, view):
        """Front and back: the middle of the head, a little below the crown."""
        found = self._runs_in(min(GRID_H - 1, self.crown + 18), view)
        if not found:
            return self._centre(view)
        middle = (view[0] + view[1]) / 2
        a, b = min(found, key=lambda r: abs((r[0] + r[1]) / 2 - middle))
        return round((a + b) / 2)

    def _centre(self, view):
        """Side: the middle of the view's widest extent, where chest and pack, or toes and
        heels, balance about the body's axis. This is a judgement; check it with overlay."""
        a, b = view
        xs = [x for x in range(a, b + 1) if any(self.figure[y * GRID_W + x] for y in range(GRID_H))]
        return round((xs[0] + xs[-1]) / 2)

    # Crown and sole ----------------------------------------------------

    def _pixel_column(self, gx, rows):
        """Mean colour of a three-pixel-wide strip at grid column gx, for each image row."""
        px = self.image.load()
        x = min(self.width - 2, max(1, round((gx + .5) * self.width / GRID_W)))
        return [tuple(sum(px[x + d, y][c] for d in (-1, 0, 1)) / 3 for c in range(3)) for y in rows]

    def _edge(self, gx, downwards):
        """Grid row where the fringe's repeated colour first changes, walking in from the
        top or bottom edge of the image along column gx."""
        rows = range(self.height) if downwards else range(self.height - 1, -1, -1)
        colours = self._pixel_column(gx, rows)
        start = colours[0]
        for i, c in enumerate(colours):
            if sum(abs(c[k] - start[k]) for k in range(3)) > COLOUR_STEP:
                y = i if downwards else self.height - 1 - i
                return (y + .5) * GRID_H / self.height
        return None

    def _runs_in(self, y, view):
        return runs(self.figure, y, *view)

    def _crown(self):
        """Top of the head: the highest of the three views."""
        tops = []
        for view in self.views:
            row = self._first_row(view, 1)
            # The head is the narrowest part near the top; walk down its middle.
            centre = sum(sum(r) / 2 for r in self._runs_in(row, view)[:1])
            edge = self._edge(round(centre), True)
            if edge is not None:
                tops.append(edge)
        return round(min(tops)) if tops else 0

    def _sole(self):
        """Bottom of the feet: the lowest foot in any view."""
        bottoms = []
        for view in self.views:
            row = self._first_row(view, -1)
            for a, b in self._runs_in(row, view):
                edge = self._edge(round((a + b) / 2), False)
                if edge is not None:
                    bottoms.append(edge)
        return round(max(bottoms)) if bottoms else GRID_H - 1

    def _first_row(self, view, step):
        """First row from the top (step 1) or bottom (step -1) with figure in the view,
        moved half a fringe inwards, where the trimmed outline is reliable."""
        ys = range(GRID_H) if step > 0 else range(GRID_H - 1, -1, -1)
        for y in ys:
            if self._runs_in(y, view):
                return min(GRID_H - 1, max(0, y + step * self.fringe))
        raise SystemExit(f'{self.path}: a view is empty')

    # Output ------------------------------------------------------------

    def costume(self):
        return (f'front={self.centres[0]}, back={self.centres[1]}, side={self.centres[2]}, '
                f'crown={self.crown}, sole={self.sole}')

    def line(self, y):
        parts = [f'y={y:<4}']
        for name, view in zip(('front', 'back', 'side'), self.views):
            found = self._runs_in(y, view)
            parts.append(f'{name}: ' + (' '.join(f'{a}-{b}' for a, b in found) or '-'))
        return '  '.join(parts)


def squared_distance(mask):
    """Squared distance from each grid cell to the nearest cell where mask is 0, with
    nothing beyond the edge of the grid (Felzenszwalb and Huttenlocher's exact transform)."""
    far = 1e12

    def line(f):
        n = len(f)
        d, v, z = [0.0] * n, [0] * n, [0.0] * (n + 1)
        k, z[0], z[1] = 0, -far, far
        for q in range(1, n):
            while True:
                s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
                if s > z[k]:
                    break
                k -= 1
            k += 1
            v[k], z[k], z[k + 1] = q, s, far
        k = 0
        for q in range(n):
            while z[k + 1] < q:
                k += 1
            d[q] = (q - v[k]) ** 2 + f[v[k]]
        return d

    cols = [line([far if mask[y * GRID_W + x] else 0.0 for y in range(GRID_H)]) for x in range(GRID_W)]
    out = [0.0] * (GRID_W * GRID_H)
    for y in range(GRID_H):
        out[y * GRID_W:(y + 1) * GRID_W] = line([cols[x][y] for x in range(GRID_W)])
    return out


def runs(mask, y, a, b):
    """Runs of figure cells on row y between columns a and b, left to right."""
    out, x, base = [], a, y * GRID_W
    while x <= b:
        if mask[base + x]:
            start = x
            while x <= b and mask[base + x]:
                x += 1
            out.append((start, x - 1))
        else:
            x += 1
    return out


# Rows files ------------------------------------------------------------

ROW = re.compile(r'\(?\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)?')


def read_rows(path):
    """Groups of (y, left, right, near, far) rows.

    A text file has one row per line; a blank line or a line starting with #
    starts a new group, drawn in a new colour. A costume script (.py) gives one
    group per list of rows in it, so `overlay` can check a script directly.
    """
    text = Path(path).read_text()
    if str(path).endswith('.py'):
        groups = [[tuple(map(int, m.groups())) for m in ROW.finditer(body)]
                  for body in re.findall(r'\[([^\[\]]*)\]', text)]
        return [g for g in groups if g]
    groups, current = [], []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'):
            if current:
                groups.append(current)
            current = []
            continue
        found = [tuple(map(int, m.groups())) for m in ROW.finditer(line)]
        if not found:
            raise SystemExit(f'{path}: cannot read row {line!r}; expected y,left,right,near,far')
        current.extend(found)
    if current:
        groups.append(current)
    return groups


def script_frame(path):
    """front, back, side, crown and sole from a script's Costume(...) call, if it has one."""
    m = re.search(r'Costume\([^)]*?front=(\d+),\s*back=(\d+),\s*side=(\d+),\s*crown=(\d+),\s*sole=(\d+)',
                  Path(path).read_text())
    return tuple(map(int, m.groups())) if m else None


COLOURS = [(230, 25, 75), (60, 180, 75), (0, 130, 200), (245, 130, 48), (145, 30, 180),
           (70, 200, 220), (240, 50, 230), (128, 128, 0), (0, 0, 128), (170, 110, 40)]


def overlay(atlas, rows_path, out, mirror=False, outline=False):
    study = Study(atlas)
    groups = read_rows(rows_path)
    frame = script_frame(rows_path) if str(rows_path).endswith('.py') else None
    front, back, side, crown, sole = frame or (*study.centres, study.crown, study.sole)
    image = study.image.copy()
    draw = ImageDraw.Draw(image)
    sx, sy = study.width / GRID_W, study.height / GRID_H
    guide = (120, 120, 120)
    for x in (front, back, side):
        draw.line([(x * sx, 0), (x * sx, study.height)], fill=guide, width=1)
    for y in (crown, sole):
        draw.line([(0, y * sy), (study.width, y * sy)], fill=guide, width=1)
    if outline:
        # The outline `runs` measures, one dot per grid cell on its edge.
        fig = study.figure
        for y in range(1, GRID_H - 1):
            for x in range(1, GRID_W - 1):
                i = y * GRID_W + x
                if fig[i] and not (fig[i - 1] and fig[i + 1] and fig[i - GRID_W] and fig[i + GRID_W]):
                    cx, cy = (x + .5) * sx, (y + .5) * sy
                    draw.rectangle([cx - 1, cy - 1, cx + 1, cy + 1], fill=(20, 20, 20))
    width = max(2, round(sy))
    for i, group in enumerate(groups):
        colour = COLOURS[i % len(COLOURS)]
        for y, left, right, near, far in group:
            py = (y + .5) * sy
            spans = [(left, right), (near, far)]
            if mirror:
                spans.append((2 * front - right, 2 * front - left))
            for a, b in spans:
                draw.line([(a * sx, py), ((b + 1) * sx, py)], fill=colour, width=width)
                for x in (a, b + 1):
                    draw.line([(x * sx, py - 3 * width), (x * sx, py + 3 * width)], fill=colour, width=width)
    image.save(out)
    print(f'{out}: {sum(map(len, groups))} rows in {len(groups)} colours over {atlas}')


# Commands --------------------------------------------------------------

def cmd_runs(args):
    study = Study(args.atlas, args.luminance, args.saturation, args.fringe)
    print(f'# {study.path.name}: {study.width}x{study.height}, measured on {GRID_W}x{GRID_H}')
    print(f'Costume(..., {study.costume()}, height=...)')
    if args.rows:
        ys = [int(v) for v in args.rows.split(',') if v.strip()]
    else:
        ys = range(0, GRID_H, args.every)
    for y in ys:
        if not 0 <= y < GRID_H:
            raise SystemExit(f'row {y} is off the {GRID_W}x{GRID_H} grid')
        print(study.line(y))


def cmd_overlay(args):
    overlay(args.atlas, args.rows, args.out, args.mirror, args.outline)


def cmd_selftest(_args):
    study = Study(CLERIC)
    failures = []

    def near(label, got, want):
        ok = abs(got - want) <= 4
        print(f'{"ok  " if ok else "FAIL"} {label}: {got} (art/cleric.py: {want})')
        if not ok:
            failures.append(label)

    for label, got, want in zip(('front', 'back', 'side', 'crown', 'sole'),
                                (*study.centres, study.crown, study.sole),
                                (117, 327, 510, 4, 409)):
        near(label, got, want)

    def has_run(y, view, a, b, label):
        found = study._runs_in(y, study.views[view])
        ok = any(abs(x - a) <= 4 and abs(z - b) <= 4 for x, z in found)
        print(f'{"ok  " if ok else "FAIL"} {label}: y={y} runs {found}, want one within 4 of {a}..{b}')
        if not ok:
            failures.append(label)

    # Rows from art/cleric.py. At y=110 the sleeves touch the surcoat on the
    # painting, so the front run is sleeve to sleeve (53..181, from the arm
    # rows either side of 110); the surcoat alone is 80..154.
    has_run(110, 0, 56, 179, 'front at y=110, sleeve to sleeve')
    has_run(110, 2, 480, 550, 'side at y=110, surcoat')
    has_run(344, 0, 61, 86, 'front at y=344, right boot')
    has_run(344, 0, 139, 164, 'front at y=344, left boot')
    if failures:
        raise SystemExit(f'{len(failures)} check(s) failed')
    print('selftest passed')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('runs', help='print the figure runs on each scanline')
    p.add_argument('atlas')
    which = p.add_mutually_exclusive_group()
    which.add_argument('--every', type=int, default=8, help='print every Nth scanline (default 8)')
    which.add_argument('--rows', help='comma-separated scanlines to print instead')
    p.add_argument('--luminance', type=float, default=LUMINANCE,
                   help=f'background is brighter than this, 0-255 (default {LUMINANCE})')
    p.add_argument('--saturation', type=float, default=SATURATION,
                   help=f'and less saturated than this, 0-1 (default {SATURATION})')
    p.add_argument('--fringe', type=float, default=FRINGE,
                   help=f'grid units trimmed off the outline (default {FRINGE}; 0 keeps the fringe)')
    p.set_defaults(run=cmd_runs)
    p = sub.add_parser('overlay', help='draw traced rows over the atlas')
    p.add_argument('atlas')
    p.add_argument('rows', help='text file of y,left,right,near,far rows, or a costume script')
    p.add_argument('out', help='image to write, e.g. out.png')
    p.add_argument('--mirror', action='store_true',
                   help='also draw each front row mirrored about the front centre line')
    p.add_argument('--outline', action='store_true',
                   help='also draw the outline that runs measures, with the fringe trimmed off')
    p.set_defaults(run=cmd_overlay)
    p = sub.add_parser('selftest', help=f'check detection on {CLERIC.relative_to(ART.parent)}')
    p.set_defaults(run=cmd_selftest)
    args = parser.parse_args(argv)
    args.run(args)


if __name__ == '__main__':
    main()
