/**
 * Read-only HTTP API. A valid key selects the user. The path never picks a user.
 */

import type { PatchLineTemplate } from "../sheets/patch-template.ts";
import { presentedApiKey } from "./keys.ts";
import { buildShow, patchLines, type DesignSummary, type ShowSource } from "./show.ts";

export type ReadStore = {
  authenticate(token: string): Promise<{ userId: string; keyId: string } | null>;
  noteUse(keyId: string): Promise<void>;
  listDesigns(userId: string): Promise<DesignSummary[]>;
  loadShow(userId: string, id: number): Promise<ShowSource | null>;
};

const JSON_TYPE = "application/json; charset=utf-8";

function json(status: number, body: unknown): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": JSON_TYPE, "cache-control": "no-store" },
  });
}

function unauthorized(): Response {
  return json(401, {
    error: "unauthorized",
    message: "Send a valid API key in the Authorization header.",
  });
}

export function readApiPath(url: string): string {
  const pathname = new URL(url).pathname.replace(/\/+$/, "") || "/";
  const at = pathname.indexOf("/api/v1");
  if (at < 0) return pathname;
  return pathname.slice(at + "/api/v1".length) || "/";
}

function templateOverride(request: Request): PatchLineTemplate | null {
  const raw = new URL(request.url).searchParams.get("template");
  if (!raw || !raw.trim()) return null;
  return { source: raw.slice(0, 800), separator: "", destination: "" };
}

function linksFor(id: number) {
  const base = `/api/v1/designs/${id}`;
  return {
    self: base,
    devices: `${base}/devices`,
    connections: `${base}/connections`,
    crosspoints: `${base}/crosspoints`,
    summary: `${base}/summary`,
    patchLines: `${base}/patch-lines`,
  };
}

export async function handleReadApi(request: Request, store: ReadStore): Promise<Response> {
  try {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json(405, { error: "method_not_allowed", message: "This API is read-only." });
    }
    const token = presentedApiKey(request);
    if (!token) return unauthorized();
    const auth = await store.authenticate(token);
    if (!auth) return unauthorized();
    try {
      await store.noteUse(auth.keyId);
    } catch (error) {
      console.error("[read-api] could not record key use");
      console.error(error);
    }

    const parts = readApiPath(request.url).split("/").filter(Boolean);
    if (parts.length === 0) {
      return json(200, {
        name: "Performance Video read API",
        version: "v1",
        designs: "/api/v1/designs",
      });
    }
    if (parts[0] !== "designs") {
      return json(404, { error: "not_found", message: "That path is not in the read API." });
    }
    if (parts.length === 1) {
      return json(200, { designs: await store.listDesigns(auth.userId) });
    }

    const id = Number(parts[1]);
    if (!Number.isInteger(id) || id <= 0) {
      return json(404, { error: "not_found", message: "That design was not found." });
    }
    const show = await store.loadShow(auth.userId, id);
    if (!show) return json(404, { error: "not_found", message: "That design was not found." });
    const override = templateOverride(request);
    const document = buildShow(show, override);
    if (parts.length === 2) {
      return json(200, {
        design: document.design,
        deviceCount: document.devices.length,
        connectionCount: document.connections.length,
        links: linksFor(id),
      });
    }
    if (parts.length !== 3) {
      return json(404, { error: "not_found", message: "That path is not in the read API." });
    }
    if (parts[2] === "devices") return json(200, { designId: id, devices: document.devices });
    if (parts[2] === "connections") return json(200, { designId: id, connections: document.connections });
    if (parts[2] === "crosspoints") return json(200, { designId: id, crosspoints: document.crosspoints });
    if (parts[2] === "summary") return json(200, document);
    if (parts[2] === "patch-lines") {
      return new Response(request.method === "HEAD" ? null : patchLines(document), {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
    }
    return json(404, { error: "not_found", message: "That path is not in the read API." });
  } catch (error) {
    console.error("[read-api] request failed");
    console.error(error);
    return json(500, { error: "server_error", message: "The design could not be read." });
  }
}
