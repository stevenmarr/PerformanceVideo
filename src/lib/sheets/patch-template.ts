/**
 * Patch lines are a template, not a fixed sentence.
 * The left half describes the source. The right half describes the destination.
 * A tag in angle brackets is filled from that end. An empty tag drops out.
 */

export type LineEnd = {
  label?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  deviceType?: string | null;
  port?: string | null;
  portNumber?: string | number | null;
  direction?: string | null;
  signal?: string | null;
  notes?: string | null;
  rack?: string | null;
};

export type LineContext = {
  source: LineEnd;
  destination: LineEnd;
  cable?: string | null;
  cableId?: string | null;
  location?: string | null;
};

export type PatchLineTemplate = {
  source: string;
  separator: string;
  destination: string;
};

export const DEFAULT_PATCH_TEMPLATE: PatchLineTemplate = {
  source: "<Manufacturer> <Model> <Direction> <Port Number> (<Signal>)",
  separator: " -> ",
  destination: "<Manufacturer> <Model> <Direction> <Port Number> (<Signal>)",
};

export const PATCH_TAGS: { tag: string; hint: string }[] = [
  { tag: "<Manufacturer>", hint: "Who built the box" },
  { tag: "<Model>", hint: "The model name" },
  { tag: "<Unit ID>", hint: "The unit ID typed on the box" },
  { tag: "<Label>", hint: "The same unit ID" },
  { tag: "<Name>", hint: "Unit ID when it is filled in, otherwise manufacturer and model" },
  { tag: "<Type>", hint: "Camera, switcher, router, and the rest" },
  { tag: "<Port>", hint: "The jack name printed on the box" },
  { tag: "<Port Number>", hint: "The number on that jack" },
  { tag: "<Direction>", hint: "Input or Output" },
  { tag: "<Direction Short>", hint: "In or Out" },
  { tag: "<Signal>", hint: "The signal on that jack, such as SDI or HDMI" },
  { tag: "<Cable>", hint: "Cable type and length" },
  { tag: "<Cable ID>", hint: "The cable's id on this drawing" },
  { tag: "<Location>", hint: "Location from the title block" },
  { tag: "<Rack>", hint: "A rack name. The drawing does not store one yet, so this stays blank" },
  { tag: "<Location/Rack>", hint: "Location, or the rack name when location is blank" },
  { tag: "<Notes>", hint: "The special note on that box" },
];

const KNOWN = new Set([
  "manufacturer",
  "model",
  "unit id",
  "label",
  "name",
  "type",
  "port",
  "port number",
  "direction",
  "direction short",
  "signal",
  "cable",
  "cable id",
  "location",
  "rack",
  "location/rack",
  "notes",
]);

const TAG_RE = /<([^<>]+)>/g;

function clean(value: string | number | null | undefined): string {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text || text === "undefined" || text === "null") return "";
  return text;
}

function directionWord(direction: string | null | undefined, short: boolean): string {
  const value = clean(direction).toLowerCase();
  const kind = value === "input" || value === "in" ? "input" : value === "output" || value === "out" ? "output" : "";
  if (!kind) return "";
  if (short) return kind === "input" ? "In" : "Out";
  return kind === "input" ? "Input" : "Output";
}

type Bag = {
  manufacturer: string;
  model: string;
  unitId: string;
  type: string;
  port: string;
  portNumber: string;
  direction: string;
  directionShort: string;
  signal: string;
  notes: string;
  cable: string;
  cableId: string;
  location: string;
  rack: string;
};

function bagOf(end: LineEnd, shared: { cable: string; cableId: string; location: string }): Bag {
  const manufacturer = clean(end.manufacturer);
  const maker = /^unbranded$/i.test(manufacturer) ? "" : manufacturer;
  const model = clean(end.model);
  const port = clean(end.port);
  const explicit = clean(end.portNumber);
  const fromPort = port.match(/(\d+)\s*$/)?.[1] ?? "";
  return {
    manufacturer: maker,
    model,
    unitId: clean(end.label),
    type: clean(end.deviceType),
    port,
    portNumber: explicit || fromPort,
    direction: directionWord(end.direction, false),
    directionShort: directionWord(end.direction, true),
    signal: clean(end.signal),
    notes: clean(end.notes),
    cable: shared.cable,
    cableId: shared.cableId,
    location: shared.location,
    rack: clean(end.rack),
  };
}

