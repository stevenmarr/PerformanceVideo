import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatConnectionLine, isAutomaticUnitId, patchDeviceName } from "./connection-line.ts";

describe("connection lines", () => {
  it("names gear by manufacturer and model when the unit id is the automatic stamp", () => {
    const line = formatConnectionLine(
      {
        label: "SWI-1",
        deviceType: "Switcher",
        manufacturer: "Analog Way",
        model: "Aquilon RS6",
        port: "Out 1",
        signal: "12G-SDI",
      },
      {
        label: "SWI-2",
        deviceType: "Switcher",
        manufacturer: "Blackmagic Design",
        model: "ATEM 2 M/E Constellation 4K",
        port: "SDI In 4",
        signal: "12G-SDI",
      },
    );
    assert.equal(
      line,
      "Analog Way Aquilon RS6 Out 1 (12G-SDI) -> Blackmagic Design ATEM 2 M/E Constellation 4K SDI In 4 (12G-SDI)",
    );
  });

  it("uses a unit id the user typed, and keeps each end's own signal", () => {
    const line = formatConnectionLine(
      { label: "Camera 2", deviceType: "Camera", manufacturer: "Panasonic", model: "AW-HE130", port: "SDI Out", signal: "3G-SDI" },
      { label: "SWI-1", deviceType: "Switcher", manufacturer: "Analog Way", model: "Aquilon RS6", port: "In 1", signal: "12G-SDI" },
    );
    assert.equal(line, "Camera 2 SDI Out (3G-SDI) -> Analog Way Aquilon RS6 In 1 (12G-SDI)");
  });

  it("drops empty fields without undefined or empty parentheses", () => {
    assert.equal(
      formatConnectionLine(
        { manufacturer: "AJA", model: "FiDO", port: "", signal: "Optical" },
        { manufacturer: "Unbranded", model: "Show monitor", port: "HDMI In", signal: "" },
      ),
      "AJA FiDO (Optical) -> Show monitor HDMI In",
    );
    assert.equal(
      formatConnectionLine(
        { manufacturer: undefined, model: undefined, label: undefined, port: undefined, signal: undefined },
        { manufacturer: "null", model: "undefined", port: "  ", signal: "" },
      ),
      "",
    );
    assert.equal(formatConnectionLine({ signal: "HDMI" }, { port: "In 1" }), "(HDMI) -> In 1");
  });

  it("treats CAM-1 as automatic for a camera and Camera 2 as a label", () => {
    assert.equal(isAutomaticUnitId("CAM-1", "Camera"), true);
    assert.equal(isAutomaticUnitId("Camera 2", "Camera"), false);
    assert.equal(isAutomaticUnitId("CAM-1", "Switcher"), false);
    assert.equal(
      patchDeviceName({ label: "CAM-1", deviceType: "Camera", manufacturer: "Panasonic", model: "AW-HE130" }),
      "Panasonic AW-HE130",
    );
    assert.equal(
      patchDeviceName({ label: "Camera 2", deviceType: "Camera", manufacturer: "Panasonic", model: "AW-HE130" }),
      "Camera 2",
    );
    assert.equal(patchDeviceName({ label: "CAM-1", deviceType: "Camera" }), "CAM-1");
  });
});
