# Proposed flow

A show designer works in one direction. The screen should follow that direction, so the next click is the one they already expect.

1. **Shows.** See every drawing. Continue the last one, or start a blank show.
2. **Design.** Open that show on the canvas.
3. **Add gear.** Search the library by manufacturer or model and place it. Build a one-off module only when the library does not have it.
4. **Place and label.** Drag the box. Set the unit ID, the IP printed on the unit, and a show note. Those fields belong to the box you have selected.
5. **Wire.** Drag an output to an input it can lock. Set the cable type and length on the cable you have selected. Corners stay at 90° unless you ask for curves.
6. **Review, without leaving the drawing.** Patch sheet, cable pull, IP / VLAN, signal and latency, and a check for cables that cannot lock. The canvas stays visible.
7. **Export.** Save is always in the top bar. Print, CSV, and JSON live in one Export menu, and the same files are on the review tabs.

Account settings, the title block, and admin stay off this path. They are reached from Account, not from the drawing tools.

## Information architecture

```text
+------------------------------------------------------------------+
| Performance Video   Shows   Design   Catalog        Account      |
+------------------------------------------------------------------+
| Show [ JPM v ]  Name [ JPM ]  Save  Saved   Undo Redo  90°  Export|
|                                                    Gear  Properties|
+----------------+-------------------------------+------------------+
| GEAR           |  status: what just happened   |  INSPECTOR        |
| Search         |                               |  The box or cable |
| manufacturer   |         CANVAS                |  you selected.    |
| or model       |                               |  Unit ID, IP,     |
| click to place |                               |  notes, or cable  |
|                |                               |  type and length. |
| Manufacturer   |                               |  Groups live here |
| search         |                               |  too.             |
| Saved models   |                               |                   |
| Build a module |                               |                   |
+----------------+-------------------------------+------------------+
| Drawing | Patch | Cables | IP / VLAN | Signal | Check             |
| review table, only as tall as it needs to be, canvas still above |
+------------------------------------------------------------------+
```

The same regions, named:

| Region | Job | Always there? |
| --- | --- | --- |
| Top nav | Shows, Design, Catalog. Account holds Title block, Password and email, and Admin. | Yes |
| Show bar | Which show, its name, save state, undo, redo, 90° cables, Export. Gear and Properties open the side panels on a small screen. | On Design |
| Gear library | Search and place. Manufacturer search, saved models, and build stay one click down the rail. | On Design, left |
| Canvas | The drawing. Zoom and the map sit on the canvas, not in a second toolbar. | On Design, center |
| Inspector | Whatever is selected. A box, a cable, or several boxes. Empty state tells you to select one. | On Design, right |
| Review tabs | Patch, cable pull, IP / VLAN, signal and latency, design check. | On Design, under the canvas |
| Catalog page | Manufacturers, signals, types, and models. Not the place you cable a show. | Its own page |
| Account, title block, admin | Settings and studio control. | Their own pages |

## Why each move

**Studio becomes Shows.** The first screen should be the list of drawings. "Open Solventum" was one button aimed at a sample. New design and a row per show match step 1. The cable rules stay, folded into help, because they are reference and not the next click.

**The drawing header stops collecting every command.** Save, the show name, undo, and redo are what you use while you draw. Export is one menu because print, patch CSV, pull CSV, JSON, and the connection CSV are the same job at the end. Build, Describe, shortcuts, type columns, and delete drawing are Advanced. They still exist. They are not the next step on every show.

**One gear library on the left.** Search by manufacturer or model, click or drag to place. That replaces the race between Gear bar, Library, Devices, and right-click. Right-click still adds a box at a point, because that is a canvas gesture, not a second product. Manufacturer search stays for the larger device list. Saved models stays for favorites, edit, and duplicate. Build a module stays at the bottom of the rail for the case the library does not have the box. Type / manufacturer / model columns stay as an Advanced option inside the rail, so they cannot cover the canvas.

**One inspector on the right.** Unit ID, the IP printed on the box, and show notes are properties of the selection. Cable type, length, throw-down, and notes are properties of the selection too. Today the box editor and the cable editor do not share a home. Groups (ungroup, patch this group, save as a system) move here as well, off the footer, where four groups were twelve buttons.

**Review tabs under the canvas.** Patch, cables, and IP are how you check the drawing you are still looking at. Covering the canvas made "does this wire match the sheet" a memory test. Signal play can highlight the path on the canvas above the table. Check stays with the other review tools. Choosing Drawing collapses the table.

**Catalog, title block, account, and admin leave the drawing row.** Catalog is where you teach the library a new manufacturer or signal. The title block is what prints on the sheet. Password and admin are account tools. The routes do not change: `/`, `/draw`, `/library`, `/company`, `/account`, `/admin`, `/login`.

**Names.** Shows, Design, and Catalog in the nav. Gear on the left. Patch, Cables, IP / VLAN, Signal, and Check on the tabs. Export on the show bar. The old words still appear where they help (a patch is still a patch), and the same job no longer has two labels in two bars.

## Shortcuts

Common canvas actions, ignored while you are typing in a field:

| Keys | Action |
| --- | --- |
| Ctrl or Command + S | Save |
| Ctrl or Command + Z | Undo |
| Ctrl or Command + Shift + Z, or Ctrl + Y | Redo |
| Ctrl or Command + D | Duplicate the selection |
| Ctrl or Command + K | Manufacturer search |
| Delete or Backspace | Remove the selection |
| G | Focus the gear search |
| F | Fit the drawing |
| 1 through 6 | Drawing, Patch, Cables, IP / VLAN, Signal, Check |
| ? | This list |
| Space | Pan |
| Escape | Cancel a selection marquee |

## Empty states

Each one says what to do next.

- No shows yet: start a new design.
- Nothing on the canvas: search the gear library and click a model, then drag an output to an input.
- Nothing selected: select a box to name it, or a cable to set type and length. The patch is the tab under the drawing.
- No cables on the patch: draw a wire first.
- No NIC on a box: add one, or place a module that has a LAN jack.

## What does not change

Saved drawings, the patch file, the network file, and the routes stay as they are. No feature is removed. A control that used to be a header pill is now in the show bar, the gear rail, the inspector, a review tab, or the Advanced or Export menu.
