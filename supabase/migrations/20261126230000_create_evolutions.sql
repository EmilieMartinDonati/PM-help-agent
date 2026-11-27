-- Evolutions: customer needs grouped from feature requests, with their RICE
-- prioritisation. One evolution has many source feedbacks (evolution_feedbacks),
-- and a feedback can feed several evolutions.
--
-- Frequencies (number of requests, last 7/30 days, channels) are not stored:
-- the app computes them from evolution_feedbacks.

create type public.evolution_kind as enum ('new_feature', 'improvement', 'already_exists');
create type public.evolution_status as enum ('to_review', 'accepted', 'rejected', 'shipped');

create table public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('manual', 'cron')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  -- "groq/openai/gpt-oss-20b", or "rules" without an LLM key.
  model text,
  feedbacks_processed integer not null default 0,
  evolutions_created integer not null default 0,
  evolutions_updated integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  error text
);

create table public.evolutions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  -- The customer problem, not the solution.
  problem text not null default '',
  -- What customers ask for, concretely.
  summary text not null default '',
  kind public.evolution_kind not null,
  module_id uuid references public.modules (id) on delete set null,
  feature_id uuid references public.features (id) on delete set null,
  status public.evolution_status not null default 'to_review',

  -- RICE. Reach null = the number of source feedbacks (computed).
  rice_reach integer check (rice_reach >= 0),
  rice_impact numeric(3, 2) not null default 1 check (rice_impact in (0.25, 0.5, 1, 2, 3)),
  rice_confidence numeric(3, 2) not null default 0.8 check (rice_confidence in (0.5, 0.8, 1)),
  -- Person-weeks: XS 0.5, S 1, M 2, L 4, XL 8.
  rice_effort numeric(4, 2) not null default 2 check (rice_effort in (0.5, 1, 2, 4, 8)),
  -- Why the agent proposed these values.
  rice_rationale text not null default '',
  -- RICE fields set by the product owner: later analyses never overwrite them.
  po_edited_fields text[] not null default '{}',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_run_id uuid references public.analysis_runs (id) on delete set null
);

create table public.evolution_feedbacks (
  evolution_id uuid not null references public.evolutions (id) on delete cascade,
  feedback_id uuid not null references public.feedbacks (id) on delete cascade,
  -- The part of the message that justifies the link.
  quote text not null default '',
  run_id uuid references public.analysis_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (evolution_id, feedback_id)
);

create index evolution_feedbacks_feedback_id_idx on public.evolution_feedbacks (feedback_id);
create index evolutions_status_idx on public.evolutions (status);

create trigger evolutions_set_updated_at
  before update on public.evolutions
  for each row execute function public.set_updated_at();

-- Same approach as the other tables: written from the server with the secret
-- key for now; signed-in users get access once sign-in exists.
alter table public.analysis_runs enable row level security;
alter table public.evolutions enable row level security;
alter table public.evolution_feedbacks enable row level security;

create policy "Signed-in users can read analysis runs" on public.analysis_runs
  for select to authenticated using (true);
create policy "Signed-in users can read evolutions" on public.evolutions
  for select to authenticated using (true);
create policy "Signed-in users can update evolutions" on public.evolutions
  for update to authenticated using (true) with check (true);
create policy "Signed-in users can read evolution sources" on public.evolution_feedbacks
  for select to authenticated using (true);
