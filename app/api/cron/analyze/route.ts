import { runEvolutionAnalysis } from "@/app/evolutions/_lib/analysis";

/**
 * Called by Vercel Cron (vercel.json), twice a day. Vercel sends
 * "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set on the project.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret ? request.headers.get("authorization") === `Bearer ${secret}` : process.env.NODE_ENV !== "production";
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });

  const result = await runEvolutionAnalysis("cron");
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
