"""Local web UI for render.py. Start with "Button Maker.bat" or: python app.py [--no-browser]"""
import base64
import functools
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

import connector
import controls
import img
import render as r

VERSION = "1.6"
PORT = 8747
OUT = r.HOME / "output"
SETTINGS = r.HOME / "settings.json"
PROJECTS = r.HOME / "projects"
LIBRARY = r.ROOT / "library"  # windows of the game: library.json says what lies where, the pictures are copies
PAGES = {"/": ("index.html", "text/html"), "/buttons": ("buttons.html", "text/html"),
         "/editor.js": ("editor.js", "text/javascript"), "/merge.js": ("merge.js", "text/javascript"), "/editor.css": ("editor.css", "text/css"), "/mushroom.png": ("assets/mushroom.png", "image/png"), "/favicon.ico": ("assets/favicon.ico", "image/x-icon"), "/favicon.png": ("assets/favicon.png", "image/png")}
NEWS = {}  # {project in lower case: the version Claude saved last}, for the page that has it open
OPEN = {}  # {project: when a page that has it open last asked for news}
LOCK = threading.Lock()  # one request at a time: font objects and settings.json are shared
FLAGS = {  # [level, note]; "bad" = visible junk in the art, "note" = worth knowing
    "cyan_06": ["bad", "Leftover icon/text pixels in all 4 states, plus speckle. cyan_02 looks like a clean equivalent."],
    "cyan_11": ["bad", "Leftover icon/text pixels in mouseOver."],
    "blue_01": ["note", "Light pixels in the outer corners."],
    "orange_19": ["note", "Light pixels in the outer corners."],
    "blue_06": ["note", "Slight speckle in the body."],
    "cyan_03": ["note", "Uneven shading in pressed."],
    "blue_07": ["note", "normal, mouseOver and disabled are identical."],
    "gray_02": ["note", "normal, mouseOver and disabled are identical."],
    "gray_01": ["note", "disabled is identical to normal. Pale face: use dark text."],
    "gray_03": ["note", "All 4 states are identical. Semi-transparent body."],
    "lime_01": ["note", "mouseOver is identical to normal."],
    "orange_17": ["note", "mouseOver is identical to normal."],
    "blue_11": ["note", "Pale face: use dark text."],
    "blue_12": ["note", "Pale face: use dark text."],
}


def pick(start):
    """The normal Windows folder window. Runs in its own process: Tk windows must live on a main thread, and the server's is busy."""
    import ctypes
    import tkinter
    from tkinter import filedialog
    ctypes.windll.shcore.SetProcessDpiAwareness(1)
    root = tkinter.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    path = filedialog.askdirectory(parent=root, title="Export to...", initialdir=start)
    sys.stdout.buffer.write(path.encode())


class Bad(Exception):
    """Invalid input; the message is shown to the user."""


def number(v, lo, hi, what):
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        raise Bad(f"{what} must be a whole number from {lo} to {hi}.")
    return v


