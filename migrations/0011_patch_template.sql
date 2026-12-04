-- The account's patch-line template. A show can still keep its own copy in the drawing.

create table if not exists patch_line_templates (
  user_id text primary key references "user" (id) on delete cascade,
  source_template text not null,
  separator_text text not null,
  destination_template text not null,
  updated_at timestamptz not null default now()
);
