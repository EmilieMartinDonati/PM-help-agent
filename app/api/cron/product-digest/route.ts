import { sendProductDigest } from "@/app/evolutions/_lib/product-digest";

/**
 * Called by Vercel Cron (vercel.json), every evening. Vercel sends
 * "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set on the project.
 * In development, without a secret: ?force=1 sends even below the threshold.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret ? request.headers.get("authorization") === `Bearer ${secret}` : process.env.NODE_ENV !== "production";
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });

  const force = process.env.NODE_ENV !== "production" && new URL(request.url).searchParams.get("force") === "1";
  const result = await sendProductDigest({ force });
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
