/**
 * One show, built from the saved drawing and the equipment library.
 * Control Center reads this. Nothing here is stored separately.
 */

import type { DrawingFile, DrawingNode } from "../drawing.ts";
import { migratePorts, type NetworkPort } from "../network/schema.ts";
import { formatCable } from "../patch-edit.ts";
import { DEFAULT_PATCH_TEMPLATE, renderPatchLine, type PatchLineTemplate } from "../sheets/patch-template.ts";
import { jackName } from "../sheets/jacks.ts";

export const SHOW_SCHEMA = "pvllc.show/1.0.0";

const MATRIX = /router|switcher|matrix|crosspoint/i;

export type GearPin = {
  id: string;
  label: string;
  direction: "input" | "output";
  signal: string;
};

export type GearRecord = {
  id: number;
  manufacturer: string;
  model: string;
  deviceType: string;
  kind: string;
  pins: GearPin[];
  network: NetworkPort[];
};

export type ShowSource = {
  id: number;
  name: string;
  updatedAt: string;
  graph: DrawingFile;
  equipment: GearRecord[];
  /** Account default. A show's own patchLine wins. */
  accountTemplate?: PatchLineTemplate | null;
};

export type DesignSummary = {
  id: number;
  name: string;
  updatedAt: string;
  event: string;
  location: string;
  date: string;
  deviceCount: number;
  connectionCount: number;
};

export type ApiControl = {
  name: string;
  ip: string;
  vlan: number | null;
  protocol: string;
  port: number | null;
};

export type ApiPort = {
  id: string;
  name: string;
  number: number;
  direction: "input" | "output";
  signal: string;
};

export type ApiDevice = {
  id: string;
  equipmentId: number | null;
  label: string;
  name: string;
  manufacturer: string;
  model: string;
  type: string;
  ip: string;
  ports: ApiPort[];
  control: ApiControl[];
};

export type ApiEnd = {
  deviceId: string;
  device: string;
  portId: string;
  port: string;
  portNumber: number | null;
  signal: string;
};

export type ApiConnection = {
  id: string;
  line: string;
  source: ApiEnd;
  destination: ApiEnd;
};

export type ApiPatch = {
  deviceId: string;
  device: string;
  port: string;
  signal: string;
};

export type ApiMatrix = {
  deviceId: string;
  name: string;
  type: string;
  inputs: Array<{ name: string; number: number; signal: string; patchedFrom: ApiPatch | null }>;
  outputs: Array<{ name: string; number: number; signal: string; feeds: ApiPatch | null }>;
};

export type ShowDocument = {
  schema: typeof SHOW_SCHEMA;
  design: {
    id: number;
    name: string;
    updatedAt: string;
    event: string;
    location: string;
    date: string;
    drawnBy: string;
    version: string;
  };
  devices: ApiDevice[];
  connections: ApiConnection[];
  crosspoints: ApiMatrix[];
};

export function isMatrixDevice(type: string, kind: string): boolean {
  return MATRIX.test(type) || MATRIX.test(kind);
}

export function summarizeDesign(row: {
  id: number;
  name: string;
  updatedAt: string;
  graph: DrawingFile;
}): DesignSummary {
  return {
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt,
    event: row.graph.title.event,
    location: row.graph.title.location,
    date: row.graph.title.date,
    deviceCount: row.graph.nodes.length,
    connectionCount: row.graph.edges.length,
  };
}

function clean(value: string | null | undefined): string {
  const text = String(value ?? "").trim();
  if (!text || text === "undefined" || text === "null") return "";
  return text;
}

function portNumber(name: string, index: number): number {
  const match = name.match(/(\d+)\s*$/);
  if (match) return Number(match[1]);
  return index;
}

function numberedPorts(pins: GearPin[]): ApiPort[] {
  const seen = { input: 0, output: 0 };
  return pins.map((pin) => {
    const direction = pin.direction === "output" ? "output" : "input";
    seen[direction] += 1;
    const name = jackName(pin);
    return {
      id: pin.id,
      name,
      number: portNumber(name, seen[direction]),
      direction,
      signal: clean(pin.signal),
    };
  });
}

function controlOf(node: DrawingNode, gear: GearRecord | undefined): ApiControl[] {
  const saved = node.interfaces ?? [];
  const nics = migratePorts(saved.length ? saved : (gear?.network ?? []));
  const rows = nics.map((nic) => ({
    name: clean(nic.name),
    ip: clean(nic.address),
    vlan: nic.vlan,
    protocol: clean(nic.controlProtocol),
    port: nic.controlPort,
    role: nic.role,
  }));
  const boxIp = clean(node.ip);
  if (boxIp && !rows.some((row) => row.ip === boxIp)) {
    const host =
      rows.find((row) => !row.ip && (row.role === "control" || row.role === "management")) ??
      rows.find((row) => !row.ip);
    if (host) host.ip = boxIp;
    else rows.push({ name: "IP", ip: boxIp, vlan: null, protocol: "", port: null, role: "management" });
  }
  return rows
    .filter((row) => row.ip || row.protocol || row.vlan != null || row.port != null)
    .map((row) => ({
      name: row.name,
      ip: row.ip,
      vlan: row.vlan,
      protocol: row.protocol,
      port: row.port,
    }));
}

function automaticUnit(unitId: string, deviceType: string): boolean {
  const text = unitId.trim();
  const match = /^([A-Z0-9]{1,4})-(\d+)$/.exec(text);
  if (!match) return false;
  const prefix = deviceType.trim().slice(0, 3).toUpperCase();
  if (!prefix) return /^[A-Z]{2,4}-\d+$/.test(text);
  return match[1] === prefix;
}

