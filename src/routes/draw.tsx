import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ComponentType } from "react";
import { AppShell } from "@/components/app-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getCatalog, type Catalog } from "@/lib/catalog.functions";
import { emptyDrawing, type DrawingFile } from "@/lib/drawing";
import {
  deleteDrawing,
  getDrawing,
  listDrawings,
  saveDrawing,
  type DrawingSummary,
} from "@/lib/drawing.functions";
import { adminOpenCanvas, adminSaveCanvas } from "@/lib/admin/manage.functions";
import { consumeDrawingOpen, pickOpenDrawing, readLastDrawingId, writeLastDrawingId } from "@/lib/drawing-open";

export const Route = createFileRoute("/draw")({
  validateSearch: (search: Record<string, unknown>) => ({
    owner: typeof search.owner === "string" ? search.owner : "",
    drawing: Number(search.drawing) || 0,
    mode: search.mode === "edit" ? ("edit" as const) : search.mode === "view" ? ("view" as const) : ("" as const),
  }),
  component: DrawPage,
});

type CanvasProps = {
  catalog: Catalog;
  drawing: { id: number | null; name: string; graph: DrawingFile };
  drawings: DrawingSummary[];
  onOpen: (id: number) => void;
  onSave: (payload: { id: number | null; name: string; graph: DrawingFile }) => Promise<{ id: number | null; error: string | null }>;
  onCreate: () => void;
  onDelete: (id: number) => Promise<void>;
  onLibraryChange: () => Promise<Catalog>;
  readOnly?: boolean;
};

function DrawPage() {
  const { user, isPending } = useCurrentUserState();
  const search = Route.useSearch();
  const adminView = Boolean(search.owner && search.drawing);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [drawings, setDrawings] = useState<DrawingSummary[]>([]);
  const [drawing, setDrawing] = useState<{ id: number | null; name: string; graph: DrawingFile } | null>(null);
  const [session, setSession] = useState(0);
  const [Canvas, setCanvas] = useState<ComponentType<CanvasProps> | null>(null);
  const [error, setError] = useState("");

  async function refreshCatalog() {
    const next = await getCatalog();
    setCatalog(next);
    return next;
  }

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    if (adminView) {
      void adminOpenCanvas({ data: { userId: search.owner, drawingId: search.drawing } })
        .then((opened) => {
          if (cancelled) return;
          if (!opened) {
            setError("That drawing is not available.");
            return;
          }
          setCatalog(opened.catalog);
          setDrawings(opened.drawings.map((item) => ({ ...item, updatedAt: "" })));
          setDrawing(opened.drawing);
        })
        .catch(() => {
          if (!cancelled) setError("That drawing could not be opened.");
        });
      void import("@/components/flow-canvas").then((mod) => {
        if (!cancelled) setCanvas(() => mod.FlowCanvas);
      });
      return () => {
        cancelled = true;
      };
    }
    Promise.all([getCatalog(), listDrawings()])
      .then(async ([library, list]) => {
        if (cancelled) return;
        setCatalog(library);
        setDrawings(list);
        const staged = typeof window !== "undefined" ? consumeDrawingOpen(window.sessionStorage) : null;
        if (staged === "blank") {
          setDrawing({ id: null, name: "Untitled show", graph: emptyDrawing() });
          return;
        }
        const lastId = typeof window !== "undefined" ? readLastDrawingId(window.localStorage, user.id) : null;
        const requested = typeof staged === "number" ? list.find((item) => item.id === staged) : undefined;
        const preferred = requested ?? pickOpenDrawing(list, lastId);
        if (!preferred) {
          setDrawing({ id: null, name: "Untitled show", graph: emptyDrawing() });
          return;
        }
        const opened = await getDrawing({ data: preferred.id });
        if (cancelled) return;
        setDrawing(
          opened
            ? { id: opened.id, name: opened.name, graph: opened.graph }
            : { id: null, name: "Untitled show", graph: emptyDrawing() },
        );
        if (opened?.id) writeLastDrawingId(window.localStorage, user.id, opened.id);
      })
      .catch(() => {
        if (!cancelled) setError("The drawing could not be loaded.");
      });
    void import("@/components/flow-canvas").then((mod) => {
      if (!cancelled) setCanvas(() => mod.FlowCanvas);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, adminView, search.owner, search.drawing]);

  function rememberDrawing(id: number | null) {
    if (adminView || !user?.id || typeof window === "undefined") return;
    writeLastDrawingId(window.localStorage, user.id, id);
  }

  async function openDrawing(id: number) {
    rememberDrawing(id);
    if (adminView) {
      const opened = await adminOpenCanvas({ data: { userId: search.owner, drawingId: id } });
      if (!opened) return;
      setDrawing(opened.drawing);
      setSession((current) => current + 1);
      return;
    }
    const opened = await getDrawing({ data: id });
    if (!opened) return;
    setDrawing({ id: opened.id, name: opened.name, graph: opened.graph });
    setSession((current) => current + 1);
  }

  if (isPending) {
    return (
      <AppShell>
        <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-line" />
      </AppShell>
    );
  }
  if (!user) return <RedirectToSignIn />;

  return (
    <AppShell bleed>
      {error ? <p className="px-4 py-3 text-sm text-danger">{error}</p> : null}
      {catalog && drawing && Canvas ? (
        <Canvas
          key={session}
          catalog={catalog}
          drawing={drawing}
          drawings={drawings}
          onOpen={(id) => void openDrawing(id)}
          readOnly={search.mode === "view"}
          onSave={async (payload) => {
            if (search.mode === "view") return { id: payload.id, error: "This drawing is read-only." };
            if (adminView && search.mode === "edit") {
              return adminSaveCanvas({
                data: { userId: search.owner, id: payload.id ?? search.drawing, name: payload.name, graph: payload.graph },
              });
            }
            const result = await saveDrawing({ data: payload });
            if (result.id) {
              rememberDrawing(result.id);
              const list = await listDrawings();
              setDrawings(list);
            }
            return result;
          }}
          onCreate={() => {
            setDrawing({ id: null, name: "Untitled show", graph: emptyDrawing() });
            setSession((current) => current + 1);
          }}
          onDelete={async (id) => {
            await deleteDrawing({ data: id });
            const list = await listDrawings();
            setDrawings(list);
            const next = list.find((item) => item.templateKey === "jpm") ?? list.find((item) => item.templateKey === "solventum") ?? list[0];
            if (!next) {
              setDrawing({ id: null, name: "Untitled show", graph: emptyDrawing() });
              setSession((current) => current + 1);
              return;
            }
            const opened = await getDrawing({ data: next.id });
            setDrawing(
              opened
                ? { id: opened.id, name: opened.name, graph: opened.graph }
                : { id: null, name: "Untitled show", graph: emptyDrawing() },
            );
            setSession((current) => current + 1);
          }}
          onLibraryChange={refreshCatalog}
        />
      ) : (
        <div className="m-4 h-[70vh] animate-pulse rounded-[var(--radius-card)] bg-line" />
      )}
    </AppShell>
  );
}
