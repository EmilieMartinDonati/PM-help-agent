"use client";

export type Segment = "to_review" | "accepted" | "archived";
export type SortKey = "priority" | "requests" | "recent";
export type ViewMode = "list" | "matrix";

interface ToolbarProps {
  segment: Segment;
  counts: Record<Segment, number>;
  onSegment: (segment: Segment) => void;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  moduleId: string;
  modules: { id: string; name: string }[];
  onModule: (moduleId: string) => void;
  view: ViewMode;
  onView: (view: ViewMode) => void;
}

type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  /** Shown after the label, dimmed (same look as the Feedbacks filters). */
  count?: number;
  /** Small colored dot before the label, e.g. "bg-red-500" for critical bugs. */
  dot?: string;
  /** Background and text when active, instead of the default dark pill. */
  activeClass?: string;
};

/**
 * Pill filters, same style as the categories of the Feedbacks inbox (IssuesInbox).
 * "compact" (sort options): tighter and less rounded, to tell them apart from the filters.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  variant = "pill",
}: {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (v: T) => void;
  variant?: "pill" | "compact";
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex flex-wrap items-center ${variant === "compact" ? "gap-0.5" : "gap-1"}`}>
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center gap-1.5 ${variant === "compact" ? "rounded-md" : "rounded-full"} px-3 py-1 text-sm font-medium transition-colors ${
              active
                ? (option.activeClass ?? (variant === "compact" ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"))
                : `text-zinc-600 dark:text-zinc-400 ${variant === "compact" ? "hover:bg-zinc-100 dark:hover:bg-zinc-900" : "hover:bg-zinc-200 dark:hover:bg-zinc-800"}`
            }`}
          >
            {option.dot && <span className={`h-1.5 w-1.5 rounded-full ${option.dot}`} aria-hidden="true" />}
            {option.label}
            {option.count !== undefined && <span className="opacity-60">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Two-choice switch, same look as the sub-tabs of Qualité (Jeu de références / Évaluations). */
export function ViewSwitch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-white font-semibold shadow-sm dark:bg-zinc-700" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const SEPARATOR = <div className="hidden h-6 w-px bg-zinc-200 md:block dark:bg-zinc-800" aria-hidden="true" />;

export default function Toolbar(props: ToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
      {/* Statuses | sort | module, spread out, then the view switch kept apart on the right. */}
      <div className="flex flex-1 flex-wrap items-center justify-between gap-4">
        <Segmented
          label="Statut"
          value={props.segment}
          onChange={props.onSegment}
          options={[
            { value: "to_review", label: "À étudier", count: props.counts.to_review, activeClass: "bg-sky-600 text-white" },
            { value: "accepted", label: "Acceptées", count: props.counts.accepted, activeClass: "bg-emerald-600 text-white" },
            { value: "archived", label: "Archivées", count: props.counts.archived, activeClass: "bg-pink-600 text-white" },
          ]}
        />
        {SEPARATOR}
        <div className="flex items-center gap-3">
          <span className="text-sm text-zinc-500 underline">Trier par</span>
          <Segmented
            variant="compact"
            label="Trier par"
            value={props.sort}
            onChange={props.onSort}
            options={[
              { value: "priority", label: "Priorité (RICE)" },
              { value: "requests", label: "Nombre de demandes" },
              { value: "recent", label: "+ Récent" },
            ]}
          />
        </div>
        {SEPARATOR}
        <select
          aria-label="Filtrer par module"
          value={props.moduleId}
          onChange={(e) => props.onModule(e.target.value)}
          className="h-9 rounded-lg border border-zinc-300 bg-white px-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">Tous les modules</option>
          {props.modules.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <ViewSwitch
        label="Affichage"
        value={props.view}
        onChange={props.onView}
        options={[
          { value: "matrix", label: "Matrice" },
          { value: "list", label: "Liste" },
        ]}
      />
    </div>
  );
}
