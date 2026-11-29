import { connection } from "next/server";
import { Suspense } from "react";
import { getModules } from "@/app/configuration/_lib/repository";
import { countPendingRequests } from "@/app/issues/_lib/store";
import { nextCronRun } from "@/lib/cron-schedule";
import { isLlmConfigured } from "@/lib/llm";
import TopicsWorkspace from "./_components/TopicsWorkspace";
import { countWaiting, listTopics } from "./_lib/store";

export default function TopicsPage() {
  return (
    <Suspense fallback={<TopicsSkeleton />}>
      <TopicsData />
    </Suspense>
  );
}

async function TopicsData() {
  await connection();
  const now = requestTime();
  const [usage, opinion, bug, request, waiting, pendingRequests, { modules }] = await Promise.all([
    listTopics("usage", now),
    listTopics("opinion", now),
    listTopics("bug", now),
    listTopics("request", now),
    countWaiting(),
    countPendingRequests(),
    getModules(),
  ]);
  const names = Object.fromEntries(modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, f.name] as const)]));
  return (
    <TopicsWorkspace
      topics={{ usage, opinion, bug, request }}
      waiting={{ ...waiting, request: pendingRequests.count }}
      names={names}
      modules={modules.map((m) => ({ id: m.id, name: m.name }))}
      now={now}
      nextRunAt={nextCronRun()}
      llmConfigured={isLlmConfigured()}
    />
  );
}

/** Read once per request (after connection()). */
function requestTime(): number {
  return Date.now();
}

function TopicsSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 p-6 dark:bg-black" aria-busy="true" aria-label="Chargement des sujets">
      <div className="h-16 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-10 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-80 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
