# UI Maker

A free editor for **MapleStory (v83) windows, buttons and other UI**. Draw a window, drop in buttons, tabs and scrollbars, and export pixel-perfect PNGs.

**[Download for Windows](https://github.com/jesterico/maplestory-ui-maker/releases/latest)**. Unpack it and double-click `UI Maker.exe`. Nothing to install.

![The editor with the shop and guild windows open](docs/screenshot.png)

## What it does

- **Window editor** with an endless canvas, layers, groups, auto layout, rulers, guides and smart guides. If you know Figma, you'll feel at home.
- **27 windows from the game**, ready to open and change: shop, inventory, equip, skills, quests, guild, party and more.
- **86 button styles** in all four states: normal, mouse over, pressed and disabled.
- **Tabs, scrollbars, checkboxes, boxes and header bars** that resize without distorting.
- **Pencil, eraser and color picker** for drawing your own pixels, on separate layers.
- **Pixel fonts made for this look**, and your own images as icons.
- **Export to PNG** with transparency, at the game's real size, or to a **v83 `.img` file** (GMS encryption) laid out like the game's own `UIWindow.img`.
- **Button maker** for making many buttons at once.

Everything runs on your own computer. Nothing is uploaded, unless you connect Claude (below).

## Work on it with Claude (optional)

Claude can make and change windows in the project you have open: "make a shop window with 3 tabs", "add the Guild window", "draw a small mushroom in the corner", "look at it and tell me what's crooked". You see it happen, and Ctrl+Z takes it back. It can export new windows, but never overwrites files.

This is off until you set it up. Once connected, the text and pictures of the layers Claude looks at are sent to Anthropic, the company behind Claude. It works in Claude Desktop and Claude Code, not on the claude.ai website or phone.

**Claude Desktop:** open Settings > Developer > Edit Config, and add this with the place where you unpacked UI Maker (write every `\` twice). If the file already has `mcpServers`, only add the `ui-maker` part to it. Then restart Claude.

```json
{
  "mcpServers": {
    "ui-maker": { "command": "C:\\path\\to\\UI Maker\\UI Maker.exe", "args": ["--connector"] }
  }
}
```

**Claude Code:**

```
claude mcp add --scope user ui-maker -- "C:\path\to\UI Maker\UI Maker.exe" --connector
```

Start UI Maker as usual before you ask Claude something. From the source, the command is `python app.py --connector`.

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

`python test_app.py`, `python test_render.py`, `python test_connector.py` and `node test_merge.js` run the checks. `python build.py` makes the download (needs `pyinstaller`).

## Credits

This is an unofficial fan tool, not made or approved by Nexon. MapleStory and its artwork belong to Nexon. Open Sans is used under the [SIL Open Font License](fonts/OpenSans-license.txt).