def color(v, what):
    if not isinstance(v, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", v):
        raise Bad(f"{what} must be a color like #ffffff.")
    return v


def parse(body):
    """Validate a request -> (style, cfg, items). Applies the shared batch width."""
    try:
        style = body["style"]
        if style not in r.STYLES:
            raise Bad("Unknown style.")
        c = {**r.default_settings(style), **body["cfg"]}  # settings saved by older versions lack newer keys
        if c["icon"] is not None and c["icon"] not in r.icon_names():
            raise Bad(f'The icon "{c["icon"]}" is not in the icons folder.')
        if c["align"] not in r.ALIGNS or c["icon_side"] not in ("left", "right"):
            raise Bad("Unknown alignment or icon side.")
        cfg = {
            "font": number(c["font"], 1, 4, "Font"),
            "width": c["width"] if c["width"] is None else number(c["width"], 1, 2000, "Width"),
            "height": c["height"] if c["height"] is None else number(c["height"], 1, 500, "Height"),
            "padding": number(c["padding"], 0, 500, "Padding"),
            **{k: number(c[k], -500, 500, "Text offset") for k in ("dx", "dy", "pressed_dy", "icon_dx", "icon_dy")},
            "icon_gap": number(c["icon_gap"], 0, 500, "Icon gap"),
            **{k: c[k] for k in ("align", "icon", "icon_side")},
            **{k: c[k] is True for k in ("icon_edge", "icon_panel", "clip")},
            "states": {s: {
                "text": color(c["states"][s]["text"], "Text color"),
                "shadow": color(c["states"][s]["shadow"], "Shadow color"),
                "opacity": number(c["states"][s]["opacity"], 0, 100, "Shadow opacity"),
                "spread": number(c["states"][s]["spread"], 0, 5, "Shadow spread"),
            } for s in r.STATES},
        }
        items = [(str(i["name"]), str(i["text"])) for i in body["items"]]
    except (KeyError, TypeError) as e:
        raise Bad(f"Incomplete request: {e}") from e
    if len(items) > 200 or any(len(t) > 200 for _, t in items):
        raise Bad("Limit is 200 buttons, 200 characters each.")
    if body.get("equal") and cfg["width"] is None and items:
        cfg["width"] = max(r.button_size(style, t, cfg)[0] for _, t in items)
    return style, cfg, items


def text_config(cfg, part=None):
    try:
        c = {**r.text_settings(part), **cfg}
        if part and (r.PARTS[part]["text"] or {}).get("lock_font"):  # window titles and the blue header bar have one font only
            c["font"] = r.text_settings(part)["font"]
        if c["align"] not in ("left", "center", "right"):
            raise Bad("Unknown alignment.")
        return {"font": number(c["font"], 1, len(r.FONTS), "Font"), "align": c["align"],
                "color": color(c["color"], "Text color"), "shadow": color(c["shadow"], "Shadow color"),
                "opacity": number(c["opacity"], 0, 100, "Shadow opacity"), "spread": number(c["spread"], 0, 5, "Shadow spread"),
                "gap": number(c["gap"], 0, 100, "Line gap"), **{k: number(c[k], -500, 500, "Text offset") for k in ("dx", "dy")}}
    except TypeError as e:
        raise Bad(f"Incomplete request: {e}") from e


def draw_layer(body):
    """A window, box or text layer -> (picture, pad, text, cfg). pad = transparent pixels around the picture that don't count as its size."""
    text, part = str(body.get("text") or "")[:2000], body.get("style")
    if part is None:
        cfg, pad = text_config(body.get("cfg")), r.TEXT_PAD
        im = r.render_text(text, cfg)
    elif part in r.PARTS:
        cfg, pad = text_config(body.get("cfg"), part), 0
        im = r.render_part(part, number(body.get("w"), 1, 2000, "Width"), number(body.get("h"), 1, 2000, "Height"), text, cfg)
    else:
        raise Bad("Unknown window or box.")
    return im, pad, text, cfg


def missing(text, cfg):
    """Characters not in the font, or for tabs with fonts of their own: not in the font of their tab."""
    pairs = zip(controls.tab_names(text), cfg["fonts"]) if cfg.get("fonts") else [(text.replace("\n", ""), cfg["font"])]
    return list(dict.fromkeys(c for t, f in pairs for c in r.missing_chars(t, f)))


def draw_control(n):
    """A tab bar, scrollbar, dropdown... -> (picture, its files for the export, text, cfg, whether the text fits)"""
    c, text = controls.CONTROLS[n["style"]], str(n.get("text") or "")[:1000]
    cfg = {}
    if c["text"]:
        cfg = {**c["text"], **(n.get("cfg") or {})}
        own = cfg.get("fonts") if c["kind"] == "tabs" else None  # one per tab
        if own is not None and not isinstance(own, list):
            raise Bad("Bad tab fonts.")
        cfg = {**text_config(cfg), "on": color(cfg["on"], "Text color"), **({"pad": number(cfg["pad"], -20, 100, "Tab padding")} if "pad" in cfg else {})}  # pad: how much wider than its title a tab is
        if own:
            own = [text_config({"font": f})["font"] for f in own[:20]]
            cfg["fonts"] = [own[i] if i < len(own) else cfg["font"] for i in range(len(controls.tab_names(text)))]
    if n.get("look", "normal") not in c["looks"]:
        raise Bad("Unknown state.")
    if c["kind"] == "tabs" and len(controls.tab_names(text)) > 20:
        raise Bad("Limit is 20 tabs.")
    w, h = (v if v is None else number(v, 1, 2000, what) for v, what in ((n.get("w"), "Width"), (n.get("h"), "Height")))
    im, files, fits = controls.draw(n["style"], w, h, text, cfg, number(n.get("value", 0), 0, 100, "Value"), n.get("look", "normal"))
    return im, files, text, cfg, fits


def api_draw(body):
    if body.get("style") in controls.CONTROLS:
        im, _, text, cfg, fits = draw_control(body)
        return {"size": im.size, "pad": 0, "fits": fits, "missing": missing(text, cfg) if cfg else [],
                "image": "data:image/png;base64," + base64.b64encode(png(im)).decode()}
    im, pad, text, cfg = draw_layer(body)
    fits = body.get("style") is None or r.label_fits(body["style"], *im.size, text, cfg)
    return {"size": [im.width - 2 * pad, im.height - 2 * pad], "pad": pad, "fits": fits,
            "missing": r.missing_chars(text.replace("\n", ""), cfg["font"]),
            "image": "data:image/png;base64," + base64.b64encode(png(im)).decode()}


def png(im):
    f = io.BytesIO()
    im.save(f, "PNG")
    return f.getvalue()


def api_render(body):
    style, cfg, items = parse(body)
    out = []
    for _, text in items:
        ims = {s: r.render(style, s, text, cfg) for s in r.STATES}
        out.append({
            "size": r.button_size(style, text, cfg), "picture": ims["normal"].size, "pad": r.spill(style, text, cfg),
            "missing": r.missing_chars(text, cfg["font"]),
            "fits": r.text_fits(style, text, cfg),
            "states": {s: "data:image/png;base64," + base64.b64encode(png(i)).decode() for s, i in ims.items()},
        })
    return {"items": out}


def api_folder(body):
    """Ask for a folder with the normal Windows dialog. None = cancelled."""
    start = body.get("start")
    if not isinstance(start, str) or not Path(start).is_dir():
        start = str(r.HOME)
    done = subprocess.run([sys.executable, *([] if getattr(sys, "frozen", False) else [__file__]), "--pick", start], capture_output=True)
    if done.returncode:
        raise Bad("Could not open the folder window: " + done.stderr.decode(errors="replace").strip()[-200:])
    path = done.stdout.decode()
    return {"folder": str(Path(path)) if path else None}


def api_export(body):
    style, cfg, items = parse(body)
    if not items:
        raise Bad("Nothing to export.")
    out = Path(str(body.get("folder") or OUT))
    if not out.is_absolute() or (body.get("folder") and not out.is_dir()):
        raise Bad(f"The folder {out} does not exist.")
    seen = set()
    for name, text in items:
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", name) or re.fullmatch(r"(?i)con|prn|aux|nul|(com|lpt)\d", name):
            raise Bad(f'"{name}" is not a valid button name. Use letters, digits, _ and -.')
        if name.lower() in seen:  # Windows folders ignore case
            raise Bad(f'Two buttons are named "{name}". Give each one its own name.')
        seen.add(name.lower())
        if miss := r.missing_chars(text, cfg["font"]):
            raise Bad(f'"{text}" has characters the font does not include: {" ".join(miss)}')
    exists = [n for n, _ in items if any((out / n / f"{s}.png").exists() for s in r.STATES)]
    if exists and body.get("overwrite") is not True:
        return {"exists": exists}
    files = [(out / n / f"{s}.png", png(r.render(style, s, t, cfg))) for n, t in items for s in r.STATES]
    for path, data in files:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return {"exported": [n for n, _ in items], "folder": str(out)}


def node_art(n, assets):
    """Pictures of one layer, by state -> ({state: picture}, pad: pixels around it that don't count as its size, left, top, right, bottom)."""
    if n["type"] == "image":
        looks = n.get("states") or {"normal": n["src"]}  # a button of the game brings a picture per state
        if "normal" not in looks or not set(looks) <= set(r.STATES):
            raise Bad("Unknown button state.")
        try:
            ims = {s: Image.open(io.BytesIO(base64.b64decode(assets[src].split(",", 1)[1]))).convert("RGBA") for s, src in looks.items()}
        except (KeyError, IndexError, ValueError, OSError) as e:
            raise Bad("An image in this project could not be read.") from e
        w, h, (own_w, own_h) = number(n["w"], 1, 8000, "Width"), number(n["h"], 1, 8000, "Height"), ims["normal"].size
        return {s: im.resize((max(1, round(im.width * w / own_w)), max(1, round(im.height * h / own_h))), Image.Resampling.NEAREST) for s, im in ims.items()}, [0] * 4
    if n["type"] == "button":
        style, cfg, [(_, text)] = parse({"style": n["style"], "cfg": n["cfg"], "items": [{"name": "", "text": n["text"]}]})
        art, pad = {s: r.render(style, s, text, cfg) for s in r.STATES}, r.spill(style, text, cfg)
    elif n["type"] == "control":
        im, n["files"], text, cfg, _ = draw_control(n)
        art, pad = {"normal": im}, [0] * 4
    else:
        im, pad, text, cfg = draw_layer(n)
        art, pad = {"normal": im}, [pad] * 4
    if cfg and (miss := missing(text, cfg)):
        raise Bad(f'"{text}" has characters the font does not include: {" ".join(miss)}')
    return art, pad


def around(rects):
    return [f(v) for f, v in zip((min, min, max, max), zip(*rects))]


def export_pieces(unit):
    """What a window (or a group outside any window) is exported as, bottom to top: [kind, node, its layers].
    kind: "bg" = merged into the background, "button" = its 4 states, "control" = its states or parts, "image" = a picture of its own.
    A layer's "out" ("bg" or "own") overrides what it would be, and a group's goes for everything in it."""
    pieces = []

    def apart(n):
        return "button" if n["type"] == "button" or n.get("states") else "control" if n["type"] == "control" else None

    def flat(n):
        return [] if n.get("hidden") else [*([n] if n["type"] != "group" else []), *(m for k in n.get("children", ()) for m in flat(k))]

    def go(n):
        out = n.get("out")
        if n.get("hidden"):
            return
        if n["type"] == "window" or (n["type"] == "group" and not out):
            if n["type"] == "window":
                pieces.append(["bg", n, [n]])
            for k in n["children"]:
                go(k)
        elif n is unit or out == "bg" or (not apart(n) and n["type"] != "group" and out != "own"):
            pieces.append(["bg", n, flat(n)])
        else:
            pieces.append([apart(n) if apart(n) and out != "own" else "image", n, flat(n)])

    go(unit)
    return [p for p in pieces if p[2]]


def file_name(name, used, path=False):
    """A free name that works as a Windows file name. path: every / in it makes a folder."""
    parts = [re.sub(r"[^\w-]+", "_", part).strip("_")[:60] or "Layer" for part in (str(name).split("/") if path else [str(name)])]
    name = "/".join(p + "_" * bool(re.fullmatch(r"(?i)con|prn|aux|nul|(com|lpt)\d", p)) for p in parts)
    free, i = name, 2
    while free.lower() in used:
        free, i = f"{name}_{i}", i + 1
    used.add(free.lower())
    return free


IN_BASIC = ("scrollbar", "tabs", "buttons")  # every v83 client has these in Basic.img


def export_unit(unit, assets, names, also=()):
    """-> ({path inside its folder: bytes}, notes). also: which of IN_BASIC to export the sprites of. Without that, layout.json only says where they go."""
    pieces, art, notes, files = export_pieces(unit), {}, [], {}
    for _, _, layers in pieces:
        for n in layers:
            art[n["id"]] = pics, pad = node_art(n, assets)
            n["rect"] = [x := number(n["x"], -10**6, 10**6, "X"), y := number(n["y"], -10**6, 10**6, "Y"),
                         x + pics["normal"].width - pad[0] - pad[2], y + pics["normal"].height - pad[1] - pad[3]]
    if not pieces:
        return {}, notes

    def bounds(n, layers):
        """A window's own frame, that of a group with auto layout, or else what the layers cover."""
        if n["type"] == "group" and n.get("layout"):
            x, y = (number(n[k], -10**6, 10**6, k) for k in "xy")
            return [x, y, x + number(n["w"], 1, 8000, "Width"), y + number(n["h"], 1, 8000, "Height")]
        return n["rect"] if n["type"] == "window" else around([m["rect"] for m in layers])

    frame = bounds(unit, [n for p in pieces for n in p[2]])
    unit["at"] = frame[:2]  # for api_png

    def merge(layers, rect):
        """Layers as one picture -> (picture, place in the window). Grows past rect where something sticks out."""
        x, y, right, bottom = around([rect, *([a - l, b - t, c + right, d + bottom] for (a, b, c, d), (l, t, right, bottom) in ((n["rect"], art[n["id"]][1]) for n in layers))])
        if right - x > 8000 or bottom - y > 8000:
            raise Bad("These layers are too far apart to become one picture (8000 pixels at most).")
        im = Image.new("RGBA", (right - x, bottom - y))
        for n in layers:
            pics, pad = art[n["id"]]
            im.alpha_composite(pics[n.get("state") if n.get("state") in pics else "normal"], (n["rect"][0] - pad[0] - x, n["rect"][1] - pad[1] - y))
        ink = im.getbbox() or (0, 0, 0, 0)
        crop = around([[rect[0] - x, rect[1] - y, rect[2] - x, rect[3] - y], *([ink] if ink[2] else [])])
        return im.crop(crop), {"x": crop[0] + x - frame[0], "y": crop[1] + y - frame[1], "w": crop[2] - crop[0], "h": crop[3] - crop[1]}

    layout = {"name": names.get(unit["id"]), "size": [frame[2] - frame[0], frame[3] - frame[1]], "background": None, "items": []}
    used, same = {"backgrnd", "layout"}, {}
    if back := [n for kind, _, layers in pieces if kind == "bg" for n in layers]:
        im, place = merge(back, frame)
        file = next((file_name(n["game"].rsplit("/", 1)[1], set()) for n in back if unit.get("game") and "/backgrnd" in str(n.get("game"))), "backgrnd") + ".png"  # some windows of the game use backgrnd2 or 3
        files[file] = png(im)
        layout["background"] = {"file": file, **place}
    for i, (kind, node, layers) in enumerate(pieces):
        label = str(names.get(node["id"], node["type"]))
        if kind == "bg":  # the background is one picture under everything else
            for _, other, theirs in (p for p in pieces[:i] if p[0] != "bg"):
                if any(max(a["rect"][0], b["rect"][0]) < min(a["rect"][2], b["rect"][2]) and max(a["rect"][1], b["rect"][1]) < min(a["rect"][3], b["rect"][3]) for a in layers for b in theirs):
                    notes.append(f'"{label}" lies on top of "{names.get(other["id"])}", but as part of the background it will be underneath it.')
            continue
        twin = json.dumps([label, node.get("states"), node["src"], node["w"], node["h"]]) if node.get("game") and node["type"] == "image" else node["id"]  # the game uses one picture in several places
        name = same[twin] = same.get(twin) or file_name(label, used, bool(node.get("game")))
        if kind != "image":
            (x, y, right, bottom), pad = node["rect"], art[node["id"]][1]
            x, y, right, bottom = x - pad[0], y - pad[1], right + pad[2], bottom + pad[3]  # the whole picture, with what sticks out
            place = {"x": x - frame[0], "y": y - frame[1], "w": right - x, "h": bottom - y}
            pics, more = art[node["id"]][0], {}
            if kind == "control":
                pics, what = node["files"], controls.CONTROLS[node["style"]]["kind"].split(",")[0]
                kind = "button" if what == "title button" else what
                more = {"style": node["style"], **({} if kind in ("button", "dropdown") else {"value": node.get("value", 0)})}
                if what == "scrollbar":
                    more["parts"] = {k: dict(zip("xywh", v)) for k, v in controls.bar_places(node["style"], right - x, bottom - y, node.get("value", 0)).items()}
                if what in IN_BASIC:
                    more["basic"] = node["style"]  # its name in Basic.img
                    pics = pics if what in also else {}
                if what == "tabs":
                    _, _, text, cfg, _ = draw_control(node)
                    more["titles"] = []
                    for i, (title, (tx, ty, tw, th), looks) in enumerate(controls.tab_titles(node["style"], text, node.get("w"), cfg)):
                        theirs = {look: f"{name}/{look}.{i}.png" for look in looks}
                        files.update({theirs[look]: png(im) for look, im in looks.items()})
                        more["titles"].append({"text": title, "x": place["x"] + tx, "y": place["y"] + ty, "w": tw, "h": th, "files": theirs})
            elif node.get("game"):
                more["game"] = node["game"]  # where the game keeps it
                if node.get("states") and node["game"].startswith("Basic.img/") and "buttons" not in also:
                    pics = {}
            if pad[0] or pad[1]:
                more["origin"] = pad[:2]  # where the button itself starts in its picture
            out = {s: f"{name}/{s}.png" for s in pics}
            files.update({out[s]: png(im) for s, im in pics.items()})
            layout["items"].append({"name": name, "type": kind, **place, **more, **({"files": out} if out else {})})
        else:
            im, place = merge(layers, bounds(node, layers))
            files[f"{name}.png"] = png(im)
            layout["items"].append({"name": name, "type": "image", **place, "file": f"{name}.png"})
    files["layout.json"] = json.dumps(layout, ensure_ascii=False, indent=1).encode()
    return files, notes


ORIGINS = {  # of the game's own pictures. All others are at 0, 0
    "UIWindow.img/Trunk/BtSort": (35, 9), "UIWindow.img/Item/BtGather": (6, 6), "UIWindow.img/Item/BtFull": (6, 6), "UIWindow.img/UserList/Friend/BtMessage": (24, 9),
    **{f"UIWindow.img/UserList/{b}": (0, 2) for b in ("Guild/GuildInfo/BtChat", "Guild/GuildInfo/BtWhisper", "GuildUnion/BtChat", "GuildUnion/BtWhisper")},
    **{f"UIWindow.img/UserList/{b}": (23, 9) for b in ("Guild/GuildInfo/BtInfo", "Guild/GuildInfo/BtGuildBBS", "GuildUnion/BtInfo")},
    "Slider.left": (0, -2), "Slider.mid": (0, -2), "Slider.right": (0, -2)}


def img_tree(files):
    """An exported window the way UIWindow.img has them -> (its tree, where everything goes): backgrnd, BtOK/normal/0, Tab/enabled/0, and single pictures.
    A picture's origin is the point of it that lands on the place the client gives it: what sticks out lies before it."""
    layout, tree, done = json.loads(files["layout.json"]), {}, set()

    def put(path, im, origin=(0, 0)):
        *folders, name = path.split("/")
        at = tree
        for f in folders:
            at = at.setdefault(f, {}) if isinstance(at, dict) else at
        if not isinstance(at, dict) or name in at:
            raise Bad(f'Two layers both need the name "{path}" in the .img. Rename one of them.')
        at[name] = im, origin

    def picture(file):
        return Image.open(io.BytesIO(files[file]))

    if back := layout["background"]:
        put(back["file"][:-4], picture(back["file"]), (-back["x"], -back["y"]))
        layout["background"] = {"node": back["file"][:-4], "x": 0, "y": 0, "w": back["w"], "h": back["h"]}
    for item in layout["items"]:
        name, origin, theirs, file = item["name"], item.pop("origin", None) or ORIGINS.get(item.get("game"), (0, 0)), item.pop("files", None), item.pop("file", None)
        item["x"], item["y"] = item["x"] + origin[0], item["y"] + origin[1]
        if theirs or file:
            item["node"] = node = item["style"] if "style" in item and item["type"] != "button" else name  # pieces are the same for every checkbox
            if node in done:  # the game uses one picture in several places
                theirs = file = None
            done.add(node)
        if file:
            put(name, picture(file))
        elif "style" in item and theirs:  # the pieces the client builds this control from, under the game's own names
            for p in sorted((r.ROOT / "controls").glob(item["style"] + ".*.png")):
                put(f"{node}/{p.stem.split('.', 1)[1].replace('.', '/')}", controls.piece(p.stem), ORIGINS.get(p.stem, (0, 0)))
        for state, file in (theirs or {}).items() if "style" not in item else ():
            put(f"{name}/{state}/0", picture(file), origin)
        for title in item.get("titles", ()):
            for file in title.pop("files").values():
                put(file[:-4].replace(".", "/"), picture(file))
    return tree, layout


def by_id(nodes):
    return {k: v for n in nodes for k, v in ((n["id"], n), *by_id(n.get("children", ())).items())}


def only_png(files):
    return next(data for f, data in files.items() if f.endswith(".png"))


def api_png(body):
    """One layer of a saved project as one picture, the way it looks on the canvas."""
    doc = api_open(body)["doc"]
    try:
        n = {k: v for k, v in by_id(doc["nodes"])[body.get("id")].items() if k != "hidden"}
        unit = {**n, "out": "bg"} if n["type"] == "group" else {"id": "", "type": "group", "out": "bg", "children": [n]}
        files, _ = export_unit(unit, doc.get("assets", {}), {})
    except (KeyError, TypeError, AttributeError) as e:
        raise Bad(f"This layer could not be exported: {e}") from e
    if len(files) < 2:
        raise Bad("Nothing to export: everything in it is hidden.")
    place = json.loads(files["layout.json"])["background"]
    return {"image": "data:image/png;base64," + base64.b64encode(only_png(files)).decode(), "x": unit["at"][0] + place["x"], "y": unit["at"][1] + place["y"]}


@functools.lru_cache
def library():
    return json.loads((LIBRARY / "library.json").read_text("utf-8"))


def api_library(body):
    """A window of the game as a group for the canvas: its background, tabs and scrollbars as controls, and its buttons with a picture per state."""
    w = next((w for w in library() if w["name"] == body.get("name")), None)
    if not w:
        raise Bad("This window is not in the library.")
    assets, root, kids = {}, w["back"].rsplit("/", 1)[0], []

    def image(path, x, y, looks):
        states = {}
        for s, end in looks.items():
            data = (LIBRARY / (path.replace("/", ".") + end + ".png")).read_bytes()
            states[s] = hashlib.sha1(data).hexdigest()
            assets[states[s]] = "data:image/png;base64," + base64.b64encode(data).decode()
        with Image.open(LIBRARY / (path.replace("/", ".") + looks["normal"] + ".png")) as im:
            size = dict(zip("wh", im.size))
        name = path.removeprefix(root + "/") if path.startswith(root + "/") else path.rsplit("/", 1)[-1]
        return {"id": str(len(kids)), "type": "image", "name": name, "x": x, "y": y, **size, "src": states["normal"],
                "game": path if path.startswith("Basic.img/") else "UIWindow.img/" + path, **({"states": states} if len(states) > 1 else {})}

    kids.append(image(w["back"], 0, 0, {"normal": ""}))
    for c in w["controls"]:
        art = controls.CONTROLS[c["style"]]
        kids.append({"id": str(len(kids)), "type": "control", "style": c["style"], **({"name": c["name"]} if "name" in c else {}), "x": c["x"], "y": c["y"], "w": c.get("w", art["size"][0]), "h": c.get("h", art["size"][1]),
                     "text": "\n".join(c.get("titles", [])), "value": c.get("value", 0), "cfg": {**(art["text"] or {}), **{k: c[k] for k in ("font", "fonts", "pad") if k in c}}})
    for path, x, y in w.get("layers", []):  # what the game draws on the background: pictures of their own there, so also when exported
        kids.append({**image(path, x, y, {"normal": ""}), "out": "own"})
    for path, x, y in w["buttons"]:
        kids.append(image(path, x, y, {s: "." + s for s in r.STATES}))
    return {"node": {"id": "window", "type": "group", "name": root, "game": "UIWindow.img/" + root, "children": kids}, "assets": assets}


@functools.lru_cache
def library_png(name):
    got = api_library({"name": name})
    return only_png(export_unit({**got["node"], "out": "bg"}, got["assets"], {})[0])


def api_export_windows(body):
    """Export windows of a saved project: one folder each, with backgrnd.png, a folder per button and layout.json.
    Or with format "img", all in one .img file, and a .json beside it that says where everything goes."""
    doc, ids, names, out = api_open(body)["doc"], body.get("ids"), body.get("names"), Path(str(body.get("folder") or OUT))
    also = body.get("also", [])
    if not isinstance(ids, list) or not isinstance(names, dict) or not isinstance(also, list) or not all(k in IN_BASIC for k in also):
        raise Bad("Incomplete request.")
    if body.get("format", "png") not in ("png", "img"):
        raise Bad("Unknown format.")
    if not out.is_absolute() or (body.get("folder") and not out.is_dir()):
        raise Bad(f"The folder {out} does not exist.")
    notes, folders, files, trees, places = [], [], {}, {}, {}
    try:
        found = by_id(doc["nodes"])
        used = set()
        for i in ids:
            made, said = export_unit(found[i], doc.get("assets", {}), names, also)
            if made:
                folders.append(file_name(names.get(i, "Window"), used))
                if body.get("format") == "img":
                    trees[folders[-1]], places[folders[-1]] = img_tree(made)
                else:
                    files.update({out / folders[-1] / f: data for f, data in made.items()})
            notes += said
    except (KeyError, TypeError, AttributeError) as e:
        raise Bad(f"This project has a layer that could not be exported: {e}") from e
    if trees:
        name = folders[0] if len(folders) == 1 else file_name(body["name"], set())
        files, folders = {out / f"{name}.img": img.write(trees), out / f"{name}.json": json.dumps(places, ensure_ascii=False, indent=1).encode()}, [f"{name}.img"]
        exists = [p.name for p in files if p.exists()]
    else:
        exists = [f for f in folders if any(p.exists() for p in files if p.is_relative_to(out / f))]
    if not files:
        raise Bad("Nothing to export.")
    if exists and body.get("overwrite") is not True:
        return {"exists": exists}
    for path, data in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return {"exported": folders, "folder": str(out), "notes": notes}


def load_settings():
    try:
        return json.loads(SETTINGS.read_text("utf-8"))
    except FileNotFoundError:
        return {}
    except ValueError:
        SETTINGS.replace(SETTINGS.with_suffix(".bad.json"))  # keep it, the presets may be recoverable
        return {}


def api_save(body):
    if not isinstance(body.get("last"), dict) or not isinstance(body.get("presets"), dict):
        raise Bad("Bad settings.")
    tmp = SETTINGS.with_suffix(".tmp")
    tmp.write_text(json.dumps({"last": body["last"], "presets": body["presets"]}, indent=1), "utf-8")
    os.replace(tmp, SETTINGS)
    return {}


def project_path(name):
    if (not isinstance(name, str) or not re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]{1,60}', name) or name != name.strip(" .")
            or re.fullmatch(r"(?i)(con|prn|aux|nul|(com|lpt)\d)(\..*)?", name)):
        raise Bad('Project names can be 1 to 60 characters, without < > : " / \\ | ? * or a dot at either end.')
    return PROJECTS / f"{name}.json"


