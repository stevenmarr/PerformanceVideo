import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, HelpPane, PageHeader } from "@/components/ui/kit";
import { SignedIn, SignedOut } from "@/lib/auth/gates";
import { getCatalog, type Catalog } from "@/lib/catalog.functions";
import { listDrawings, type DrawingSummary } from "@/lib/drawing.functions";
import { stageDrawingOpen } from "@/lib/drawing-open";
import { useCurrentUser, useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <AppShell>
      <PageHeader
        kicker="Shows"
        title="Open a show, or start a new one."
        lede="A show is one drawing. Add gear, wire it, then check the patch, the cable pull, and the IP table without leaving the design."
      />
      <SignedOut>
        <Link to="/login" className="ui-btn ui-btn-primary mt-6">
          Sign in to your shows
        </Link>
      </SignedOut>
      <SignedIn>
        <StudioCounts />
      </SignedIn>
      <div className="mt-10 max-w-2xl">
        <HelpPane title="How a cable locks">
          <Rules />
        </HelpPane>
      </div>
    </AppShell>
  );
}

function StudioCounts() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const { isPending } = useCurrentUserState();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [drawings, setDrawings] = useState<DrawingSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    Promise.all([getCatalog(), listDrawings()])
      .then(([data, list]) => {
        if (cancelled) return;
        setCatalog(data);
        setDrawings(list);
      })
      .catch(() => {
        if (!cancelled) setError("The shows could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  function openTarget(target: number | "blank") {
    stageDrawingOpen(window.sessionStorage, target);
    void navigate({ to: "/draw", search: { owner: "", drawing: 0, mode: "" } });
  }

  if (isPending) return null;

  return (
    <div className="mt-8 space-y-4">
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => openTarget("blank")}>
          New design
        </button>
        <Link to="/draw" search={{ owner: "", drawing: 0, mode: "" }} className="ui-btn">
          Continue last show
        </Link>
      </div>
      {!drawings ? (
        <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-line" />
      ) : drawings.length === 0 ? (
        <EmptyState title="No shows yet">New design starts a blank canvas. Place gear from the library on the left.</EmptyState>
      ) : (
        <ul className="max-w-2xl divide-y divide-line rounded-[var(--radius-card)] border border-line bg-panel">
          {drawings.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{item.name}</p>
                <p className="text-xs text-muted">{item.templateKey ? "Sample show" : "Your show"}</p>
              </div>
              <button type="button" className="ui-btn ui-btn-primary shrink-0" onClick={() => openTarget(item.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
        <Count label="Signals" value={catalog?.connectionTypes.length} />
        <Count label="Equipment models" value={catalog?.equipment.length} />
        <Count label="Drawings" value={drawings?.length} />
      </div>
      <Link to="/library" className="inline-flex text-sm font-semibold underline underline-offset-4">
        Edit the gear catalog
      </Link>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-panel p-4">
      <p className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value ?? "–"}</p>
    </div>
  );
}

function Rules() {
  const rules = [
    ["Same signal, both ends", "HDMI only lands on HDMI. SDI only lands on SDI. A slower SDI rate can land on a faster SDI connection."],
    ["Every adapter is a box", "Converters, splitters, and distribution amps are equipment. They are not a note on a line."],
    ["Patch and cable pull", "The drawing exports a patch by unit ID, and a pull list such as 5 MD-LX. A saved system counts as one."],
  ];
  return (
    <ul className="mt-2 space-y-3">
      {rules.map(([title, body]) => (
        <li key={title}>
          <p className="font-semibold">{title}</p>
          <p className="mt-1 text-sm text-muted">{body}</p>
        </li>
      ))}
    </ul>
  );
}
