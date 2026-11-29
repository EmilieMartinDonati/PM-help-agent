-- The golden dataset of the evaluations (Qualité → Jeu de référence),
-- edited by hand. Empty tables = the app loads the demo dataset on first use.

create table public.golden_evolutions (
  key text primary key check (key ~ '^[a-z0-9-]{1,60}$'),
  label text not null check (length(trim(label)) between 1 and 120),
  kind text not null check (kind in ('new_feature', 'improvement', 'already_exists')),
  feature text,
  blocking text not null check (blocking in ('blocking', 'workaround', 'comfort')),
  frequency text not null check (frequency in ('daily', 'weekly', 'occasional')),
  breadth text not null check (breadth in ('team', 'individual')),
  clarity text not null check (clarity in ('explicit', 'partial', 'solution_only')),
  effort_size text not null check (effort_size in ('XS', 'S', 'M', 'L', 'XL')),
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.golden_feedbacks (
  id text primary key check (length(trim(id)) between 1 and 60),
  source text not null check (source in ('trustpilot', 'gorgias', 'email')),
  author_name text not null default '',
  author_email text,
  subject text,
  body text not null check (length(trim(body)) between 1 and 5000),
  rating smallint check (rating between 1 and 5),
  -- Expected triage. { module, feature, blocking } or null.
  expected_bug jsonb,
  -- Keys of golden_evolutions. Kept in sync by the app when a need is deleted.
  expected_requests text[] not null default '{}',
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create trigger golden_evolutions_set_updated_at before update on public.golden_evolutions
  for each row execute function public.set_updated_at();
create trigger golden_feedbacks_set_updated_at before update on public.golden_feedbacks
  for each row execute function public.set_updated_at();

alter table public.golden_evolutions enable row level security;
alter table public.golden_feedbacks enable row level security;
create policy "Signed-in users can read golden evolutions" on public.golden_evolutions for select to authenticated using (true);
create policy "Signed-in users can read golden feedbacks" on public.golden_feedbacks for select to authenticated using (true);
