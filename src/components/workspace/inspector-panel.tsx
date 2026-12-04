import { InstanceDock } from "@/components/instance-dock";
import { Button, EmptyState } from "@/components/ui/kit";
import { HELP } from "@/lib/help/copy";
import { CableFields } from "@/components/workspace/cable-fields";

export type InspectorGroup = { id: string; name: string };

type BoxSelection = {
  kind: "box";
  manufacturer: string;
  model: string;
  gearKind: string;
  custom: boolean;
  unitId: string;
  ip: string;
  notes: string;
};

type CableSelection = {
  kind: "cable";
  signal: string;
  cableType: string;
  length: string;
  throwdown: string;
  notes: string;
  from: string;
  to: string;
};

type MultiSelection = { kind: "boxes"; count: number };

export type InspectorSelection = BoxSelection | CableSelection | MultiSelection | { kind: "none" };

export function InspectorPanel({
  selection,
  readOnly,
  groups,
  onUnitId,
  onIp,
  onNotes,
  onEdit,
  onDuplicate,
  onCable,
  onRemoveCable,
  onRemoveSelection,
  onGroup,
  onPatchSelection,
  onShowPatch,
  onShowSignal,
  onUngroup,
  onGroupPatch,
  onSaveSystem,
}: {
  selection: InspectorSelection;
  readOnly: boolean;
  groups: InspectorGroup[];
  onUnitId: (value: string) => void;
  onIp: (value: string) => void;
  onNotes: (value: string) => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onCable: (patch: { cableType?: string; length?: string; throwdown?: string; notes?: string }) => void;
  onRemoveCable: () => void;
  onRemoveSelection: () => void;
  onGroup: () => void;
  onPatchSelection: () => void;
  onShowPatch: () => void;
  onShowSignal: () => void;
  onUngroup: (id: string) => void;
  onGroupPatch: (id: string) => void;
  onSaveSystem: (id: string) => void;
}) {
  return (
    <aside aria-label="Inspector" className="inspector-rail">
      <div className="p-3">
        <p className="ui-kicker">Inspector</p>
        {selection.kind === "none" ? (
          <div className="mt-3">
            <EmptyState title="Nothing selected">{HELP.inspectorEmpty}</EmptyState>
          </div>
        ) : null}
        {selection.kind === "boxes" ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-semibold">{selection.count} boxes selected</p>
            <p className="text-xs text-muted">Group them, open their patch, or remove them from the show.</p>
            {readOnly ? null : (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={onGroup}>Group</Button>
                <Button onClick={onPatchSelection}>Patch</Button>
                <Button variant="danger" onClick={onRemoveSelection}>Remove</Button>
              </div>
            )}
          </div>
        ) : null}
        {selection.kind === "box" ? (
          <div className="mt-2">
            <InstanceDock
              side="side"
              manufacturer={selection.manufacturer}
              model={selection.model}
              kind={selection.gearKind}
              custom={selection.custom}
              unitId={selection.unitId}
              ip={selection.ip}
              notes={selection.notes}
              readOnly={readOnly}
              onUnitId={onUnitId}
              onIp={onIp}
              onNotes={onNotes}
              onEdit={onEdit}
              onDuplicate={onDuplicate}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={onShowPatch}>Patch for this box</Button>
              <Button onClick={onShowSignal}>Signal timing</Button>
              {readOnly ? null : <Button variant="danger" onClick={onRemoveSelection}>Remove</Button>}
            </div>
          </div>
        ) : null}
        {selection.kind === "cable" ? (
          <div className="mt-3">
            <p className="text-sm font-semibold">This cable</p>
            <p className="mt-1 text-xs text-muted">
              {selection.from} to {selection.to}
              {selection.signal ? ` · ${selection.signal}` : ""}
            </p>
            {readOnly ? (
              <p className="mt-2 text-sm">{selection.cableType || "No cable"} {selection.length}</p>
            ) : (
              <CableFields
                signal={selection.signal}
                cableType={selection.cableType}
                length={selection.length}
                throwdown={selection.throwdown}
                notes={selection.notes}
                onChange={onCable}
                onRemove={onRemoveCable}
              />
            )}
          </div>
        ) : null}
        {groups.length ? (
          <div className="mt-6">
            <p className="ui-kicker">Groups</p>
            <ul className="mt-2 space-y-3">
              {groups.map((group) => (
                <li key={group.id}>
                  <p className="text-sm font-semibold">{group.name}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Button onClick={() => onGroupPatch(group.id)}>Patch</Button>
                    {readOnly ? null : (
                      <>
                        <Button onClick={() => onSaveSystem(group.id)}>Save as system</Button>
                        <Button onClick={() => onUngroup(group.id)}>Ungroup</Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
