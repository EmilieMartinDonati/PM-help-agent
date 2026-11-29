import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "./rice";
import { confidenceFromSignals, impactFromSignals, type Agreement, type Blocking, type Breadth, type Clarity, type Frequency, type RiceSignals } from "./rice-signals";
import type { StrategicFit } from "./types";

/*
 * What the product owner corrects, and how it lives with the next analyses.
 * Pure: the store reads the state, calls these functions, writes the result
 * and logs the events (rice_corrections, for a later fine-tuning).
 *
 * The PO corrects the final values: impact, confidence, effort, alignment
 * with the strategy (and the reach, in the store). Behind the "A/B" button he
 * can instead correct the signals the AI read (impact and confidence then
 * follow, unless corrected directly). The AI keeps proposing: its values are
 * kept apart (aiSignals, aiEffortSize, aiAlignment; its impact and confidence
 * are computed from aiSignals).
 * A PO value stays in force until the AI changes its mind:
 * - the AI still proposes what the PO corrected → nothing changes;
 * - the AI now proposes the PO's value → the correction is cleared;
 * - the AI proposes something else → kept, but flagged "à revoir".
 * The RICE fields are proposed again by each analysis, the alignment each time
 * the strategy changes (applyAlignment).
 */

export const SIGNAL_FIELDS = ["blocking", "frequency", "breadth", "clarity", "agreement"] as const;
export type SignalField = (typeof SIGNAL_FIELDS)[number];
/** Final values the PO sets directly (the default edit mode). */
export const VALUE_FIELDS = ["impact", "confidence"] as const;
export type ValueField = (typeof VALUE_FIELDS)[number];
export type RiceCorrectableField = SignalField | ValueField | "effort";
export const RICE_FIELDS: RiceCorrectableField[] = [...SIGNAL_FIELDS, ...VALUE_FIELDS, "effort"];
export type CorrectableField = RiceCorrectableField | "alignment";
export const CORRECTABLE_FIELDS: CorrectableField[] = [...RICE_FIELDS, "alignment"];
/** The AI's alignment when it has not judged yet (no strategy). */
export const UNJUDGED = "unjudged";

export type EffortSize = "XS" | "S" | "M" | "L" | "XL";
export const EFFORT_SIZES: EffortSize[] = ["XS", "S", "M", "L", "XL"];

export interface PoOverride {
  /** The PO's value (a signal value, or an effort size). */
  value: string;
  /** What the AI proposed when the PO corrected (null = unknown, older data). */
  aiValue: string | null;
}
export type PoOverrides = Partial<Record<CorrectableField, PoOverride>>;

export interface CorrectionState {
  aiSignals: RiceSignals;
  aiEffortSize: EffortSize;
  /** The AI's alignment with the strategy (null = not judged). */
  aiAlignment?: StrategicFit | null;
  /** Distinct companies behind the requests: the AI's confidence depends on it. */
  companies?: number;
  overrides: PoOverrides;
  /** Corrected fields on which the AI has changed its mind since. */
  toReview: CorrectableField[];
}

export type CorrectionAction = "edit" | "revert" | "keep" | "accept_ai" | "auto_cleared";

export interface CorrectionEvent {
  field: CorrectableField;
  action: CorrectionAction;
  /** The AI's value at that moment. */
  aiValue: string;
  previousValue: string;
  newValue: string;
}

const VALUES: Record<CorrectableField, readonly string[]> = {
  blocking: ["blocking", "workaround", "comfort", "unknown"] satisfies Blocking[],
  frequency: ["daily", "weekly", "monthly", "occasional", "unknown"] satisfies Frequency[],
  breadth: ["team", "individual", "unknown"] satisfies Breadth[],
  clarity: ["explicit", "partial", "solution_only"] satisfies Clarity[],
  agreement: ["same", "similar", "mixed"] satisfies Agreement[],
  effort: EFFORT_SIZES,
  impact: IMPACT_SCALE.map((s) => String(s.value)),
  confidence: CONFIDENCE_SCALE.map((s) => String(s.value)),
  alignment: ["aligned", "neutral", "off"] satisfies StrategicFit[],
};

export function isCorrectableField(field: string): field is CorrectableField {
  return (CORRECTABLE_FIELDS as string[]).includes(field);
}

export function isValidValue(field: CorrectableField, value: string): boolean {
  return VALUES[field].includes(value);
}

export function sizeOfEffort(weeks: number): EffortSize {
  return (EFFORT_SCALE.find((s) => s.value === weeks)?.label ?? "M") as EffortSize;
}

function aiValueOf(state: Pick<CorrectionState, "aiSignals" | "aiEffortSize" | "aiAlignment" | "companies">, field: CorrectableField): string {
  if (field === "alignment") return state.aiAlignment ?? UNJUDGED;
  if (field === "impact") return String(impactFromSignals(state.aiSignals));
  if (field === "confidence") return String(confidenceFromSignals(state.aiSignals, state.companies ?? 1));
  return field === "effort" ? state.aiEffortSize : state.aiSignals[field];
}

/** The values in force: the AI's, except the PO's corrections. */
export function inForce(state: CorrectionState): { signals: RiceSignals; effortSize: EffortSize; alignment: StrategicFit | null } {
  const signals = { ...state.aiSignals };
  for (const field of SIGNAL_FIELDS) {
    const o = state.overrides[field];
    if (o && isValidValue(field, o.value)) (signals as Record<SignalField, string>)[field] = o.value;
  }
  const effort = state.overrides.effort;
  return { signals, effortSize: effort && isValidValue("effort", effort.value) ? (effort.value as EffortSize) : state.aiEffortSize, alignment: alignmentInForce(state.overrides, state.aiAlignment ?? null) };
}

