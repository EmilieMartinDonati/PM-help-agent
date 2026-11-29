import { connection } from "next/server";
import { Suspense } from "react";
import { getModules } from "@/app/configuration/_lib/repository";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import PageTitle from "@/app/components/PageTitle";
import StoriesWorkspace from "./_components/StoriesWorkspace";
import { listJobs, listStories } from "./_lib/store";

export default function UserStoriesPage() {
  return (
    <Suspense fallback={<div className="m-6 h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <UserStoriesData />
    </Suspense>
  );
}

async function UserStoriesData() {
  await connection();
  const [evolutions, jobs, stories, { modules }] = await Promise.all([listEvolutions(), listJobs(), listStories(), getModules()]);
  const names = Object.fromEntries(modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, f.name] as const)]));
  const accepted = evolutions
    .filter((e) => e.status === "accepted")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((e) => ({ id: e.id, title: e.title, where: [e.moduleId && names[e.moduleId], e.featureId && names[e.featureId]].filter(Boolean).join(" › "), requests: e.stats.requests }));
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-zinc-200 bg-white px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950">
        <PageTitle icon="stories" tone="rose">
          User stories
        </PageTitle>
      </div>
      <StoriesWorkspace evolutions={accepted} jobs={jobs} stories={stories} />
    </div>
  );
}