def project_names():
    """Newest first."""
    return [p.stem for p in sorted(PROJECTS.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)]


def api_open(body):
    try:
        return {"doc": json.loads(project_path(body.get("name")).read_text("utf-8"))}
    except (FileNotFoundError, ValueError) as e:
        raise Bad(f"Could not open the project: {e}") from e


def api_store(body):
    """Save a project. rev guards against another tab overwriting newer work."""
    path, doc = project_path(body.get("name")), body.get("doc")
    if not isinstance(doc, dict) or not isinstance(doc.get("nodes"), list):
        raise Bad("Bad project.")
    if "by" in body:  # a tab still open from the version for editing together: it leaves out pictures it saved before
        raise Bad("This page is out of date. Refresh it (Ctrl+R).")
    if path.exists() and json.loads(path.read_text("utf-8")).get("rev") != doc.get("rev"):
        return {"conflict": True}
    doc["rev"] = int(doc.get("rev") or 0) + 1
    PROJECTS.mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False), "utf-8")
    os.replace(tmp, path)
    if body.get("news") is True:
        NEWS[path.stem.lower()] = doc["rev"]
    return {"rev": doc["rev"]}


def api_news(body):
    """The page asks every second whether Claude changed the project it shows."""
    name = project_path(body.get("name")).stem
    OPEN.pop(name, None)  # to the end: the last one is the newest
    OPEN[name] = time.monotonic()
    return {"rev": NEWS.get(name.lower(), 0)}


