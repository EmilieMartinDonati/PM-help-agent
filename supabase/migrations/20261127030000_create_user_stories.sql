-- User stories, written in two steps by the agent once an evolution is accepted.
--
-- - story_briefs (step 1, one per evolution): who is concerned (personas,
--   existing or proposed), the business need and what it answers. The product
--   owner reviews and corrects it before the stories are written.
-- - user_stories (step 2): one story per persona and need.

create table public.story_briefs (
  evolution_id uuid primary key references public.evolutions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'running', 'ready', 'failed')),
  -- [{ key, personaId, name, description, reason, feedbackIds, state: existing|proposed|accepted|rejected }]
  personas jsonb not null default '[]',
  business_need text not null default '',
  pain text not null default '',
  value text not null default '',
  strategy_link text not null default '',
  proposed_solutions text[] not null default '{}',
  to_dig boolean not null default false,
  questions text[] not null default '{}',
  po_edited boolean not null default false,
  model text,
  error text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_stories (
  id uuid primary key default gen_random_uuid(),
  evolution_id uuid not null references public.evolutions(id) on delete cascade,
  persona_id uuid references public.personas(id) on delete set null,
  persona_name text not null,
  need text not null,
  benefit text not null,
  development text not null,
  -- [{ given, when, then }]
  acceptance_criteria jsonb not null default '[]',
  complexity text,
  out_of_scope text[] not null default '{}',
  open_questions text[] not null default '{}',
  hypothesis boolean not null default false,
  position integer not null default 0,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index user_stories_evolution_idx on public.user_stories (evolution_id, position);

create trigger story_briefs_set_updated_at
  before update on public.story_briefs
  for each row execute function public.set_updated_at();
create trigger user_stories_set_updated_at
  before update on public.user_stories
  for each row execute function public.set_updated_at();

alter table public.story_briefs enable row level security;
alter table public.user_stories enable row level security;
create policy "Signed-in users can read story briefs" on public.story_briefs
  for select to authenticated using (true);
create policy "Signed-in users can read user stories" on public.user_stories
  for select to authenticated using (true);
