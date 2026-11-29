-- Clean-up of the first version of the user stories (brief, then stories in
-- separate fields). Now: one story per evolution, a single text (body).

-- 1. The writing status belongs to the evolution (it exists before any story,
--    and when the writing fails): moved from story_briefs to evolutions.
alter table public.evolutions
  add column stories_status text check (stories_status in ('pending', 'running', 'ready', 'failed')),
  add column stories_error text,
  -- When the status last changed: a "running" too old is a dead run.
  add column stories_updated_at timestamptz;

update public.evolutions e
set stories_status = b.status, stories_error = b.error, stories_updated_at = b.updated_at
from public.story_briefs b
where b.evolution_id = e.id;

-- 2. The brief itself is no longer written or read.
drop table public.story_briefs;

-- 3. Columns of the first version, no longer filled: the whole story is in body.
alter table public.user_stories
  drop column need,
  drop column benefit,
  drop column development,
  drop column acceptance_criteria,
  drop column complexity,
  drop column out_of_scope,
  drop column open_questions;