def api_rename(body):
    old, new = project_path(body.get("old")), project_path(body.get("new"))
    if new.exists() and new.name.lower() != old.name.lower():
        raise Bad(f'There is already a project named "{new.stem}".')
    if old.exists():
        old.rename(new)
        for name in (old.stem, new.stem):
            NEWS.pop(name.lower(), None)
            OPEN.pop(name, None)
    return {}


def api_init():
    return {
        "app": "button-maker", "projects": project_names(), "open": [n for n, t in reversed(OPEN.items()) if time.monotonic() - t < 70],  # browsers let a page in the background ask only once a minute
        "states": r.STATES, "icons": r.icon_names(), "saved": load_settings(),
        "styles": [{**{k: s[k] for k in ("name", "color", "size", "source")},
                    "flag": FLAGS.get(n), "min": [s["size"][0] - s["center"]["width"], s["size"][1] - s["center"]["height"]],
                    "defaults": r.default_settings(n)} for n, s in r.STYLES.items()],
        "parts": [{"name": n, **{k: p[k] for k in ("label", "kind", "size", "ink")}, "text": bool(p["text"]), "lock_font": (p["text"] or {}).get("lock_font", False),
                   "inset": p.get("inset"), "min": r.part_min(n), "max": r.part_max(n), "defaults": r.text_settings(n)} for n, p in r.PARTS.items()],
        "controls": [{"name": n, **{k: c[k] for k in ("kind", "label", "layer", "looks", "size", "min", "max", "step", "ink")}, "text": bool(c["text"]), "defaults": c["text"] or {}}
                     for n, c in controls.CONTROLS.items()],
        "library": [{"name": w["name"], "label": w["label"]} for w in library()],
        "fonts": r.FONTS, "text": r.text_settings(),
    }


