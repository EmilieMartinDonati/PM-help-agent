-- Customer feedback coming from every channel, in one table, before analysis.
-- One row per email, Trustpilot review or Gorgias ticket.

create type public.feedback_source as enum ('email', 'trustpilot', 'gorgias');

create table public.feedbacks (
  id uuid primary key default gen_random_uuid(),
  source public.feedback_source not null,
  -- Id in the source system (Message-ID, Trustpilot review id, Gorgias ticket id).
  external_id text not null,
  author_name text,
  author_email text,
  subject text,
  body text not null,
  -- Trustpilot stars (1 to 5); null for the other channels.
  rating smallint check (rating between 1 and 5),
  received_at timestamptz not null,
  -- Original payload, kept for traceability and later re-analysis.
  raw jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new', 'analyzed', 'archived')),
  created_at timestamptz not null default now(),
  -- The same webhook or email can arrive twice: ignore duplicates.
  unique (source, external_id)
);

create index feedbacks_received_at_idx on public.feedbacks (received_at desc);

-- Where the IMAP sync stopped, per mailbox, so each run only fetches new emails.
create table public.email_sync_state (
  mailbox text primary key,
  uid_validity bigint not null,
  last_uid bigint not null default 0,
  last_synced_at timestamptz not null default now()
);

-- Same approach as modules/features: written from the server with the secret
-- key for now; signed-in users can read once sign-in exists.
alter table public.feedbacks enable row level security;
alter table public.email_sync_state enable row level security;

create policy "Signed-in users can read feedbacks" on public.feedbacks
  for select to authenticated using (true);
create policy "Signed-in users can update feedbacks" on public.feedbacks
  for update to authenticated using (true) with check (true);
