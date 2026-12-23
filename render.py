"""Draws everything: render() buttons, render_part() windows and boxes, render_text() text. Preview and export both use these."""
import json
import re
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).parent
HOME = Path.home() / "UI Maker" if getattr(sys, "frozen", False) else ROOT  # projects, settings and the like. As a packaged program: apart from it, so an update never touches them
STATES = ("normal", "mouseOver", "pressed", "disabled")
STYLES = {s["name"]: s for s in json.loads((ROOT / "NineSlice/manifest.json").read_text("utf-8"))}
PARTS = json.loads((ROOT / "parts/parts.json").read_text("utf-8"))  # windows and boxes: 3-part columns and rows
SMOOTH_FILE = HOME / "fonts/MyriadPro-BoldCond.otf"  # a paid Adobe font, so not shipped: whoever has it can put it there
SMOOTH_OWN = SMOOTH_FILE.exists()
FONTS = ("Button01", "Button02", "Button03", "Button04", "Title01", "Title02", "Myriad Pro Bold Condensed" if SMOOTH_OWN else "Open Sans Condensed Bold", "Tab Regular", "Tab Condensed")  # buttons use the first four
SMOOTH = 7  # Myriad, or else Open Sans, the free font that comes closest: the only font with soft edges, set to match the MOB LIST / SKILLS section titles
SMOOTH_PX, SMOOTH_GAP = (14.8, 0.65) if SMOOTH_OWN else (13.97, 0.2)
SMOOTH_SCALE = 8  # 10px capitals, extra px between letters, drawn 8x and scaled down
TABS = {8: ("Tab-Regular.txt", 9), 9: ("Tab-Condensed.txt", 8)}  # letters from the game's tab images: soft edges, one size. (file, height of capitals)
MY_ICONS = HOME / "my-icons"  # added by the user, as my-<name>.png
FONT_PX = 16  # the only size where the MapleUI outlines land on whole pixels
# Button faces _face() can't detect: light outlines. (left, top, right, bottom)
FACES = {"blue_09": (1, 2, 1, 2), "orange_20": (1, 2, 1, 2), "pink_06": (1, 2, 1, 2),
         "gray_01": (0, 1, 0, 1), "gray_03": (1, 1, 1, 1)}
ALIGNS = ("left", "center", "right", "justify")
PALE = {"blue_11", "blue_12", "gray_01"}  # white/pale face: white text is unreadable


def default_settings(style):
    """Fresh settings dict. width/height None = auto/native, icon None = no icon."""
    text, dim = ("#333333", "#808080") if style in PALE else ("#ffffff", "#e0e0e0")
    # Dark text needs no dark outline; it would only thicken the letters.
    on, off = (0, 0) if style in PALE else (40, 30)
    look = lambda color, opacity: {"text": color, "shadow": "#000000", "opacity": opacity, "spread": 1}
    return {
        "font": 1, "width": None, "height": None, "padding": 8,
        "dx": 0, "dy": 0, "pressed_dy": 0, "align": "center",
        "icon": None, "icon_side": "right", "icon_edge": False, "icon_panel": False,
        "icon_gap": 5, "icon_dx": 0, "icon_dy": 0, "clip": True,
        "states": {s: look(dim, off) if s == "disabled" else look(text, on) for s in STATES},
    }


@lru_cache(None)
def _font(n):
    return ImageFont.truetype(str(ROOT / f"fonts/MapleUI-{FONTS[int(n) - 1]}.ttf"), FONT_PX,
                              layout_engine=ImageFont.Layout.BASIC)


def _runs(text, n):
    """[(font, piece)]. Button02 borrows its M from Button01: its own is misshapen and 1px too tall."""
    if n != 2:
        return [(_font(n), text)]
    return [(_font(1 if part in "Mm" else 2), part) for part in re.findall("[Mm]|[^Mm]+", text)]


def _length(text, n):
    return sum(f.getlength(part) for f, part in _runs(text, n))


@lru_cache(None)
def _source(style, state):
    s = STYLES[style]
    with Image.open(ROOT / "NineSlice" / s["color"] / f"{style}.{state}.png") as im:
        return im.convert("RGBA")


def icon_names():
    """icons/<name>.png, or icons/<name>.<state>.png for icons that change per state. _ = internal. The user's own come last."""
    return sorted({p.name.split(".")[0] for p in (ROOT / "icons").glob("*.png") if p.name[0] != "_"}) + sorted(p.stem for p in MY_ICONS.glob("my-*.png"))


