/*
 * Demo feedback for the project management SaaS of the Configuration page:
 * Trustpilot reviews, Gorgias tickets and emails.
 *
 * Each item carries the triage we expect (`expected`), so the set doubles as
 * an evaluation set for the LLM triage:
 * - bugs, with the module/feature names of mock-modules.ts and whether they
 *   block users. Whether a bug is critical is then decided by the code
 *   (blocking, or feature criticity above the threshold), not stored here;
 * - feature requests, as topic keys (REQUEST_TOPICS) so we can check the
 *   grouping into Evolutions;
 * - neither (praise, support questions): bug null and no requests.
 *
 * Themes recur on purpose (report export, mobile app, Teams, recurring tasks…),
 * some messages mix a bug and a request, and one outage is reported twice.
 */

export interface ExpectedTriage {
  bug: { module: string; feature: string | null; blocking: boolean } | null;
  requests: RequestTopic[];
  /** A usage question ("how do I…?", account, billing). */
  usage?: true;
  /** An overall judgment of the product or the service. */
  opinion?: true;
  /** At risk of leaving: the words that show it. */
  churn?: string;
}

/** Feature requests we expect the analysis to group together. */
export const REQUEST_TOPICS = {
  "export-excel-pdf": { label: "Export des rapports en Excel et PDF", kind: "improvement", feature: "Export CSV" },
  "mobile-app": { label: "Application mobile", kind: "new_feature", feature: null },
  "offline-mode": { label: "Mode hors-ligne", kind: "new_feature", feature: null },
  "teams-integration": { label: "Intégration Microsoft Teams", kind: "new_feature", feature: null },
  "recurring-tasks": { label: "Tâches récurrentes", kind: "new_feature", feature: null },
  "gantt-critical-path": { label: "Chemin critique dans le Gantt", kind: "improvement", feature: "Diagramme de Gantt" },
  "notification-digest": { label: "Résumé quotidien des notifications", kind: "improvement", feature: "Notifications" },
  "dark-mode": { label: "Mode sombre", kind: "new_feature", feature: null },
  "import-tools": { label: "Import depuis Trello et Asana", kind: "new_feature", feature: null },
  "calendar-sync": { label: "Synchronisation avec Google Calendar et Outlook", kind: "improvement", feature: "Calendrier" },
  "automation-rules": { label: "Automatisations (règles « si… alors… »)", kind: "new_feature", feature: null },
  "guest-permissions": { label: "Droits plus fins pour les invités", kind: "improvement", feature: "Rôles et permissions" },
  // Already exists: a sign of a discoverability problem, not of missing development.
  "slack-integration": { label: "Intégration Slack", kind: "already_exists", feature: "Intégration Slack" },
} as const;

/*
 * Golden RICE data: what a careful product owner reads in the demo messages
 * of each topic. Impact and confidence follow from the signals by the code
 * (rice-signals.ts); effort is a judgment, with one size of tolerance in the
 * evaluation. To review and adjust: this is the reference the model is
 * measured against (npm run eval:rice, onglet Qualité).
 */
export const GOLDEN_RICE: Record<
  RequestTopic,
  {
    blocking: "blocking" | "workaround" | "comfort";
    frequency: "daily" | "weekly" | "monthly" | "occasional";
    breadth: "team" | "individual";
    clarity: "explicit" | "partial" | "solution_only";
    effortSize: "XS" | "S" | "M" | "L" | "XL";
    /** Default none. */
    workaroundCost?: "none" | "minutes" | "hours_weekly" | "external_or_errors";
    /** Default none. */
    businessStakes?: "none" | "long_wait" | "churn_risk" | "deal_blocked";
  }
