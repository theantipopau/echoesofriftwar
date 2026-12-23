"""UI icon generator for Echoes of the Riftwar.

Authors the icon set the existing screens actually reference, and writes each
one to public/icons/ui/ as a PNG.

    node scripts/blender.mjs --background --python scripts/blender/generate_ui_icons.py -- --apply

Why generated 2D art and not geometry-derived textures
-----------------------------------------------------
The set is consumed at 10-32 CSS pixels: nav dots on the field map are 10px,
inventory glyphs sit beside 11-12px text, and the journal icons are 14px. A lit
3D render at that size loses its silhouette and gains specular noise, and it
would clash with a UI that is otherwise flat: CSS gradient bars, flat panels,
hand-drawn SVG portraits. Rasterising from signed distance fields instead gives
one stroke weight, one corner treatment and one palette across all 21 icons, and
it is exactly reproducible, which the regeneration contract depends on -- a
render pass can shift with GPU, driver or Blender version.

Blender is the host and the encoder: the script runs inside it and the PNGs are
written through bpy.data.images. The shape language itself is authored here
rather than modelled, for the reasons above.

What the set covers, and why each icon exists
---------------------------------------------
Every name below is traceable to something the game references. Nothing is a
speculative "fantasy icon grab-bag":

  field map POI dots   6   one per POI type in regions.json
                            (town, dungeon, rift, road, camp, fort)
  field map hostiles   2   .nav-enemy and .nav-enemy--elite
  inventory item types 7   the `type` field of the 18 items in items.json
                            (weapon, armor, consumable, material, quest, mount, relic)
  equipment slots      3   weapon / chest / accessory, from GameManager
  quest markers        3   panel title, pending objective, complete objective

Colours are lifted from the theme UIManager.injectStyles() already declares
(--ui-gold and friends) and from the existing .nav-dot--* rules, so the icons
agree with the dots they sit beside rather than introducing a second palette.
"""

import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blender_kit import log, script_project_root, wants_apply  # noqa: E402

APPLY = wants_apply()
PREVIEW = "--preview" in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
PROJECT_ROOT = script_project_root()
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "public", "icons", "ui")

SIZE = 64
STROKE = 4.6
CORNER = 7.0


# --- palette (from UIManager.injectStyles) -----------------------------------

INK = (0.055, 0.075, 0.125)
GOLD = (0.788, 0.659, 0.298)
GOLD_BRIGHT = (0.941, 0.816, 0.376)
TEXT = (0.910, 0.875, 0.784)
MUTED = (0.604, 0.557, 0.463)
STEEL = (0.722, 0.776, 0.847)
GREEN = (0.290, 0.678, 0.416)
GREEN_BRIGHT = (0.329, 0.824, 0.549)
RED = (0.769, 0.188, 0.188)
RED_BRIGHT = (0.851, 0.290, 0.259)
VIOLET = (0.533, 0.251, 0.800)
VIOLET_BRIGHT = (0.757, 0.341, 0.910)
COPPER = (0.796, 0.604, 0.353)
PARCHMENT = (0.910, 0.875, 0.784)

# Per-POI colours already used by .nav-dot--* in the injected stylesheet.
POI_COLORS = {
    "town": (0.463, 0.710, 0.839),
    "dungeon": (0.616, 0.518, 0.839),
    "rift": (0.757, 0.341, 0.910),
    "road": (0.851, 0.831, 0.541),
    "camp": (0.898, 0.655, 0.310),
    "fort": (0.796, 0.463, 0.322),
}


# --- signed distance fields ---------------------------------------------------
#
# Every primitive is a *factory*: it takes the shape's own parameters and returns
# a field over (px, py). Passing a raw float instead of a field would evaluate
# the shape at one fixed point and then flood the whole canvas with it, so the
# builders below only ever combine fields.


def circle(cx, cy, r):
    return lambda px, py: math.hypot(px - cx, py - cy) - r


def box(cx, cy, half_w, half_h):
    def field(px, py):
        dx = abs(px - cx) - half_w
        dy = abs(py - cy) - half_h
        return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0)
    return field


def round_box(cx, cy, half_w, half_h, r):
    inner = box(cx, cy, half_w - r, half_h - r)
    return lambda px, py: inner(px, py) - r


