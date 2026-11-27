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

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; activeClass?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-zinc-300 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-900">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
            value === option.value
              ? (option.activeClass ?? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100")
              : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function Toolbar(props: ToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
      <Segmented
        label="Statut"
        value={props.segment}
        onChange={props.onSegment}
        options={[
          { value: "to_review", label: `À étudier · ${props.counts.to_review}`, activeClass: "bg-sky-600 text-white shadow-sm" },
          { value: "accepted", label: `Acceptées · ${props.counts.accepted}`, activeClass: "bg-emerald-600 text-white shadow-sm" },
          { value: "archived", label: `Archivées · ${props.counts.archived}`, activeClass: "bg-pink-600 text-white shadow-sm" },
        ]}
      />
      <div className="mx-1 hidden h-6 w-px bg-zinc-200 md:block dark:bg-zinc-800" aria-hidden="true" />
      <span className="text-sm text-zinc-500">Trier par</span>
      <Segmented
        label="Trier par"
        value={props.sort}
        onChange={props.onSort}
        options={[
          { value: "priority", label: "Priorité (RICE)" },
          { value: "requests", label: "Nombre de demandes" },
          { value: "recent", label: "Récence" },
        ]}
      />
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
      <div className="ml-auto">
        <Segmented
          label="Affichage"
          value={props.view}
          onChange={props.onView}
          options={[
            { value: "matrix", label: "Matrice" },
            { value: "list", label: "Liste" },
          ]}
        />
      </div>
    </div>
  );
}
