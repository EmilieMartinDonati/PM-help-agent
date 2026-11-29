import "server-only";
import { countPendingRequests } from "@/app/issues/_lib/store";
import { listStories } from "@/app/user-stories/_lib/store";
import { isSlackConfigured, postToSlack } from "@/lib/slack";
import { buildProductDigest, waitingForProduct, type ProductBacklog } from "./product-digest-message";
import { listEvolutions } from "./store";

/*
 * Every evening (vercel.json → /api/cron/product-digest): if more than
 * PRODUCT_DIGEST_THRESHOLD elements (default 10) wait for the product owner,
 * a digest goes to #product (SLACK_PRODUCT_WEBHOOK_URL).
 */

export const DEFAULT_THRESHOLD = 10;

export function digestThreshold(): number {
  const value = Number(process.env.PRODUCT_DIGEST_THRESHOLD);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_THRESHOLD;
}

export async function productBacklog(): Promise<ProductBacklog> {
  const [evolutions, stories, pending] = await Promise.all([listEvolutions(), listStories(), countPendingRequests()]);
  const toReview = evolutions.filter((e) => e.status === "to_review");
  return {
    evolutionsToReview: toReview.length,
    riceToReview: evolutions.filter((e) => e.poToReview.length > 0 && e.status !== "rejected" && e.status !== "shipped").length,
    storiesToValidate: stories.filter((s) => s.status === "draft").length,
    pendingRequests: pending.count,
  };
}

export type DigestResult =
  | { status: "sent"; total: number; backlog: ProductBacklog }
  | { status: "below_threshold"; total: number; threshold: number }
  | { status: "not_configured" }
  | { status: "failed"; error: string };

/** force: send even below the threshold (test from the terminal). */
export async function sendProductDigest({ force = false } = {}): Promise<DigestResult> {
  if (!isSlackConfigured("product")) return { status: "not_configured" };
  const backlog = await productBacklog();
  const total = waitingForProduct(backlog);
  const threshold = digestThreshold();
  if (!force && total <= threshold) return { status: "below_threshold", total, threshold };
  const result = await postToSlack(buildProductDigest(backlog, { threshold, appUrl: process.env.APP_URL ?? null, test: force && total <= threshold }), "product");
  if (!result.ok) {
    console.error("[product digest]", result.error);
    return { status: "failed", error: result.error };
  }
  return { status: "sent", total, backlog };
}
