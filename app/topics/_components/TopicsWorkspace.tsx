"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import ActionBanner from "@/app/components/ActionBanner";
import { Segmented, ViewSwitch } from "@/app/evolutions/_components/Toolbar";
import { formatTime } from "@/app/evolutions/_components/ui";
import { regroupTopics, type RegroupResult } from "../actions";
import { sortTopics } from "../_lib/sort";
import { NATURE_LABELS, TOPIC_NATURES, type Topic, type TopicNature } from "../_lib/types";
import TopicCard from "./TopicCard";
import TopicDetail from "./TopicDetail";
import TopicsMap from "./TopicsMap";
import EmptyState from "@/app/components/EmptyState";

/*
 * Sujets: what customers talk about, grouped. Two views: the map (module →
 * feature → topic, colored by nature, to see where things pile up) and the
 * list of cards. Same page as Évolutions: the banner with "Regrouper", a
 * toolbar; a click opens the topic.
 */

type SortKey = "attention" | "count" | "recent";
type NatureFilter = TopicNature | "all";
type View = "map" | "list";

const EMPTY: Record<NatureFilter, { title: string; description: string }> = {
  all: { title: "Aucun sujet pour l'instant", description: "Les feedbacks sont regroupés en sujets à leur arrivée (bugs) ou deux fois par jour, ou avec « Regrouper »." },
  usage: { title: "Aucune question d'utilisation regroupée", description: "Les questions sont regroupées deux fois par jour, ou avec « Regrouper »." },
  opinion: { title: "Aucun avis regroupé", description: "Les avis sont regroupés deux fois par jour, ou avec « Regrouper »." },
  bug: { title: "Aucun bug regroupé", description: "Les bugs sont regroupés 5 minutes après leur arrivée, ou avec « Regrouper »." },
  request: { title: "Aucune demande regroupée", description: "Les demandes sont regroupées deux fois par jour, ou avec « Regrouper »." },
};

function sortBy(topics: Topic[], key: SortKey): Topic[] {
  if (key === "attention") return sortTopics(topics);
  if (key === "count") return [...topics].sort((a, b) => b.stats.requests - a.stats.requests || b.stats.last7Days - a.stats.last7Days);
  return [...topics].sort((a, b) => (b.stats.lastRequestAt ?? "").localeCompare(a.stats.lastRequestAt ?? ""));
}

function describe(result: RegroupResult): { text: string; error: boolean } {
  if (!result.ok) return { text: result.error, error: true };
  if (result.grouped === 0) return { text: "Rien de nouveau à regrouper.", error: false };
  return {
    text: `Regroupement terminé : ${result.grouped} feedback${result.grouped > 1 ? "s" : ""} traité${result.grouped > 1 ? "s" : ""}, ${result.created} nouveau${result.created > 1 ? "x" : ""} sujet${result.created > 1 ? "s" : ""}.`,
    error: false,
  };
}

