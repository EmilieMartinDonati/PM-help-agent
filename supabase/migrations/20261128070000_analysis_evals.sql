-- Versioned evaluations of the analysis (Qualité → Évaluations, `npm run eval`).
-- One row per evaluation: the version it measured (fingerprint of models,
-- prompts, schemas, computation rules and reference), the error rates, the
-- details per need, and the model's raw answers, so that a change of the
-- computation alone can be replayed without calling the model again.
create table public.analysis_evals (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  error text,
  -- Same key = same version (same models, prompts, schemas, rules, reference).
  version_key text not null,
  version_number integer not null,
  fingerprint jsonb not null,
  mode text not null check (mode in ('llm', 'rules', 'replay')),
  replay_of uuid references public.analysis_evals (id) on delete set null,
  runs integer not null,
  -- VersionEvalResult: error rates per run and summary, details per need.
  result jsonb,
  -- The model's answers, run by run then batch by batch.
  answers jsonb,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  duration_ms integer,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index analysis_evals_created_idx on public.analysis_evals (created_at desc);
create index analysis_evals_version_idx on public.analysis_evals (version_key);

alter table public.analysis_evals enable row level security;
create policy "Signed-in users can read analysis evaluations" on public.analysis_evals
  for select to authenticated using (true);