function lookup(bag: Bag, key: string): string {
  switch (key) {
    case "manufacturer":
      return bag.manufacturer;
    case "model":
      return bag.model;
    case "unit id":
    case "label":
      return bag.unitId;
    case "name":
      return bag.unitId || [bag.manufacturer, bag.model].filter(Boolean).join(" ");
    case "type":
      return bag.type;
    case "port":
      return bag.port;
    case "port number":
      return bag.portNumber;
    case "direction":
      return bag.direction;
    case "direction short":
      return bag.directionShort;
    case "signal":
      return bag.signal;
    case "cable":
      return bag.cable;
    case "cable id":
      return bag.cableId;
    case "location":
      return bag.location;
    case "rack":
      return bag.rack;
    case "location/rack":
      return bag.location || bag.rack;
    case "notes":
      return bag.notes;
    default:
      return "";
  }
}

function normalizeTag(body: string): { side: "source" | "destination" | null; key: string } {
  let text = body.trim().replace(/\s+/g, " ").toLowerCase();
  let side: "source" | "destination" | null = null;
  const prefix = /^(src|source|dst|dest|destination)\s+/.exec(text);
  if (prefix) {
    side = prefix[1].startsWith("d") ? "destination" : "source";
    text = text.slice(prefix[0].length).trim();
  }
  const aliases: Record<string, string> = {
    unitid: "unit id",
    portnumber: "port number",
    cableid: "cable id",
  };
  return { side, key: aliases[text] ?? text };
}

/** Drop empty wrappers, repeated spaces, and separators left behind by a blank tag. */
export function collapsePatchText(text: string): string {
  let out = text.replace(/\r?\n/g, " ");
  for (let pass = 0; pass < 8; pass += 1) {
    const next = out
      .replace(/\(\s*\)/g, "")
      .replace(/\[\s*\]/g, "")
      .replace(/\{\s*\}/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/^[ \t]*[-–—/|·,:]+[ \t]*/g, "")
      .replace(/[ \t]*[-–—/|·,:]+[ \t]*$/g, "")
      .replace(/(?:[ \t]*[-–—/|·,:][ \t]*){2,}/g, " ")
      .replace(/\s+([)\]}])/g, "$1")
      .replace(/([([{])\s+/g, "$1");
    if (next === out) break;
    out = next;
  }
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

function renderSide(
  template: string,
  side: "source" | "destination",
  sourceBag: Bag,
  destBag: Bag,
): { text: string; unknown: string[] } {
  const unknown: string[] = [];
  const replaced = template.replace(TAG_RE, (match, body: string) => {
    const parsed = normalizeTag(body);
    if (!KNOWN.has(parsed.key)) {
      unknown.push(match);
      return "";
    }
    const chosen =
      parsed.side === "destination" ? destBag : parsed.side === "source" ? sourceBag : side === "destination" ? destBag : sourceBag;
    return lookup(chosen, parsed.key);
  });
  return { text: collapsePatchText(replaced), unknown };
}

export function unknownPatchTags(template: PatchLineTemplate): string[] {
  const found = new Set<string>();
  for (const half of [template.source, template.destination]) {
    for (const match of half.matchAll(TAG_RE)) {
      const parsed = normalizeTag(match[1] ?? "");
      if (!KNOWN.has(parsed.key)) found.add(match[0]);
    }
  }
  return [...found];
}

export function renderPatchLine(template: PatchLineTemplate, context: LineContext): { text: string; unknown: string[] } {
  const shared = {
    cable: clean(context.cable),
    cableId: clean(context.cableId),
    location: clean(context.location),
  };
  const sourceBag = bagOf(context.source, shared);
  const destBag = bagOf(context.destination, shared);
  const left = renderSide(template.source ?? "", "source", sourceBag, destBag);
  const right = renderSide(template.destination ?? "", "destination", sourceBag, destBag);
  const unknown = [...new Set([...left.unknown, ...right.unknown])];
  const separator = template.separator ?? "";
  const text = left.text && right.text ? `${left.text}${separator}${right.text}` : left.text || right.text;
  return { text, unknown };
}

export function formatConnectionLine(
  source: LineEnd,
  destination: LineEnd,
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
): string {
  return renderPatchLine(template, { source, destination }).text;
}

export function sameTemplate(left: PatchLineTemplate, right: PatchLineTemplate): boolean {
  return left.source === right.source && left.separator === right.separator && left.destination === right.destination;
}

export function readPatchTemplate(raw: unknown): PatchLineTemplate | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<PatchLineTemplate>;
  if (typeof row.source !== "string" || typeof row.destination !== "string") return null;
  return {
    source: row.source.slice(0, 400),
    separator: String(row.separator ?? " -> ").slice(0, 40),
    destination: row.destination.slice(0, 400),
  };
}
