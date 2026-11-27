import "server-only";

/*
 * Posts to Slack through an Incoming Webhook (works on the free plan):
 * api.slack.com/apps → Create New App → Incoming Webhooks → Add New Webhook
 * → pick the channel. The URL is a secret: keep it in SLACK_DEV_WEBHOOK_URL.
 */

export interface SlackMessage {
  /** Fallback text, used in notifications. */
  text: string;
  blocks?: unknown[];
}

export function isSlackConfigured(): boolean {
  return Boolean(process.env.SLACK_DEV_WEBHOOK_URL);
}

export async function postToSlack(message: SlackMessage): Promise<{ ok: true } | { ok: false; error: string }> {
  const url = process.env.SLACK_DEV_WEBHOOK_URL;
  if (!url) return { ok: false, error: "SLACK_DEV_WEBHOOK_URL is not set" };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(10_000),
    });
    // Slack answers "ok" in plain text on success, an error code otherwise.
    if (!response.ok) return { ok: false, error: `${response.status} ${await response.text()}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
