"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  EFFORT_SIZES,
  GOLDEN_SOURCES,
  needKey,
} from "@/app/quality/_lib/golden/golden";
import {
  deleteFeedback,
  deleteNeed,
  getGoldenDataset,
  resetGoldenDataset,
  saveFeedback,
  saveNeed,
} from "@/app/quality/_lib/golden/golden-store";

/* Editing the golden dataset (Qualité → Tri, Regroupement, RICE → Jeu de références). TODO once sign-in exists: product owner only. */

type Result = { ok: true } | { ok: false; error: string };

function done(): Result {
  revalidatePath("/quality", "layout");
  return { ok: true };
}

function failed(error: unknown): Result {
  console.error("[golden]", error);
  return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
}

const needInput = z.object({
  key: z.string().max(60).optional(),
  label: z.string().trim().min(1, "Le libellé est obligatoire.").max(120),
  kind: z.enum(["new_feature", "improvement", "already_exists"]),
  feature: z.string().trim().max(120).nullable(),
  blocking: z.enum(["blocking", "workaround", "comfort", "unknown"]),
  frequency: z.enum(["daily", "weekly", "monthly", "occasional", "unknown"]),
  breadth: z.enum(["team", "individual", "unknown"]),
  workaroundCost: z
    .enum(["none", "minutes", "hours_weekly", "external_or_errors"])
    .default("none"),
  businessStakes: z
    .enum(["none", "long_wait", "churn_risk", "deal_blocked"])
    .default("none"),
  clarity: z.enum(["explicit", "partial", "solution_only"]),
  effortSize: z.enum(EFFORT_SIZES as [string, ...string[]]),
  expectedImpact: z.number().refine((v) => [0.25, 0.5, 1, 2, 3].includes(v)),
  expectedConfidence: z.number().refine((v) => [0.5, 0.8, 1].includes(v)),
});

/** Creates a need (no key) or updates one (its key). */
export async function saveNeedAction(input: unknown): Promise<Result> {
  const parsed = needInput.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Valeurs invalides.",
    };
  try {
    const { needs } = await getGoldenDataset();
    const v = parsed.data;
    const existing = v.key ? needs.find((n) => n.key === v.key) : undefined;
    if (v.key && !existing) return { ok: false, error: "Besoin introuvable." };
    let key = existing?.key ?? needKey(v.label);
    for (let i = 2; !existing && needs.some((n) => n.key === key); i++)
      key = `${needKey(v.label)}-${i}`;
    await saveNeed({
      key,
      label: v.label,
      kind: v.kind,
      feature: v.feature || null,
      blocking: v.blocking,
      frequency: v.frequency,
      breadth: v.breadth,
      workaroundCost: v.workaroundCost,
      businessStakes: v.businessStakes,
      clarity: v.clarity,
      effortSize: v.effortSize as (typeof EFFORT_SIZES)[number],
      expectedImpact: v.expectedImpact,
      expectedConfidence: v.expectedConfidence,
      position:
        existing?.position ??
        needs.reduce((max, n) => Math.max(max, n.position + 1), 0),
    });
    return done();
  } catch (error) {
    return failed(error);
  }
}

export async function deleteNeedAction(key: string): Promise<Result> {
  if (!/^[a-z0-9-]{1,60}$/.test(key))
    return { ok: false, error: "Besoin inconnu." };
  try {
    await deleteNeed(key);
    return done();
  } catch (error) {
    return failed(error);
  }
}

const feedbackInput = z.object({
  id: z.string().max(60).optional(),
  source: z.enum(GOLDEN_SOURCES as [string, ...string[]]),
  authorName: z.string().trim().max(120),
  authorEmail: z.union([z.email(), z.literal("")]).nullable(),
  subject: z.string().trim().max(300).nullable(),
  body: z.string().trim().min(1, "Le message est obligatoire.").max(5000),
  rating: z.number().int().min(1).max(5).nullable(),
  bug: z
    .object({
      module: z.string().trim().min(1, "Choisissez le module du bug."),
      feature: z.string().trim().nullable(),
      blocking: z.boolean(),
    })
    .nullable(),
  requests: z.array(z.string().max(60)).max(20),
  usage: z.boolean().default(false),
  opinion: z.boolean().default(false),
  churn: z.boolean().default(false),
});

const PREFIX = { trustpilot: "tp", gorgias: "gg", email: "em" } as const;

/** Creates a feedback (no id) or updates one (its id). */
export async function saveFeedbackAction(input: unknown): Promise<Result> {
  const parsed = feedbackInput.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Valeurs invalides.",
    };
  try {
    const { needs, feedbacks } = await getGoldenDataset();
    const v = parsed.data;
    const existing = v.id ? feedbacks.find((f) => f.id === v.id) : undefined;
    if (v.id && !existing) return { ok: false, error: "Feedback introuvable." };
    const source = v.source as keyof typeof PREFIX;
    let id = existing?.id;
    if (!id) {
      // Next free number for this channel: tp-25, gg-25…
      const numbers = feedbacks
        .map((f) => f.id.match(new RegExp(`^${PREFIX[source]}-(\\d+)$`))?.[1])
        .filter(Boolean)
        .map(Number);
      id = `${PREFIX[source]}-${String(Math.max(0, ...numbers) + 1).padStart(2, "0")}`;
    }
    const known = new Set(needs.map((n) => n.key));
    await saveFeedback({
      id,
      source,
      authorName: v.authorName,
      authorEmail: source === "trustpilot" ? null : v.authorEmail || null,
      subject: v.subject || null,
      body: v.body,
      rating: source === "trustpilot" ? v.rating : null,
      bug: v.bug
        ? {
            module: v.bug.module,
            feature: v.bug.feature || null,
            blocking: v.bug.blocking,
          }
        : null,
      requests: [...new Set(v.requests.filter((k) => known.has(k)))],
      usage: v.usage,
      opinion: v.opinion,
      churn: v.churn,
      position:
        existing?.position ??
        feedbacks.reduce((max, f) => Math.max(max, f.position + 1), 0),
    });
    return done();
  } catch (error) {
    return failed(error);
  }
}

export async function deleteFeedbackAction(id: string): Promise<Result> {
  if (!id || id.length > 60) return { ok: false, error: "Feedback inconnu." };
  try {
    await deleteFeedback(id);
    return done();
  } catch (error) {
    return failed(error);
  }
}

export async function resetGoldenAction(): Promise<Result> {
  try {
    await resetGoldenDataset();
    return done();
  } catch (error) {
    return failed(error);
  }
}
