# UI audit

This is a walkthrough of the diagram app as it stands, written for a show designer. Every page, panel, toolbar, menu, and modal below was opened in the running app. Screenshots from that pass are named `before-*.png` and sit with the pull request.

The app works. The problem is where things live. A designer has to hunt, because the same job shows up in more than one place, the names do not match the work, and the next step is never the obvious button.

## How a designer meets the app

The top of every page is one bar: the Performance Video mark, then Studio, Library, Drawing, and Title block, then Password and the signed-in name. Right-clicking the page background opens the same four destinations again.

Those four words are not the order of a show. Studio is a welcome page. Library is a catalog editor. Drawing is the actual show. Title block is company info that prints on a sheet. Password is an account setting sitting in the same row as the drawing tools.

## Studio (`/`)

| What you see | Where | Problem |
| --- | --- | --- |
| Headline "Draw the show from the library" | Main column | It reads like a brochure. It does not list your shows. |
| Counts for signals, equipment models, and drawings | Three cards | Useful once. Not a way to open a show. |
| Open Solventum | Primary button | Opens whatever drawing the app remembers, not a list you can choose from. There is no New design. |
| Open the library | Text link | Jumps to the catalog editor, which is not "place this model on the show." |
| Three rules (same signal, adapters are boxes, patch and pull list) | Right column | The rules are true, and they take the space where a show list should be. Nothing on this page says "open JPM" or "start a blank show." |

## Drawing (`/draw`) — the show

This is the screen that matters. On a laptop the header grows to two rows of equal-looking pills. On a phone it becomes five rows and, if the gear bar is on, the canvas disappears.

### Header toolbar (ported into the global bar)

Every control below is the same size and shape, except Save and Remove, which are both filled white. Remove looks as important as Save even when nothing is selected.

| Control | What it does | Problem |
| --- | --- | --- |
| Show dropdown | Switch drawings | Sits in a pile of buttons. Easy to confuse with the name field next to it, which shows the same word (both said "JPM"). |
| Name field | Rename the show | No label. Looks like a second copy of the dropdown. |
| Save, and "Saved" | Writes the drawing | The one action that should lead. It does not, because twenty neighbors match its shape. |
| New | Blank drawing | Buried. |
| Devices | Manufacturer catalog search, full overlay | One of three ways to add gear. Closes itself after a pick. |
| Network | IP and VLAN table, covers the drawing | You cannot see the canvas while you check addresses. |
| Signal | Latency path, covers the drawing | Same. Play highlights cables you can no longer see. |
| Gear bar / Hide gear | Type, manufacturer, and model columns across the whole width | A third gear picker. On a phone it eats the canvas. The choice is remembered, so the next visit can open with no drawing visible. |
| 90° cables | Square corners vs curves | A drawing preference mixed in with file commands. |
| Undo, Redo | History | Common, but they look like Network and Build. |
| Library | Dialog of saved models, with search, favorites, edit, duplicate, build | Second gear picker. The word Library is also the catalog page in the nav. |
| Check | Full-page list of cables that cannot lock | Review, but it replaces the drawing. |
| Build | Custom module form | Rare next to everyday Save. |
| Describe | Phrase-to-gear, only if the server has a key | Rare, same row as Save. |
| Shortcuts | Full-page shortcut list | Help, same weight as Patch. |
| Patch | Patch sheet | Covers the canvas, but the gear bar, zoom, group chips, and minimap stay, so the table is squeezed between chrome. |
| Pull list | Gear quantities and cable pull | Same cover-the-drawing pattern. A different name from "Patch list" on each group. |
| Group | Only when two or more boxes are selected | Appears and disappears in the header. |
| Remove | Deletes the selection | Always filled, even with nothing selected. Delete on the keyboard already does this. |

Under that bar, a status line says the show is open and "Right-click the canvas to add gear." That is a real instruction, and it is the third gear path again (a pop-up of type / manufacturer / model).

### Canvas

| What you see | Where | Problem |
| --- | --- | --- |
| Boxes and 90° cables | Center | This part is clear. Signal runs left to right. |
| Empty state | Center, when nothing is placed | "Open Library or Devices, or right-click." Three doors, no single next step. |
| Right-click empty canvas | Pop-up "Add gear" | Same columns as the gear bar. |
| Right-click a box | "This box": Edit, Patch list, Remove | Patch list is a small pop-up, not the patch sheet. Edit box focuses a form that only exists after you have selected exactly one box. |
| Right-click a cable | "This cable": type, length, throw-down, notes, remove | The only place cable details live. Select the cable and nothing opens on the side. |
| Double-click a system | Opens the inside drawing | Fine. "Back to show" then appears in the header pile. |
| Drag between jacks | Wires a cable | The main action, and nothing in the chrome teaches it except the status line. |

### When one box is selected