def api_icon(body):
    """Keep an image as one of the user's own icons, at its own size, without the empty edges."""
    try:
        with Image.open(io.BytesIO(base64.b64decode(body["data"].split(",", 1)[1]))) as im:
            if max(im.size) > 256:
                raise Bad(f"This image is {im.width} x {im.height}. Icons are used at their real size, so it can be 256 x 256 at most.")
            im = im.convert("RGBA")
        name = re.sub(r"[^a-z0-9]+", "_", str(body["name"]).lower()).strip("_")[:40] or "icon"
    except (KeyError, TypeError, AttributeError, IndexError, ValueError, OSError, SyntaxError) as e:
        raise Bad("This file could not be read as an image.") from e
    box = im.getchannel("A").getbbox()
    if not box:
        raise Bad("This image is completely transparent.")
    im = im.crop(box)
    im.paste((0, 0, 0, 0), mask=im.getchannel("A").point(lambda v: 0 if v else 255, "1"))  # hidden colors would keep a white icon from taking the text color
    r.MY_ICONS.mkdir(exist_ok=True)
    free, i = f"my-{name}", 2
    while (path := r.MY_ICONS / f"{free}.png").exists():
        with Image.open(path) as old:
            if old.size == im.size and old.tobytes() == im.tobytes():
                break  # added before
        free, i = f"my-{name}_{i}", i + 1
    path.write_bytes(png(im))
    r._icon.cache_clear()
    return {"name": free, "icons": r.icon_names()}


