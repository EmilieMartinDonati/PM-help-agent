"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deleteStoryAction, saveStoryAction, setStoryStatusAction, writeStoriesAction } from "../actions";
import type { StoryStatus, UserStory, WritingJob } from "../_lib/types";

interface AcceptedEvolution {
  id: string;
  title: string;
  where: string;
  requests: number;
}

const BUTTON = "rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40";
const PRIMARY = `${BUTTON} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900`;
const GHOST = `${BUTTON} text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100`;
const fail = { ok: false as const, error: "Impossible de joindre le serveur." };

type ListStatus = StoryStatus | "none" | "writing";
const STATUS_META: Record<ListStatus, { label: string; dot: string }> = {
  draft: { label: "Brouillon", dot: "bg-violet-500" },
  validated: { label: "Validée", dot: "bg-emerald-500" },
  synced: { label: "Synchronisée Jira", dot: "bg-sky-500" },
  writing: { label: "Rédaction…", dot: "animate-pulse bg-zinc-400" },
  none: { label: "À rédiger", dot: "bg-zinc-300 dark:bg-zinc-600" },
};
const FILTERS: { key: "all" | StoryStatus; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "draft", label: "Brouillons" },
  { key: "validated", label: "Validées" },
  { key: "synced", label: "Jira" },
];

/** One status per evolution: a draft anywhere makes it a draft. */
function listStatus(stories: UserStory[], writing: boolean): ListStatus {
  if (writing) return "writing";
  if (stories.length === 0) return "none";
  if (stories.some((s) => s.status === "draft")) return "draft";
  return stories.every((s) => s.status === "synced") ? "synced" : "validated";
}

