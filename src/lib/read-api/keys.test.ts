import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pendingMigrations } from "../../../scripts/migration-plan.mjs";
import type { Queryable } from "../queryable.ts";
import { createApiKey, hashApiKey, listApiKeys, lookupApiKey, presentedApiKey, revokeApiKey } from "./keys.ts";

async function database(): Promise<Queryable> {
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(process.cwd(), "migrations");
  const entries = await readdir(dir);
  for (const { name } of pendingMigrations(entries, [])) {
    if (!name.endsWith(".sql")) continue;
    await pg.exec(await readFile(join(dir, name), "utf8"));
  }
  return {
    query: async <T = Record<string, unknown>>(text: string, params?: unknown[]) => {
      const result = await pg.query(text, params);
      return result.rows as T[];
    },
  };
}

async function user(db: Queryable, id: string, email: string) {
  await db.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, $2, $3, true, now(), now())`,
    [id, id, email],
  );
}

describe("API keys", () => {
  it("creates a key, accepts only that secret, and stops after revoke", async () => {
    const db = await database();
    await user(db, "user-a", "a@example.com");
    await user(db, "user-b", "b@example.com");
    const created = await createApiKey(db, "user-a", "Control Center");
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.match(created.key.token, /^pv_/);
    assert.equal(created.key.prefix.endsWith("…"), true);
    assert.equal(created.key.token.includes(created.key.prefix.slice(0, 8)), true);
    const stored = await db.query<{ key_hash: string; token: string | null }>(
      `select key_hash from api_keys where id = $1`,
      [created.key.id],
    );
    assert.equal(stored[0]?.key_hash, hashApiKey(created.key.token));
    assert.equal(JSON.stringify(stored).includes(created.key.token), false);

    const header = presentedApiKey({ headers: { get: (name) => (name === "authorization" ? `Bearer ${created.key.token}` : null) } });
    assert.deepEqual(await lookupApiKey(db, header), { userId: "user-a", keyId: created.key.id });
    assert.equal(await lookupApiKey(db, "pv_wrong"), null);

    assert.equal(await revokeApiKey(db, "user-b", created.key.id), false);
    assert.deepEqual(await lookupApiKey(db, created.key.token), { userId: "user-a", keyId: created.key.id });
    assert.equal(await revokeApiKey(db, "user-a", created.key.id), true);
    assert.equal(await lookupApiKey(db, created.key.token), null);
    const listed = await listApiKeys(db, "user-a");
    assert.equal(listed[0]?.revokedAt == null, false);
    assert.equal(await revokeApiKey(db, "user-a", created.key.id), false);
  });

  it("hides a key when the account is disabled", async () => {
    const db = await database();
    await user(db, "user-a", "a@example.com");
    const created = await createApiKey(db, "user-a", "Laptop");
    assert.equal(created.ok, true);
    if (!created.ok) return;
    await db.query(`update "user" set disabled = true where id = $1`, ["user-a"]);
    assert.equal(await lookupApiKey(db, created.key.token), null);
    const again = await createApiKey(db, "user-a", "Another");
    assert.equal(again.ok, false);
  });
});
