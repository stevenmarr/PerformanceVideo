import { useMemo, useState, type ReactNode } from "react";
import type { EquipmentRow } from "@/lib/catalog.functions";
import { filterGear, gearOrigin, type PickerGear } from "@/lib/library/picker";
import { equipmentOfType, equipmentTypeNames } from "@/lib/system-sync";
import { Button, EmptyState } from "@/components/ui/kit";

function makerName(name: string) {
  return name === "Unbranded" ? "Generic" : name;
}

export function GearColumns({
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
    <div className={`grid min-h-0 grid-cols-3 ${compact ? "h-64" : "h-40"}`}>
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

function asPicker(item: EquipmentRow): PickerGear {
  return {
    id: item.id,
    model: item.model,
    manufacturer: item.manufacturer,
    deviceType: item.deviceType,
    kind: item.kind,
    origin: gearOrigin(item),
    notes: item.notes,
  };
}

export function GearRail({
  equipment,
  readOnly,
  showColumns,
  onPlace,
  onCatalog,
  onSavedModels,
  onBuild,
}: {
  equipment: EquipmentRow[];
  readOnly: boolean;
  showColumns: boolean;
  onPlace: (item: EquipmentRow) => void;
  onCatalog: () => void;
  onSavedModels: () => void;
  onBuild: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const gear = useMemo(() => equipment.map(asPicker), [equipment]);
  const categories = useMemo(() => [...new Set(gear.map((item) => item.deviceType))].sort(), [gear]);
  const visible = filterGear(gear, query, category);
  const byId = useMemo(() => new Map(equipment.map((item) => [item.id, item])), [equipment]);

  return (
    <aside aria-label="Gear library" className="gear-rail">
      <div className="shrink-0 space-y-2 border-b border-line p-3">
        <p className="ui-kicker">Gear</p>
        <p className="text-xs text-muted">Search by manufacturer or model, then click to place it on the show.</p>
        <input
          id="gear-search"
          className="ui-input"
          value={query}
          placeholder="Sony, ATEM, camera"
          aria-label="Search gear"
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label="Gear category" className="ui-select" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {visible.length === 0 ? (
        <div className="p-3">
          <EmptyState title="No model matches">
            Try the manufacturer name, or open Manufacturer search for the full device list.
          </EmptyState>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 overflow-auto py-1">
          {visible.map((item) => {
            const row = byId.get(item.id);
            if (!row) return null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  draggable={!readOnly}
                  className="block w-full px-3 py-1.5 text-left hover:bg-paper"
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/gear-id", String(item.id));
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => {
                    if (!readOnly) onPlace(row);
                  }}
                >
                  <span className="block truncate text-sm font-semibold">
                    {item.manufacturer} {item.model}
                  </span>
                  <span className="block truncate text-xs text-muted">{item.deviceType}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {showColumns ? (
        <div className="shrink-0 border-t border-line">
          <p className="px-3 pt-2 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">Type columns</p>
          <GearColumns equipment={equipment} onPick={(item) => { if (!readOnly) onPlace(item); }} />
        </div>
      ) : null}
      {readOnly ? null : (
        <div className="flex shrink-0 flex-col gap-2 border-t border-line p-3">
          <Button onClick={onCatalog}>Manufacturer search</Button>
          <Button onClick={onSavedModels}>Saved models</Button>
          <Button variant="primary" onClick={onBuild}>Build a module</Button>
        </div>
      )}
    </aside>
  );
}
