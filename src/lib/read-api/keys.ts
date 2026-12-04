/**
 * Per-user read keys for Control Center.
 * The full key is shown once. Only its hash is stored.
 */

import { createHash, randomBytes } from "node:crypto";
import type { Queryable } from "../queryable.ts";

export const ACTIVE_KEY_LIMIT = 10;

export type StoredKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type CreatedKey = {
  id: string;
  name: string;
  prefix: string;
  token: string;
  createdAt: string;
};

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const token = `pv_${randomBytes(32).toString("base64url")}`;
  return { token, prefix: `${token.slice(0, 11)}…`, hash: hashApiKey(token) };
}

/** Bearer token, or the X-Api-Key header. Empty when the caller sent nothing. */
export function presentedApiKey(request: { headers: { get(name: string): string | null } }): string {
  const header = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (bearer?.[1]) return bearer[1].trim();
  return (request.headers.get("x-api-key") ?? "").trim();
}

export function isoStamp(value: unknown): string {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

function stampOrNull(value: unknown): string | null {
  const stamp = isoStamp(value);
  return stamp || null;
}

export async function listApiKeys(db: Queryable, userId: string): Promise<StoredKey[]> {
  const rows = await db.query<{
    id: string;
    name: string;
    prefix: string;
    created_at: unknown;
    last_used_at: unknown;
    revoked_at: unknown;
  }>(
    `select id, name, prefix, created_at, last_used_at, revoked_at
     from api_keys
     where user_id = $1
     order by created_at desc`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: isoStamp(row.created_at),
    lastUsedAt: stampOrNull(row.last_used_at),
    revokedAt: stampOrNull(row.revoked_at),
  }));
}

export async function createApiKey(
  db: Queryable,
  userId: string,
  name: string,
): Promise<{ ok: true; key: CreatedKey } | { ok: false; error: string }> {
  const label = name.trim().slice(0, 80);
  if (!label) return { ok: false, error: "Name the key, such as Control Center." };
  const people = await db.query<{ disabled: boolean }>(
    `select coalesce(disabled, false) as disabled from "user" where id = $1`,
    [userId],
  );
  if (!people[0] || people[0].disabled) return { ok: false, error: "This account cannot create a key." };
  const active = await db.query<{ n: number | string }>(
    `select count(*) as n from api_keys where user_id = $1 and revoked_at is null`,
    [userId],
  );
  if (Number(active[0]?.n ?? 0) >= ACTIVE_KEY_LIMIT) {
    return { ok: false, error: "You already have 10 active keys. Revoke one before creating another." };
  }
  const minted = generateApiKey();
  const id = `key_${randomBytes(9).toString("base64url")}`;
  const rows = await db.query<{ created_at: unknown }>(
    `insert into api_keys (id, user_id, name, prefix, key_hash)
     values ($1, $2, $3, $4, $5)
     returning created_at`,
    [id, userId, label, minted.prefix, minted.hash],
  );
  return {
    ok: true,
    key: {
      id,
      name: label,
      prefix: minted.prefix,
      token: minted.token,
      createdAt: isoStamp(rows[0]?.created_at),
    },
  };
}

export async function revokeApiKey(db: Queryable, userId: string, id: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `update api_keys
     set revoked_at = now()
     where id = $1 and user_id = $2 and revoked_at is null
     returning id`,
    [id, userId],
  );
  return rows.length > 0;
}

export async function lookupApiKey(
  db: Queryable,
  token: string,
): Promise<{ userId: string; keyId: string } | null> {
  const presented = token.trim();
  if (!presented) return null;
  const rows = await db.query<{ id: string; user_id: string; revoked_at: unknown; disabled: boolean }>(
    `select k.id, k.user_id, k.revoked_at, coalesce(u.disabled, false) as disabled
     from api_keys k
     join "user" u on u.id = k.user_id
     where k.key_hash = $1`,
    [hashApiKey(presented)],
  );
  const row = rows[0];
  if (!row || row.revoked_at || row.disabled) return null;
  return { userId: row.user_id, keyId: row.id };
}

export async function noteApiKeyUse(db: Queryable, keyId: string): Promise<void> {
  await db.query(`update api_keys set last_used_at = now() where id = $1 and revoked_at is null`, [keyId]);
}
