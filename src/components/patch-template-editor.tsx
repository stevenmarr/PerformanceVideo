import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_PATCH_TEMPLATE,
  PATCH_TAGS,
  renderPatchLine,
  unknownPatchTags,
  type LineContext,
  type PatchLineTemplate,
} from "@/lib/sheets/patch-template";

const EXAMPLE: LineContext = {
  source: { manufacturer: "Analog Way", model: "RS6", direction: "output", portNumber: "1", signal: "SDI" },
  destination: { manufacturer: "Blackmagic", model: "2ME Constellation", direction: "input", portNumber: "4", signal: "SDI" },
};

export type PatchSample = LineContext & { id: string; summary: string; showName?: string };

export function PatchTemplateEditor({
  template,
  samples,
  usingShowOverride = false,
  onSaveShow,
  onSaveDefault,
  onUseDefault,
}: {
  template: PatchLineTemplate;
  samples: PatchSample[];
  usingShowOverride?: boolean;
  onSaveShow?: (template: PatchLineTemplate | null) => void;
  onSaveDefault?: (template: PatchLineTemplate) => Promise<void> | void;
  onUseDefault?: () => void;
}) {
  const [draft, setDraft] = useState(template);
  const [sampleId, setSampleId] = useState(samples[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const focus = useRef<"source" | "destination">("source");
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const destinationRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(template);
  }, [template]);

  const sample = samples.find((item) => item.id === sampleId) ?? samples[0];
  const previewContext = sample ?? EXAMPLE;
  const preview = renderPatchLine(draft, previewContext).text;
  const unknown = unknownPatchTags(draft);

  function insert(tag: string) {
    const which = focus.current;
    const box = which === "destination" ? destinationRef.current : sourceRef.current;
    const current = which === "destination" ? draft.destination : draft.source;
    const start = box?.selectionStart ?? current.length;
    const end = box?.selectionEnd ?? start;
    const next = `${current.slice(0, start)}${tag}${current.slice(end)}`;
    setDraft((value) => (which === "destination" ? { ...value, destination: next } : { ...value, source: next }));
    requestAnimationFrame(() => {
      const field = which === "destination" ? destinationRef.current : sourceRef.current;
      if (!field) return;
      field.focus();
      const caret = start + tag.length;
      field.setSelectionRange(caret, caret);
    });
  }

  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <p className="text-sm font-semibold">Patch line</p>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        The left box is the gear the cable leaves. The right box is the gear it lands on. The middle is the text between them.
        Click a tag to drop it into the box you last typed in. Tags ignore capital letters.
      </p>
      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-2">
          <label className="block text-xs text-muted">
            Source
            <textarea
              ref={sourceRef}
              aria-label="Source template"
              value={draft.source}
              rows={2}
              onFocus={() => {
                focus.current = "source";
              }}
              onChange={(event) => setDraft((value) => ({ ...value, source: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none"
            />
          </label>
          <label className="block text-xs text-muted">
            Between the two ends
            <input
              aria-label="Separator"
              value={draft.separator}
              onChange={(event) => setDraft((value) => ({ ...value, separator: event.target.value }))}
              className="mt-1 w-full max-w-xs rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none"
            />
          </label>
          <label className="block text-xs text-muted">
            Destination
            <textarea
              ref={destinationRef}
              aria-label="Destination template"
              value={draft.destination}
              rows={2}
              onFocus={() => {
                focus.current = "destination";
              }}
              onChange={(event) => setDraft((value) => ({ ...value, destination: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm text-ink outline-none"
            />
          </label>
        </div>
        <div>
          <p className="text-xs text-muted">Tags</p>
          <div className="mt-1 flex max-h-52 flex-wrap gap-1 overflow-auto">
            {PATCH_TAGS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={item.hint}
                className="rounded-full border border-line px-2 py-1 text-xs"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insert(item.tag)}
              >
                {item.tag}
              </button>
            ))}
          </div>
        </div>
      </div>
      {unknown.length ? (
        <p className="mt-2 text-sm text-danger">Unknown {unknown.length === 1 ? "tag" : "tags"}: {unknown.join(", ")}. They are left out of the line.</p>
      ) : null}
      <div className="mt-3">
        {samples.length > 1 ? (
          <label className="mb-2 block text-xs text-muted">
            Preview cable
            <select
              className="mt-1 w-full max-w-xl rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink"
              value={sample?.id ?? ""}
              onChange={(event) => setSampleId(event.target.value)}
            >
              {samples.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.summary}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <p className="text-xs text-muted">
          {sample
            ? `Preview from ${sample.showName ? `${sample.showName}: ` : ""}${sample.summary}`
            : "Example preview. Open a drawing with a cable to see one of yours."}
        </p>
        <p className="mt-1 rounded-xl border border-line bg-paper px-3 py-3 text-sm">{preview || "This template prints a blank line."}</p>
      </div>
      {note ? <p className="mt-2 text-sm">{note}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {onSaveShow ? (
          <button
            type="button"
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
            onClick={() => {
              onSaveShow(draft);
              setNote(usingShowOverride ? "Saved for this show." : "This show now uses its own line.");
            }}
          >
            Save for this show
          </button>
        ) : null}
        {onSaveDefault ? (
          <button
            type="button"
            disabled={busy}
            className="rounded-full border border-line px-4 py-2 text-sm font-semibold disabled:opacity-60"
            onClick={() => {
              setBusy(true);
              setNote("");
              void Promise.resolve(onSaveDefault(draft))
                .then(() => setNote("Saved as your default for every show that does not have its own line."))
                .catch(() => setNote("The default could not be saved."))
                .finally(() => setBusy(false));
            }}
          >
            Save as my default
          </button>
        ) : null}
        {onUseDefault ? (
          <button
            type="button"
            className="rounded-full border border-line px-4 py-2 text-sm"
            onClick={() => {
              onUseDefault();
              setNote("This show uses your account default.");
            }}
          >
            Use account default
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-full border border-line px-4 py-2 text-sm"
          onClick={() => {
            setDraft(DEFAULT_PATCH_TEMPLATE);
            setNote("Restored the starting template. Save it if you want to keep that.");
          }}
        >
          Restore starting template
        </button>
      </div>
    </div>
  );
}
