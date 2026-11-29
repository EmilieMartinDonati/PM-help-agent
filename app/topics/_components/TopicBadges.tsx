import { STATUS_META } from "@/app/evolutions/_components/ui";
import type { Topic } from "../_lib/types";

export function toneLine(topic: Topic): string {
  const { positive, negative, mixed } = topic.tones;
  return [positive && `${positive} positif${positive > 1 ? "s" : ""}`, negative && `${negative} négatif${negative > 1 ? "s" : ""}`, mixed && `${mixed} mitigé${mixed > 1 ? "s" : ""}`].filter(Boolean).join(", ");
}

/** `critical`: false when the card already shows "Bug critique" as its first badge. */
export function TopicBadges({ topic, critical = true }: { topic: Topic; critical?: boolean }) {
  return (
    <>
      {critical && topic.critical && (
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">
          Bug critique{topic.alertedAt ? " · alerté #dev" : ""}
        </span>
      )}
      {topic.churnRisks > 0 && (
        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
          {topic.churnRisks} risque{topic.churnRisks > 1 ? "s" : ""} de churn
        </span>
      )}
      {topic.nature === "usage" && topic.stats.requests >= 3 && (
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300">Fréquente</span>
      )}
      {topic.evolutionStatus && topic.evolutionStatus !== "to_review" && (
        <span className="rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">{STATUS_META[topic.evolutionStatus].label}</span>
      )}
      {topic.groupingConfidence === "low" && topic.stats.requests > 1 && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">Regroupement à vérifier</span>
      )}
    </>
  );
}