function StoryCard({ story, title }: { story: UserStory; title: string }) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(story.body);
  const [personaName, setPersonaName] = useState(story.personaName);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const result = await saveStoryAction(story.id, { body, personaName }).catch(() => fail);
      if (result.ok) setEditing(false);
      setError(result.ok ? null : result.error);
    });

  const changeStatus = (status: "draft" | "validated") =>
    start(async () => {
      const result = await setStoryStatusAction(story.id, status).catch(() => fail);
      setError(result.ok ? null : result.error);
    });

  const remove = () => {
    if (!window.confirm("Supprimer cette story ?")) return;
    start(async () => {
      const result = await deleteStoryAction(story.id).catch(() => fail);
      setError(result.ok ? null : result.error);
    });
  };

  return (
    <li className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {editing ? (
          <input value={personaName} onChange={(e) => setPersonaName(e.target.value)} aria-label="Persona" className="rounded-md border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        ) : (
          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300">{story.personaName}</span>
        )}
        <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
          <span className={`h-2 w-2 rounded-full ${STATUS_META[story.status].dot}`} aria-hidden="true" />
          {STATUS_META[story.status].label}
        </span>
        {story.hypothesis && <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-300">À creuser</span>}
        <span className="ml-auto flex gap-1">
          {editing ? (
            <>
              <button type="button" onClick={() => { setEditing(false); setBody(story.body); setPersonaName(story.personaName); }} className={GHOST}>
                Annuler
              </button>
              <button type="button" disabled={pending || !body.trim()} onClick={save} className={PRIMARY}>
                {pending ? "Enregistrement…" : "Enregistrer"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(`${title}\n\n${story.body}`).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className={GHOST}
              >
                {copied ? "Copié ✓" : "Copier"}
              </button>
              <button type="button" onClick={() => setEditing(true)} className={GHOST}>
                Modifier
              </button>
              {story.status === "draft" ? (
                <button type="button" disabled={pending} onClick={() => changeStatus("validated")} className={`${BUTTON} bg-emerald-600 text-white hover:bg-emerald-700`}>
                  Valider
                </button>
              ) : story.status === "validated" ? (
                <button type="button" disabled={pending} onClick={() => changeStatus("draft")} className={GHOST}>
                  Repasser en brouillon
                </button>
              ) : null}
              <button type="button" disabled={pending} onClick={remove} className={GHOST}>
                Supprimer
              </button>
            </>
          )}
        </span>
      </div>
      {editing ? (
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(24, body.split("\n").length + 2)} aria-label="User story" className="w-full rounded-lg border border-zinc-300 bg-white p-3 font-sans text-[15px] leading-relaxed outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900" />
      ) : (
        <p onDoubleClick={() => setEditing(true)} className="whitespace-pre-wrap text-[15px] leading-relaxed">
          <StoryText body={story.body} />
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </li>
  );
}

export default function StoriesWorkspace({ evolutions, jobs, stories }: { evolutions: AcceptedEvolution[]; jobs: WritingJob[]; stories: UserStory[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(evolutions[0]?.id ?? null);
  const [filter, setFilter] = useState<"all" | StoryStatus>("all");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const jobOf = (id: string) => jobs.find((j) => j.evolutionId === id);
  const storiesOf = (id: string) => stories.filter((s) => s.evolutionId === id);
  const writing = (id: string) => ["pending", "running"].includes(jobOf(id)?.status ?? "");
  const shown = evolutions.filter((e) => filter === "all" || listStatus(storiesOf(e.id), writing(e.id)) === filter);
  const selected = evolutions.find((e) => e.id === selectedId) ?? shown[0] ?? evolutions[0] ?? null;

  // While the agent writes in the background, refresh to show the stories.
  const working = jobs.some((j) => j.status === "pending" || j.status === "running");
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [working, router]);

  if (evolutions.length === 0) {
    return (
      <div className="flex flex-1 items-start justify-center bg-zinc-50 p-10 dark:bg-black">
        <div className="max-w-md rounded-xl border-2 border-dashed border-zinc-300 p-10 text-center dark:border-zinc-700">
          <p className="text-lg font-semibold">Aucune évolution acceptée</p>
          <p className="mt-1 text-sm text-zinc-500">Acceptez une évolution : l&apos;agent rédige ses user stories.</p>
          <Link href="/evolutions" className="mt-4 inline-block rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            Aller aux évolutions
          </Link>
        </div>
      </div>
    );
  }

  const write = (id: string, confirm: boolean) => {
    if (confirm && !window.confirm("Réécrire remplace les stories actuelles, modifications comprises. Continuer ?")) return;
    start(async () => {
      const result = await writeStoriesAction(id).catch(() => fail);
      setError(result.ok ? null : result.error);
    });
  };

  const current = selected ? storiesOf(selected.id) : [];
  const job = selected ? jobOf(selected.id) : undefined;

  return (
    <div className="grid flex-1 grid-cols-1 bg-zinc-50 dark:bg-black lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto lg:border-r">
        <div className="flex flex-wrap gap-1 p-3">
          {FILTERS.map((f) => {
            const count = f.key === "all" ? evolutions.length : evolutions.filter((e) => listStatus(storiesOf(e.id), writing(e.id)) === f.key).length;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  filter === f.key ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100" : "text-zinc-600 hover:bg-white/60 dark:text-zinc-400 dark:hover:bg-zinc-900/60"
                }`}
              >
                {f.key !== "all" && <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[f.key].dot}`} aria-hidden="true" />}
                {f.label}
                <span className="text-zinc-400">{count}</span>
              </button>
            );
          })}
        </div>
        <ul className="flex flex-col gap-2 px-3 pb-4">
          {shown.map((e) => {
            const list = storiesOf(e.id);
            const status = STATUS_META[listStatus(list, writing(e.id))];
            const active = selected?.id === e.id;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(e.id)}
                  aria-current={active ? "true" : undefined}
                  className={`w-full rounded-xl border bg-white p-4 text-left transition-colors dark:bg-zinc-950 ${
                    active ? "border-zinc-400 shadow-sm dark:border-zinc-500" : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />
                      <span className="truncate">{e.title}</span>
                    </span>
                    <span className="shrink-0 text-sm text-zinc-500">{e.requests}</span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    {status.label}
                    {list[0] && ` · ${list[0].personaName}`}
                    {e.where && <><br />{e.where}</>}
                  </p>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="px-1 py-6 text-center text-sm text-zinc-500">Aucune story dans ce statut.</li>}
        </ul>
      </aside>

      {selected && (
        <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-6">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              {selected.where && <p className="text-sm text-zinc-500">{selected.where}</p>}
              <h1 className="text-2xl font-semibold">{selected.title}</h1>
            </div>
            {current.length > 0 && !writing(selected.id) && (
              <button type="button" disabled={pending} onClick={() => write(selected.id, current.some((s) => s.poEdited))} className={GHOST}>
                Réécrire
              </button>
            )}
          </header>

          {writing(selected.id) ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <p className="text-sm text-zinc-500">L&apos;agent rédige à partir des {selected.requests} demandes…</p>
              <div className="h-48 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
            </div>
          ) : current.length > 0 ? (
            <ol className="flex flex-col gap-4">
              {current.map((s) => (
                <StoryCard key={`${s.id}-${s.body.length}`} story={s} title={selected.title} />
              ))}
            </ol>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
              {job?.status === "failed" && <p className="mb-3 text-sm text-red-600">{job.error}</p>}
              <button type="button" disabled={pending} onClick={() => write(selected.id, false)} className={PRIMARY}>
                Rédiger la user story
              </button>
            </div>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </main>
      )}
    </div>
  );
}

/** The headings of the team's format, at the start of a line ("Questions ouvertes :", "Hors périmètre :"…). */
const HEADING = /^(-\s)?(Contexte|À cet effet|Périmètre|Inclus|Hors périmètre|Critères d'acceptation|Exigences non fonctionnelles|Mesure du succès|Complexité|Questions ouvertes|À creuser avec les clients|Autres besoins repérés dans les demandes, à traiter à part)\s?:/;

/** The story as written, headings in bold. Display only: the stored text (edited, copied) stays plain. */
function StoryText({ body }: { body: string }) {
  return body.split("\n").map((line, i) => {
    const match = HEADING.exec(line);
    return (
      <span key={i}>
        {i > 0 && "\n"}
        {match ? (
          <>
            {match[1] ?? ""}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{match[0].slice(match[1]?.length ?? 0)}</strong>
            {line.slice(match[0].length)}
          </>
        ) : (
          line
        )}
      </span>
    );
  });
}
