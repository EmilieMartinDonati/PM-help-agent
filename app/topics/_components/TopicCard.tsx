"use client";

import ListCard from "@/app/components/ListCard";
import { CHANNEL_LABEL } from "@/app/evolutions/_components/EvolutionCard";
import { formatDateTime, TREND_META } from "@/app/evolutions/_components/ui";
import { ago } from "../_lib/sort";
import type { Topic, TopicNature } from "../_lib/types";
import { TopicBadges, toneLine } from "./TopicBadges";

/** Same card as an evolution: what is said, how often, the count on the right. */

const NATURE_BADGE: Record<TopicNature, { label: string; className: string }> = {
  usage: { label: "Question d'usage", className: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300" },
  opinion: { label: "Avis", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  bug: { label: "Bug", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300" },
  request: { label: "Demande", className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300" },
};

export const COUNT_LABEL: Record<TopicNature, [one: string, many: string]> = {
  usage: ["question", "questions"],
  opinion: ["avis", "avis"],
  bug: ["signalement", "signalements"],
  request: ["demande", "demandes"],
};

export default function TopicCard({ topic, names, now, onSelect }: { topic: Topic; names: Record<string, string>; now: number; onSelect: () => void }) {
  const { stats } = topic;
  const trend = TREND_META[stats.trend];
  const where = [topic.moduleId && names[topic.moduleId], topic.featureId && names[topic.featureId]].filter(Boolean).join(" › ");
  const channels = (Object.keys(stats.byChannel) as (keyof typeof stats.byChannel)[]).filter((c) => stats.byChannel[c] > 0);
  const [one, many] = COUNT_LABEL[topic.nature];
  const nature = NATURE_BADGE[topic.nature];
  const text = topic.summary || (topic.problem !== topic.title ? topic.problem : "");

  return (
    <ListCard
      label={`Ouvrir ${topic.title}`}
      onSelect={onSelect}
      badges={
        <>
          {topic.critical ? (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">Bug critique{topic.alertedAt ? " · alerté #dev" : ""}</span>
          ) : (
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${nature.className}`}>{nature.label}</span>
          )}
          {where && <span className="text-xs text-zinc-500">{where}</span>}
          <TopicBadges topic={topic} critical={false} />
        </>
      }
      title={topic.title}
      facts={
        <>
          <span className="font-medium text-zinc-700 dark:text-zinc-300">
            {stats.requests} {stats.requests > 1 ? many : one}
          </span>{" "}
          <span className={trend.className} title={`Tendance ${trend.label} sur 30 jours`}>
            {trend.symbol}
          </span>
          {" · "}
          {stats.last30Days} sur 30 jours · {channels.map((c) => `${CHANNEL_LABEL[c]} ${stats.byChannel[c]}`).join(", ")} · {topic.companies} client{topic.companies > 1 ? "s" : ""}
          {stats.averageRating !== null && ` · ${stats.averageRating}★`}
          {" · "}dernier {ago(stats.lastRequestAt, now)}
        </>
      }
      aside={{ label: "7 jours", value: stats.last7Days ? `+${stats.last7Days}` : "0", hint: `${stats.last7Days} sur les 7 derniers jours` }}
      footer={
        text || topic.nature === "opinion" || topic.alertedAt ? (
          <div className="space-y-1 text-sm">
            {text && <p className="line-clamp-2 text-zinc-600 dark:text-zinc-400">{text}</p>}
            {topic.nature === "opinion" && <p className="text-xs text-zinc-500">{toneLine(topic)}</p>}
            {topic.alertedAt && <p className="text-xs text-zinc-500">Alerte envoyée sur #dev le {formatDateTime(topic.alertedAt)}</p>}
          </div>
        ) : undefined
      }
    />
  );
}