@lru_cache(None)
def _icon(name, state):
    """(image, tinted). Icons drawn only in pure white take the text color and shadow, like a letter."""
    folder = MY_ICONS if name.startswith("my-") else ROOT / "icons"
    path = folder / f"{name}.{state}.png"
    own = path.exists()
    with Image.open(path if own else folder / f"{name}.png") as im:
        im = im.convert("RGBA")
    tinted = all(p in ((255,) * 4, (0,) * 4) for _, p in im.getcolors(1 << 24))
    if state == "disabled" and not own and not tinted:
        gray = im.convert("L")
        im = Image.merge("RGBA", (gray, gray, gray, im.getchannel("A")))
    return im, tinted


def _smooth(text, base):
    """Like _glyphs, with soft edges (an "L" mask)."""
    k = SMOOTH_SCALE
    f = ImageFont.truetype(str(SMOOTH_FILE if SMOOTH_OWN else ROOT / "fonts/OpenSans.ttf"), SMOOTH_PX * k, layout_engine=ImageFont.Layout.BASIC)
    if not SMOOTH_OWN:
        f.set_variation_by_axes([700, 75])  # bold, condensed
    wide = int(f.getlength(text) / k + len(text) * SMOOTH_GAP) + 2 * FONT_PX
    im, x = Image.new("L", (wide * k, FONT_PX * 3 * k)), FONT_PX * k
    d = ImageDraw.Draw(im)
    for c in text:
        d.text((round(x), base * k), c, font=f, fill=255, anchor="ls")
        x += f.getlength(c) + SMOOTH_GAP * k
    im = im.resize((wide, FONT_PX * 3), Image.Resampling.BOX)
    box = im.getbbox()
    return (im.crop((box[0], 0, box[2], im.height)), base) if box else (None, base)


@lru_cache(None)
def _tab_font(n):
    """{letter: rows of 0-15}, from the top of the capitals down."""
    blocks = (ROOT / "fonts" / TABS[n][0]).read_text("utf-8").split("\n\n")[1:]
    return {b[0]: [[int(v, 16) if v != "." else 0 for v in row] for row in b[1:].split()] for b in blocks}


TAB_GAP, TAB_SPACE = {8: 1.2, 9: 0.9}, 3  # px of air where two letters are closest; extra px for a space


def _tab_glyphs(text, n, base):
    """Like _glyphs, with soft edges. Soft pixels count as part air, which gives the spacing of the game's own tabs."""
    font, top = _tab_font(n), base - TABS[n][1]
    im, x, before = Image.new("L", ((len(text) + 1) * 14, FONT_PX * 3)), 1, None
    for c in text:
        if c not in font:
            x += TAB_SPACE if c == " " else 0
            continue
        rows = font[c]
        if before:
            air = lambda row: next((i + 1 - v / 15 for i, v in enumerate(row) if v), None)
            sides = [(air(a[::-1]), air(b)) for a, b in zip(before, rows)]
            near = min((a + b for a, b in sides if a is not None and b is not None), default=TAB_GAP[n])
            x += max(-1, round(TAB_GAP[n] - near))
        for y, row in enumerate(rows):
            for i, v in enumerate(row):
                if v:
                    im.putpixel((x + i, top + y), max(v * 17, im.getpixel((x + i, top + y))))
        x, before = x + len(rows[0]), rows
    box = im.getbbox()
    return (im.crop((box[0], 0, box[2], im.height)), base) if box else (None, base)


