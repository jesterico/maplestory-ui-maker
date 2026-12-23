"""Run: python test_app.py  (exports to a temp folder)"""
import re
import tempfile
from pathlib import Path

from PIL import Image, ImageChops
import app
import render as r

with tempfile.TemporaryDirectory() as tmp:
    app.OUT = Path(tmp)
    cfg = r.default_settings("pink_02")
    req = lambda *items, **kw: {"style": "pink_02", "cfg": cfg, "items": [{"name": n, "text": t} for n, t in items], **kw}

    def refused(body):
        try:
            app.api_export(body)
        except app.Bad:
            return True

    two = req(("BtOK", "OK"), ("BtCancel", "Cancel"), equal=True)
    assert app.api_export(two)["exported"] == ["BtOK", "BtCancel"]
    ims = [Image.open(p) for p in Path(tmp).glob("*/*.png")]
    assert len(ims) == 8 and {i.mode for i in ims} == {"RGBA"} and len({i.size for i in ims}) == 1
    assert {p.stem for p in Path(tmp).glob("BtOK/*")} == set(r.STATES)

    ok = Path(tmp) / "BtOK/normal.png"
    ok.write_bytes(b"mine")
    assert app.api_export(two) == {"exists": ["BtOK", "BtCancel"]} and ok.read_bytes() == b"mine"
    app.api_export({**two, "overwrite": True})
    with Image.open(ok) as a:  # export equals preview, pixel for pixel
        import base64, io
        shown = app.api_render(two)["items"][0]["states"]["normal"].split(",")[1]
        assert a.tobytes() == Image.open(io.BytesIO(base64.b64decode(shown))).tobytes()

    for bad in ("", "..", "../x", "a/b", "C:x", "NUL", "BtOK."):
        assert refused(req((bad, "OK"))), bad
    assert refused(req(("BtA", "a"), ("bta", "b"))) and refused(req(("BtHe", "ש"))) and refused(req())
    assert refused({**two, "cfg": {**cfg, "width": 10**9}}) and refused({**two, "cfg": {**cfg, "states": {}}})
    assert refused({**two, "cfg": {**cfg, "icon": "../render"}}) and refused({**two, "cfg": {**cfg, "align": "x"}})
    old = {k: v for k, v in cfg.items() if k != "align" and "icon" not in k}  # settings from before icons existed
    assert app.parse({**two, "cfg": old})[1] == app.parse(two)[1]
    pick = Path(tmp) / "picked"  # exporting to a chosen folder
    assert refused({**two, "folder": str(pick)}) and refused({**two, "folder": "relative"})
    pick.mkdir()
    assert app.api_export({**two, "folder": str(pick)})["folder"] == str(pick)
    assert len(list(pick.glob("*/*.png"))) == 8
    assert app.api_export({**two, "folder": str(pick)}) == {"exists": ["BtOK", "BtCancel"]}
    [i.close() for i in ims]
with tempfile.TemporaryDirectory() as tmp:
    app.PROJECTS = Path(tmp)

    def rejects(f, body):
        try:
            f(body)
        except app.Bad:
            return True

    save = lambda name, rev, **kw: app.api_store({"name": name, "doc": {"rev": rev, "nodes": [], **kw}})
    assert save("חלון 1", 0) == {"rev": 1} and save("חלון 1", 1, x=5) == {"rev": 2}
    assert save("חלון 1", 1, x=6) == {"conflict": True} and app.api_open({"name": "חלון 1"})["doc"]["x"] == 5
    assert rejects(app.api_store, {"name": "b", "by": "x", "doc": {"rev": 0, "nodes": []}})
    save("b", 0)
    assert rejects(app.api_rename, {"old": "b", "new": "חלון 1"})
    app.api_rename({"old": "b", "new": "c"})
    assert set(app.project_names()) == {"חלון 1", "c"}
    for bad in ("", "../x", "a/b", "a\\b", "nul", "NUL.x", "x.", ".x", None, "a" * 61):
        assert rejects(app.api_open, {"name": bad}) and rejects(app.api_store, {"name": bad, "doc": {"nodes": []}}), bad
