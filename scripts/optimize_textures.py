"""Headless Blender texture optimizer for Echoes of the Riftwar.

Resizes oversized PBR textures in place, keeping the same file names and format so
that no glTF `images[].uri` entry or TypeScript texture path needs to change.

Run through the npm script:

    npm run optimize:textures              # dry run, prints the report only
    npm run optimize:textures -- --apply   # actually rewrite the files

The originals are tracked in git, so an applied pass is reverted with:

    git checkout -- public/models
"""

import os
import struct
import sys

import bpy

# --- policy -----------------------------------------------------------------

# Maximum edge length, in pixels, per map type. Below these sizes a texture is
# left untouched. Override with --color-size / --data-size.
POLICY = {
    "color": 2048,
    "normal": 1024,
    "orm": 1024,
}

DEFAULT_ROOTS = ("public/models", "public/textures", "public/vegetation")


def log(message):
    print(message, flush=True)


# --- map classification -----------------------------------------------------

NORMAL_HINTS = ("normal", "_nrm", "_nor")
ORM_HINTS = ("orm", "roughness", "metallic", "metalness", "_ao", "occlusion")
COLOR_HINTS = ("basecolor", "base_color", "albedo", "diffuse", "emissive", "_bc")


def classify(filename):
    """Map a texture to a budget bucket so normals and roughness get less."""
    stem = os.path.splitext(os.path.basename(filename))[0].lower()
    if any(hint in stem for hint in NORMAL_HINTS):
        return "normal"
    if any(hint in stem for hint in ORM_HINTS):
        return "orm"
    if any(hint in stem for hint in COLOR_HINTS):
        return "color"
    return "color"


# --- png inspection ---------------------------------------------------------


def png_size(path):
    """Read width/height straight from the IHDR chunk without decoding pixels."""
    try:
        with open(path, "rb") as handle:
            header = handle.read(24)
    except OSError:
        return None
    if len(header) < 24 or header[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    if header[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", header[16:24])
    return width, height


def file_size(path):
    return os.path.getsize(path)


# --- collection -------------------------------------------------------------


def collect(roots, min_bytes):
    found = []
    for root in roots:
        for dirpath, _dirnames, filenames in os.walk(root):
            for name in sorted(filenames):
                if not name.lower().endswith(".png"):
                    continue
                # Blender resolves relative paths against its own working
                # directory, so every path handed to it must be absolute.
                path = os.path.abspath(os.path.join(dirpath, name))
                if file_size(path) < min_bytes:
                    continue
                dimensions = png_size(path)
                if dimensions is None:
                    continue
                found.append((path, dimensions[0], dimensions[1]))
    return found


def target_edge(kind, width, height):
    budget = POLICY[kind]
    longest = max(width, height)
    if longest <= budget:
        return None
    scale = budget / float(longest)
    return max(1, int(round(width * scale))), max(1, int(round(height * scale)))


# --- resize -----------------------------------------------------------------


def resize_image(path, new_width, new_height, kind):
    """Decode, downscale and re-encode a PNG in place, preserving alpha."""
    original_bytes = file_size(path)

    image = bpy.data.images.load(path, check_existing=False)
    try:
        # Normal and ORM maps carry data, not colour, so they must not be
        # filtered through an sRGB transfer curve.
        image.colorspace_settings.name = "Non-Color" if kind in ("normal", "orm") else "sRGB"
        image.scale(new_width, new_height)

        scene = bpy.context.scene
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.color_depth = "8"
        scene.render.image_settings.compression = 100

        temp_path = path + ".opt.png"
        image.filepath_raw = temp_path
        image.file_format = "PNG"
        image.save()
    finally:
        bpy.data.images.remove(image)

    if not os.path.exists(temp_path):
        raise RuntimeError("blender did not write %s" % temp_path)

    # A failed or degenerate encode must never destroy the source texture.
    if file_size(temp_path) >= original_bytes:
        os.remove(temp_path)
        return None

    os.replace(temp_path, path)
    return file_size(path)


# --- reporting --------------------------------------------------------------


def human(num_bytes):
    return "%.1f MB" % (num_bytes / 1048576.0)


def parse_args(argv):
    args = {
        "apply": False,
        "min_bytes": 256 * 1024,
        "roots": list(DEFAULT_ROOTS),
    }
    index = 0
    while index < len(argv):
        token = argv[index]
        if token == "--apply":
            args["apply"] = True
        elif token == "--min-bytes":
            index += 1
            args["min_bytes"] = int(argv[index])
        elif token == "--root":
            index += 1
            args["roots"].append(argv[index])
        elif token == "--color-size":
            index += 1
            POLICY["color"] = int(argv[index])
        elif token == "--data-size":
            index += 1
            POLICY["normal"] = int(argv[index])
            POLICY["orm"] = int(argv[index])
        index += 1
    return args


def main():
    # Everything after the `--` separator belongs to this script.
    separator = sys.argv.index("--") if "--" in sys.argv else len(sys.argv)
    args = parse_args(sys.argv[separator + 1 :])

    log("")
    log("Blender %s | texture optimizer" % bpy.app.version_string)
    log("  mode      : %s" % ("APPLY" if args["apply"] else "DRY RUN"))
    log("  budgets   : color<=%dpx  normal<=%dpx  orm<=%dpx" % (
        POLICY["color"], POLICY["normal"], POLICY["orm"]))
    log("  roots     : %s" % ", ".join(args["roots"]))
    log("")

    candidates = collect(args["roots"], args["min_bytes"])
    if not candidates:
        log("No textures above the %s threshold. Nothing to do." % human(args["min_bytes"]))
        return

    before_total = 0
    after_total = 0
    touched = 0
    skipped = 0

    for path, width, height in candidates:
        before = file_size(path)
        before_total += before
        kind = classify(path)
        target = target_edge(kind, width, height)

        relative = os.path.relpath(path, os.getcwd()).replace("\\", "/")
        if target is None:
            skipped += 1
            after_total += before
            log("  keep   %-56s %4dx%-4d %7s" % (relative, width, height, human(before)))
            continue

        new_width, new_height = target
        if args["apply"]:
            result = resize_image(path, new_width, new_height, kind)
            if result is None:
                skipped += 1
                after_total += before
                log("  SKIP   %-56s re-encode was larger; left untouched" % relative)
                continue
            after = result
        else:
            # Extrapolate from the pixel ratio so the dry run stays honest.
            after = int(before * ((new_width * new_height) / float(width * height)))

        after_total += after
        touched += 1
        log("  %-6s %-56s %4dx%-4d -> %4dx%-4d  %7s -> %7s" % (
            "resize", relative, width, height, new_width, new_height,
            human(before), human(after)))

    log("")
    log("scanned %d textures | %d resized | %d left alone" % (len(candidates), touched, skipped))
    if before_total:
        saved = before_total - after_total
        log("payload: %s -> %s  (saves %s, %.0f%%)" % (
            human(before_total), human(after_total), human(saved),
            100.0 * saved / before_total))
    if not args["apply"]:
        log("")
        log("Dry run only. Re-run with --apply to rewrite the files.")
    log("")


if __name__ == "__main__":
    main()
