/** A small show used by the read-API tests. Not loaded by the app. */

import { EMPTY_TITLE, type DrawingFile } from "../drawing.ts";
import { blankPort } from "../network/schema.ts";
import type { GearRecord, ShowSource } from "./show.ts";

export const SAMPLE_TOKEN = "pv_sample_key_for_tests_only";

const equipment: GearRecord[] = [
  {
    id: 1,
    manufacturer: "Panasonic",
    model: "AW-HE130",
    deviceType: "Camera",
    kind: "device",
    pins: [{ id: "sdi-out", label: "SDI Out", direction: "output", signal: "3G-SDI" }],
    network: [
      blankPort({
        name: "LAN",
        role: "control",
        vlan: 10,
        controlProtocol: "Panasonic AW",
        controlPort: 80,
      }),
    ],
  },
  {
    id: 2,
    manufacturer: "Blackmagic Design",
    model: "ATEM 2 M/E Constellation 4K",
    deviceType: "Switcher",
    kind: "device",
    pins: [
      { id: "in-1", label: "SDI In 1", direction: "input", signal: "12G-SDI" },
      { id: "in-4", label: "SDI In 4", direction: "input", signal: "12G-SDI" },
      { id: "out-3", label: "SDI Out 3", direction: "output", signal: "12G-SDI" },
      { id: "pgm", label: "Program", direction: "output", signal: "12G-SDI" },
    ],
    network: [blankPort({ name: "LAN", role: "control", address: "10.10.10.30", controlProtocol: "ATEM", controlPort: 9910 })],
  },
  {
    id: 3,
    manufacturer: "Analog Way",
    model: "Aquilon RS6",
    deviceType: "Switcher",
    kind: "device",
    pins: [
      { id: "in-1", label: "In 1", direction: "input", signal: "12G-SDI" },
      { id: "out-1", label: "Out 1", direction: "output", signal: "HDMI" },
    ],
    network: [blankPort({ name: "LAN", role: "control", controlProtocol: "AWJ", controlPort: 80 })],
  },
  {
    id: 4,
    manufacturer: "Sony",
    model: "PVM",
    deviceType: "Monitor",
    kind: "device",
    pins: [{ id: "hdmi", label: "HDMI In", direction: "input", signal: "HDMI" }],
    network: [],
  },
];

function node(
  id: string,
  equipmentId: number,
  unitId: string,
  ip: string,
): DrawingFile["nodes"][number] {
  return { id, equipmentId, unitId, ip, specialNotes: "", x: 0, y: 0, interfaces: [] };
}

function edge(id: string, source: string, target: string, sourceHandle: string, targetHandle: string): DrawingFile["edges"][number] {
  return { id, source, target, sourceHandle, targetHandle, length: "", notes: "" };
}

const graph: DrawingFile = {
  title: { ...EMPTY_TITLE, event: "JPM", location: "Ballroom", date: "2026-04-12" },
  cableStyle: "curve",
  groups: [],
  nodes: [
    node("box-cam", 1, "Camera 2", "10.10.10.21"),
    node("box-con", 2, "SWI-1", "10.10.10.30"),
    node("box-rs6", 3, "SWI-2", ""),
    node("box-mon", 4, "", ""),
  ],
  edges: [
    edge("cable-cam", "box-cam", "box-con", "sdi-out", "in-4"),
    edge("cable-out", "box-con", "box-mon", "out-3", "hdmi"),
  ],
};

export function sampleShow(): ShowSource {
  return {
    id: 12,
    name: "JPM",
    updatedAt: "2026-04-12T15:00:00.000Z",
    graph,
    equipment,
  };
}
