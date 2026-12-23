"""Run: python test_render.py"""
from PIL import Image, ImageColor
import render as r

for name, s in r.STYLES.items():
    c, (w, h) = s["center"], s["size"]
    l, t, rt, b = c["x"], c["y"], w - c["x"] - c["width"], h - c["y"] - c["height"]
    cfg = r.default_settings(name)
    for st in r.STATES:
        src = Image.open(r.ROOT / "NineSlice" / s["color"] / f"{name}.{st}.png")
        assert r.render(name, st, "", cfg).tobytes() == src.tobytes(), (name, st, "native")
        W, H = 120, h + 9
        big = r.render(name, st, "", {**cfg, "width": W, "height": H})
        for a, d in (((0, 0, l, t), (0, 0, l, t)), ((w-rt, 0, w, t), (W-rt, 0, W, t)),
                     ((0, h-b, l, h), (0, H-b, l, H)), ((w-rt, h-b, w, h), (W-rt, H-b, W, H))):
            assert src.crop(a).tobytes() == big.crop(d).tobytes(), (name, st, "corner")
        assert r.render(name, st, "", {**cfg, "width": 1, "height": 1}).size == (l + rt, t + b)

    for font in (1, 2, 3, 4):
        for text in ("OK", "Buy", "Cancel"):
            cf = {**cfg, "font": font}
            outs = {st: r.render(name, st, text, cf) for st in r.STATES}
            assert len({o.size for o in outs.values()}) == 1 and {o.mode for o in outs.values()} == {"RGBA"}
            W, H = outs["normal"].size
            masks = set()
            for st, o in outs.items():
                blank = r.render(name, st, "", {**cf, "width": W, "height": H})
                # Magenta text, no shadow: each pixel is either pure text color or untouched button.
                look = {**cf["states"][st], "text": "#ff00fe", "opacity": 0}
                p = r.render(name, st, text, {**cf, "states": {st: look}})
                ink = tuple(q == (255, 0, 254, 255) for q in p.get_flattened_data())
                assert all(i or q == z for i, q, z in zip(ink, p.get_flattened_data(), blank.get_flattened_data())), "anti-aliased"
                masks.add(ink)
                color = ImageColor.getrgb(cf["states"][st]["text"]) + (255,)
                for i, q, z in zip(ink, o.get_flattened_data(), blank.get_flattened_data()):
                    assert (q == color) if i else (q[3] == z[3] and (z[3] or q == z)), "shadow spill"
            assert len(masks) == 1, "text moved between states"
            cols = [i % W for i, v in enumerate(ink) if v]
            rows = [i // W for i, v in enumerate(ink) if v]
            assert abs(min(cols) - (W - 1 - max(cols))) <= 1, "not centered"
            assert max(rows) + 1 == (H - r._cap_height(font)) // 2 + r._cap_height(font), "baseline"
assert r.missing_chars("OK שa!", 1) == ["ש"]
cfg = r.default_settings("orange_01")
assert r.text_fits("orange_01", "Buy now", cfg) and not r.text_fits("orange_01", "Buy now", {**cfg, "width": 20})
assert not r.text_fits("orange_01", "OK", {**cfg, "pressed_dy": 9})


def ink(style, text, cf, state="normal"):
    """(left, right) columns of text-colored pixels, and the image."""
    cf = {**cf, "states": {s: {**v, "text": "#ff00fe", "opacity": 0} for s, v in cf["states"].items()}}
    im = r.render(style, state, text, cf)
    xs = [i % im.width for i, p in enumerate(im.get_flattened_data()) if p == (255, 0, 254, 255)]
    return min(xs), max(xs) + 1, im


wide = {**cfg, "width": 80}
for text in ("Cancel", "Buy now"):
    natural = r._glyphs(text, 1)[0].width
    assert ink("orange_01", text, {**wide, "align": "left"})[:2] == (8, 8 + natural)
    assert ink("orange_01", text, {**wide, "align": "right"})[:2] == (72 - natural, 72)
    assert ink("orange_01", text, {**wide, "align": "justify"})[:2] == (8, 72)

for name in r.STYLES:  # icons and panel: fit on every style, keep its outline, size and alpha
    base = r.default_settings(name)
    for icon in [i for i in r.icon_names() if not i.startswith("my-")] if name == "orange_01" else ("arrow_right", "chevron_right"):
        for extra in ({}, {"icon_edge": True}, {"icon_panel": True}):
            for side in ("left", "right"):
                cf = {**base, "icon": icon, "icon_side": side, **extra}
                assert name != "orange_01" or r.text_fits(name, "OK", cf), (icon, cf)
                outs = [r.render(name, st, "OK", cf) for st in r.STATES]
                W, H = outs[0].size
                assert {o.size for o in outs} == {(W, H)}
                for st, o in zip(r.STATES, outs):
                    blank = r.render(name, st, "", {**base, "width": W, "height": H})
                    if extra.get("icon_panel"):
                        f, panel = r._face(name), r._layout(name, "OK", cf, W, H)[3]
                        seam = panel[2] - 1 if side == "left" else panel[0]
                        for x in range(W):  # outline untouched, except the 1px break at the seam
                            rows = [y for y in (*range(f[1]), *range(H - f[3], H)) if o.getpixel((x, y)) != blank.getpixel((x, y))]
                            assert not rows or (x == seam and len(rows) <= 2), (name, st, "panel covers border")
                            assert x == seam or all(o.getpixel((x, y))[3] == blank.getpixel((x, y))[3] or name == "gray_03" for y in range(H))
cf = {**r.default_settings("orange_01"), "icon": "house", "icon_dy": -8, "pressed_dy": 1}  # 14 x 11: sticks out at the top
H = r.STYLES["orange_01"]["size"][1]
assert not r.text_fits("orange_01", "OK", cf) and r.text_fits("orange_01", "OK", {**cf, "clip": False})
up = r.spill("orange_01", "OK", {**cf, "clip": False})
assert up == [0, 8 - (H - 11) // 2, 0, 0] and r.spill("orange_01", "OK", cf) == [0] * 4, up
for st in r.STATES:
    cut, whole = r.render("orange_01", st, "OK", cf), r.render("orange_01", st, "OK", {**cf, "clip": False})
    assert whole.size == (cut.width, cut.height + up[1]) and whole.crop((0, up[1], *whole.size)).tobytes() == cut.tobytes(), st  # the button itself stays the same
    assert {c for _, c in whole.crop((0, 0, whole.width, up[1])).getcolors()} <= {(0, 0, 0, 0), (*bytes.fromhex(cf["states"][st]["text"][1:]), 255)}, st  # above it: icon only, no shadow
assert r.render("orange_01", "normal", "OK", {**r.default_settings("orange_01"), "clip": False}).tobytes() == r.render("orange_01", "normal", "OK", r.default_settings("orange_01")).tobytes()
for name, p in r.PARTS.items():
    art, lo, plain = r._part(name), r.part_min(name), r.text_settings(name)
    assert r.render_part(name, *art.size, "", plain).tobytes() == art.tobytes(), name  # native = original art
    for w, h in (lo, (lo[0] + 1, lo[1]), (333, 277)):
        w, h = min(w, r.part_max(name)[0]), min(h, r.part_max(name)[1])
        im = r.render_part(name, w, h, "", plain)
        assert im.size == (w, h) and im.getpixel((0, 0)) == art.getpixel((0, 0)) and im.getpixel((w - 1, h - 1)) == art.getpixel((art.width - 1, art.height - 1))
        assert {c for _, c in im.getcolors(1 << 20)} <= {c for _, c in art.getcolors(1 << 20)}, name  # no blended colors
        for text in ("Qg,", "OK" * 20):  # text and shadow stay inside the shape
            assert r.render_part(name, w, h, text, {**plain, "opacity": 100, "spread": 5}).getchannel("A").tobytes() == im.getchannel("A").tobytes()
# The original NAME tag: same letters, same place.
im = r.render_part("tag_pink", 48, 16, "NAME", {**r.text_settings("tag_pink"), "opacity": 0})
white = [(x, y) for x in range(48) for y in range(16) if im.getpixel((x, y))[:3] == (255, 255, 255)]
assert (min(x for x, _ in white), min(y for _, y in white), max(x for x, _ in white), max(y for _, y in white)) == (5, 5, 24, 11)
plain = r.text_settings()
for n in range(1, 7):
    one, two = r.render_text("QUIT", {**plain, "font": n}), r.render_text("QUIT\nA", {**plain, "font": n, "gap": 0, "align": "right"})
    assert {v for _, v in one.getchannel("A").getcolors()} == {0, 255} and one.getbbox()[:2] == (r.TEXT_PAD, r.TEXT_PAD)
    assert two.width == one.width and two.height > one.height
    assert two.crop((0, 0, two.width, r.TEXT_PAD + r._cap_height(n))).tobytes() == one.crop((0, 0, one.width, r.TEXT_PAD + r._cap_height(n))).tobytes()
r.render_text("", plain)
for n, (file, cap) in r.TABS.items():  # the letters of the game's tabs
    font = r._tab_font(n)
    assert all(len({len(row) for row in rows}) == 1 for rows in font.values()) and len(font) > 80
    assert r._cap_height(n) == cap and all(r._glyphs(c, n)[0] for c in font)
    assert r.missing_chars("Az 09@", n) == ["@"] and r._glyphs(" ", n)[0] is None
assert r._glyphs("Guild", 8)[0].getbbox()[2:] == (28, 32) and r._glyphs("Equip", 8)[0].width == 28  # as in UserList.Tab and Shop.TabSell

for r.SMOOTH_OWN, r.SMOOTH_PX, r.SMOOTH_GAP in [(False, 13.97, 0.2)] + [(True, 14.8, 0.65)] * r.SMOOTH_FILE.exists():  # Open Sans, and Myriad where it is. Same size as the MOB LIST and SKILLS / ATTACKS art
    r._glyphs.cache_clear()
    r._cap_height.cache_clear()
    assert r._cap_height(r.SMOOTH) == 10
    assert r.missing_chars("SHOP & Quest 1/2: (a-z)! \u6f22", r.SMOOTH) == ["\u6f22"]
    for text, width in (("MOB LIST", 51), ("MOB PREVIEW", 79), ("SKILLS / ATTACKS", 94), ("CONVERTION SETTINGS", 126)):
        solid = r._glyphs(text, r.SMOOTH)[0].point(lambda v: 255 if v > 120 else 0).getbbox()
        assert abs(solid[2] - solid[0] - width) <= 1, text
    im = r.render_text("MOB", {**plain, "font": r.SMOOTH, "color": "#ff0000", "shadow": "#00ff00"})
    assert all(c[:3] == (255, 0, 0) for _, c in im.getcolors(9999) if c[3])  # soft edges carry no shadow color
for c in "Mm":  # Button02 uses Button01's M
    assert r._glyphs(c, 2)[0].tobytes() == r._glyphs(c, 1)[0].tobytes()
assert len({r._glyphs(t, 2)[0].getbbox()[1::2] for t in ("MAMMOTH", "HAT", "M")}) == 1  # same height as the rest
print("ok:", len(r.STYLES), "styles")
