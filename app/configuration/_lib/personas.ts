/** A stakeholder of the product, used as the "En tant que…" of user stories. */
export interface Persona {
  id: string;
  name: string;
  description: string;
  position: number;
}

export const MAX_PERSONAS = 15;
export const MAX_PERSONA_NAME = 80;
export const MAX_PERSONA_DESCRIPTION = 600;

/** Same list as the migration, for demo mode without Supabase. */
export const DEFAULT_PERSONAS: Omit<Persona, "id">[] = [
  { name: "Cheffe de projet", description: "Planifie les projets, répartit les tâches et suit l'avancement au quotidien. Rend compte à sa direction.", position: 0 },
  { name: "Membre d'équipe", description: "Exécute les tâches qui lui sont assignées, commente et met à jour leur statut, souvent plusieurs fois par jour.", position: 1 },
  { name: "Manager / direction", description: "Suit plusieurs projets de haut niveau : avancement, retards, charge. Consulte surtout les tableaux de bord et les rapports.", position: 2 },
  { name: "Invité client", description: "Personne extérieure invitée sur un projet pour suivre l'avancement ou valider des livrables. Droits limités.", position: 3 },
  { name: "Admin de l'espace", description: "Gère les membres, les invitations, les rôles, la connexion SSO et les intégrations de l'entreprise.", position: 4 },
  { name: "Responsable facturation", description: "Gère l'abonnement, les sièges, les moyens de paiement et les factures.", position: 5 },
];
