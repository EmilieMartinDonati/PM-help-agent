import {
  FIELD_LABELS,
  tendency,
  valueLabel,
  type CorrectionsAnalysis,
  type GroupingEntry,
  type JournalAction,
  type JournalEntry,
  type TimelineDay,
} from "../../_lib/analysis/corrections-analysis";
import Link from "next/link";
import CorrectionsTimeline from "./CorrectionsTimeline";
import EmptyState from "@/app/components/EmptyState";

/*
 * Qualité → Regroupement / RICE → Corrections: what the product owner changed
 * in the agent's work, read from the journals (grouping: splits and merges;
 * RICE: values and strategy). Where the agent is often corrected, and in
 * which direction, is where the prompt, the rules or the model need work.
 */

export type CorrectionsFocus = "grouping" | "rice" | "effort";

/** RICE: every value and the strategy, but the effort, which has its own tab. */
export const RICE_TIMELINE = ["reach", "impact", "confidence", "alignment"] as const;

const dateTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const ACTION_LABELS: Record<JournalAction, string> = {
  edit: "Corrigé",
  revert: "Revenu à l'agent",
  keep: "Gardé malgré l'agent",
  accept_ai: "Pris la valeur de l'agent",
  auto_cleared: "L'agent a rejoint le PO",
};

function Stat({
  value,
  label,
  hint,
}: {
  value: number;
  label: string;
  hint: string;
}) {
  return (
    <div title={hint}>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-zinc-500">{label}</div>
    </div>
  );
}

const CARD =
  "rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";

