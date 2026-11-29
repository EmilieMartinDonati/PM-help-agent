"use client";

import { useState, useTransition } from "react";
import { KIND_META } from "@/app/evolutions/_components/ui";
import { CONFIDENCE_SCALE, IMPACT_SCALE } from "@/app/evolutions/_lib/rice";
import {
  DETAIL_LABELS,
  SIGNAL_LABELS,
} from "@/app/evolutions/_lib/rice-signals";
import { SOURCE_META } from "@/app/issues/_components/source-meta";
import {
  EFFORT_SIZES,
  GOLDEN_SOURCES,
  type GoldenDataset,
  type GoldenFeedback,
  type GoldenNeed,
} from "@/app/quality/_lib/golden/golden-types";
import { computedExpected } from "@/app/quality/_lib/golden/golden-types";
import {
  deleteFeedbackAction,
  deleteNeedAction,
  resetGoldenAction,
  saveFeedbackAction,
  saveNeedAction,
} from "../../actions";

/*
 * The golden dataset, edited by hand: reference needs (Regroupement: what
 * they are; RICE: expected signals and values) and annotated feedbacks
 * (Tri: expected natures and bug; Regroupement: the requests). Every change
 * is saved in the database and used by the next evaluation.
 */

type Catalog = { name: string; features: string[] }[];
type Result = { ok: true } | { ok: false; error: string };

const fail: Result = { ok: false, error: "Impossible de joindre le serveur." };
const FIELD =
  "rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";
const PRIMARY =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900";
const GHOST =
  "rounded-md px-2.5 py-1.5 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
const DANGER =
  "rounded-md px-2.5 py-1.5 text-sm font-medium text-zinc-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 dark:hover:bg-rose-950";
/** Big gray icon buttons (pencil, trash) for the rows of the reference sets. */
const ICON_BUTTON =
  "flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-zinc-400 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
const ICON_DANGER = `${ICON_BUTTON} hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400`;

function PencilIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

const KIND_LABELS = {
  new_feature: "Nouveau besoin",
  improvement: "Amélioration",
  already_exists: "Existe déjà",
} as const;
const scaleLabel = (
  scale: readonly { value: number; label: string }[],
  v: number,
) => scale.find((s) => s.value === v)?.label ?? String(v);

function Select<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Record<T, string>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={FIELD}
    >
      {(Object.keys(options) as T[]).map((k) => (
        <option key={k} value={k}>
          {options[k]}
        </option>
      ))}
    </select>
  );
}

/* ---------- Needs ---------- */

type NeedDraft = Omit<GoldenNeed, "key" | "position"> & { key?: string };
const EMPTY_NEED: NeedDraft = {
  label: "",
  kind: "new_feature",
  feature: null,
  blocking: "workaround",
  frequency: "weekly",
  breadth: "team",
  clarity: "explicit",
  workaroundCost: "none",
  businessStakes: "none",
  effortSize: "M",
  expectedImpact: 1,
  expectedConfidence: 0.8,
};

const IMPACT_OPTIONS = Object.fromEntries(
  IMPACT_SCALE.map((s) => [String(s.value), s.label]),
) as Record<string, string>;
const CONFIDENCE_OPTIONS = Object.fromEntries(
  CONFIDENCE_SCALE.map((s) => [String(s.value), s.label]),
) as Record<string, string>;

