-- Qualité is now organised by agent (Tri, Analyse, User stories). The
-- versioned evaluations of every agent share one table: analysis_evals
-- becomes agent_evals, with the agent evaluated. Existing rows are analyses.
alter table public.analysis_evals rename to agent_evals;
alter table public.agent_evals add column agent text not null default 'analysis' check (agent in ('triage', 'analysis'));
alter index public.analysis_evals_created_idx rename to agent_evals_created_idx;
alter index public.analysis_evals_version_idx rename to agent_evals_version_idx;
create index agent_evals_agent_idx on public.agent_evals (agent, created_at desc);

-- The first RICE evaluation (one run, no versions), replaced by agent_evals.
drop table if exists public.eval_runs;
