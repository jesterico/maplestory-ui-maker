# UI Maker

A free editor for **MapleStory (v83) windows, buttons and other UI**. Draw a window, drop in buttons, tabs and scrollbars, and export pixel-perfect PNGs.

**[Download for Windows](https://github.com/jesterico/maplestory-ui-maker/releases/latest)**. Unpack it and double-click `UI Maker.exe`. Nothing to install.

![The editor with the shop and guild windows open](docs/screenshot.png)

## What it does

- **Window editor** with an endless canvas, layers, groups, auto layout, rulers, guides and smart guides. If you know Figma, you'll feel at home.
- **27 windows from the game**, ready to open and change: shop, inventory, equip, skills, quests, guild, party and more.
- **86 button styles** in all four states: normal, mouse over, pressed and disabled.
- **Tabs, scrollbars, checkboxes, boxes and header bars** that resize without distorting.
- **Pixel fonts made for this look**, and your own images as icons.
- **Export to PNG** with transparency, at the game's real size.
- **Button maker** for making many buttons at once.

Everything runs on your own computer. Nothing is uploaded.

## Good to know

- Windows may say "Windows protected your PC", because this free tool has no paid certificate. Click **More info**, then **Run anyway**.
- Keep the black window open while you work. Closing it stops the app.
- Your projects are saved in the `UI Maker` folder in your user folder, so updating the app doesn't touch them.
- The blue header bar uses Open Sans. If you own Myriad Pro Bold Condensed, the included `README.txt` explains how to use it instead.

Found a problem or have an idea? [Open an issue](https://github.com/jesterico/maplestory-ui-maker/issues).

## Run it from the source

Needs Python 3 on Windows.

```
python -m pip install Pillow
python app.py
```

`python test_app.py` and `python test_render.py` run the checks. `python build.py` makes the download (needs `pyinstaller`).

## Credits

This is an unofficial fan tool, not made or approved by Nexon. MapleStory and its artwork belong to Nexon. Open Sans is used under the [SIL Open Font License](fonts/OpenSans-license.txt).
