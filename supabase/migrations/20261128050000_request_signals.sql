-- The RICE call now judges each request on its own: severity, workaround
-- cost, frequency, audience and business stakes (clarity stays in its own
-- column). The code combines them into the evolution's signals.
-- { "severity": "costly_workaround", "workaroundCost": "hours_weekly", "frequency": "weekly",
--   "audience": "team", "businessStakes": "none" }. null = linked by an older analysis.
alter table public.evolution_feedbacks add column signals jsonb;