with tempfile.TemporaryDirectory() as tmp:  # whole windows
    import json
    app.PROJECTS, out = Path(tmp) / "p", Path(tmp) / "out"
    out.mkdir()
    cfg, ids = r.default_settings("orange_01"), iter(range(99))
    node = lambda type, x, y, **kw: {"id": f"n{next(ids)}", "type": type, "x": x, "y": y, "cfg": {}, "text": "", **kw}
    box = lambda x, y, w, h, **kw: node("box", x, y, **{"style": "beige", "w": w, "h": h, **kw})
    button = lambda x, y, text, **kw: node("button", x, y, style="orange_01", **{"cfg": cfg, "text": text, **kw})
    group = lambda *kids, **kw: {"id": f"n{next(ids)}", "type": "group", "children": list(kids), **kw}
    dot = "data:image/png;base64," + base64.b64encode(app.png(Image.new("RGBA", (2, 1), "#ff0000"))).decode()
    ok, flat, over = button(130, 150, "OK"), button(110, 120, "BUY"), box(125, 145, 20, 20)
    win = node("window", 100, 50, style="window", w=160, h=190, text="SHOP", children=[
        box(110, 80, 50, 30), ok, button(130, 180, "OK"), group(box(110, 118, 60, 30), flat, out="bg"), over,
        group(box(200, 90, 10, 10, style="slot"), node("image", 195, 95, src="s", w=4, h=2), out="own"), group(button(200, 150, "NO")), box(0, 0, 9, 9, hidden=True),
        node("control", 110, 75, style="Tab5", text="A\nBB", w=None, h=21, value=1), node("control", 240, 80, style="VScr4", w=15, h=100, value=50), node("control", 239, 58, style="BtClose", w=12, h=12)])
    solo = group(node("image", 500, 500, src="s", w=2, h=1), button(510, 510, "GO"))
    app.api_store({"name": "w", "doc": {"nodes": [win, solo], "assets": {"s": dot}}})
    names = {win["id"]: "MY SHOP", solo["id"]: "nul", ok["id"]: "BtOK", over["id"]: "Cover", win["children"][2]["id"]: "btok",
             win["children"][5]["id"]: "a/b..", win["children"][6]["children"][0]["id"]: "backgrnd",
             **{n["id"]: name for n, name in zip(win["children"][8:], ("Tabs", "Scroll", "BtClose"))}}
    ask = {"name": "w", "folder": str(out), "ids": [win["id"], solo["id"]], "names": names}
    plain = {**ask, "folder": str(Path(tmp) / "plain")}  # what Basic.img has stays out, unless asked for: only where it goes, and the titles of tabs
    Path(plain["folder"]).mkdir()
    app.api_export_windows(plain)
    shop = Path(plain["folder"]) / "MY_SHOP"
    titles = [f"Tabs/{look}.{i}.png" for look in ("enabled", "disabled") for i in (0, 1)]
    assert sorted(p.relative_to(shop).as_posix() for p in shop.rglob("*.png") if p.parent.name in ("Tabs", "Scroll")) == sorted(titles)
    tabs, scroll = json.loads((shop / "layout.json").read_text("utf-8"))["items"][4:6]
    assert "files" not in tabs and "files" not in scroll and tabs["basic"] == "Tab5" and scroll["basic"] == "VScr4" and scroll["parts"]
    for t in tabs["titles"]:
        for f in t["files"].values():
            with Image.open(shop / f) as im:
                assert im.size == (t["w"], t["h"]) and t["x"] >= tabs["x"] and t["x"] + t["w"] <= tabs["x"] + tabs["w"]
    one = {**ask, "folder": plain["folder"], "format": "img"}
    assert app.api_export_windows(one)["exported"] == ["w.img"] and app.api_export_windows(one) == {"exists": ["w.img", "w.json"]} and rejects(app.api_export_windows, {**one, "format": "exe"})
    spots = json.loads((Path(plain["folder"]) / "w.json").read_text("utf-8"))["MY_SHOP"]["items"]
    assert [(i.get("node"), i["type"]) for i in spots[:4]] == [("BtOK", "button"), ("btok_2", "button"), ("a_b", "image"), ("backgrnd_2", "button")]
    ask["also"] = ["tabs", "scrollbar"]
    done = app.api_export_windows(ask)
    assert done["exported"] == ["MY_SHOP", "nul_"] and len(done["notes"]) == 1 and '"Cover" lies on top of "BtOK"' in done["notes"][0]
    shop = out / "MY_SHOP"
    assert sorted(p.relative_to(shop).as_posix() for p in shop.rglob("*.png")) == sorted(
        ["backgrnd.png", "a_b.png", *titles, *(f"Tabs/{p}.png" for p in ("left0", "left1", "middle0", "middle1", "middle2", "right0", "right1", "fill0", "fill1")), *(f"Scroll/{s}.png" for s in ("enabled", "disabled", "track", "trackDisabled", "prevDisabled", "nextDisabled", *(p + i for p in ("prev", "next", "thumb") for i in "012"))), *(f"BtClose/{s}.png" for s in r.STATES), *(f"{b}/{s}.png" for b in ("BtOK", "btok_2", "backgrnd_2") for s in r.STATES)])
    lay = json.loads((shop / "layout.json").read_text("utf-8"))
    assert lay["size"] == [160, 190] and lay["background"] == {"file": "backgrnd.png", "x": 0, "y": 0, "w": 160, "h": 190}
    assert [(i["name"], i["type"], i["x"], i["y"]) for i in lay["items"]] == [("BtOK", "button", 30, 100), ("btok_2", "button", 30, 130), ("a_b", "image", 95, 40), ("backgrnd_2", "button", 100, 100),
                                                                              ("Tabs", "tabs", 10, 25), ("Scroll", "scrollbar", 140, 30), ("BtClose", "button", 139, 8)]
    parts, bar = lay["items"][5]["parts"], Image.open(shop / "Scroll/track.png")  # the parts put together are the whole bar
    assert parts == {"prev": {"x": 0, "y": 0, "w": 15, "h": 13}, "next": {"x": 0, "y": 87, "w": 15, "h": 13}, "thumb": {"x": 0, "y": 37 + 0, "w": 15, "h": 25}}, parts
    for p in ("prev", "next"):
        with Image.open(shop / f"Scroll/{p}0.png") as im:
            bar.paste(im, (parts[p]["x"], parts[p]["y"]))
    with Image.open(shop / "Scroll/enabled.png") as im:
        assert im.tobytes() == bar.tobytes()
    want = Image.new("RGBA", (160, 190))
    want.alpha_composite(r.render_part("window", 160, 190, "SHOP", r.text_settings("window")))
    for b in (win["children"][0], win["children"][3]["children"][0]):
        want.alpha_composite(r.render_part("beige", b["w"], b["h"], "", r.text_settings("beige")), (b["x"] - 100, b["y"] - 50))
    want.alpha_composite(r.render("orange_01", "normal", "BUY", cfg), (10, 70))
    want.alpha_composite(r.render_part("beige", 20, 20, "", r.text_settings("beige")), (25, 95))
    with Image.open(shop / "backgrnd.png") as a, Image.open(shop / "BtOK/pressed.png") as b, Image.open(shop / "a_b.png") as c, Image.open(out / "nul_/backgrnd.png") as d:
        assert a.mode == "RGBA" and a.tobytes() == want.tobytes() and b.tobytes() == r.render("orange_01", "pressed", "OK", cfg).tobytes()
        assert c.size == (15, 10) and c.getpixel((0, 5)) == c.getpixel((3, 6)) == (255, 0, 0, 255) and c.getpixel((0, 0))[3] == 0
        assert d.getpixel((0, 0)) == (255, 0, 0, 255) and d.getpixel((5, 5))[3] == 0
    pic = lambda n: Image.open(io.BytesIO(base64.b64decode(app.api_png({"name": "w", "id": n["id"]})["image"].split(",", 1)[1])))
    assert pic(ok).tobytes() == r.render("orange_01", "normal", "OK", cfg).tobytes()  # quick PNG: a button, a window with all that's on it, a group, a hidden box
    assert pic(win).size == (160, 190) and pic(win).crop((30, 130, 40, 140)).tobytes() != want.crop((30, 130, 40, 140)).tobytes() and pic(win).crop((0, 0, 100, 20)).tobytes() == want.crop((0, 0, 100, 20)).tobytes()
    assert pic(win["children"][5]).size == (15, 10) and pic(win["children"][7]).size == tuple(r.part_min("beige"))
    assert rejects(app.api_png, {"name": "w", "id": "zz"}) and rejects(app.api_png, {"name": "w", "id": []})
    tall = {**cfg, "icon": "house", "icon_dy": -8, "clip": False}  # an icon that sticks out: whole in the picture, whose place moves along
    up = r.spill("orange_01", "GO", tall)[1]
    pics = [group(button(10, 20, "GO", cfg=tall), layout={"dir": "v"}, x=0, y=0, w=100, h=60), group(button(10, 0, "GO", cfg=tall, out="bg"), layout={"dir": "v"}, x=0, y=0, w=100, h=60)]
    app.api_store({"name": "tall", "doc": {"nodes": pics, "assets": {}}})
    app.api_export_windows({"name": "tall", "folder": str(out), "ids": [g["id"] for g in pics], "names": {pics[0]["id"]: "own", pics[1]["id"]: "flat", pics[0]["children"][0]["id"]: "Go"}})
    item, whole = json.loads((out / "own/layout.json").read_text("utf-8"))["items"][0], r.render("orange_01", "normal", "GO", tall)
    assert up > 0 and [item[k] for k in "xywh"] == [10, 20 - up, *whole.size]
    with Image.open(out / "own/Go/normal.png") as a, Image.open(out / "flat/backgrnd.png") as b:
        assert a.tobytes() == whole.tobytes() and b.size == (100, 60 + up) and b.crop((10, 0, 10 + whole.width, whole.height)).tobytes() == whole.tobytes()
    padded = group(node("image", 510, 505, src="s", w=2, h=1), layout={"dir": "v"}, x=500, y=500, w=30, h=12)  # keeps the frame of its auto layout
    app.api_store({"name": "pad", "doc": {"nodes": [padded], "assets": {"s": dot}}})
    app.api_export_windows({"name": "pad", "folder": str(out), "ids": [padded["id"]], "names": {padded["id"]: "pad"}})
    with Image.open(out / "pad/backgrnd.png") as a:
        assert a.size == (30, 12) and a.getbbox() == (10, 5, 12, 6)
    (shop / "backgrnd.png").write_bytes(b"mine")
    assert app.api_export_windows(ask) == {"exists": ["MY_SHOP", "nul_"]} and (shop / "backgrnd.png").read_bytes() == b"mine"
    assert app.api_export_windows({**ask, "overwrite": True})["exported"] and (shop / "backgrnd.png").read_bytes() != b"mine"
    for wrong in ({"folder": str(out / "no")}, {"ids": ["zz"]}, {"ids": []}, {"name": "../w"}, {"ids": None}, {"also": ["x"]}, {"also": "tabs"}, {"also": [[]]}):
        assert rejects(app.api_export_windows, {**ask, **wrong}), wrong
