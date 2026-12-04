import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PATCH_TEMPLATE,
  collapsePatchText,
  formatConnectionLine,
  renderPatchLine,
  unknownPatchTags,
  type PatchLineTemplate,
} from "./patch-template.ts";

const example = {
  source: {
    manufacturer: "Analog Way",
    model: "RS6",
    direction: "output",
    port: "Output 1",
    portNumber: "1",
    signal: "SDI",
  },
  destination: {
    manufacturer: "Blackmagic",
    model: "2ME Constellation",
    direction: "input",
    port: "Input 4",
    portNumber: "4",
    signal: "SDI",
  },
};

describe("patch line templates", () => {
  it("prints the default as manufacturer, model, direction, number, and signal", () => {
    assert.equal(
      formatConnectionLine(example.source, example.destination),
      "Analog Way RS6 Output 1 (SDI) -> Blackmagic 2ME Constellation Input 4 (SDI)",
    );
  });

  it("keeps each end's own signal and lets a typed unit id replace the product name", () => {
    const template: PatchLineTemplate = {
      source: "<Name> <Port> (<Signal>)",
      separator: " -> ",
      destination: "<Name> <Port> (<Signal>)",
    };
    const text = renderPatchLine(template, {
      source: { label: "Camera 2", manufacturer: "Panasonic", model: "AW-HE130", port: "SDI Out", signal: "3G-SDI" },
      destination: { label: "SWI-1", manufacturer: "Analog Way", model: "Aquilon RS6", port: "In 1", signal: "12G-SDI" },
    }).text;
    assert.equal(text, "Camera 2 SDI Out (3G-SDI) -> SWI-1 In 1 (12G-SDI)");
  });

  it("drops empty tags, empty parentheses, and a dangling separator", () => {
    assert.equal(collapsePatchText("Analog Way  RS6 Output 1 ()"), "Analog Way RS6 Output 1");
    assert.equal(collapsePatchText("Analog Way - "), "Analog Way");
    assert.equal(collapsePatchText(" - RS6"), "RS6");
    assert.equal(collapsePatchText("Analog Way - RS6"), "Analog Way - RS6");
    const text = formatConnectionLine(
      { manufacturer: "AJA", model: "", direction: "output", portNumber: "", signal: "" },
      { manufacturer: "Unbranded", model: "Show monitor", direction: "input", port: "HDMI In", portNumber: "", signal: "" },
    );
    assert.equal(text, "AJA Output -> Show monitor Input");
    assert.equal(text.includes("undefined"), false);
    assert.equal(text.includes("()"), false);
    assert.equal(formatConnectionLine({}, {}), "");
    assert.equal(
      formatConnectionLine({ manufacturer: "AJA", model: "FiDO", signal: "Optical" }, {}),
      "AJA FiDO (Optical)",
    );
  });

  it("flags an unknown tag and still prints the rest", () => {
    const template: PatchLineTemplate = {
      source: "<Manufacturer> <NotATag>",
      separator: " -> ",
      destination: "<Model>",
    };
    const rendered = renderPatchLine(template, example);
    assert.deepEqual(unknownPatchTags(template), ["<NotATag>"]);
    assert.deepEqual(rendered.unknown, ["<NotATag>"]);
    assert.equal(rendered.text, "Analog Way -> 2ME Constellation");
  });

  it("reads tags in any case and a Src or Dst prefix", () => {
    const template: PatchLineTemplate = {
      source: "<src manufacturer> <DST Model>",
      separator: " -> ",
      destination: "<signal>",
    };
    assert.equal(
      renderPatchLine(template, example).text,
      "Analog Way 2ME Constellation -> SDI",
    );
  });

  it("fills cable, location, and direction short from the fields that exist", () => {
    const template: PatchLineTemplate = {
      source: "<Direction Short> <Cable ID> <Location/Rack>",
      separator: " | ",
      destination: "<Rack> <Notes>",
    };
    const text = renderPatchLine(template, {
      source: { direction: "output", rack: "" },
      destination: { direction: "input", notes: "stage left", rack: "Rack A" },
      cable: "12G-SDI · 25'",
      cableId: "e1",
      location: "Ballroom",
    }).text;
    assert.equal(text, "Out e1 Ballroom | Rack A stage left");
  });
});
