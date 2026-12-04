import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rowsWithNote } from "./warnings.ts";
import { CABLE_PULL_HEADER, PATCH_COLUMNS, PATCH_HEADER, cablePullRows, patchSheetRows, type SheetCable, type SheetDevice } from "./patch-sheet.ts";

const devices: SheetDevice[] = [
  {
    id: "rs6",
    unitId: "SWI-1",
    deviceType: "Switcher",
    manufacturer: "Analog Way",
    model: "Aquilon RS6",
    pins: [
      { id: "out-1", label: "Out 1", direction: "output", signal: "HDMI" },
      { id: "in-1", label: "In 1", direction: "input", signal: "12G-SDI" },
    ],
  },
  {
    id: "constellation",
    unitId: "SWI-2",
    deviceType: "Switcher",
    manufacturer: "Blackmagic Design",
    model: "ATEM 2 M/E Constellation 4K",
    pins: [{ id: "in-4", label: "SDI In 4", direction: "input", signal: "12G-SDI" }],
  },
  {
    id: "cam",
    unitId: "Camera 2",
    deviceType: "Camera",
    manufacturer: "Panasonic",
    model: "AW-HE130",
    pins: [{ id: "sdi", label: "SDI Out", direction: "output", signal: "3G-SDI" }],
  },
  {
    id: "wall",
    unitId: "",
    deviceType: "LED wall",
    manufacturer: "",
    model: "",
    pins: [{ id: "", label: "", direction: "input", signal: "" }],
  },
];

const cables: SheetCable[] = [
  { id: "e-cam", source: "cam", target: "rs6", sourceHandle: "sdi", targetHandle: "in-1", cableType: "3G-SDI", length: "25'" },
  {
    id: "e-out",
    source: "rs6",
    target: "constellation",
    sourceHandle: "out-1",
    targetHandle: "in-4",
    cableType: "HDMI",
    length: "10'",
  },
  { id: "e-open", source: "rs6", target: "wall", sourceHandle: "missing", targetHandle: "hdmi" },
];

describe("patch sheet rows", () => {
  it("leads with the one-line connection and keeps the columns sorting and filtering use", () => {
    const rows = patchSheetRows(devices, cables);
    assert.deepEqual(rows[0], [...PATCH_HEADER]);
    assert.equal(
      rows[1][PATCH_COLUMNS.connection],
      "Panasonic AW-HE130 Output 1 (3G-SDI) -> Analog Way Aquilon RS6 Input 1 (12G-SDI)",
    );
    assert.equal(
      rows[2][PATCH_COLUMNS.connection],
      "Analog Way Aquilon RS6 Output 1 (HDMI) -> Blackmagic Design ATEM 2 M/E Constellation 4K Input 4 (12G-SDI)",
    );
    assert.equal(rows[1][PATCH_COLUMNS.sourceUnit], "Camera 2");
    assert.equal(rows[1][PATCH_COLUMNS.sourceJack], "SDI Out");
    assert.equal(rows[1][PATCH_COLUMNS.destJack], "In 1");
    assert.equal(rows[1][PATCH_COLUMNS.cableId], "e-cam");
    assert.equal(rows[1][PATCH_COLUMNS.cable], "3G-SDI · 25'");
    assert.equal(rows[0].indexOf("Note"), PATCH_COLUMNS.note);
    assert.equal(rows[0].includes("Cable ID"), true);
  });

  it("leaves a missing jack or signal out of the line", () => {
    const rows = patchSheetRows(devices, cables);
    const open = rows[3][PATCH_COLUMNS.connection];
    assert.equal(open.includes("undefined"), false);
    assert.equal(open.includes("()"), false);
    assert.equal(open, "Analog Way Aquilon RS6");
  });

  it("still isolates flagged rows by the Note column", () => {
    const flaggedDevice: SheetDevice = {
      id: "bad",
      unitId: "MON-1",
      deviceType: "Monitor",
      manufacturer: "Sony",
      model: "PVM",
      pins: [{ id: "in", label: "Unverified port (unverified)", direction: "input", signal: "HDMI" }],
    };
    const rows = patchSheetRows(
      [...devices, flaggedDevice],
      [{ id: "e-flag", source: "rs6", target: "bad", sourceHandle: "out-1", targetHandle: "in" }],
    );
    const only = rowsWithNote(rows);
    assert.equal(only.length, 2);
    assert.match(only[1][PATCH_COLUMNS.note], /Unverified input/);
    assert.match(only[1][PATCH_COLUMNS.connection], /Sony PVM/);
  });

  it("puts the same line on the cable pull", () => {
    const rows = cablePullRows(devices, cables.slice(0, 1));
    assert.deepEqual(rows[0], [...CABLE_PULL_HEADER]);
    assert.equal(rows[1][0], "Panasonic AW-HE130 Output 1 (3G-SDI) -> Analog Way Aquilon RS6 Input 1 (12G-SDI)");
  });
});
