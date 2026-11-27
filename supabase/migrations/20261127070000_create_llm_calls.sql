-- Every LLM call, recorded by lib/llm-usage.ts (trackLlm): what for, which
-- model, when, how long, tokens, success. The cost is computed in code from
-- a price grid (lib/llm-pricing.ts), so a new price applies to the history.
create table public.llm_calls (
  id uuid primary key default gen_random_uuid(),
  usage text not null check (usage in ('triage', 'analysis', 'alignment', 'user_stories', 'configuration', 'eval_triage', 'eval_analysis', 'eval_rice')),
  model text not null,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  duration_ms integer not null,
  input_tokens integer not null default 0,
  cached_input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  success boolean not null,
  error text,
  -- e.g. { "items": 20 } = feedbacks in the batch, for the cost per feedback.
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index llm_calls_started_idx on public.llm_calls (started_at desc);
create index llm_calls_usage_idx on public.llm_calls (usage, started_at desc);

alter table public.llm_calls enable row level security;
create policy "Signed-in users can read LLM calls" on public.llm_calls
  for select to authenticated using (true);
