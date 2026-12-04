import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/kit";
import { HELP } from "@/lib/help/copy";

function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <Button aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((current) => !current)}>
        {label}
      </Button>
      {open ? (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-line bg-panel p-1 shadow-lg">
          <div onClick={() => setOpen(false)}>{children}</div>
        </div>
      ) : null}
    </div>
  );
}

function Item({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper" onClick={onClick}>
      {children}
    </button>
  );
}

export function WorkspaceBar({
  insideLabel,
  onBack,
  drawings,
  drawingId,
  onOpen,
  name,
  onName,
  readOnly,
  saveState,
  onSave,
  onNew,
  onUndo,
  onRedo,
  squareCables,
  onToggleSquare,
  onExport,
  onBuild,
  onDescribe,
  onShortcuts,
  onCatalog,
  columnsOn,
  onToggleColumns,
  canDelete,
  confirmDelete,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
  railOpen,
  onToggleRail,
  inspectorOpen,
  onToggleInspector,
}: {
  insideLabel: string | null;
  onBack: () => void;
  drawings: { id: number; name: string }[];
  drawingId: number | null;
  onOpen: (id: number) => void;
  name: string;
  onName: (value: string) => void;
  readOnly: boolean;
  saveState: "idle" | "saving" | "saved" | "error";
  onSave: () => void;
  onNew: () => void;
  onUndo: () => void;
  onRedo: () => void;
  squareCables: boolean;
  onToggleSquare: () => void;
  onExport: (kind: "patch" | "pull" | "json" | "connections" | "print") => void;
  onBuild: () => void;
  onDescribe: (() => void) | null;
  onShortcuts: () => void;
  onCatalog: () => void;
  columnsOn: boolean;
  onToggleColumns: () => void;
  canDelete: boolean;
  confirmDelete: boolean;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  railOpen: boolean;
  onToggleRail: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}) {
  const saveLabel = saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Save failed" : "";

  return (
    <div className="workspace-bar">
      {insideLabel ? (
        <Button variant="primary" onClick={onBack}>
          Back to show
        </Button>
      ) : null}
      <label className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
        Show
        <select
          aria-label="Open a drawing"
          className="workspace-input normal-case"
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
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
        Name
        <input aria-label="Drawing name" className="workspace-input w-44 normal-case" value={name} onChange={(event) => onName(event.target.value)} />
      </label>
      {readOnly ? <span className="ui-badge ui-badge-warn">Read only</span> : <Button variant="primary" onClick={onSave}>Save</Button>}
      {saveLabel ? (
        <span className="text-xs text-muted" aria-live="polite">
          {saveLabel}
        </span>
      ) : null}
      <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
      {readOnly ? null : (
        <>
          <Button onClick={onNew}>New</Button>
          <Button title={HELP.undo} onClick={onUndo}>Undo</Button>
          <Button title={HELP.redo} onClick={onRedo}>Redo</Button>
        </>
      )}
      <Button title={HELP.square} pressed={squareCables} onClick={onToggleSquare}>
        90° cables
      </Button>
      <Menu label="Export">
        <Item onClick={() => onExport("patch")}>Patch CSV</Item>
        <Item onClick={() => onExport("pull")}>Cable pull CSV</Item>
        <Item onClick={() => onExport("json")}>Patch JSON</Item>
        <Item onClick={() => onExport("connections")}>Connection CSV</Item>
        <Item onClick={() => onExport("print")}>Print shop sheet</Item>
      </Menu>
      <Menu label="Advanced">
        <Item onClick={onCatalog}>Manufacturer search</Item>
        <Item onClick={onToggleColumns}>{columnsOn ? "Hide type columns" : "Type columns"}</Item>
        {readOnly ? null : <Item onClick={onBuild}>Build a module</Item>}
        {onDescribe ? <Item onClick={onDescribe}>Describe</Item> : null}
        <Item onClick={onShortcuts}>Shortcuts</Item>
        {canDelete ? <Item onClick={onAskDelete}>Delete drawing</Item> : null}
      </Menu>
      {confirmDelete ? (
        <span className="flex items-center gap-2 text-sm">
          Delete this drawing? It will not come back.
          <button type="button" className="font-semibold text-danger" onClick={onConfirmDelete}>
            Delete
          </button>
          <button type="button" className="text-muted" onClick={onCancelDelete}>
            Cancel
          </button>
        </span>
      ) : null}
      <span className="ml-auto flex items-center gap-2">
        <Button pressed={railOpen} onClick={onToggleRail}>
          Gear
        </Button>
        <Button pressed={inspectorOpen} onClick={onToggleInspector}>
          Properties
        </Button>
      </span>
    </div>
  );
}
