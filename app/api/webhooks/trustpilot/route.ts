import { ingestTrustpilot, InvalidPayloadError } from "@/app/issues/_lib/ingest";
import { triagePending } from "@/app/issues/_lib/triage";
import { isWebhookAuthorized } from "@/app/issues/_lib/webhook-auth";
import { after } from "next/server";

/** Receives Trustpilot review webhooks. */
export async function POST(request: Request) {
  if (!isWebhookAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }

  try {
    const result = await ingestTrustpilot(payload);
    // Answer the service right away; triage (LLM) and alerts run afterwards.
    if (result.inserted > 0) after(() => triagePending());
    return Response.json(result);
  } catch (error) {
    if (error instanceof InvalidPayloadError) {
      return Response.json({ error: "invalid payload", details: error.message }, { status: 400 });
    }
    console.error("[webhook trustpilot]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
