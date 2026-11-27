-- Simpler user stories: the agent writes each story as one text the product
-- owner edits freely. story_briefs only keeps the writing status per evolution.
alter table public.user_stories add column body text not null default '';
alter table public.user_stories add column po_edited boolean not null default false;