> = {
  "export-excel-pdf": { blocking: "workaround", frequency: "weekly", breadth: "team", clarity: "partial", effortSize: "S", businessStakes: "long_wait" },
  "mobile-app": { blocking: "blocking", frequency: "daily", breadth: "team", clarity: "explicit", effortSize: "XL" },
  "offline-mode": { blocking: "blocking", frequency: "occasional", breadth: "team", clarity: "explicit", effortSize: "XL" },
  "teams-integration": { blocking: "comfort", frequency: "daily", breadth: "team", clarity: "partial", effortSize: "M" },
  "recurring-tasks": { blocking: "workaround", frequency: "weekly", breadth: "team", clarity: "explicit", effortSize: "M", workaroundCost: "hours_weekly" },
  "gantt-critical-path": { blocking: "workaround", frequency: "weekly", breadth: "individual", clarity: "explicit", effortSize: "M", workaroundCost: "external_or_errors" },
  "notification-digest": { blocking: "comfort", frequency: "daily", breadth: "team", clarity: "explicit", effortSize: "S" },
  "dark-mode": { blocking: "comfort", frequency: "daily", breadth: "individual", clarity: "solution_only", effortSize: "M" },
  "import-tools": { blocking: "blocking", frequency: "occasional", breadth: "team", clarity: "explicit", effortSize: "L" },
  "calendar-sync": { blocking: "workaround", frequency: "daily", breadth: "individual", clarity: "explicit", effortSize: "M", workaroundCost: "minutes" },
  "automation-rules": { blocking: "workaround", frequency: "daily", breadth: "team", clarity: "partial", effortSize: "L" },
  "guest-permissions": { blocking: "workaround", frequency: "occasional", breadth: "team", clarity: "explicit", effortSize: "S" },
  "slack-integration": { blocking: "comfort", frequency: "daily", breadth: "team", clarity: "solution_only", effortSize: "XS" },
};

export type RequestTopic = keyof typeof REQUEST_TOPICS;

export interface SimulatedReview {
  id: string;
  name: string;
  stars: 1 | 2 | 3 | 4 | 5;
  title: string;
  text: string;
  expected: ExpectedTriage;
}

export interface SimulatedTicket {
  id: string;
  name: string;
  email: string;
  channel: "email" | "chat" | "contact_form";
  subject: string;
  message: string;
  expected: ExpectedTriage;
}

export interface SimulatedEmail {
  id: string;
  name: string;
  email: string;
  subject: string;
  text: string;
  expected: ExpectedTriage;
}

const opinion: ExpectedTriage = { bug: null, requests: [], opinion: true };
const usage: ExpectedTriage = { bug: null, requests: [], usage: true };

