import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleReadApi, type ReadStore } from "./handle.ts";
import { SAMPLE_TOKEN, sampleShow } from "./sample-show.ts";
import { summarizeDesign, type ShowSource } from "./show.ts";

function store(): { api: ReadStore; used: string[] } {
  const used: string[] = [];
  const mine = sampleShow();
  const other: ShowSource = { ...sampleShow(), id: 99, name: "Someone else" };
  const byUser = new Map<string, ShowSource[]>([
    ["user-a", [mine]],
    ["user-b", [other]],
  ]);
  const keys = new Map<string, { userId: string; keyId: string }>([
    [SAMPLE_TOKEN, { userId: "user-a", keyId: "key-1" }],
  ]);
  const api: ReadStore = {
    async authenticate(token) {
      return keys.get(token) ?? null;
    },
    async noteUse(keyId) {
      used.push(keyId);
    },
    async listDesigns(userId) {
      return (byUser.get(userId) ?? []).map((show) => summarizeDesign(show));
    },
    async loadShow(userId, id) {
      return (byUser.get(userId) ?? []).find((show) => show.id === id) ?? null;
    },
  };
  return { api, used };
}

function call(api: ReadStore, path: string, init?: { method?: string; token?: string | null; header?: "bearer" | "key" }) {
  const headers = new Headers();
  if (init?.token) {
    if (init.header === "key") headers.set("x-api-key", init.token);
    else headers.set("authorization", `Bearer ${init.token}`);
  }
  return handleReadApi(new Request(`https://performance-video.com${path}`, { method: init?.method ?? "GET", headers }), api);
}

describe("read API", () => {
  it("rejects a missing, wrong, or non-read request", async () => {
    const { api } = store();
    assert.equal((await call(api, "/api/v1/designs")).status, 401);
    assert.equal((await call(api, "/api/v1/designs", { token: "pv_nope" })).status, 401);
    assert.equal((await call(api, "/api/v1/designs", { method: "POST", token: SAMPLE_TOKEN })).status, 405);
    const body = await (await call(api, "/api/v1/designs")).json();
    assert.equal(body.error, "unauthorized");
  });

  it("reads each endpoint for the key's own show", async () => {
    const { api, used } = store();
    const designs = await call(api, "/diagram/api/v1/designs", { token: SAMPLE_TOKEN });
    assert.equal(designs.status, 200);
    const listed = await designs.json();
    assert.equal(listed.designs.length, 1);
    assert.equal(listed.designs[0].name, "JPM");
    assert.equal(listed.designs[0].deviceCount, 4);
    assert.deepEqual(used, ["key-1"]);

    const viaHeader = await call(api, "/api/v1/designs/12/devices", { token: SAMPLE_TOKEN, header: "key" });
    const devices = await viaHeader.json();
    assert.equal(devices.devices.length, 4);
    assert.equal(devices.devices[0].manufacturer, "Panasonic");

    const connections = await (await call(api, "/api/v1/designs/12/connections", { token: SAMPLE_TOKEN })).json();
    assert.equal(connections.connections[0].source.device, "Camera 2");
    assert.match(connections.connections[0].line, / -> /);

    const crosspoints = await (await call(api, "/api/v1/designs/12/crosspoints", { token: SAMPLE_TOKEN })).json();
    const output3 = crosspoints.crosspoints
      .find((matrix: { deviceId: string }) => matrix.deviceId === "box-con")
      .outputs.find((port: { number: number }) => port.number === 3);
    assert.equal(output3.feeds.device, "Sony PVM");

    const summary = await (await call(api, "/api/v1/designs/12/summary", { token: SAMPLE_TOKEN })).json();
    assert.equal(summary.schema, "pvllc.show/1.0.0");
    assert.equal(summary.devices.length, 4);
    assert.equal(summary.connections.length, 2);
    assert.ok(summary.crosspoints.length >= 1);

    const lines = await call(api, "/api/v1/designs/12/patch-lines", { token: SAMPLE_TOKEN });
    assert.equal(lines.headers.get("content-type"), "text/plain; charset=utf-8");
    const text = await lines.text();
    assert.match(text, /^Panasonic AW-HE130 Output 1 \(3G-SDI\) -> Blackmagic Design/);
    assert.match(text, /Output 3 \(12G-SDI\) -> Sony PVM Input 1 \(HDMI\)\n$/);
    const custom = await call(
      api,
      `/api/v1/designs/12/patch-lines?template=${encodeURIComponent("<Src Unit ID> <Src Signal> => <Dst Unit ID>")}`,
      { token: SAMPLE_TOKEN },
    );
    assert.match(await custom.text(), /^Camera 2 3G-SDI => SWI-1\n/);

    const one = await (await call(api, "/api/v1/designs/12", { token: SAMPLE_TOKEN })).json();
    assert.equal(one.links.summary, "/api/v1/designs/12/summary");
  });

  it("does not return another user's design", async () => {
    const { api } = store();
    const missing = await call(api, "/api/v1/designs/99/summary", { token: SAMPLE_TOKEN });
    assert.equal(missing.status, 404);
    const unknown = await call(api, "/api/v1/designs/nope", { token: SAMPLE_TOKEN });
    assert.equal(unknown.status, 404);
  });
});
