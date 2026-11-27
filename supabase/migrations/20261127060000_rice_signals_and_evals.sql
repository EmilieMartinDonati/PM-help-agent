-- Impact and confidence are computed by the code from signals the LLM reads
-- in the messages (blocking, frequency, breadth, clarity, agreement).
alter table public.evolutions add column rice_signals jsonb;

-- Results of the RICE evaluation against the golden dataset (Agent → Qualité).
create table public.eval_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'rice' check (kind in ('rice')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  model text,
  runs integer not null default 1,
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index eval_runs_created_idx on public.eval_runs (kind, created_at desc);
alter table public.eval_runs enable row level security;
create policy "Signed-in users can read eval runs" on public.eval_runs
  for select to authenticated using (true);