@lru_cache(512)
def _glyphs(text, n, extra=0):
    """1-bit mask cropped to the ink horizontally; returns (mask, baseline row in mask).

    extra = pixels to spread between words (between letters if there is only one word).
    """
    base = FONT_PX * 2
    if n == SMOOTH:
        return _smooth(text, base)
    if n in TABS:
        return _tab_glyphs(text, n, base)
    im = Image.new("1", (int(_length(text, n)) + extra + 2 * FONT_PX, FONT_PX * 3))
    d = ImageDraw.Draw(im)
    d.fontmode = "1"
    parts = [(0, text)]
    if extra:
        parts = [(m.start(), m[0]) for m in re.finditer(r"\S+" if len(text.split()) > 1 else r"\S", text)]
    for i, (start, part) in enumerate(parts):
        x = round(_length(text[:start], n)) + (extra * i // (len(parts) - 1) if i else 0)
        for f, piece in _runs(part, n):
            d.text((FONT_PX + x, base), piece, font=f, fill=1, anchor="ls")
            x += round(f.getlength(piece))
    box = im.getbbox()
    return (im.crop((box[0], 0, box[2], im.height)), base) if box else (None, base)


@lru_cache(None)
def _cap_height(n):
    mask, base = _glyphs("H", n)
    return base - mask.getbbox()[1]


def missing_chars(text, n):
    """Characters the font would draw as an empty box, or not at all."""
    if n in TABS:
        return [c for c in dict.fromkeys(text) if c != " " and c not in _tab_font(n)]
    look = lambda c: (m := _glyphs(c, n)[0]) and m.tobytes()
    return [c for c in dict.fromkeys(text) if not c.isprintable() or (c != " " and look(c) == look("\ufffe"))]


@lru_cache(None)
def _face(style):
    """Insets (left, top, right, bottom) of the button's face, inside its glow, border and highlight."""
    if style in FACES:
        return FACES[style]
    im, c = _source(style, "normal"), STYLES[style]["center"]
    cx, cy = c["x"], c["y"] + c["height"] // 2
    row = [im.getpixel((x, cy)) for x in range(im.width)]
    col = [im.getpixel((cx, y)) for y in range(im.height)]

    def inset(px):
        dark = [p[3] == 255 and max(p[:3]) < 110 for p in px[:4]]
        if any(dark):  # face starts right after the first dark border line
            return dark.index(True) + 1
        return next((i for i, p in enumerate(px[:4]) if p[3] == 255), 1)

    return inset(row), inset(col), inset(row[::-1]), inset(col[::-1])


def _icon_space(style, cfg, has_text):
    """(px reserved beside the text, panel width) for the chosen icon."""
    if not cfg["icon"]:
        return 0, 0
    iw = _icon(cfg["icon"], "normal")[0].width
    if cfg["icon_panel"]:
        panel = iw + 6  # seam + 3px + icon + 2px, as on the original GUILD INFO. button
        return panel + _face(style)[0 if cfg["icon_side"] == "left" else 2], panel
    return iw + (cfg["icon_gap"] if has_text else 0), 0


def button_size(style, text, cfg):
    s, c = STYLES[style], STYLES[style]["center"]
    mask = _glyphs(text, cfg["font"])[0]
    space = _icon_space(style, cfg, mask)[0]
    content = (mask.width if mask else 0) + space
    w = cfg["width"] or (content + 2 * cfg["padding"] if content else s["size"][0])
    h = cfg["height"] or s["size"][1]
    return max(w, s["size"][0] - c["width"]), max(h, s["size"][1] - c["height"])


def _layout(style, text, cfg, w, h):
    """Whole-pixel positions, the same for every state: (glyphs, text xy, icon xy, panel box)."""
    n, pad, cap = cfg["font"], cfg["padding"], _cap_height(cfg["font"])
    glyphs, base = _glyphs(text, n)
    space, panel_w = _icon_space(style, cfg, glyphs)
    left, align = cfg["icon_side"] == "left", cfg["align"]
    edge = cfg["icon_edge"] or align == "justify"
    lo, hi = pad, w - pad  # where the text may go
    icon_xy = panel = None
    if cfg["icon"]:
        icon = _icon(cfg["icon"], "normal")[0]
        if panel_w:
            f = _face(style)
            x0 = f[0] if left else w - f[2] - panel_w
            panel = (x0, f[1], x0 + panel_w, h - f[3])
            ix = x0 + (2 if left else 4)
            lo, hi = (panel[2] + pad, hi) if left else (lo, x0 - pad)
        elif edge and glyphs:
            ix = lo if left else hi - icon.width
            lo, hi = (lo + space, hi) if left else (lo, hi - space)
    tw = glyphs.width if glyphs else 0
    group = tw + (space if cfg["icon"] and not panel_w and not (edge and glyphs) else 0)
    if align == "justify" and glyphs and hi - lo > tw and len(text.split()) + len(text.strip()) > 2:
        glyphs = _glyphs(text, n, hi - lo - tw)[0]
        tw = group = glyphs.width
    x = {"left": lo, "right": hi - group}.get(align, lo + (hi - lo - group) // 2)
    if cfg["icon"]:
        if group > tw:  # icon travels with the text
            ix = x if left else x + group - icon.width
            x += space if left else 0
        iy = (panel[1] + panel[3] - icon.height + 1) // 2 if panel else (h - icon.height) // 2
        icon_xy = (ix + cfg["icon_dx"], iy + cfg["icon_dy"])
    return glyphs, (x + cfg["dx"], (h - cap) // 2 + cap + cfg["dy"] - base), icon_xy, panel


def nine_slice(im, c, w, h):
    def spans(start, mid, old, new):
        end = old - start - mid
        return ((0, start, 0, start), (start, start + mid, start, new - end), (old - end, old, new - end, new))

    out = Image.new("RGBA", (w, h))
    for sx0, sx1, dx0, dx1 in spans(c["x"], c["width"], im.width, w):
        for sy0, sy1, dy0, dy1 in spans(c["y"], c["height"], im.height, h):
            if dx1 > dx0 and dy1 > dy0:
                part = im.crop((sx0, sy0, sx1, sy1)).resize((dx1 - dx0, dy1 - dy0), Image.Resampling.NEAREST)
                out.paste(part, (dx0, dy0))  # no mask: copies alpha as is
    return out


def _shadow_mask(mask, spread):
    """Mask grown evenly by `spread` px on every side, zero offset, rounded (softer) diagonals."""
    out = Image.new("L", mask.size)
    for dy in range(-spread, spread + 1):
        for dx in range(-spread, spread + 1):
            a = round(255 * min(1, spread + 1 - (dx * dx + dy * dy) ** 0.5))
            if a > 0:
                layer = Image.new("L", mask.size)
                layer.paste(a, (dx, dy), mask)
                out = ImageChops.lighter(out, layer)
    return out


def _shade(out, mask, look):
    """Shadow of mask on out. Tints only pixels out already has and keeps its alpha, so nothing spills outside."""
    if not (look["opacity"] and look["spread"]):
        return out
    alpha = out.getchannel("A")
    shadow = _shadow_mask(mask, look["spread"]).point(lambda v: round(v * look["opacity"] / 100))
    shadow = ImageChops.multiply(shadow, alpha.point(lambda v: 255 if v else 0))
    rgb = out.convert("RGB")
    rgb.paste(look["shadow"], (0, 0, *out.size), shadow)
    rgb.putalpha(alpha)
    return rgb


def _boxes(style, text, cfg):
    """-> (what text and icon cover, how far that sticks out of the button in any state: left, top, right, bottom, end panel)."""
    w, h = button_size(style, text, cfg)
    glyphs, (x, y), icon_xy, panel = _layout(style, text, cfg, w, h)
    shift, boxes = cfg["pressed_dy"], []
    if glyphs:
        _, top, _, bottom = glyphs.getbbox()
        boxes.append((x, y + top, x + glyphs.width, y + bottom))
    if icon_xy:
        im = _icon(cfg["icon"], "normal")[0]
        boxes.append((*icon_xy, icon_xy[0] + im.width, icon_xy[1] + im.height))
    out = [max(0, *(o)) for o in zip(*((-b[0], -min(b[1], b[1] + shift), b[2] - w, max(b[3], b[3] + shift) - h) for b in boxes))] or [0] * 4
    return boxes, out, panel


def spill(style, text, cfg):
    """Pixels render() adds around the button (left, top, right, bottom): with clip off, for what sticks out of it. The same for every state."""
    return [0] * 4 if cfg.get("clip", True) else _boxes(style, text, cfg)[1]


def text_fits(style, text, cfg):
    """False if text or icon is cut off by the button, or they overlap."""
    boxes, out, panel = _boxes(style, text, cfg)
    inside = not cfg.get("clip", True) or not any(out)
    if len(boxes) == 2:
        t, i = boxes[0], panel or boxes[1]
        inside = inside and (t[2] <= i[0] or i[2] <= t[0] or t[3] <= i[1] or i[3] <= t[1])
    return inside


def _draw_panel(out, state, box, left, icon, at):
    """End panel from the original GUILD INFO. button: a small button of its own, split off by a 1px seam."""
    with Image.open(ROOT / "icons" / f"_panel.{state}.png") as im:
        strip = im.convert("RGB")
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    if w < 4 or h < 3 or x0 < 0 or x1 > out.width:
        return
    # Highlight rows stay 1px; only the gradient between them stretches.
    tall = Image.new("RGB", (3, h))
    tall.paste(strip.crop((0, 1, 3, 13)).resize((3, h - 2), Image.Resampling.NEAREST), (0, 1))
    tall.paste(strip.crop((0, 0, 3, 1)), (0, 0))
    tall.paste(strip.crop((0, 13, 3, 14)), (0, h - 1))
    art = tall.crop((2, 0, 3, h)).resize((w, h), Image.Resampling.NEAREST)
    seam = w - 1 if left else 0
    for x, col in ((0, 1), (w - 1, 1), (1 if not left else w - 2, 1), (seam, 0)):
        art.paste(tall.crop((col, 0, col + 1, h)), (x, 0))

    # Bevel around the icon: light below it, dark above and to its right.
    dark, light = {"pressed": ("#778899", "#ccccdd"), "disabled": ("#778888", "#dddddd")}.get(state, ("#7788aa", "#ccccdd"))
    shape = Image.new("1", (w, h))
    shape.paste(1, (at[0] - x0, at[1] - y0), icon.getchannel("A").point(lambda v: 255 if v else 0, "1"))

    def moved(dx, dy):
        m = Image.new("1", (w, h))
        m.paste(shape, (dx, dy))
        return m

    above, below = moved(0, -1), moved(0, 1)
    free = ImageChops.invert(ImageChops.logical_or(shape, ImageChops.logical_and(above, below)))
    art.paste(dark, (0, 0, w, h), ImageChops.logical_and(free, ImageChops.logical_or(above, moved(1, 0))))
    art.paste(light, (0, 0, w, h), ImageChops.logical_and(free, below))

    # Break the button's outline at the seam: what lies outside the outline shows through.
    x, clear = x0 + seam, (0, 0, 0, 0)
    for edge, step, inner in ((max(y0 - 1, 0), -1, 0), (min(y1, out.height - 1), 1, h - 1)):
        line, past = out.getpixel((x, edge)), edge + step
        joint = line[:3] if line[3] == 255 and max(line[:3]) < 110 else tall.getpixel((0, h // 2))
        art.putpixel((seam, inner), joint)
        out.putpixel((x, edge), out.getpixel((x, past)) if 0 <= past < out.height else clear)

    # Recolor only pixels the button already has.
    alpha = out.getchannel("A")
    rgb = out.convert("RGB")
    rgb.paste(art, (x0, y0), alpha.crop(box).point(lambda v: 255 if v else 0))
    rgb.putalpha(alpha)
    out.paste(rgb)


def render(style, state, text, cfg):
    w, h = button_size(style, text, cfg)
    out = nine_slice(_source(style, state), STYLES[style]["center"], w, h)
    glyphs, (x, y), icon_xy, panel = _layout(style, text, cfg, w, h)
    look, shift = cfg["states"][state], cfg["pressed_dy"] if state == "pressed" else 0
    if panel:
        icon = _icon(cfg["icon"], state)[0]
        _draw_panel(out, state, panel, cfg["icon_side"] == "left", icon, (icon_xy[0], icon_xy[1] + shift))
    left, top, right, bottom = spill(style, text, cfg)
    full = (left + w + right, top + h + bottom)
    ink, shaded = Image.new("1", full), Image.new("1", (w, h))  # text-colored pixels; pixels casting shadow
    if glyphs:
        ink.paste(1, (left + x, top + y + shift), glyphs)
        shaded.paste(1, (x, y + shift), glyphs)
    if icon_xy:
        icon, tinted = _icon(cfg["icon"], state)
        at, shape = (icon_xy[0], icon_xy[1] + shift), icon.getchannel("A").point(lambda v: 255 if v else 0, "1")
        if tinted:
            ink.paste(1, (left + at[0], top + at[1]), shape)
        if not panel:
            shaded.paste(1, at, shape)

    out = _shade(out, shaded, look)
    if full != (w, h):  # the shadow stays on the button, only text and icon may stick out
        button, out = out, Image.new("RGBA", full)
        out.paste(button, (left, top))
    if icon_xy and not tinted:
        layer = Image.new("RGBA", full)
        layer.paste(icon, (left + at[0], top + at[1]))
        out = Image.alpha_composite(out, layer)
    out.paste(look["text"], (0, 0, *full), ink)
    return out


def text_settings(part=None):
    """Fresh settings for a text layer, or for the text on a window or box."""
    own = {k: v for k, v in ((part and PARTS[part]["text"]) or {}).items() if k in ("font", "color", "shadow", "opacity")}
    return {"font": 3, "color": "#000000", "shadow": "#000000", "opacity": 0, "spread": 1,
            "align": "left", "dx": 0, "dy": 0, "gap": 5, **own}


@lru_cache(None)
def _part(name):
    with Image.open(ROOT / "parts" / f"{name}.png") as im:
        return im.convert("RGBA")


def part_min(name):
    return [max(1, sum(n if mode == "fixed" else 1 for _, n, mode in PARTS[name][k])) for k in ("cols", "rows")]


def part_max(name):
    """2000, or the only possible size where nothing can repeat or stretch (a line's height)."""
    return [2000 if any(m != "fixed" for *_, m in PARTS[name][k]) else sum(n for _, n, _ in PARTS[name][k]) for k in ("cols", "rows")]


def _spans(segments, total):
    """[(source start, source length, mode, start, length)]: fixed segments keep their size, the others share the rest."""
    flex, rest, at, out = sum(m != "fixed" for *_, m in segments), total - sum(n for _, n, m in segments if m == "fixed"), 0, []
    for start, n, mode in segments:
        size = n
        if mode != "fixed":
            size = rest // flex
            rest, flex = rest - size, flex - 1
        out.append((start, n, mode, at, size))
        at += size
    return out


def _label(name, w, h, text, cfg):
    """(glyphs, xy) of the text on a window or box. Windows: in the title bar. Boxes: centered vertically."""
    if not text:
        return None, None
    spec, (glyphs, base), cap = PARTS[name]["text"], _glyphs(text, cfg["font"]), _cap_height(cfg["font"])
    if not spec or not glyphs:
        return None, None
    x = {"left": spec["x"], "right": w - spec["x"] - glyphs.width}.get(cfg["align"], (w - glyphs.width) // 2)
    return glyphs, (x + cfg["dx"], (spec.get("mid", h + 1) - cap) // 2 + cap - base + cfg["dy"])


def label_fits(name, w, h, text, cfg):
    glyphs, at = _label(name, w, h, text, cfg)
    if not glyphs:
        return True
    _, top, _, bottom = glyphs.getbbox()
    return at[0] >= 0 and at[0] + glyphs.width <= w and at[1] + top >= 0 and at[1] + bottom <= h


def render_part(name, w, h, text, cfg):
    """A window or box at any size. Its middle repeats (textured art) or stretches (plain art)."""
    art, (w, h) = _part(name), (min(hi, max(lo, n)) for lo, n, hi in zip(part_min(name), (w, h), part_max(name)))
    out = Image.new("RGBA", (w, h))
    for sy, sh, my, y, dh in _spans(PARTS[name]["rows"], h):
        for sx, sw, mx, x, dw in _spans(PARTS[name]["cols"], w):
            tile = art.crop((sx, sy, sx + sw, sy + sh))
            tile = tile.resize((dw if mx == "stretch" else sw, dh if my == "stretch" else sh), Image.Resampling.NEAREST)
            cell = Image.new("RGBA", (dw, dh))
            for ty in range(0, dh, tile.height):
                for tx in range(0, dw, tile.width):
                    cell.paste(tile, (tx, ty))  # no mask: copies alpha as is
            out.paste(cell, (x, y))
    glyphs, at = _label(name, w, h, text, cfg)
    if glyphs:
        ink = Image.new("L", (w, h))
        ink.paste(255, at, glyphs)
        out, alpha = _shade(out, ink, cfg), out.getchannel("A")
        out.paste(cfg["color"], (0, 0, w, h), ink)
        out.putalpha(alpha)  # too long text is cut off at the edge
    return out


TEXT_PAD = 8  # room around a text layer for its shadow and for tails like Q and ,


def render_text(text, cfg):
    """A text layer with TEXT_PAD transparent pixels on every side. Lines can be split with \\n."""
    lines, cap = [_glyphs(t, cfg["font"]) for t in text.split("\n")], _cap_height(cfg["font"])
    wide = max(4, *(g.width for g, _ in lines if g), 0)
    ink = Image.new("L", (wide + 2 * TEXT_PAD, cap + (len(lines) - 1) * (cap + cfg["gap"]) + 2 * TEXT_PAD))
    for i, (g, base) in enumerate(lines):
        if g:
            x = {"left": 0, "right": wide - g.width}.get(cfg["align"], (wide - g.width) // 2)
            # As a mask, so the blank rows around these letters don't erase the line above.
            ink.paste(255, (TEXT_PAD + x, TEXT_PAD + cap - base + i * (cap + cfg["gap"])), g)
    out = Image.new("RGBA", ink.size, cfg["shadow"])
    out.putalpha(_shadow_mask(ink, cfg["spread"]).point(lambda v: round(v * cfg["opacity"] / 100)) if cfg["opacity"] and cfg["spread"] else 0)
    letters = Image.new("RGBA", ink.size, cfg["color"])
    letters.putalpha(ink)
    return Image.alpha_composite(out, letters)
