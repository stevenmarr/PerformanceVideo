-- Read-only keys for Control Center. The secret is stored as a hash.
-- Revoke sets revoked_at. The row stays so the prefix can still be recognized.

create table if not exists api_keys (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists api_keys_user_idx on api_keys (user_id);