function NeedForm({
  initial,
  catalog,
  feedbacks,
  focus,
  onDone,
}: {
  initial: NeedDraft;
  catalog: Catalog;
  feedbacks: GoldenFeedback[];
  /** grouping: what the need is (label, kind, feature); rice: its expected signals and values. */
  focus: NeedFocus;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set =
    <K extends keyof NeedDraft>(key: K) =>
    (value: NeedDraft[K]) =>
      setDraft((d) => ({ ...d, [key]: value }));
  // What the current rules give with these signals: a suggestion, the expected values are the PO's.
  const computed = computedExpected(
    { ...draft, key: draft.key ?? "", position: 0 },
    feedbacks,
  );
  const differs =
    computed.impact !== draft.expectedImpact ||
    computed.confidence !== draft.expectedConfidence;

  return (
    <div className="flex flex-col gap-3 bg-zinc-50 px-5 py-4 dark:bg-zinc-900/50">
      {focus !== "grouping" ? (
        <p className="font-medium">{draft.label}</p>
      ) : (
      <div className="flex flex-wrap gap-2">
        <input
          value={draft.label}
          onChange={(e) => set("label")(e.target.value)}
          placeholder="Libellé du besoin (ex. Tâches récurrentes)"
          aria-label="Libellé"
          className={`${FIELD} min-w-64 flex-1`}
        />
        <Select
          label="Type"
          value={draft.kind}
          options={KIND_LABELS}
          onChange={set("kind")}
        />
        <select
          aria-label="Fonctionnalité"
          value={draft.feature ?? ""}
          onChange={(e) => set("feature")(e.target.value || null)}
          className={FIELD}
        >
          <option value="">Aucune fonctionnalité</option>
          {catalog.map((m) => (
            <optgroup key={m.name} label={m.name}>
              {m.features.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      )}
      {focus === "effort" && (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Effort</span>
        <Select
          label="Effort"
          value={draft.effortSize}
          options={
            Object.fromEntries(EFFORT_SIZES.map((s) => [s, s])) as Record<
              (typeof EFFORT_SIZES)[number],
              string
            >
          }
          onChange={set("effortSize")}
        />
      </div>
      )}
      {focus === "rice" && (
      <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          label="Bloquant ?"
          value={draft.blocking}
          options={SIGNAL_LABELS.blocking}
          onChange={set("blocking")}
        />
        <Select
          label="Fréquence"
          value={draft.frequency}
          options={SIGNAL_LABELS.frequency}
          onChange={set("frequency")}
        />
        <Select
          label="Portée"
          value={draft.breadth}
          options={SIGNAL_LABELS.breadth}
          onChange={set("breadth")}
        />
        <Select
          label="Clarté"
          value={draft.clarity}
          options={SIGNAL_LABELS.clarity}
          onChange={set("clarity")}
        />
        <Select
          label="Coût du contournement"
          value={draft.workaroundCost}
          options={DETAIL_LABELS.workaroundCost}
          onChange={set("workaroundCost")}
        />
        <Select
          label="Enjeu commercial"
          value={draft.businessStakes}
          options={DETAIL_LABELS.businessStakes}
          onChange={set("businessStakes")}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Impact attendu</span>
        <Select
          label="Impact attendu"
          value={String(draft.expectedImpact)}
          options={IMPACT_OPTIONS}
          onChange={(v) => set("expectedImpact")(Number(v))}
        />
        <span className="text-zinc-500">Confiance attendue</span>
        <Select
          label="Confiance attendue"
          value={String(draft.expectedConfidence)}
          options={CONFIDENCE_OPTIONS}
          onChange={(v) => set("expectedConfidence")(Number(v))}
        />
        {differs && (
          <button
            type="button"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                expectedImpact: computed.impact,
                expectedConfidence: computed.confidence,
              }))
            }
            className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
          >
            Reprendre le calcul actuel (
            {scaleLabel(IMPACT_SCALE, computed.impact)},{" "}
            {scaleLabel(CONFIDENCE_SCALE, computed.confidence)})
          </button>
        )}
      </div>
      </>
      )}
      <div className="flex items-center justify-end gap-2">
        {error && (
          <span className="mr-auto text-sm text-rose-600">{error}</span>
        )}
        <button type="button" onClick={onDone} className={GHOST}>
          Annuler
        </button>
        <button
          type="button"
          disabled={pending || !draft.label.trim()}
          onClick={() =>
            start(async () => {
              const result = await saveNeedAction(draft).catch(() => fail);
              if (result.ok) onDone();
              else setError(result.error);
            })
          }
          className={PRIMARY}
        >
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}

function NeedsSection({
  dataset,
  catalog,
  focus,
}: {
  dataset: GoldenDataset;
  catalog: Catalog;
  focus: NeedFocus;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const countFor = (key: string) =>
    dataset.feedbacks.filter((f) => f.requests.includes(key));

  const remove = (need: GoldenNeed) => {
    const used = countFor(need.key).length;
    if (
      !window.confirm(
        `Supprimer « ${need.label} » ?${used ? ` Il sera retiré de ${used} feedback${used > 1 ? "s" : ""}.` : ""}`,
      )
    )
      return;
    start(async () => {
      const result = await deleteNeedAction(need.key).catch(() => fail);
      setError(result.ok ? null : result.error);
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-5 py-2 dark:border-zinc-800">
        {focus === "rice" ? (
          <p className="text-xs text-zinc-500">
            L&apos;impact, la confiance et l&apos;effort attendus sont la
            référence, gardés tels quels : un changement des règles de calcul
            ne les modifie pas, l&apos;évaluation en voit donc l&apos;effet. «
            calcul » montre ce que donnent les règles actuelles avec les
            signaux attendus. L&apos;effort a son propre onglet ; les besoins
            se créent dans Regroupement.
          </p>
        ) : focus === "effort" ? (
          <p className="text-xs text-zinc-500">
            La taille attendue de chaque besoin (XS à XL) : la référence de
            l&apos;estimation de l&apos;effort. Les besoins se créent dans
            Regroupement.
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            Les besoins attendus : chaque demande d&apos;un feedback annoté se
            rattache à l&apos;un d&apos;eux. Leurs valeurs attendues se règlent
            dans les onglets RICE (signaux, impact, confiance) et Effort.
          </p>
        )}
        {focus === "grouping" && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            disabled={editing === "new"}
            className={PRIMARY}
          >
            + Ajouter un besoin
          </button>
        )}
      </div>
      {error && <p className="px-5 py-2 text-sm text-rose-600">{error}</p>}
      {editing === "new" && (
        <NeedForm
          initial={EMPTY_NEED}
          catalog={catalog}
          feedbacks={dataset.feedbacks}
          focus={focus}
          onDone={() => setEditing(null)}
        />
      )}
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {dataset.needs.map((n) => {
          if (editing === n.key)
            return (
              <li key={n.key}>
                <NeedForm
                  initial={n}
                  catalog={catalog}
                  feedbacks={dataset.feedbacks}
                  focus={focus}
                  onDone={() => setEditing(null)}
                />
              </li>
            );
          const asking = countFor(n.key);
          const computed = computedExpected(n, dataset.feedbacks);
          const kind = KIND_META[n.kind];
          return (
            <li key={n.key} className="flex items-center gap-4 px-5 py-3">
              {/* Content wraps inside; the actions stay in a fixed column on the right. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-2">
              <div className="min-w-56 flex-1">
                <div className="font-medium">{n.label}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                  <span
                    className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${kind.className}`}
                  >
                    {kind.label}
                  </span>
                  {n.feature && <span>{n.feature}</span>}
                  <span className="text-zinc-400">
                    · {asking.length} demande{asking.length > 1 ? "s" : ""}
                  </span>
                </div>
              </div>
              {focus === "rice" && (
              <>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {SIGNAL_LABELS.blocking[n.blocking]} ·{" "}
                {SIGNAL_LABELS.frequency[n.frequency].toLowerCase()} ·{" "}
                {SIGNAL_LABELS.breadth[n.breadth].toLowerCase()} ·{" "}
                {SIGNAL_LABELS.clarity[n.clarity].toLowerCase()}
                {n.workaroundCost !== "none" &&
                  ` · ${DETAIL_LABELS.workaroundCost[n.workaroundCost].toLowerCase()}`}
                {n.businessStakes !== "none" &&
                  ` · ${DETAIL_LABELS.businessStakes[n.businessStakes].toLowerCase()}`}
              </div>
              <div className="flex gap-4 text-sm">
                <span>
                  <span className="text-xs text-zinc-500">Impact </span>
                  <strong>{scaleLabel(IMPACT_SCALE, n.expectedImpact)}</strong>
                  {computed.impact !== n.expectedImpact && (
                    <span
                      className="ml-1 text-xs text-amber-600"
                      title="Ce que donnent les règles actuelles avec ces signaux"
                    >
                      calcul : {scaleLabel(IMPACT_SCALE, computed.impact)}
                    </span>
                  )}
                </span>
                <span>
                  <span className="text-xs text-zinc-500">Confiance </span>
                  <strong>
                    {scaleLabel(CONFIDENCE_SCALE, n.expectedConfidence)}
                  </strong>
                  {computed.confidence !== n.expectedConfidence && (
                    <span
                      className="ml-1 text-xs text-amber-600"
                      title="Ce que donnent les règles actuelles avec ces signaux"
                    >
                      calcul :{" "}
                      {scaleLabel(CONFIDENCE_SCALE, computed.confidence)}
                    </span>
                  )}
                </span>
              </div>
              </>
              )}
              {focus === "effort" && (
                <span className="text-sm">
                  <span className="text-xs text-zinc-500">Effort </span>
                  <strong>{n.effortSize}</strong>
                </span>
              )}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(n.key)}
                  aria-label={`Modifier « ${n.label} »`}
                  title="Modifier"
                  className={ICON_BUTTON}
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  disabled={pending || focus !== "grouping"}
                  onClick={() => remove(n)}
                  aria-label={`Supprimer « ${n.label} »`}
                  title={focus === "grouping" ? "Supprimer" : "Les besoins se suppriment dans Regroupement"}
                  className={ICON_DANGER}
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- Feedbacks ---------- */

type FeedbackDraft = Omit<GoldenFeedback, "id" | "position"> & { id?: string };
const EMPTY_FEEDBACK: FeedbackDraft = {
  source: "email",
  authorName: "",
  authorEmail: "",
  subject: "",
  body: "",
  rating: null,
  bug: null,
  requests: [],
  usage: false,
  opinion: false,
  churn: false,
};

function FeedbackForm({
  initial,
  dataset,
  catalog,
  onDone,
}: {
  initial: FeedbackDraft;
  dataset: GoldenDataset;
  catalog: Catalog;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set =
    <K extends keyof FeedbackDraft>(key: K) =>
    (value: FeedbackDraft[K]) =>
      setDraft((d) => ({ ...d, [key]: value }));
  const moduleFeatures =
    catalog.find((m) => m.name === draft.bug?.module)?.features ?? [];
  const toggle = (key: string) =>
    set("requests")(
      draft.requests.includes(key)
        ? draft.requests.filter((k) => k !== key)
        : [...draft.requests, key],
    );

  return (
    <div className="flex flex-col gap-3 bg-zinc-50 px-5 py-4 dark:bg-zinc-900/50">
      <div className="flex flex-wrap gap-2">
        <Select
          label="Canal"
          value={draft.source}
          options={
            Object.fromEntries(
              GOLDEN_SOURCES.map((s) => [s, SOURCE_META[s].label]),
            ) as Record<(typeof GOLDEN_SOURCES)[number], string>
          }
          onChange={set("source")}
        />
        <input
          value={draft.authorName}
          onChange={(e) => set("authorName")(e.target.value)}
          placeholder="Auteur"
          aria-label="Auteur"
          className={`${FIELD} w-44`}
        />
        {draft.source === "trustpilot" ? (
          <select
            aria-label="Note"
            value={draft.rating ?? ""}
            onChange={(e) =>
              set("rating")(e.target.value ? Number(e.target.value) : null)
            }
            className={FIELD}
          >
            <option value="">Sans note</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {"★".repeat(n)}
              </option>
            ))}
          </select>
        ) : (
          <input
            value={draft.authorEmail ?? ""}
            onChange={(e) => set("authorEmail")(e.target.value)}
            placeholder="email@entreprise.fr"
            aria-label="Email"
            className={`${FIELD} w-56`}
          />
        )}
        <input
          value={draft.subject ?? ""}
          onChange={(e) => set("subject")(e.target.value)}
          placeholder={
            draft.source === "trustpilot" ? "Titre de l'avis" : "Sujet"
          }
          aria-label="Sujet"
          className={`${FIELD} min-w-48 flex-1`}
        />
      </div>
      <textarea
        value={draft.body}
        onChange={(e) => set("body")(e.target.value)}
        rows={4}
        placeholder="Le message du client, tel qu'il l'a écrit"
        aria-label="Message"
        className={FIELD}
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={Boolean(draft.bug)}
            onChange={(e) =>
              set("bug")(
                e.target.checked
                  ? {
                      module: catalog[0]?.name ?? "",
                      feature: null,
                      blocking: false,
                    }
                  : null,
              )
            }
            className="h-4 w-4"
          />
          Signale un bug
        </label>
        {draft.bug && (
          <>
            <select
              aria-label="Module du bug"
              value={draft.bug.module}
              onChange={(e) =>
                set("bug")({
                  ...draft.bug!,
                  module: e.target.value,
                  feature: null,
                })
              }
              className={FIELD}
            >
              {catalog.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Fonctionnalité du bug"
              value={draft.bug.feature ?? ""}
              onChange={(e) =>
                set("bug")({ ...draft.bug!, feature: e.target.value || null })
              }
              className={FIELD}
            >
              <option value="">Fonctionnalité non précisée</option>
              {moduleFeatures.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={draft.bug.blocking}
                onChange={(e) =>
                  set("bug")({ ...draft.bug!, blocking: e.target.checked })
                }
                className="h-4 w-4"
              />
              Bloquant
            </label>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {(
          [
            ["usage", "Question d'usage"],
            ["opinion", "Avis sur le produit"],
            ["churn", "Risque de churn"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={draft[key]}
              onChange={(e) => set(key)(e.target.checked)}
              className="h-4 w-4"
            />
            {label}
          </label>
        ))}
      </div>

      <div>
        <div className="mb-1.5 text-sm font-medium">Demande(s) exprimée(s)</div>
        <div className="flex flex-wrap gap-1.5">
          {dataset.needs.map((n) => {
            const on = draft.requests.includes(n.key);
            return (
              <button
                key={n.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(n.key)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${on ? "border-sky-600 bg-sky-600 text-white" : "border-zinc-300 text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-400"}`}
              >
                {n.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        {error && (
          <span className="mr-auto text-sm text-rose-600">{error}</span>
        )}
        <button type="button" onClick={onDone} className={GHOST}>
          Annuler
        </button>
        <button
          type="button"
          disabled={pending || !draft.body.trim()}
          onClick={() =>
            start(async () => {
              const result = await saveFeedbackAction({
                ...draft,
                authorEmail: draft.authorEmail || null,
                subject: draft.subject || null,
              }).catch(() => fail);
              if (result.ok) onDone();
              else setError(result.error);
            })
          }
          className={PRIMARY}
        >
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}

type Filter = "all" | "bug" | "request" | "usage" | "opinion" | "churn" | "none";
const hasNature = (f: GoldenFeedback) =>
  Boolean(f.bug) || f.requests.length > 0 || f.usage || f.opinion;
const FILTERS: {
  key: Filter;
  label: string;
  test: (f: GoldenFeedback) => boolean;
}[] = [
  { key: "all", label: "Tous", test: () => true },
  { key: "bug", label: "Bugs", test: (f) => Boolean(f.bug) },
  { key: "request", label: "Demandes", test: (f) => f.requests.length > 0 },
  { key: "usage", label: "Questions d'usage", test: (f) => f.usage },
  { key: "opinion", label: "Avis", test: (f) => f.opinion },
  { key: "churn", label: "Risque de churn", test: (f) => f.churn },
  { key: "none", label: "Aucune nature", test: (f) => !hasNature(f) },
];

function FeedbacksSection({
  dataset,
  catalog,
  initialFilter = "all",
}: {
  dataset: GoldenDataset;
  catalog: Catalog;
  initialFilter?: Filter;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const labelOf = new Map(dataset.needs.map((n) => [n.key, n.label]));
  const query = search.trim().toLowerCase();
  const shown = dataset.feedbacks
    .filter(FILTERS.find((f) => f.key === filter)!.test)
    .filter(
      (f) =>
        !query ||
        `${f.id} ${f.authorName} ${f.subject ?? ""} ${f.body}`
          .toLowerCase()
          .includes(query),
    );

  const remove = (f: GoldenFeedback) => {
    if (!window.confirm(`Supprimer le feedback ${f.id} ?`)) return;
    start(async () => {
      const result = await deleteFeedbackAction(f.id).catch(() => fail);
      setError(result.ok ? null : result.error);
    });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-5 py-2 dark:border-zinc-800">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${filter === f.key ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}
          >
            {f.label}{" "}
            <span className="opacity-60">
              {dataset.feedbacks.filter(f.test).length}
            </span>
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher…"
          aria-label="Rechercher"
          className={`${FIELD} ml-auto w-44 py-1`}
        />
        <button
          type="button"
          onClick={() => setEditing("new")}
          disabled={editing === "new"}
          className={PRIMARY}
        >
          + Ajouter un feedback
        </button>
      </div>
      {error && <p className="px-5 py-2 text-sm text-rose-600">{error}</p>}
      {editing === "new" && (
        <FeedbackForm
          initial={EMPTY_FEEDBACK}
          dataset={dataset}
          catalog={catalog}
          onDone={() => setEditing(null)}
        />
      )}
      <ul className="max-h-[40rem] divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
        {shown.map((f) =>
          editing === f.id ? (
            <li key={f.id}>
              <FeedbackForm
                initial={{ ...f, authorEmail: f.authorEmail ?? "" }}
                dataset={dataset}
                catalog={catalog}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li key={f.id} className="flex gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-semibold ${SOURCE_META[f.source].badge}`}
                  >
                    {SOURCE_META[f.source].label}
                  </span>
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {f.authorName || "Anonyme"}
                  </span>
                  {f.rating !== null && (
                    <span className="text-amber-500">
                      {"★".repeat(f.rating)}
                    </span>
                  )}
                  <span className="text-zinc-400">{f.id}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                  {f.subject && (
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {f.subject} ·{" "}
                    </span>
                  )}
                  {f.body}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {f.bug && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium ${f.bug.blocking ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" : "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"}`}
                    >
                      Bug{f.bug.blocking ? " bloquant" : ""} · {f.bug.module}
                      {f.bug.feature ? ` › ${f.bug.feature}` : ""}
                    </span>
                  )}
                  {f.requests.map((k) => (
                    <span
                      key={k}
                      className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                    >
                      Demande · {labelOf.get(k) ?? k}
                    </span>
                  ))}
                  {f.usage && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 font-medium text-violet-800 dark:bg-violet-950 dark:text-violet-300">
                      Question d&apos;usage
                    </span>
                  )}
                  {f.opinion && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Avis
                    </span>
                  )}
                  {f.churn && (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 font-medium text-white">
                      Risque de churn
                    </span>
                  )}
                  {!hasNature(f) && (
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-500 dark:bg-zinc-800">
                      Aucune nature
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-start gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(f.id)}
                  aria-label={`Modifier le feedback ${f.id}`}
                  title="Modifier"
                  className={ICON_BUTTON}
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(f)}
                  aria-label={`Supprimer le feedback ${f.id}`}
                  title="Supprimer"
                  className={ICON_DANGER}
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ),
        )}
        {shown.length === 0 && (
          <li className="px-5 py-8 text-center text-sm text-zinc-500">
            Aucun feedback.
          </li>
        )}
      </ul>
    </div>
  );
}

/* ---------- Page ---------- */

export type GoldenLayer = "triage" | "grouping" | "rice" | "effort";
type NeedFocus = Exclude<GoldenLayer, "triage">;
const NEEDS_TITLE: Partial<Record<GoldenLayer, string>> = {
  rice: "Valeurs attendues des besoins",
  effort: "Effort attendu des besoins",
};

/**
 * The same reference for three agent functions. "triage": the feedbacks and
 * what the triage must say of each (natures, bug, module). "grouping": the
 * expected needs and the requests attached to each. "rice": the expected
 * signals, impact and confidence of each need. "effort": its expected size.
 */
export default function GoldenEditor({
  dataset,
  catalog,
  layer,
}: {
  dataset: GoldenDataset;
  catalog: Catalog;
  layer: GoldenLayer;
}) {
  const [chosen, setTab] = useState<"needs" | "feedbacks">("needs");
  const tab = layer === "triage" ? "feedbacks" : layer === "grouping" ? chosen : "needs";
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pill = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-white font-semibold shadow-sm dark:bg-zinc-700" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`;

  const reset = () => {
    if (
      !window.confirm(
        "Revenir au jeu de démo ? Tout ce qui a été ajouté ou modifié à la main sera perdu.",
      )
    )
      return;
    start(async () => {
      const result = await resetGoldenAction().catch(() => fail);
      setError(result.ok ? null : result.error);
    });
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-5 py-3 dark:border-zinc-800">
        {layer === "triage" ? (
          <p className="text-sm font-semibold">
            Feedbacks annotés · {dataset.feedbacks.length}
          </p>
        ) : layer !== "grouping" ? (
          <p className="text-sm font-semibold">
            {NEEDS_TITLE[layer]} · {dataset.needs.length}
          </p>
        ) : (
          <div
            role="tablist"
            className="inline-flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "needs"}
              onClick={() => setTab("needs")}
              className={pill(tab === "needs")}
            >
              Besoins · {dataset.needs.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "feedbacks"}
              onClick={() => setTab("feedbacks")}
              className={pill(tab === "feedbacks")}
            >
              Feedbacks annotés · {dataset.feedbacks.length}
            </button>
          </div>
        )}
        {error && <span className="text-sm text-rose-600">{error}</span>}
        <button
          type="button"
          disabled={pending}
          onClick={reset}
          className={`${DANGER} ml-auto`}
        >
          {pending ? "…" : "Revenir au jeu de démo"}
        </button>
      </div>
      {tab === "needs" ? (
        <NeedsSection dataset={dataset} catalog={catalog} focus={layer === "triage" ? "grouping" : layer} />
      ) : (
        <FeedbacksSection
          dataset={dataset}
          catalog={catalog}
          initialFilter={layer === "grouping" ? "request" : "all"}
        />
      )}
    </section>
  );
}
