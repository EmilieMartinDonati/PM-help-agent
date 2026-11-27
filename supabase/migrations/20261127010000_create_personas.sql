-- Personas: the stakeholders of the product ("cheffe de projet", "invité
-- client"…). User stories pick their stakeholder from this list.

create table public.personas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  -- Who they are, what they do with the product, what matters to them.
  description text not null default '' check (length(description) <= 600),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger personas_set_updated_at
  before update on public.personas
  for each row execute function public.set_updated_at();

alter table public.personas enable row level security;
create policy "Signed-in users can read personas" on public.personas
  for select to authenticated using (true);

-- Starting list, edited by the product owner in Configuration.
insert into public.personas (name, description, position) values
  ('Cheffe de projet', 'Planifie les projets, répartit les tâches et suit l''avancement au quotidien. Rend compte à sa direction.', 0),
  ('Membre d''équipe', 'Exécute les tâches qui lui sont assignées, commente et met à jour leur statut, souvent plusieurs fois par jour.', 1),
  ('Manager / direction', 'Suit plusieurs projets de haut niveau : avancement, retards, charge. Consulte surtout les tableaux de bord et les rapports.', 2),
  ('Invité client', 'Personne extérieure invitée sur un projet pour suivre l''avancement ou valider des livrables. Droits limités.', 3),
  ('Admin de l''espace', 'Gère les membres, les invitations, les rôles, la connexion SSO et les intégrations de l''entreprise.', 4),
  ('Responsable facturation', 'Gère l''abonnement, les sièges, les moyens de paiement et les factures.', 5);
