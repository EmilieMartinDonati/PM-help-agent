-- The product owner splits or merges evolutions (Évolutions → Matrice).
-- Every such decision is kept: which requests the agent had grouped, and how
-- the PO regrouped them. Grouping errors, for a later fine-tuning.
create table public.grouping_corrections (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('split', 'merge')),
  -- [{ id, title, problem, summary, kind, moduleId, featureId, feedbackIds,
  --    groupingConfidence, groupingDifferences, model, analyzedAt }]
  -- No foreign key: a merged evolution is deleted, its snapshot stays.
  before jsonb not null,
  after jsonb not null,
  -- The RICE was computed again by the LLM after the regrouping.
  recomputed boolean not null default false,
  created_at timestamptz not null default now()
);

create index grouping_corrections_created_idx on public.grouping_corrections (created_at);

alter table public.grouping_corrections enable row level security;
create policy "Signed-in users can read grouping corrections" on public.grouping_corrections
  for select to authenticated using (true);

-- The RICE computed again after a split or a merge is logged as a run too
-- (model, tokens), apart from the analyses of new requests.
alter table public.analysis_runs drop constraint analysis_runs_trigger_check;
alter table public.analysis_runs add constraint analysis_runs_trigger_check
  check (trigger in ('manual', 'cron', 'po_regroup'));
