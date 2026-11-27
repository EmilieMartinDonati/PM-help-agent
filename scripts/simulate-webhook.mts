/**
 * Sends a fake Trustpilot review or Gorgias ticket to the app's webhooks over
 * HTTP, exactly like the real services would.
 *
 *   npm run simulate -- trustpilot        # one review
 *   npm run simulate -- gorgias 5         # five tickets
 *   APP_URL=https://my-app.vercel.app npm run simulate -- trustpilot
 *
 * Reads FEEDBACK_WEBHOOK_SECRET from the environment if set.
 */
import { buildGorgiasPayload, buildTrustpilotPayload } from "../app/issues/_lib/simulator";

const [source, countArg = "1"] = process.argv.slice(2);
if (source !== "trustpilot" && source !== "gorgias") {
  console.error("Usage: npm run simulate -- <trustpilot|gorgias> [count]");
  process.exit(1);
}

const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.FEEDBACK_WEBHOOK_SECRET;
const count = Math.max(1, Number(countArg) || 1);
const offset = Math.floor(Math.random() * 100);

for (let i = 0; i < count; i++) {
  const payload = source === "trustpilot" ? buildTrustpilotPayload(offset + i) : buildGorgiasPayload(offset + i);
  const response = await fetch(`${baseUrl}/api/webhooks/${source}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret ? { "x-webhook-secret": secret } : {}) },
    body: JSON.stringify(payload),
  });
  console.log(`${source} #${i + 1}: HTTP ${response.status}`, await response.text());
}
