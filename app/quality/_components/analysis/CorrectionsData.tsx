import { connection } from "next/server";
import { Suspense } from "react";
import CorrectionsView, { type CorrectionsFocus } from "./CorrectionsView";
import { analyzeCorrections, correctionsTimeline } from "../../_lib/analysis/corrections-analysis";
import { demoJournal } from "../../_lib/analysis/corrections-demo";
import { listCorrectionJournal, listGroupingJournal } from "../../_lib/analysis/corrections-store";

/** Qualité → Regroupement or RICE → Corrections: the PO's decisions on that function. */
export default function CorrectionsData({
  focus,
  searchParams,
}: {
  focus: CorrectionsFocus;
  searchParams: Promise<{ demo?: string }>;
}) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" aria-busy="true" />}>
      <Data focus={focus} searchParams={searchParams} />
    </Suspense>
  );
}

async function Data({ focus, searchParams }: { focus: CorrectionsFocus; searchParams: Promise<{ demo?: string }> }) {
  await connection();
  const now = requestTime();
  // Provisional: ?demo=1 shows made-up data, to see the screen with months of use.
  const demo = (await searchParams).demo === "1";
  const all = demo
    ? demoJournal(now)
    : { journal: await listCorrectionJournal(), groupings: await listGroupingJournal() };
  // The effort has its own tab: out of RICE, alone in Effort.
  const journal = all.journal.filter((e) => (focus === "effort") === (e.field === "effort"));
  const groupings = all.groupings;
  return (
    <CorrectionsView
      focus={focus}
      demo={demo}
      analysis={analyzeCorrections(journal, groupings)}
      timeline={correctionsTimeline(journal, now)}
      journal={journal.slice(0, 60)}
      groupings={groupings.slice(0, 60)}
    />
  );
}

/** Read once per request (after connection()). */
function requestTime(): number {
  return Date.now();
}