def api_icon_remove(body):
    """Moves it to my-icons/removed, unless a project or preset still uses it."""
    name = body.get("name")
    path = r.MY_ICONS / f"{name}.png"
    if not isinstance(name, str) or not name.startswith("my-") or name not in r.icon_names():
        raise Bad("This icon is already gone.")
    for p in (*PROJECTS.glob("*.json"), SETTINGS):
        if p.exists() and f'"{name}"' in p.read_text("utf-8"):
            raise Bad(f"This icon is still used in {'the button maker' if p == SETTINGS else 'the project ' + chr(34) + p.stem + chr(34)}.")
    (r.MY_ICONS / "removed").mkdir(exist_ok=True)
    os.replace(path, r.MY_ICONS / "removed" / path.name)
    r._icon.cache_clear()
    return {"icons": r.icon_names()}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, data, kind="application/json"):
        if kind == "application/json":
            data = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def local(self):
        # Refuse other hostnames, so a website can't reach this server through DNS tricks.
        if self.headers.get("Host", "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost"):
            return True
        self.reply(403, {"error": "Local use only."})

    def do_GET(self):
        if not self.local():
            return
        m = re.fullmatch(r"/thumb/(\w+)\.png", self.path)
        p = re.fullmatch(r"/part/(\w+)\.png", self.path)
        i = re.fullmatch(r"/icon/([\w-]+)\.png", self.path)
        g = re.fullmatch(r"/library/(\w+)\.png", self.path)
        with LOCK:
            if self.path in PAGES:
                name, kind = PAGES[self.path]
                self.reply(200, (r.ROOT / name).read_bytes(), kind if kind.startswith("image/") else kind + "; charset=utf-8")
            elif self.path == "/api/init":
                self.reply(200, api_init())
            elif m and m[1] in r.STYLES:
                cfg = {**r.default_settings(m[1]), "width": 48}
                self.reply(200, png(r.render(m[1], "normal", "", cfg)), "image/png")
            elif p and p[1] in r.PARTS:
                size = [max(lo, min(n, most)) for lo, n, most in zip(r.part_min(p[1]), r.PARTS[p[1]]["size"], (110, 84))]
                self.reply(200, png(r.render_part(p[1], *size, "", r.text_settings(p[1]))), "image/png")
            elif p and p[1] in controls.CONTROLS:
                w, h = controls.CONTROLS[p[1]]["size"]
                self.reply(200, png(draw_control({"style": p[1], "text": "ONE\nTWO", "w": w and min(w, 80), "h": min(h, 70), "value": 1})[0]), "image/png")
            elif g and any(w["name"] == g[1] for w in library()):
                self.reply(200, library_png(g[1]), "image/png")
            elif i and i[1] in r.icon_names():
                self.reply(200, png(r._icon(i[1], "normal")[0]), "image/png")
            else:
                self.reply(404, {"error": "Not found"})

    def do_POST(self):
        if not self.local():
            return
        api = {"/api/render": api_render, "/api/draw": api_draw, "/api/export": api_export, "/api/export-windows": api_export_windows, "/api/png": api_png, "/api/library": api_library, "/api/folder": api_folder, "/api/save": api_save,
               "/api/open": api_open, "/api/store": api_store, "/api/news": api_news, "/api/rename": api_rename, "/api/icon": api_icon, "/api/icon-remove": api_icon_remove}.get(self.path)
        size = int(self.headers.get("Content-Length") or 0)
        # Requiring JSON makes browsers block cross-site posts.
        if not api or size > (100_000_000 if self.path == "/api/store" else 2_000_000) or self.headers.get_content_type() != "application/json":
            self.close_connection = True
            return self.reply(400, {"error": "Bad request"})
        try:
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise Bad("Bad request")
            if self.path == "/api/folder":  # no lock: the preview keeps working while the window is open
                result = api_folder(body)
            else:
                with LOCK:
                    result = api(body)
        except (Bad, ValueError) as e:
            return self.reply(400, {"error": str(e)})
        except OSError as e:
            return self.reply(500, {"error": f"Could not write files: {e}"})
        self.reply(200, result)

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, reuse would let two servers share the port
    daemon_threads = True


