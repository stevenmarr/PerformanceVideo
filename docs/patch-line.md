# Patch line template

Each cable on the patch sheet, the cable pull, the printed sheet, and the CSV `line` column is one sentence. You choose the words.

## Where to edit it

- **Account** (top right), then **Patch line**. That is the default for every show.
- On a drawing, open **Patch**, then **Line format**. **Save for this show** keeps a copy on that drawing. **Use account default** drops it. The preview is a real cable from the drawing you have open.

The left box is the source. The right box is the destination. The middle starts as ` -> `.

Click a tag to insert it. Capital letters do not matter. `<Src Manufacturer>` in either box still means the source, and `<Dst Port>` still means the destination.

## Starting template

```text
<Manufacturer> <Model> <Direction> <Port Number> (<Signal>)
 -> 
<Manufacturer> <Model> <Direction> <Port Number> (<Signal>)
```

That prints:

```text
Analog Way RS6 Output 1 (SDI) -> Blackmagic 2ME Constellation Input 4 (SDI)
```

`<Direction>` is Input or Output. `<Direction Short>` is In or Out. `<Name>` is the Unit ID when one is filled in, and manufacturer plus model when it is not. `<Label>` is the Unit ID. The drawing stores a show location and does not store a rack, so `<Rack>` stays blank until a rack field exists. `<Location/Rack>` uses the location, then the rack.

A blank tag is left out. That removes the extra space, an empty `()`, and a separator that would otherwise hang off the end. A tag the app does not know is marked in red and left out of the line. It does not stop the sheet from opening.

A show with its own template stores it on the drawing as `patchLine`. Everything else uses the account row in `patch_line_templates`.
