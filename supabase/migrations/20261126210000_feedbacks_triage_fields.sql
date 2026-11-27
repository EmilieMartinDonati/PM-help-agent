-- Triage of feedbacks: bug and/or feature request, and the bug fields.
--
-- Lifecycle of a feedback:
--   1. received        → stored raw, triaged_at is null
--   2. triaged (live)  → is_bug / is_feature_request set by the LLM, triaged_at set
--                        bugs: feature/module, is_blocking, is_critical, bug_status
--   3. analyzed        → feature requests grouped into Evolutions (button or cron)

create type public.bug_status as enum ('new', 'acknowledged', 'resolved');

alter table public.feedbacks
  -- Link to the original: Trustpilot review, Gorgias ticket, Gmail message.
  add column source_url text,

  -- Triage. A message can be both a bug and a feature request.
  add column triaged_at timestamptz,
  add column is_bug boolean not null default false,
  add column is_feature_request boolean not null default false,

  -- Bugs. is_blocking comes from the LLM; is_critical is decided by the code
  -- (blocking, or concerned feature above the criticity threshold).
  add column module_id uuid references public.modules (id) on delete set null,
  add column feature_id uuid references public.features (id) on delete set null,
  add column is_blocking boolean,
  add column is_critical boolean not null default false,
  add column bug_status public.bug_status,
  -- When the critical-bug alert was sent to the dev channel (avoids duplicates).
  add column alerted_at timestamptz,

  -- Feature requests: already processed by an Evolutions analysis.
  add column analyzed boolean not null default false,

  -- Bug fields only make sense on bugs; a triaged bug always has a status.
  add constraint feedbacks_bug_fields_check check (
    (is_bug and (triaged_at is null or bug_status is not null))
    or (not is_bug and bug_status is null and not is_critical and alerted_at is null)
  ),
  add constraint feedbacks_analyzed_check check (not analyzed or is_feature_request);

-- Replaced by triaged_at, analyzed and bug_status.
alter table public.feedbacks drop column status;

-- The three queues the app reads.
create index feedbacks_untriaged_idx on public.feedbacks (received_at) where triaged_at is null;
create index feedbacks_open_bugs_idx on public.feedbacks (received_at desc) where is_bug and bug_status <> 'resolved';
create index feedbacks_pending_requests_idx on public.feedbacks (received_at) where is_feature_request and not analyzed;
create index feedbacks_feature_id_idx on public.feedbacks (feature_id);
