import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatConnectionLine } from "./connection-line.ts";

describe("connection lines", () => {
  it("uses the default template", () => {
    assert.equal(
      formatConnectionLine(
        { manufacturer: "Analog Way", model: "RS6", direction: "output", portNumber: "1", signal: "SDI" },
        { manufacturer: "Blackmagic", model: "2ME Constellation", direction: "input", portNumber: "4", signal: "SDI" },
      ),
      "Analog Way RS6 Output 1 (SDI) -> Blackmagic 2ME Constellation Input 4 (SDI)",
    );
  });
});
