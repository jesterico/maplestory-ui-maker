# MapleStory v83 UI art: reference for the window editor

Source folder: the extracted `UIWindow` images (paths below are relative to it).
Companion data: `ui-elements.json` (21 frames, 88 elements). Numbers are **measured** unless marked *(guess)*.

## 0. Rules that apply everywhere (measured)

- The art is 4-bit per channel (ARGB4444: every value checked is a multiple of 17). Gradients and flat fills are **dithered**.
- So: **tile** dithered areas, **stretch** only where neighbouring columns or rows are pixel-identical. Scale with nearest-neighbour only.
- Window edges have real alpha: a 1-2 px soft dark outline and cut corners. Composite with alpha. Never flatten onto white.
- Most `backgrnd` files have title text, labels, slots or inputs baked in. Only a few are blank enough to reuse.
- WZ button origins checked were (0,0) for close/OK/tab sprites, so window positions live in client code, not in the art.

## 1. JSON format

- `cols` / `rows`: `[start, length, "fixed"|"stretch"|"tile"]`, covering the whole native image.
- Resize: fixed segments keep their size; the extra width/height is split equally between the non-fixed segments (two tile columns keep a button recess centred). Cells that tile repeat from their top-left and are cropped at the end.
- `compose` (only when `source` is null): build the native image first, then slice it.
  - `vstack`: `items = [[file, repeat, x_offset], ...]`, top to bottom.
  - `grid`: 3x3 `files`; the centre column/row is tiled to `center_size`.
- `native_exact`: a script re-rendered each frame at native size and compared all pixels. All 21 are true.
- Each frame was also rendered larger and smaller and looked at.

## 2. Frame families

| id | source | cols (fixed / flex / fixed) | rows | mode | notes |
|---|---|---|---|---|---|
| `std` | `Edited/BG.png` 312x389 | 6 / 300 / 6 | 28 / 347 / 14 | stretch | Best default. Blank title bar |
| `panel_footer` | `UIWindow.img/UserList.Guild.backgrnd.png` 233x304 | 6 / 221 / 6 | 8 / 230 / 66 | tile | No title; 45px blue footer |
| `header_strip_footer` | `counsel.backgrnd.png` 312x389 | 80 / 224 / 8 | 50 / 281 / 58 | tile | "COUNSEL" baked |
| `redline_header` | `Ranking.backgrnd.png` 295x335 | 80 / 188 / 27 | 50 / 271 / 14 | tile | Red divider y=42..44; "MY RANKING" baked |
| `notice_blue` | `Basic.img/Notice3.t/c/s` | 24 / 218 / 24 | 21 / c / 55 | tile | Seamless both ways |
| `notice_blue_input` | `Notice4.t/c/s` | 24 / 218 / 24 | 21 / c / 78 | tile | Input box included |
| `notice_metal` | `Notice2.t/c/s` | 24 / 56 / 98 / 56 / 24 | 40 / c / 47 | tile | Noise: never stretch |
| `yesno_metal` | `YesNo2.t/c/s` | 24 / 18 / 174 / 18 / 24 | 40 / c / 47 | tile | Two button recesses |
| `npc_dialog` | `UtilDlgEx.t/c/s` 529 wide | 160 / 330 / 39 | 28 / c / 58 | tile | Portrait pane fixed |
| `channel` | `Channel.t/c/s` 436 wide | 100 / 320 / 16 | 67 / c / 36 | tile | "CHANGE CHANNEL" baked |
| `context_menu` | `ContextMenu.t/c/s` | 10 / 80 / 10 | 23 / c / 7 | tile | c, s offset +3px |
| `mate_window` | `MateMessage.{top,center,bottom}.*` | 8 / n / 7 | 35 / n / 35 | tile | Real 9-part set, blank |
| `minimap_maxmap` | `MiniMap.MaxMap.{nw..se}` | 6 / n / 6 | 72 / n / 15 | tile | See-through centre |
| `minimap_minmap` | `MiniMap.MinMap.*` | 6 / n / 6 | 29 / n / 14 | tile | See-through centre |
| `event_translucent` | `EventWindow.backgrnd.*` | 6 / n / 6 | 25 / n / 6 | tile | Alpha 0xBB |
| `raise_translucent` | `raise.backgrnd.*` | 5 / n / 5 | 20 / n / 5 | tile | Alpha 0x55 |
| `purple_gold` | `MultiLine.backgrnd.png` | 16 / 287 / 110 | 37 / 71 / 10 | stretch | Dark panel, gold rim |
| `inner_box` | `Quest.backgrnd5.png` | 8 / 250 / 8 | 8 / 101 / 8 | tile | Sub-panel |
| `minigame_panel` | `MinigameTable.backgrnd.png` | 20 / 531 / 207 | 35 / 397 / 38 | tile | Screws, CLOSE tab |
| `scroll_parchment` | `UserList.Guild.Make.backgrnd.3.png` | 250 (fixed width) | 45 / 217 / 45 | tile | Repeats visibly when taller than 307 |
| `toast_blue` | `FadeYesNo.backgrnd.png` | 55 / 78 / 62 | 44 (fixed) | stretch | Pointer tail |

