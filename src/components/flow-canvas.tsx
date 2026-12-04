/**
 * Saved show drawing. A lower SDI rate can land on a faster SDI connection.
 * Each connection takes one cable. Selection matches a desktop file manager:
 * drag empty canvas to replace, Shift adds, Ctrl or Command toggles.
 * Drag a selected box to move the whole selection.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Background,
  ConnectionLineType,
  Controls,
  MiniMap,
  ReactFlow,
  ViewportPortal,
  addEdge,
  useEdgesState,
  useNodesState,
  useStore,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { Catalog, EquipmentRow, Pin } from "@/lib/catalog.functions";
import { saveSystem, updateSystemGraph } from "@/lib/drawing.functions";
import type { CableStyle, DrawingFile, DrawingGroup, DrawingTitle, NetworkInterface } from "@/lib/drawing";
import { NetworkBoard } from "@/components/network-board";
import { SignalBoard } from "@/components/signal-board";
import { deviceTiming } from "@/lib/signal/propagate";
import { GearNodeCard, gearNodeSize, jackOffset } from "@/components/gear-node";
import { DevicePalette } from "@/components/device-palette";
import { LibraryPicker } from "@/components/library-picker";
import { SystemBuilder, type BuilderSave } from "@/components/system-builder";
import { Button, EmptyState, HelpPane } from "@/components/ui/kit";
import { InstanceDock } from "@/components/instance-dock";
import { JackConnectionLine, OrthogonalCable, RouteBoxContext, RouteContext } from "@/components/orthogonal-edge";
import { instanceDockSide } from "@/lib/layout/instance-dock";
import { groupFrameBox, GROUP_LABEL_INSET } from "@/lib/layout/group-label";
import { placeClearOf, type ScreenRect } from "@/lib/layout/place-clear";
import { offsetFrom, resolvePlacePosition, type LastPlaced } from "@/lib/layout/placement";
import {
  SYSTEMS_CUSTOM,
  equipmentOfType,
  equipmentTypeNames,
  syncSystemInstances,
  systemUpdateHint,
} from "@/lib/system-sync";
import { cableCaution, jackCaution, jackName } from "@/lib/sheets/jacks";
import {
  PATCH_COLUMNS,
  cableContext,
  cablePullRows,
  connectionLine,
  patchSheetRows,
  type SheetCable,
  type SheetDevice,
} from "@/lib/sheets/patch-sheet";
import { DEFAULT_PATCH_TEMPLATE, type PatchLineTemplate } from "@/lib/sheets/patch-template";
import { getPatchTemplate, savePatchTemplate } from "@/lib/sheets/template.functions";
import { collapseWarnings, warningLine, rowsWithNote } from "@/lib/sheets/warnings";
import { PatchTemplateEditor, type PatchSample } from "@/components/patch-template-editor";
import { ShopPrint } from "@/components/shop-print";
import { routeEdges } from "@/lib/routing/orthogonal";
import { adoptCatalogDevice } from "@/lib/catalog/lookup.functions";
import { addEquipment, addManufacturer, updateEquipment } from "@/lib/catalog.functions";
import { assistStatus, draftDevice } from "@/lib/assist/fill.functions";
import { matchPhrase, parseShowPhrase } from "@/lib/assist/phrase";
import type { DeviceProposal } from "@/lib/assist/proposal";
import { pushHistory, redoHistory, undoHistory, type HistoryEntry } from "@/lib/edit-history";
import { HELP } from "@/lib/help/copy";
import { notesForDraft } from "@/lib/library/custom-system";
import type { SystemDraft } from "@/lib/library/custom-system";
import { gearOrigin } from "@/lib/library/picker";
import { freshInterfaces } from "@/lib/network/modules";
import { isNetworkSignal } from "@/lib/network/schema";
import { checkDesign } from "@/lib/rules/check";
import { applyPatchCsv, assignCable, CABLE_LENGTHS, formatCable, reassignCable, THROWDOWNS, type PatchBox, type PatchCable, type PatchField } from "@/lib/patch-edit";
import { connectionsToCsv, parsePatchDocument, patchDocument, validatePatch, type PatchConnection, type PatchPort } from "@/lib/patch/document";

type EquipmentNodeData = {
  equipmentId: number;
  unitId: string;
  ip: string;
  specialNotes: string;
  deviceType: string;
  manufacturer: string;
  model: string;
  kind: string;
  color: string;
  pins: Pin[];
  signalColors: Record<string, string>;
  interfaces?: NetworkInterface[];
  latencyMs?: number;
  latencyFrames?: number;
  latencyEstimate?: boolean;
  format?: string;
  custom?: boolean;
};

type EquipmentNode = Node<EquipmentNodeData, "equipment">;
type CableData = {
  length: string;
  notes: string;
  signal: string;
  cableType: string;
  throwdown: string;
  signalFormat?: string;
  label?: string;
};
type CableEdge = Edge<CableData>;
type ShowGroup = DrawingGroup;

type CanvasMenu =
  | { kind: "pane"; x: number; y: number; flowX: number; flowY: number; origin: string }
  | { kind: "node"; x: number; y: number; nodeId: string }
  | { kind: "edge"; x: number; y: number; edgeId: string };

type PortChoice = {
  key: string;
  nodeId: string;
  pinId: string;
  unitId: string;
  label: string;
  direction: "input" | "output";
  signal: string;
  internal: boolean;
  expose: boolean;
};

type DrawingListItem = { id: number; name: string; templateKey: string };

type MarqueeMode = "replace" | "add" | "toggle";

type MarqueeGesture = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  startX: number;
  startY: number;
  mode: MarqueeMode;
  snapshot: Set<string>;
  moved: boolean;
  latest: Set<string>;
};

const SDI_LEVEL: Record<string, number> = {
  "3G-SDI": 3,
  "12G-SDI": 12,
};

function signalsFit(source: string, target: string): "same" | "sdi" | "no" {
  if (source === target) return "same";
  const from = SDI_LEVEL[source];
  const to = SDI_LEVEL[target];
  if (from && to && from < to) return "sdi";
  return "no";
}

function EquipmentNodeView({ data, selected }: NodeProps<EquipmentNode>) {
  return (
    <GearNodeCard
      wired
      selected={Boolean(selected)}
      deviceType={data.deviceType}
      manufacturer={data.manufacturer}
      model={data.model}
      unitId={data.unitId}
      ip={data.ip}
      specialNotes={data.specialNotes}
      color={data.color}
      pins={data.pins}
      signalColors={data.signalColors}
      custom={Boolean(data.custom)}
    />
  );
}

const nodeTypes = { equipment: EquipmentNodeView };

function pinOf(nodes: EquipmentNode[], nodeId: string | null | undefined, handleId: string | null | undefined) {
  if (!nodeId || !handleId) return null;
  const node = nodes.find((item) => item.id === nodeId);
  return node?.data.pins.find((pin) => pin.id === handleId) ?? null;
}

function rejectReason(
  nodes: EquipmentNode[],
  edges: CableEdge[],
  connection: { source?: string | null; target?: string | null; sourceHandle?: string | null; targetHandle?: string | null },
): string | null {
  if (!connection.source || !connection.target || connection.source === connection.target) {
    return "A box cannot cable to itself.";
  }
  const sourcePin = pinOf(nodes, connection.source, connection.sourceHandle);
  const targetPin = pinOf(nodes, connection.target, connection.targetHandle);
  if (!sourcePin || !targetPin) return "Pick a connection on each box.";
  if (sourcePin.direction !== "output" || targetPin.direction !== "input") {
    return "Drag from an output to an input.";
  }
  const fit = signalsFit(sourcePin.signal, targetPin.signal);
  if (fit === "no") {
    const from = SDI_LEVEL[sourcePin.signal];
    const to = SDI_LEVEL[targetPin.signal];
    if (from && to && from > to) {
      return `${sourcePin.signal} will not lock on a ${targetPin.signal} connection.`;
    }
    return `${sourcePin.signal} cannot connect to ${targetPin.signal}.`;
  }
  const takenOut = edges.some(
    (edge) => edge.source === connection.source && edge.sourceHandle === connection.sourceHandle,
  );
  const takenIn = edges.some(
    (edge) => edge.target === connection.target && edge.targetHandle === connection.targetHandle,
  );
  if (takenOut || takenIn) return "That connection already has a cable. Fan-out needs a distribution box.";
  return null;
}

function signalMap(catalog: Catalog) {
  const map: Record<string, string> = {};
  for (const signal of catalog.connectionTypes) map[signal.name] = signal.color;
  return map;
}

const edgeTypes = { ortho: OrthogonalCable };

function edgeType(style: CableStyle) {
  return style === "square" ? "ortho" : "default";
}

function hydrate(file: DrawingFile, catalog: Catalog) {
  const colors = signalMap(catalog);
  const gear = new Map(catalog.equipment.map((item) => [item.id, item]));
  const nodes: EquipmentNode[] = [];
  let missing = 0;
  for (const item of file.nodes) {
    const row = gear.get(item.equipmentId);
    if (!row) {
      missing += 1;
      continue;
    }
    nodes.push({
      id: item.id,
      type: "equipment",
      position: { x: item.x, y: item.y },
      data: {
        equipmentId: row.id,
        unitId: item.unitId,
        ip: item.ip ?? "",
        specialNotes: item.specialNotes ?? "",
        deviceType: row.deviceType,
        manufacturer: row.manufacturer,
        model: row.model,
        kind: row.kind,
        color: catalog.deviceTypes.find((type) => type.id === row.deviceTypeId)?.color ?? "#3f3a34",
        pins: row.pins,
        signalColors: colors,
        interfaces: item.interfaces?.length
          ? item.interfaces
          : freshInterfaces(row.model, row.pins, item.unitId || row.model, row.network),
        custom: row.origin === "custom" || row.kind === "system",
        latencyMs: item.latencyMs,
        latencyFrames: item.latencyFrames,
        latencyEstimate: item.latencyEstimate,
        format: item.format ?? "",
      },
    });
  }
  const ids = new Set(nodes.map((node) => node.id));
  const edges: CableEdge[] = [];
  for (const edge of file.edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    const signal = pinOf(nodes, edge.source, edge.sourceHandle)?.signal ?? "";
    edges.push({
      id: edge.id,
      type: edgeType(file.cableStyle),
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      data: {
        length: edge.length ?? "",
        notes: edge.notes ?? "",
        signal,
        cableType: edge.cableType ?? "",
        throwdown: edge.throwdown ?? "",
        signalFormat: edge.signalFormat ?? "",
        label: edge.label ?? "",
      },
      label: formatCable(edge.cableType ?? "", edge.length ?? "", edge.throwdown ?? "") || undefined,
      labelStyle: { fill: "#f3efe6", fontSize: 11 },
      labelBgStyle: { fill: "#1c1a17" },
      style: { stroke: colors[signal] ?? "#e7e5e4", strokeWidth: 2 },
    });
  }
  const groups = file.groups
    .map((group) => ({ ...group, nodeIds: group.nodeIds.filter((id) => ids.has(id)) }))
    .filter((group) => group.nodeIds.length > 0);
  return { nodes, edges, groups, missing };
}

function toFile(
  nodes: EquipmentNode[],
  edges: CableEdge[],
  groups: ShowGroup[],
  title: DrawingTitle,
  cableStyle: CableStyle,
  patchLine: PatchLineTemplate | null,
): DrawingFile {
  return {
    title,
    cableStyle,
    ...(patchLine ? { patchLine } : {}),
    nodes: nodes.map((node) => ({
      id: node.id,
      equipmentId: node.data.equipmentId,
      unitId: node.data.unitId,
      ip: node.data.ip,
      specialNotes: node.data.specialNotes,
      x: node.position.x,
      y: node.position.y,
      interfaces: node.data.interfaces ?? [],
      latencyMs: node.data.latencyMs,
      latencyFrames: node.data.latencyFrames,
      latencyEstimate: node.data.latencyEstimate,
      format: node.data.format ?? "",
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? "",
      targetHandle: edge.targetHandle ?? "",
      length: edge.data?.length ?? "",
      notes: edge.data?.notes ?? "",
      cableType: edge.data?.cableType ?? "",
      throwdown: edge.data?.throwdown ?? "",
      signalFormat: edge.data?.signalFormat ?? "",
      label: edge.data?.label ?? "",
    })),
    groups,
  };
}

function nodeExtras(node: EquipmentNode) {
  return { ip: node.data.ip, notes: node.data.specialNotes, unit: node.data.unitId };
}

function nodeBox(node: EquipmentNode) {
  const measuredWidth = node.measured?.width;
  const measuredHeight = node.measured?.height;
  const sized = gearNodeSize(node.data.pins, nodeExtras(node));
  return {
    width: measuredWidth && measuredWidth > 0 ? measuredWidth : sized.width,
    height: measuredHeight && measuredHeight > 0 ? measuredHeight : sized.height,
  };
}

type JackPoint = { key: string; x: number; y: number };

function sameJacks(a: JackPoint[], b: JackPoint[]): boolean {
  return a.length === b.length && a.every((item, index) => item.key === b[index]?.key && item.x === b[index]?.x && item.y === b[index]?.y);
}

function JackProbe({ onChange }: { onChange: (jacks: JackPoint[]) => void }) {
  const jacks = useStore((state) => {
    const found: JackPoint[] = [];
    for (const node of state.nodeLookup.values()) {
      const bounds = node.internals.handleBounds;
      const handles = [...(bounds?.source ?? []), ...(bounds?.target ?? [])];
      for (const handle of handles) {
        if (!handle.id) continue;
        const originX = node.internals.positionAbsolute.x + handle.x;
        const originY = node.internals.positionAbsolute.y + handle.y;
        const atRight = handle.position === "right";
        const atLeft = handle.position === "left";
        found.push({
          key: `${node.id}:${handle.id}`,
          x: atRight ? originX + handle.width : atLeft ? originX : originX + handle.width / 2,
          y: originY + handle.height / 2,
        });
      }
    }
    found.sort((a, b) => a.key.localeCompare(b.key));
    return found;
  }, sameJacks);
  useEffect(() => {
    onChange(jacks);
  }, [jacks, onChange]);
  return null;
}

function fallbackJack(node: EquipmentNode, pinId: string): { x: number; y: number } | null {
  const offset = jackOffset(node.data.pins, pinId, nodeExtras(node));
  if (!offset) return null;
  return { x: node.position.x + offset.x, y: node.position.y + offset.y };
}

function downloadText(filename: string, body: string, type: string) {
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(filename: string, rows: string[][]) {
  const body = rows
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function slugName(name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug || "drawing";
}

export function FlowCanvas({
  catalog,
  drawing,
  drawings,
  onOpen,
  onSave,
  onCreate,
  onDelete,
  onLibraryChange,
  readOnly = false,
}: {
  catalog: Catalog;
  drawing: { id: number | null; name: string; graph: DrawingFile };
  drawings: DrawingListItem[];
  onOpen: (id: number) => void;
  onSave: (payload: { id: number | null; name: string; graph: DrawingFile }) => Promise<{ id: number | null; error: string | null }>;
  onCreate: () => void;
  onDelete: (id: number) => Promise<void>;
  onLibraryChange: () => Promise<Catalog | void>;
  readOnly?: boolean;
}) {
  const seeded = hydrate(drawing.graph, catalog);
  const [nodes, setNodes, onNodesChange] = useNodesState<EquipmentNode>(seeded.nodes);
  const checkpointRef = useRef<(label: string) => void>(() => undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  const [historyNote, setHistoryNote] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [builder, setBuilder] = useState<SystemDraft | null>(null);
  const [builderPlaced, setBuilderPlaced] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const pastRef = useRef<HistoryEntry<{ nodes: EquipmentNode[]; edges: CableEdge[] }>[]>([]);
  const futureRef = useRef<HistoryEntry<{ nodes: EquipmentNode[]; edges: CableEdge[] }>[]>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CableEdge>(seeded.edges);
  const [hint, setHint] = useState(
    seeded.missing
      ? "Some boxes on this drawing are no longer in the library."
      : drawing.graph.nodes.length
        ? `${drawing.name} is open. Signal runs left to right.`
        : "Place gear left to right, then drag an output to an input it can lock.",
  );
  const [drawingId, setDrawingId] = useState(drawing.id);
  const [name, setName] = useState(drawing.name);
  const [title, setTitle] = useState<DrawingTitle>(drawing.graph.title);
  const [cableStyle, setCableStyle] = useState<CableStyle>(drawing.graph.cableStyle);
  const [showTemplate, setShowTemplate] = useState<PatchLineTemplate | null>(drawing.graph.patchLine ?? null);
  const [accountTemplate, setAccountTemplate] = useState<PatchLineTemplate>(DEFAULT_PATCH_TEMPLATE);
  const [measuredJacks, setMeasuredJacks] = useState<JackPoint[]>([]);
  const onMeasuredJacks = useCallback((jacks: JackPoint[]) => setMeasuredJacks(jacks), []);
  const boxes = useMemo(
    () =>
      nodes.map((node) => {
        const size = nodeBox(node);
        return { id: node.id, x: node.position.x, y: node.position.y, w: size.width, h: size.height };
      }),
    [nodes],
  );
  const routes = useMemo(() => {
    if (cableStyle !== "square") return new Map<string, { x: number; y: number }[]>();
    const jackAt = new Map(measuredJacks.map((jack) => [jack.key, jack]));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return routeEdges(
      boxes,
      edges.flatMap((edge) => {
        const source = byId.get(edge.source);
        const target = byId.get(edge.target);
        if (!source || !target || !edge.sourceHandle || !edge.targetHandle) return [];
        const from = jackAt.get(`${edge.source}:${edge.sourceHandle}`) ?? fallbackJack(source, edge.sourceHandle);
        const to = jackAt.get(`${edge.target}:${edge.targetHandle}`) ?? fallbackJack(target, edge.targetHandle);
        if (!from || !to) return [];
        return [{
          edgeId: edge.id,
          sourceId: edge.source,
          targetId: edge.target,
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
        }];
      }),
    );
  }, [boxes, cableStyle, edges, measuredJacks, nodes]);
  const [sheet, setSheet] = useState<"draw" | "patch" | "pull">("draw");
  const [patchFocus, setPatchFocus] = useState<{ label: string; nodeIds: string[] } | null>(null);
  const [patchPop, setPatchPop] = useState<{ x: number; y: number; label: string; nodeIds: string[]; canRemove: boolean } | null>(null);
  const [inside, setInside] = useState<{ equipmentId: number; label: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mapSlot, setMapSlot] = useState<HTMLDivElement | null>(null);
  const attrAnchor = useRef<HTMLSpanElement>(null);

  const signalColors = useMemo(() => signalMap(catalog), [catalog]);
  const [commandSlot, setCommandSlot] = useState<HTMLElement | null>(null);
  const [gearBar, setGearBar] = useState(false);

  useEffect(() => {
    setCommandSlot(document.getElementById("shell-commands"));
    setGearBar(window.localStorage.getItem("pv-gear-bar") === "show");
  }, []);

  useEffect(() => {
    const place = () => {
      const anchor = attrAnchor.current;
      const attr = document.querySelector<HTMLElement>(".react-flow__attribution");
      if (!anchor || !attr) return;
      const box = anchor.getBoundingClientRect();
      const left = `${box.left}px`;
      const top = `${box.top}px`;
      if (attr.style.position === "fixed" && attr.style.left === left && attr.style.top === top) return;
      attr.style.position = "fixed";
      attr.style.left = left;
      attr.style.top = top;
      attr.style.right = "auto";
      attr.style.bottom = "auto";
      attr.style.margin = "0";
      attr.style.zIndex = "30";
      attr.style.transform = "none";
    };
    place();
    const observer = new ResizeObserver(place);
    const footer = attrAnchor.current?.parentElement;
    if (footer) observer.observe(footer);
    window.addEventListener("resize", place);
    const later = window.setTimeout(place, 400);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.clearTimeout(later);
    };
  }, []);

  function toggleGearBar() {
    setGearBar((current) => {
      const next = !current;
      window.localStorage.setItem("pv-gear-bar", next ? "show" : "hide");
      return next;
    });
  }

  useEffect(() => {
    void getPatchTemplate()
      .then((result) => setAccountTemplate(result.template))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void assistStatus()
      .then((status) => setAssistOn(status.enabled))
      .catch(() => setAssistOn(false));
  }, []);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [signalOpen, setSignalOpen] = useState(false);
  const [activeEdges, setActiveEdges] = useState<string[]>([]);
  const lastPlacedRef = useRef<LastPlaced | null>(null);
  const place = useCallback(
    (
      item: Pick<EquipmentRow, "id" | "deviceType" | "deviceTypeId" | "manufacturer" | "model" | "kind" | "pins" | "network" | "origin">,
      at?: { x: number; y: number },
      origin?: string,
    ) => {
      checkpointRef.current("place");
      const same = nodes.filter((node) => node.data.equipmentId === item.id);
      const stamp = `${item.deviceType.slice(0, 3).toUpperCase()}-${same.length + 1}`;
      const sized = gearNodeSize(item.pins, { ip: "", notes: "", unit: stamp });
      const position = resolvePlacePosition({
        explicit: at,
        last: lastPlacedRef.current,
        count: nodes.length,
        origin,
      });
      const node: EquipmentNode = {
        id: `box-${item.id}-${Date.now()}`,
        type: "equipment",
        position,
        data: {
          equipmentId: item.id,
          unitId: stamp,
          ip: "",
          specialNotes: "",
          deviceType: item.deviceType,
          manufacturer: item.manufacturer,
          model: item.model,
          kind: item.kind,
          color: catalog.deviceTypes.find((type) => type.id === item.deviceTypeId)?.color ?? "#3f3a34",
          pins: item.pins,
          signalColors,
          interfaces: freshInterfaces(item.model, item.pins, stamp, item.network),
          custom: gearOrigin(item) === "custom",
        },
      };
      lastPlacedRef.current = { ...position, width: sized.width, height: sized.height, origin: origin ?? lastPlacedRef.current?.origin ?? null };
      setNodes((current) => [...current, node]);
      setHint(`${item.manufacturer} ${item.model} placed as ${stamp}.`);
    },
    [catalog.deviceTypes, nodes, setNodes, signalColors],
  );

  function isTypingTarget(event: KeyboardEvent) {
    const target = event.target instanceof HTMLElement ? event.target : null;
    return Boolean(
      target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable),
    );
  }

  const duplicateSelection = useCallback(() => {
    const selected = nodes.filter((node) => node.selected);
    if (!selected.length) {
      setHint("Select a box first.");
      return;
    }
    checkpointRef.current("duplicate");
    const created: EquipmentNode[] = [];
    for (const node of selected) {
      const same = [...nodes, ...created].filter((item) => item.data.equipmentId === node.data.equipmentId);
      const stamp = `${node.data.deviceType.slice(0, 3).toUpperCase()}-${same.length + 1}`;
      const copy: EquipmentNode = {
        ...node,
        id: `box-${node.data.equipmentId}-${Date.now()}-${created.length}`,
        position: offsetFrom(node.position, nodeBox(node), "duplicate"),
        selected: true,
        data: {
          ...node.data,
          unitId: stamp,
          ip: "",
          interfaces: freshInterfaces(node.data.model, node.data.pins, stamp, node.data.interfaces),
          custom: node.data.custom,
        },
      };
      created.push(copy);
    }
    setNodes((current) => [...current.map((node) => ({ ...node, selected: false })), ...created]);
    setHint(created.length === 1 ? `Duplicated as ${created[0].data.unitId}.` : `Duplicated ${created.length} boxes.`);
  }, [nodes, setNodes]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTypingTarget(event)) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "d") {
        event.preventDefault();
        event.stopPropagation();
        if (!readOnly) duplicateSelection();
      }
      if ((event.metaKey || event.ctrlKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
      }
      if ((event.metaKey || event.ctrlKey) && key === "y") {
        event.preventDefault();
        redoRef.current();
      }
      if (event.key === "?" || (event.shiftKey && event.key === "/")) {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [duplicateSelection, readOnly]);

  const [showGroups, setShowGroups] = useState<ShowGroup[]>(seeded.groups);
  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [pendingGroup, setPendingGroup] = useState<string[] | null>(null);
  const [groupName, setGroupName] = useState("");
  const [menu, setMenu] = useState<CanvasMenu | null>(null);
  const [systemFor, setSystemFor] = useState<string | null>(null);
  const [systemName, setSystemName] = useState("");
  const [systemPorts, setSystemPorts] = useState<PortChoice[]>([]);
  const [systemError, setSystemError] = useState("");
  const [systemBusy, setSystemBusy] = useState(false);
  const showSnap = useRef<{
    nodes: EquipmentNode[];
    edges: CableEdge[];
    groups: ShowGroup[];
    title: DrawingTitle;
    cableStyle: CableStyle;
  } | null>(null);
  const flowRef = useRef<ReactFlowInstance<EquipmentNode, CableEdge> | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const groupsRef = useRef(showGroups);
  const titleRef = useRef(title);
  const nameRef = useRef(name);
  const cableStyleRef = useRef(cableStyle);
  const showTemplateRef = useRef(showTemplate);
  const insideRef = useRef(inside);
  const drawingIdRef = useRef(drawingId);
  const marqueeRef = useRef<MarqueeGesture | null>(null);
  const detachMarquee = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const spaceRef = useRef(false);
  const nodeGestureRef = useRef<{ id: string; snapshot: Set<string> } | null>(null);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  checkpointRef.current = (label) => {
    pastRef.current = pushHistory(pastRef.current, {
      label,
      state: { nodes: nodesRef.current, edges: edgesRef.current },
    });
    futureRef.current = [];
  };
  undoRef.current = () => {
    const result = undoHistory(pastRef.current, futureRef.current, {
      label: "now",
      state: { nodes: nodesRef.current, edges: edgesRef.current },
    });
    if (!result.present) {
      setHistoryNote("Nothing to undo.");
      return;
    }
    pastRef.current = result.past;
    futureRef.current = result.future;
    setNodes(result.present.state.nodes);
    setEdges(result.present.state.edges);
    setHistoryNote(`Undid ${result.present.label}.`);
  };
  redoRef.current = () => {
    const result = redoHistory(pastRef.current, futureRef.current, {
      label: "now",
      state: { nodes: nodesRef.current, edges: edgesRef.current },
    });
    if (!result.present) {
      setHistoryNote("Nothing to redo.");
      return;
    }
    pastRef.current = result.past;
    futureRef.current = result.future;
    setNodes(result.present.state.nodes);
    setEdges(result.present.state.edges);
    setHistoryNote(`Redid ${result.present.label}.`);
  };
  groupsRef.current = showGroups;
  titleRef.current = title;
  nameRef.current = name;
  cableStyleRef.current = cableStyle;
  showTemplateRef.current = showTemplate;
  insideRef.current = inside;
  drawingIdRef.current = drawingId;

  useEffect(() => {
    const ids = new Set(nodes.map((node) => node.id));
    setShowGroups((current) => {
      const next = current
        .map((group) => ({ ...group, nodeIds: group.nodeIds.filter((id) => ids.has(id)) }))
        .filter((group) => group.nodeIds.length > 0);
      const unchanged =
        next.length === current.length &&
        next.every(
          (group, index) =>
            group.nodeIds.length === current[index]?.nodeIds.length &&
            group.nodeIds.every((id, pin) => id === current[index]?.nodeIds[pin]),
        );
      return unchanged ? current : next;
    });
  }, [nodes]);

  const edgeSelection = edges.map((edge) => (edge.selected ? "1" : "0")).join("");
  useEffect(() => {
    setEdges((current) => {
      let changed = false;
      const next = current.map((edge) => {
        const width = edge.selected ? 4 : 2;
        if (edge.style?.strokeWidth === width) return edge;
        changed = true;
        return { ...edge, style: { ...edge.style, strokeWidth: width } };
      });
      return changed ? next : current;
    });
  }, [edgeSelection, setEdges]);

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => rejectReason(nodes, edges, connection) === null,
    [nodes, edges],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const reason = rejectReason(nodes, edges, connection);
      if (reason) {
        setHint(reason);
        return;
      }
      checkpointRef.current("cable");
      const sourcePin = pinOf(nodes, connection.source, connection.sourceHandle);
      const targetPin = pinOf(nodes, connection.target, connection.targetHandle);
      const color = sourcePin ? (signalColors[sourcePin.signal] ?? "#e7e5e4") : "#e7e5e4";
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            data: { length: "", notes: "", signal: sourcePin?.signal ?? "", cableType: "", throwdown: "" },
            type: edgeType(cableStyle),
            style: { stroke: color, strokeWidth: 2 },
          },
          current,
        ),
      );
      const fit = sourcePin && targetPin ? signalsFit(sourcePin.signal, targetPin.signal) : "same";
      setHint(
        fit === "sdi" && sourcePin && targetPin
          ? `${sourcePin.signal} into a ${targetPin.signal} connection.`
          : sourcePin
            ? `${sourcePin.signal} cable added.`
            : "Cable added.",
      );
    },
    [cableStyle, edges, nodes, setEdges, signalColors],
  );

  const selectedNodes = nodes.filter((node) => node.selected);
  const selectedEdges = edges.filter((edge) => edge.selected);
  const removeLabel =
    selectedNodes.length === 1
      ? `Remove ${selectedNodes[0].data.unitId || "box"}`
      : selectedNodes.length > 1
        ? `Remove ${selectedNodes.length}`
        : selectedEdges.length === 1
          ? "Remove cable"
          : selectedEdges.length > 1
            ? `Remove ${selectedEdges.length} cables`
            : "Remove";

  const removeIds = useCallback(
    (nodeIds: string[], edgeIds: string[]) => {
      if (readOnly) return;
      const doomed = new Set(nodeIds);
      const edgeDoomed = new Set(edgeIds);
      if (doomed.size === 0 && edgeDoomed.size === 0) {
        setHint("Select a box or a cable first. A selected box has a light outline.");
        return;
      }
      checkpointRef.current("remove");
      setNodes((current) => current.filter((node) => !doomed.has(node.id)));
      setEdges((current) =>
        current.filter((edge) => !edgeDoomed.has(edge.id) && !doomed.has(edge.source) && !doomed.has(edge.target)),
      );
      setMenu(null);
      setHint("Removed from this drawing only. The library model stays.");
    },
    [readOnly, setEdges, setNodes],
  );

  const applySelection = useCallback(
    (ids: Set<string>) => {
      setNodes((current) => {
        let changed = false;
        const next = current.map((node) => {
          const selected = ids.has(node.id);
          if (Boolean(node.selected) === selected) return node;
          changed = true;
          return { ...node, selected };
        });
        return changed ? next : current;
      });
      setEdges((current) => {
        let changed = false;
        const next = current.map((edge) => {
          const selected = ids.has(edge.source) && ids.has(edge.target);
          if (Boolean(edge.selected) === selected) return edge;
          changed = true;
          return { ...edge, selected };
        });
        return changed ? next : current;
      });
    },
    [setEdges, setNodes],
  );

  const selectedSnapshot = useCallback(
    () => new Set(nodesRef.current.filter((node) => node.selected).map((node) => node.id)),
    [],
  );

  function paintMarquee(gesture: MarqueeGesture, clientX: number, clientY: number) {
    const flow = flowRef.current;
    if (!flow) return new Set<string>();
    const point = flow.screenToFlowPosition({ x: clientX, y: clientY });
    const rect = { x1: gesture.startX, y1: gesture.startY, x2: point.x, y2: point.y };
    setDraft(rect);
    const hit = nodesRef.current.filter((node) => overlaps(node, normalize(rect))).map((node) => node.id);
    const next = pickSelection(gesture.mode, gesture.snapshot, hit);
    applySelection(next);
    return next;
  }

  function stopMarqueeListeners() {
    detachMarquee.current?.();
    detachMarquee.current = null;
  }

  function onCanvasPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (spaceRef.current && target.closest(".react-flow__pane")) {
      const startX = event.clientX;
      const startY = event.clientY;
      const pointerId = event.pointerId;
      const onUp = (up: globalThis.PointerEvent) => {
        if (up.pointerId !== pointerId) return;
        window.removeEventListener("pointerup", onUp);
        if (Math.hypot(up.clientX - startX, up.clientY - startY) > 3) suppressClickRef.current = true;
      };
      window.addEventListener("pointerup", onUp);
      return;
    }
    if (target.closest(".react-flow__handle")) return;
    const nodeEl = target.closest(".react-flow__node");
    if (nodeEl) {
      const id = nodeEl.getAttribute("data-id");
      if (!id) return;
      nodeGestureRef.current = { id, snapshot: selectedSnapshot() };
      return;
    }
    if (
      target.closest(
        "input, textarea, select, button, a, .react-flow__controls, .react-flow__minimap, .react-flow__panel, .react-flow__edge, .react-flow__attribution",
      )
    ) {
      return;
    }
    if (!target.closest(".react-flow__pane") || !flowRef.current) return;
    const point = flowRef.current.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const gesture: MarqueeGesture = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      startX: point.x,
      startY: point.y,
      mode: event.shiftKey ? "add" : event.metaKey || event.ctrlKey ? "toggle" : "replace",
      snapshot: selectedSnapshot(),
      moved: false,
      latest: selectedSnapshot(),
    };
    marqueeRef.current = gesture;
    const onMove = (move: globalThis.PointerEvent) => {
      const current = marqueeRef.current;
      if (!current || move.pointerId !== current.pointerId) return;
      if (!current.moved && Math.hypot(move.clientX - current.startClientX, move.clientY - current.startClientY) < 5) return;
      current.moved = true;
      current.lastClientX = move.clientX;
      current.lastClientY = move.clientY;
      current.latest = paintMarquee(current, move.clientX, move.clientY);
    };
    const onUp = (up: globalThis.PointerEvent) => {
      const current = marqueeRef.current;
      if (!current || up.pointerId !== current.pointerId) return;
      stopMarqueeListeners();
      marqueeRef.current = null;
      setDraft(null);
      if (!current.moved) return;
      suppressClickRef.current = true;
      const dropped = up.clientX === 0 && up.clientY === 0 && (current.lastClientX !== 0 || current.lastClientY !== 0);
      const next = dropped ? current.latest : paintMarquee(current, up.clientX, up.clientY);
      setDraft(null);
      const count = next.size;
      setHint(
        count > 1
          ? `${count} boxes selected. Drag any one to move them together.`
          : count === 1
            ? "1 box selected."
            : "Nothing in that square.",
      );
    };
    detachMarquee.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function onCanvasClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.stopPropagation();
    event.preventDefault();
  }

  function onNodePointerClick(event: MouseEvent, node: EquipmentNode) {
    setMenu(null);
    const gesture = nodeGestureRef.current;
    if (!gesture || gesture.id !== node.id) return;
    if (event.shiftKey) {
      const next = new Set(gesture.snapshot);
      next.add(node.id);
      applySelection(next);
      return;
    }
    // Ctrl+click is a context menu on macOS. Everywhere else it toggles, like a file manager.
    if (event.metaKey || (event.ctrlKey && !isMacPlatform())) {
      applySelection(toggled(gesture.snapshot, node.id));
      return;
    }
    if (event.ctrlKey) return;
    applySelection(new Set([node.id]));
  }

  function startGroup() {
    const ids = nodes.filter((node) => node.selected).map((node) => node.id);
    if (ids.length < 2) {
      setHint("Select at least two boxes, then group them.");
      return;
    }
    setPendingGroup(ids);
    setGroupName(`Group ${showGroups.length + 1}`);
    setDraft(null);
    setSystemFor(null);
  }

  function commitGroup(event: FormEvent) {
    event.preventDefault();
    if (!pendingGroup) return;
    const label = groupName.trim() || "Group";
    const taken = new Set(pendingGroup);
    setShowGroups((current) => [
      ...current
        .map((group) => ({ ...group, nodeIds: group.nodeIds.filter((id) => !taken.has(id)) }))
        .filter((group) => group.nodeIds.length > 0),
      { id: `group-${Date.now()}`, name: label, nodeIds: pendingGroup },
    ]);
    setPendingGroup(null);
    setHint(`${label} stays together. Save it as a system if you want to place it again as one box.`);
  }

  function openSystem(group: ShowGroup) {
    const ids = new Set(group.nodeIds);
    const internal = new Set<string>();
    for (const edge of edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
      if (edge.sourceHandle) internal.add(`${edge.source}:${edge.sourceHandle}`);
      if (edge.targetHandle) internal.add(`${edge.target}:${edge.targetHandle}`);
    }
    const ports: PortChoice[] = [];
    for (const nodeId of group.nodeIds) {
      const node = nodes.find((item) => item.id === nodeId);
      if (!node) continue;
      for (const pin of node.data.pins) {
        const inside = internal.has(`${node.id}:${pin.id}`);
        ports.push({
          key: `${node.id}:${pin.id}`,
          nodeId: node.id,
          pinId: pin.id,
          unitId: node.data.unitId,
          label: pin.label,
          direction: pin.direction,
          signal: pin.signal,
          internal: inside,
          expose: !inside,
        });
      }
    }
    setSystemFor(group.id);
    setSystemName(group.name);
    setSystemPorts(ports);
    setSystemError("");
    setPendingGroup(null);
    setMenu(null);
  }

  async function commitSystem(event: FormEvent) {
    event.preventDefault();
    const group = showGroups.find((item) => item.id === systemFor);
    if (!group) return;
    const chosen = systemPorts.filter((port) => port.expose);
    if (!chosen.length) {
      setSystemError("Expose at least one connection.");
      return;
    }
    const members = nodes.filter((node) => group.nodeIds.includes(node.id));
    const minX = Math.min(...members.map((node) => node.position.x));
    const minY = Math.min(...members.map((node) => node.position.y));
    const memberIds = new Set(group.nodeIds);
    setSystemBusy(true);
    setSystemError("");
    const result = await saveSystem({
      data: {
        name: systemName,
        notes: "Saved from a drawing group. The pull list counts this as one unit.",
        ports: chosen.map((port) => ({
          nodeId: port.nodeId,
          pinId: port.pinId,
          label: `${port.unitId} ${port.label}`,
          direction: port.direction,
          signal: port.signal,
        })),
        graph: {
          nodes: members.map((node) => ({
            id: node.id,
            equipmentId: node.data.equipmentId,
            unitId: node.data.unitId,
            ip: node.data.ip,
            specialNotes: node.data.specialNotes,
            x: node.position.x - minX,
            y: node.position.y - minY,
          })),
          edges: edges
            .filter((edge) => memberIds.has(edge.source) && memberIds.has(edge.target))
            .map((edge) => ({
              id: edge.id,
              source: edge.source,
              target: edge.target,
              sourceHandle: edge.sourceHandle ?? "",
              targetHandle: edge.targetHandle ?? "",
              length: edge.data?.length ?? "",
              notes: edge.data?.notes ?? "",
              cableType: edge.data?.cableType ?? "",
              throwdown: edge.data?.throwdown ?? "",
            })),
          ports: [],
        },
      },
    });
    setSystemBusy(false);
    if (result.error) {
      setSystemError(result.error);
      return;
    }
    await onLibraryChange();
    setSystemFor(null);
    setHint(`${systemName.trim() || group.name} is in the library under ${SYSTEMS_CUSTOM}. It counts as one unit.`);
  }

  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveTimerRef = useRef<number | null>(null);
  const savingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const lastSavedRef = useRef("");
  const primedSaveRef = useRef(false);
  const mountedRef = useRef(true);

  function currentGraph() {
    return toFile(nodesRef.current, edgesRef.current, groupsRef.current, titleRef.current, cableStyleRef.current, showTemplateRef.current);
  }

  function currentSnapshot() {
    return JSON.stringify({
      id: drawingIdRef.current,
      name: nameRef.current,
      graph: currentGraph(),
      inside: insideRef.current?.equipmentId ?? null,
    });
  }

  async function flushSave(opts: { quiet?: boolean } = {}) {
    const quiet = Boolean(opts.quiet);
    if (readOnly) {
      if (!quiet) setHint("This drawing is open read-only.");
      return;
    }
    if (saveTimerRef.current != null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const snap = currentSnapshot();
    if (snap === lastSavedRef.current) return;
    if (savingRef.current) {
      pendingSaveRef.current = true;
      return;
    }
    savingRef.current = true;
    if (mountedRef.current) setSaveState("saving");
    const working = insideRef.current;
    const workingName = nameRef.current;
    const workingNodes = nodesRef.current;
    const workingEdges = edgesRef.current;
    const workingGraph = currentGraph();
    const workingId = drawingIdRef.current;
    if (!quiet && mountedRef.current) setHint(working ? "Saving the system…" : "Saving…");
    try {
      if (working) {
        const row = catalog.equipment.find((item) => item.id === working.equipmentId);
        const previous = parseSystemGraph(row?.graphJson);
        const kept = new Set(workingNodes.map((node) => `${node.id}`));
        const result = await updateSystemGraph({
          data: {
            equipmentId: working.equipmentId,
            graph: {
              nodes: workingNodes.map((node) => ({
                id: node.id,
                equipmentId: node.data.equipmentId,
                unitId: node.data.unitId,
                ip: node.data.ip,
                specialNotes: node.data.specialNotes,
                x: node.position.x,
                y: node.position.y,
              })),
              edges: workingEdges.map((edge) => ({
                id: edge.id,
                source: edge.source,
                target: edge.target,
                sourceHandle: edge.sourceHandle ?? "",
                targetHandle: edge.targetHandle ?? "",
                length: edge.data?.length ?? "",
                notes: edge.data?.notes ?? "",
                cableType: edge.data?.cableType ?? "",
                throwdown: edge.data?.throwdown ?? "",
              })),
              ports: (previous?.ports ?? []).filter((port) => kept.has(port.nodeId)),
            },
          },
        });
        if (result.error) {
          if (mountedRef.current) {
            setSaveState("error");
            setHint(result.error);
          }
          return;
        }
        lastSavedRef.current = currentSnapshot();
        await onLibraryChange();
        if (mountedRef.current) {
          setSaveState("saved");
          if (!quiet) setHint(`${working.label} saved. Back returns to the show.`);
        }
        return;
      }
      const result = await onSave({ id: workingId, name: workingName, graph: workingGraph });
      if (result.error || result.id == null) {
        if (mountedRef.current) {
          setSaveState("error");
          setHint(result.error || "The drawing could not be saved.");
        }
        return;
      }
      if (mountedRef.current) {
        setDrawingId(result.id);
        setConfirmDelete(false);
        setSaveState("saved");
        if (!quiet) setHint(`${workingName.trim() || "Drawing"} saved.`);
      } else {
        drawingIdRef.current = result.id;
      }
      lastSavedRef.current = JSON.stringify({
        id: result.id,
        name: workingName,
        graph: workingGraph,
        inside: null,
      });
    } finally {
      savingRef.current = false;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        void flushSave({ quiet: true });
      }
    }
  }

  const flushSaveRef = useRef(flushSave);
  flushSaveRef.current = flushSave;

  async function save() {
    await flushSave({ quiet: false });
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const snap = JSON.stringify({
      id: drawingId,
      name,
      graph: toFile(nodes, edges, showGroups, title, cableStyle, showTemplate),
      inside: inside?.equipmentId ?? null,
    });
    if (!primedSaveRef.current) {
      lastSavedRef.current = snap;
      primedSaveRef.current = true;
      return;
    }
    if (readOnly || snap === lastSavedRef.current) return;
    if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current({ quiet: true });
    }, 1000);
    return () => {
      if (saveTimerRef.current != null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [nodes, edges, name, title, showGroups, cableStyle, showTemplate, inside, drawingId, readOnly]);

  useEffect(() => {
    const flush = () => {
      void flushSaveRef.current({ quiet: true });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, []);

  function patchNode(id: string, patch: Partial<EquipmentNodeData>) {
    setNodes((current) => current.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...patch } } : node)));
  }

  function patchEdge(id: string, patch: Partial<CableData>) {
    setEdges((current) =>
      current.map((edge) => {
        if (edge.id !== id) return edge;
        const data = {
          length: edge.data?.length ?? "",
          notes: edge.data?.notes ?? "",
          signal: edge.data?.signal ?? "",
          cableType: edge.data?.cableType ?? "",
          throwdown: edge.data?.throwdown ?? "",
          ...patch,
        };
        return {
          ...edge,
          data,
          label: formatCable(data.cableType, data.length, data.throwdown) || undefined,
          labelStyle: { fill: "#f3efe6", fontSize: 11 },
          labelBgStyle: { fill: "#1c1a17" },
        };
      }),
    );
  }

  function boxesOf(list: EquipmentNode[]): PatchBox[] {
    return list.map((node) => ({ id: node.id, unitId: node.data.unitId, pins: node.data.pins }));
  }

  function cablesOf(list: CableEdge[]): PatchCable[] {
    return list.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? "",
      targetHandle: edge.targetHandle ?? "",
      length: edge.data?.length ?? "",
      notes: edge.data?.notes ?? "",
      cableType: edge.data?.cableType ?? "",
      throwdown: edge.data?.throwdown ?? "",
    }));
  }

  function paintCables(list: CableEdge[], cables: PatchCable[], signal: string, edgeId: string) {
    const color = signalColors[signal] ?? "#e7e5e4";
    return list.map((edge) => {
      const cable = cables.find((item) => item.id === edge.id);
      if (!cable) return edge;
      const changed = edge.id === edgeId;
      return {
        ...edge,
        source: cable.source,
        target: cable.target,
        sourceHandle: cable.sourceHandle,
        targetHandle: cable.targetHandle,
        type: edgeType(cableStyle),
        data: {
          length: cable.length,
          notes: cable.notes,
          cableType: cable.cableType,
          throwdown: cable.throwdown,
          signal: changed ? signal : (edge.data?.signal ?? ""),
        },
        label: formatCable(cable.cableType, cable.length, cable.throwdown) || undefined,
        labelStyle: { fill: "#f3efe6", fontSize: 11 },
        labelBgStyle: { fill: "#1c1a17" },
        style: changed ? { stroke: color, strokeWidth: edge.style?.strokeWidth ?? 2 } : edge.style,
      };
    });
  }

  function applyCableChange(edgeId: string, field: PatchField, value: string) {
    const result = reassignCable(boxesOf(nodes), cablesOf(edges), edgeId, field, value, "id");
    if (result.error) {
      setHint(result.error);
      return;
    }
    setEdges(paintCables(edges, result.cables, result.signal, edgeId));
  }

  function applyCableSpec(edgeId: string, spec: { cableType: string; length: string; throwdown: string }) {
    const result = assignCable(boxesOf(nodes), cablesOf(edges), edgeId, spec);
    if (result.error) {
      setHint(result.error);
      return;
    }
    setEdges(paintCables(edges, result.cables, result.signal, edgeId));
  }

  function applyCableFile(text: string) {
    const result = applyPatchCsv(boxesOf(nodes), cablesOf(edges), text);
    if (result.errors.length) setHint(result.errors[0]);
    else setHint(`${result.applied} cable${result.applied === 1 ? "" : "s"} updated from the CSV.`);
    if (!result.applied) return;
    setEdges((current) => {
      const byId = new Map(result.cables.map((cable) => [cable.id, cable]));
      return current.map((edge) => {
        const cable = byId.get(edge.id);
        if (!cable) return edge;
        const signal = pinOf(nodes, cable.source, cable.sourceHandle)?.signal ?? edge.data?.signal ?? "";
        return paintCables([edge], [cable], signal, edge.id)[0];
      });
    });
  }

  function setCableCorners(next: CableStyle) {
    setCableStyle(next);
    setEdges((current) => current.map((edge) => ({ ...edge, type: edgeType(next) })));
    setHint(next === "square" ? "Cables turn at 90 degrees." : "Cables are curved.");
  }

  function showPatch(label: string, nodeIds: string[], x: number, y: number, canRemove = false) {
    setPatchPop({ label, nodeIds, x, y, canRemove });
    setMenu(null);
  }

  function openBoxEditor(nodeId: string) {
    // The popover unmounts on this same click; swallow the click that then
    // lands on the pane so React Flow does not immediately deselect the box.
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 400);
    setNodes((current) => current.map((item) => ({ ...item, selected: item.id === nodeId })));
    setSheet("draw");
    setPatchPop(null);
    setMenu(null);
    setHint("Edit the unit ID, IP, or notes for this box.");
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>('form[aria-label="This instance"] input')?.focus();
    });
  }

  function openPatchPage(label: string, nodeIds: string[]) {
    setPatchFocus({ label, nodeIds });
    setSheet("patch");
    setPatchPop(null);
    setMenu(null);
  }

  function openInside(node: EquipmentNode) {
    if (inside || node.data.kind !== "system") return;
    void (async () => {
      if (!readOnly) await flushSave({ quiet: true });
      primedSaveRef.current = false;
      enterSystem(node);
    })();
  }

  function enterSystem(node: EquipmentNode) {
    if (node.data.kind !== "system") return;
    const row = catalog.equipment.find((item) => item.id === node.data.equipmentId);
    const graph = parseSystemGraph(row?.graphJson);
    if (!graph?.nodes.length) {
      setHint("This system has no saved drawing.");
      return;
    }
    showSnap.current = { nodes: nodesRef.current, edges: edgesRef.current, groups: groupsRef.current, title: titleRef.current, cableStyle: cableStyleRef.current };
    const file: DrawingFile = {
      title,
      cableStyle,
      groups: [],
      nodes: graph.nodes.map((item) => ({
        id: item.id,
        equipmentId: item.equipmentId,
        unitId: item.unitId,
        ip: item.ip,
        specialNotes: item.specialNotes,
        x: item.x,
        y: item.y,
      })),
      edges: graph.edges.map((item) => ({
        id: item.id,
        source: item.source,
        target: item.target,
        sourceHandle: item.sourceHandle,
        targetHandle: item.targetHandle,
        length: item.length,
        notes: item.notes,
        cableType: item.cableType ?? "",
        throwdown: item.throwdown ?? "",
      })),
    };
    const next = hydrate(file, catalog);
    setNodes(next.nodes);
    setEdges(next.edges);
    setShowGroups([]);
    setInside({ equipmentId: node.data.equipmentId, label: `${node.data.unitId || node.data.model}` });
    setSheet("draw");
    setPatchFocus(null);
    setHint(`${node.data.model} is open. Save writes the system. Back returns to the show.`);
    requestAnimationFrame(() => flowRef.current?.fitView());
  }

  function backToShow() {
    const snap = showSnap.current;
    if (!snap) return;
    const editedId = insideRef.current?.equipmentId;
    void (async () => {
      if (!readOnly) await flushSave({ quiet: true });
      primedSaveRef.current = false;
      let nextNodes = snap.nodes;
      let nextEdges = snap.edges;
      let hint = "Back on the show.";
      if (editedId) {
        const library = (await onLibraryChange()) ?? catalog;
        const row = library.equipment.find((item) => item.id === editedId);
        if (row) {
          const synced = syncSystemInstances(nextNodes, nextEdges, {
            id: row.id,
            model: row.model,
            manufacturer: row.manufacturer,
            deviceType: row.deviceType,
            kind: row.kind,
            color: library.deviceTypes.find((type) => type.id === row.deviceTypeId)?.color ?? "#3f3a34",
            pins: row.pins,
          });
          nextNodes = synced.nodes;
          nextEdges = synced.edges;
          hint = systemUpdateHint(row.model, synced.updatedInstances, synced.removedCables);
        }
      }
      setNodes(nextNodes);
      setEdges(nextEdges);
      setShowGroups(snap.groups);
      setTitle(snap.title);
      setCableStyle(snap.cableStyle);
      setInside(null);
      showSnap.current = null;
      setHint(hint);
      requestAnimationFrame(() => flowRef.current?.fitView());
    })();
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (event.code === "Space" && !typing) spaceRef.current = true;
      if (event.key !== "Escape" || !marqueeRef.current) return;
      const gesture = marqueeRef.current;
      stopMarqueeListeners();
      marqueeRef.current = null;
      setDraft(null);
      if (gesture.moved) applySelection(gesture.snapshot);
    }
    function onKeyUp(event: KeyboardEvent) {
      if (event.code === "Space") spaceRef.current = false;
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      detachMarquee.current?.();
    };
  }, [applySelection]);

  const active = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === "undefined" ? 1024 : window.innerWidth));
  useEffect(() => {
    const apply = () => setViewportWidth(window.innerWidth);
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, []);
  const dockSide = instanceDockSide(viewportWidth);
  const canvasFrame = useRef<HTMLDivElement>(null);
  const focusIds = patchFocus ? new Set(patchFocus.nodeIds) : null;
  const patchEdges = focusIds ? edges.filter((edge) => focusIds.has(edge.source) || focusIds.has(edge.target)) : edges;
  const lineTemplate = showTemplate ?? accountTemplate;
  const patch = patchRows(nodes, patchEdges, lineTemplate, title.location);
  const pull = pullRows(nodes);
  const pullCables = pullCableRows(nodes, edges, lineTemplate, title.location);
  const patchSamples: PatchSample[] = sheetCables(edges).map((cable) => {
    const context = cableContext(sheetDevices(nodes), cable, title.location);
    const summary = `${context.source.label || context.source.model || "Source"} ${context.source.port} → ${context.destination.label || context.destination.model || "Destination"} ${context.destination.port}`.replace(/\s+/g, " ").trim();
    return { ...context, id: cable.id, summary, showName: name };
  });
  const fileSlug = slugName(name);
  const patchSlug = patchFocus ? `${fileSlug}-${slugName(patchFocus.label)}-patch.csv` : `${fileSlug}-patch.csv`;
  const titleLine = [title.event, title.location, title.date, title.drawnBy, title.version ? `v${title.version}` : ""]
    .filter(Boolean)
    .join(" · ");

  const pinGuard: ScreenRect | null = (() => {
    const node = nodes.find((item) => item.selected);
    const flow = flowRef.current;
    if (!node || !flow) return null;
    const size = nodeBox(node);
    const origin = flow.flowToScreenPosition({ x: node.position.x, y: node.position.y });
    const far = flow.flowToScreenPosition({ x: node.position.x + size.width, y: node.position.y + size.height });
    return { x: origin.x, y: origin.y, w: Math.max(1, far.x - origin.x), h: Math.max(1, far.y - origin.y) };
  })();

  const findings = checkDesign(
    nodes.map((node) => ({ id: node.id, label: node.data.unitId || node.data.model, pins: node.data.pins })),
    edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
    })),
  );

  function openBuilder(id: number, editing: boolean) {
    const row = catalog.equipment.find((item) => item.id === id);
    if (!row) return;
    const draft: SystemDraft = {
      id: editing ? row.id : undefined,
      name: editing ? row.model : `${row.model} copy`,
      manufacturer: row.manufacturer,
      modelNumber: "",
      category: row.deviceType,
      notes: row.notes,
      ports: row.pins.map((pin) => ({
        id: pin.id,
        label: pin.label,
        direction: pin.direction === "output" ? "output" : "input",
        signal: pin.signal,
        connector: pin.connector ?? "",
      })),
      network: row.network ?? [],
    };
    setLibraryOpen(false);
    setBuilderPlaced(editing && nodes.some((node) => node.selected && node.data.equipmentId === id));
    setBuilder(draft);
  }

  async function saveBuilder({ draft, scope }: BuilderSave): Promise<string | null> {
    let library = catalog;
    let maker = library.manufacturers.find((item) => item.name.toLowerCase() === draft.manufacturer.trim().toLowerCase());
    if (!maker) {
      const added = await addManufacturer({ data: { name: draft.manufacturer.trim(), website: "" } });
      if (added.error && !/already/.test(added.error)) return added.error;
      const refreshed = await onLibraryChange();
      if (refreshed) library = refreshed;
      maker = library.manufacturers.find((item) => item.name.toLowerCase() === draft.manufacturer.trim().toLowerCase());
    }
    const type = library.deviceTypes.find((item) => item.name === draft.category);
    if (!maker || !type) return "Pick a category that is already in the library.";
    const pins = draft.ports
      .filter((port) => port.label.trim() && port.signal.trim())
      .map((port) => ({
        id: port.id,
        label: port.label.trim(),
        direction: port.direction,
        signal: port.signal,
        connector: port.connector,
      }));
    const base = {
      deviceTypeId: type.id,
      manufacturerId: maker.id,
      model: draft.name.trim(),
      kind: "device",
      notes: notesForDraft(draft),
      website: "",
      origin: "custom" as const,
      network: draft.network,
      pins,
    };
    const selected = nodes.find((node) => node.selected);
    if (!draft.id || (scope === "one" && selected)) {
      const model = draft.id && scope === "one" ? `${draft.name.trim()} ${selected?.data.unitId || "box"}` : base.model;
      const result = await addEquipment({ data: { ...base, model } });
      if (result.error || result.id == null) return result.error || "The module could not be saved.";
      if (draft.id && scope === "one" && selected) {
        checkpointRef.current("edit module");
        const synced = syncSystemInstances(
          nodes.map((node) => (node.id === selected.id ? { ...node, data: { ...node.data, equipmentId: result.id as number } } : node)),
          edges,
          {
            id: result.id,
            model,
            manufacturer: maker.name,
            deviceType: type.name,
            kind: "device",
            color: type.color,
            pins,
          },
        );
        setNodes(synced.nodes);
        setEdges(synced.edges);
        setHistoryNote(systemUpdateHint(model, synced.updatedInstances, synced.removedCables));
      } else {
        const refreshed = await onLibraryChange();
        const saved = (refreshed ?? catalog).equipment.find((item) => item.id === result.id);
        if (saved) place(saved);
      }
      await onLibraryChange();
      setBuilder(null);
      setHint("Custom module saved. Review it on the drawing before you trust the patch.");
      return null;
    }
    const updated = await updateEquipment({ data: { ...base, id: draft.id } });
    if (updated.error) return updated.error;
    checkpointRef.current("edit module");
    const synced = syncSystemInstances(nodes, edges, {
      id: draft.id,
      model: base.model,
      manufacturer: maker.name,
      deviceType: type.name,
      kind: "device",
      color: type.color,
      pins,
    });
    setNodes(synced.nodes);
    setEdges(synced.edges);
    await onLibraryChange();
    setBuilder(null);
    setHistoryNote(systemUpdateHint(base.model, synced.updatedInstances, synced.removedCables));
    return null;
  }

  return (
    // `relative` anchors the Network, Signal and Devices overlays (absolute
    // inset-0) to the drawing pane, below the app header, not to the page.
    <div className="relative flex min-h-0 flex-1 flex-col">
      {commandSlot
        ? createPortal(
            <>
              {inside ? (
                <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm font-semibold" onClick={backToShow}>
                  Back to show
                </button>
              ) : null}
              {sheet !== "draw" ? (
                <button type="button" className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper" onClick={() => setSheet("draw")}>
                  Back to drawing
                </button>
              ) : null}
              <select
                aria-label="Open a drawing"
                className="h-10 max-w-64 min-w-40 shrink-0 rounded-xl border border-line bg-panel px-3 text-sm text-ink"
                value={drawingId ?? ""}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  if (id) onOpen(id);
                }}
              >
                {drawingId == null ? <option value="">Unsaved drawing</option> : null}
                {drawings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <input
                aria-label="Drawing name"
                className="h-10 w-40 shrink-0 rounded-xl border border-line bg-panel px-3 text-sm text-ink outline-none"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              {readOnly ? (
                <span className="shrink-0 rounded-full border border-line px-4 py-2 text-sm">Read only</span>
              ) : (
                <>
                  <button type="button" className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper" onClick={() => void save()}>
                    Save
                  </button>
                  {saveState === "idle" ? null : (
                    <span className="shrink-0 text-xs text-muted" aria-live="polite">
                      {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : "Save failed"}
                    </span>
                  )}
                </>
              )}
              {readOnly ? null : (
                <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm" onClick={onCreate}>
                  New
                </button>
              )}
              <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm" onClick={() => setPaletteOpen(true)}>
                Devices
              </button>
              <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm" onClick={() => setNetworkOpen(true)}>
                Network
              </button>
              <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm" onClick={() => setSignalOpen(true)}>
                Signal
              </button>
              <button
                type="button"
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${gearBar ? "bg-ink text-paper" : "border border-line bg-panel"}`}
                onClick={toggleGearBar}
              >
                {gearBar ? "Hide gear" : "Gear bar"}
              </button>
              <button
                type="button"
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${cableStyle === "square" ? "bg-ink text-paper" : "border border-line bg-panel"}`}
                onClick={() => setCableCorners(cableStyle === "square" ? "curve" : "square")}
              >
                90° cables
              </button>
              <Button title={HELP.undo} onClick={() => undoRef.current()}>Undo</Button>
              <Button title={HELP.redo} onClick={() => redoRef.current()}>Redo</Button>
              <Button title={HELP.library} onClick={() => setLibraryOpen(true)}>Library</Button>
              <Button title={HELP.rules} onClick={() => setRulesOpen(true)}>Check</Button>
              <Button title={HELP.customName} onClick={() => { setBuilderPlaced(false); setBuilder({ name: "", manufacturer: "", modelNumber: "", category: catalog.deviceTypes[0]?.name ?? "Switcher", notes: "", ports: [{ id: "pin-1", label: "", direction: "input", signal: catalog.connectionTypes[0]?.name ?? "", connector: "" }], network: [] }); }}>Build</Button>
              {assistOn ? <Button title={HELP.phrase} onClick={() => setAssistOpen(true)}>Describe</Button> : null}
              <Button title={HELP.drawing} onClick={() => setShortcutsOpen(true)}>Shortcuts</Button>
              <button
                type="button"
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${sheet === "patch" ? "bg-ink text-paper" : "border border-line bg-panel"}`}
                onClick={() => setSheet((current) => (current === "patch" ? "draw" : "patch"))}
              >
                Patch
              </button>
              <button
                type="button"
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${sheet === "pull" ? "bg-ink text-paper" : "border border-line bg-panel"}`}
                onClick={() => setSheet((current) => (current === "pull" ? "draw" : "pull"))}
              >
                Pull list
              </button>
              {selectedNodes.length >= 2 ? (
                <button type="button" className="shrink-0 rounded-full border border-line bg-panel px-4 py-2 text-sm font-semibold" onClick={startGroup}>
                  Group
                </button>
              ) : null}
              <button
                type="button"
                className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
                onClick={() =>
                  removeIds(
                    selectedNodes.map((node) => node.id),
                    selectedEdges.map((edge) => edge.id),
                  )
                }
              >
                {removeLabel}
              </button>
            </>,
            commandSlot,
          )
        : null}
      {gearBar ? <GearStrip equipment={catalog.equipment} onPick={(item) => place(item)} /> : null}
      {libraryOpen ? (
        <LibraryPicker
          gear={catalog.equipment.map((item) => ({
            id: item.id,
            model: item.model,
            manufacturer: item.manufacturer,
            deviceType: item.deviceType,
            kind: item.kind,
            origin: gearOrigin(item),
            notes: item.notes,
          }))}
          onClose={() => setLibraryOpen(false)}
          onPlace={(id) => {
            const item = catalog.equipment.find((row) => row.id === id);
            if (item) place(item);
            setLibraryOpen(false);
          }}
          onEdit={(id) => openBuilder(id, true)}
          onDuplicate={(id) => openBuilder(id, false)}
          onBuild={() => {
            setLibraryOpen(false);
            setBuilderPlaced(false);
            setBuilder({
              name: "",
              manufacturer: "",
              modelNumber: "",
              category: catalog.deviceTypes[0]?.name ?? "Switcher",
              notes: "",
              ports: [{ id: "pin-1", label: "", direction: "input", signal: catalog.connectionTypes[0]?.name ?? "", connector: "" }],
              network: [],
            });
          }}
        />
      ) : null}
      {builder ? (
        <SystemBuilder
          initial={builder}
          placed={builderPlaced}
          categories={catalog.deviceTypes.map((type) => type.name)}
          manufacturers={catalog.manufacturers.map((maker) => maker.name)}
          signals={catalog.connectionTypes.map((signal) => signal.name)}
          onClose={() => setBuilder(null)}
          onSave={saveBuilder}
        />
      ) : null}
      {rulesOpen ? (
        <div className="absolute inset-0 z-30 overflow-auto bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Design check</h2>
            <Button variant="primary" onClick={() => setRulesOpen(false)}>Back to drawing</Button>
          </div>
          <HelpPane title="What this flags">{HELP.rules}</HelpPane>
          <ul className="mt-4 space-y-2">
            {findings.length ? findings.map((finding) => (
              <li key={`${finding.edgeId}-${finding.message}`} className="ui-panel text-sm">
                <p className={finding.level === "error" ? "text-danger" : ""}>{finding.message}</p>
                {finding.suggestion ? <p className="mt-1 text-muted">Pull {finding.suggestion}.</p> : null}
              </li>
            )) : <li className="text-sm text-muted">Every cable can lock. A slower SDI rate on a faster SDI jack is allowed.</li>}
          </ul>
        </div>
      ) : null}
      {shortcutsOpen ? (
        <div className="absolute inset-0 z-30 overflow-auto bg-paper p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Shortcuts</h2>
            <Button variant="primary" onClick={() => setShortcutsOpen(false)}>Back to drawing</Button>
          </div>
          <HelpPane title="Drawing">{HELP.drawing}</HelpPane>
          <ul className="mt-4 space-y-1 text-sm">
            <li>Ctrl+Z undo, Ctrl+Shift+Z redo. {HELP.undo}</li>
            <li>Ctrl+K opens the manufacturer search. Ctrl+D duplicates the selection.</li>
            <li>Delete removes the selection. Space pans. Drag an empty area to marquee-select.</li>
            <li>Right-click a box for its patch. Double-click a system to open the inside drawing.</li>
          </ul>
        </div>
      ) : null}
      {assistOpen ? (
        <AssistBox
          library={catalog.equipment.map((item) => ({ id: item.id, model: item.model, manufacturer: item.manufacturer, deviceType: item.deviceType }))}
          onClose={() => setAssistOpen(false)}
          onPlace={(id, count) => {
            const item = catalog.equipment.find((row) => row.id === id);
            if (!item) return;
            for (let index = 0; index < count; index += 1) place(item);
          }}
          onDraft={(proposal) => {
            const signals = catalog.connectionTypes.map((signal) => signal.name);
            const categories = catalog.deviceTypes.map((type) => type.name);
            setAssistOpen(false);
            setBuilderPlaced(false);
            setBuilder({
              name: proposal.model,
              manufacturer: proposal.manufacturer || "Unbranded",
              modelNumber: proposal.model,
              category: categories.find((name) => name.toLowerCase() === proposal.category.toLowerCase()) ?? categories[0] ?? "Switcher",
              notes: proposal.notes || "Drafted from the model. Check every jack before you save.",
              ports: proposal.ports.map((port, index) => ({
                id: `pin-${index + 1}`,
                label: port.label,
                direction: port.direction,
                signal: signals.find((name) => name.toLowerCase() === port.signal.toLowerCase()) ?? signals[0] ?? "",
                connector: port.connector,
              })),
              network: proposal.network,
            });
          }}
        />
      ) : null}
      {signalOpen ? (
        <SignalBoard
          devices={nodes.map((node) =>
            deviceTiming({
              id: node.id,
              label: node.data.unitId || `${node.data.manufacturer} ${node.data.model}`,
              latencyMs: node.data.latencyMs,
              latencyFrames: node.data.latencyFrames,
              estimate: node.data.latencyEstimate,
              format: node.data.format ?? "",
            }),
          )}
          edges={edges.map((edge) => {
            const from = pinOf(nodes, edge.source, edge.sourceHandle);
            const to = pinOf(nodes, edge.target, edge.targetHandle);
            return {
              id: edge.id,
              source: edge.source,
              target: edge.target,
              format: edge.data?.signalFormat || edge.data?.signal || "",
              fromJack: jackName(from),
              toJack: jackName(to),
              caution: cableCaution(from, to),
            };
          })}
          onTiming={(id, patch) => {
            setNodes((current) =>
              current.map((node) =>
                node.id === id
                  ? {
                      ...node,
                      data: {
                        ...node.data,
                        latencyMs: patch.latencyMs ?? node.data.latencyMs,
                        latencyFrames: patch.latencyFrames ?? node.data.latencyFrames,
                        latencyEstimate: patch.estimate ?? node.data.latencyEstimate,
                        format: patch.format ?? node.data.format,
                      },
                    }
                  : node,
              ),
            );
          }}
          onActive={setActiveEdges}
          onClose={() => {
            setSignalOpen(false);
            setActiveEdges([]);
          }}
        />
      ) : null}
      {networkOpen ? (
        <NetworkBoard
          show={name}
          rows={nodes.map((node) => ({
            id: node.id,
            label: node.data.unitId || `${node.data.manufacturer} ${node.data.model}`,
            interfaces: node.data.interfaces ?? [],
          }))}
          onChange={(id, interfaces) => {
            setNodes((current) =>
              current.map((node) =>
                node.id === id
                  ? {
                      ...node,
                      data: {
                        ...node.data,
                        interfaces,
                        ip: interfaces.find((item) => item.address)?.address ?? node.data.ip,
                      },
                    }
                  : node,
              ),
            );
          }}
          links={edges.flatMap((edge) => {
            const from = pinOf(nodes, edge.source, edge.sourceHandle);
            const to = pinOf(nodes, edge.target, edge.targetHandle);
            if (!from || !to || !isNetworkSignal(from.signal) || !isNetworkSignal(to.signal)) return [];
            return [{ id: edge.id, sourceId: edge.source, sourcePort: from.label, targetId: edge.target, targetPort: to.label }];
          })}
          onClose={() => setNetworkOpen(false)}
        />
      ) : null}
      <DevicePalette
        open={paletteOpen && !readOnly}
        onClose={() => setPaletteOpen(false)}
        systems={catalog.equipment.filter((item) => item.kind === "system")}
        onPlaceSystem={(id) => {
          const item = catalog.equipment.find((row) => row.id === id);
          if (item) place(item);
        }}
        onPlace={(id) => {
          void adoptCatalogDevice({ data: id }).then((result) => {
            if (result.equipment) place(result.equipment);
            else if (result.error) setHint(result.error);
          });
        }}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-3 border-b border-line bg-panel px-3 py-1.5">
          <p className="truncate text-sm text-muted">{historyNote || hint}</p>
          {gearBar ? null : <p className="shrink-0 text-xs text-muted">Right-click the canvas to add gear.</p>}
          {titleLine ? <p className="truncate text-xs text-muted">{titleLine}</p> : null}
        </div>
        {pendingGroup ? (
          <form
            onSubmit={commitGroup}
            className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2"
          >
            <label className="text-sm">
              Group name
              <input
                className="ml-2 rounded-full border border-line bg-paper px-3 py-1 text-ink outline-none"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                autoFocus
              />
            </label>
            <button type="submit" className="text-sm font-semibold">
              Save group
            </button>
            <button type="button" className="text-sm text-muted" onClick={() => setPendingGroup(null)}>
              Cancel
            </button>
          </form>
        ) : null}
        {systemFor ? (
          <form
            onSubmit={(event) => void commitSystem(event)}
            className="shrink-0 border-b border-line bg-panel p-4"
          >
            <p className="text-sm font-semibold">Save group as a system</p>
            <p className="mt-1 text-xs text-muted">
              Connections cabled inside the group start unchecked. The system places as one box and counts as one on the pull list.
            </p>
            <label className="mt-3 block text-sm">
              Name
              <input
                className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink outline-none"
                value={systemName}
                onChange={(event) => setSystemName(event.target.value)}
              />
            </label>
            <ul className="mt-3 max-h-48 space-y-2 overflow-auto">
              {systemPorts.map((port) => (
                <li key={port.key}>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={port.expose}
                      onChange={(event) =>
                        setSystemPorts((current) =>
                          current.map((item) => (item.key === port.key ? { ...item, expose: event.target.checked } : item)),
                        )
                      }
                    />
                    <span>
                      {port.unitId} {port.label}
                      <span className="block text-xs text-muted">
                        {port.direction} · {port.signal}
                        {port.internal ? " · cabled inside" : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {systemError ? <p className="mt-2 text-sm text-danger">{systemError}</p> : null}
            <div className="mt-3 flex gap-3">
              <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper" disabled={systemBusy}>
                {systemBusy ? "Saving…" : "Save system"}
              </button>
              <button type="button" className="text-sm text-muted" onClick={() => setSystemFor(null)}>
                Cancel
              </button>
            </div>
          </form>
        ) : null}
        <div className={`flex min-h-0 flex-1 ${dockSide === "side" ? "flex-row" : "flex-col"}`}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={canvasFrame} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {nodes.length === 0 && sheet === "draw" ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
            <div className="pointer-events-auto max-w-md">
              <EmptyState title="No gear on this show yet">
                <p>{HELP.emptyCanvas}</p>
                <div className="mt-3 flex justify-center gap-2">
                  <Button onClick={() => setLibraryOpen(true)}>Open library</Button>
                  <Button variant="primary" onClick={() => setPaletteOpen(true)}>Devices</Button>
                </div>
              </EmptyState>
            </div>
          </div>
        ) : null}
        <div className="absolute inset-0" onPointerDownCapture={onCanvasPointerDown} onClickCapture={onCanvasClickCapture}>
          <RouteContext.Provider value={routes}>
          <RouteBoxContext.Provider value={boxes}>
          <ReactFlow
            edgeTypes={edgeTypes}
            colorMode="dark"
            nodes={nodes}
            edges={edges.map((edge) =>
              activeEdges.includes(edge.id)
                ? { ...edge, animated: true, style: { ...edge.style, strokeWidth: 4 } }
                : edge,
            )}
            nodesDraggable={!readOnly}
            nodesConnectable={!readOnly}
            edgesReconnectable={!readOnly}
            onNodesChange={(changes) =>
              onNodesChange(
                readOnly ? changes.filter((change) => change.type === "select" || change.type === "dimensions") : changes,
              )
            }
            onEdgesChange={(changes) =>
              onEdgesChange(readOnly ? changes.filter((change) => change.type === "select") : changes)
            }
            onConnect={readOnly ? undefined : onConnect}
            isValidConnection={isValidConnection}
            nodeTypes={nodeTypes}
            connectionLineType={cableStyle === "square" ? ConnectionLineType.Step : ConnectionLineType.Bezier}
            connectionLineComponent={cableStyle === "square" ? JackConnectionLine : undefined}
            onNodeDoubleClick={(_, node) => openInside(node)}
            onInit={(instance) => {
              flowRef.current = instance;
            }}
            onNodesDelete={(deleted) => {
              const ids = new Set(deleted.map((node) => node.id));
              setEdges((current) => current.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target)));
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (readOnly) return;
              const flow = flowRef.current;
              if (!flow) return;
              const point = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
              const catalogId = event.dataTransfer.getData("text/catalog-id");
              if (catalogId) {
                void adoptCatalogDevice({ data: catalogId }).then((result) => {
                  if (result.equipment) place(result.equipment, point);
                  else if (result.error) setHint(result.error);
                });
                return;
              }
              const id = Number(event.dataTransfer.getData("text/gear-id"));
              const item = catalog.equipment.find((row) => row.id === id);
              if (!item) return;
              place(item, point);
            }}
            onPaneContextMenu={(event) => {
              event.preventDefault();
              const flow = flowRef.current;
              if (!flow) return;
              const point = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
              setMenu({
                kind: "pane",
                x: event.clientX,
                y: event.clientY,
                flowX: point.x,
                flowY: point.y,
                origin: `pane-${Date.now()}`,
              });
            }}
            onNodeContextMenu={(event, node) => {
              event.preventDefault();
              if (event.ctrlKey && !event.metaKey && !isMacPlatform()) return;
              const selected = nodes.filter((item) => item.selected);
              const keep = selected.length > 1 && selected.some((item) => item.id === node.id);
              const ids = keep ? selected.map((item) => item.id) : [node.id];
              if (!keep) setNodes((current) => current.map((item) => ({ ...item, selected: item.id === node.id })));
              const gear = node.data.unitId || node.data.model || "Gear";
              showPatch(keep ? `${ids.length} boxes` : gear, ids, event.clientX, event.clientY, true);
            }}
            onEdgeContextMenu={(event, edge) => {
              event.preventDefault();
              setEdges((current) => current.map((item) => ({ ...item, selected: item.id === edge.id })));
              setMenu({ kind: "edge", x: event.clientX, y: event.clientY, edgeId: edge.id });
            }}
            onPaneClick={() => setMenu(null)}
            onNodeClick={onNodePointerClick}
            fitView
            minZoom={0.05}
            maxZoom={2}
            deleteKeyCode={["Backspace", "Delete"]}
            selectionKeyCode={null}
            selectionOnDrag={false}
            multiSelectionKeyCode={null}
            panOnDrag={[1]}
            panActivationKeyCode="Space"
            zoomOnScroll
          >
            <JackProbe onChange={onMeasuredJacks} />
            <Background gap={18} size={1} color="#3a362f" />
            {mapSlot
              ? createPortal(
                  <MiniMap
                    pannable
                    zoomable
                    ariaLabel="Drawing map"
                    bgColor="var(--color-paper)"
                    nodeColor="var(--color-ink)"
                    maskColor="color-mix(in srgb, var(--color-ink) 18%, transparent)"
                    style={{ width: viewportWidth >= 640 ? 176 : 144, height: viewportWidth >= 640 ? 112 : 96 }}
                  />,
                  mapSlot,
                )
              : null}
            <ViewportPortal>
              {showGroups.map((group) => {
                const members = nodes.filter((node) => group.nodeIds.includes(node.id));
                if (members.length === 0) return null;
                const frame = groupFrame(members);
                return (
                  <div
                    key={group.id}
                    className="pointer-events-none rounded-xl border-2 border-dashed border-[#a8a296]"
                    style={{ position: "absolute", left: frame.x, top: frame.y, width: frame.w, height: frame.h }}
                  >
                    <span
                      className="absolute max-w-[calc(100%-1rem)] truncate text-[11px] font-semibold tracking-wide text-ink"
                      style={{ left: 8, top: GROUP_LABEL_INSET, lineHeight: "16px" }}
                      title={group.name}
                    >
                      {group.name}
                    </span>
                  </div>
                );
              })}
              {draft ? (
                <div
                  className="pointer-events-none rounded-sm border border-[#e7e5e4] bg-[#e7e5e4]/15"
                  style={{
                    position: "absolute",
                    zIndex: 1000,
                    left: normalize(draft).x,
                    top: normalize(draft).y,
                    width: normalize(draft).w,
                    height: normalize(draft).h,
                  }}
                />
              ) : null}
            </ViewportPortal>
          </ReactFlow>
          </RouteBoxContext.Provider>
          </RouteContext.Provider>
        </div>
        {sheet !== "draw" ? (
          <ListSheet
            kind={sheet}
            title={title}
            onTitle={(next) => setTitle(next)}
            rows={sheet === "patch" ? patch : pull}
            cableRows={sheet === "pull" ? pullCables : undefined}
            show={name}
            printPatch={patch}
            printCables={pullCables}
            filename={sheet === "patch" ? patchSlug : `${fileSlug}-pull.csv`}
            focusLabel={sheet === "patch" ? patchFocus?.label : undefined}
            onClearFocus={() => setPatchFocus(null)}
            nodes={nodes}
            onPatch={applyCableChange}
            onCable={applyCableSpec}
            onApplyCsv={applyCableFile}
            issues={sheet === "patch" ? patchIssues(nodes, edges) : []}
            patchJson={JSON.stringify(patchDocument(name, patchConnections(nodes, edges, lineTemplate, title.location)), null, 2)}
            patchCsv={connectionsToCsv(patchConnections(nodes, edges, lineTemplate, title.location))}
            lineTemplate={lineTemplate}
            usingShowOverride={showTemplate != null}
            patchSamples={patchSamples}
            onSaveShowTemplate={(next) => {
              setShowTemplate(next);
              setHint(next ? "This show has its own patch line." : "This show uses your account patch line.");
            }}
            onSaveAccountTemplate={async (next) => {
              const saved = await savePatchTemplate({ data: next });
              setAccountTemplate(saved.template);
              setHint("Saved as your default patch line.");
            }}
            onImportJson={(text) => {
              let raw: unknown;
              try {
                raw = JSON.parse(text);
              } catch {
                setHint("That patch file is not JSON.");
                return;
              }
              const parsed = parsePatchDocument(raw);
              if (parsed.error || !parsed.document) {
                setHint(parsed.error ?? "That patch file could not be read.");
                return;
              }
              const byId = new Map(parsed.document.connections.map((connection) => [connection.id, connection]));
              setEdges((current) =>
                current.map((edge) => {
                  const connection = byId.get(edge.id);
                  if (!connection || !edge.data) return edge;
                  return {
                    ...edge,
                    data: {
                      ...edge.data,
                      signalFormat: connection.signalFormat,
                      label: connection.cableLabel,
                      notes: connection.notes,
                      length: connection.cableLength,
                      cableType: connection.cableType,
                    },
                  };
                }),
              );
              setHint(`Applied ${parsed.document.connections.length} connections from the patch file.`);
            }}
            onClose={() => setSheet("draw")}
          />
        ) : null}
        {patchPop ? (
          <PatchPop
            avoid={pinGuard}
            pop={patchPop}
            rows={patchRows(
              nodes,
              edges.filter((edge) => patchPop.nodeIds.includes(edge.source) || patchPop.nodeIds.includes(edge.target)),
              lineTemplate,
              title.location,
            )}
            filename={`${fileSlug}-${slugName(patchPop.label)}-patch.csv`}
            onOpen={() => openPatchPage(patchPop.label, patchPop.nodeIds)}
            onEdit={
              patchPop.nodeIds.length === 1
                ? () => openBoxEditor(patchPop.nodeIds[0])
                : undefined
            }
            onRemove={patchPop.canRemove ? () => removeIds(patchPop.nodeIds, []) : undefined}
            onClose={() => setPatchPop(null)}
          />
        ) : null}
        {menu?.kind === "pane" ? (
          <GearMenu
            avoid={pinGuard}
            menu={menu}
            equipment={catalog.equipment}
            onClose={() => setMenu(null)}
            onPick={(item) => {
              place(item, { x: menu.flowX, y: menu.flowY }, menu.origin);
            }}
          />
        ) : null}
        {menu?.kind === "node" ? (
          <FixedMenu avoid={pinGuard} x={menu.x} y={menu.y} title={selectedNodes.length > 1 ? `${selectedNodes.length} boxes` : "This box"}>
            {selectedNodes.length > 1 ? (
              <>
                <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper" onClick={() => { startGroup(); setMenu(null); }}>
                  Group this selection
                </button>
                <button
                  type="button"
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
                  onClick={() => showPatch(`${selectedNodes.length} boxes`, selectedNodes.map((node) => node.id), menu.x, menu.y)}
                >
                  Patch list for this selection
                </button>
                <button
                  type="button"
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-danger hover:bg-paper"
                  onClick={() => removeIds(selectedNodes.map((node) => node.id), [])}
                >
                  Remove this section
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
                  onClick={() => openBoxEditor(menu.nodeId)}
                >
                  Edit box
                </button>
                <button
                  type="button"
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
                  onClick={() => {
                    const node = nodes.find((item) => item.id === menu.nodeId);
                    showPatch(node?.data.unitId || node?.data.model || "Gear", [menu.nodeId], menu.x, menu.y);
                  }}
                >
                  Patch list
                </button>
                <button
                  type="button"
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-danger hover:bg-paper"
                  onClick={() => removeIds([menu.nodeId], [])}
                >
                  Remove from drawing
                </button>
              </>
            )}
          </FixedMenu>
        ) : null}
        {menu?.kind === "edge" ? (
          <EdgeMenu
            avoid={pinGuard}
            menu={menu}
            edge={edges.find((edge) => edge.id === menu.edgeId) ?? null}
            onChange={(patch) => patchEdge(menu.edgeId, patch)}
            onRemove={() => removeIds([], [menu.edgeId])}
            onClose={() => setMenu(null)}
          />
        ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line bg-panel px-3 py-2 text-ink">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Zoom in" className="rounded-md border border-line px-2 py-1 text-sm" onClick={() => flowRef.current?.zoomIn()}>+</button>
              <button type="button" aria-label="Zoom out" className="rounded-md border border-line px-2 py-1 text-sm" onClick={() => flowRef.current?.zoomOut()}>−</button>
              <button type="button" aria-label="Fit drawing" className="rounded-md border border-line px-2 py-1 text-xs" onClick={() => flowRef.current?.fitView()}>Fit</button>
            </div>
            {showGroups.map((group) => (
              <div key={group.id} className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded-full border border-line px-2 py-1 text-xs font-semibold"
                  onClick={() => {
                    setShowGroups((current) => current.filter((item) => item.id !== group.id));
                    setHint(`${group.name} ungrouped. The boxes stay.`);
                  }}
                >
                  {group.name} · ungroup
                </button>
                <button type="button" className="rounded-full border border-line px-2 py-1 text-xs" onClick={(event) => showPatch(group.name, group.nodeIds, event.clientX, event.clientY)}>
                  Patch list
                </button>
                <button type="button" className="rounded-full border border-line px-2 py-1 text-xs" onClick={() => openSystem(group)}>
                  Save as system
                </button>
              </div>
            ))}
            <span ref={attrAnchor} className="inline-block h-4 w-16 shrink-0" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            {drawingId != null && !readOnly ? (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Delete this drawing? It will not come back.</span>
                  <button
                    type="button"
                    className="font-semibold text-danger"
                    onClick={() => {
                      const id = drawingId;
                      setConfirmDelete(false);
                      void onDelete(id);
                    }}
                  >
                    Delete
                  </button>
                  <button type="button" className="text-muted" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="text-xs text-muted underline underline-offset-4" onClick={() => setConfirmDelete(true)}>
                  Delete drawing
                </button>
              )
            ) : (
              <span className="text-xs text-muted">Drawing map</span>
            )}
          </div>
          <div
            ref={setMapSlot}
            className="drawing-map relative h-24 w-36 shrink-0 overflow-hidden rounded-lg border border-line bg-paper sm:h-28 sm:w-44"
          />
        </div>
        </div>
        {active && sheet === "draw" ? (
          <InstanceDock
            side={dockSide}
            manufacturer={active.data.manufacturer}
            model={active.data.model}
            kind={active.data.kind}
            custom={Boolean(active.data.custom) || active.data.kind === "system"}
            unitId={active.data.unitId}
            ip={active.data.ip}
            notes={active.data.specialNotes}
            readOnly={readOnly}
            onEdit={readOnly ? undefined : () => openBuilder(active.data.equipmentId, true)}
            onDuplicate={readOnly ? undefined : () => openBuilder(active.data.equipmentId, false)}
            onUnitId={(unitId) => {
              patchNode(active.id, { unitId });
              const clash = nodes.some((node) => node.id !== active.id && node.data.unitId === unitId && unitId.trim());
              if (clash) setHint(`${unitId} is already used on this drawing.`);
            }}
            onIp={(ip) => patchNode(active.id, { ip })}
            onNotes={(specialNotes) => patchNode(active.id, { specialNotes })}
          />
        ) : null}
        </div>
      </div>
    </div>
  );
}

function sheetDevices(nodes: EquipmentNode[]): SheetDevice[] {
  return nodes.map((node) => ({
    id: node.id,
    unitId: node.data.unitId,
    manufacturer: node.data.manufacturer,
    model: node.data.model,
    deviceType: node.data.deviceType,
    notes: node.data.specialNotes,
    pins: node.data.pins,
  }));
}

function sheetCables(edges: CableEdge[]): SheetCable[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    signal: edge.data?.signal,
    cableType: edge.data?.cableType,
    length: edge.data?.length,
    throwdown: edge.data?.throwdown,
  }));
}

function patchConnections(
  nodes: EquipmentNode[],
  edges: CableEdge[],
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): PatchConnection[] {
  const devices = sheetDevices(nodes);
  const cables = sheetCables(edges);
  return edges.map((edge, index) => {
    const source = nodes.find((node) => node.id === edge.source);
    const target = nodes.find((node) => node.id === edge.target);
    const from = source?.data.pins.find((pin) => pin.id === edge.sourceHandle);
    const to = target?.data.pins.find((pin) => pin.id === edge.targetHandle);
    return {
      id: edge.id,
      sourceDevice: source?.data.unitId || edge.source,
      sourcePort: edge.sourceHandle ?? "",
      sourceJack: jackName(from),
      destinationDevice: target?.data.unitId || edge.target,
      destinationPort: edge.targetHandle ?? "",
      destinationJack: jackName(to),
      signalType: from?.signal || edge.data?.signal || "",
      signalFormat: edge.data?.signalFormat ?? "",
      cableType: edge.data?.cableType ?? "",
      cableLength: edge.data?.length ?? "",
      cableLabel: edge.data?.label ?? "",
      notes: edge.data?.notes ?? "",
      line: connectionLine(devices, cables[index] ?? { id: edge.id, source: edge.source, target: edge.target }, template, location),
    };
  });
}

function patchIssues(nodes: EquipmentNode[], edges: CableEdge[]): string[] {
  const ports: PatchPort[] = [];
  for (const node of nodes) {
    for (const pin of node.data.pins) {
      ports.push({
        deviceId: node.data.unitId || node.id,
        portId: pin.id ?? "",
        name: jackName(pin),
        signal: pin.signal,
        direction: pin.direction === "output" ? "output" : "input",
        caution: jackCaution(pin),
      });
    }
  }
  return validatePatch(patchConnections(nodes, edges), ports).map((issue) => issue.message);
}

function patchRows(
  nodes: EquipmentNode[],
  edges: CableEdge[],
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): string[][] {
  return patchSheetRows(sheetDevices(nodes), sheetCables(edges), template, location);
}

function parseSystemGraph(raw: string | undefined) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      nodes?: { id: string; equipmentId: number; unitId: string; ip: string; specialNotes: string; x: number; y: number }[];
      edges?: { id: string; source: string; target: string; sourceHandle: string; targetHandle: string; length: string; notes: string; cableType?: string; throwdown?: string }[];
      ports?: { id: string; nodeId: string; pinId: string }[];
    };
    if (!parsed || !Array.isArray(parsed.nodes)) return null;
    return {
      nodes: parsed.nodes,
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      ports: Array.isArray(parsed.ports) ? parsed.ports : [],
    };
  } catch {
    return null;
  }
}

function PatchPop({
  pop,
  rows,
  filename,
  avoid,
  onOpen,
  onEdit,
  onRemove,
  onClose,
}: {
  pop: { x: number; y: number; label: string };
  rows: string[][];
  filename: string;
  avoid: ScreenRect | null;
  onOpen: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const point = menuPoint(pop.x, pop.y, 420, 360, avoid);
  const body = rows.slice(1);
  return (
    <div
      className="fixed z-40 w-[28rem] max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-panel p-3 shadow-lg"
      style={point}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button type="button" className="w-full text-left" onClick={onOpen}>
        <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Patch list</p>
        <p className="text-sm font-semibold">{pop.label}</p>
        <p className="text-xs text-muted">{body.length} cable{body.length === 1 ? "" : "s"}. Click to open this page under Patch.</p>
      </button>
      <div className="mt-2 max-h-52 overflow-auto rounded-lg border border-line">
        {body.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted">No cables on this gear.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <tbody>
              {body.slice(0, 12).map((row) => (
                <tr key={row[PATCH_COLUMNS.cableId] || row[PATCH_COLUMNS.connection]} className="border-t border-line first:border-t-0">
                  <td className="px-2 py-1">{row[PATCH_COLUMNS.connection]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-paper" onClick={onOpen}>
          Open patch page
        </button>
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold" onClick={() => downloadCsv(filename, rows)}>
          Download CSV
        </button>
        {onEdit ? (
          <button
            type="button"
            className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onEdit();
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            Edit box
          </button>
        ) : null}
        {onRemove ? (
          <button type="button" className="text-xs text-danger" onClick={onRemove}>
            Remove
          </button>
        ) : null}
        <button type="button" className="text-xs text-muted" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function pullRows(nodes: EquipmentNode[]): string[][] {
  const map = new Map<string, { model: string; ids: string[] }>();
  for (const node of nodes) {
    const key = `${node.data.manufacturer}\0${node.data.model}`;
    const row = map.get(key) ?? { model: node.data.model, ids: [] };
    row.ids.push(node.data.unitId || node.id);
    map.set(key, row);
  }
  const list = [...map.values()].sort((a, b) => b.ids.length - a.ids.length || a.model.localeCompare(b.model));
  return [["Quantity", "Model", "Unit IDs"], ...list.map((row) => [String(row.ids.length), row.model, row.ids.join(", ")])];
}

function pullCableRows(
  nodes: EquipmentNode[],
  edges: CableEdge[],
  template: PatchLineTemplate = DEFAULT_PATCH_TEMPLATE,
  location = "",
): string[][] {
  return cablePullRows(sheetDevices(nodes), sheetCables(edges), template, location);
}

function ListSheet({
  kind,
  title,
  onTitle,
  rows,
  filename,
  onClose,
  focusLabel,
  onClearFocus,
  nodes,
  onPatch,
  onCable,
  onApplyCsv,
  onImportJson,
  issues = [],
  patchJson,
  patchCsv,
  cableRows,
  show,
  printPatch,
  printCables,
  lineTemplate,
  usingShowOverride,
  patchSamples,
  onSaveShowTemplate,
  onSaveAccountTemplate,
}: {
  kind: "patch" | "pull";
  title: DrawingTitle;
  onTitle: (title: DrawingTitle) => void;
  rows: string[][];
  filename: string;
  onClose: () => void;
  focusLabel?: string;
  onClearFocus?: () => void;
  nodes?: EquipmentNode[];
  onPatch?: (edgeId: string, field: PatchField, value: string) => void;
  onCable?: (edgeId: string, spec: { cableType: string; length: string; throwdown: string }) => void;
  onApplyCsv?: (text: string) => void;
  onImportJson?: (text: string) => void;
  issues?: string[];
  patchJson?: string;
  patchCsv?: string;
  cableRows?: string[][];
  show: string;
  printPatch: string[][];
  printCables: string[][];
  lineTemplate?: PatchLineTemplate;
  usingShowOverride?: boolean;
  patchSamples?: PatchSample[];
  onSaveShowTemplate?: (template: PatchLineTemplate | null) => void;
  onSaveAccountTemplate?: (template: PatchLineTemplate) => Promise<void> | void;
}) {
  const header = rows[0] ?? [];
  const source = rows.slice(1);
  const [sort, setSort] = useState<{ index: number; dir: "asc" | "desc" }>({ index: 0, dir: "asc" });
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [preview, setPreview] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const body = [...source].sort((a, b) => compareCells(a[sort.index] ?? "", b[sort.index] ?? "") * (sort.dir === "asc" ? 1 : -1));
  const noteAt = header.indexOf("Note");
  const listed = flaggedOnly && kind === "patch" && noteAt >= 0 ? body.filter((row) => (row[noteAt] ?? "").trim()) : body;
  const cableHeader = cableRows?.[0] ?? [];
  const cableNote = cableHeader.indexOf("Note");
  const cableListed = (cableRows ?? []).slice(1).filter((row) => !flaggedOnly || cableNote < 0 || (row[cableNote] ?? "").trim());
  const collapsed = collapseWarnings(issues);
  const printedPatch = flaggedOnly ? rowsWithNote(printPatch) : printPatch;
  const printedCables = flaggedOnly ? rowsWithNote(printCables) : printCables;

  function toggleSort(index: number) {
    setSort((current) =>
      current.index === index ? { index, dir: current.dir === "asc" ? "desc" : "asc" } : { index, dir: "asc" },
    );
  }

  return (
    <div className="absolute inset-0 z-20 overflow-auto bg-paper/95 p-4">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{kind === "patch" ? (focusLabel ? `Patch · ${focusLabel}` : "Patch") : "Pull list"}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            {kind === "patch"
              ? "Each cable is one line: the box it leaves, the jack, the signal in parentheses, then the box it hits. A note means that jack is unverified or its count was never stated."
              : "Quantity is how many of that model are on the drawing. The cable pull under it uses the same jack names. A system counts as one, not the boxes inside it."}
          </p>
          {collapsed.length ? (
            <ul className="mt-2 max-w-xl space-y-1 text-sm text-danger">
              {collapsed.slice(0, 12).map((issue) => (
                <li key={issue.text}>{warningLine(issue)}</li>
              ))}
              {collapsed.length > 12 ? <li>{collapsed.length - 12} more</li> : null}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {kind === "patch" && onApplyCsv ? (
            <label className="cursor-pointer rounded-full border border-line px-4 py-2 text-sm">
              Apply CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void file.text().then((text) => onApplyCsv(text));
                  event.target.value = "";
                }}
              />
            </label>
          ) : null}
          <button
            type="button"
            className={`rounded-full px-4 py-2 text-sm font-semibold ${flaggedOnly ? "bg-ink text-paper" : "border border-line"}`}
            onClick={() => setFlaggedOnly((current) => !current)}
          >
            {flaggedOnly ? "All cables" : "Flagged only"}
          </button>
          <button type="button" className="rounded-full border border-line px-4 py-2 text-sm" onClick={() => setPreview(true)}>
            Print
          </button>
          {kind === "patch" && lineTemplate && onSaveShowTemplate ? (
            <button
              type="button"
              className={`rounded-full px-4 py-2 text-sm font-semibold ${formatOpen ? "bg-ink text-paper" : "border border-line"}`}
              onClick={() => setFormatOpen((current) => !current)}
            >
              Line format
            </button>
          ) : null}
          {focusLabel && onClearFocus ? (
            <button type="button" className="rounded-full border border-line px-4 py-2 text-sm" onClick={onClearFocus}>
              Whole drawing
            </button>
          ) : null}
          <button
            type="button"
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
            onClick={() =>
              downloadCsv(
                filename,
                cableRows && cableRows.length > 1 ? [header, ...body, [], ...cableRows] : [header, ...body],
              )
            }
          >
            Download CSV
          </button>
          {patchJson ? (
            <button
              type="button"
              className="rounded-full border border-line px-4 py-2 text-sm"
              onClick={() => downloadText(filename.replace(/\.csv$/, "") + ".json", patchJson, "application/json")}
            >
              Download JSON
            </button>
          ) : null}
          {onImportJson ? (
            <label className="cursor-pointer rounded-full border border-line px-4 py-2 text-sm">
              Import JSON
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void file.text().then((text) => onImportJson(text));
                  event.target.value = "";
                }}
              />
            </label>
          ) : null}
          {patchCsv ? (
            <button
              type="button"
              className="rounded-full border border-line px-4 py-2 text-sm"
              onClick={() => downloadText(filename.replace(/\.csv$/, "") + "-connections.csv", patchCsv, "text/csv")}
            >
              Connection CSV
            </button>
          ) : null}
        </div>
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-5">
        {(
          [
            ["event", "Event"],
            ["location", "Location"],
            ["date", "Date"],
            ["drawnBy", "Drawn by"],
            ["version", "Version"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="text-xs text-muted">
            {label}
            <input
              className="mt-1 w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm text-ink outline-none"
              value={title[key]}
              onChange={(event) => onTitle({ ...title, [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      {formatOpen && lineTemplate && onSaveShowTemplate ? (
        <div className="mb-4">
          <PatchTemplateEditor
            template={lineTemplate}
            samples={patchSamples ?? []}
            usingShowOverride={usingShowOverride}
            onSaveShow={onSaveShowTemplate}
            onSaveDefault={onSaveAccountTemplate}
            onUseDefault={usingShowOverride ? () => onSaveShowTemplate(null) : undefined}
          />
        </div>
      ) : null}
      {listed.length === 0 ? (
        <p className="text-sm text-muted">
          {flaggedOnly && kind === "patch" ? "No flagged cables." : kind === "patch" ? "No cables yet." : "Nothing placed yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-panel text-xs tracking-[0.12em] text-muted uppercase">
              <tr>
                {header.map((cell, index) =>
                    cell === "Cable ID" ? null : (
                    <th key={`${cell}-${index}`} className="px-3 py-2 font-semibold">
                      <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleSort(index)}>
                        {cell}
                        <span aria-hidden="true">{sort.index === index ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}</span>
                      </button>
                    </th>
                    ),
                  )}
              </tr>
            </thead>
            <tbody>
              {listed.map((row, index) => (
                <tr key={index} className="border-t border-line">
                  {row.map((cell, cellIndex) =>
                      header[cellIndex] === "Cable ID" ? null : (
                      <td key={cellIndex} className={`px-3 py-2 align-top ${header[cellIndex] === "Connection" ? "whitespace-nowrap" : ""} ${header[cellIndex] === "Note" && cell ? "text-danger" : ""}`}>
                        {kind === "patch" && onPatch && nodes ? (
                          <PatchCell row={row} index={cellIndex} nodes={nodes} onPatch={onPatch} onCable={onCable} />
                        ) : (
                          cell
                        )}
                      </td>
                      ),
                    )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cableRows ? (
        <div className="mt-8">
          <h3 className="text-base font-semibold">Cable pull</h3>
          <p className="mt-1 max-w-xl text-sm text-muted">
            One row per run. The jack names match the drawing, and a note marks an unverified or unknown-count port.
          </p>
          {cableListed.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{flaggedOnly ? "No flagged cables." : "No cables yet."}</p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="bg-panel text-xs tracking-[0.12em] text-muted uppercase">
                  <tr>
                    {cableRows[0].map((cell) => (
                      <th key={cell} className="px-3 py-2 font-semibold">{cell}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cableListed.map((row, index) => (
                    <tr key={index} className="border-t border-line">
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className={`px-3 py-2 align-top ${cableRows[0][cellIndex] === "Connection" ? "whitespace-nowrap" : ""} ${cableRows[0][cellIndex] === "Note" && cell ? "text-danger" : ""}`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
      {preview ? (
        <ShopPrint
          show={show}
          title={title}
          warnings={collapsed}
          patch={printedPatch}
          cables={printedCables}
          flaggedOnly={flaggedOnly}
          onClose={() => setPreview(false)}
        />
      ) : null}
    </div>
  );
}

function PatchCell({
  row,
  index,
  nodes,
  onPatch,
  onCable,
}: {
  row: string[];
  index: number;
  nodes: EquipmentNode[];
  onPatch: (edgeId: string, field: PatchField, value: string) => void;
  onCable?: (edgeId: string, spec: { cableType: string; length: string; throwdown: string }) => void;
}) {
  const edgeId = row[PATCH_COLUMNS.cableId] ?? "";
  const source = nodes.find((node) => node.data.unitId === row[PATCH_COLUMNS.sourceUnit]);
  const target = nodes.find((node) => node.data.unitId === row[PATCH_COLUMNS.destUnit]);
  if (index === PATCH_COLUMNS.connection) return <>{row[index]}</>;
  if (index === PATCH_COLUMNS.sourceUnit || index === PATCH_COLUMNS.destUnit) {
    const field = index === PATCH_COLUMNS.sourceUnit ? "sourceUnit" : "destUnit";
    const current = index === PATCH_COLUMNS.sourceUnit ? source : target;
    return (
      <select
        className="w-full min-w-28 rounded-lg border border-line bg-paper px-2 py-1 text-ink"
        value={current?.id ?? ""}
        onChange={(event) => onPatch(edgeId, field, event.target.value)}
      >
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.data.unitId || node.data.model}
          </option>
        ))}
      </select>
    );
  }
  if (index === PATCH_COLUMNS.sourceJack || index === PATCH_COLUMNS.destJack) {
    const field = index === PATCH_COLUMNS.sourceJack ? "from" : "to";
    const box = index === PATCH_COLUMNS.sourceJack ? source : target;
    const pins = box?.data.pins.filter((pin) => pin.direction === (field === "from" ? "output" : "input")) ?? [];
    return (
      <select
        className="w-full min-w-28 rounded-lg border border-line bg-paper px-2 py-1 text-ink"
        value={row[index]}
        onChange={(event) => onPatch(edgeId, field, event.target.value)}
      >
        {pins.map((pin) => (
          <option key={pin.id} value={pin.label}>
            {pin.label}
          </option>
        ))}
      </select>
    );
  }
  if (index === PATCH_COLUMNS.cable) return <CableAssign row={row} onCable={onCable} />;
  return <>{row[index]}</>;
}

function CableAssign({
  row,
  onCable,
}: {
  row: string[];
  onCable?: (edgeId: string, spec: { cableType: string; length: string; throwdown: string }) => void;
}) {
  const edgeId = row[PATCH_COLUMNS.cableId] ?? "";
  const parts = (row[PATCH_COLUMNS.cable] ?? "").split(" · ").map((part) => part.trim()).filter(Boolean);
  const length = parts.find((part) => (CABLE_LENGTHS as readonly string[]).includes(part)) ?? "";
  const throwdown = parts.find((part) => (THROWDOWNS as readonly string[]).includes(part)) ?? "";
  const cableType = parts.filter((part) => part !== length && part !== throwdown).join(" · ");
  const signal = row[PATCH_COLUMNS.sourceSignal] || "";
  function set(next: { cableType: string; length: string; throwdown: string }) {
    onCable?.(edgeId, next.cableType ? next : { cableType: "", length: "", throwdown: "" });
  }
  return (
    <div className="flex min-w-36 flex-col gap-1">
      <select
        aria-label="Cable type"
        className="w-full rounded-lg border border-line bg-paper px-2 py-1 text-ink"
        value={cableType}
        onChange={(event) => set({ cableType: event.target.value, length, throwdown: event.target.value === "Fiber" ? throwdown : "" })}
      >
        <option value="">No cable</option>
        {signal ? <option value={signal}>{signal}</option> : null}
        {signal !== "Fiber" ? <option value="Fiber">Fiber</option> : null}
      </select>
      {cableType ? (
        <select
          aria-label="Cable length"
          className="w-full rounded-lg border border-line bg-paper px-2 py-1 text-ink"
          value={length}
          onChange={(event) => set({ cableType, length: event.target.value, throwdown })}
        >
          <option value="">Length</option>
          {CABLE_LENGTHS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      ) : null}
      {cableType === "Fiber" ? (
        <select
          aria-label="Throw-down"
          className="w-full rounded-lg border border-line bg-paper px-2 py-1 text-ink"
          value={throwdown}
          onChange={(event) => set({ cableType, length, throwdown: event.target.value })}
        >
          <option value="">No throw-down</option>
          {THROWDOWNS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

function compareCells(left: string, right: string) {
  const ln = Number(left);
  const rn = Number(right);
  if (left.trim() !== "" && right.trim() !== "" && Number.isFinite(ln) && Number.isFinite(rn)) return ln - rn;
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

function isMacPlatform() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

function pickSelection(mode: MarqueeMode, snapshot: Set<string>, hit: string[]) {
  if (mode === "replace") return new Set(hit);
  const next = new Set(snapshot);
  if (mode === "add") {
    for (const id of hit) next.add(id);
    return next;
  }
  for (const id of hit) {
    if (snapshot.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}

function toggled(snapshot: Set<string>, id: string) {
  const next = new Set(snapshot);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

function normalize(box: { x1: number; y1: number; x2: number; y2: number }) {
  return {
    x: Math.min(box.x1, box.x2),
    y: Math.min(box.y1, box.y2),
    w: Math.abs(box.x2 - box.x1),
    h: Math.abs(box.y2 - box.y1),
  };
}

function overlaps(node: EquipmentNode, box: { x: number; y: number; w: number; h: number }) {
  const size = nodeBox(node);
  return node.position.x < box.x + box.w && node.position.x + size.width > box.x && node.position.y < box.y + box.h && node.position.y + size.height > box.y;
}

function groupFrame(members: EquipmentNode[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of members) {
    const size = nodeBox(node);
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + size.width);
    maxY = Math.max(maxY, node.position.y + size.height);
  }
  return groupFrameBox(minX, minY, maxX, maxY);
}

function menuPoint(x: number, y: number, width = 280, height = 280, avoid: ScreenRect | null = null) {
  if (typeof window === "undefined") return { left: x, top: y };
  return placeClearOf(x, y, width, height, window.innerWidth, window.innerHeight, avoid, headerBottom() + 8);
}

/** Bottom edge of the sticky app header, published by AppShell as --app-header-h. */
function headerBottom() {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-header-h"));
  return Number.isFinite(value) ? value : 0;
}