A panel titled "This box" shows manufacturer, model, unit ID, IP address, special notes, Edit module, and Duplicate module. On a wide screen it sits on the right. On a narrow screen it sits under the canvas. It is absent until exactly one box is selected, so cable properties and multi-select actions never share that panel.

### Footer

| What you see | Where | Problem |
| --- | --- | --- |
| Zoom in, zoom out, Fit | Bottom left | Fine, but packed against group chips. |
| One cluster per group: name · ungroup, Patch list, Save as system | Bottom, repeats for every group | On JPM this is four groups, twelve buttons, wrapping over the drawing. "Patch list" here, "Patch" in the header, "Pull list" beside it. |
| Delete drawing | Small underlined text | Easy to miss, and it sits next to the minimap. The confirm line is reasonable. |
| Minimap | Bottom right | Fine. The React Flow credit is pinned beside it. |

### Overlays that replace the drawing

Devices, Library, Build, Network, Signal, Check, Shortcuts, Patch, and Pull list each take over the page in a slightly different way. Network is a full cover with "Back to drawing." Patch is a cover that leaves the gear bar and the footer visible. Library is a dialog. Build is a dialog. There is no shared idea of "I am still on the show, I am looking at a table."

Export is scattered inside Patch: Apply CSV, Flagged only, Print, Download CSV, Download JSON, Import JSON, Connection CSV. You cannot export from the drawing without opening that sheet. Print is a shop sheet and it works. It is just far from Save.

## Library (`/library`)

The page title is "Equipment and signals." Tabs: Gear, Signals, Types, Manufacturers. The gear tab is a long list of models on the left and a "New model" form on the right, with device type, manufacturer, model, notes, website, and connections. Edit and delete sit on each model.

This is the catalog: the place you add a manufacturer or a signal the drawing does not know yet. It is not the place you place a camera on a show. The nav calls it Library. The drawing also has a Library button. A designer looking for "add a Sony camera to this show" can land here and find a form instead of the canvas.

The tabs and the form use a different button style from the drawing pills, and the page is a long scroll with no link back to the open show.

## Title block (`/company`)

Company name, address, phone, email, website, tagline, drawn by, and Save title block. The copy explains that Performance Video stays on the software and these fields are the event sheet header. That is the right job, and it does not belong in the same nav row as Drawing. The fields use yet another input style (plain labels, not the help-button fields used on the drawing).

## Account (`/account`)

Reached from a link labeled Password. The page is titled "Password and email": current password, new password, confirm, save, then a separate email change. If the account was issued a temporary password, the page forces a change before drawings open. The route is `/account`. The link says Password. The title says both.

## Admin (`/admin`)

Not in the nav unless the account is an admin. Opening the address directly shows "Studio control" and, for a normal account, "This page is limited to admin accounts." For an admin the tabs are Accounts, Devices, Database, and Audit. That is a separate job from drawing a show, which is correct. It should not sit beside Drawing when it does appear.

## Sign in (`/login`) and reset (`/reset-password`)

Sign in, create account, and forgot password live on `/login`. The reset page asks for a new password from an emailed link. These are outside the show, which is right. A signed-in visit to `/login` leaves immediately for Studio, so there is no account page in that path.

## Menus

| Menu | How it opens | What it contains |
| --- | --- | --- |
| Page right-click | Right-click outside a field or the canvas | Studio, Library, Drawing, Title block. Repeats the nav. |
| Add gear | Right-click empty canvas | Type, manufacturer, model. |
| This box | Right-click a box, or several | Edit, patch list, remove, or group. |
| This cable | Right-click a cable | Cable type, length, fiber throw-down, notes, remove. |
| Patch pop | From the box menu's Patch list | A short table, plus Open patch page, Edit, Remove. |

## What is inconsistent

**Placement.** Adding gear is the gear bar, the Library dialog, the Devices overlay, the right-click menu, and the Library page. Reviewing the show is Network, Signal, Check, Patch, and Pull list, each a different kind of cover. Properties are a side dock for a box and a pop-up for a cable.

**Names.** Studio, Drawing, and show are the same thing. Library means the catalog page and the saved-model dialog. Devices means the manufacturer search. Patch, Patch list, and Pull list are three labels for paperwork. Password, Account, and Title block are settings with three different treatments. Network vs IP / VLAN. Signal vs latency.

**Weight.** Save, Remove, Patch, Shortcuts, and Build share one pill style. The primary action is not primary.

**Next step.** Studio does not list shows. An empty drawing offers three add-gear commands. A finished drawing does not point at the patch. The patch does not sit beside the canvas, so checking a wire means leaving the wire.

**Nothing was missing as a feature.** Place, wire, 90° cables, patch, pull, print, CSV, JSON, IP plan, latency, design check, groups, systems, custom modules, undo, and the admin tools are all there. They are just not in the order the work happens.
