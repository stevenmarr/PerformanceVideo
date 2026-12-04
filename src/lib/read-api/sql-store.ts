/** Loads the signed-in user's drawings. The key already chose the user. */

import { getSql } from "@/lib/db";
import { asDrawingFile } from "@/lib/drawing";
import { migratePorts } from "@/lib/network/schema";
import { fromSql } from "@/lib/queryable";
import type { ReadStore } from "./handle.ts";
import type { PatchLineTemplate } from "../sheets/patch-template.ts";
import { isoStamp, lookupApiKey, noteApiKeyUse } from "./keys.ts";
import { summarizeDesign, type GearPin, type GearRecord, type ShowSource } from "./show.ts";

function parseNetwork(raw: string) {
  try {
    return migratePorts(JSON.parse(raw || "[]"));
  } catch {
    return [];
  }
}

function parsePins(raw: string): GearPin[] {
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
          direction: pin.direction === "output" ? "output" : "input",
          signal: typeof pin.signal === "string" ? pin.signal : "",
        },
      ];
    });
  } catch {
    return [];
  }
}

async function equipmentFor(userId: string): Promise<GearRecord[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: number;
    model: string;
    kind: string;
    device_type: string;
    manufacturer: string;
    pins_json: string;
    network_json: string;
  }>`
    select e.id, e.model, e.kind, dt.name as device_type, m.name as manufacturer, e.pins_json, e.network_json
    from equipment e
    join device_types dt on dt.id = e.device_type_id
    join manufacturers m on m.id = e.manufacturer_id
    where e.user_id = ${userId}
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    manufacturer: row.manufacturer,
    model: row.model,
    deviceType: row.device_type,
    kind: row.kind,
    pins: parsePins(row.pins_json),
    network: parseNetwork(row.network_json),
  }));
}

function showFrom(row: { id: number; name: string; updated_at: unknown; graph_json: string }, equipment: GearRecord[]): ShowSource {
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(row.graph_json);
  } catch {
    parsed = {};
  }
  return {
    id: Number(row.id),
    name: row.name,
    updatedAt: isoStamp(row.updated_at),
    graph: asDrawingFile(parsed),
    equipment,
  };
}

export const sqlReadStore: ReadStore = {
  async authenticate(token) {
    const sql = await getSql();
    return lookupApiKey(fromSql(sql), token);
  },
  async noteUse(keyId) {
    const sql = await getSql();
    await noteApiKeyUse(fromSql(sql), keyId);
  },
  async listDesigns(userId) {
    const sql = await getSql();
    const rows = await sql<{ id: number; name: string; updated_at: unknown; graph_json: string }>`
      select id, name, updated_at, graph_json
      from drawings
      where user_id = ${userId}
      order by updated_at desc
    `;
    return rows.map((row) => {
      const show = showFrom(row, []);
      return summarizeDesign(show);
    });
  },
  async loadShow(userId, id) {
    const sql = await getSql();
    const rows = await sql<{ id: number; name: string; updated_at: unknown; graph_json: string }>`
      select id, name, updated_at, graph_json
      from drawings
      where id = ${id} and user_id = ${userId}
    `;
    const row = rows[0];
    if (!row) return null;
    const show = showFrom(row, await equipmentFor(userId));
    return { ...show, accountTemplate: await accountTemplate(userId) };
  },
};

async function accountTemplate(userId: string): Promise<PatchLineTemplate | null> {
  const sql = await getSql();
  const rows = await sql<{ source_template: string; separator_text: string; destination_template: string }>`
    select source_template, separator_text, destination_template
    from patch_line_templates
    where user_id = ${userId}
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    source: row.source_template,
    separator: row.separator_text,
    destination: row.destination_template,
  };
}