def segment(x0, y0, x1, y1, half_w):
    vx, vy = x1 - x0, y1 - y0
    length_sq = vx * vx + vy * vy

    def field(px, py):
        wx, wy = px - x0, py - y0
        t = 0.0 if length_sq == 0.0 else max(0.0, min(1.0, (wx * vx + wy * vy) / length_sq))
        return math.hypot(wx - vx * t, wy - vy * t) - half_w
    return field


def polygon(*points):
    """Convex polygon field: edge distance inside, nearest edge point outside.

    Three points give a triangle, four give a page. Using a real polygon for the
    journal icon matters -- fusing two triangles into a "book" produced a solid
    downward wedge instead.
    """
    edges = [(points[i], points[(i + 1) % len(points)]) for i in range(len(points))]

    def field(px, py):
        d = float("inf")
        for p, q in edges:
            ex, ey = q[0] - p[0], q[1] - p[1]
            wx, wy = px - p[0], py - p[1]
            length = math.hypot(ex, ey)
            det = ex * wy - ey * wx
            d = min(d, (det / length) if length and det > 0.0 else -det / length)
        signs = []
        for p, q in edges:
            signs.append((q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0]))
        if not (any(v < 0 for v in signs) and any(v > 0 for v in signs)):
            return -d
        best = float("inf")
        for p, q in edges:
            ex, ey = q[0] - p[0], q[1] - p[1]
            wx, wy = px - p[0], py - p[1]
            length_sq = ex * ex + ey * ey
            t = 0.0 if length_sq == 0.0 else max(0.0, min(1.0, (wx * ex + wy * ey) / length_sq))
            best = min(best, math.hypot(wx - ex * t, wy - ey * t))
        return best
    return field


def triangle(a, b, c):
    return polygon(a, b, c)


def arc_ring(cx, cy, radius, half_w, start_deg, end_deg):
    start = start_deg % 360.0
    end = end_deg % 360.0
    start_rad = math.radians(start_deg)
    end_rad = math.radians(end_deg)
    cap_start = circle(cx + math.sin(start_rad) * radius, cy - math.cos(start_rad) * radius, half_w)
    cap_end = circle(cx + math.sin(end_rad) * radius, cy - math.cos(end_rad) * radius, half_w)

    def field(px, py):
        ring = abs(math.hypot(px - cx, py - cy) - radius) - half_w
        angle = math.degrees(math.atan2(px - cx, cy - py)) % 360.0
        inside = (start <= end and start <= angle <= end) or (start > end and (angle >= start or angle <= end))
        return ring if inside else min(cap_start(px, py), cap_end(px, py))
    return field


def union(*fields):
    return lambda px, py: min(field(px, py) for field in fields)


def subtract(a, b):
    return lambda px, py: max(a(px, py), -b(px, py))


def intersect(*fields):
    return lambda px, py: max(field(px, py) for field in fields)


def outline(field, half_w):
    """Turn a shape's field into a stroked band of the given half-width."""
    return lambda px, py: abs(field(px, py)) - half_w


# --- painting ----------------------------------------------------------------


def coverage(distance):
    """Signed distance in pixels to coverage, giving one-pixel anti-aliasing."""
    return max(0.0, min(1.0, 0.5 - distance))


def render(name, icon):
    """Composite an icon's layers back-to-front into an RGBA float buffer."""
    pixels = [[0.0, 0.0, 0.0, 0.0] for _ in range(SIZE * SIZE)]
    for index, (layer_sdf, color, alpha_scale) in enumerate(icon["layers"]):
        if not callable(layer_sdf):
            raise TypeError("%s layer %d is a %s, not a field"
                            % (name, index, type(layer_sdf).__name__))
        r, g, b = color
        for y in range(SIZE):
            py = y + 0.5
            row = y * SIZE
            for x in range(SIZE):
                px = x + 0.5
                alpha = coverage(layer_sdf(px, py)) * alpha_scale
                if alpha <= 0.0:
                    continue
                dst = pixels[row + x]
                out_a = alpha + dst[3] * (1.0 - alpha)
                if out_a <= 0.0:
                    continue
                for index, channel in enumerate((r, g, b)):
                    dst[index] = (channel * alpha + dst[index] * dst[3] * (1.0 - alpha)) / out_a
                dst[3] = out_a
    return pixels


