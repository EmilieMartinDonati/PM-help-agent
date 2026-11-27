import "server-only";
import { ZodError } from "zod";
import { fromGorgiasWebhook, fromTrustpilotWebhook } from "./adapters";
import { insertFeedbacks } from "./store";
import type { IngestResult } from "./types";

export class InvalidPayloadError extends Error {}

function parse<T>(adapter: (payload: unknown) => T, payload: unknown): T {
  try {
    return adapter(payload);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new InvalidPayloadError(error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
    }
    throw error;
  }
}

/** Same path for the real webhook and the simulator. */
export async function ingestTrustpilot(payload: unknown): Promise<IngestResult> {
  return insertFeedbacks(parse(fromTrustpilotWebhook, payload));
}

export async function ingestGorgias(payload: unknown): Promise<IngestResult> {
  return insertFeedbacks(parse(fromGorgiasWebhook, payload));
}
