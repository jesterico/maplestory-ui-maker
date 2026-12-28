"""Run: python test_connector.py  (uses a temp folder and a free port, not the running app)"""
import json
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

import app
import connector as c

with tempfile.TemporaryDirectory() as tmp:
    app.PROJECTS, app.OUT = Path(tmp) / "projects", Path(tmp) / "out"
    server = app.Server(("127.0.0.1", 0), app.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui, count = c.App(server.server_port), iter(range(10**6))

    def use(tool, fails=False, **args):
        got = c.answer(ui, {"jsonrpc": "2.0", "id": next(count), "method": "tools/call", "params": {"name": tool, "arguments": args}}, "t")["result"]
        assert got["isError"] is fails, got["content"][0].get("text")
        return got["content"][0]["text"] if fails else got["content"] if tool == "look" else json.loads(got["content"][0]["text"])

    refused = lambda tool, **args: use(tool, True, **args)

    # A new project that is open in the page but still empty
    assert "no project" in refused("read_project")
    ui.ask("news", {"name": "Shop"})
    assert use("read_project") == {"project": "Shop", "on_screen": True, "layers": [], "free_spot": {"x": 0, "y": 0}}
    got = use("add_layers", layers=[{"type": "window", "x": 10, "y": 20, "w": 300, "h": 200, "text": "SHOP", "children": [
        {"type": "control", "style": "Tab3", "x": 20, "y": 60, "w": None, "text": "ONE\nTWO\nTHREE"}, {"type": "button", "x": 200, "y": 180, "text": "Buy"}, {"type": "text", "x": 20, "y": 100, "text": "Hello"}]}])
    win = got["layers"][0]
    tabs, buy, text = win["children"]
    assert [win[k] for k in "xywh"] == [10, 20, 300, 200] and buy["name"] == "BtBuy" and buy["automatic_width"] and tabs["w"] > 50 and text["w"] > 10
    assert ui.ask("news", {"name": "Shop"}) == {"rev": 1}  # what the page hears

    # Moving a window takes its contents along; everything else stays as it was
    moved = use("change_layers", layers=[{"id": win["id"], "x": 110}, {"id": buy["id"], "text": "Sell", "w": 90, "cfg": {"states": {"normal": {"text": "#ff0000"}}}}])["layers"]
    assert moved[0]["x"] == 110 and moved[0]["children"][1]["x"] == 300 and moved[1]["w"] == 90 and moved[1]["y"] == 180 and moved[1]["name"] == "BtSell"
    saved = json.loads((app.PROJECTS / "Shop.json").read_text("utf-8"))
    states = saved["nodes"][0]["children"][1]["cfg"]["states"]
    assert states["normal"]["text"] == "#ff0000" and set(states) == set(c.STATES) and "opacity" in states["normal"]

    # All or nothing, with a reason
    for why, change in (("no \"txet\"", {"txet": "x"}), ("no \"colour\"", {"cfg": {"colour": "x"}}), ("no button style", {"style": "nope"}), ("whole number", {"x": 1.5}), ("whole number", {"w": -1}),
                        ("color like", {"cfg": {"states": {"normal": {"text": "red"}}}}), ("does not have", {"text": "שלום"}), ("no layer", {"parent": "nope"}), ("inside itself", {"id": win["id"], "parent": win["id"]})):
        said = refused("change_layers", layers=[{"id": win["id"], "x": 0}, {"id": buy["id"], **change}])
        assert why in said, (why, said)
    for bad in ({"type": "image", "x": 0, "y": 0}, {"type": "button"}, {"type": "group", "children": []}, {"type": "window", "x": 0, "y": 0, "parent": win["id"]}, {"type": "window", "x": 0, "y": 0, "w": 1}, {"type": "box", "x": 0, "y": 0, "parent": buy["id"]}):
        refused("add_layers", layers=[bad])
    refused("read_project", project="../settings"), refused("look", layer="nope"), refused("change_layers", layers="x"), refused("add_game_window", window="../x"), refused("export_windows", folder="C:\\")
    assert json.loads((app.PROJECTS / "Shop.json").read_text("utf-8")) == saved

    # Order, parents, locks
    use("change_layers", layers=[{"id": text["id"], "index": 0}, {"id": buy["id"], "parent": ""}])
    now = use("read_project")["layers"]
    assert [n["type"] for n in now] == ["window", "button"] and now[0]["children"][0]["id"] == text["id"]
    use("change_layers", layers=[{"id": buy["id"], "parent": win["id"]}])
    doc = ui.ask("open", {"name": "Shop"})["doc"]
    doc["nodes"][0]["locked"] = True
    assert ui.ask("store", {"name": "Shop", "doc": doc})["rev"] == doc["rev"] + 1
    assert "locked" in refused("change_layers", layers=[{"id": buy["id"], "x": 0}])
    doc = ui.ask("open", {"name": "Shop"})["doc"]
    del doc["nodes"][0]["locked"]
    ui.ask("store", {"name": "Shop", "doc": doc})

    # Someone saves in between: tried again on top of that
    real, crossed = ui.ask, []

    def ask(what, body=None):
        if what == "store" and not crossed:
            crossed.append(1)
            other = real("open", {"name": "Shop"})["doc"]
            other["nodes"][0]["name"] = "Mine"
            assert "rev" in real("store", {"name": "Shop", "doc": other})
        return real(what, body)
    ui.ask = ask
    use("change_layers", layers=[{"id": buy["id"], "x": 250}])
    ui.ask = real
    now = use("read_project")["layers"][0]
    assert now["name"] == "Mine" and next(k for k in now["children"] if k["id"] == buy["id"])["x"] == 250

    # Windows of the game, all of them; auto layout; pictures
    guild = use("add_game_window", window="Guild")["layers"][0]
    assert guild["x"] == 450 and "game" in guild["children"][0]
    assert "picture" in refused("change_layers", layers=[{"id": guild["children"][-1]["id"], "text": "Go"}])
    for w in app.library():
        assert use("add_game_window", window=w["name"])["layers"]
    assert use("read_project", layer=guild["id"])["layers"][0] == guild and len(json.dumps(use("read_project"))) < 100_000
    app.OPEN.clear()
    row = use("add_layers", project="Shop", layers=[{"type": "group", "layout": {"dir": "h", "gap": 6}, "children": [{"type": "button", "x": 0, "y": -200}, {"type": "button", "x": 100, "y": -200}]}])
    assert row["layers"][0]["layout"]["gap"] == 6 and row["layers"][0]["w"] > 100 and "opens" in row["notes"][0]
    assert use("add_layers", project="Shop", layers=[{"type": "window", "x": 0, "y": -600, "children": [{"type": "group", "layout": {"dir": "h"}, "children": [{"type": "button", "x": 0, "y": -500}]}]}])["notes"]  # also deeper down
    refused("add_layers", project="Shop", layers=[{"type": "group", "layout": {"dir": "x"}, "children": [{"type": "button", "x": 0, "y": 0}]}])
    picture, said = use("look", project="Shop", layer=win["id"])
    assert picture["type"] == "image" and "300 x 200" in said["text"]

    # Drawing: a new layer, going on with it, erasing, and reading back
    art = {"rows": ["ab", ".a"], "colors": {"a": "#ff0000", "b": "#00ff0080"}}
    pen = use("draw_pixels", project="Shop", parent=win["id"], x=200, y=100, **art)["layers"][0]
    assert pen["drawing"] and pen["name"] == "Drawing 1" and [pen[k] for k in "xywh"] == [200, 100, 2, 2]
    assert use("read_pixels", project="Shop", layer=pen["id"]) == {"x": 200, "y": 100, **art}
    kept = lambda: json.loads((app.PROJECTS / "Shop.json").read_text("utf-8"))["assets"]
    before = len(kept())
    more = use("draw_pixels", project="Shop", layer=pen["id"], x=197, y=99, rows=["c", "", "....-"], colors={"c": "#0000FF"})["layers"][0]
    assert [more[k] for k in "xywh"] == [197, 99, 5, 2] and len(kept()) == before
    assert use("read_pixels", project="Shop", layer=pen["id"])["rows"] == ["a....", "...bc"]
    assert use("draw_pixels", project="Shop", layer=pen["id"], x=197, y=99, rows=["-"])["layers"][0]["x"] == 200  # cut to what is left
    assert use("read_pixels", project="Shop", layer=win["id"], x=200, y=100, w=1, h=1)["colors"] == {"a": "#ff0000"}  # as it looks in its window
    assert use("draw_pixels", project="Shop", x=-900, y=0, **art)["layers"][0]["name"] == "Drawing 2"
    was = (app.PROJECTS / "Shop.json").read_bytes()
    for why, bad in (("not a drawing", {"layer": win["id"]}), ("no layer", {"layer": "nope"}), ('no "z"', {"rows": ["z"]}), ("one character", {"colors": {"ab": "#ff0000"}}), ("#rrggbb", {"colors": {"a": "red", "b": "#000000"}}), ("nothing to draw", {"rows": ["-."]}),
                     ("Hide it", {"layer": pen["id"], "rows": ["--", "--"]}), ("at most 2000", {"layer": pen["id"], "x": 90000}), ("at most 2000", {"layer": pen["id"], "x": 2500}), ("rows must", {"rows": []}), ("whole number", {"x": 1.5})):
        said = refused("draw_pixels", project="Shop", **{"x": 200, "y": 100, **art, **bad})
        assert why in said, (why, said)
    assert "too much" in refused("read_pixels", project="Shop", layer=win["id"]) and (app.PROJECTS / "Shop.json").read_bytes() == was

    # Exporting never overwrites
    assert use("export_windows", project="Shop", layers=[win["id"]])["exported"] == ["Mine"]
    mine = app.OUT / "Mine/backgrnd.png"
    mine.write_bytes(b"mine")
    assert "asks before overwriting" in refused("export_windows", project="Shop", layers=[win["id"]]) and mine.read_bytes() == b"mine"
    assert "color" not in refused("export_windows", project="Shop", layers=[buy["id"]])

    # The real thing, as Claude starts it: old and new clients, and nonsense in between
    new = {"_meta": {"io.modelcontextprotocol/protocolVersion": c.MODERN, "io.modelcontextprotocol/clientCapabilities": {}}}
    ask = lambda i, method, params=None: json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params or {}})
    lines = [ask(1, "initialize", {"protocolVersion": "2025-06-18"}), json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}), "nonsense", "[]", "", ask(2, "tools/list"), ask(3, "server/discover", new), ask(4, "tools/list", new),
             ask(5, "tools/call", {**new, "name": "read_project", "arguments": {"project": "Shop"}}), ask(6, "tools/call", {"name": "nope"}), ask(7, "nope"), ask(8, "tools/list", {"_meta": {"io.modelcontextprotocol/protocolVersion": "2099-01-01"}})]
    run = lambda port, lines: subprocess.run([sys.executable, str(Path(app.__file__)), "--connector", "--port", str(port)], input="\n".join(lines).encode(), capture_output=True, timeout=60)
    done = run(server.server_port, lines)
    out = [json.loads(line) for line in done.stdout.splitlines()]
    by = {m["id"]: m for m in out if m["id"]}
    assert len(out) == 10 and not done.returncode and not done.stderr, (len(out), done.stderr)
    assert by[1]["result"]["protocolVersion"] == "2025-06-18" and len(by[2]["result"]["tools"]) == 9 and "resultType" not in by[2]["result"]
    assert by[3]["result"]["supportedVersions"] == [c.MODERN] and by[4]["result"]["resultType"] == "complete" and by[4]["result"]["cacheScope"] == "private"
    assert not by[5]["result"]["isError"] and [by[i]["error"]["code"] for i in (6, 7, 8)] == [-32602, -32601, -32022]
    server.shutdown()
    server.server_close()
    off = json.loads(run(server.server_port, [ask(1, "tools/call", {"name": "read_project"})]).stdout)
    assert off["result"]["isError"] and "not running" in off["result"]["content"][0]["text"]
print("ok: connector")
