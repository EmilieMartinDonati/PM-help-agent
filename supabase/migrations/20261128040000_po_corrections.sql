-- The product owner corrects the signals (impact and confidence follow) and
-- the effort; the AI keeps proposing. Its values are kept apart, so we know
-- at any time what the AI said and what the PO changed.
alter table public.evolutions
  -- Last signals proposed by the AI (rice_signals = the ones in force).
  add column ai_rice_signals jsonb,
  -- Last effort size proposed by the AI (rice_effort = the one in force).
  add column ai_effort_size text check (ai_effort_size in ('XS', 'S', 'M', 'L', 'XL')),
  -- PO corrections: { "blocking": { "value": "blocking", "aiValue": "comfort" }, "effort": {...} }.
  -- aiValue = what the AI proposed when the PO corrected: if a later analysis
  -- proposes something else, the field goes to po_to_review.
  add column po_overrides jsonb not null default '{}',
  -- Corrected fields on which the AI has changed its mind since.
  add column po_to_review text[] not null default '{}';

-- Existing rows: the signals in force were the AI's; a PO effort becomes a
-- correction whose AI value is unknown. Impact and confidence are no longer
-- edited directly: they follow the signals from now on.
update public.evolutions set ai_rice_signals = rice_signals;
update public.evolutions
set ai_effort_size = case rice_effort when 0.5 then 'XS' when 1 then 'S' when 2 then 'M' when 4 then 'L' when 8 then 'XL' end
where not ('effort' = any (po_edited_fields));
update public.evolutions
set po_overrides = jsonb_build_object('effort', jsonb_build_object(
  'value', case rice_effort when 0.5 then 'XS' when 1 then 'S' when 2 then 'M' when 4 then 'L' else 'XL' end,
  'aiValue', null))
where 'effort' = any (po_edited_fields);
update public.evolutions
set po_edited_fields = array(select f from unnest(po_edited_fields) f where f = 'reach');

-- Every PO decision, never updated or deleted: what the AI proposed, what the
-- PO chose, and what the model had in hand (for a later fine-tuning).
create table public.rice_corrections (
  id uuid primary key default gen_random_uuid(),
  evolution_id uuid not null references public.evolutions (id) on delete cascade,
  field text not null check (field in ('blocking', 'frequency', 'breadth', 'clarity', 'agreement', 'effort', 'reach')),
  -- edit / revert (back to the AI) / keep or accept_ai (answer to "à revoir") / auto_cleared (the AI now agrees).
  action text not null check (action in ('edit', 'revert', 'keep', 'accept_ai', 'auto_cleared')),
  ai_value text,
  previous_value text,
  new_value text,
  -- Snapshot of the AI proposal and of its input at that moment.
  ai_signals jsonb,
  ai_effort_size text,
  ai_rationale text,
  feedback_ids uuid[] not null default '{}',
  run_id uuid references public.analysis_runs (id) on delete set null,
  model text,
  rules_version text,
  created_at timestamptz not null default now()
);

create index rice_corrections_evolution_idx on public.rice_corrections (evolution_id, created_at);

alter table public.rice_corrections enable row level security;
create policy "Signed-in users can read RICE corrections" on public.rice_corrections
  for select to authenticated using (true);
