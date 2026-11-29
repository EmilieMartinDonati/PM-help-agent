-- The effort size is estimated by its own LLM call ("Estimer"), on its own
-- model (EFFORT_PROVIDER / <PROVIDER>_EFFORT_MODEL): logged apart in Coûts.
alter table public.llm_calls drop constraint if exists llm_calls_usage_check;
alter table public.llm_calls add constraint llm_calls_usage_check check (
  usage in ('triage', 'analysis', 'grouping', 'rice', 'effort', 'alignment', 'user_stories', 'user_stories_review', 'configuration', 'eval_triage', 'eval_analysis', 'eval_rice')
);
