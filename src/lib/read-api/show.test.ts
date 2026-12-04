import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sampleShow } from "./sample-show.ts";
import { buildShow, isMatrixDevice, patchLines } from "./show.ts";

describe("show summary", () => {
  const show = buildShow(sampleShow());

  it("lists devices with ports and the control record stored on the box", () => {
    const camera = show.devices.find((device) => device.id === "box-cam");
    assert.ok(camera);
    assert.equal(camera.label, "Camera 2");
    assert.equal(camera.name, "Camera 2");
    assert.equal(camera.manufacturer, "Panasonic");
    assert.equal(camera.model, "AW-HE130");
    assert.equal(camera.type, "Camera");
    assert.equal(camera.ports[0]?.name, "SDI Out");
    assert.equal(camera.ports[0]?.number, 1);
    assert.equal(camera.ports[0]?.direction, "output");
    assert.equal(camera.ports[0]?.signal, "3G-SDI");
    assert.equal(camera.control[0]?.ip, "10.10.10.21");
    assert.equal(camera.control[0]?.vlan, 10);
    assert.equal(camera.control[0]?.protocol, "Panasonic AW");
    assert.equal(camera.control[0]?.port, 80);

    const switcher = show.devices.find((device) => device.id === "box-con");
    assert.equal(switcher?.name, "Blackmagic Design ATEM 2 M/E Constellation 4K");
    assert.equal(switcher?.label, "SWI-1");
    assert.equal(switcher?.control[0]?.protocol, "ATEM");
    assert.equal(switcher?.control[0]?.ip, "10.10.10.30");
  });

  it("lists each cable with both signal types", () => {
    const cable = show.connections.find((item) => item.id === "cable-cam");
    assert.ok(cable);
    assert.equal(cable.source.device, "Camera 2");
    assert.equal(cable.source.port, "SDI Out");
    assert.equal(cable.source.signal, "3G-SDI");
    assert.equal(cable.destination.device, "Blackmagic Design ATEM 2 M/E Constellation 4K");
    assert.equal(cable.destination.port, "SDI In 4");
    assert.equal(cable.destination.signal, "12G-SDI");
    assert.equal(
      cable.line,
      "Panasonic AW-HE130 Output 1 (3G-SDI) -> Blackmagic Design ATEM 2 M/E Constellation 4K Input 4 (12G-SDI)",
    );
  });

  it("lists every router and switcher input and output, including open ones", () => {
    assert.equal(isMatrixDevice("Switcher", "device"), true);
    assert.equal(isMatrixDevice("Monitor", "device"), false);
    const names = show.crosspoints.map((matrix) => matrix.type).sort();
    assert.deepEqual(names, ["Switcher", "Switcher"]);
    const constellation = show.crosspoints.find((matrix) => matrix.deviceId === "box-con");
    assert.ok(constellation);
    const input4 = constellation.inputs.find((port) => port.number === 4);
    const input1 = constellation.inputs.find((port) => port.number === 1);
    const output3 = constellation.outputs.find((port) => port.number === 3);
    assert.equal(input4?.patchedFrom?.device, "Camera 2");
    assert.equal(input4?.patchedFrom?.port, "SDI Out");
    assert.equal(input1?.patchedFrom, null);
    assert.equal(output3?.name, "SDI Out 3");
    assert.equal(output3?.feeds?.device, "Sony PVM");
    assert.equal(output3?.feeds?.port, "HDMI In");
    assert.equal(output3?.feeds?.signal, "HDMI");
    const program = constellation.outputs.find((port) => port.name === "Program");
    assert.equal(program?.feeds, null);
  });

  it("puts the same lines in the plain-text patch", () => {
    const text = patchLines(show);
    assert.match(text, /^Panasonic AW-HE130 Output 1 \(3G-SDI\) -> /);
    assert.equal(text.endsWith("\n"), true);
    assert.equal(show.schema, "pvllc.show/1.0.0");
    assert.equal(show.design.event, "JPM");
  });
});
