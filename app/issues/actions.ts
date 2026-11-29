"use server";

import { revalidatePath } from "next/cache";
import { syncGmail, type EmailSyncResult } from "./_lib/gmail";
import { sendTestAlert } from "./_lib/bug-alerts";
import { ingestGorgias, ingestTrustpilot } from "./_lib/ingest";
import { buildGorgiasPayload, buildTrustpilotPayload } from "./_lib/simulator";
import { countFeedbacks, listFeedbackPage, type FeedbackPage } from "./_lib/store";
import { FEEDBACK_CATEGORIES, type FeedbackCategory } from "./_lib/types";
import { triagePending, type TriageStats } from "./_lib/triage";

/*
 * TODO once sign-in exists: check the user in these Server Functions.
 */

export interface InboxRefreshResult {
  email: EmailSyncResult;
  triage: TriageStats;
}

/**
 * Called every minute by the Issues page: fetches new emails, then triages
 * everything not triaged yet (emails, and webhooks whose triage failed).
 */
export async function refreshInbox(forceEmailSync = false): Promise<InboxRefreshResult> {
  const email = await syncGmail({ force: forceEmailSync });
  const triage = await triagePending();
  if ((email.status === "ok" && email.inserted > 0) || triage.triaged > 0) revalidatePath("/issues");
  return { email, triage };
}

export type SimulateResult = { ok: true; inserted: number; triage: TriageStats } | { ok: false; error: string };

/**
 * Simulates a Trustpilot review or a Gorgias ticket: builds a payload in the
 * service's webhook format and ingests it through the same code as the
 * real webhook routes, then triages it right away.
 */
export async function simulateFeedback(source: "trustpilot" | "gorgias"): Promise<SimulateResult> {
  try {
    const index = await countFeedbacks(source);
    const result =
      source === "trustpilot"
        ? await ingestTrustpilot(buildTrustpilotPayload(index))
        : await ingestGorgias(buildGorgiasPayload(index));
    const triage = await triagePending();
    revalidatePath("/issues");
    return { ok: true, inserted: result.inserted, triage };
  } catch (error) {
    console.error("[simulate feedback]", error);
    return { ok: false, error: "La simulation a échoué." };
  }
}

/** Posts a sample critical-bug alert to the dev channel. */
export async function sendTestBugAlert(): Promise<{ ok: true } | { ok: false; error: string }> {
  return sendTestAlert();
}

/** Next page of the Issues list (infinite scroll), for all channels or one. */
export async function loadFeedbackPage(category: FeedbackCategory, offset: number, pending = false): Promise<FeedbackPage | null> {
  if (!FEEDBACK_CATEGORIES.includes(category) || !Number.isInteger(offset) || offset < 0 || typeof pending !== "boolean") return null;
  try {
    return await listFeedbackPage({ category, offset, pending });
  } catch (error) {
    console.error("[issues] page load failed", error);
    return null;
  }
}