def save_png(name, pixels):
    image = bpy.data.images.new(name, width=SIZE, height=SIZE, alpha=True)
    image.colorspace_settings.name = "sRGB"
    flat = []
    # Blender images are bottom-up; the painter's origin is top-left.
    for y in range(SIZE - 1, -1, -1):
        for pixel in pixels[y * SIZE:(y + 1) * SIZE]:
            flat.extend(pixel)
    image.pixels.foreach_set(flat)
    path = os.path.join(OUTPUT_DIR, "%s.png" % name)
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    return os.path.getsize(path)


# --- icon builders -----------------------------------------------------------
#
# Every icon follows the same grammar: a filled body in its own hue, a lighter
# stroke on the silhouette, and one INK detail pass for interior features. That
# shared recipe is what makes the set read as one hand.


def glyph(distance, base, edge, detail=None):
    """Standard three-pass treatment for a silhouette."""
    layers = [(outline(distance, STROKE / 2.0), edge, 1.0), (distance, base, 0.95)]
    if detail is not None:
        # Last, not second: the body fill is near-opaque and would bury the
        # interior features -- doors, gates, spines -- that make a glyph read.
        layers.append((detail, INK, 0.92))
    return {"layers": layers}


def tinted(base):
    """A base fill derived from an accent, darkened so text stays readable."""
    return tuple(channel * 0.52 for channel in base)


def lighten(color, amount=0.42):
    return tuple(min(1.0, channel + (1.0 - channel) * amount) for channel in color)


# field map POI markers -------------------------------------------------------


def poi_town(accent):
    body = union(
        box(32, 41, 15, 11),
        triangle((15, 30), (49, 30), (32, 13)),
    )
    chimney = box(42, 23, 3.0, 7.0)
    return glyph(union(body, chimney), tinted(accent), accent,
                 round_box(32, 45, 4.5, 6.5, 2.0))


def poi_dungeon(accent):
    outer = union(
        box(32, 42, 15, 14),
        circle(32, 28, 15),
    )
    gate = union(
        box(32, 46, 6.5, 10.0),
        circle(32, 36, 6.5),
    )
    return glyph(outer, tinted(accent), accent, gate)


def poi_rift(accent):
    body = union(
        triangle((24, 8), (31, 8), (14, 56)),
        triangle((40, 8), (33, 8), (50, 56)),
    )
    return glyph(body, tinted(accent), accent, segment(32, 10, 32, 54, 1.8))


def poi_road(accent):
    body = union(
        segment(14, 56, 26, 20, 2.4),
        segment(50, 56, 38, 20, 2.4),
    )
    dashes = union(
        segment(32, 54, 32, 48, 2.2),
        segment(32, 40, 32, 34, 2.2),
        segment(32, 26, 32, 22, 2.2),
    )
    return glyph(body, tinted(accent), accent, dashes)


def poi_camp(accent):
    tent = triangle((9, 55), (55, 55), (32, 12))
    pole = segment(32, 12, 32, 4, 1.8)
    return glyph(union(tent, pole), tinted(accent), accent,
                 triangle((24, 55), (40, 55), (32, 34)))


def poi_fort(accent):
    merlons = union(
        box(16, 18, 5.0, 5.5),
        box(32, 18, 5.0, 5.5),
        box(48, 18, 5.0, 5.5),
    )
    wall = union(box(32, 40, 18, 16), merlons)
    return glyph(wall, tinted(accent), accent, arc_ring(32, 50, 6.0, 2.6, 180, 360))


def marker_hostile(accent, crown=False):
    body = union(
        triangle((32, 8), (44, 52), (20, 52)),
        segment(18, 44, 46, 44, 3.0),
    )
    if not crown:
        return glyph(body, tinted(accent), accent, circle(32, 26, 3.2))
    spikes = union(
        triangle((20, 20), (28, 8), (32, 22)),
        triangle((32, 22), (36, 8), (44, 20)),
    )
    return glyph(union(body, spikes), tinted(accent), accent, circle(32, 28, 3.2))


# inventory item types --------------------------------------------------------


def item_weapon(accent):
    body = union(
        segment(32, 8, 32, 36, 3.4),
        segment(20, 38, 44, 38, 2.6),
        segment(32, 38, 32, 52, 2.4),
        circle(32, 54, 3.2),
    )
    return glyph(body, tinted(accent), accent, segment(32, 13, 32, 33, 1.3))