export const simulatedReviews: SimulatedReview[] = [
  {
    id: "tp-01", name: "Camille R.", stars: 4,
    title: "Très bon outil, mais l'export Excel manque",
    text: "Le Kanban est fluide et toute l'équipe l'a adopté en une semaine. Seul gros manque : les rapports ne s'exportent qu'en CSV, et notre direction veut de l'Excel avec la mise en forme.",
    expected: { bug: null, requests: ["export-excel-pdf"], opinion: true },
  },
  {
    id: "tp-02", name: "Julien M.", stars: 1,
    title: "Page blanche depuis la mise à jour",
    text: "Depuis hier soir, quand j'ouvre un de nos projets, j'ai une page blanche. Impossible de travailler, toute l'équipe est bloquée.",
    expected: { bug: { module: "Projets", feature: null, blocking: true }, requests: [] },
  },
  {
    id: "tp-03", name: "Sophie L.", stars: 5,
    title: "Le meilleur outil de gestion de projet qu'on ait testé",
    text: "Simple, rapide, et les vues Kanban et Gantt couvrent tous nos besoins. On a migré 40 projets sans douleur.",
    expected: opinion,
  },
  {
    id: "tp-04", name: "Thomas B.", stars: 2,
    title: "Pas d'application mobile en 2026 ?",
    text: "Nos chefs de chantier sont sur le terrain toute la journée. La version mobile du site est lente et on ne peut pas cocher une tâche facilement. Une vraie app mobile, s'il vous plaît.",
    expected: { bug: null, requests: ["mobile-app"] },
  },
  {
    id: "tp-05", name: "Nadia K.", stars: 2,
    title: "Le Gantt rame sur les gros projets",
    text: "Au-delà de 300 tâches, le diagramme de Gantt met 10 secondes à s'afficher et le glisser-déposer saccade. Et il manque le chemin critique, indispensable pour nous.",
    expected: { bug: { module: "Vues", feature: "Diagramme de Gantt", blocking: false }, requests: ["gantt-critical-path"] },
  },
  {
    id: "tp-06", name: "Pierre D.", stars: 1,
    title: "Prélevés deux fois ce mois-ci",
    text: "Notre abonnement Pro a été prélevé deux fois par SEPA en novembre. Le support met du temps à répondre pour le remboursement.",
    expected: { bug: { module: "Abonnement et facturation", feature: "Prélèvement SEPA", blocking: false }, requests: [], opinion: true },
  },
  {
    id: "tp-07", name: "Élodie F.", stars: 3,
    title: "Beaucoup trop de notifications",
    text: "Je reçois un email pour chaque commentaire et chaque changement de statut, environ 80 par jour. J'aimerais un résumé quotidien au lieu de tout ça.",
    expected: { bug: null, requests: ["notification-digest"] },
  },
  {
    id: "tp-08", name: "Marc V.", stars: 4,
    title: "Il manque une intégration Microsoft Teams",
    text: "Toute notre entreprise est sur Teams. Recevoir les mentions et les échéances directement dans Teams serait parfait.",
    expected: { bug: null, requests: ["teams-integration"] },
  },
  {
    id: "tp-09", name: "Inès T.", stars: 2,
    title: "Les invités voient nos projets privés",
    text: "Un prestataire invité sur un seul projet a pu voir la liste de nos projets privés et leurs titres. Pour nous, c'est un vrai problème de confidentialité.",
    expected: { bug: { module: "Équipes et permissions", feature: "Rôles et permissions", blocking: false }, requests: [] },
  },
  {
    id: "tp-10", name: "Hugo P.", stars: 4,
    title: "Super, mais pas de tâches récurrentes",
    text: "On gère des comptes-rendus hebdo et des clôtures mensuelles : on recrée les mêmes tâches à la main chaque semaine. Des tâches récurrentes nous feraient gagner un temps fou.",
    expected: { bug: null, requests: ["recurring-tasks"] },
  },
  {
    id: "tp-11", name: "Laura G.", stars: 5,
    title: "Support au top",
    text: "J'avais un souci de configuration de nos espaces de travail, le support m'a répondu en 20 minutes avec une vidéo. Bravo à l'équipe.",
    expected: opinion,
  },
  {
    id: "tp-12", name: "Antoine C.", stars: 3,
    title: "Une application mobile, vite",
    text: "Outil très complet sur ordinateur, mais nos commerciaux veulent mettre à jour leurs tâches depuis leur téléphone, même sans réseau dans le train.",
    expected: { bug: null, requests: ["mobile-app", "offline-mode"], opinion: true },
  },
  {
    id: "tp-13", name: "Mathilde P.", stars: 4,
    title: "Il nous faut un mode sombre",
    text: "Toute l'équipe travaille tard sur l'outil et l'écran blanc fatigue les yeux. Un mode sombre serait vraiment apprécié.",
    expected: { bug: null, requests: ["dark-mode"] },
  },
  {
    id: "tp-14", name: "Benoît G.", stars: 3,
    title: "Toujours pas d'export Excel",
    text: "Ça fait six mois qu'on attend un export Excel des tableaux de bord. Le CSV ne garde ni les couleurs ni les totaux, il manque vraiment quelque chose.",
    expected: { bug: null, requests: ["export-excel-pdf"] },
  },
  {
    id: "tp-15", name: "Océane L.", stars: 2,
    title: "Pas d'application iPhone",
    text: "Je gère mes chantiers depuis mon téléphone et il n'y a toujours pas d'application mobile. Le site sur téléphone n'est pas pensé pour ça.",
    expected: { bug: null, requests: ["mobile-app"] },
  },
  {
    id: "tp-16", name: "Grégory N.", stars: 5,
    title: "Parfait pour notre agence",
    text: "On gère 25 clients en parallèle sans se perdre. Les vues par client et les modèles de projet nous font gagner un temps précieux.",
    expected: opinion,
  },
  {
    id: "tp-17", name: "Pauline M.", stars: 3,
    title: "Migration depuis Trello fastidieuse",
    text: "Nous venons de Trello et il a fallu tout recréer à la main. Un import direct des tableaux Trello serait précieux pour les nouveaux clients.",
    expected: { bug: null, requests: ["import-tools"] },
  },
  {
    id: "tp-18", name: "Samuel R.", stars: 4,
    title: "Automatiser les tâches répétitives",
    text: "J'aimerais des règles simples : quand une tâche passe en Terminé, assigner automatiquement la relecture à la bonne personne.",
    expected: { bug: null, requests: ["automation-rules"] },
  },
  {
    id: "tp-19", name: "Alice V.", stars: 2,
    title: "Le Kanban plante avec beaucoup de colonnes",
    text: "Au-delà de 15 colonnes, le tableau Kanban plante quelques secondes à chaque déplacement de carte. C'est notre vue principale.",
    expected: { bug: { module: "Vues", feature: "Tableau Kanban", blocking: false }, requests: [] },
  },
  {
    id: "tp-20", name: "Jérôme T.", stars: 4,
    title: "Synchroniser avec Google Calendar",
    text: "Les échéances devraient apparaître directement dans Google Calendar. Aujourd'hui je les recopie à la main, une synchronisation serait top.",
    expected: { bug: null, requests: ["calendar-sync"] },
  },
  {
    id: "tp-21", name: "Clara B.", stars: 3,
    title: "Des tâches récurrentes, svp",
    text: "Nos points d'équipe, nos rapports mensuels : tout est répétitif. Des tâches récurrentes sont indispensables pour nous.",
    expected: { bug: null, requests: ["recurring-tasks"] },
  },
  {
    id: "tp-22", name: "Fabien D.", stars: 4,
    title: "Teams indispensable",
    text: "Nous sommes passés sur Microsoft Teams dans toute l'entreprise. Une intégration Teams est indispensable pour garder l'outil.",
    expected: { bug: null, requests: ["teams-integration"], churn: "Une intégration Teams est indispensable pour garder l'outil." },
  },
  {
    id: "tp-23", name: "Sylvie H.", stars: 2,
    title: "Noyée sous les emails",
    text: "Un email par commentaire, par changement de statut, par assignation… Un résumé quotidien serait mille fois plus utile.",
    expected: { bug: null, requests: ["notification-digest"] },
  },
  {
    id: "tp-24", name: "Rémi C.", stars: 3,
    title: "Les invités ont trop de droits",
    text: "Nos clients invités peuvent modifier les échéances. Il faudrait un rôle invité en lecture seule, ou au moins pouvoir limiter ce qu'ils changent.",
    expected: { bug: null, requests: ["guest-permissions"] },
  },
  {
    id: "tp-25", name: "Bertrand L.", stars: 1,
    title: "Trop cher pour ce que c'est",
    text: "Le prix a encore augmenté de 20 % au renouvellement, pour un outil qui n'a pas changé depuis un an. Nous allons résilier à la fin du trimestre.",
    expected: { bug: null, requests: [], opinion: true, churn: "Nous allons résilier à la fin du trimestre." },
  },
];

