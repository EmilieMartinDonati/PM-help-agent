import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisEvolution } from "./analysis-schema";
import { GOLDEN_RICE, REQUEST_TOPICS, type RequestTopic } from "@/app/issues/_lib/simulated-data";
import type { AnalysisInput, ExistingEvolutionBrief } from "./analysis-llm";

/*
 * Keyword grouping used without an LLM key, so the demo works anyway. It only
 * knows a few recurring needs; anything else becomes its own evolution.
 */

interface Topic {
  title: string;
  problem: string;
  pattern: RegExp;
  featureName: string | null;
  /** For a new feature: the module it belongs to (its criticity weighs in the score). */
  moduleName?: string;
  kind: AnalysisEvolution["kind"];
  impact: number;
  effortSize: AnalysisEvolution["effortSize"];
}

const TOPICS: Topic[] = [
  { title: "Export des rapports en Excel et PDF", problem: "Les rapports doivent être partagés mis en forme, et l'export CSV ne suffit pas.", pattern: /\b(excel|xlsx|pdf)\b/, featureName: "Export CSV", kind: "improvement", impact: 2, effortSize: "S" },
  { title: "Intégration Microsoft Teams", problem: "Les équipes sur Teams ne reçoivent pas les notifications de projet.", pattern: /\bteams\b/, featureName: null, moduleName: "Intégrations", kind: "new_feature", impact: 1, effortSize: "M" },
  { title: "Application mobile", problem: "Les équipes terrain ne peuvent pas mettre à jour leurs tâches depuis leur téléphone.", pattern: /\b(application mobile|app mobile|telephone)\b/, featureName: null, kind: "new_feature", impact: 3, effortSize: "XL" },
  { title: "Mode hors-ligne", problem: "Impossible de consulter ou cocher les tâches sans réseau.", pattern: /(hors[- ]ligne|hors connexion|sans reseau)/, featureName: null, moduleName: "Tâches", kind: "new_feature", impact: 1, effortSize: "XL" },
  { title: "Tâches récurrentes", problem: "Les tâches répétitives doivent être recréées à la main.", pattern: /(recurrent|se repete|tous les lundis)/, featureName: null, moduleName: "Tâches", kind: "new_feature", impact: 2, effortSize: "M" },
  { title: "Chemin critique dans le Gantt", problem: "Les chefs de projet calculent le chemin critique à côté de l'outil.", pattern: /chemin critique/, featureName: "Diagramme de Gantt", kind: "improvement", impact: 1, effortSize: "M" },
  { title: "Résumé quotidien des notifications", problem: "Trop de notifications par email, une par événement.", pattern: /(resume|recapitulatif) (quotidien|hebdomadaire)/, featureName: "Notifications", kind: "improvement", impact: 1, effortSize: "S" },
  { title: "Mode sombre", problem: "L'interface claire fatigue les équipes qui y passent la journée.", pattern: /(mode sombre|theme sombre|dark mode)/, featureName: null, moduleName: "Vues", kind: "new_feature", impact: 0.5, effortSize: "M" },
  { title: "Import depuis Trello et Asana", problem: "Migrer depuis un autre outil oblige à tout recréer à la main.", pattern: /\b(trello|asana)\b/, featureName: null, moduleName: "Projets", kind: "new_feature", impact: 2, effortSize: "L" },
  { title: "Synchronisation avec Google Calendar et Outlook", problem: "Les échéances doivent être recopiées dans l'agenda.", pattern: /(google calendar|outlook)/, featureName: "Calendrier", kind: "improvement", impact: 1, effortSize: "M" },
  { title: "Automatisations (règles « si… alors… »)", problem: "Les actions répétitives sur les tâches sont faites à la main.", pattern: /\bautomatiquement\b/, featureName: null, moduleName: "Tâches", kind: "new_feature", impact: 2, effortSize: "L" },
  { title: "Droits plus fins pour les invités", problem: "Les invités peuvent modifier plus que ce qu'ils devraient.", pattern: /(lecture seule|role invite)/, featureName: "Rôles et permissions", kind: "improvement", impact: 1, effortSize: "S" },
  { title: "Intégration Slack", problem: "Des clients ne savent pas que l'intégration Slack existe.", pattern: /\bslack\b/, featureName: "Intégration Slack", kind: "already_exists", impact: 0.5, effortSize: "XS" },
];

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/*
 * Without an LLM, the signals of the known demo topics are the golden ones
 * (the rules were written on the same data); anything else gets neutral ones.
 */
function signalsFor(title: string): Pick<AnalysisEvolution, "blocking" | "frequency" | "breadth" | "clarity" | "agreement"> {
  const topic = (Object.keys(REQUEST_TOPICS) as RequestTopic[]).find((t) => REQUEST_TOPICS[t].label === title);
  const golden = topic ? GOLDEN_RICE[topic] : null;
  return golden
    ? { blocking: golden.blocking, frequency: golden.frequency, breadth: golden.breadth, clarity: golden.clarity, agreement: "same" }
    : { blocking: "workaround", frequency: "weekly", breadth: "team", clarity: "partial", agreement: "similar" };
}

export function heuristicAnalysis(feedbacks: AnalysisInput[], existing: ExistingEvolutionBrief[], modules: Module[]): AnalysisEvolution[] {
  const result: AnalysisEvolution[] = [];
  const byTitle = new Map<string, AnalysisEvolution>();

  const add = (topic: Omit<Topic, "pattern">, feedback: AnalysisInput) => {
    let entry = byTitle.get(topic.title);
    if (!entry) {
      const known = existing.find((e) => e.title === topic.title);
      const target = modules.find((m) => (topic.featureName ? m.features.some((f) => f.name === topic.featureName) : m.name === topic.moduleName));
      const feature = topic.featureName ? target?.features.find((f) => f.name === topic.featureName) : undefined;
      entry = {
        existingEvolutionId: known?.id ?? null,
        title: topic.title,
        problem: topic.problem,
        summary: "",
        kind: topic.kind,
        moduleId: target?.id ?? null,
        featureId: feature?.id ?? null,
        ...signalsFor(topic.title),
        effortSize: topic.effortSize,
        rationale: "Regroupement par mots-clés (tri sans LLM) : valeurs par défaut à ajuster.",
        sources: [],
      };
      byTitle.set(topic.title, entry);
      result.push(entry);
    }
    entry.sources.push({ feedbackId: feedback.id, quote: feedback.body.replace(/\s+/g, " ").slice(0, 160) });
  };

  for (const feedback of feedbacks) {
    const text = normalize(`${feedback.subject ?? ""} ${feedback.body}`);
    // "We're moving from Slack to Teams" is a Teams request.
    const topics = TOPICS.filter((t) => t.pattern.test(text) && !(t.title === "Intégration Slack" && /\bteams\b/.test(text)));
    if (topics.length === 0) {
      add({ title: feedback.subject?.trim() || "Demande à qualifier", problem: "", featureName: null, kind: "new_feature", impact: 1, effortSize: "M" }, feedback);
    } else {
      topics.forEach((t) => add(t, feedback));
    }
  }
  return result;
}
