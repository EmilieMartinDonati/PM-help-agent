import { runEvolutionAnalysis } from "@/app/evolutions/_lib/analysis";
import { triagePending } from "@/app/issues/_lib/triage";
import { groupAllNatures } from "@/app/topics/_lib/grouping";

/**
 * Called by Vercel Cron (vercel.json), twice a day: triages what is left,
 * groups usage questions and opinions (and bugs) into topics, then analyzes
 * the feature requests into evolutions. Vercel sends
 * "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set on the project.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret ? request.headers.get("authorization") === `Bearer ${secret}` : process.env.NODE_ENV !== "production";
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });

  // Grouping works on triaged feedbacks: triage first, in case no page was open.
  await triagePending();
  await groupAllNatures();
  const result = await runEvolutionAnalysis("cron");
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