import base64
with tempfile.TemporaryDirectory() as tmp:  # the user's own icons
    r.MY_ICONS, app.PROJECTS, app.SETTINGS, was = Path(tmp) / "my", Path(tmp) / "p", Path(tmp) / "s.json", (r.MY_ICONS, app.PROJECTS, app.SETTINGS)
    data = lambda im: "data:image/png;base64," + base64.b64encode(app.png(im)).decode()
    star = Image.new("RGBA", (12, 9), (255, 255, 255, 0))
    star.paste("#ffffff", (3, 2, 8, 7))
    got = app.api_icon({"name": "../My Star!", "data": data(star)})
    assert got["name"] == "my-my_star" and got["icons"][-1] == "my-my_star" and [p.name for p in r.MY_ICONS.iterdir()] == ["my-my_star.png"]
    im, tinted = r._icon("my-my_star", "normal")
    assert im.size == (5, 5) and tinted  # empty edges gone; pure white takes the text color
    assert app.api_icon({"name": "my star", "data": data(star)})["name"] == "my-my_star"  # the same again: no copy
    assert app.api_icon({"name": "my star", "data": data(Image.new("RGBA", (3, 3), "red"))})["name"] == "my-my_star_2"  # another one: nothing overwritten
    cfg = {**r.default_settings("orange_01"), "icon": "my-my_star_2"}
    out = app.parse({"style": "orange_01", "cfg": cfg, "items": []})
    assert (255, 0, 0, 255) in {c for _, c in r.render("orange_01", "normal", "OK", out[1]).getcolors(1 << 16)}
    for bad in ({"name": "a", "data": "x,aGk="}, {"name": "a"}, {"name": "a", "data": data(Image.new("RGBA", (300, 2), "red"))}, {"name": "a", "data": data(Image.new("RGBA", (3, 3)))}):
        assert rejects(app.api_icon, bad), bad
    app.api_store({"name": "x", "doc": {"nodes": [{"cfg": cfg}]}})
    assert rejects(app.api_icon_remove, {"name": "my-my_star_2"}) and rejects(app.api_icon_remove, {"name": "coin"}) and rejects(app.api_icon_remove, {"name": "my-../x"})
    assert "my-my_star" not in app.api_icon_remove({"name": "my-my_star"})["icons"] and (r.MY_ICONS / "removed/my-my_star.png").exists()
    r.MY_ICONS, app.PROJECTS, app.SETTINGS = was
