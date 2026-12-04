/** The signed-in user's default patch-line template, and one real cable to preview it. */

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { asDrawingFile } from "@/lib/drawing";
import { formatCable } from "@/lib/patch-edit";
import {
  DEFAULT_PATCH_TEMPLATE,
  sameTemplate,
  type LineContext,
  type PatchLineTemplate,
} from "@/lib/sheets/patch-template";
import { cableContext, type SheetCable, type SheetDevice } from "@/lib/sheets/patch-sheet";

function cleanTemplate(input: PatchLineTemplate): PatchLineTemplate {
  return {
    source: String(input?.source ?? "").slice(0, 400),
    separator: String(input?.separator ?? " -> ").slice(0, 40),
    destination: String(input?.destination ?? "").slice(0, 400),
  };
}

export const getPatchTemplate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ template: PatchLineTemplate; custom: boolean }> => {
    const sql = await getSql();
    const rows = await sql<{ source_template: string; separator_text: string; destination_template: string }>`
      select source_template, separator_text, destination_template
      from patch_line_templates
      where user_id = ${context.userId}
    `;
    const row = rows[0];
    if (!row) return { template: DEFAULT_PATCH_TEMPLATE, custom: false };
    return {
      template: {
        source: row.source_template,
        separator: row.separator_text,
        destination: row.destination_template,
      },
      custom: true,
    };
  });

export const savePatchTemplate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: PatchLineTemplate | null) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (!data || sameTemplate(cleanTemplate(data), DEFAULT_PATCH_TEMPLATE)) {
      await sql`delete from patch_line_templates where user_id = ${context.userId}`;
      return { template: DEFAULT_PATCH_TEMPLATE, custom: false, error: null };
    }
    const template = cleanTemplate(data);
    await sql`
      insert into patch_line_templates (user_id, source_template, separator_text, destination_template, updated_at)
      values (${context.userId}, ${template.source}, ${template.separator}, ${template.destination}, now())
      on conflict (user_id) do update set
        source_template = excluded.source_template,
        separator_text = excluded.separator_text,
        destination_template = excluded.destination_template,
        updated_at = now()
    `;
    return { template, custom: true, error: null };
  });

export type PatchPreview = LineContext & { showName: string; summary: string };

function pinsOf(raw: string): SheetDevice["pins"] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const pin = item as { id?: unknown; label?: unknown; direction?: unknown; signal?: unknown };
      if (typeof pin.label !== "string") return [];
      return [
        {
          id: typeof pin.id === "string" ? pin.id : "",
          label: pin.label,
          direction: pin.direction === "output" ? "output" : pin.direction === "input" ? "input" : "",
          signal: typeof pin.signal === "string" ? pin.signal : "",
        },
      ];
    });
  } catch {
    return [];
  }
}

export const previewPatchLine = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PatchPreview | null> => {
    const sql = await getSql();
    const drawings = await sql<{ name: string; graph_json: string }>`
      select name, graph_json from drawings
      where user_id = ${context.userId}
      order by updated_at desc
      limit 12
    `;
    const gear = await sql<{
      id: number;
      model: string;
      manufacturer: string;
      device_type: string;
      pins_json: string;
    }>`
      select e.id, e.model, m.name as manufacturer, dt.name as device_type, e.pins_json
      from equipment e
      join manufacturers m on m.id = e.manufacturer_id
      join device_types dt on dt.id = e.device_type_id
      where e.user_id = ${context.userId}
    `;
    const byId = new Map(gear.map((row) => [Number(row.id), row]));
    for (const drawing of drawings) {
      let parsed: unknown = {};
      try {
        parsed = JSON.parse(drawing.graph_json);
      } catch {
        parsed = {};
      }
      const graph = asDrawingFile(parsed);
      const edge = graph.edges[0];
      if (!edge) continue;
      const devices: SheetDevice[] = graph.nodes.flatMap((node) => {
        const row = byId.get(node.equipmentId);
        if (!row) return [];
        return [
          {
            id: node.id,
            unitId: node.unitId,
            manufacturer: row.manufacturer,
            model: row.model,
            deviceType: row.device_type,
            notes: node.specialNotes,
            pins: pinsOf(row.pins_json),
          },
        ];
      });
      const cable: SheetCable = {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        cableType: edge.cableType,
        length: edge.length,
        throwdown: edge.throwdown,
      };
      const context = cableContext(devices, cable, graph.title.location);
      const summary = `${context.source.label || context.source.model || "Source"} ${context.source.port} → ${context.destination.label || context.destination.model || "Destination"} ${context.destination.port}`.trim();
      return { ...context, cable: context.cable || formatCable(edge.cableType ?? "", edge.length ?? "", edge.throwdown ?? ""), showName: drawing.name, summary };
    }
    return null;
  });