export const simulatedTickets: SimulatedTicket[] = [
  {
    id: "gg-01", name: "Claire Dubois", email: "claire.dubois@exemple-pme.fr", channel: "email",
    subject: "Paiement refusé au passage en Pro",
    message: "Bonjour, j'essaie de passer au plan Pro pour 12 sièges mais ma carte est refusée à chaque fois avec « Erreur inconnue ». Ma banque confirme qu'il n'y a aucun blocage de son côté. Nous devons démarrer lundi.",
    expected: { bug: { module: "Abonnement et facturation", feature: "Paiement par carte", blocking: true }, requests: [] },
  },
  {
    id: "gg-02", name: "Karim Haddad", email: "karim@agence-horizon.fr", channel: "chat",
    subject: "Export du tableau de bord",
    message: "Salut, est-ce qu'on peut exporter le tableau de bord d'avancement en Excel ou en PDF pour notre comité de pilotage ?",
    expected: { bug: null, requests: ["export-excel-pdf"] },
  },
  {
    id: "gg-03", name: "Lucie Martin", email: "lucie.martin@startup-verte.io", channel: "contact_form",
    subject: "Tâches disparues après un déplacement",
    message: "Ce matin, j'ai déplacé 5 tâches vers la colonne « Terminé » du Kanban et elles ont disparu du projet. Elles ne sont ni dans l'archive ni dans la corbeille. Nous avons perdu leur contenu.",
    expected: { bug: { module: "Vues", feature: "Tableau Kanban", blocking: true }, requests: [] },
  },
  {
    id: "gg-04", name: "Olivier Garnier", email: "o.garnier@cabinet-garnier.fr", channel: "email",
    subject: "Connexion Microsoft impossible",
    message: "Depuis ce matin, personne dans notre organisation ne peut se connecter avec Microsoft. Le bouton tourne puis revient sur la page de connexion. 45 personnes sont bloquées.",
    expected: { bug: { module: "Équipes et permissions", feature: "Connexion SSO", blocking: true }, requests: [] },
  },
  {
    id: "gg-05", name: "Sarah Benali", email: "sarah@ecom-boutique.fr", channel: "chat",
    subject: "Inviter un client",
    message: "Bonjour, comment inviter un client externe sur un seul projet sans qu'il voie le reste de notre espace ?",
    expected: usage,
  },
  {
    id: "gg-06", name: "Maxime Leroy", email: "maxime.leroy@saas-factory.com", channel: "email",
    subject: "Intégration Slack ?",
    message: "Bonjour, avez-vous une intégration Slack ? Nous aimerions être notifiés dans un canal quand une tâche passe en terminé.",
    expected: { bug: null, requests: ["slack-integration"] },
  },
  {
    id: "gg-07", name: "Emma Petit", email: "emma.petit@coach-pro.fr", channel: "contact_form",
    subject: "Calendrier : tâches au mauvais jour",
    message: "Dans la vue calendrier, les tâches qui ont une échéance sans heure s'affichent la veille. Je pense que c'est un problème de fuseau horaire.",
    expected: { bug: { module: "Vues", feature: "Calendrier", blocking: false }, requests: [] },
  },
  {
    id: "gg-08", name: "Yann Morel", email: "yann@morel-immobilier.fr", channel: "chat",
    subject: "Notifications en double",
    message: "Je reçois chaque notification email en double depuis la semaine dernière. Et tant qu'à faire, un récapitulatif quotidien serait plus pratique que 50 mails par jour.",
    expected: { bug: { module: "Collaboration", feature: "Notifications", blocking: false }, requests: ["notification-digest"] },
  },
  {
    id: "gg-09", name: "Chloé Fontaine", email: "chloe.fontaine@studio-lumiere.fr", channel: "email",
    subject: "Export CSV : accents cassés",
    message: "Quand j'ouvre l'export CSV dans Excel, tous les accents sont remplacés par des caractères bizarres. Un export Excel natif réglerait le problème une bonne fois pour toutes.",
    expected: { bug: { module: "Rapports", feature: "Export CSV", blocking: false }, requests: ["export-excel-pdf"] },
  },
  {
    id: "gg-10", name: "Bruno Lefèvre", email: "b.lefevre@industrie-lefevre.fr", channel: "contact_form",
    subject: "Tâche qui se répète",
    message: "Bonjour, est-il possible de créer une tâche qui se répète tous les lundis ? Sinon, est-ce prévu ?",
    expected: { bug: null, requests: ["recurring-tasks"] },
  },
  {
    id: "gg-11", name: "Amandine Roux", email: "amandine.roux@asso-solidaire.org", channel: "chat",
    subject: "Où trouver mes factures ?",
    message: "Bonjour, où puis-je télécharger nos factures ? Notre comptable me les demande.",
    expected: usage,
  },
  {
    id: "gg-12", name: "Florian Girard", email: "florian@girard-conseil.fr", channel: "email",
    subject: "Intégration Microsoft Teams",
    message: "Nous migrons de Slack vers Teams. Avez-vous prévu une intégration Teams équivalente à celle que vous proposez pour Slack ?",
    expected: { bug: null, requests: ["teams-integration"] },
  },
  {
    id: "gg-13", name: "Estelle Marchand", email: "estelle@marchand-events.fr", channel: "chat",
    subject: "Export PDF du Gantt",
    message: "Est-il possible d'exporter le diagramme de Gantt en PDF pour l'envoyer à un client ?",
    expected: { bug: null, requests: ["export-excel-pdf"] },
  },
  {
    id: "gg-14", name: "Hakim Bensaid", email: "hakim@renov-plus.fr", channel: "email",
    subject: "Application Android",
    message: "Bonjour, avez-vous une application mobile Android ? Nos chefs d'équipe n'ont qu'un téléphone sur les chantiers.",
    expected: { bug: null, requests: ["mobile-app"] },
  },
  {
    id: "gg-15", name: "Laetitia Colin", email: "l.colin@studio-colin.fr", channel: "contact_form",
    subject: "Importer nos projets Asana",
    message: "Nous quittons Asana. Est-il possible d'importer nos 60 projets avec leurs tâches et leurs commentaires ?",
    expected: { bug: null, requests: ["import-tools"] },
  },
  {
    id: "gg-16", name: "Vincent Arnaud", email: "vincent@arnaud-conseil.fr", channel: "chat",
    subject: "Déplacer les tâches en retard",
    message: "Est-il possible de déplacer automatiquement une tâche dans la colonne « En retard » quand son échéance est dépassée ?",
    expected: { bug: null, requests: ["automation-rules"] },
  },
  {
    id: "gg-17", name: "Nathalie Perret", email: "n.perret@cabinet-perret.fr", channel: "email",
    subject: "Commentaires perdus",
    message: "Depuis ce matin, les commentaires sur les tâches ne s'enregistrent plus : ils ne s'affichent plus après rechargement. C'est un bug gênant pour toute l'équipe.",
    expected: { bug: { module: "Collaboration", feature: "Commentaires et mentions", blocking: false }, requests: [] },
  },
  {
    id: "gg-18", name: "Thibault Lemaire", email: "thibault@lemaire-design.fr", channel: "chat",
    subject: "Mode sombre ?",
    message: "Salut ! Un mode sombre est-il prévu ? On passe nos journées sur l'outil.",
    expected: { bug: null, requests: ["dark-mode"] },
  },
  {
    id: "gg-19", name: "Isabelle Fournier", email: "i.fournier@fournier-avocats.fr", channel: "contact_form",
    subject: "Synchronisation Outlook",
    message: "Bonjour, pourriez-vous proposer une synchronisation des échéances avec le calendrier Outlook ? Tout notre cabinet l'utilise.",
    expected: { bug: null, requests: ["calendar-sync"] },
  },
  {
    id: "gg-20", name: "Patrick Giraud", email: "p.giraud@giraud-sa.fr", channel: "email",
    subject: "Erreur de TVA sur la facture",
    message: "Notre facture de novembre affiche une erreur : l'ancien numéro de TVA, alors que nous l'avons modifié dans les paramètres il y a un mois.",
    expected: { bug: { module: "Abonnement et facturation", feature: "Factures", blocking: false }, requests: [] },
  },
  {
    id: "gg-21", name: "Mélanie Brun", email: "melanie.brun@brun-compta.fr", channel: "chat",
    subject: "Tâche mensuelle",
    message: "Bonjour, nos clôtures comptables reviennent chaque mois. Une tâche récurrente mensuelle est-elle prévue ?",
    expected: { bug: null, requests: ["recurring-tasks"] },
  },
  {
    id: "gg-22", name: "Xavier Moulin", email: "xavier@moulin-dev.io", channel: "email",
    subject: "Merci pour GitHub",
    message: "Juste pour dire que l'intégration GitHub est excellente : nos tâches se ferment toutes seules au merge. Bravo !",
    expected: opinion,
  },
  {
    id: "gg-23", name: "Coralie Dumas", email: "coralie@dumas-immo.fr", channel: "contact_form",
    subject: "Notifications dans Slack",
    message: "Bonjour, est-il possible de recevoir les notifications de nos projets dans Slack plutôt que par email ?",
    expected: { bug: null, requests: ["slack-integration"] },
  },
  {
    id: "gg-24", name: "Gilles Roche", email: "g.roche@roche-ingenierie.fr", channel: "email",
    subject: "Export Excel des temps",
    message: "Nous transmettons chaque mois les temps passés à notre comptable. Un export Excel des temps par projet nous ferait gagner une demi-journée.",
    expected: { bug: null, requests: ["export-excel-pdf"] },
  },
  {
    id: "gg-25", name: "Mathieu Renard", email: "m.renard@renard-transports.fr", channel: "email",
    subject: "Encore la saisie des temps",
    message: "Troisième fois ce mois-ci que la feuille de temps refuse d'enregistrer les heures de la semaine : on doit tout ressaisir. Si ce n'est pas corrigé rapidement, nous passerons chez un concurrent.",
    expected: {
      bug: { module: "Suivi du temps", feature: "Saisie des temps", blocking: false },
      requests: [],
      churn: "Si ce n'est pas corrigé rapidement, nous passerons chez un concurrent.",
    },
  },
];

