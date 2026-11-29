-- The product owner can also correct the alignment with the strategy.
-- evolutions.strategic_fit stays the agent's judgment; the PO's correction
-- lives in po_overrides.alignment (same rule as the RICE fields: kept until
-- the agent changes its mind on a new strategy, then "à revoir").
alter table public.rice_corrections drop constraint rice_corrections_field_check;
alter table public.rice_corrections add constraint rice_corrections_field_check
  check (field in ('blocking', 'frequency', 'breadth', 'clarity', 'agreement', 'effort', 'reach', 'alignment'));

-- For an alignment decision: the strategy text the agent judged against
-- (the text changes over time, and a fine-tuning needs the one of that moment).
alter table public.rice_corrections add column strategy text;