export default function TopicsWorkspace({
  topics,
  waiting,
  names,
  modules,
  now,
  nextRunAt,
  llmConfigured,
}: {
  topics: Record<TopicNature, Topic[]>;
  waiting: Record<TopicNature, number>;
  names: Record<string, string>;
  modules: { id: string; name: string }[];
  now: number;
  nextRunAt: string;
  llmConfigured: boolean;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>("map");
  const [nature, setNature] = useState<NatureFilter>("all");
  const [sort, setSort] = useState<SortKey>("attention");
  const [moduleId, setModuleId] = useState("");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [running, start] = useTransition();
  const [result, setResult] = useState<RegroupResult | null>(null);

  const all = useMemo(() => TOPIC_NATURES.flatMap((n) => topics[n]), [topics]);
  const matches = (t: Topic) => (nature === "all" || t.nature === nature) && (!moduleId || t.moduleId === moduleId);
  const visible = useMemo(
    () => sortBy(all.filter((t) => (nature === "all" || t.nature === nature) && (!moduleId || t.moduleId === moduleId)), sort),
    [all, nature, moduleId, sort],
  );
  const opened = useMemo(() => (openedId ? (all.find((t) => t.id === openedId) ?? null) : null), [openedId, all]);
  const toGroup = waiting.bug + waiting.usage + waiting.opinion + waiting.request;
  const parts = [
    waiting.bug && `${waiting.bug} bug${waiting.bug > 1 ? "s" : ""}`,
    waiting.usage && `${waiting.usage} question${waiting.usage > 1 ? "s" : ""}`,
    waiting.opinion && `${waiting.opinion} avis`,
    waiting.request && `${waiting.request} demande${waiting.request > 1 ? "s" : ""}`,
  ].filter(Boolean);

  const regroup = () =>
    start(async () => {
      setResult(await regroupTopics().catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." })));
      router.refresh();
    });

  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 px-6 pb-10 pt-4 dark:bg-black">
      <ActionBanner
        label="Regroupement en sujets"
        attention={toGroup > 0}
        title={
          <>
            {toGroup > 0 ? `${toGroup} feedback${toGroup > 1 ? "s" : ""} en attente de regroupement` : "Tous les feedbacks sont regroupés"}
            {parts.length > 0 && <span className="font-normal text-zinc-500"> · {parts.join(", ")}</span>}
          </>
        }
        details={
          <>
            Bugs regroupés dès leur réception · Questions, avis et demandes : prochain regroupement automatique à {formatTime(nextRunAt)}
            {!llmConfigured && " · sans clé LLM : regroupement par mots-clés"}
          </>
        }
        feedback={result ? describe(result) : null}
        buttonLabel="Regrouper"
        runningLabel="Regroupement en cours…"
        running={running}
        onRun={regroup}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <Segmented
          label="Nature"
          value={nature}
          onChange={setNature}
          options={[
            { value: "all" as const, label: "Tous", count: all.length },
            ...TOPIC_NATURES.map((value) => ({
              value,
              label: NATURE_LABELS[value],
              count: topics[value].length,
              dot: value === "bug" && topics.bug.some((t) => t.critical) ? "bg-red-500" : undefined,
            })),
          ]}
        />
        {/* The map has no order: sorting only applies to the list. */}
        <div className={`flex items-center gap-3 ${view === "map" ? "invisible" : ""}`} aria-hidden={view === "map"}>
          <span className="text-sm text-zinc-500 underline">Trier par</span>
          <Segmented
            variant="compact"
            label="Trier par"
            value={sort}
            onChange={setSort}
            options={[
              { value: "attention", label: "À traiter d'abord" },
              { value: "count", label: "Nombre" },
              { value: "recent", label: "+ Récent" },
            ]}
          />
        </div>
        <select
          aria-label="Filtrer par module"
          value={moduleId}
          onChange={(e) => setModuleId(e.target.value)}
          className="h-9 rounded-lg border border-zinc-300 bg-white px-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">Tous les modules</option>
          {modules.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <ViewSwitch
          label="Affichage"
          value={view}
          onChange={setView}
          options={[
            { value: "map", label: "Carte" },
            { value: "list", label: "Liste" },
          ]}
        />
      </div>

      {view === "map" && all.length > 0 && (visible.length > 0 || !moduleId) ? (
        <TopicsMap topics={all} names={names} matches={matches} onSelect={setOpenedId} />
      ) : visible.length === 0 ? (
        moduleId ? (
          <EmptyState icon="topics" title="Aucun sujet sur ce module" action={{ label: "Voir tous les modules", onClick: () => setModuleId("") }} />
        ) : (
          <EmptyState icon="topics" title={EMPTY[nature].title} description={EMPTY[nature].description} />
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((topic) => (
            <li key={topic.id}>
              <TopicCard topic={topic} names={names} now={now} onSelect={() => setOpenedId(topic.id)} />
            </li>
          ))}
        </ul>
      )}

      {opened && <TopicDetail key={opened.id} topic={opened} names={names} now={now} onClose={() => setOpenedId(null)} />}
    </div>
  );
}
