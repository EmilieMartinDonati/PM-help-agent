-- Bug summary written during triage, and grouping of critical-bug alerts.

alter table public.feedbacks
  -- One sentence describing the bug ("Page blanche à l'ouverture d'un projet"),
  -- shown in the Bugs tab and in the dev channel instead of the whole message.
  add column bug_summary text,
  -- Set when this critical bug was not alerted on its own because an alert for
  -- the same module went out less than an hour before: points to that feedback.
  add column alert_grouped_with uuid references public.feedbacks (id) on delete set null;

alter table public.feedbacks drop constraint feedbacks_bug_fields_check;
alter table public.feedbacks add constraint feedbacks_bug_fields_check check (
  (is_bug and (triaged_at is null or bug_status is not null))
  or (not is_bug and bug_status is null and not is_critical and alerted_at is null
      and bug_summary is null and alert_grouped_with is null)
);

-- Critical bugs still waiting for their alert (retried if Slack was down).
create index feedbacks_pending_alerts_idx on public.feedbacks (received_at)
  where is_critical and alerted_at is null and alert_grouped_with is null;