export default function CorrectionsView({
  focus,
  demo = false,
  analysis,
  timeline,
  journal,
  groupings,
}: {
  focus: CorrectionsFocus;
  demo?: boolean;
  analysis: CorrectionsAnalysis;
  timeline: TimelineDay[];
  journal: JournalEntry[];
  groupings: GroupingEntry[];
}) {
  const base = `/quality/${focus}/corrections`;
  const demoLink = (
    <Link
      href={demo ? base : `${base}?demo=1`}
      className="font-medium underline underline-offset-2"
    >
      {demo
        ? "Revenir aux vraies données"
        : "Voir une démo avec des données fictives"}
    </Link>
  );
  const empty = focus === "grouping" ? groupings.length === 0 : analysis.decisions === 0;
  if (empty) {
    return (
      <EmptyState
        icon="quality"
        title="Aucune correction pour l'instant"
        description={
          focus === "grouping"
            ? "Chaque fois que le PO scinde ou fusionne une évolution, la décision apparaîtra ici."
            : focus === "effort"
              ? "Chaque fois que le PO corrige l'effort d'une évolution, la décision apparaîtra ici."
              : "Chaque fois que le PO corrige le RICE ou la stratégie d'une évolution, la décision apparaîtra ici."
        }
        action={{ label: "Voir une démo avec des données fictives", href: `${base}?demo=1` }}
      />
    );
  }
  if (focus === "grouping") {
    return (
      <div className="flex flex-col gap-6">
        {demo ? <DemoNotice link={demoLink} /> : <p className="-mb-3 text-right text-xs text-zinc-500">{demoLink}</p>}
        <section className={CARD} aria-label="En bref">
          <div className="grid grid-cols-3 gap-5">
            <Stat
              value={analysis.grouping.splits + analysis.grouping.merges}
              label="regroupements corrigés"
              hint="Évolutions scindées ou fusionnées par le PO"
            />
            <Stat value={analysis.grouping.splits} label="scissions" hint="L'agent avait mis ensemble des besoins différents" />
            <Stat value={analysis.grouping.merges} label="fusions" hint="L'agent avait séparé un même besoin" />
          </div>
        </section>
        <GroupingList groupings={groupings} />
      </div>
    );
  }
  const maxEdits = Math.max(1, ...analysis.byField.map((f) => f.edits));

  return (
    <div className="flex flex-col gap-6">
      {demo ? (
        <DemoNotice link={demoLink} />
      ) : (
        <p className="-mb-3 text-right text-xs text-zinc-500">{demoLink}</p>
      )}
      <section className={CARD} aria-label="En bref">
        <div className="grid grid-cols-3 gap-5">
          <Stat
            value={analysis.edits}
            label="valeurs de l'agent corrigées par le PO"
            hint="Une par évolution et par valeur : la dernière décision du PO"
          />
          <Stat
            value={analysis.evolutions}
            label="évolutions corrigées"
            hint="Évolutions dont au moins une valeur a été corrigée"
          />
          <Stat
            value={analysis.decisions}
            label="décisions du PO"
            hint="Corrections, retours à l'agent, valeurs gardées ou reprises"
          />
        </div>
        {analysis.kept + analysis.acceptedAi + analysis.autoCleared > 0 && (
          <p className="mt-4 border-t border-zinc-100 pt-3 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              Quand l&apos;agent a changé d&apos;avis
            </span>{" "}
            après une correction (nouvelles demandes, nouvelle stratégie) : le
            PO a gardé sa valeur{" "}
            <strong className="tabular-nums">{analysis.kept}</strong> fois, a
            pris la nouvelle valeur de l&apos;agent{" "}
            <strong className="tabular-nums">{analysis.acceptedAi}</strong>{" "}
            fois, et l&apos;agent a de lui-même rejoint la valeur du PO{" "}
            <strong className="tabular-nums">{analysis.autoCleared}</strong>{" "}
            fois.
          </p>
        )}
      </section>

      <CorrectionsTimeline
        days={timeline}
        indicators={focus === "effort" ? ["effort"] : RICE_TIMELINE}
        title={focus === "effort" ? "Corrections de l'effort dans le temps" : "Corrections du RICE dans le temps"}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className={CARD} aria-labelledby="fields-title">
          <h2 id="fields-title" className="font-semibold">
            Où l&apos;agent se trompe
          </h2>
          <p className="mb-4 text-xs text-zinc-500">
            Les valeurs que le PO corrige le plus, et dans quel sens.
          </p>
          {analysis.byField.length === 0 ? (
            <p className="text-sm text-zinc-500">Aucune valeur corrigée.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {analysis.byField.map((f) => (
                <li key={f.field}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{FIELD_LABELS[f.field]}</span>
                    <span className="tabular-nums text-zinc-500">
                      {f.edits} correction{f.edits > 1 ? "s" : ""}
                      {f.reverts
                        ? ` · ${f.reverts} retour${f.reverts > 1 ? "s" : ""} à l'agent`
                        : ""}
                    </span>
                  </div>
                  <div
                    className="mt-1 flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900"
                    aria-hidden="true"
                  >
                    <span
                      className="bg-sky-500"
                      style={{ width: `${(f.up / maxEdits) * 100}%` }}
                    />
                    <span
                      className="bg-amber-500"
                      style={{ width: `${(f.down / maxEdits) * 100}%` }}
                    />
                    <span
                      className="bg-zinc-400"
                      style={{
                        width: `${((f.edits - f.up - f.down) / maxEdits) * 100}%`,
                      }}
                    />
                  </div>
                  {tendency(f) && (
                    <p className="mt-1 text-xs text-zinc-500">{tendency(f)}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-500" /> remonté par
              le PO
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> baissé par
              le PO
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-zinc-400" /> précisé
              (l&apos;agent ne savait pas) ou autre
            </span>
          </p>
        </section>

        <section className={CARD} aria-labelledby="transitions-title">
          <h2 id="transitions-title" className="font-semibold">
            Corrections les plus fréquentes
          </h2>
          <p className="mb-4 text-xs text-zinc-500">
            Ce que l&apos;agent avait mis, ce que le PO a mis à la place. Une
            même correction répétée est une règle à revoir.
          </p>
          {analysis.transitions.length === 0 ? (
            <p className="text-sm text-zinc-500">
              Aucune correction pour l&apos;instant.
            </p>
          ) : (
            <ol className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-800">
              {analysis.transitions.map((t) => (
                <li
                  key={`${t.field}|${t.from}|${t.to}`}
                  className="flex items-baseline justify-between gap-3 py-2 text-sm"
                >
                  <span>
                    <span className="text-zinc-500">
                      {FIELD_LABELS[t.field]} :{" "}
                    </span>
                    <span className="text-zinc-500 line-through decoration-zinc-400">
                      {valueLabel(t.field, t.from)}
                    </span>{" "}
                    →{" "}
                    <span className="font-medium">
                      {valueLabel(t.field, t.to)}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    ×{t.count}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className={`${CARD} p-0`} aria-labelledby="journal-title">
        <div className="px-5 pt-5">
          <h2 id="journal-title" className="font-semibold">
            Journal
          </h2>
          <p className="mb-3 text-xs text-zinc-500">
            {focus === "effort"
              ? "Les dernières décisions du PO sur l'effort, avec ce que l'agent proposait."
              : "Les dernières décisions du PO sur le RICE et la stratégie, avec ce que l'agent proposait."}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-900/50">
              <tr>
                <th className="px-5 py-2 font-medium">Quand</th>
                <th className="px-3 py-2 font-medium">Évolution</th>
                <th className="px-3 py-2 font-medium">Valeur</th>
                <th className="px-3 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Décision</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((e, i) => (
                <tr
                  key={i}
                  className="border-t border-zinc-100 dark:border-zinc-800"
                >
                  <td className="whitespace-nowrap px-5 py-2 text-xs text-zinc-500">
                    {dateTime.format(new Date(e.createdAt))}
                  </td>
                  <td
                    className="max-w-64 truncate px-3 py-2"
                    title={e.evolutionTitle ?? undefined}
                  >
                    {e.evolutionTitle ?? (
                      <span className="text-zinc-400">supprimée</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{FIELD_LABELS[e.field]}</td>
                  <td className="px-3 py-2 text-zinc-500">
                    {valueLabel(e.field, e.aiValue)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-zinc-500">
                      {ACTION_LABELS[e.action]}
                    </span>
                    {(e.action === "edit" || e.action === "keep") && (
                      <span className="font-medium">
                        {" "}
                        : {valueLabel(e.field, e.newValue)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function DemoNotice({ link }: { link: React.ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      Démo : données fictives (deux mois d&apos;utilisation imaginaires),
      rien n&apos;est enregistré. {link}
    </p>
  );
}

function GroupingList({ groupings }: { groupings: GroupingEntry[] }) {
  return (
    <section className={CARD} aria-labelledby="grouping-title">
          <h2 id="grouping-title" className="font-semibold">
            Regroupements corrigés
          </h2>
          <p className="mb-3 text-xs text-zinc-500">
            Les demandes que l&apos;agent avait mal regroupées.
          </p>
          <ul className="flex flex-col gap-2 text-sm">
            {groupings.map((g, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs text-zinc-400">
                  {dateTime.format(new Date(g.createdAt))}
                </span>
                {g.action === "split" ? (
                  <span>
                    <strong>Scindée</strong> : « {g.before[0]?.title} » (
                    {g.before[0]?.requests} demandes) →{" "}
                    {g.after
                      .map((a) => `« ${a.title} » (${a.requests})`)
                      .join(" + ")}
                  </span>
                ) : (
                  <span>
                    <strong>Fusionnées</strong> :{" "}
                    {g.before
                      .map((b) => `« ${b.title} » (${b.requests})`)
                      .join(" + ")}{" "}
                    → « {g.after[0]?.title} »
                  </span>
                )}
                {g.recomputed && (
                  <span className="text-xs text-zinc-500">
                    · RICE recalculé
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
  );
}
