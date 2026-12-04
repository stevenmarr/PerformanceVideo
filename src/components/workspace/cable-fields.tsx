import { CABLE_LENGTHS, THROWDOWNS } from "@/lib/patch-edit";

export type CableDraft = {
  cableType?: string;
  length?: string;
  throwdown?: string;
  notes?: string;
};

/** Cable type, length, and notes. Used in the inspector and the right-click menu. */
export function CableFields({
  signal,
  cableType,
  length,
  throwdown,
  notes,
  onChange,
  onRemove,
}: {
  signal: string;
  cableType: string;
  length: string;
  throwdown: string;
  notes: string;
  onChange: (patch: CableDraft) => void;
  onRemove?: () => void;
}) {
  return (
    <div>
      <label className="mt-2 block text-sm">
        Cable
        <select
          aria-label="Cable type"
          className="ui-select mt-1"
          value={cableType}
          onChange={(event) =>
            onChange({
              cableType: event.target.value,
              throwdown: event.target.value === "Fiber" ? throwdown : "",
              length: event.target.value ? length : "",
            })
          }
        >
          <option value="">No cable</option>
          {signal ? <option value={signal}>{signal}</option> : null}
          {signal !== "Fiber" ? <option value="Fiber">Fiber</option> : null}
        </select>
      </label>
      {cableType ? (
        <label className="mt-2 block text-sm">
          Length
          <select
            aria-label="Cable length"
            className="ui-select mt-1"
            value={length}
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
      {cableType === "Fiber" ? (
        <label className="mt-2 block text-sm">
          Throw-down
          <select
            aria-label="Throw-down"
            className="ui-select mt-1"
            value={throwdown}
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
          aria-label="Cable notes"
          className="ui-input mt-1"
          value={notes}
          onChange={(event) => onChange({ notes: event.target.value })}
        />
      </label>
      {onRemove ? (
        <button type="button" className="mt-3 text-sm text-danger" onClick={onRemove}>
          Remove cable
        </button>
      ) : null}
    </div>
  );
}