function FixedMenu({ x, y, title, avoid, children }: { x: number; y: number; title: string; avoid: ScreenRect | null; children: ReactNode }) {
  const point = menuPoint(x, y, 240, 160, avoid);
  return (
    <div
      className="fixed z-40 w-60 rounded-xl border border-line bg-panel p-2 shadow-lg"
      style={point}
      onContextMenu={(event) => event.preventDefault()}
    >
      <p className="px-2 py-1 text-xs font-semibold tracking-[0.14em] text-muted uppercase">{title}</p>
      {children}
    </div>
  );
}

function EdgeMenu({
  menu,
  edge,
  avoid,
  onChange,
  onRemove,
  onClose,
}: {
  menu: { x: number; y: number };
  edge: CableEdge | null;
  avoid: ScreenRect | null;
  onChange: (patch: Partial<CableData>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const point = menuPoint(menu.x, menu.y, 260, 240, avoid);
  if (!edge) return null;
  return (
    <div
      className="fixed z-40 w-64 rounded-xl border border-line bg-panel p-3 shadow-lg"
      style={point}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">This cable</p>
        <button type="button" className="text-xs text-muted" onClick={onClose}>
          Close
        </button>
      </div>
      <label className="mt-2 block text-sm">
        Cable
        <select
          className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink outline-none"
          value={edge.data?.cableType ?? ""}
          onChange={(event) =>
            onChange({
              cableType: event.target.value,
              throwdown: event.target.value === "Fiber" ? (edge.data?.throwdown ?? "") : "",
              length: event.target.value ? (edge.data?.length ?? "") : "",
            })
          }
        >
          <option value="">No cable</option>
          {edge.data?.signal ? <option value={edge.data.signal}>{edge.data.signal}</option> : null}
          {edge.data?.signal !== "Fiber" ? <option value="Fiber">Fiber</option> : null}
        </select>
      </label>
      {edge.data?.cableType ? (
        <label className="mt-2 block text-sm">
          Length
          <select
            className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink outline-none"
            value={edge.data?.length ?? ""}
            onChange={(event) => onChange({ length: event.target.value })}
          >
            <option value="">Length</option>
            {CABLE_LENGTHS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {edge.data?.cableType === "Fiber" ? (
        <label className="mt-2 block text-sm">
          Throw-down
          <select
            className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink outline-none"
            value={edge.data?.throwdown ?? ""}
            onChange={(event) => onChange({ throwdown: event.target.value })}
          >
            <option value="">No throw-down</option>
            {THROWDOWNS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="mt-2 block text-sm">
        Notes
        <input
          className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink outline-none"
          value={edge.data?.notes ?? ""}
          onChange={(event) => onChange({ notes: event.target.value })}
        />
      </label>
      <button type="button" className="mt-3 text-sm text-danger" onClick={onRemove}>
        Remove cable
      </button>
    </div>
  );
}

function makerName(name: string) {
  return name === "Unbranded" ? "Generic" : name;
}

function GearColumns({
  equipment,
  onPick,
  compact = false,
}: {
  equipment: EquipmentRow[];
  onPick: (item: EquipmentRow) => void;
  compact?: boolean;
}) {
  const types = useMemo(() => equipmentTypeNames(equipment), [equipment]);
  const [type, setType] = useState(types[0] ?? "");
  const ofType = equipmentOfType(equipment, types.includes(type) ? type : (types[0] ?? ""));
  const makers = [...new Set([...ofType.map((item) => item.manufacturer), "Unbranded"])].sort((a, b) =>
    a === "Unbranded" ? -1 : b === "Unbranded" ? 1 : a.localeCompare(b),
  );
  const [maker, setMaker] = useState("Unbranded");
  const chosenMaker = makers.includes(maker) ? maker : (makers[0] ?? "Unbranded");
  const models = ofType.filter((item) => item.manufacturer === chosenMaker).sort((a, b) => a.model.localeCompare(b.model));
  const chosenType = types.includes(type) ? type : (types[0] ?? "");

  return (
    <div className={`grid min-h-0 grid-cols-3 ${compact ? "h-64" : "h-36"}`}>
      <Column title="Type">
        {types.map((name) => (
          <Choice key={name} active={name === chosenType} onClick={() => setType(name)}>
            {name}
          </Choice>
        ))}
      </Column>
      <Column title="Manufacturer">
        {makers.map((name) => (
          <Choice key={name} active={name === chosenMaker} onClick={() => setMaker(name)}>
            {makerName(name)}
          </Choice>
        ))}
      </Column>
      <Column title="Model">
        {models.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted">No {makerName(chosenMaker).toLowerCase()} models of this type.</p>
        ) : (
          models.map((item) => (
            <div
              key={item.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData("text/gear-id", String(item.id));
                event.dataTransfer.effectAllowed = "copy";
              }}
              className="cursor-grab active:cursor-grabbing"
            >
              <Choice onClick={() => onPick(item)}>{item.model}</Choice>
            </div>
          ))
        )}
      </Column>
    </div>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col border-l border-line first:border-l-0">
      <p className="shrink-0 px-2 py-1 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">{title}</p>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

function Choice({ active = false, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`block w-full truncate px-2 py-1.5 text-left text-sm ${active ? "bg-ink font-semibold text-paper" : "hover:bg-paper"}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function GearStrip({ equipment, onPick }: { equipment: EquipmentRow[]; onPick: (item: EquipmentRow) => void }) {
  return (
    <div className="shrink-0 border-b border-line bg-panel">
      <GearColumns equipment={equipment} onPick={onPick} />
    </div>
  );
}

function GearMenu({
  menu,
  equipment,
  avoid,
  onPick,
  onClose,
}: {
  menu: { x: number; y: number; flowX: number; flowY: number };
  equipment: EquipmentRow[];
  avoid: ScreenRect | null;
  onPick: (item: EquipmentRow) => void;
  onClose: () => void;
}) {
  const point = menuPoint(menu.x, menu.y, 560, 320, avoid);
  return (
    <div
      className="fixed z-40 w-[34rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-line bg-panel shadow-lg"
      style={point}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex items-center justify-between px-3 py-2">
        <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Add gear · left to right</p>
        <button type="button" className="text-xs text-muted" onClick={onClose}>
          Close
        </button>
      </div>
      <GearColumns equipment={equipment} onPick={onPick} compact />
    </div>
  );
}

function AssistBox({
  library,
  onClose,
  onPlace,
  onDraft,
}: {
  library: { id: number; model: string; manufacturer: string; deviceType: string }[];
  onClose: () => void;
  onPlace: (id: number, count: number) => void;
  onDraft: (proposal: DeviceProposal) => void;
}) {
  const [phrase, setPhrase] = useState("");
  const [model, setModel] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const plan = parseShowPhrase(phrase);
  const matches = plan ? matchPhrase(plan, library) : [];

  return (
    <div className="absolute inset-0 z-30 overflow-auto bg-paper p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Describe the show</h2>
        <Button variant="primary" onClick={onClose}>Back to drawing</Button>
      </div>
      <HelpPane title="Review before it places">{HELP.phrase} {HELP.datasheet}</HelpPane>
      <div className="mt-4 max-w-xl space-y-3">
        <label className="block text-sm">
          Show description
          <textarea className="ui-input mt-1 min-h-20" value={phrase} placeholder="add a 2 M/E switcher with 8 cameras" onChange={(event) => setPhrase(event.target.value)} />
        </label>
        {plan ? (
          <ul className="space-y-1 text-sm">
            {matches.map((match) => (
              <li key={`${match.item.category}-${match.item.note}`}>
                {match.item.count} × {match.gear ? `${match.gear.manufacturer} ${match.gear.model}` : `${match.item.category} (pick one in the library)`}
              </li>
            ))}
          </ul>
        ) : phrase.trim() ? <p className="text-sm text-muted">Say how many cameras, switchers, monitors, recorders, or projectors.</p> : null}
        <Button
          variant="primary"
          disabled={!matches.some((match) => match.gear)}
          onClick={() => {
            for (const match of matches) {
              if (match.gear) onPlace(match.gear.id, match.item.count);
            }
            onClose();
          }}
        >
          Place for review
        </Button>
        <label className="block text-sm">
          Model number or datasheet text
          <textarea className="ui-input mt-1 min-h-20" value={model} onChange={(event) => setModel(event.target.value)} />
        </label>
        <input
          type="file"
          accept="application/pdf,.pdf,text/plain"
          className="text-sm"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              const text = String(reader.result ?? "");
              setModel((current) => `${current}\n${text.slice(0, 4000)}`.trim());
            };
            reader.readAsText(file);
          }}
        />
        <Button
          disabled={busy || !model.trim()}
          onClick={() => {
            setBusy(true);
            setNote("");
            void draftDevice({ data: { model, text: model } })
              .then((result) => {
                if (!result.enabled) setNote("This assist is off until the server has a key.");
                else if (result.error) setNote(result.error);
                else if (result.proposal) {
                  onDraft(result.proposal);
                }
              })
              .catch(() => setNote("The model could not be reached."))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Reading…" : "Draft jacks"}
        </Button>
        {note ? <p className="text-sm text-muted">{note}</p> : null}
      </div>
    </div>
  );
}
