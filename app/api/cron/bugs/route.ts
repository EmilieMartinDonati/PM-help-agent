import { triagePending } from "@/app/issues/_lib/triage";

/**
 * Called every minute by Supabase (pg_cron, migration 20261129070000):
 * triages what is new, groups the bugs that arrived at least 5 minutes ago
 * and sends one #dev alert per critical bug topic. Same auth as the other
 * crons: "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret ? request.headers.get("authorization") === `Bearer ${secret}` : process.env.NODE_ENV !== "production";
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });

  const stats = await triagePending();
  return Response.json(
    { triaged: stats.triaged, bugTopics: stats.bugTopics ?? null, alerts: stats.alerts, error: stats.error ?? null },
    { status: stats.error ? 500 : 200 },
  );
}