def item_armor(accent):
    body = union(
        round_box(32, 34, 15, 16, CORNER),
        triangle((17, 22), (26, 12), (32, 22)),
        triangle((32, 22), (38, 12), (47, 22)),
    )
    return glyph(body, tinted(accent), accent,
                 union(circle(32, 19, 6.0), segment(32, 24, 32, 50, 1.4)))


def item_consumable(accent):
    body = union(
        round_box(32, 41, 10, 12, 6.0),
        box(32, 25, 4.5, 5.0),
        round_box(32, 18, 5.0, 3.0, 1.5),
    )
    return glyph(body, tinted(accent), accent, round_box(32, 45, 7.5, 7.0, 4.0))


def item_material(accent):
    body = union(
        round_box(32, 44, 15, 7, 2.0),
        round_box(32, 32, 10, 6, 2.0),
    )
    return glyph(body, tinted(accent), accent, segment(18, 44, 46, 44, 1.6))


def item_quest(accent):
    body = union(
        round_box(32, 34, 16, 15, 3.0),
        circle(17, 20, 4.0),
        circle(47, 20, 4.0),
        circle(17, 48, 4.0),
        circle(47, 48, 4.0),
    )
    lines = union(
        segment(24, 30, 40, 30, 1.5),
        segment(24, 37, 36, 37, 1.5),
    )
    return glyph(body, tinted(accent), accent, lines)


def item_mount(accent):
    body = union(
        arc_ring(32, 24, 18, 3.6, 0, 180),
        circle(14, 24, 3.4),
        circle(50, 24, 3.4),
    )
    return glyph(body, tinted(accent), accent, circle(32, 10, 2.4))


def item_relic(accent):
    gem = intersect(
        triangle((32, 8), (52, 26), (32, 56)),
        triangle((32, 8), (12, 26), (32, 56)),
    )
    facets = union(
        segment(12, 26, 52, 26, 1.4),
        segment(32, 8, 24, 26, 1.2),
        segment(32, 8, 40, 26, 1.2),
    )
    return glyph(gem, tinted(accent), accent, facets)


# equipment slots -------------------------------------------------------------


def bezel():
    """A hexagonal frame, so a slot reads as a container rather than a copy."""
    return union(
        triangle((32, 4), (58, 20), (58, 44)),
        triangle((58, 44), (32, 60), (6, 44)),
        triangle((6, 44), (6, 20), (32, 4)),
    )


def slot_weapon(accent):
    """Blade, crossguard and pommel. The mark is deliberately chunky: at the
    22px the equipment row renders it, a thin stroke inside the bezel is a
    smudge, and three smudges in a row tell the player nothing."""
    inner = union(
        segment(32, 12, 32, 38, 5.0),
        segment(20, 40, 44, 40, 3.6),
        segment(32, 40, 32, 50, 3.2),
        circle(32, 52, 4.4),
    )
    return glyph(bezel(), (0.10, 0.13, 0.20), accent, inner)


def slot_chest(accent):
    inner = union(
        round_box(32, 38, 15, 13, 5.0),
        triangle((15, 24), (26, 12), (32, 24)),
        triangle((32, 24), (38, 12), (49, 24)),
    )
    return glyph(bezel(), (0.10, 0.13, 0.20), accent, inner)


def slot_accessory(accent):
    inner = union(
        arc_ring(32, 26, 13, 4.0, 185, 355),
        circle(32, 43, 6.4),
    )
    return glyph(bezel(), (0.10, 0.13, 0.20), accent, inner)


# quest markers ---------------------------------------------------------------


def quest_panel(accent):
    body = union(
        polygon((4, 16), (30, 20), (30, 50), (4, 46)),
        polygon((60, 16), (34, 20), (34, 50), (60, 46)),
    )
    detail = union(
        segment(32, 19, 32, 51, 2.0),
        segment(9, 28, 24, 31, 1.3),
        segment(9, 36, 24, 39, 1.3),
        segment(40, 31, 55, 28, 1.3),
        segment(40, 39, 55, 36, 1.3),
    )
    return glyph(body, tinted(accent), accent, detail)


def objective_pending(accent):
    disc = circle(32, 32, 17)
    return {"layers": [
        (outline(disc, STROKE / 2.0), accent, 1.0),
        (circle(32, 32, 4.0), accent, 0.95),
    ]}


