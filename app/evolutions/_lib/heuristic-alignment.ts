import type { AlignmentItem } from "./alignment-llm";
import type { StrategicFit } from "./types";

/*
 * Without an LLM (demo mode): the strategy sentence sharing the most words
 * with the evolution decides. A sentence that says "pas une priorité",
 * "plus tard"… makes it off. Rough, but predictable.
 */

const STOPWORDS = new Set(
  "avec dans pour plus moins sans sous leur leurs nous vous elle elles ils sont être avoir fait faire faut veut veulent doit doivent aussi même tout tous toute toutes cette ces celui celle mais donc ainsi comme entre depuis vers chez très bien encore déjà alors autre autres chaque quand dont notre nos votre vos mois prochains prochaines semestre produit clients client utilisateurs fonctionnalité fonctionnalités pouvoir permettre besoin demande demandes".split(" "),
);

const NEGATIVE = /(pas (une |la |notre )?priorit|pas prioritaire|hors (du )?périmètre|plus tard|repouss|report|on ne (fera|veut|fait) pas|n'est pas (une |la )?priorit|ne sont pas (une |des )?priorit|abandonn|pas maintenant)/i;

function normalize(word: string): string {
  return word
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/(es|s|x)$/, "");
}

function words(text: string): Set<string> {
  return new Set(
    (text.match(/[\p{L}]{4,}/gu) ?? [])
      .filter((w) => !STOPWORDS.has(w.toLowerCase()))
      .map(normalize),
  );
}

export function strategySentences(strategy: string): string[] {
  return strategy
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);
}

export function heuristicAlignment(strategy: string, items: AlignmentItem[]): { id: string; fit: StrategicFit; reason: string }[] {
  const sentences = strategySentences(strategy).map((text) => ({ text, words: words(text) }));
  return items.map((item) => {
    // Title words count double; a single shared word of the summary is not enough.
    const title = words(item.title);
    const rest = [...words(`${item.summary} ${item.problem}`)].filter((w) => !title.has(w));
    let best: { text: string; score: number } | null = null;
    for (const s of sentences) {
      const score = 2 * [...title].filter((w) => s.words.has(w)).length + rest.filter((w) => s.words.has(w)).length;
      if (score >= 2 && (!best || score > best.score)) best = { text: s.text, score };
    }
    if (!best) return { id: item.id, fit: "neutral" as const, reason: "La stratégie n'en parle pas." };
    const quote = best.text.length > 140 ? `${best.text.slice(0, 137)}…` : best.text;
    return NEGATIVE.test(best.text)
      ? { id: item.id, fit: "off" as const, reason: `La stratégie la repousse : « ${quote} »` }
      : { id: item.id, fit: "aligned" as const, reason: `Sert la stratégie : « ${quote} »` };
  });
}
