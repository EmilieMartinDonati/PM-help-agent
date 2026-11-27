-- Rules of the agent, written by the product owner or customer service.
--
-- Two kinds, on purpose:
-- - agent_settings: rules applied by the code (threshold, modules always
--   critical, keywords that make a bug blocking). Reliable and testable.
-- - agent_rules: instructions in plain text, added to the LLM prompt.
--
-- Every triage and analysis records the version of the rules it used;
-- agent_rule_snapshots keeps the content of each version.

create table public.agent_settings (
  scope text primary key check (scope in ('triage', 'analysis')),
  -- Triage: a bug is critical at or above this criticity. Null = default (8).
  critical_threshold smallint check (critical_threshold between 1 and 10),
  -- Triage: any bug on these modules is critical.
  always_critical_module_ids uuid[] not null default '{}',
  -- Triage: a bug whose message contains one of these is blocking.
  blocking_keywords text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.agent_rules (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('triage', 'analysis')),
  text text not null check (length(trim(text)) between 1 and 500),
  author text not null default 'product_owner' check (author in ('product_owner', 'customer_service')),
  enabled boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index agent_rules_scope_idx on public.agent_rules (scope, position);

create trigger agent_rules_set_updated_at
  before update on public.agent_rules
  for each row execute function public.set_updated_at();
create trigger agent_settings_set_updated_at
  before update on public.agent_settings
  for each row execute function public.set_updated_at();

create table public.agent_rule_snapshots (
  version text primary key,
  scope text not null check (scope in ('triage', 'analysis')),
  -- Settings and enabled instructions, as sent to the code and the prompt.
  content jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.feedbacks add column triage_rules_version text;
alter table public.analysis_runs add column rules_version text;

alter table public.agent_settings enable row level security;
alter table public.agent_rules enable row level security;
alter table public.agent_rule_snapshots enable row level security;

create policy "Signed-in users can read agent settings" on public.agent_settings
  for select to authenticated using (true);
create policy "Signed-in users can read agent rules" on public.agent_rules
  for select to authenticated using (true);
create policy "Signed-in users can read rule snapshots" on public.agent_rule_snapshots
  for select to authenticated using (true);
