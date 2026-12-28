UI MAKER
An editor for MapleStory (v83) windows, buttons and other UI.


START
1. Unpack the whole zip first. It does not work from inside the zip.
2. Double-click "UI Maker.exe".
3. Your browser opens with the editor. Keep the black window open while
   you work: closing it stops the app.

Windows may say "Windows protected your PC", because this is a free tool
without a paid certificate. If you got it from someone you trust, click
"More info" and then "Run anyway".

If the page doesn't open by itself, the address is in the black window.


FIRST STEPS
- Window tool (W): drag on the canvas to draw a window.
- The books button at the bottom right of the toolbar opens windows from
  the game, ready to edit.
- Pencil (P): draw pixels on a layer of their own. Eraser: E. Color picker:
  I, or Alt+click while drawing.
- Export (top right) saves your windows as PNG files.
- All shortcuts: menu (top left), Keyboard shortcuts.
- To make many buttons at once: menu, Button maker.


EXPORTING A .IMG FILE
Export asks whether you want PNG pictures or one .img file for v83 (GMS
encryption). The .img is laid out like the game's own UIWindow.img: a folder
per window with backgrnd, a folder per button (normal, mouseOver, pressed,
disabled) and the titles of tabs. To give a picture its own place instead of
painting it into backgrnd, select it and set "Export as" to "Its own image".
- It holds only your windows. Open the game's UIWindow.img in HaRepacker and
  import or copy them into it. Never replace the game's file with yours, and
  keep a backup.
- The .json file beside it says where everything goes. In v83 the client's
  code decides where buttons lie, not the .img.


WHERE YOUR WORK IS
In the folder "UI Maker" in your user folder (C:\Users\<your name>\UI Maker).
Projects are saved there by themselves. To back them up, copy that folder.


UPDATING
Close the app, delete the old program folder and unpack the new one.
Your projects are not in the program folder, so they stay.


THE BLUE HEADER BAR
Its text uses Open Sans, a free font that looks much like the one in the
game. The closest match is Myriad Pro Bold Condensed, a paid font from
Adobe that can't be included. If you own it, save it as:
   C:\Users\<your name>\UI Maker\fonts\MyriadPro-BoldCond.otf
and start the app again. The bars then use it.


WORK ON IT WITH CLAUDE (OPTIONAL)
Claude Desktop and Claude Code can make, change and draw on windows in
the project you have open. You see it happen, and Ctrl+Z takes it back. This
is off until you set it up. How: https://github.com/jesterico/maplestory-ui-maker


PRIVACY
Everything runs on your own computer, and other computers can't open the
app. Nothing is sent anywhere, unless you connect Claude yourself: then the
text and pictures of the layers it looks at are sent to Anthropic, the
company behind Claude.


CREDITS
This is a free, unofficial fan tool. It is not made or approved by Nexon.
MapleStory and its artwork belong to Nexon.
Made with Python, Pillow and PyInstaller; see the licenses folder.
