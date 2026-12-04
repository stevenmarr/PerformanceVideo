/** Create and revoke the signed-in user's Control Center keys. */

import { createServerFn } from "@tanstack/react-start";
import { writeAudit } from "@/lib/admin/access";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { fromSql } from "@/lib/queryable";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/read-api/keys";

export const listControlKeys = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return { keys: await listApiKeys(fromSql(sql), context.userId) };
  });

export const createControlKey = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((name: string) => String(name ?? ""))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const result = await createApiKey(fromSql(sql), context.userId, data);
    if (!result.ok) return { ok: false as const, error: result.error };
    await writeAudit(sql, context.userId, "api_key.create", "api_key", result.key.id, result.key.prefix);
    return { ok: true as const, key: result.key };
  });

export const revokeControlKey = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => String(id ?? ""))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const revoked = await revokeApiKey(fromSql(sql), context.userId, data);
    if (!revoked) return { ok: false as const, error: "That key is already revoked, or it is not yours." };
    await writeAudit(sql, context.userId, "api_key.revoke", "api_key", data, "revoked");
    return { ok: true as const, error: null };
  });