function deviceName(node: DrawingNode, gear: GearRecord | undefined): string {
  const label = clean(node.unitId);
  const maker = clean(gear?.manufacturer);
  const shown = /^unbranded$/i.test(maker) ? "" : maker;
  const product = [shown, clean(gear?.model)].filter(Boolean).join(" ");
  if (label && !automaticUnit(label, gear?.deviceType ?? "")) return label;
  return product || label;
}

export function buildShow(source: ShowSource, templateOverride?: PatchLineTemplate | null): ShowDocument {
  const gearById = new Map(source.equipment.map((item) => [item.id, item]));
  const devices: ApiDevice[] = source.graph.nodes.map((node) => {
    const gear = gearById.get(node.equipmentId);
    return {
      id: node.id,
      equipmentId: gear ? gear.id : null,
      label: clean(node.unitId),
      name: deviceName(node, gear) || clean(node.unitId) || "Unknown device",
      manufacturer: clean(gear?.manufacturer),
      model: clean(gear?.model),
      type: clean(gear?.deviceType),
      ip: clean(node.ip),
      ports: numberedPorts(gear?.pins ?? []),
      control: controlOf(node, gear),
    };
  });
  const byNode = new Map(source.graph.nodes.map((node) => [node.id, node]));

  function endOf(nodeId: string, handle: string, signalOverride: string): ApiEnd {
    const node = byNode.get(nodeId);
    const gear = node ? gearById.get(node.equipmentId) : undefined;
    const pin = gear?.pins.find((item) => item.id === handle);
    const ports = numberedPorts(gear?.pins ?? []);
    const listed = ports.find((item) => item.id === handle);
    const signal = clean(pin?.signal) || clean(signalOverride);
    return {
      deviceId: nodeId,
      device: node ? deviceName(node, gear) : "",
      portId: handle,
      port: pin ? jackName(pin) : clean(handle),
      portNumber: listed?.number ?? null,
      signal,
    };
  }

  const template = templateOverride ?? source.graph.patchLine ?? source.accountTemplate ?? DEFAULT_PATCH_TEMPLATE;
  const connections: ApiConnection[] = source.graph.edges.map((edge) => {
    const sourceEnd = endOf(edge.source, edge.sourceHandle, "");
    const destination = endOf(edge.target, edge.targetHandle, "");
    const sourceNode = byNode.get(edge.source);
    const destNode = byNode.get(edge.target);
    const sourceGear = sourceNode ? gearById.get(sourceNode.equipmentId) : undefined;
    const destGear = destNode ? gearById.get(destNode.equipmentId) : undefined;
    const sourcePin = sourceGear?.pins.find((pin) => pin.id === edge.sourceHandle);
    const destPin = destGear?.pins.find((pin) => pin.id === edge.targetHandle);
    const line = renderPatchLine(template, {
      source: {
        label: sourceNode?.unitId,
        manufacturer: sourceGear?.manufacturer,
        model: sourceGear?.model,
        deviceType: sourceGear?.deviceType,
        port: sourceEnd.port,
        portNumber: sourceEnd.portNumber,
        direction: sourcePin?.direction,
        signal: sourceEnd.signal,
        notes: sourceNode?.specialNotes,
      },
      destination: {
        label: destNode?.unitId,
        manufacturer: destGear?.manufacturer,
        model: destGear?.model,
        deviceType: destGear?.deviceType,
        port: destination.port,
        portNumber: destination.portNumber,
        direction: destPin?.direction,
        signal: destination.signal,
        notes: destNode?.specialNotes,
      },
      cable: formatCable(edge.cableType ?? "", edge.length ?? "", edge.throwdown ?? ""),
      cableId: edge.id,
      location: source.graph.title.location,
    }).text;
    return { id: edge.id, line, source: sourceEnd, destination };
  });

  const crosspoints: ApiMatrix[] = devices
    .filter((device) => {
      const gear = device.equipmentId == null ? undefined : gearById.get(device.equipmentId);
      return isMatrixDevice(device.type, gear?.kind ?? "");
    })
    .map((device) => ({
      deviceId: device.id,
      name: device.name,
      type: device.type,
      inputs: device.ports
        .filter((port) => port.direction === "input")
        .map((port) => {
          const hit = connections.find(
            (cable) => cable.destination.deviceId === device.id && cable.destination.portId === port.id,
          );
          return {
            name: port.name,
            number: port.number,
            signal: port.signal,
            patchedFrom: hit
              ? { deviceId: hit.source.deviceId, device: hit.source.device, port: hit.source.port, signal: hit.source.signal }
              : null,
          };
        }),
      outputs: device.ports
        .filter((port) => port.direction === "output")
        .map((port) => {
          const hit = connections.find((cable) => cable.source.deviceId === device.id && cable.source.portId === port.id);
          return {
            name: port.name,
            number: port.number,
            signal: port.signal,
            feeds: hit
              ? {
                  deviceId: hit.destination.deviceId,
                  device: hit.destination.device,
                  port: hit.destination.port,
                  signal: hit.destination.signal,
                }
              : null,
          };
        }),
    }));

  return {
    schema: SHOW_SCHEMA,
    design: {
      id: source.id,
      name: source.name,
      updatedAt: source.updatedAt,
      event: source.graph.title.event,
      location: source.graph.title.location,
      date: source.graph.title.date,
      drawnBy: source.graph.title.drawnBy,
      version: source.graph.title.version,
    },
    devices,
    connections,
    crosspoints,
  };
}

export function patchLines(document: ShowDocument): string {
  const lines = document.connections.map((connection) => connection.line).filter(Boolean);
  return lines.length ? `${lines.join("\n")}\n` : "";
}