export const simulatedEmails: SimulatedEmail[] = [
  {
    id: "em-01", name: "Nicolas Perrin", email: "nicolas.perrin@btp-perrin.fr",
    subject: "Chemin critique",
    text: "Bonjour,\n\nNous pilotons des chantiers avec beaucoup de dépendances. Pourriez-vous afficher le chemin critique dans le Gantt ? Aujourd'hui nous le calculons dans un tableur à côté.\n\nCordialement,\nNicolas",
    expected: { bug: null, requests: ["gantt-critical-path"] },
  },
  {
    id: "em-02", name: "Manon Lambert", email: "manon.lambert@agence-lambert.fr",
    subject: "Aperçu des PDF",
    text: "Bonjour,\n\nDepuis hier, l'aperçu des PDF joints aux tâches reste gris. Il faut télécharger le fichier pour le lire.\n\nMerci,\nManon",
    expected: { bug: { module: "Collaboration", feature: "Pièces jointes", blocking: false }, requests: [] },
  },
  {
    id: "em-03", name: "Romain Faure", email: "r.faure@logistique-faure.fr",
    subject: "Retour après 3 mois d'utilisation",
    text: "Bonjour,\n\nGlobalement, nous sommes très satisfaits de l'outil. Deux demandes de nos équipes : une application mobile pour les équipes terrain, et des tâches récurrentes pour nos inventaires mensuels.\n\nBonne journée,\nRomain",
    expected: { bug: null, requests: ["mobile-app", "recurring-tasks"], opinion: true },
  },
  {
    id: "em-04", name: "Julie Caron", email: "julie.caron@fondation-caron.org",
    subject: "Export PDF pour le conseil d'administration",
    text: "Bonjour,\n\nNous présentons l'avancement de nos projets à notre conseil d'administration chaque trimestre. Un export PDF propre des tableaux de bord nous éviterait de faire des captures d'écran.\n\nJulie",
    expected: { bug: null, requests: ["export-excel-pdf"] },
  },
  {
    id: "em-05", name: "David Mercier", email: "d.mercier@conseil-mercier.fr",
    subject: "Temps arrondis",
    text: "Bonjour,\n\nQuand je saisis 1h20 sur une tâche, l'outil enregistre 1h. Nous facturons nos clients sur ces temps, c'est gênant.\n\nDavid",
    expected: { bug: { module: "Suivi du temps", feature: "Saisie des temps", blocking: false }, requests: [] },
  },
  {
    id: "em-06", name: "Sandrine Blanc", email: "sandrine.blanc@ecole-design.fr",
    subject: "Merci !",
    text: "Bonjour,\n\nJuste un mot pour vous dire que nos étudiants adorent l'outil pour leurs projets de groupe. Merci !\n\nSandrine",
    expected: opinion,
  },
  {
    id: "em-07", name: "Kevin Royer", email: "kevin.royer@terrain-services.fr",
    subject: "Travailler sans connexion",
    text: "Bonjour,\n\nNos techniciens interviennent souvent dans des sous-sols sans réseau. Est-il prévu de pouvoir consulter et cocher les tâches hors connexion ?\n\nKevin",
    expected: { bug: null, requests: ["offline-mode"] },
  },
  {
    id: "em-08", name: "Aurélie Simon", email: "aurelie.simon@studio-simon.fr",
    subject: "Page blanche sur un projet",
    text: "Bonjour,\n\nMême problème que d'autres clients je crois : page blanche à l'ouverture de notre projet « Refonte site ». Les autres projets s'ouvrent normalement.\n\nAurélie",
    expected: { bug: { module: "Projets", feature: null, blocking: true }, requests: [] },
  },
  {
    id: "em-09", name: "Lucas Noël", email: "lucas.noel@noel-studio.fr",
    subject: "Demande : mode sombre",
    text: "Bonjour,\n\nPourriez-vous ajouter un mode sombre ? Plusieurs personnes de l'équipe le demandent.\n\nLucas",
    expected: { bug: null, requests: ["dark-mode"] },
  },
  {
    id: "em-10", name: "Sabrina Lopez", email: "s.lopez@maintenance-lopez.fr",
    subject: "Application mobile pour nos techniciens",
    text: "Bonjour,\n\nNos techniciens auraient besoin d'une application mobile utilisable hors connexion dans les caves et parkings. Est-ce prévu ?\n\nSabrina",
    expected: { bug: null, requests: ["mobile-app", "offline-mode"] },
  },
  {
    id: "em-11", name: "Arnaud Petitjean", email: "arnaud@petitjean-group.com",
    subject: "Microsoft Teams",
    text: "Bonjour,\n\nAvez-vous prévu une intégration avec Microsoft Teams ? C'est un critère de choix pour notre renouvellement.\n\nArnaud",
    expected: { bug: null, requests: ["teams-integration"], churn: "C'est un critère de choix pour notre renouvellement." },
  },
  {
    id: "em-12", name: "Céline Vasseur", email: "celine.vasseur@vasseur-archi.fr",
    subject: "Importer nos tableaux Trello",
    text: "Bonjour,\n\nNous souhaitons migrer depuis Trello. Est-il possible d'importer nos tableaux sans tout recopier ?\n\nCéline",
    expected: { bug: null, requests: ["import-tools"] },
  },
  {
    id: "em-13", name: "Damien Carré", email: "d.carre@carre-btp.fr",
    subject: "Bug dans le Gantt",
    text: "Bonjour,\n\nQuand je déplace une tâche dans le Gantt, les tâches dépendantes ne se décalent plus. Ça ne fonctionne plus depuis la dernière mise à jour.\n\nDamien",
    expected: { bug: { module: "Vues", feature: "Diagramme de Gantt", blocking: false }, requests: [] },
  },
  {
    id: "em-14", name: "Hélène Garnier", email: "helene@garnier-rh.fr",
    subject: "Synchroniser avec Google Calendar",
    text: "Bonjour,\n\nIl serait très utile de voir les échéances de nos tâches dans Google Calendar, synchronisées dans les deux sens.\n\nHélène",
    expected: { bug: null, requests: ["calendar-sync"] },
  },
  {
    id: "em-15", name: "Quentin Barbier", email: "q.barbier@barbier-tech.fr",
    subject: "Relances automatiques",
    text: "Bonjour,\n\nJ'aimerais qu'une relance parte automatiquement à l'assigné deux jours avant l'échéance si la tâche n'a pas avancé.\n\nQuentin",
    expected: { bug: null, requests: ["automation-rules"] },
  },
  {
    id: "em-16", name: "Valérie Masson", email: "valerie.masson@masson-asso.org",
    subject: "Récapitulatif hebdomadaire",
    text: "Bonjour,\n\nPlutôt qu'un email à chaque changement, un récapitulatif hebdomadaire le lundi matin serait parfait pour nos bénévoles.\n\nValérie",
    expected: { bug: null, requests: ["notification-digest"] },
  },
  {
    id: "em-17", name: "Olivier Lacroix", email: "olivier.lacroix@lacroix-sarl.fr",
    subject: "Ajout de sièges",
    text: "Bonjour,\n\nCombien coûte l'ajout de 5 sièges sur notre plan Pro, et est-ce calculé au prorata ?\n\nOlivier",
    expected: usage,
  },
  {
    id: "em-18", name: "Agnès Picard", email: "agnes.picard@picard-conseil.fr",
    subject: "Connexion très lente",
    text: "Bonjour,\n\nDepuis lundi, la connexion prend plus de 30 secondes et finit parfois en erreur. Plusieurs collègues ont le même problème.\n\nAgnès",
    expected: { bug: { module: "Équipes et permissions", feature: null, blocking: false }, requests: [] },
  },
  {
    id: "em-19", name: "Stéphane Roy", email: "stephane.roy@roy-construction.fr",
    subject: "Chemin critique et marges",
    text: "Bonjour,\n\nPour nos plannings de chantier, il nous manque le chemin critique et les marges dans le Gantt.\n\nStéphane",
    expected: { bug: null, requests: ["gantt-critical-path"] },
  },
  {
    id: "em-20", name: "Émilie Rousseau", email: "emilie.rousseau@rousseau-events.fr",
    subject: "Retour d'expérience",
    text: "Bonjour,\n\nTrès contents après un an d'utilisation. Seul manque : l'export Excel des tableaux de bord pour nos bilans clients.\n\nÉmilie",
    expected: { bug: null, requests: ["export-excel-pdf"], opinion: true },
  },
  {
    id: "em-21", name: "Chantal Moreau", email: "chantal.moreau@moreau-paysage.fr",
    subject: "Dupliquer un projet",
    text: "Bonjour,\n\nComment dupliquer un projet avec toutes ses tâches pour repartir du même modèle chaque saison ?\n\nChantal",
    expected: usage,
  },
];

/**
 * A scripted burst for the live demo, in order, with the delay before each
 * message (seconds). Shows every rule: praise and questions ignored, a
 * critical bug alerted live, the same outage reported twice (one alert),
 * a non-critical bug, a mixed message, overlapping requests to group.
 */
export const demoScenario: { id: string; delay: number }[] = [
  { id: "tp-03", delay: 0 },
  { id: "gg-02", delay: 8 },
  { id: "tp-02", delay: 8 },
  { id: "gg-09", delay: 10 },
  { id: "tp-07", delay: 8 },
  { id: "em-08", delay: 10 },
  { id: "gg-05", delay: 8 },
  { id: "tp-01", delay: 8 },
  { id: "gg-07", delay: 8 },
  { id: "em-03", delay: 10 },
];
