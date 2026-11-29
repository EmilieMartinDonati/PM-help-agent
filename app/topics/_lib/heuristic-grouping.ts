import type { TopicGroup } from "./grouping-schema";
import { firstSentence, toneFromRating } from "./grouping-plan";
import type { GroupedNature, GroupingInput, TopicBrief } from "./types";

/*
 * Grouping without an LLM key, so the demo works anyway: bugs by feature,
 * questions by shared words, opinions by theme keywords. Much rougher than
 * the model.
 */

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'");

const STOP = new Set(
  "bonjour salut merci est-ce est-il possible comment pour avec dans sans notre nos votre vos une des les aux que qui quoi sur par plus tout tous toute cette faire peut-on puis-je".split(" "),
);
const words = (text: string) => new Set(normalize(text).split(/[^a-z0-9']+/).filter((w) => w.length >= 4 && !STOP.has(w)));

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.min(a.size, b.size);
}

const THEMES: { title: string; problem: string; keys: string[] }[] = [
  { title: "Rapport qualité-prix", problem: "Le prix de l'abonnement au regard de ce que l'outil apporte.", keys: ["prix", "cher", "tarif", "augmente", "renouvellement", "abonnement"] },
  { title: "Qualité du support", problem: "La réactivité et l'aide du support client.", keys: ["support", "repondu", "reponse", "remboursement"] },
  { title: "Facilité de prise en main", problem: "La simplicité de l'outil et son adoption par les équipes.", keys: ["simple", "adopte", "fluide", "intuitif", "sans douleur", "facile", "rapide"] },
];
const GENERAL = { title: "Satisfaction générale", problem: "L'avis d'ensemble des clients sur l'outil." };
const POSITIVE = ["merci", "bravo", "adore", "adorent", "satisfait", "contents", "excellent", "parfait", "top", "meilleur"];
const NEGATIVE = ["decu", "trop cher", "lent", "probleme", "resilier", "met du temps"];

function tone(feedback: GroupingInput) {
  const fromRating = toneFromRating(feedback.rating);
  if (fromRating) return fromRating;
  const text = normalize(`${feedback.subject ?? ""} ${feedback.body}`);
  const pos = POSITIVE.some((w) => text.includes(w));
  const neg = NEGATIVE.some((w) => text.includes(w));
  return pos && neg ? "mixed" : neg ? "negative" : "positive";
}

export function heuristicTopicGrouping(nature: GroupedNature, batch: GroupingInput[], existing: TopicBrief[]): TopicGroup[] {
  const groups = new Map<string, TopicGroup>();
  const join = (key: string, make: () => Omit<TopicGroup, "sources">, source: TopicGroup["sources"][number]) => {
    const group = groups.get(key);
    if (group) group.sources.push(source);
    else groups.set(key, { ...make(), sources: [source] });
  };

  for (const f of batch) {
    const quote = firstSentence(f.body);
    if (nature === "bug") {
      // Same feature (or module when unknown): same topic.
      const key = f.featureId ?? f.moduleId ?? `alone:${f.id}`;
      const match = existing.find((t) => (f.featureId ? t.featureId === f.featureId : f.moduleId && !t.featureId && t.moduleId === f.moduleId));
      const title = f.bugSummary ?? f.subject ?? quote;
      join(key, () => ({ existingTopicId: match?.id ?? null, title, problem: title, summary: "", moduleId: f.moduleId, featureId: f.featureId, confidence: "medium", differences: null }), { feedbackId: f.id, quote });
    } else if (nature === "usage") {
      const own = words(`${f.subject ?? ""} ${f.body}`);
      const match = existing.find((t) => overlap(own, words(`${t.title} ${t.problem}`)) >= 0.5);
      const sibling = [...groups].find(([, g]) => overlap(own, words(`${g.title} ${g.problem}`)) >= 0.5);
      const key = match ? match.id : (sibling?.[0] ?? `q:${f.id}`);
      const title = f.subject ?? quote;
      join(key, () => ({ existingTopicId: match?.id ?? null, title, problem: quote, summary: "", moduleId: null, featureId: null, confidence: "medium", differences: null }), { feedbackId: f.id, quote });
    } else {
      const text = normalize(`${f.subject ?? ""} ${f.body}`);
      const themes = THEMES.filter((t) => t.keys.some((k) => text.includes(k)));
      for (const theme of themes.length ? themes : [GENERAL]) {
        const match = existing.find((t) => t.title === theme.title);
        join(theme.title, () => ({ existingTopicId: match?.id ?? null, title: theme.title, problem: theme.problem, summary: "", moduleId: null, featureId: null, confidence: "medium", differences: null }), {
          feedbackId: f.id,
          quote,
          tone: tone(f),
        });
      }
    }
  }
  return [...groups.values()];
}
