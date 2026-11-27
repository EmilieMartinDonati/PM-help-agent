import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Webhooks are public URLs: when FEEDBACK_WEBHOOK_SECRET is set, require it in
 * the `x-webhook-secret` header or the `secret` query parameter (Trustpilot
 * and Gorgias let you choose the URL; Gorgias also lets you add headers).
 */
export function isWebhookAuthorized(request: Request): boolean {
  const secret = process.env.FEEDBACK_WEBHOOK_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";

  const provided = request.headers.get("x-webhook-secret") ?? new URL(request.url).searchParams.get("secret") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
