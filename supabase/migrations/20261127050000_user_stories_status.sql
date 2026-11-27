-- Status of a user story: draft (written by the agent or edited), validated
-- by the product owner, synced (sent to Jira, later).
alter table public.user_stories
  add column status text not null default 'draft' check (status in ('draft', 'validated', 'synced'));