Header strips and footers are **fixed rows**: only the body grows. All file names without a folder are in `UIWindow.img/` (Notice/YesNo in `Basic.img/`).

### Members (near-identical)

- **Gray-blue standard**: `Edited/BG` = `GMBoard` / `MapleEvent` with the title erased (under 170 pixels differ). `UserList.GuildBoard`, `counsel`, `classMatch` add the blue header strip and thick footer. `Item`, `Skill`, `Stat`, `Quest`, `Equip`, `Trunk`, `UserList`, `SysOpt`, `UserInfo`, `Title` etc. share the border but have content baked in.
- **Blue dialogs**: `YesNo3` t/s are pixel-identical to `Notice3`; `Notice4` t/c too. `Notice5` is the 286-wide version (`c` is 1px tall; `s_*` have baked checkbox text). `Notice.0-4`, `CancelRequests.*`, `Megaphone`, `Coupon`, `KeyConfig.notice.*`, `UserList.Friend.Popup.*` are baked versions.
- **Metal**: `Notice.backgrnd`, `YesNo.backgrnd` are the fixed 264x132 versions.
- **Scrolls**: `Guild.Make.backgrnd.1-8`, `Guild.MakeMark.backgrnd.1-14` (animation), `AriantMatch.Result.7-13` (320 wide, pink glow), `Guild.GuildRank` (white).
- **Dark**: `Synthesizing.backgrnd`, `FamilyTree`, `createCygnus`, `Equip.DragonEquip`.
- **Not worth slicing** (fixed art): `Book`, `MonsterBook`, `AranSkillGuide.0-3`, `createCygnus`, `Wedding.Invitation.*`, `NewYearsCard.backgrnd3`, `PartyRace`/`MonsterKilling` navy result panels (vertical gradient), `miniroom.PSSkin.*`.
- **Multi-pane** (build from parts instead): `Shop`, `Trunk`, `TradingRoom`, `CashTradingRoom`, `PersonalShop`, `Wedding.wishList.*`.

## 3. Elements on top

Sizes, states and file lists for each are in the JSON. Button states are `normal / mouseOver / pressed / disabled` (+ `keyFocused`, a yellow outline overlay).

### Separate files

| element | files | assembly / size |
|---|---|---|
| Close / min / max | `Basic.img/BtClose, BtMin, BtMax` (12x12), `BtClose2` (14x14); `Edited/BtClose, BtMin, BtMax` | Swap sprite |
| Footer buttons | `Basic.img/BtOK, BtCancel, BtYes, BtNo` (65x24 blue), `...2` (orange ~47x18), `BtSend, BtReceive, BtDel, BtMacro, BtDecide`; `Edited/BtBrowse, BtPlay` | Swap sprite |
| Tabs | `Basic.img/Tab`, `Tab2`..`Tab9` | left, fill tiled, middle between tabs, right. `0` unselected, `1` selected; `middle1` = left tab selected, `middle2` = right tab selected. Bottom-align |
| Scrollbars | `VScr`(1-8), `HScr`(1-6) | prev + base tiled + next, thumb on top; disabled set |
| Checkbox | `CheckBox.0-3` | off, on, off-disabled, on-disabled |
| Combo | `ComboBox`, `3`, `4`, `5` | `.0` cap + `.1` tiled + `.2` arrow, 17 tall. `ComboBox2` one piece 81x20 |
| Slider | `Slider.left/mid/right` + thumb | 8px track, 22x14 thumb |
| Blue header bar | `Edited/titleBackgroundW/C/E` | 3-slice, 27 tall |
| Table header | `Edited/tableColumn*` | W + C tiled + E, 2px divider, 18 tall |
| List row | `Skill.skill0/1` 141x35, `Skill.line`; highlight `Shop.select` | stack |
| Gauges | `Quest.Gauge.*`, `KeyDownBar.*`, `Maker.GaugeBar.*` | 1px fill tiled |
| Separators | `Skill.line`, `Memo.line`, `UtilDlgEx.line` | tile |
| Icons | `FadeYesNo.icon0-9`, `PQuestRank.*`, `Item.activeIcon/disabled/shadow` | single |