import controls
tab = lambda text="ONE\nTWO", **cfg: app.draw_control({"style": "Tab2", "text": text, "w": None, "h": None, "cfg": cfg})
for f in (8, 9):  # one font everywhere, said per tab or once: the same picture
    assert tab(font=f)[0].tobytes() == tab(font=8, fonts=[f, f])[0].tobytes()
one, two, mixed = (tab(**k)[0] for k in ({"font": 8}, {"font": 9}, {"font": 8, "fonts": [8, 9]}))
assert two.width < mixed.width < one.width  # each tab as wide as its own font needs
assert tab(font=8, fonts=[9])[0].tobytes() == tab(font=8, fonts=[9, 8])[0].tobytes()  # none given: the font of the bar
assert app.missing("a~\n~", {"font": 8, "fonts": [8, 1]}) == ["~"] and app.missing("a\n~", {"font": 8, "fonts": [8, 1]}) == []
for wrong in ("x", [99], ["8"], {"a": 1}):
    try:
        tab(font=8, fonts=wrong)
        raise SystemExit(f"accepted {wrong}")
    except app.Bad:
        pass
for name, c in controls.CONTROLS.items():
    base = {"style": name, "w": c["size"][0], "h": c["size"][1], "text": "ONE\nTWO" if c["kind"] == "tabs" else ""}
    for look in c["looks"]:
        im, files, _, _, fits = app.draw_control({**base, "look": look, "value": 1})
        assert fits and files and (im.height == c["size"][1] and im.width == (c["size"][0] or im.width)), name
        assert c["kind"] == "tabs" or {i.size for f, i in files.items() if not re.match("thumb|prev|next", f)} == {im.size}, name  # all states equally large
    for w, h in ((1, 1), (333, 333)):  # any size: ends and arrows stay whole
        im = app.draw_control({**base, "w": w, "h": h})[0]
        assert c["min"][0] <= im.width <= c["max"][0] and c["min"][1] <= im.height <= c["max"][1], name
    if c["kind"] == "tabs":  # the titles laid on the empty bar give the very same picture; each title is as large selected as not
        text, cfg = "ONE\n\nThree", app.draw_control(base)[3]
        found = controls.tab_titles(name, text, None, cfg)
        assert [t for t, *_ in found] == ["ONE", "Three"], name
        for on in (0, 1, 2):
            bar = controls._tabs(name, text.split("\n"), on, None, cfg)[0]
            for t, (x, y, w, h), pics in found:
                assert {i.size for i in pics.values()} == {(w, h)}, name
                bar.alpha_composite(pics["enabled" if t == text.split("\n")[on] else "disabled"], (x, y))
            whole = app.draw_control({**base, "text": text, "value": on})[0]
            assert max(hi for _, hi in ImageChops.difference(bar, whole).getextrema()) <= 1, (name, on)
    if c["kind"] == "tabs":  # auto width equals the same width set by hand when captions are equal; unselected ends are the game's own
        im, files, *_ = app.draw_control({**base, "value": 0})
        left, right = controls.piece(f"{name}.left1"), controls.piece(f"{name}.right0")
        assert im.crop((0, im.height - left.height, left.width, im.height)).tobytes() == left.tobytes(), name
        assert im.crop((im.width - right.width, im.height - right.height, im.width, im.height)).tobytes() == right.tobytes(), name
        assert app.draw_control({**base, "w": im.width})[0].size == im.size, name
