"""Tabs, scrollbars, dropdowns, checkbox, slider and title bar buttons, put together from the game's own pieces in controls/.
The pieces are unchanged copies of UIWindow/Basic.img (BtMaxEdited: of UIWindow/Edited)."""
import re
from functools import lru_cache

from PIL import Image, ImageChops

import render as r

LOOKS = ["normal", "mouseOver", "pressed", "disabled"]
WHITE = {"color": "#ffffff", "on": "#ffffff", "opacity": 40}
DARK = {"color": "#000000", "on": "#000000"}
TAB = {"font": 8}  # the letters of the game's own tabs
CONTROLS = {}


@lru_cache(None)
def piece(name):
    with Image.open(r.ROOT / "controls" / f"{name}.png") as im:
        return im.convert("RGBA")


def _add(kind, layer, looks, styles, **more):
    for name, label, *text in styles:
        CONTROLS[name] = {"kind": kind, "layer": layer, "looks": looks, "label": label, "ink": "#000000", "text": {**r.text_settings(), **text[0]} if text else None, **more}


_add("title button", None, LOOKS, [("BtClose", "Close"), ("BtMin", "Minimize"), ("BtMax", "Maximize"), ("BtMaxEdited", "Maximize (yours)"),
                                   ("BtMin2", "Arrow down"), ("BtMax2", "Arrow up"), ("BtClose2", "Close, outline")])
_add("tabs", "Tabs", ["normal"], [
    ("Tab5", "Pink, red line", {**WHITE, **TAB}), ("Tab3", "Pink", {**WHITE, **TAB}), ("Tab2", "Pink, lower", {**WHITE, **TAB}), ("Tab6", "Pink, soft", {**WHITE, **TAB}), ("Tab8", "Pink, small", {**WHITE, **TAB}),
    ("Tab9", "Orange", {**WHITE, **TAB}), ("Tab", "White, slanted", {**DARK, **TAB}), ("Tab4", "Blue, slanted", {**DARK, **TAB}), ("Tab7", "Pale blue", {**DARK, **TAB})])
_add("dropdown", "Dropdown", [*LOOKS, "selected"], [
    ("ComboBox", "White", DARK), ("ComboBox3", "Beige", DARK), ("ComboBox4", "Blue", DARK), ("ComboBox5", "Black border", DARK), ("ComboBox2", "Dark, no arrow", {**WHITE, "opacity": 0})])
_add("checkbox", "Checkbox", ["normal", "disabled"], [("CheckBox", "Checkbox")])
_add("scrollbar", "Scrollbar", ["normal", "disabled"], [
    ("VScr", "Blue"), ("VScr2", "Brown"), ("VScr3", "Light blue"), ("VScr4", "Large blue"), ("VScr5", "Large blue, clear"), ("VScr6", "Gold"), ("VScr7", "Large orange"), ("VScr8", "Large brown")], axis=1)
_add("scrollbar, flat", "Scrollbar", ["normal", "disabled"], [
    ("HScr", "Blue"), ("HScr2", "Brown"), ("HScr3", "Light blue"), ("HScr4", "Large blue"), ("HScr5", "Large blue, clear")], axis=0)
_add("slider", "Slider", LOOKS, [("Slider", "Slider")])

for _name, _c in CONTROLS.items():  # size = to start with; step = how much wider the smallest size gets per extra tab
    _k, _c["step"] = _c["kind"], 0
    if _k == "title button":
        _c["layer"] = re.match("BtClose|BtMin|BtMax", _name)[0]
        _c["min"] = _c["max"] = _c["size"] = list(piece(f"{_name}.normal.0").size)
    elif _k == "checkbox":
        _c["min"] = _c["max"] = _c["size"] = list(piece("CheckBox.0").size)
    elif _k == "tabs":
        _h = max(piece(f"{_name}.left{s}").height for s in (0, 1))
        _c["step"] = piece(f"{_name}.middle0").width + 1
        _c["min"], _c["max"] = [piece(f"{_name}.left0").width + 1 + piece(f"{_name}.right0").width, _h], [2000, _h]
        _c["size"] = [None, _h]  # as wide as its captions
    elif _k == "dropdown":
        _h = 20 if _name == "ComboBox2" else 17
        _c["min"], _c["max"], _c["size"] = [12 if _h == 20 else 6 + piece(f"{_name}.normal.2").width, _h], [2000, _h], [100, _h]
    elif _k == "slider":
        _c["min"], _c["max"], _c["size"] = [30, 14], [2000, 14], [100, 14]
    else:
        _a, _base, _ends = _c["axis"], piece(f"{_name}.enabled.base").size, piece(f"{_name}.enabled.prev0").size
        for _key, _len in (("min", 2 * _ends[_a]), ("max", 2000), ("size", 120)):
            _c[_key] = [_len, _base[1]] if _a == 0 else [_base[0], _len]


