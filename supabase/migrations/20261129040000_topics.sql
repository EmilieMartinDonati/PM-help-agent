-- Sujets: what customers talk about, whatever its nature. The grouping of
-- feedbacks moves from evolutions to topics, common to every nature:
--   topics            one per subject: nature, title, description, module…
--   topic_feedbacks   the feedbacks behind a subject (was evolution_feedbacks)
--   evolutions        a topic of nature "request" seen for arbitration (RICE,
--                     PO corrections, strategy, status, user stories): same id.
-- No data is lost: every evolution becomes a topic of nature "request".

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  nature text not null check (nature in ('bug', 'request', 'usage', 'opinion')),
  title text not null check (length(trim(title)) > 0),
  -- The customer problem, not the solution.
  problem text not null default '',
  -- What customers say, concretely.
  summary text not null default '',
  module_id uuid references public.modules (id) on delete set null,
  feature_id uuid references public.features (id) on delete set null,
  -- How sure the agent was of the grouping, and how the feedbacks differ.
  grouping_confidence text check (grouping_confidence in ('high', 'medium', 'low')),
  grouping_differences text,
  -- The analysis that last added feedbacks to it.
  last_run_id uuid references public.analysis_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index topics_nature_idx on public.topics (nature, updated_at desc);
create trigger topics_set_updated_at
  before update on public.topics
  for each row execute function public.set_updated_at();

-- 1. Every evolution becomes a topic of nature "request", with the same id.
insert into public.topics (id, nature, title, problem, summary, module_id, feature_id, grouping_confidence, grouping_differences, last_run_id, created_at, updated_at)
select id, 'request', title, problem, summary, module_id, feature_id, grouping_confidence, grouping_differences, last_run_id, created_at, updated_at
from public.evolutions;

-- 2. An evolution is the arbitration side of its topic: same id, deleted with it.
alter table public.evolutions alter column id drop default;
alter table public.evolutions add constraint evolutions_topic_fkey foreign key (id) references public.topics (id) on delete cascade;
alter table public.evolutions
  drop column title,
  drop column problem,
  drop column summary,
  drop column module_id,
  drop column feature_id,
  drop column grouping_confidence,
  drop column grouping_differences;

-- 3. The feedbacks behind a subject: evolution_feedbacks becomes topic_feedbacks.
alter table public.evolution_feedbacks rename to topic_feedbacks;
alter table public.topic_feedbacks rename column evolution_id to topic_id;
alter table public.topic_feedbacks drop constraint evolution_feedbacks_evolution_id_fkey;
alter table public.topic_feedbacks add constraint topic_feedbacks_topic_id_fkey foreign key (topic_id) references public.topics (id) on delete cascade;
alter table public.topic_feedbacks rename constraint evolution_feedbacks_pkey to topic_feedbacks_pkey;
alter table public.topic_feedbacks rename constraint evolution_feedbacks_feedback_id_fkey to topic_feedbacks_feedback_id_fkey;
alter table public.topic_feedbacks rename constraint evolution_feedbacks_run_id_fkey to topic_feedbacks_run_id_fkey;
alter index public.evolution_feedbacks_feedback_id_idx rename to topic_feedbacks_feedback_id_idx;

alter table public.topics enable row level security;
create policy "Signed-in users can read topics" on public.topics
  for select to authenticated using (true);
