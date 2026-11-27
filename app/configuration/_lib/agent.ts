import type { Feature, IsoDate, Module } from "./types";
import { MAX_CRITICITY, MIN_CRITICITY } from "./types";

export interface AgentInput {
  /** What the product owner said (or typed), in French. */
  transcript: string;
  /** Current form values. */
  modules: Module[];
  /** Today's date, used for `lastUpdateDate`. */
  today: IsoDate;
}

export interface AgentResult {
  /** The full, updated list of modules to put back in the form. */
  modules: Module[];
  /** Formik paths the agent touched, e.g. `modules.3` or `modules.1.lastUpdateDate`. */
  changedPaths: string[];
  /** Message shown to the product owner in the chat. */
  reply: string;
}

/**
 * Anything that turns a transcript into form changes. The mock below uses
 * simple French rules; swap it for a call to an API route backed by an LLM
 * without touching the UI.
 */
export type ConfigurationAgent = (input: AgentInput) => Promise<AgentResult>;

const DEFAULT_CRITICITY = 5;

const FRENCH_NUMBERS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5,
  six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
};

/** Lowercase, strip accents, unify apostrophes — for comparisons only. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'")
    .trim();
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "la gestion des devis." -> "Gestion des devis" */
function cleanName(raw: string): string {
  const words = raw
    .trim()
    .replace(/^(?:(?:les?|la|des|du|de|une?)\s+|l'|d')/i, "")
    .replace(/[\s.,;:!?«»"]+$/g, "")
    .split(/\s+/)
    .slice(0, 6);
  return capitalize(words.join(" "));
}

function parseCriticity(sentence: string): number | undefined {
  const match = normalize(sentence).match(
    /(?:criticite|critique|priorite)\s+(?:de\s+|a\s+|:\s*)?(\d{1,2}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\b|(\d{1,2})\s+sur\s+10/,
  );
  if (!match) return undefined;
  const token = match[1] ?? match[2];
  const value = FRENCH_NUMBERS[token] ?? Number(token);
  return Math.min(MAX_CRITICITY, Math.max(MIN_CRITICITY, value));
}

/** Matches "Paiements" against "paiement", "les paiements", etc. */
function mentions(sentence: string, name: string): boolean {
  const text = normalize(sentence);
  const target = normalize(name);
  const stem = target.replace(/s$/, "");
  return text.includes(target) || (stem.length >= 4 && text.includes(stem));
}

function findModuleIndex(sentence: string, modules: Module[]): number {
  // Prefer an explicit "module X", then any module name mentioned.
  const explicit = sentence.match(/module\s+(?:de\s+|des\s+|du\s+|d'|d’)?([^\s,.;]+(?:\s+[^\s,.;]+)?)/i);
  if (explicit) {
    const index = modules.findIndex((m) => mentions(explicit[1], m.name) || mentions(m.name, explicit[1]));
    if (index !== -1) return index;
  }
  return modules.findIndex((m) => mentions(sentence, m.name));
}

function newFeature(name: string, description: string, criticity: number, today: IsoDate): Feature {
  return {
    id: crypto.randomUUID(),
    name,
    description,
    criticity,
    lastUpdateDate: today,
  };
}

const FEATURE_WORD = "(?:sous-)?(?:fonctionnalit[ée]s?|features?)";
const NAME_STOP = "(?=\\s+(?:avec|qui|dont|et|dans|au|sur|pour|du|criticit[ée])\\b|[,.;!?]|$)";

function splitList(text: string): string[] {
  return text
    .replace(/,?\s*(?:(?:avec|et)\s+)?(?:une\s+)?(?:criticit[ée]|priorit[ée]).*$/i, "")
    .split(/,|\s+et\s+/i)
    .map(cleanName)
    .filter((name) => name.length > 1);
}

export const mockConfigurationAgent: ConfigurationAgent = async ({ transcript, modules, today }) => {
  // Simulate the latency of a real model.
  await new Promise((resolve) => setTimeout(resolve, 600));

  const next: Module[] = structuredClone(modules);
  const changedPaths: string[] = [];
  const actions: string[] = [];

  const sentences = transcript
    .replace(/[’`]/g, "'")
    .split(/[.!?;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    const criticity = parseCriticity(sentence) ?? DEFAULT_CRITICITY;
    const isNew = /\b(?:nouveau|nouvel|nouvelle|sorti|lanc[ée]|cr[ée]{1,2}|ajout[ée]|livr[ée]|mis en prod)/i.test(sentence);

    // 1. A new module: "on a sorti un nouveau module Automatisations avec les fonctionnalités règles et déclencheurs"
    const moduleMatch = sentence.match(
      new RegExp(`module\\s+(?:de\\s+|d'|appel[ée]\\s+|nomm[ée]\\s+)?(.+?)${NAME_STOP}`, "i"),
    );
    if (isNew && moduleMatch && findModuleIndex(sentence, next) === -1) {
      const name = cleanName(moduleMatch[1]);
      const listMatch = sentence.match(
        new RegExp(`(?:avec|contient|comprend|propose)\\s+(?:les?\\s+|des\\s+|une?\\s+)?${FEATURE_WORD}\\s*(?:suivantes)?\\s*:?\\s*(.+)$`, "i"),
      );
      const features = listMatch
        ? splitList(listMatch[1]).map((featureName) => newFeature(featureName, "", criticity, today))
        : [];

      next.push({
        id: crypto.randomUUID(),
        name,
        description: capitalize(sentence),
        criticity,
        lastUpdateDate: today,
        features,
      });
      changedPaths.push(`modules.${next.length - 1}`);
      actions.push(
        `Nouveau module « ${name} »` +
          (features.length ? ` avec ${features.length} fonctionnalité(s) : ${features.map((f) => f.name).join(", ")}` : ""),
      );
      continue;
    }

    const moduleIndex = findModuleIndex(sentence, next);
    if (moduleIndex === -1) continue;
    const target = next[moduleIndex];

    // 2. A new feature in an existing module: "nouvelle fonctionnalité export PDF dans le module Rapports"
    const featureMatch = sentence.match(
      new RegExp(`${FEATURE_WORD}\\s+(?:de\\s+|d'|appel[ée]e?\\s+|nomm[ée]e?\\s+)?(.+?)${NAME_STOP}`, "i"),
    );
    if (isNew && featureMatch) {
      const names = splitList(featureMatch[1]).filter(
        (name) =>
          !/^module\b/i.test(name) &&
          normalize(name) !== normalize(target.name) &&
          !target.features.some((f) => normalize(f.name) === normalize(name)),
      );
      for (const name of names) {
        target.features.push(newFeature(name, capitalize(sentence), criticity, today));
        changedPaths.push(`modules.${moduleIndex}.features.${target.features.length - 1}`);
      }
      if (names.length) {
        target.lastUpdateDate = today;
        changedPaths.push(`modules.${moduleIndex}.lastUpdateDate`);
        actions.push(`Ajout dans « ${target.name} » : ${names.join(", ")}`);
        continue;
      }
    }

    // 3. Work on an existing module or feature: "on a amélioré les remboursements dans Paiements"
    if (/\b(?:mis\s+[àa]\s+jour|amélior|amelior|corrig|refait|refonte|modifi|optimis|chang)/i.test(sentence)) {
      const featureIndex = target.features.findIndex((f) => mentions(sentence, f.name));
      if (featureIndex !== -1) {
        const feature = target.features[featureIndex];
        feature.lastUpdateDate = today;
        changedPaths.push(`modules.${moduleIndex}.features.${featureIndex}.lastUpdateDate`);
        const explicitCriticity = parseCriticity(sentence);
        if (explicitCriticity !== undefined) {
          feature.criticity = explicitCriticity;
          changedPaths.push(`modules.${moduleIndex}.features.${featureIndex}.criticity`);
        }
        actions.push(`Mise à jour de « ${feature.name} » (${target.name})`);
      } else {
        actions.push(`Mise à jour du module « ${target.name} »`);
      }
      target.lastUpdateDate = today;
      changedPaths.push(`modules.${moduleIndex}.lastUpdateDate`);
    }
  }

  const reply = actions.length
    ? `J'ai pré-rempli le formulaire :\n• ${actions.join("\n• ")}\n\nLes champs modifiés sont surlignés : relisez-les puis enregistrez.`
    : "Je n'ai rien trouvé à pré-remplir. Essayez par exemple : « On a sorti un nouveau module Automatisations avec les fonctionnalités règles automatiques et déclencheurs » ou « Nouvelle fonctionnalité export Excel dans le module Rapports ».";

  return { modules: next, changedPaths: [...new Set(changedPaths)], reply };
};
