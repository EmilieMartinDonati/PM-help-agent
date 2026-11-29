-- Grouping and estimation are separate: the analysis (cron, "Regrouper")
-- only groups the requests; the RICE is estimated when the product owner
-- clicks "Estimer". The estimate is dated, with the number of requests it
-- was made on, so the app can show "+N depuis l'estimation".

alter table public.evolutions
  -- null = not estimated yet (grouped, waiting for "Estimer").
  add column estimated_at timestamptz,
  add column estimated_requests integer check (estimated_requests >= 0);

-- Existing evolutions: estimated by their last analysis, on the requests they have.
update public.evolutions e
set
  estimated_at = greatest(
    coalesce((select r.started_at from public.analysis_runs r where r.id = e.last_run_id), e.updated_at),
    coalesce((select max(tf.created_at) from public.topic_feedbacks tf where tf.topic_id = e.id), e.created_at)
  ),
  estimated_requests = (select count(*) from public.topic_feedbacks tf where tf.topic_id = e.id);

-- An estimation run ("Estimer").
alter table public.analysis_runs drop constraint analysis_runs_trigger_check;
alter table public.analysis_runs add constraint analysis_runs_trigger_check
  check (trigger in ('manual', 'cron', 'po_regroup', 'estimate'));
