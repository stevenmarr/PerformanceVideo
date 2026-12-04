/** Patch sheet rows. The first column is the one-line cable the shop reads. */

import { formatCable } from "../patch-edit.ts";
import {
  DEFAULT_PATCH_TEMPLATE,
  renderPatchLine,
  type LineContext,
  type LineEnd,
  type PatchLineTemplate,
} from "./patch-template.ts";
import { cableCaution, jackName } from "./jacks.ts";

export type SheetPin = {
  id?: string | null;
  label?: string | null;
  direction?: string | null;
  signal?: string | null;
};

export type SheetDevice = {
  id: string;
  unitId?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  deviceType?: string | null;
  notes?: string | null;
  rack?: string | null;
  pins: SheetPin[];
};

export type SheetCable = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  signal?: string | null;
  cableType?: string | null;
  length?: string | null;
  throwdown?: string | null;
};

export const PATCH_HEADER = [
  "Connection",
  "Unit ID",
  "In / Out",
  "Signal",
  "Output jack",
  "Unit ID",
  "In / Out",
  "Signal",
  "Input jack",
  "Cable",
  "Cable ID",
  "Note",
] as const;

export const PATCH_COLUMNS = {
  connection: 0,
  sourceUnit: 1,
  sourceDirection: 2,
  sourceSignal: 3,
  sourceJack: 4,
  destUnit: 5,
  destDirection: 6,
  destSignal: 7,
  destJack: 8,
  cable: 9,
  cableId: 10,
  note: 11,
} as const;

export const CABLE_PULL_HEADER = ["Connection", "From", "Output jack", "To", "Input jack", "Cable", "Note"] as const;

function deviceOf(devices: SheetDevice[], id: string): SheetDevice | undefined {
  return devices.find((device) => device.id === id);
}

function pinOf(device: SheetDevice | undefined, pinId: string | null | undefined): SheetPin | undefined {
  if (!device || !pinId) return undefined;
  return device.pins.find((pin) => pin.id === pinId);
}

function portBits(device: SheetDevice | undefined, pin: SheetPin | undefined): { name: string; number: string; direction: string } {
  if (!pin) return { name: "", number: "", direction: "" };
  const name = jackName(pin);
  const direction = pin.direction === "output" ? "output" : pin.direction === "input" ? "input" : "";
  const trailing = name.match(/(\d+)\s*$/)?.[1] ?? "";
  let number = trailing;
  if (!number && direction && device) {
    const same = device.pins.filter((item) => item.direction === direction);
    const index = same.findIndex((item) => item === pin || (item.id && item.id === pin.id));
    if (index >= 0) number = String(index + 1);
  }
  return { name, number, direction };
}

function endOf(device: SheetDevice | undefined, pin: SheetPin | undefined, signal: string): LineEnd {
  const bits = portBits(device, pin);
  return {
    label: device?.unitId,
    manufacturer: device?.manufacturer,
    model: device?.model,
    deviceType: device?.deviceType,
    port: bits.name,
    portNumber: bits.number,
    direction: bits.direction,
    signal,
    notes: device?.notes,
    rack: device?.rack,
  };
}

export function cableContext(devices: SheetDevice[], cable: SheetCable, location = ""): LineContext {
  const source = deviceOf(devices, cable.source);
  const target = deviceOf(devices, cable.target);
  const from = pinOf(source, cable.sourceHandle);
  const to = pinOf(target, cable.targetHandle);
  const sourceSignal = from?.signal?.trim() || cable.signal?.trim() || "";
  const destinationSignal = to?.signal?.trim() || "";
  return {
    source: endOf(source, from, sourceSignal),
    destination: endOf(target, to, destinationSignal),
    cable: formatCable(cable.cableType ?? "", cable.length ?? "", cable.throwdown ?? ""),
    cableId: cable.id,
    location,
  };
}

export function connectionLine(
  devices: SheetDevice[],
  cable: SheetCable,
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): string {
  return renderPatchLine(template, cableContext(devices, cable, location)).text;
}

export function patchSheetRows(
  devices: SheetDevice[],
  cables: SheetCable[],
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): string[][] {
  const body = cables.map((cable) => {
    const source = deviceOf(devices, cable.source);
    const target = deviceOf(devices, cable.target);
    const from = pinOf(source, cable.sourceHandle);
    const to = pinOf(target, cable.targetHandle);
    return [
      connectionLine(devices, cable, template, location),
      source?.unitId ?? "",
      from ? (from.direction === "input" ? "In" : "Out") : "",
      from?.signal?.trim() || cable.signal?.trim() || "",
      jackName(from),
      target?.unitId ?? "",
      to ? (to.direction === "output" ? "Out" : "In") : "",
      to?.signal?.trim() || "",
      jackName(to),
      formatCable(cable.cableType ?? "", cable.length ?? "", cable.throwdown ?? ""),
      cable.id,
      cableCaution(from, to),
    ];
  });
  return [[...PATCH_HEADER], ...body];
}

export function cablePullRows(
  devices: SheetDevice[],
  cables: SheetCable[],
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): string[][] {
  const body = cables.map((cable) => {
    const source = deviceOf(devices, cable.source);
    const target = deviceOf(devices, cable.target);
    const from = pinOf(source, cable.sourceHandle);
    const to = pinOf(target, cable.targetHandle);
    return [
      connectionLine(devices, cable, template, location),
      source?.unitId || source?.model || cable.source,
      jackName(from),
      target?.unitId || target?.model || cable.target,
      jackName(to),
      formatCable(cable.cableType ?? "", cable.length ?? "", cable.throwdown ?? ""),
      cableCaution(from, to),
    ];
  });
  return [[...CABLE_PULL_HEADER], ...body];
}