def _tile(out, im, box):
    """Repeat im over box, alpha as is."""
    x0, y0, x1, y1 = box
    for y in range(y0, y1, im.height):
        for x in range(x0, x1, im.width):
            out.paste(im.crop((0, 0, min(im.width, x1 - x), min(im.height, y1 - y))), (x, y))


def _ink(out, texts, cfg):
    """texts: [(text, color, left, right, align, font)]. Returns ([(mask of out's height, color, left)], whether all of it fits)."""
    cap = max(r._cap_height(font) for *_, font in texts)  # with several fonts, all stand on one line
    inks, fits = [], True
    for text, color, left, right, align, font in texts:
        glyphs, base = r._glyphs(text, font)
        if not glyphs or right <= left:
            fits = fits and not glyphs
            inks.append(None)
            continue
        room = right - left
        at = ({"left": 0, "right": room - glyphs.width}.get(align, (room - glyphs.width) // 2) + cfg["dx"], (out.height - cap) // 2 + cap - base + cfg["dy"])
        _, top, _, bottom = glyphs.getbbox()
        fits = fits and at[0] >= 0 and at[0] + glyphs.width <= room and at[1] + top >= 0 and at[1] + bottom <= out.height
        mine = Image.new("L", (room, out.height))
        mine.paste(255, at, glyphs)
        inks.append((mine, color, left))
    return inks, fits


def _caption(out, texts, cfg):
    """Returns (out with the texts on it, whether all of it fits)."""
    inks, fits = _ink(out, texts, cfg)
    ink, alpha = Image.new("L", out.size), out.getchannel("A")
    for mine, _, left in filter(None, inks):
        ink.paste(mine, (left, 0))
    out = r._shade(out, ink, cfg)
    for mine, color, left in filter(None, inks):
        out.paste(color, (left, 0, left + mine.width, out.height), mine)
    out.putalpha(alpha)
    return out, fits


def tab_names(text):
    return text.split("\n")


def _tabs(name, texts, on, width, cfg):
    """The bar without its titles, and those: (picture, texts for _caption). on: the selected tab, -1 = none."""
    fonts = cfg.get("fonts") or [cfg["font"]] * len(texts)
    p = lambda part, s: piece(f"{name}.{part}{s}")
    n, height = len(texts), CONTROLS[name]["max"][1]
    left, right, mid = (p(k, 0).width for k in ("left", "right", "middle"))
    if width is None:
        fills = [max(1, mask.width + cfg.get("pad", 8)) if (mask := r._glyphs(t, f)[0]) else 1 for t, f in zip(texts, fonts)]
    else:
        room = max(n, width - left - right - mid * (n - 1))
        fills = [room * (i + 1) // n - room * i // n for i in range(n)]
    out = Image.new("RGBA", (left + right + mid * (n - 1) + sum(fills), height))

    def put(im, x, w=None):
        _tile(out, im, (x, height - im.height, x + (w or im.width), height))
        return x + (w or im.width)

    x, start, captions = put(p("left", int(on == 0)), 0), 0, []
    for i, w in enumerate(fills):
        x = put(p("fill", int(i == on)), x, w)
        end = x + (mid // 2 if i < n - 1 else right)
        captions.append((texts[i], cfg["on" if i == on else "color"], start, end, "center", fonts[i]))
        start = end
        x = put(p("middle", 1 if i == on else 2 if i + 1 == on else 0) if i < n - 1 else p("right", int(i == on)), x)
    return out, captions


def tab_titles(name, text, width, cfg):
    """Every title by itself, the way the game keeps them: its letters and their shadow, nothing of the tab.
    -> [(title, [x, y, w, h] in the bar, {"enabled": picture when selected, "disabled": when not})]. Tabs without a title are left out."""
    texts, out = tab_names(text), []
    if width is not None:
        width = max(width, CONTROLS[name]["min"][0] + CONTROLS[name]["step"] * (len(texts) - 1))
    for i, title in enumerate(texts):
        pics = {}
        for look, on in (("enabled", i), ("disabled", -1)):
            bar, captions = _tabs(name, texts, on, width, cfg)
            if not (ink := _ink(bar, captions, cfg)[0][i]):
                continue
            mask = Image.new("L", bar.size)
            mask.paste(ink[0], (ink[2], 0))
            im, letters = Image.new("RGBA", bar.size), Image.new("RGBA", bar.size, ink[1])
            if cfg["opacity"] and cfg["spread"]:
                im = Image.new("RGBA", bar.size, cfg["shadow"])
                im.putalpha(r._shadow_mask(mask, cfg["spread"]).point(lambda v: round(v * cfg["opacity"] / 100)))
            letters.putalpha(mask)
            im.alpha_composite(letters)  # their edges are soft
            im.putalpha(ImageChops.multiply(im.getchannel("A"), bar.getchannel("A").point(lambda v: 255 if v else 0)))  # stays inside the tab
            pics[look] = im
        boxes = [b for im in pics.values() if (b := im.getbbox())]
        if boxes:
            x, y, right, bottom = (f(v) for f, v in zip((min, min, max, max), zip(*boxes)))
            out.append((title, [x, y, right - x, bottom - y], {look: im.crop((x, y, right, bottom)) for look, im in pics.items()}))
    return out


def _bar(name, size, look):
    kind = "disabled" if look == "disabled" else "enabled"
    base, end = piece(f"{name}.{kind}.base"), "" if kind == "disabled" else "0"
    first, last = piece(f"{name}.{kind}.prev{end}"), piece(f"{name}.{kind}.next{end}")
    out = Image.new("RGBA", size)
    _tile(out, base, (0, 0, *size))
    out.paste(first, (0, 0))
    out.paste(last, (size[0] - last.width, size[1] - last.height))
    return out


def bar_places(name, w, h, value):
    """Where the arrows and the knob of a scrollbar are: {part: [x, y, w, h]}. No knob if there is no room for it."""
    axis, first, last, thumb = CONTROLS[name]["axis"], *(piece(f"{name}.enabled.{p}0").size for p in ("prev", "next", "thumb"))
    out = {"prev": [0, 0, *first], "next": [w - last[0], h - last[1], *last]}
    room = (w, h)[axis] - first[axis] - last[axis] - thumb[axis]
    if room >= 0:
        at = [(w - thumb[0]) // 2, (h - thumb[1]) // 2]
        at[axis] = first[axis] + round(room * value / 100)
        out["thumb"] = [*at, *thumb]
    return out


def _bar_files(name, size):
    """The bar whole and in parts, with the game's own numbers: prev0, prev1, thumb0..."""
    files = {look: _bar(name, size, look) for look in ("enabled", "disabled")}
    for look, end in (("enabled", ""), ("disabled", "Disabled")):
        files["track" + end] = Image.new("RGBA", size)
        _tile(files["track" + end], piece(f"{name}.{look}.base"), (0, 0, *size))
        for p in sorted((r.ROOT / "controls").glob(f"{name}.{look}.*.png")):
            if (part := p.name.split(".")[2]) != "base":
                files[part + end] = piece(p.stem)
    return files


def draw(name, w, h, text, cfg, value, look):
    """-> (picture as shown, {file name: picture} to export, whether the text fits). value: selected tab, percent, or 1 = checked."""
    c = CONTROLS[name]
    kind = c["kind"]
    if kind == "tabs":
        texts = tab_names(text)
        if w is not None:
            w = max(w, c["min"][0] + c["step"] * (len(texts) - 1))
        shown, fits = _caption(*_tabs(name, texts, min(value, len(texts) - 1), w, cfg), cfg)
        return shown, {p.stem.split(".")[1]: piece(p.stem) for p in sorted((r.ROOT / "controls").glob(f"{name}.*.png"))}, fits
    w, h = (min(hi, max(lo, v)) for lo, v, hi in zip(c["min"], (w or 0, h or 0), c["max"]))
    if kind == "title button":
        files = {s: piece(f"{name}.{s}.0") for s in LOOKS}
        return files[look], files, True
    if kind == "checkbox":
        files = {s: piece(f"CheckBox.{i}") for i, s in enumerate(("off", "on", "offDisabled", "onDisabled"))}
        return files[("on" if value else "off") + ("Disabled" if look == "disabled" else "")], files, True
    if kind == "dropdown":
        files, fits = {}, True
        for s in c["looks"]:
            out = Image.new("RGBA", (w, h))
            if name == "ComboBox2":  # one piece, and without the 'selected' look
                im = piece(f"{name}.{'normal' if s == 'selected' else s}.0")
                cap, fill, arrow = im.crop((0, 0, 6, h)), im.crop((10, 0, 11, h)), im.crop((75, 0, 81, h))
            else:
                cap, fill, arrow = (piece(f"{name}.{s}.{i}") for i in range(3))
            _tile(out, fill, (cap.width, 0, w - arrow.width, h))
            out.paste(cap, (0, 0))
            out.paste(arrow, (w - arrow.width, 0))
            files[s], ok = _caption(out, [(text, cfg["color"], 6, w - arrow.width, cfg["align"], cfg["font"])], cfg)
            fits = fits and ok
        return files[look], files, fits
    if kind == "slider":
        track = Image.new("RGBA", (w, h))
        ends = piece("Slider.left"), piece("Slider.right")
        _tile(track, piece("Slider.mid"), (ends[0].width, 3, w - ends[1].width, 11))
        track.paste(ends[0], (0, 3))
        track.paste(ends[1], (w - ends[1].width, 3))
        files = {"track": track, **{f"thumb.{s}": piece(f"Slider.thumb{s[0].upper() + s[1:]}") for s in LOOKS}}
        shown, thumb = track.copy(), files[f"thumb.{look}"]
        shown.alpha_composite(thumb, (round((w - thumb.width) * value / 100), 0))
        return shown, files, True
    shown, at = _bar(name, (w, h), look), bar_places(name, w, h, value).get("thumb")
    if at and look != "disabled":
        shown.alpha_composite(piece(f"{name}.enabled.thumb0"), tuple(at[:2]))
    return shown, _bar_files(name, (w, h)), True