/**
 * Impact and confidence in force: the PO's direct value if any, else computed
 * from the signals in force (the AI's, with the PO's signal corrections).
 */
export function riceInForce(state: CorrectionState, companies: number): { signals: RiceSignals; effortSize: EffortSize; alignment: StrategicFit | null; impact: number; confidence: number } {
  const base = inForce(state);
  const direct = (field: ValueField) => {
    const o = state.overrides[field];
    return o && isValidValue(field, o.value) ? Number(o.value) : null;
  };
  return { ...base, impact: direct("impact") ?? impactFromSignals(base.signals), confidence: direct("confidence") ?? confidenceFromSignals(base.signals, companies) };
}

/** The alignment in force: the PO's, else the AI's. Needs no signals (also used on read). */
export function alignmentInForce(overrides: PoOverrides, aiAlignment: StrategicFit | null): StrategicFit | null {
  const o = overrides.alignment;
  return o && isValidValue("alignment", o.value) ? (o.value as StrategicFit) : aiAlignment;
}

function valueInForce(state: CorrectionState, field: CorrectableField): string {
  return state.overrides[field]?.value ?? aiValueOf(state, field);
}

const without = (list: CorrectableField[], field: CorrectableField) => list.filter((f) => f !== field);

type Corrections = Pick<CorrectionState, "overrides" | "toReview">;

function clearOverride<S extends Corrections>(state: S, field: CorrectableField): S {
  const overrides = { ...state.overrides };
  delete overrides[field];
  return { ...state, overrides, toReview: without(state.toReview, field) };
}

/** The AI proposes again a field the PO corrected: the rule at the top of this file. */
function reconcile<S extends Corrections>(state: S, field: CorrectableField, proposed: string, events: CorrectionEvent[]): S {
  const o = state.overrides[field];
  if (!o) return state;
  if (proposed === o.value) {
    // The AI now agrees with the PO: nothing left to correct.
    events.push({ field, action: "auto_cleared", aiValue: proposed, previousValue: o.value, newValue: o.value });
    return clearOverride(state, field);
  }
  // Same opinion as when the PO corrected it: the correction still holds.
  if (o.aiValue !== null && proposed === o.aiValue) return { ...state, toReview: without(state.toReview, field) };
  return state.toReview.includes(field) ? state : { ...state, toReview: [...state.toReview, field] };
}

/** A new analysis: new AI values, and the rule above for each corrected field. */
export function applyAnalysis(state: CorrectionState, ai: { signals: RiceSignals; effortSize: EffortSize; companies?: number }): { state: CorrectionState; events: CorrectionEvent[] } {
  let next: CorrectionState = { ...state, aiSignals: ai.signals, aiEffortSize: ai.effortSize, companies: ai.companies ?? state.companies };
  const events: CorrectionEvent[] = [];
  for (const field of RICE_FIELDS) next = reconcile(next, field, aiValueOf(next, field), events);
  return { state: next, events };
}

/** The AI judged the alignment again (new strategy): same rule for the PO's alignment. */
export function applyAlignment<S extends Corrections>(state: S, fit: StrategicFit | null): { state: S; events: CorrectionEvent[] } {
  const events: CorrectionEvent[] = [];
  return { state: reconcile(state, "alignment", fit ?? UNJUDGED, events), events };
}

/** The PO sets a value; null (or the AI's own value) = back to the AI. */
export function applyPoEdit(state: CorrectionState, field: CorrectableField, value: string | null): { state: CorrectionState; event: CorrectionEvent | null } {
  const ai = aiValueOf(state, field);
  const previous = valueInForce(state, field);
  if (value === null || value === ai) {
    if (!state.overrides[field]) return { state, event: null };
    return { state: clearOverride(state, field), event: { field, action: "revert", aiValue: ai, previousValue: previous, newValue: ai } };
  }
  if (!isValidValue(field, value) || value === previous) return { state, event: null };
  return {
    state: { ...state, overrides: { ...state.overrides, [field]: { value, aiValue: ai } }, toReview: without(state.toReview, field) },
    event: { field, action: "edit", aiValue: ai, previousValue: previous, newValue: value },
  };
}

/** A field flagged "à revoir": keep the PO's value (until the AI changes again), or take the AI's. */
export function resolveReview(state: CorrectionState, field: CorrectableField, choice: "keep" | "accept_ai"): { state: CorrectionState; event: CorrectionEvent | null } {
  const o = state.overrides[field];
  if (!o) return { state: { ...state, toReview: without(state.toReview, field) }, event: null };
  const ai = aiValueOf(state, field);
  if (choice === "accept_ai") {
    return { state: clearOverride(state, field), event: { field, action: "accept_ai", aiValue: ai, previousValue: o.value, newValue: ai } };
  }
  return {
    state: { ...state, overrides: { ...state.overrides, [field]: { value: o.value, aiValue: ai } }, toReview: without(state.toReview, field) },
    event: { field, action: "keep", aiValue: ai, previousValue: o.value, newValue: o.value },
  };
}

/** Stored jsonb → overrides, ignoring anything malformed. */
export function parseOverrides(value: unknown): PoOverrides {
  const result: PoOverrides = {};
  if (!value || typeof value !== "object") return result;
  for (const [field, o] of Object.entries(value as Record<string, unknown>)) {
    const v = o as Partial<PoOverride> | null;
    if (isCorrectableField(field) && v && typeof v.value === "string" && isValidValue(field, v.value)) {
      result[field] = { value: v.value, aiValue: typeof v.aiValue === "string" ? v.aiValue : null };
    }
  }
  return result;
}

export function parseFields(value: unknown): CorrectableField[] {
  return Array.isArray(value) ? value.filter((f): f is CorrectableField => typeof f === "string" && isCorrectableField(f)) : [];
}
