# Fitted costumes

Most hero classes are *fitted costumes*. A Blender script reads rows measured
from a painted three-view study (`art/textures/<class>.jpg`) and turns them
into a skinned mesh, textured from the same picture (`art/lib/fitted.py`).
`art/cleric.py` is the shortest complete example. This page says what a study
must look like, what the numbers in a script mean, and how to measure a new
one with `art/tools/trace.py`.

## The study

One figure, shown three times on a white background: front view, back view,
and side view facing right. Same scale, feet on one baseline, arms held away
from the body in an A-pose with closed fists. The existing studies are
1536×1024 and fill the frame from crown to sole with a few pixels to spare.

The picture is also the texture, so each figure has a pale, streaky fringe
about ten grid units wide: its edge pixels smeared outwards, so the mesh never
samples white. Measure the figure inside the fringe, not the fringe.

### Brief for a new study

Fill in the costume and hand this to whoever makes the picture:

> One character, full body, shown three times side by side on a plain white
> background: front view, back view, right side view. Same scale, feet on the
> same baseline, evenly spaced, nothing overlapping. A-pose: arms straight,
> held about 35° away from the body, fists closed, legs slightly apart.
> Neutral face. Even, flat lighting with no cast shadows. No weapon, shield or
> instrument in the hands or on the back. Realistic materials (cloth weave,
> leather, mail). 3:2 image, at least 1536×1024. Costume: *…*

The existing studies were generated. The worker that built the first costume
used an image-generation tool, and its pull request says "the original
generated front, back and side costume study doubles as the texture atlas"
([#24](https://github.com/ericdahl/realmfall/pull/24), then one pull request
per class up to [#39](https://github.com/ericdahl/realmfall/pull/39)). A new study is made the same
way, by a worker with an image-generation tool. A worker without one cannot
make it and should not try to draw one with code.

## The grid

Scripts measure on a 620×413 grid, whatever the picture's real size. `x`
increases to the right and `y` downwards; `y=0` is the top of the picture.

```python
figure = Costume(ART/'textures/cleric.jpg', front=117, back=327, side=510,
                 crown=4, sole=409, height=1.82)
```

| Argument | Meaning |
| --- | --- |
| `front`, `back`, `side` | `x` of each view's centre line. The back view is the front mirrored about `back`, so the two must agree: a point `d` right of `front` is `d` left of `back`. |
| `crown`, `sole` | `y` of the top of the head and of the soles. |
| `height` | The model's height in metres, from sole to crown. |

### Rows

Each part is a list of rows `(y, left, right, near, far)`. At scanline `y` the
part spans `left..right` in the front view and `near..far` in the side view.
`near` is the back of the figure and `far` its front, because the side view
faces right. The mesh is lofted through the rows as rings, so a part is as
round as an ellipse fits inside those two spans: put rows closer together
where the outline turns.

| Call | What it builds |
| --- | --- |
| `figure.head(part, rows, material, nose_z)` | The head, from the crown to the neck, with a nose and eye sockets shaped at `nose_z` metres. |
| `figure.tunic(part, rows, material)` | The trunk and anything hanging from it, a skirt included, bound to chest, spine, hips and thighs. |
| `figure.limbs(part, rows, material)` | Arms, from shoulder to fist. |
| `figure.limbs(part, rows, material, legs=True)` | Legs, from hip to sole. |

Give limbs for the figure's right side, the left of the front view. They are
mirrored about `front` unless `paired_rows=` gives the other side its own rows,
which is better when the painting is not symmetric. `figure.part(name)` makes
a mesh; `figure.material(name, roughness)` makes a material textured from the
study (`dyed=True` makes one coloured by vertex paint instead).

## Tracing a new class

`art/tools/trace.py` measures a study. It needs Python 3 and Pillow
(`python3 -m pip install --user Pillow`), not Blender.

1. **Find the frame.**

   ```sh
   python3 art/tools/trace.py runs art/textures/cleric.jpg --every 8
   ```

   The first lines are the centre lines, crown and sole, ready for
   `Costume(...)`. Front, back, crown and sole land within a few grid units of
   what the existing scripts use. The side view's centre is a judgement call
   (the body's axis between chest and pack, or toes and heels) and can be ten
   units out: check it with `overlay` and move it.

2. **Read the runs.** Each line is one scanline with every run of figure in
   each view, left to right:

   ```
   y=96    front: 61-174  back: 268-382  side: 480-545
   y=344   front: 62-86 139-164  back: 273-299 354-380  side: 485-515
   ```

   `--rows 62,68,76` prints just those scanlines. The person tracing chooses
   which run belongs to which part. Gaps narrower than about twenty units, such
   as between an arm and the body or between the legs, are filled in by the
   fringe and read as one run, as are parts that touch on the painting. Split
   those by eye, at the colour edge between sleeve and body.

3. **Pick rows.** Write the head, tunic, arms and legs as lists of rows. Start
   with one row every 8 to 15 units and add rows where the outline turns: the
   shoulders, the elbows, the hem, the boot tops, the toes.

4. **Check them by eye.**

   ```sh
   python3 art/tools/trace.py overlay art/textures/cleric.jpg art/cleric.py out.png --outline
   ```

   This draws every list of rows over the study in its own colour, with the
   centre lines, crown and sole in grey. The rows file can be a costume script,
   as here, or a text file with one `y,left,right,near,far` row per line and a
   blank line between parts. `--outline` adds the outline `runs` measures;
   `--mirror` also draws each front row mirrored about the centre line, to
   check limbs that rely on mirroring.

5. **Build it** with Blender as the main README's **Model artwork** section
   describes, and look at it beside the others on the developer line-up page
   (`lineup.html`; the main README's **Development** section says how to open
   it): from the front, the side and the back, standing and walking.

`python3 art/tools/trace.py selftest` checks the tool against
`art/cleric.py`.

### Tuning

The defaults suit the existing studies. A pixel is background when its
luminance is above 225 and its saturation below 0.12 (`--luminance`,
`--saturation`), and `--fringe 10` is the width trimmed off the outline. A
study with no fringe needs `--fringe 0`. If the views run together, a hand
touching the next figure, say, the tool splits them at the thinnest column
between them.

## Limits

The mesh is lofted from two silhouettes, front and side, so it cannot show:

- anything that sticks out sideways from the silhouette in neither view, such
  as a buckle or a pouch on the hip: it is painted on;
- holes and overhangs, such as the space under a hat brim or between a cloak
  and the back: rows are filled ellipses;
- loose hanging things, such as straps, tassels and long hair: they become part
  of the nearest shell, or are left out;
- the weapon, shield or instrument. Those are separate meshes in
  `art/lib/arms.py` and `art/lib/two_handed.py`, attached to the hand or back
  bones.

## Character creator backgrounds

The editable painting is [homelands.webp](../src/assets/homelands.webp), an
original AI-generated 1536 × 1024 triptych. Edit the three 512 × 1024 panels
in place, left to right for Valmora, Eldwyn and Hroth. Keep the center clear
for the figure, the top dark for the name, and the ground in the bottom
quarter. The preview crops two pixels beyond each edge to hide seams.

[homeland.css](../src/ui/homeland.css) positions the strip and draws the
pennants, leaves and smoking torch behind the transparent hero canvas.
[title.ts](../src/ui/title.ts) selects the panel with the hero's realm.
Use the creator at `/?seed=7` to check the three choices, then enable
reduced motion in the browser to check the still compositions.
