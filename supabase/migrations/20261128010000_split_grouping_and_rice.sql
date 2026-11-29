-- The analysis now makes two LLM calls per batch: the grouping, then the RICE
-- signals. Each one is logged under its own usage ('analysis' stays for the
-- history of the former single call).
alter table public.llm_calls drop constraint if exists llm_calls_usage_check;
alter table public.llm_calls add constraint llm_calls_usage_check check (
  usage in ('triage', 'analysis', 'grouping', 'rice', 'alignment', 'user_stories', 'configuration', 'eval_triage', 'eval_analysis', 'eval_rice')
);

-- What the grouping call says about its own grouping: how sure it is that the
-- requests express the same need, and how they differ. null = older analysis.
alter table public.evolutions
  add column grouping_confidence text check (grouping_confidence in ('high', 'medium', 'low')),
  add column grouping_differences text;