### Baked only (crop from a background: `[x,y,w,h]`)

| element | file | box |
|---|---|---|
| Pink / green label tag | `Stat.backgrnd` | `[8,32,48,16]` / `[8,244,48,16]` |
| Blue label tag | `Stat.backgrnd2` | `[13,7,61,16]` |
| Beige value cell | `Stat.backgrnd` | `[57,32,110,16]` |
| Item slot (pitch 36 x 34) | `Item.backgrnd` | `[8,50,32,32]` |
| Input on blue dialog | `Basic.img/Notice4.s` | `[18,4,228,17]` |
| Grey-border input | `itemSearch.backgrnd` | `[15,75,157,19]` |
| Small number box | `Stat.backgrnd` | `[61,214,28,16]` |
| Meso coin + field | `Item.backgrnd` | `[8,266,131,17]` |

The label tags carry text. For custom labels keep 3px caps, tile a blank column, draw your own text.

### Typical positions

Measured:
- Title text starts at x=9, caps occupy about y=10..14.
- Red divider at y=42..44 (44..46 on `UserList`, `PartySearch`, `Delivery`), x from 3 to W-4.
- Baked close X: x=W-19, y=8 (`RemoteGachapon`, one sample).
- Blue header bar on `AdminClaim`: `[7,26,254,25]`.
- Stat rows: tag x=8, value x=57, pitch 18.
- Footer height: thin 14 (`std`), thick about 45.

*(Guess)*: min/max sit left of close; footer buttons are centred (OK/Yes/No) or right-aligned with about 6-8px margin; scrollbars sit flush right of their list; `Tab5` top at y=24 and first tab x about 9.

## 4. Recommended build order

1. Frames: `std`, `notice_blue`, `panel_footer`, `mate_window`, `redline_header`. One renderer handles them all (`cols`/`rows` + `compose`).
2. Text (pixel font; title at 9,10) and boxes: `inner_box`, `blue_header`, label tag, value cell.
3. Controls: close button, OK/Cancel, tabs, checkbox, `VScr`, input, combo, item slot.

## 5. Problems with the art

- Title words, labels and tab captions are raster; custom text needs a pixel font or a painted-over patch. The header-strip and red-line frames keep a baked title in the left 80px. `Quest.backgrnd2-4` and `Title.backgrnd3/5` have blank title bars and could donate that patch (not tested).
- `Edited/Table.ColumnLEVEL` and `ColumnSelectedLEVEL` read **"LELEL"**; `CONVERTION SETTINGS` is misspelt.
- `Edited` naming is inconsistent: `BtMax.normal.png` and `BtPlay.*` lack the `.0` suffix; `Bt.dropdown/` duplicates `Basic.img/ComboBox`.
- Korean text appears on some variants (`AdminClaim`, `BtOK3`, `BtCancel3`, `classMatch`).
- No art for item tooltips or the combo drop list; the client draws them *(guess)*.
- Metal and parchment textures show repetition when enlarged a lot.

## 6. Not verified

- In-game positions of buttons, tabs and scrollbars (no client code read).
- Gauge fill offset inside `Quest.Gauge.frame`.
- `HScr`/`VScr` pressed vs hover meaning of suffix 1 and 2.
- Only image sizes and contact sheets were used to sort the small (under 120x80) art; not every file was opened individually.
