/** A saved show. Gear inside a system is not stored here; the system is one node. */

import { migratePorts, type NetworkPort } from "./network/schema.ts";
import { readPatchTemplate, type PatchLineTemplate } from "./sheets/patch-template.ts";

export type DrawingTitle = {
  event: string;
  location: string;
  date: string;
  drawnBy: string;
  version: string;
};

export type NetworkInterface = NetworkPort;

export type DrawingNode = {
  id: string;
  equipmentId: number;
  unitId: string;
  ip: string;
  specialNotes: string;
  x: number;
  y: number;
  interfaces?: NetworkInterface[];
  latencyMs?: number;
  latencyFrames?: number;
  latencyEstimate?: boolean;
  format?: string;
};

export type DrawingEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
  length: string;
  notes: string;
  cableType?: string;
  throwdown?: string;
  signalFormat?: string;
  label?: string;
};

export type DrawingGroup = {
  id: string;
  name: string;
  nodeIds: string[];
};

export type CableStyle = "curve" | "square";

export type DrawingFile = {
  title: DrawingTitle;
  nodes: DrawingNode[];
  edges: DrawingEdge[];
  groups: DrawingGroup[];
  cableStyle: CableStyle;
  /** Set when this show uses its own patch line. Absent means the account default. */
  patchLine?: PatchLineTemplate | null;
};

export const EMPTY_TITLE: DrawingTitle = {
  event: "",
  location: "",
  date: "",
  drawnBy: "",
  version: "",
};

export function emptyDrawing(): DrawingFile {
  return { title: { ...EMPTY_TITLE }, nodes: [], edges: [], groups: [], cableStyle: "curve" };
}

export function asDrawingFile(raw: unknown): DrawingFile {
  const file = (raw && typeof raw === "object" ? raw : {}) as Partial<DrawingFile>;
  const title = (file.title ?? {}) as Partial<DrawingTitle>;
  return {
    title: {
      event: String(title.event ?? ""),
      location: String(title.location ?? ""),
      date: String(title.date ?? ""),
      drawnBy: String(title.drawnBy ?? ""),
      version: String(title.version ?? ""),
    },
    nodes: Array.isArray(file.nodes)
      ? file.nodes.map((node) => ({
          ...node,
          interfaces: migratePorts(node.interfaces),
        }))
      : [],
    edges: Array.isArray(file.edges)
      ? file.edges.map((edge) => ({
          ...edge,
          signalFormat: String(edge.signalFormat ?? ""),
          label: String(edge.label ?? ""),
        }))
      : [],
    groups: Array.isArray(file.groups) ? file.groups : [],
    cableStyle: file.cableStyle === "square" ? "square" : "curve",
    patchLine: readPatchTemplate((file as { patchLine?: unknown }).patchLine),
  };
}
