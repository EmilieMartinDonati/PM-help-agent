import type { Persona } from "@/app/configuration/_lib/personas";
import { EFFORT_SCALE } from "@/app/evolutions/_lib/rice";
import type { StoriesOutput } from "./story-llm";
import type { UserStory } from "./types";

/* Pure: from the model's answer to the text of each story. */

export const MAX_CRITERIA = 6;
export const MAX_BODY = 6000;

const clip = (text: string, max = 600) => text.trim().replace(/\s+/g, " ").slice(0, max);
const sentence = (text: string) => clip(text).replace(/[.;,\s]+$/, "");

export function normalizeName(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** "Chef de projet" and "Cheffe de projets" are the same persona. */
export function findSamePersona(name: string, personas: Persona[]): Persona | undefined {
  const root = (n: string) => normalizeName(n).replace(/\b(\w+?)(fe|e)?s?\b/g, "$1");
  return personas.find((p) => root(p.name) === root(name));
}

export function complexityLabel(effortWeeks: number): string {
  const size = EFFORT_SCALE.find((s) => s.value === effortWeeks)?.label ?? "M";
  return `${size} (${effortWeeks < 1 ? "quelques jours" : `${effortWeeks} semaine${effortWeeks > 1 ? "s" : ""}`})`;
}

export type NewStory = Pick<UserStory, "personaId" | "personaName" | "body" | "hypothesis" | "position">;

/** One evolution, one need, one story. A list so an evolution can still hold several (edited or older ones). */
export function cleanStories(output: StoriesOutput, context: { personas: Persona[]; effortWeeks: number }): NewStory[] {
  const list = (items: string[], max = 5) => [...new Set(items.map((q) => clip(q, 300)).filter(Boolean))].slice(0, max);
  const questions = list(output.questions);
  const otherNeeds = list(output.otherNeeds, 3);
  const toDig = output.toDig && questions.length > 0;
  const item = output.story;
  const persona = context.personas.find((p) => p.id === item.personaId) ?? findSamePersona(item.personaName, context.personas);
  const personaName = persona?.name ?? clip(item.personaName, 80);
  const need = sentence(item.need).replace(/^(je veux pouvoir|je veux|pouvoir)\s+/i, "");
  if (!personaName || !need) return [];
  const benefit = sentence(item.benefit).replace(/^afin de\s+/i, "");
  const development = clip(item.development).replace(/^(à cet effet,?\s*)?(il faut\s+)?/i, "");
  const criteria = [...new Set(item.acceptanceCriteria.map((c) => sentence(c)).filter(Boolean))].slice(0, MAX_CRITERIA);
  const lines = [
    `En tant que ${personaName}, je veux pouvoir ${need}${benefit ? `, afin de ${benefit}` : ""}.`,
    development ? `\nÀ cet effet : ${development.replace(/^./, (c) => c.toLowerCase())}` : "",
    criteria.length ? `\nCritères d'acceptation :\n${criteria.map((c) => `- ${c.replace(/^./, (x) => x.toUpperCase())}.`).join("\n")}` : "",
    `\nComplexité : ${complexityLabel(context.effortWeeks)}`,
    toDig ? `\nÀ creuser avec les clients :\n${questions.map((q) => `- ${q}`).join("\n")}` : "",
    otherNeeds.length ? `\nAutres besoins repérés dans les demandes, à traiter à part :\n${otherNeeds.map((n) => `- ${n}`).join("\n")}` : "",
  ];
  return [{ personaId: persona?.id ?? null, personaName, body: lines.filter(Boolean).join("\n").slice(0, MAX_BODY), hypothesis: toDig, position: 0 }];
}

/** Without an LLM (demo mode): one story from the evolution's own fields, to show the flow. */
export function heuristicStories(evolution: { title: string; problem: string; summary: string }, personas: Persona[]): StoriesOutput {
  const persona = personas[0];
  return {
    story: {
        personaId: persona?.id ?? null,
        personaName: persona?.name ?? "utilisateur",
        need: `ne plus subir ce problème : ${evolution.problem.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) || evolution.title}`,
        benefit: "travailler sans contournement",
        development: evolution.summary || evolution.title,
        acceptanceCriteria: [
          `Étant donné un ${persona?.name.toLowerCase() ?? "utilisateur"}, quand il utilise « ${evolution.title} », alors le besoin est couvert`,
          "Étant donné un utilisateur sans les droits nécessaires, quand il essaie d'y accéder, alors l'action lui est refusée avec un message clair",
          "Étant donné une erreur pendant l'opération, quand elle se produit, alors aucune donnée n'est perdue et l'utilisateur est prévenu",
        ],
    },
    otherNeeds: [],
    toDig: false,
    questions: [],
  };
}
