import type { Module } from "./types";

/**
 * Bogus data standing in for the `Modules` SQL collection (with `features`
 * already populated from the `Features` collection), for a project management
 * SaaS. Same content as supabase/seed.sql (generated from this file).
 */
export const mockModules: Module[] = [
  {
    id: "130e961c-a83d-57d9-a2cf-d557b4d3790e",
    name: "Projets",
    description: "Création et pilotage des projets : statuts, jalons, modèles et archivage.",
    criticity: 9,
    lastUpdateDate: "2026-11-12",
    features: [
      { id: "8b094c04-952d-5d00-9f3b-46ff3d68d5a8", name: "Création de projets", description: "Créer un projet avec son équipe, ses dates et son statut.", criticity: 9, lastUpdateDate: "2026-10-02" },
      { id: "86ecb899-50f9-583a-bd01-1374b271cc77", name: "Modèles de projet", description: "Démarrer un projet à partir d'un modèle réutilisable (lancement produit, onboarding client…).", criticity: 5, lastUpdateDate: "2026-08-19" },
      { id: "f248b89b-e536-58a5-9964-a07dc4898135", name: "Jalons", description: "Poser des jalons datés et suivre leur avancement.", criticity: 7, lastUpdateDate: "2026-11-12" },
      { id: "e11753a2-edd7-5cb4-8b97-db6734967648", name: "Archivage des projets", description: "Archiver un projet terminé et le restaurer si besoin.", criticity: 4, lastUpdateDate: "2026-05-28" },
    ],
  },
  {
    id: "31d93c00-62b1-5386-b076-476936c7e0b4",
    name: "Tâches",
    description: "Gestion des tâches : création, assignation, priorités, échéances et dépendances.",
    criticity: 10,
    lastUpdateDate: "2026-11-20",
    features: [
      { id: "8e0d6147-3932-57b5-b603-c4d45935f8b1", name: "Création et assignation des tâches", description: "Créer une tâche, l'assigner à un ou plusieurs membres.", criticity: 10, lastUpdateDate: "2026-11-20" },
      { id: "248f53bc-32c4-5dbc-882c-72255ce85dd8", name: "Sous-tâches", description: "Découper une tâche en sous-tâches avec leur propre statut.", criticity: 7, lastUpdateDate: "2026-09-09" },
      { id: "fe5675e2-aeb0-5bbd-91b3-0337957c33bf", name: "Priorités et échéances", description: "Définir une priorité et une date d'échéance, avec rappels.", criticity: 8, lastUpdateDate: "2026-10-15" },
      { id: "d0df08de-30a9-54bb-8b82-2c440968e01b", name: "Dépendances entre tâches", description: "Lier des tâches (« bloquée par ») et décaler automatiquement les dates.", criticity: 6, lastUpdateDate: "2026-07-22" },
      { id: "1530a571-f7a6-5be5-84b4-96015e82511c", name: "Champs personnalisés", description: "Ajouter des champs (texte, nombre, liste) aux tâches d'un projet.", criticity: 5, lastUpdateDate: "2026-06-30" },
    ],
  },
  {
    id: "eb24a0e4-1082-5737-9c33-22b1ccaae55f",
    name: "Vues",
    description: "Les différentes façons de visualiser un projet.",
    criticity: 8,
    lastUpdateDate: "2026-11-05",
    features: [
      { id: "a7eaebd5-e3b2-5fe0-84e3-65635e93c215", name: "Tableau Kanban", description: "Déplacer les tâches entre colonnes par glisser-déposer.", criticity: 9, lastUpdateDate: "2026-11-05" },
      { id: "f036a78c-267b-502c-9457-5908261cd3fb", name: "Vue liste", description: "Liste triable et groupable des tâches d'un projet.", criticity: 7, lastUpdateDate: "2026-09-27" },
      { id: "dd09bb43-8868-5e7a-bac9-0a325f75a2b0", name: "Diagramme de Gantt", description: "Timeline des tâches et dépendances, avec glisser-déposer des dates.", criticity: 7, lastUpdateDate: "2026-10-21" },
      { id: "0e30a56d-02a8-506d-8975-32e358656c69", name: "Calendrier", description: "Tâches affichées par date d'échéance, au mois ou à la semaine.", criticity: 6, lastUpdateDate: "2026-08-04" },
      { id: "522b29b8-4e20-5ea2-b3da-e926a32a18cb", name: "Filtres et vues enregistrées", description: "Filtrer par assigné, statut ou étiquette, et enregistrer la vue.", criticity: 5, lastUpdateDate: "2026-07-11" },
    ],
  },
  {
    id: "af2735dd-a0f0-55d3-898b-9f14e150c9c6",
    name: "Collaboration",
    description: "Échanger autour des tâches : commentaires, fichiers, notifications.",
    criticity: 7,
    lastUpdateDate: "2026-10-28",
    features: [
      { id: "0f94f947-7822-5d84-aa51-7e5ab65f89c6", name: "Commentaires et mentions", description: "Commenter une tâche et mentionner un collègue avec @.", criticity: 8, lastUpdateDate: "2026-10-28" },
      { id: "0b5fc25e-17f9-5779-a0bd-8c5050e2bf90", name: "Pièces jointes", description: "Joindre des fichiers à une tâche, avec aperçu.", criticity: 7, lastUpdateDate: "2026-09-14" },
      { id: "a47724be-8920-5f3b-9114-3713e847d01a", name: "Notifications", description: "Notifications dans l'app et par email (assignation, mention, échéance).", criticity: 6, lastUpdateDate: "2026-10-03" },
      { id: "cc749432-ab67-5e88-94a7-fdcbf2b583b0", name: "Fil d'activité", description: "Historique des changements d'une tâche et d'un projet.", criticity: 4, lastUpdateDate: "2026-04-16" },
    ],
  },
  {
    id: "5b566e5b-6db9-50d6-b04d-113615659a64",
    name: "Équipes et permissions",
    description: "Espaces de travail, membres, invités et droits d'accès.",
    criticity: 9,
    lastUpdateDate: "2026-11-17",
    features: [
      { id: "66899d63-d8c4-5b56-8801-e79a9fe32da2", name: "Espaces de travail", description: "Regrouper équipes et projets dans un espace de travail.", criticity: 8, lastUpdateDate: "2026-06-12" },
      { id: "065a7e66-216e-5e47-adc5-8cce20a12e27", name: "Invitations", description: "Inviter des membres et des invités externes par email.", criticity: 7, lastUpdateDate: "2026-10-09" },
      { id: "781114c0-93cd-5c35-a659-61de213bc7a1", name: "Rôles et permissions", description: "Rôles admin, membre et invité ; projets privés.", criticity: 10, lastUpdateDate: "2026-11-17" },
      { id: "4c98031e-82c3-51e6-81f8-83e4169d3c23", name: "Connexion SSO", description: "Connexion via Google Workspace et Microsoft Entra ID (offre Entreprise).", criticity: 9, lastUpdateDate: "2026-09-30" },
    ],
  },
  {
    id: "707ca884-df22-570b-858a-073d9f10fb5e",
    name: "Suivi du temps",
    description: "Temps passé et charge de l'équipe.",
    criticity: 6,
    lastUpdateDate: "2026-08-26",
    features: [
      { id: "3acab5b8-0745-50cd-9f53-fb5534ee59e3", name: "Saisie des temps", description: "Chronomètre et saisie manuelle du temps passé sur une tâche.", criticity: 6, lastUpdateDate: "2026-08-26" },
      { id: "aaab6d3e-b09e-5bbd-ace7-d1992d75098f", name: "Charge de l'équipe", description: "Vue de la charge par personne et par semaine.", criticity: 5, lastUpdateDate: "2026-07-01" },
    ],
  },
  {
    id: "3b1e40de-8b41-51d8-bde5-7f0b5301422c",
    name: "Rapports",
    description: "Tableaux de bord et rapports d'avancement.",
    criticity: 5,
    lastUpdateDate: "2026-09-18",
    features: [
      { id: "6cc91a09-e25a-51d9-bcab-95adb0218620", name: "Tableaux de bord", description: "Widgets d'avancement, de retard et de charge, partageables.", criticity: 5, lastUpdateDate: "2026-09-18" },
      { id: "e4142807-41ac-5d74-a891-939b697c224a", name: "Burndown", description: "Graphique burndown par sprint ou par jalon.", criticity: 4, lastUpdateDate: "2026-06-05" },
      { id: "63240c38-63bb-52f4-bc93-958071ab7bc7", name: "Export CSV", description: "Export des tâches et des rapports au format CSV.", criticity: 3, lastUpdateDate: "2026-03-24" },
    ],
  },
  {
    id: "863f3458-ee8c-565f-8537-2f3035893720",
    name: "Intégrations",
    description: "Connexions avec les outils de l'équipe.",
    criticity: 6,
    lastUpdateDate: "2026-10-14",
    features: [
      { id: "845e7a96-fe50-52ec-9288-c0fcf2a3ded0", name: "Intégration Slack", description: "Notifications de projet dans un canal Slack et création de tâche depuis Slack.", criticity: 6, lastUpdateDate: "2026-10-14" },
      { id: "30ac17c7-c0b9-592d-b7c8-c1abce17d442", name: "Google Drive", description: "Joindre un fichier Google Drive à une tâche.", criticity: 5, lastUpdateDate: "2026-05-20" },
      { id: "647388f7-2c7c-5d2f-85f5-2ea69584d599", name: "GitHub", description: "Lier une pull request à une tâche, statut mis à jour au merge.", criticity: 5, lastUpdateDate: "2026-08-08" },
      { id: "5ca17851-046a-583f-bde9-613725d30a69", name: "API publique", description: "API REST et webhooks pour automatiser les projets.", criticity: 7, lastUpdateDate: "2026-09-02" },
    ],
  },
  {
    id: "f4088d8c-93d0-5ccc-96bf-5f9e228928cb",
    name: "Abonnement et facturation",
    description: "Plans, sièges et paiements de l'abonnement.",
    criticity: 10,
    lastUpdateDate: "2026-11-24",
    features: [
      { id: "74257633-ad95-5d3b-8dbe-434464ba599c", name: "Plans et sièges", description: "Choix du plan (Gratuit, Pro, Entreprise), ajout et retrait de sièges.", criticity: 8, lastUpdateDate: "2026-11-03" },
      { id: "03fc94f7-3349-53f5-86cb-5f211e105842", name: "Paiement par carte", description: "Paiement de l'abonnement par carte bancaire.", criticity: 10, lastUpdateDate: "2026-11-24" },
      { id: "5c015dec-c0fa-5df5-afa4-a41f299f8da1", name: "Prélèvement SEPA", description: "Paiement de l'abonnement par prélèvement SEPA.", criticity: 9, lastUpdateDate: "2026-10-30" },
      { id: "eddd84ad-29ae-571a-9f69-a9177af5e4e3", name: "Factures", description: "Factures mensuelles et annuelles téléchargeables en PDF.", criticity: 8, lastUpdateDate: "2026-09-25" },
    ],
  },
];