for wrong in ({"value": 101}, {"look": "x"}, {"cfg": {"on": "red"}}, {"text": "\n" * 20}, {"w": 0}):
    assert rejects(app.api_draw, {"style": "Tab5", "text": "A", "h": 21, **wrong}), wrong
assert app.text_config({"font": 1, "color": "#123456"}, "header")["font"] == app.r.SMOOTH  # the header bar has one font only
for name, p in app.r.PARTS.items():
    if p["kind"] == "window" and p["text"]:
        assert app.text_config({"font": 4}, name)["font"] == 2, name  # window titles: Button02
assert app.text_config({"font": 1}, "tag_pink")["font"] == 1
for name, p in app.r.PARTS.items():  # auto layout needs to know the room inside every window
    if p["kind"] == "window":
        left, top, right, bottom = p["inset"]
        assert left + right < p["size"][0] and top + bottom < p["size"][1], name
with tempfile.TemporaryDirectory() as tmp:  # windows of the game
    app.PROJECTS, was = Path(tmp) / "p", app.PROJECTS
    for w in app.library():
        got = app.api_library({"name": w["name"]})
        node, pics = got["node"], got["assets"]
        with Image.open(app.LIBRARY / (w["back"].replace("/", ".") + ".png")) as back:
            for k in node["children"]:  # everything is a known picture or control, and lies on the window
                assert 0 <= k["x"] and 0 <= k["y"] and k["x"] + (k["w"] or 1) <= back.width and k["y"] + k["h"] <= back.height, (w["name"], k["name"] if "name" in k else k["style"])
                assert k["type"] == "control" or set(k.get("states", {}).values()) <= set(pics), w["name"]
                assert k is node["children"][0] or k["type"] == "control" or k.get("out") == "own" or set(k["states"]) == set(r.STATES), w["name"]
            files, notes = app.export_unit(node, pics, {k["id"]: k.get("name", "x") for k in (node, *node["children"])})
            with Image.open(io.BytesIO(files[w["back"].rsplit("/", 1)[1] + ".png"])) as im:  # the background comes out exactly as the game has it
                assert not notes and im.size == back.size and im.tobytes() == Image.alpha_composite(Image.new("RGBA", back.size), back.convert("RGBA")).tobytes(), w["name"]  # (transparent pixels have no color)
        for f, data in files.items():  # and so does every button
            if m := re.fullmatch(r"(.+)/(normal|mouseOver|pressed|disabled)\.png", f):
                found = [k for k in node["children"] if k.get("name") == m[1]]
                if found:
                    with Image.open(io.BytesIO(data)) as a, Image.open(io.BytesIO(base64.b64decode(pics[found[0]["states"][m[2]]].split(",")[1]))) as b:
                        assert a.tobytes() == b.convert("RGBA").tobytes(), f
        assert app.library_png(w["name"])[:4] == b"\x89PNG"
    got = app.api_library({"name": "Guild"})  # as a .img: the game's own tree, places and origins
    tree, places = app.img_tree(app.export_unit(got["node"], got["assets"], {k["id"]: k.get("name", "x") for k in got["node"]["children"]}, ("scrollbar",))[0])
    info = tree["Guild"]["GuildInfo"]
    assert {"normal", "mouseOver", "pressed", "disabled"} == set(info["BtInvite"]) and info["BtInfo"]["normal"]["0"][1] == (23, 9) and isinstance(info["guildinfo0"], tuple) and isinstance(tree["backgrnd2"], tuple)
    assert {"prev0", "thumb0", "base"} <= set(tree["VScr4"]["enabled"]) and len(tree["Tab"]["enabled"]) == 5
    assert [(i["x"], i["y"]) for i in places["items"] if i.get("node") == "Guild/GuildInfo/BtInfo"] == [(238 + 23, 363 + 9)]
    pic = Image.new("RGBA", (2, 1), (1, 2, 3, 4))
    made = app.img.write({"Shop": {"backgrnd": (pic, (200, -1))}, "\u05d7": {}})
    assert made[:2] == b"\x73\xf8"
    plain = lambda raw: "".join(chr(c ^ app.img.KEY[i] ^ (0xAA + i)) for i, c in enumerate(raw))
    assert plain(made[2:10]) == "Property" and made[10:13] == b"\0\0\2" and plain(made[15:19]) == "Shop"
    names = lambda name, also=(): (lambda n: app.export_unit(n["node"], n["assets"], {k["id"]: k.get("name", "x") for k in n["node"]["children"]}, also)[0])(app.api_library({"name": name}))
    assert "Friend/BtAddFriend/normal.png" in names("Buddy") and "BtExit/pressed.png" in names("Shop") and not any("BtClose" in f for f in names("Buddy"))
    assert "BtClose/normal.png" in names("Buddy", ("buttons",)) and sum("BtApUp" in f for f in names("Stat")) == 4  # one button in six places: exported once
    assert "TabSell/enabled.4.png" in names("Shop") and "Tab/disabled.2.png" in names("Item")
    guild = names("Guild")
    assert {"backgrnd2.png", "Guild/GuildInfo/guildinfo0.png", "BtLeft/disabled.png"} <= set(guild) and not any("guildinfo2_2" in f for f in guild) and "backgrnd3.png" in names("Buddy")
    layout = json.loads(names("Shop")["layout.json"])
    odd = app.api_library({"name": "Guild"})
    odd["node"]["children"][0]["game"] = "UIWindow.img/backgrnd/..\\..\\odd"  # a project can't make the export write outside its folder
    assert not any("\\" in f or ".." in f for f in app.export_unit(odd["node"], odd["assets"], {})[0])
    assert layout["size"] == [463, 499] and [i["game"] for i in layout["items"] if "game" in i] == ["UIWindow.img/PersonalShop/BtExit", "UIWindow.img/Shop/BtBuy", "UIWindow.img/Shop/BtSell"]
    n = app.api_library({"name": "Shop"})
    n["node"]["children"][5]["states"]["../x"] = n["node"]["children"][5]["src"]
    assert rejects(lambda b: app.export_unit(n["node"], n["assets"], {}), {}) and rejects(app.api_library, {"name": "../x"}) and rejects(app.api_library, {})
    app.PROJECTS = was
names = re.findall(r"^(?:async )?function (\w+)", (r.ROOT / "editor.js").read_text("utf-8"), re.M)
assert len(names) == len(set(names)), "two functions in editor.js share a name: the later one silently wins"
print("ok: export and projects")
