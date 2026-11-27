-- Modules of the product and their features.
--
-- A feature belongs to exactly one module, so the link is a foreign key on
-- `features.module_id` rather than an array of ids on `modules`. Supabase
-- still returns modules with a nested `features` array:
--   supabase.from('modules').select('*, features(*)')

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  criticity smallint not null check (criticity between 1 and 10),
  last_update_date date not null default current_date,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.features (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  criticity smallint not null check (criticity between 1 and 10),
  last_update_date date not null default current_date,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index features_module_id_idx on public.features (module_id);

-- Keep updated_at current.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger modules_set_updated_at
  before update on public.modules
  for each row execute function public.set_updated_at();

create trigger features_set_updated_at
  before update on public.features
  for each row execute function public.set_updated_at();

-- Row Level Security: nothing is readable with the public (publishable) key.
-- For now the app reads and writes from the server with the secret key, which
-- bypasses RLS. Once sign-in exists, signed-in users get access through these
-- policies (to be narrowed per organisation when the app becomes multi-tenant).
alter table public.modules enable row level security;
alter table public.features enable row level security;

create policy "Signed-in users can read modules" on public.modules
  for select to authenticated using (true);
create policy "Signed-in users can write modules" on public.modules
  for all to authenticated using (true) with check (true);

create policy "Signed-in users can read features" on public.features
  for select to authenticated using (true);
create policy "Signed-in users can write features" on public.features
  for all to authenticated using (true) with check (true);

-- Saves the whole configuration form in one transaction: upserts every module
-- and feature in the payload, and deletes those that are no longer in it.
-- `payload` is the form's `modules` array (camelCase keys, nested `features`).
create or replace function public.save_configuration(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(payload) <> 'array' then
    raise exception 'payload must be a JSON array of modules';
  end if;

  delete from public.modules
  where id not in (
    select (m ->> 'id')::uuid from jsonb_array_elements(payload) as m
  );

  insert into public.modules (id, name, description, criticity, last_update_date, position)
  select
    (m ->> 'id')::uuid,
    m ->> 'name',
    coalesce(m ->> 'description', ''),
    (m ->> 'criticity')::smallint,
    (m ->> 'lastUpdateDate')::date,
    (t.ord - 1)::integer
  from jsonb_array_elements(payload) with ordinality as t(m, ord)
  on conflict (id) do update set
    name = excluded.name,
    description = excluded.description,
    criticity = excluded.criticity,
    last_update_date = excluded.last_update_date,
    position = excluded.position;

  delete from public.features as f
  where not exists (
    select 1
    from jsonb_array_elements(payload) as m,
         jsonb_array_elements(coalesce(m -> 'features', '[]'::jsonb)) as feat
    where (feat ->> 'id')::uuid = f.id
  );

  insert into public.features (id, module_id, name, description, criticity, last_update_date, position)
  select
    (feat ->> 'id')::uuid,
    (m ->> 'id')::uuid,
    feat ->> 'name',
    coalesce(feat ->> 'description', ''),
    (feat ->> 'criticity')::smallint,
    (feat ->> 'lastUpdateDate')::date,
    (ft.ord - 1)::integer
  from jsonb_array_elements(payload) as m,
       jsonb_array_elements(coalesce(m -> 'features', '[]'::jsonb)) with ordinality as ft(feat, ord)
  on conflict (id) do update set
    module_id = excluded.module_id,
    name = excluded.name,
    description = excluded.description,
    criticity = excluded.criticity,
    last_update_date = excluded.last_update_date,
    position = excluded.position;
end;
$$;

revoke execute on function public.save_configuration(jsonb) from public, anon;
grant execute on function public.save_configuration(jsonb) to authenticated, service_role;
