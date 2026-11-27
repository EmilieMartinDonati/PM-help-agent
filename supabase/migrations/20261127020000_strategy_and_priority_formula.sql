-- Strategy, premium customers and the priority formula.
--
-- - product_strategy: one row. The six-month strategy (free text, dictated
--   in Configuration → Stratégie) and the email domains of premium customers.
-- - agent_settings.formula: weights of the priority formula (Agent → Analyse).
--   Null = classic RICE.
-- - evolutions.strategic_fit: alignment with the strategy, set by the agent
--   with a one-line reason. strategy_version says which strategy text it was
--   judged against, so a new strategy triggers a new classification.

create table public.product_strategy (
  id boolean primary key default true check (id),
  strategy text not null default '' check (length(strategy) <= 6000),
  period_start date,
  premium_domains text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create trigger product_strategy_set_updated_at
  before update on public.product_strategy
  for each row execute function public.set_updated_at();

alter table public.product_strategy enable row level security;
create policy "Signed-in users can read the strategy" on public.product_strategy
  for select to authenticated using (true);

alter table public.agent_settings add column formula jsonb;

alter table public.evolutions
  add column strategic_fit text check (strategic_fit in ('aligned', 'neutral', 'off')),
  add column strategic_fit_reason text,
  add column strategy_version text;