def objective_complete(accent):
    disc = circle(32, 32, 17)
    tick = union(
        segment(24, 33, 30, 40, 2.6),
        segment(30, 40, 41, 24, 2.6),
    )
    return {"layers": [
        (outline(disc, STROKE / 2.0), lighten(accent, 0.3), 1.0),
        (disc, accent, 0.95),
        (tick, INK, 0.95),
    ]}


# --- the set ------------------------------------------------------------------

POI_BUILDERS = {
    "poi-town": poi_town,
    "poi-dungeon": poi_dungeon,
    "poi-rift": poi_rift,
    "poi-road": poi_road,
    "poi-camp": poi_camp,
    "poi-fort": poi_fort,
}


def build_set():
    icons = []
    for name, builder in POI_BUILDERS.items():
        icons.append((name, builder(POI_COLORS[name.split("-", 1)[1]])))
    icons.append(("marker-hostile", marker_hostile(RED_BRIGHT)))
    icons.append(("marker-elite", marker_hostile(GOLD_BRIGHT, crown=True)))
    icons.append(("item-weapon", item_weapon(GOLD)))
    icons.append(("item-armor", item_armor(STEEL)))
    icons.append(("item-consumable", item_consumable(GREEN_BRIGHT)))
    icons.append(("item-material", item_material(COPPER)))
    icons.append(("item-quest", item_quest(PARCHMENT)))
    icons.append(("item-mount", item_mount((0.722, 0.667, 0.549))))
    icons.append(("item-relic", item_relic(VIOLET_BRIGHT)))
    icons.append(("slot-weapon", slot_weapon(GOLD)))
    icons.append(("slot-chest", slot_chest(STEEL)))
    icons.append(("slot-accessory", slot_accessory(VIOLET_BRIGHT)))
    icons.append(("quest-panel", quest_panel(GOLD_BRIGHT)))
    icons.append(("objective-pending", objective_pending(GOLD)))
    icons.append(("objective-complete", objective_complete(GREEN_BRIGHT)))
    return icons


def ascii_preview(name, pixels, columns=32):
    """Print the silhouette as text, so the set can be eyeballed in a terminal.

    Reviewing 21 files in an image viewer is slow and the shapes are small
    enough that a coarse grid shows the silhouette and the detail passes.
    """
    rows = []
    for y in range(0, SIZE, 2):
        line = []
        for x in range(0, SIZE, 2):
            r, g, b, alpha = pixels[y * SIZE + x]
            if alpha < 0.2:
                line.append(".")
                continue
            # Luminance, not just coverage: the INK detail pass is opaque, so an
            # alpha-only preview hides the doors, gates and spines entirely.
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if lum < 0.16:
                line.append("@")
            elif lum < 0.34:
                line.append("o")
            elif lum < 0.52:
                line.append("+")
            elif lum < 0.72:
                line.append("*")
            else:
                line.append("#")
        rows.append("".join(line))
    log("  %s" % name)
    for row in rows:
        log("    %s" % row)


def main():
    log("")
    log("Blender %s | UI icon generator" % bpy.app.version_string)
    log("  mode  : %s" % ("APPLY" if APPLY else "DRY RUN"))
    log("  output: %s" % os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/"))
    log("  size  : %dx%d RGBA%s" % (SIZE, SIZE, "  [preview]" if PREVIEW else ""))
    log("")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    if APPLY:
        os.makedirs(OUTPUT_DIR, exist_ok=True)

    icons = build_set()
    total_bytes = 0
    for name, icon in icons:
        pixels = render(name, icon)
        opaque = sum(1 for pixel in pixels if pixel[3] > 0.02)
        if APPLY:
            size = save_png(name, pixels)
            total_bytes += size
            log("  wrote %-20s %5d px covered  %7s" % (name, opaque, "%.1f KB" % (size / 1024.0)))
        else:
            log("  build %-20s %5d px covered  (dry run)" % (name, opaque))
        if PREVIEW:
            ascii_preview(name, pixels)

    log("")
    log("%d icons, %s total" % (len(icons), "%.1f KB" % (total_bytes / 1024.0) if APPLY else "not written"))
    if APPLY:
        log("Wrote %d icons to %s" % (len(icons), os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/")))
    else:
        log("Dry run only. Re-run with --apply to write the icons.")
    log("")


if __name__ == "__main__":
    main()