def already_running(url):
    try:
        with urllib.request.urlopen(url + "api/init", timeout=2) as f:
            return json.load(f).get("app") == "button-maker"
    except (OSError, ValueError, AttributeError):
        return False


def main():
    global PORT
    if sys.argv[1:2] == ["--pick"]:
        return pick(sys.argv[2])
    if "--port" in sys.argv:
        PORT = int(sys.argv[sys.argv.index("--port") + 1])
    if "--connector" in sys.argv:  # started by Claude, next to the app itself
        return connector.serve(PORT, VERSION)
    show = "--no-browser" not in sys.argv
    (r.HOME / "fonts").mkdir(parents=True, exist_ok=True)
    url = f"http://127.0.0.1:{PORT}/"
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        if already_running(url):
            print("UI Maker is already running:", url)
            return show and webbrowser.open(url)
        server = Server(("127.0.0.1", 0), Handler)
        url = f"http://127.0.0.1:{server.server_port}/"
    print(f"UI Maker {VERSION}: {url}\nClose this window to stop it.", flush=True)
    if show:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        if not getattr(sys, "frozen", False) or "--pick" in sys.argv or "--connector" in sys.argv:
            raise
        input(f"UI Maker could not start: {e}\nPress Enter to close this window.")  # it would be gone before anyone can read it
