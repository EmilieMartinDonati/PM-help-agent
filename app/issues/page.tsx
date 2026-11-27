import { connection } from "next/server";
import { Suspense } from "react";
import { getModules } from "@/app/configuration/_lib/repository";
import { isLlmConfigured } from "@/lib/llm";
import { isSlackConfigured } from "@/lib/slack";
import IssuesInbox from "./_components/IssuesInbox";
import { getFeedbackAddress, isGmailConfigured } from "./_lib/gmail";
import { getFeedbackCounts, isFeedbackStorePersistent, listFeedbackPage } from "./_lib/store";
import { getTriageSettings } from "@/app/agent/_lib/store";

export default function IssuesPage() {
  return (
    <Suspense fallback={<IssuesSkeleton />}>
      <IssuesData />
    </Suspense>
  );
}

async function IssuesData() {
  // Read the feedbacks on every request.
  await connection();
  const [firstPage, counts, { modules }, triageSettings] = await Promise.all([listFeedbackPage({}), getFeedbackCounts(), getModules(), getTriageSettings()]);
  // Names only, to label bugs with their module and feature.
  const catalog = Object.fromEntries(
    modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, f.name] as const)]),
  );
  return (
    <IssuesInbox
      firstPage={firstPage}
      counts={counts}
      catalog={catalog}
      slackConfigured={isSlackConfigured()}
      llmConfigured={isLlmConfigured()}
      criticalThreshold={triageSettings.criticalThreshold}
      persistent={isFeedbackStorePersistent()}
      gmailConfigured={isGmailConfigured()}
      feedbackAddress={getFeedbackAddress()}
    />
  );
}

function IssuesSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 bg-zinc-50 p-6 dark:bg-black" aria-busy="true" aria-label="Chargement des feedbacks">
      <div className="h-8 w-48 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      ))}
    </div>
  );
}
