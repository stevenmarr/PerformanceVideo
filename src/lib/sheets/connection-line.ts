/**
 * One patch-sheet line:
 * Analog Way Aquilon RS6 Out 1 (12G-SDI) -> Blackmagic Design ATEM 2 M/E Constellation 4K SDI In 4 (12G-SDI)
 *
 * The device name is a Unit ID the user typed (Camera 2, FOH). The automatic
 * stamp the drawing fills in (CAM-1, SWI-2) is not a label, so the line uses
 * manufacturer plus model instead. That is the name a shop reads on the gear.
 */

export type LineEnd = {
  label?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  deviceType?: string | null;
  port?: string | null;
  signal?: string | null;
};

function clean(value: string | null | undefined): string {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text || text === "undefined" || text === "null") return "";
  return text;
}

/** The prefix `place` stamps onto a new box, such as CAM for Camera. */
export function automaticUnitPrefix(deviceType: string | null | undefined): string {
  return clean(deviceType).slice(0, 3).toUpperCase();
}

/** True for the automatic unit id (CAM-1), not for a name the user typed. */
export function isAutomaticUnitId(unitId: string | null | undefined, deviceType?: string | null): boolean {
  const text = clean(unitId);
  const match = text.match(/^([A-Z0-9]{1,4})-(\d+)$/);
  if (!match) return false;
  const prefix = automaticUnitPrefix(deviceType);
  if (!prefix) return /^[A-Z]{2,4}-\d+$/.test(text);
  return match[1] === prefix;
}

function productName(manufacturer: string | null | undefined, model: string | null | undefined): string {
  const maker = clean(manufacturer);
  const modelName = clean(model);
  const shown = /^unbranded$/i.test(maker) ? "" : maker;
  return [shown, modelName].filter(Boolean).join(" ");
}

/** Unit ID when the user named the box. Otherwise manufacturer plus model. */
export function patchDeviceName(device: LineEnd): string {
  const label = clean(device.label);
  const product = productName(device.manufacturer, device.model);
  if (label && !isAutomaticUnitId(label, device.deviceType)) return label;
  if (product) return product;
  return label;
}

function formatEnd(end: LineEnd): string {
  const name = patchDeviceName(end);
  const port = clean(end.port);
  const signal = clean(end.signal);
  const head = [name, port].filter(Boolean).join(" ");
  if (!signal) return head;
  if (!head) return `(${signal})`;
  return `${head} (${signal})`;
}

/** One cable, both ends. Each end keeps its own signal. Empty fields are left out. */
export function formatConnectionLine(source: LineEnd, destination: LineEnd): string {
  const left = formatEnd(source);
  const right = formatEnd(destination);
  if (!left && !right) return "";
  if (!left) return `-> ${right}`;
  if (!right) return `${left} ->`;
  return `${left} -> ${right}`;
}
