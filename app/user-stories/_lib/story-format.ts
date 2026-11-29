/*
 * The team's format of a user story (Agent → User stories): the sections to
 * write, a few exemplary stories the agent imitates, and whether a second
 * call proofreads the draft. Client-safe.
 */

export const STORY_SECTIONS = ["context", "scope", "acceptance", "nonFunctional", "successMetrics", "openQuestions"] as const;
export type StorySection = (typeof STORY_SECTIONS)[number];

export const SECTION_LABELS: Record<StorySection, string> = {
  context: "Contexte",
  scope: "Périmètre et hors périmètre",
  acceptance: "Critères d'acceptation",
  nonFunctional: "Exigences non fonctionnelles",
  successMetrics: "Mesure du succès",
  openQuestions: "Questions ouvertes",
};

export const SECTION_HINTS: Record<StorySection, string> = {
  context: "Le problème vu par les clients et ce qu'ils font aujourd'hui, d'après leurs messages.",
  scope: "Ce qui est inclus et, surtout, ce qui ne l'est pas.",
  acceptance: "« Étant donné…, quand…, alors… » : un comportement testable par critère, sans doublon.",
  nonFunctional: "Droits, erreurs, accessibilité, performance, compatibilité.",
  successMetrics: "Les indicateurs produit qui diront si ça marche (pas des tests).",
  openQuestions: "Ce que le PO doit trancher ou demander aux clients.",
};

export interface StoryExample {
  title: string;
  body: string;
}

export interface StoryFormat {
  sections: Record<StorySection, boolean>;
  examples: StoryExample[];
  /** A second call proofreads the draft against a checklist before it is saved. */
  review: boolean;
}

export const MAX_EXAMPLES = 3;
export const MAX_EXAMPLE_LENGTH = 4000;

export const DEFAULT_EXAMPLES: StoryExample[] = [
  {
    title: "Partager l'avancement avec un client",
    body: `En tant que Cheffe de projet, je veux pouvoir montrer l'avancement du projet à mon client sans lui ouvrir l'outil, afin de ne plus préparer chaque semaine un point d'avancement à la main.

Contexte : plusieurs agences copient chaque vendredi des captures du tableau de bord dans une présentation pour leur client (« deux heures chaque vendredi », d'après l'une d'elles). Les invités actuels voient toutes les tâches, y compris les échanges internes.

À cet effet : un lien de partage en lecture seule du tableau de bord d'un projet, activable projet par projet.

Périmètre :
- Inclus : tableau de bord du projet (jalons, avancement, prochaines échéances), lien activable et révocable.
- Hors périmètre : commentaires du client, export PDF, un même lien pour plusieurs projets.

Critères d'acceptation :
- Étant donné un projet dont je suis administratrice, quand j'active le partage, alors un lien unique est créé et je peux le copier.
- Étant donné un lien de partage, quand une personne non connectée l'ouvre, alors elle voit le tableau de bord sans les tâches internes, les commentaires ni les noms des membres.
- Étant donné un lien actif, quand je désactive le partage, alors le lien affiche « Ce lien n'est plus valide ».
- Étant donné un simple membre du projet, quand il ouvre les paramètres du projet, alors l'action de partage ne lui est pas proposée.

Exigences non fonctionnelles :
- Lien impossible à deviner, non indexé par les moteurs de recherche.
- Page lisible sur mobile, aussi rapide que le tableau de bord actuel.

Mesure du succès :
- Part des projets clients actifs avec un lien partagé, trois mois après la sortie.
- Baisse des demandes au support sur « comment montrer l'avancement à mon client ».

Questions ouvertes :
- Faut-il pouvoir protéger le lien par un mot de passe pour les clients sensibles ?`,
  },
  {
    title: "Démarrer un projet depuis un projet existant",
    body: `En tant que Responsable d'agence, je veux pouvoir démarrer un nouveau projet à partir d'un projet déjà mené, afin de ne pas reconstruire à chaque fois les mêmes étapes et de garder les bonnes pratiques de l'agence.

Contexte : les agences recréent à la main la même structure (phases, tâches types, rôles) pour chaque nouveau client ; l'une d'elles parle d'« une demi-journée perdue par projet ».

À cet effet : une action « Dupliquer le projet » qui recopie la structure, sans les données propres au client.

Périmètre :
- Inclus : phases, tâches, sous-tâches, durées relatives, rôles assignés.
- Hors périmètre : bibliothèque de modèles partagée entre espaces, copie des fichiers joints et des commentaires.

Critères d'acceptation :
- Étant donné un projet existant, quand je le duplique en choisissant une date de début, alors toutes les phases et tâches sont recréées avec des échéances décalées d'autant.
- Étant donné un projet dupliqué, quand je l'ouvre, alors aucune tâche n'est cochée et aucun commentaire, fichier ou temps passé n'est repris.
- Étant donné une tâche assignée à une personne absente du nouveau projet, quand le projet est dupliqué, alors la tâche est laissée sans assigné et signalée comme à attribuer.
- Étant donné un très gros projet, quand je le duplique, alors je suis prévenue à la fin de la copie, sans que l'interface soit bloquée pendant ce temps.

Exigences non fonctionnelles :
- Seuls les membres autorisés à créer un projet voient l'action.

Mesure du succès :
- Part des nouveaux projets créés par duplication.
- Temps entre la création d'un projet et sa première tâche assignée.

Questions ouvertes :
- Les responsables veulent-ils choisir les phases à recopier, ou tout le projet ?`,
  },
];

export const DEFAULT_STORY_FORMAT: StoryFormat = {
  sections: { context: true, scope: true, acceptance: true, nonFunctional: true, successMetrics: true, openQuestions: true },
  examples: DEFAULT_EXAMPLES,
  review: true,
};

/** Stored or submitted value → a valid format (missing parts: the defaults). */
export function cleanStoryFormat(input: unknown): StoryFormat {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<{ sections: Record<string, unknown>; examples: unknown; review: unknown }>;
  const sections = Object.fromEntries(
    STORY_SECTIONS.map((s) => [s, typeof raw.sections?.[s] === "boolean" ? raw.sections[s] : DEFAULT_STORY_FORMAT.sections[s]]),
  ) as Record<StorySection, boolean>;
  const examples = Array.isArray(raw.examples)
    ? raw.examples
        .filter((e): e is StoryExample => !!e && typeof e === "object" && typeof (e as StoryExample).body === "string")
        .map((e) => ({ title: String(e.title ?? "").trim().slice(0, 120), body: e.body.trim().slice(0, MAX_EXAMPLE_LENGTH) }))
        .filter((e) => e.body)
        .slice(0, MAX_EXAMPLES)
    : DEFAULT_STORY_FORMAT.examples;
  return { sections, examples, review: typeof raw.review === "boolean" ? raw.review : DEFAULT_STORY_FORMAT.review };
}
