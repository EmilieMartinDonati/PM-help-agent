-- The decoupled evaluations (npm run eval:grouping, eval:rice, eval:effort)
-- are logged apart in Coûts: eval_grouping and eval_effort (eval_rice exists).
alter table public.llm_calls drop constraint if exists llm_calls_usage_check;
alter table public.llm_calls add constraint llm_calls_usage_check check (
  usage in ('triage', 'analysis', 'grouping', 'rice', 'effort', 'alignment', 'user_stories', 'user_stories_review', 'configuration', 'eval_triage', 'eval_analysis', 'eval_grouping', 'eval_rice', 'eval_effort')
);
