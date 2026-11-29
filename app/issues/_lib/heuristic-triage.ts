import type { Module } from "@/app/configuration/_lib/types";
import type { TriageResult } from "./triage-schema";

/*
 * Rule-based triage used when no LLM key is configured, so the demo works
 * anyway. Much less reliable than the model: keyword lists in French.
 */

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'");
}

const BUG = [
  "bug", "plante", "plantage", "erreur", "page blanche", "ne marche", "ne fonctionne", "fonctionne plus", "impossible",
  "refuse", "disparu", "en double", "deux fois", "casse", "bloque", "rame", "saccade", "lent", "ne s'affiche", "reste gris",
  "mauvais jour", "la veille", "enregistre 1h", "probleme", "voir la liste de nos projets prives",
];
const BLOCKING = [
  "page blanche", "impossible de travailler", "personne", "bloquee", "bloques", "bloquees", "perdu", "disparu",
  "refusee", "ne peut se connecter", "ne peuvent", "devons demarrer",
];
const REQUEST = [
  "serait", "aimerais", "aimerions", "pourriez", "possible de", "est-il possible", "est-ce prevu", "prevu", "manque",
  "s'il vous plait", "svp", "demande", "avez-vous", "il faudrait", "nous eviterait", "indispensable", "feraient gagner",
  "une vraie app", "app mobile", "application mobile", "integration",
];
// Questions about how to use the product are neither bugs nor requests.
const SUPPORT_QUESTION = ["comment ", "ou puis-je", "ou trouver", "combien coute", "au prorata"];
// An overall judgment of the product or the service.
const OPINION = [
  "satisfait", "satisfaits", "contents", "adorent", "adore", "bravo", "excellent", "excellente", "parfait",
  "le meilleur", "tres bon", "tres complet", "au top", "decu", "decus", "decevant", "trop cher", "le support",
];
// The customer may leave.
const CHURN = [
  "resilier", "resilie", "resilions", "resiliation", "pas renouveler", "renouvellement", "pour garder l'outil", "changer d'outil",
  "passer a la concurrence", "un concurrent", "nous partons", "on part", "quitter l'outil",
];

/** Whole words or phrases only: "possible de" must not match "impossible de". */
function hasWord(text: string, word: string): boolean {
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text);
}

function hasAny(text: string, words: string[]): boolean {
  return words.some((w) => hasWord(text, w));
}

/** Words in feature names that appear in almost every message: not a signal. */
const GENERIC_WORDS = new Set(["taches", "tache", "projets", "projet", "entre", "equipe", "l'equipe", "rapports", "creation"]);

/** The feature (or module) whose name appears in the message, longest name first. */
function findTarget(text: string, modules: Module[]): { moduleId: string; featureId: string | null } | null {
  const features = modules
    .flatMap((m) => m.features.map((f) => ({ module: m, feature: f, key: normalize(f.name) })))
    .sort((a, b) => b.key.length - a.key.length);
  const keywordMatch = features.find(({ key }) => {
    const words = key.split(/\s+/).filter((w) => w.length >= 5 && !GENERIC_WORDS.has(w));
    return hasWord(text, key) || words.some((w) => hasWord(text, w));
  });
  if (keywordMatch) return { moduleId: keywordMatch.module.id, featureId: keywordMatch.feature.id };
  const projects = modules.find((m) => normalize(m.name) === "projets");
  return projects && /projets?\b/.test(text) ? { moduleId: projects.id, featureId: null } : null;
}

export function heuristicTriage(feedback: { id: string; subject: string | null; body: string }, modules: Module[]): TriageResult {
  const text = normalize(`${feedback.subject ?? ""}\n${feedback.body}`);
  const isQuestion = hasAny(text, SUPPORT_QUESTION) && !hasAny(text, BUG);
  const isBug = !isQuestion && hasAny(text, BUG);
  const isFeatureRequest = !isQuestion && hasAny(text, REQUEST);
  const target = isBug ? findTarget(text, modules) : null;
  const churnWord = CHURN.find((w) => hasWord(text, w));

  return {
    feedbackId: feedback.id,
    isBug,
    bugSummary: isBug ? (feedback.subject?.trim() || feedback.body.split(/[.!?\n]/)[0].trim()).slice(0, 120) : null,
    moduleId: target?.moduleId ?? null,
    featureId: target?.featureId ?? null,
    isBlocking: isBug ? hasAny(text, BLOCKING) : null,
    isFeatureRequest,
    isUsageQuestion: hasAny(text, SUPPORT_QUESTION) && !isBug && !isFeatureRequest,
    isOpinion: hasAny(text, OPINION),
    churnRisk: Boolean(churnWord),
    churnSignal: churnWord ? sentenceWith(`${feedback.subject ?? ""}. ${feedback.body}`, churnWord) : null,
  };
}

/** The sentence of the message that contains the word (accents ignored). */
function sentenceWith(original: string, word: string): string {
  const sentences = original.split(/(?<=[.!?\n])\s+/);
  return (sentences.find((s) => normalize(s).includes(word)) ?? original).trim().slice(0, 200);
}
