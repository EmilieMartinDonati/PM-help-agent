/**
 * Loads the 71 demo feedbacks (Trustpilot reviews, Gorgias tickets, emails)
 * into Supabase, through the same adapters as the real webhooks and Gmail.
 * Dates are spread over the last 50 days so frequencies and trends make sense.
 *
 *   npm run seed:feedbacks                 # raw: the app triages them (Issues tab, every minute)
 *   npm run seed:feedbacks -- --triaged    # already triaged with the expected answers: straight to the analysis
 *   npm run seed:feedbacks -- --reset      # first delete the seeded feedbacks, all evolutions and analysis runs
 *   npm run seed:feedbacks -- --dry-run    # show what would be inserted
 *
 * Ids are stable ("seed-tp-01"…): running it again inserts nothing twice.
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.
 */
import { createClient } from "@supabase/supabase-js";
import { mockModules } from "../app/configuration/_lib/mock-modules";
import { fromEmail, fromGorgiasWebhook, fromTrustpilotWebhook } from "../app/issues/_lib/adapters";
import { simulatedEmails, simulatedReviews, simulatedTickets, type ExpectedTriage } from "../app/issues/_lib/simulated-data";
import { buildGorgiasPayload, buildSimulatedEmail, buildTrustpilotPayload } from "../app/issues/_lib/simulator";
import { decideTriage } from "../app/issues/_lib/triage-rules";
import type { NewFeedback } from "../app/issues/_lib/types";
import type { Database, Json } from "../lib/supabase/database.types";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const reset = args.has("--reset");
const triaged = args.has("--triaged");

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

/** Same id → same date (1 to 50 days ago), so reruns are stable. */
function receivedAt(id: string): Date {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const daysAgo = 1 + (hash % 50);
  const minutes = hash % (10 * 60);
  return new Date(now - daysAgo * DAY + minutes * 60_000);
}

const items: { feedback: NewFeedback; expected: ExpectedTriage }[] = [
  ...simulatedReviews.map((r, i) => ({
    feedback: fromTrustpilotWebhook(buildTrustpilotPayload(i, receivedAt(r.id), { id: `seed-${r.id}` }))[0],
    expected: r.expected,
  })),
  ...simulatedTickets.map((t, i) => ({
    feedback: fromGorgiasWebhook(buildGorgiasPayload(i, receivedAt(t.id), { id: `seed-${t.id}` }))[0],
    expected: t.expected,
  })),
  ...simulatedEmails.map((e, i) => ({
    feedback: fromEmail(buildSimulatedEmail(i, receivedAt(e.id), { messageId: `seed-${e.id}@demo.local` }))!,
    expected: e.expected,
  })),
];

function triageColumns(feedback: NewFeedback, expected: ExpectedTriage) {
  const target = expected.bug ? mockModules.find((m) => m.name === expected.bug!.module) : undefined;
  const feature = target?.features.find((f) => f.name === expected.bug!.feature);
  const decision = decideTriage(
    {
      feedbackId: feedback.externalId,
      isBug: Boolean(expected.bug),
      bugSummary: expected.bug ? feedback.subject : null,
      moduleId: target?.id ?? null,
      featureId: feature?.id ?? null,
      isBlocking: expected.bug ? expected.bug.blocking : null,
      isFeatureRequest: expected.requests.length > 0,
      isUsageQuestion: Boolean(expected.usage),
      isOpinion: Boolean(expected.opinion),
      churnRisk: Boolean(expected.churn),
      churnSignal: expected.churn ?? null,
    },
    mockModules,
  );
  return {
    // Triaged right after reception: older than a day, so no Slack alert for old bugs.
    triaged_at: new Date(new Date(feedback.receivedAt).getTime() + 2 * 60_000).toISOString(),
    is_bug: decision.isBug,
    is_feature_request: decision.isFeatureRequest,
    is_usage_question: decision.isUsageQuestion,
    is_opinion: decision.isOpinion,
    churn_risk: decision.churnRisk,
    churn_signal: decision.churnSignal,
    bug_summary: decision.bugSummary,
    module_id: decision.moduleId,
    feature_id: decision.featureId,
    is_blocking: decision.isBlocking,
    is_critical: decision.isCritical,
    bug_status: decision.isBug ? ("new" as const) : null,
  };
}

const rows = items.map(({ feedback, expected }) => ({
  source: feedback.source,
  external_id: feedback.externalId,
  author_name: feedback.authorName,
  author_email: feedback.authorEmail,
  subject: feedback.subject,
  body: feedback.body,
  rating: feedback.rating,
  received_at: feedback.receivedAt,
  source_url: feedback.sourceUrl,
  raw: { seed: true } as Json,
  ...(triaged ? triageColumns(feedback, expected) : {}),
}));

const count = (source: string) => rows.filter((r) => r.source === source).length;
const requests = items.filter((i) => i.expected.requests.length > 0).length;
const bugs = items.filter((i) => i.expected.bug).length;
console.log(
  `${rows.length} feedbacks : ${count("trustpilot")} avis Trustpilot, ${count("gorgias")} tickets Gorgias, ${count("email")} emails · ${bugs} bugs, ${requests} demandes attendues${triaged ? " · déjà triés" : ""}`,
);

if (dryRun) {
  console.log(rows.slice(0, 3).map((r) => `  ${r.source} ${r.external_id} ${r.received_at.slice(0, 10)} ${r.subject}`).join("\n"), "\n  …");
  process.exit(0);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !secretKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY doivent être renseignées dans .env.local.");
  process.exit(1);
}
const supabase = createClient<Database>(url, secretKey, { auth: { persistSession: false } });

if (reset) {
  const seeded = await supabase.from("feedbacks").delete().like("external_id", "seed-%").select("id");
  if (seeded.error) throw seeded.error;
  // Topics (and their evolutions) are built from feedbacks: start the analysis from scratch.
  const evolutions = await supabase.from("topics").delete().not("id", "is", null).select("id");
  if (evolutions.error) throw evolutions.error;
  const runs = await supabase.from("analysis_runs").delete().not("id", "is", null).select("id");
  if (runs.error) throw runs.error;
  console.log(`Remis à zéro : ${seeded.data.length} feedbacks de seed, ${evolutions.data.length} sujets, ${runs.data.length} analyses supprimés.`);
}

const { data, error } = await supabase
  .from("feedbacks")
  .upsert(rows, { onConflict: "source,external_id", ignoreDuplicates: true })
  .select("id");
if (error) {
  console.error("Échec de l'insertion :", error.message);
  process.exit(1);
}
console.log(`${data.length} nouveaux feedbacks insérés (${rows.length - data.length} déjà présents).`);
console.log(
  triaged
    ? "Ouvrez l'onglet Évolutions et cliquez sur « Lancer l'analyse »."
    : "Ouvrez l'onglet Issues : le tri passe chaque minute (60 feedbacks par passage). Puis Évolutions → « Lancer l'analyse ».",
);
