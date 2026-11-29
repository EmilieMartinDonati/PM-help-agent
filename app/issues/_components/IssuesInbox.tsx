"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DevOnly } from "@/app/components/dev-mode";
import { loadFeedbackPage, refreshInbox, sendTestBugAlert, simulateFeedback } from "../actions";
import type { FeedbackCounts, FeedbackPage } from "../_lib/store";
import type { EmailSyncResult } from "../_lib/gmail";
import { CATEGORY_LABELS, FEEDBACK_CATEGORIES, inCategory, type Feedback, type FeedbackCategory, type FeedbackSource } from "../_lib/types";
import FeedbackCard from "./FeedbackCard";
import { formatTime, SOURCE_META } from "./source-meta";
import PageTitle from "@/app/components/PageTitle";
import EmptyState from "@/app/components/EmptyState";

/** How often the page fetches new emails and refreshes the list. */
const POLL_INTERVAL_MS = 60_000;

/** One list per tab; the Demandes tab has two (waiting for an analysis, or all). */
export type ListKey = "requests:pending" | "requests:all" | Exclude<FeedbackCategory, "requests">;
interface LoadedPages {
  items: Feedback[];
  /** Offset of the next page on the server. */
  offset: number;
  hasMore: boolean;
}

/** Fresh items from the server win over older copies; newest first. */
function mergeFeedbacks(fresh: Feedback[], loaded: Feedback[]): Feedback[] {
  const byId = new Map(loaded.map((f) => [f.id, f]));
  fresh.forEach((f) => byId.set(f.id, f));
  return [...byId.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
}

interface IssuesInboxProps {
  /** First 20 feedbacks of each list (refreshed every minute). */
  firstPages: Record<ListKey, FeedbackPage>;
  /** Counters over all feedbacks. */
  counts: FeedbackCounts;
  /** Module and feature names by id. */
  catalog: Record<string, string>;
  slackConfigured: boolean;
  llmConfigured: boolean;
  criticalThreshold: number;
  persistent: boolean;
  gmailConfigured: boolean;
  feedbackAddress: string;
}

type SyncState =
  | { kind: "idle" }
  | { kind: "syncing"; lastSyncedAt?: string }
  | { kind: "ok"; lastSyncedAt: string; inserted?: number }
  | { kind: "error"; message: string; lastSyncedAt?: string };

export default function IssuesInbox({
  firstPages,
  counts,
  catalog,
  slackConfigured,
  llmConfigured,
  criticalThreshold,
  persistent,
  gmailConfigured,
  feedbackAddress,
}: IssuesInboxProps) {
  const router = useRouter();
  const [category, setCategory] = useState<FeedbackCategory>("requests");
  // Demandes: by default, only those not yet grouped into an evolution.
  const [pendingOnly, setPendingOnly] = useState(true);
  const pending = category === "requests" && pendingOnly;
  const [pages, setPages] = useState<Partial<Record<ListKey, LoadedPages>>>({});
  const key: ListKey = category === "requests" ? (pendingOnly ? "requests:pending" : "requests:all") : category;
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [sync, setSync] = useState<SyncState>({ kind: "idle" });
  const [simulating, setSimulating] = useState<FeedbackSource | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testAlert, setTestAlert] = useState<{ kind: "idle" | "sending" | "sent" } | { kind: "error"; message: string }>({ kind: "idle" });
  const [isRefreshing, startRefresh] = useTransition();
  const inFlight = useRef(false);

  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);

  const runSync = useCallback(
    async (force: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSync((prev) => ({ kind: "syncing", lastSyncedAt: "lastSyncedAt" in prev ? prev.lastSyncedAt : undefined }));
      let result: EmailSyncResult;
      try {
        result = (await refreshInbox(force)).email;
      } catch {
        result = { status: "error", message: "Impossible de joindre le serveur." };
      } finally {
        inFlight.current = false;
      }
      setSync((prev) => {
        switch (result.status) {
          case "ok":
            return { kind: "ok", lastSyncedAt: result.lastSyncedAt, inserted: result.inserted };
          case "skipped":
            return { kind: "ok", lastSyncedAt: result.lastSyncedAt };
          case "error":
            return { kind: "error", message: result.message, lastSyncedAt: "lastSyncedAt" in prev ? prev.lastSyncedAt : undefined };
          default:
            // Gmail not configured: the run still triaged pending webhooks.
            return { kind: "idle" };
        }
      });
      // Also picks up Trustpilot and Gorgias webhooks received in the meantime.
      refresh();
    },
    [refresh],
  );

  // Listen: every minute while the tab is visible (emails + triage of anything pending).
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void runSync(false);
    };
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, POLL_INTERVAL_MS);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [runSync]);

  async function sendTest() {
    setTestAlert({ kind: "sending" });
    const result = await sendTestBugAlert().catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
    setTestAlert(result.ok ? { kind: "sent" } : { kind: "error", message: result.error });
  }

  async function simulate(source: "trustpilot" | "gorgias") {
    setSimulating(source);
    setNotice(null);
    const result = await simulateFeedback(source).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));
    setSimulating(null);
    setNotice(result.ok ? null : result.error);
    refresh();
  }

  const triage = {
    bugs: counts.bugs,
    critical: counts.critical,
    alerted: counts.alerted,
    grouped: counts.grouped,
    pending: counts.pendingTriage,
  };

  const loaded = pages[key];
  const first = firstPages[key];
  const visible = useMemo(
    // A feedback triaged or analyzed since it was loaded leaves the lists it no longer belongs to.
    () => mergeFeedbacks(first.items, loaded?.items ?? []).filter((f) => inCategory(f, category, pending)),
    [first, loaded, category, pending],
  );
  // The server gives the first page of each list; the next ones load on scroll.
  const nextOffset = loaded?.offset ?? first.items.length;
  const hasMore = loaded?.hasMore ?? first.hasMore;

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoadingMore(true);
    const page = await loadFeedbackPage(category, nextOffset, pending).catch(() => null);
    loadingRef.current = false;
    setLoadingMore(false);
    if (!page) {
      setNotice("Impossible de charger la suite. Faites défiler pour réessayer.");
      return;
    }
    setPages((current) => ({
      ...current,
      [key]: { items: [...(current[key]?.items ?? []), ...page.items], offset: nextOffset + page.items.length, hasMore: page.hasMore },
    }));
  }, [category, key, pending, nextOffset, hasMore]);

  // Infinite scroll: load the next 20 when the bottom of the list comes into view.
  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void loadMoreRef.current(), { rootMargin: "400px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [key, hasMore]);

  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 px-6 pb-10 dark:bg-black">
      <div className="sticky top-14 z-10 -mx-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-6 py-3 backdrop-blur dark:border-zinc-800 dark:bg-black/90">
        <PageTitle icon="feedbacks" tone="sky">
          Boîte de réception
        </PageTitle>
        <DevOnly>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => simulate("trustpilot")}
            disabled={simulating !== null}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {simulating === "trustpilot" ? "Envoi…" : "Simuler un avis Trustpilot"}
          </button>
          <button
            type="button"
            onClick={() => simulate("gorgias")}
            disabled={simulating !== null}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {simulating === "gorgias" ? "Envoi…" : "Simuler un ticket Gorgias"}
          </button>
          <button
            type="button"
            onClick={() => void runSync(true)}
            disabled={!gmailConfigured || sync.kind === "syncing"}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {sync.kind === "syncing" ? "Synchronisation…" : "Synchroniser les emails"}
          </button>
        </div>
        </DevOnly>
      </div>

      {!persistent && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Mode démo : Supabase n&apos;est pas configuré, les feedbacks sont gardés en mémoire et disparaissent au redémarrage du serveur.
        </p>
      )}
      {notice && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {notice}
        </p>
      )}

      <section aria-label="Canaux" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ChannelCard source="email" count={counts.bySource.email}>
          <span className="break-all">{feedbackAddress}</span>
          <br />
          {!gmailConfigured ? (
            <span className="text-amber-700 dark:text-amber-400">Non configuré (voir README)</span>
          ) : sync.kind === "error" ? (
            <span className="text-red-600">{sync.message}</span>
          ) : sync.kind === "syncing" ? (
            <span>Synchronisation en cours…</span>
          ) : sync.kind === "ok" ? (
            <span>
              Dernière synchro à {formatTime(sync.lastSyncedAt)}
              {sync.inserted ? ` · ${sync.inserted} nouveau${sync.inserted > 1 ? "x" : ""}` : ""}
            </span>
          ) : (
            <span>Synchronisation toutes les minutes</span>
          )}
        </ChannelCard>
        <ChannelCard source="trustpilot" count={counts.bySource.trustpilot}>
          Webhook <code className="text-xs">/api/webhooks/trustpilot</code>
        </ChannelCard>
        <ChannelCard source="gorgias" count={counts.bySource.gorgias}>
          Webhook <code className="text-xs">/api/webhooks/gorgias</code>
        </ChannelCard>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mb-1 flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              Alertes #dev
            </span>
            <span className="text-sm text-zinc-500">{triage.alerted}</span>
          </div>
          <p className="text-xs text-zinc-500">
            {triage.critical} bug{triage.critical > 1 ? "s" : ""} critique{triage.critical > 1 ? "s" : ""} sur {triage.bugs} ·{" "}
            {triage.grouped} regroupé{triage.grouped > 1 ? "s" : ""}
            <br />
            Critique = bloquant ou criticité ≥ {criticalThreshold} · tri {llmConfigured ? "par LLM" : "par règles (pas de clé LLM)"}
            {triage.pending > 0 && ` · ${triage.pending} en attente`}
          </p>
          {slackConfigured ? (
            <DevOnly>
            <button
              type="button"
              onClick={sendTest}
              disabled={testAlert.kind === "sending"}
              className="mt-2 text-xs font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40 dark:text-zinc-300"
            >
              {testAlert.kind === "sending"
                ? "Envoi…"
                : testAlert.kind === "sent"
                  ? "Alerte de test envoyée ✓"
                  : "Envoyer une alerte de test"}
            </button>
            </DevOnly>
          ) : (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Slack non configuré (SLACK_DEV_WEBHOOK_URL)</p>
          )}
          {testAlert.kind === "error" && <p className="mt-1 text-xs text-red-600">{testAlert.message}</p>}
        </div>
      </section>

      <div role="tablist" aria-label="Type de feedback" className="flex flex-wrap items-center gap-1">
        {FEEDBACK_CATEGORIES.map((value) => {
          const count = {
            requests: counts.requests,
            bugs: counts.nonCriticalBugs,
            critical: counts.critical,
            usage: counts.usage,
            opinions: counts.opinions,
            other: counts.other,
          }[value];
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={category === value}
              onClick={() => setCategory(value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                category === value
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {value === "critical" && <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />}
              {CATEGORY_LABELS[value]} <span className="opacity-60">{count}</span>
            </button>
          );
        })}
        {isRefreshing && <span className="ml-2 text-xs text-zinc-500">Actualisation…</span>}
        {category === "requests" && (
          <div role="radiogroup" aria-label="Demandes affichées" className="ml-auto flex items-center gap-3 text-xs">
            {([
              [true, `En attente d'analyse · ${counts.pendingRequests}`, "Demandes pas encore regroupées en évolutions"],
              [false, "Toutes", "Toutes les demandes reçues"],
            ] as const).map(([value, text, hint]) => (
              <button
                key={text}
                type="button"
                role="radio"
                aria-checked={pendingOnly === value}
                title={hint}
                onClick={() => setPendingOnly(value)}
                className={`underline-offset-4 transition-colors ${pendingOnly === value ? "font-medium text-zinc-900 underline dark:text-zinc-100" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
              >
                {text}
              </button>
            ))}
          </div>
        )}
      </div>

      {visible.length === 0 && !hasMore && counts.total > 0 ? (
        pending ? (
          <EmptyState
            icon="feedbacks"
            title="Aucune demande en attente"
            description="Elles sont toutes regroupées en évolutions."
            action={{ label: "Voir toutes les demandes", onClick: () => setPendingOnly(false) }}
          />
        ) : (
          <EmptyState icon="feedbacks" title={EMPTY[category].title} description={EMPTY[category].description} />
        )
      ) : visible.length === 0 && !hasMore ? (
        <EmptyState
          icon="feedbacks"
          title="Aucun feedback pour l'instant"
          description={
            <>
              Envoyez un email à <strong className="font-medium text-zinc-700 dark:text-zinc-300">{feedbackAddress}</strong>, ou simulez un avis Trustpilot ou un ticket Gorgias.
            </>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((feedback) => (
            <li key={feedback.id}>
              <FeedbackCard feedback={feedback} catalog={catalog} />
            </li>
          ))}
        </ul>
      )}

      {/* Seen → the next 20 load. */}
      <div ref={sentinelRef} aria-hidden="true" className="h-1" />
      {loadingMore && <p className="text-center text-sm text-zinc-500">Chargement…</p>}
      {!hasMore && visible.length > 0 && (
        <p className="text-center text-xs text-zinc-400">
          {visible.length} feedback{visible.length > 1 ? "s" : ""} · c&apos;est tout
        </p>
      )}
    </div>
  );
}

function ChannelCard({ source, count, children }: { source: FeedbackSource; count: number; children: React.ReactNode }) {
  const meta = SOURCE_META[source];
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
          {meta.label}
        </span>
        <span className="text-sm text-zinc-500">{count}</span>
      </div>
      <p className="text-xs text-zinc-500">{children}</p>
    </div>
  );
}

const EMPTY: Record<FeedbackCategory, { title: string; description?: string }> = {
  requests: { title: "Aucune demande pour l'instant", description: "Les demandes de fonctionnalités des clients apparaîtront ici." },
  bugs: { title: "Aucun bug signalé" },
  critical: { title: "Aucun bug critique", description: "Rien n'a été envoyé dans #dev." },
  usage: { title: "Aucune question d'utilisation" },
  opinions: { title: "Aucun avis sur le produit" },
  other: { title: "Rien d'autre", description: "Chaque feedback a au moins une nature." },
};
