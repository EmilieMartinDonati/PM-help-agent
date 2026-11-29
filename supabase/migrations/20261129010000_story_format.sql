-- The team's format of the user stories (Agent → User stories): sections to
-- write, exemplary stories the agent imitates, proofreading on or off.
alter table public.agent_settings drop constraint if exists agent_settings_scope_check;
alter table public.agent_settings add constraint agent_settings_scope_check check (scope in ('triage', 'analysis', 'user_stories'));
alter table public.agent_settings add column story_format jsonb;

-- The proofreading call is logged apart in the Coûts tab.
alter table public.llm_calls drop constraint if exists llm_calls_usage_check;
alter table public.llm_calls add constraint llm_calls_usage_check check (
  usage in ('triage', 'analysis', 'grouping', 'rice', 'alignment', 'user_stories', 'user_stories_review', 'configuration', 'eval_triage', 'eval_analysis', 'eval_rice')
);
