import { useEffect, useState } from "react";
import { createControlKey, listControlKeys, revokeControlKey } from "@/lib/read-api/keys.functions";

type KeyRow = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

function when(value: string | null): string {
  if (!value) return "Not used yet";
  return value.slice(0, 16).replace("T", " ");
}

export function ApiKeysPanel() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [name, setName] = useState("Control Center");
  const [fresh, setFresh] = useState("");
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    return listControlKeys().then((result) => setKeys(result.keys));
  }

  useEffect(() => {
    void load().catch(() => setError("The key list could not be loaded."));
  }, []);

  return (
    <section className="mt-10 max-w-xl">
      <h2 className="text-lg font-semibold">Control Center keys</h2>
      <p className="mt-2 text-sm text-muted">
        A key lets Control Center read your shows. It cannot change a drawing. Copy the key when you create it. This page
        will not show it again. Revoke a key here if that computer is no longer yours.
      </p>
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      {fresh ? (
        <div className="mt-4 rounded-xl border border-line bg-panel p-3">
          <p className="text-sm font-semibold">Copy this key now.</p>
          <input readOnly aria-label="New API key" value={fresh} className="mt-2 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-xs" />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="rounded-full bg-ink px-3 py-2 text-sm font-semibold text-paper"
              onClick={() => {
                void navigator.clipboard?.writeText(fresh).catch(() => undefined);
              }}
            >
              Copy
            </button>
            <button type="button" className="rounded-full border border-line px-3 py-2 text-sm" onClick={() => setFresh("")}>
              I saved it
            </button>
          </div>
        </div>
      ) : null}
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          setBusy(true);
          void createControlKey({ data: name })
            .then((result) => {
              if (!result.ok) {
                setError(result.error);
                return;
              }
              setFresh(result.key.token);
              setName("Control Center");
              return load();
            })
            .catch(() => setError("The key could not be created."))
            .finally(() => setBusy(false));
        }}
      >
        <label className="min-w-48 flex-1 text-sm">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-xl border border-line bg-panel px-3 py-3 outline-none"
          />
        </label>
        <button type="submit" disabled={busy} className="rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper disabled:opacity-60">
          Create key
        </button>
      </form>
      <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
        {keys.length === 0 ? <li className="px-3 py-3 text-sm text-muted">No keys yet.</li> : null}
        {keys.map((key) => (
          <li key={key.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm">
            <div>
              <p className="font-semibold">
                {key.name}{" "}
                {key.revokedAt ? <span className="font-normal text-muted">Revoked</span> : null}
              </p>
              <p className="font-mono text-xs text-muted">{key.prefix}</p>
              <p className="text-xs text-muted">
                Created {when(key.createdAt)}. {key.lastUsedAt ? `Last used ${when(key.lastUsedAt)}.` : "Not used yet."}
              </p>
            </div>
            {key.revokedAt ? null : confirmId === key.id ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="text-sm font-semibold text-danger"
                  onClick={() => {
                    setError("");
                    void revokeControlKey({ data: key.id })
                      .then((result) => {
                        if (!result.ok) {
                          setError(result.error ?? "The key could not be revoked.");
                          return;
                        }
                        setConfirmId("");
                        if (fresh) setFresh("");
                        return load();
                      })
                      .catch(() => setError("The key could not be revoked."));
                  }}
                >
                  Revoke
                </button>
                <button type="button" className="text-sm text-muted" onClick={() => setConfirmId("")}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="text-sm text-danger" onClick={() => setConfirmId(key.id)}>
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
