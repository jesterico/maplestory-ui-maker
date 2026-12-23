"""Makes dist/UI Maker <version>.zip, which runs without Python. Needs: python -m pip install pyinstaller"""
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from importlib.metadata import distribution
from pathlib import Path

ROOT = Path(__file__).parent
VERSION = re.search(r'^VERSION = "(.+)"', (ROOT / "app.py").read_text("utf-8"), re.M)[1]
# Only what's listed here goes in. Never: settings, projects, my-icons, or the Adobe font.
FILES = ["index.html", "buttons.html", "editor.js", "merge.js", "editor.css", *(f"{d}/**/*" for d in ("NineSlice", "parts", "controls", "icons", "library", "assets")), "fonts/MapleUI-*.ttf", "fonts/Tab-*.txt", "fonts/OpenSans.ttf"]

with tempfile.TemporaryDirectory() as tmp:
    tmp, data = Path(tmp), []
    for pattern in FILES:
        found = [p for p in ROOT.glob(pattern) if p.is_file()]
        if not found:
            sys.exit(f"Nothing found for {pattern}")
        data += [f"--add-data={p};{p.parent.relative_to(ROOT)}" for p in found]
    (tmp / "args.py").write_text("import sys, PyInstaller.__main__\nPyInstaller.__main__.run(open(sys.argv[1], encoding='utf-8').read().split('\\n'))", "utf-8")  # too long for a command line
    (tmp / "args.txt").write_text("\n".join([str(ROOT / "app.py"), "--name=UI Maker", "--onedir", "--console", "--noconfirm", "--noupx", "--log-level=WARN", f"--icon={ROOT / 'assets/favicon.ico'}",
                                             f"--distpath={tmp / 'dist'}", f"--workpath={tmp / 'build'}", f"--specpath={tmp}", *data]), "utf-8")
    subprocess.run([sys.executable, tmp / "args.py", tmp / "args.txt"], check=True)
    out = tmp / "dist" / "UI Maker"
    (out / "README.txt").write_text((ROOT / "README.txt").read_text("utf-8"), "utf-8", newline="\r\n")
    (out / "licenses").mkdir()
    shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", out / "licenses/Python.txt")
    shutil.copyfile(ROOT / "fonts/OpenSans-license.txt", out / "licenses/Open Sans.txt")
    for name in ("pillow", "pyinstaller"):
        for f in distribution(name).files:
            if re.search(r"licen[sc]e|copying", f.name, re.I) and f.suffix != ".py":
                shutil.copyfile(f.locate(), out / f"licenses/{name} {f.stem}.txt")
    if bad := [p for p in out.rglob("*") if re.search(r"myriad|settings\.json|my-icon|projects", p.name, re.I)]:
        sys.exit(f"These must not be shipped: {bad}")
    (ROOT / "dist").mkdir(exist_ok=True)
    target = ROOT / "dist" / f"UI Maker {VERSION}.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(out.rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(out.parent))
print(f"{target} ({target.stat().st_size / 1e6:.1f} MB)")
