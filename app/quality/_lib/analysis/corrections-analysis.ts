import {
  CONFIDENCE_SCALE,
  EFFORT_SCALE,
  IMPACT_SCALE,
} from "@/app/evolutions/_lib/rice";
import { SIGNAL_LABELS } from "@/app/evolutions/_lib/rice-signals";

/*
 * Qualité → Regroupement / RICE → Corrections: reads the journal of the PO's decisions
 * (rice_corrections, grouping_corrections) to show where the agent is wrong,
 * and in which direction. Pure, for the tests.
 */

export type JournalField =
  | "blocking"
  | "frequency"
  | "breadth"
  | "clarity"
  | "agreement"
  | "impact"
  | "confidence"
  | "effort"
  | "reach"
  | "alignment";
export type JournalAction =
  "edit" | "revert" | "keep" | "accept_ai" | "auto_cleared";

export interface JournalEntry {
  evolutionId: string;
  /** null: the evolution no longer exists. */
  evolutionTitle: string | null;
  field: JournalField;
  action: JournalAction;
  aiValue: string | null;
  previousValue: string | null;
  newValue: string | null;
  model: string | null;
  createdAt: string;
}

export interface GroupingEntry {
  action: "split" | "merge";
  /** Titles and number of requests, before and after. */
  before: { title: string; requests: number }[];
  after: { title: string; requests: number }[];
  recomputed: boolean;
  createdAt: string;
}

export const FIELD_LABELS: Record<JournalField, string> = {
  blocking: "Blocage",
  frequency: "Fréquence",
  breadth: "Portée",
  clarity: "Clarté",
  agreement: "Accord des demandes",
  impact: "Impact",
  confidence: "Confiance",
  effort: "Effort",
  reach: "Reach",
  alignment: "Stratégie",
};

const FIT_LABELS: Record<string, string> = {
  aligned: "Stratégique",
  neutral: "Neutre",
  off: "Hors stratégie",
  unjudged: "Non évaluée",
};

/** From low to high: a correction goes up or down the scale. */
const ORDER: Partial<Record<JournalField, string[]>> = {
  blocking: ["comfort", "workaround", "blocking"],
  frequency: ["occasional", "monthly", "weekly", "daily"],
  breadth: ["individual", "team"],
  clarity: ["solution_only", "partial", "explicit"],
  agreement: ["mixed", "similar", "same"],
  impact: IMPACT_SCALE.map((s) => String(s.value)),
  confidence: CONFIDENCE_SCALE.map((s) => String(s.value)),
  effort: EFFORT_SCALE.map((s) => s.label),
  alignment: ["off", "neutral", "aligned"],
};

/** The agent did not know: "non précisé", strategy not judged. */
const NOT_GIVEN = new Set(["unknown", "unjudged"]);

export function valueLabel(field: JournalField, value: string | null): string {
  if (value === null || value === "")
    return field === "reach" ? "nombre de demandes" : "—";
  if (field === "impact")
    return IMPACT_SCALE.find((s) => String(s.value) === value)?.label ?? value;
  if (field === "confidence")
    return (
      CONFIDENCE_SCALE.find((s) => String(s.value) === value)?.label ?? value
    );
  if (field === "alignment") return FIT_LABELS[value] ?? value;
  if (field === "effort" || field === "reach") return value;
  return (SIGNAL_LABELS[field] as Record<string, string>)[value] ?? value;
}

/** up: the PO put more than the agent; down: less; filled: the agent had not said. */
export function directionOf(
  field: JournalField,
  ai: string | null,
  po: string | null,
): "up" | "down" | "filled" | null {
  if (po === null) return null;
  if (ai === null || NOT_GIVEN.has(ai)) return "filled";
  if (field === "reach") {
    const a = Number(ai);
    const b = Number(po);
    return Number.isFinite(a) && Number.isFinite(b) && a !== b
      ? b > a
        ? "up"
        : "down"
      : null;
  }
  const order = ORDER[field];
  if (!order) return null;
  const a = order.indexOf(ai);
  const b = order.indexOf(po);
  return a < 0 || b < 0 || a === b ? null : b > a ? "up" : "down";
}

export interface FieldStats {
  field: JournalField;
  /** Corrections of the agent's value still standing: one per evolution, the PO's last word. */
  edits: number;
  up: number;
  down: number;
  filled: number;
  /** The PO went back to the agent's value afterwards. */
  reverts: number;
}

export interface CorrectionsAnalysis {
  decisions: number;
  edits: number;
  evolutions: number;
  /** Answers to "à revoir": the PO kept his value, or took the agent's. */
  kept: number;
  acceptedAi: number;
  /** The agent came round to the PO's value at a later analysis. */
  autoCleared: number;
  byField: FieldStats[];
  /** The most frequent corrections: the agent said `from`, the PO put `to`. */
  transitions: {
    field: JournalField;
    from: string;
    to: string;
    count: number;
  }[];
  grouping: { splits: number; merges: number };
}

/**
 * One correction per evolution and value: the PO's last word on it (three
 * clicks on the effort are one correction), dated by that last edit. Undone
 * (back to the agent, or the agent's value taken): none.
 */
export function standingCorrections(entries: JournalEntry[]): JournalEntry[] {
  const byKey = new Map<string, JournalEntry[]>();
  for (const e of entries) {
    const key = `${e.evolutionId}|${e.field}`;
    byKey.set(key, [...(byKey.get(key) ?? []), e]);
  }
  const standing: JournalEntry[] = [];
  for (const events of byKey.values()) {
    const ordered = [...events].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    const last = ordered.at(-1)!;
    if (last.action === "revert" || last.action === "accept_ai") continue;
    const lastEdit = ordered.filter((e) => e.action === "edit").at(-1);
    if (lastEdit) standing.push(lastEdit);
  }
  return standing;
}

export function analyzeCorrections(
  entries: JournalEntry[],
  groupings: GroupingEntry[] = [],
): CorrectionsAnalysis {
  const standing = standingCorrections(entries);

  const byField = new Map<JournalField, FieldStats>();
  const stats = (field: JournalField) =>
    byField.get(field) ??
    byField
      .set(field, { field, edits: 0, up: 0, down: 0, filled: 0, reverts: 0 })
      .get(field)!;
  for (const e of entries) if (e.action === "revert") stats(e.field).reverts++;
  for (const e of standing) {
    const s = stats(e.field);
    s.edits++;
    const direction = directionOf(e.field, e.aiValue, e.newValue);
    if (direction) s[direction]++;
  }

  const transitions = new Map<
    string,
    { field: JournalField; from: string; to: string; count: number }
  >();
  for (const e of standing) {
    if (e.field === "reach") continue; // numbers: no two corrections alike
    const key = `${e.field}|${e.aiValue}|${e.newValue}`;
    const t = transitions.get(key) ?? {
      field: e.field,
      from: e.aiValue ?? "",
      to: e.newValue ?? "",
      count: 0,
    };
    t.count++;
    transitions.set(key, t);
  }

  return {
    decisions: entries.length,
    edits: standing.length,
    evolutions: new Set(standing.map((e) => e.evolutionId)).size,
    kept: entries.filter((e) => e.action === "keep").length,
    acceptedAi: entries.filter((e) => e.action === "accept_ai").length,
    autoCleared: entries.filter((e) => e.action === "auto_cleared").length,
    byField: [...byField.values()]
      .filter((s) => s.edits || s.reverts)
      .sort((a, b) => b.edits - a.edits || b.reverts - a.reverts),
    transitions: [...transitions.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    grouping: {
      splits: groupings.filter((g) => g.action === "split").length,
      merges: groupings.filter((g) => g.action === "merge").length,
    },
  };
}

/** One sentence per field: what the PO does most often. */
export function tendency(s: FieldStats): string | null {
  const parts = [
    s.up && `remonté ${s.up} fois`,
    s.down && `baissé ${s.down} fois`,
    s.filled && `précisé ${s.filled} fois là où l'agent ne savait pas`,
  ].filter(Boolean);
  if (!parts.length) return null;
  const main =
    s.up > s.down * 2 && s.up >= 2
      ? " : l'agent sous-estime"
      : s.down > s.up * 2 && s.down >= 2
        ? " : l'agent surestime"
        : "";
  return `${parts.join(", ")}${main}`;
}

/* ---------- Over time, weighted by the size of each correction ---------- */

/** The RICE indicators and the alignment: what each correction ends up changing. */
export const INDICATORS = [
  "reach",
  "impact",
  "confidence",
  "effort",
  "alignment",
] as const;
export type Indicator = (typeof INDICATORS)[number];
export const INDICATOR_LABELS: Record<Indicator, string> = {
  reach: "Reach",
  impact: "Impact",
  confidence: "Confiance",
  effort: "Effort",
  alignment: "Stratégie",
};

/** The signals (A/B test) count for the indicator they feed. */
export const INDICATOR_OF: Record<JournalField, Indicator> = {
  reach: "reach",
  impact: "impact",
  blocking: "impact",
  frequency: "impact",
  breadth: "impact",
  confidence: "confidence",
  clarity: "confidence",
  agreement: "confidence",
  effort: "effort",
  alignment: "alignment",
};

/** At most this many notches for one correction: a huge gap does not hide the rest. */
export const MAX_NOTCHES = 3;

/**
 * The size of a correction, in notches of its scale: Moyen → Fort = 1,
 * Faible → Massif = 3. A value the agent had not given = 1. Reach (a number):
 * doubled or halved = 1, ×4 = 2, ×8 or more = 3; against the number of
 * requests (no value before) = 1.
 */
export function magnitude(
  e: Pick<JournalEntry, "field" | "aiValue" | "previousValue" | "newValue">,
): number {
  if (e.newValue === null) return 0;
  if (e.field === "reach") {
    const before = Number(e.aiValue ?? e.previousValue);
    const after = Number(e.newValue);
    if (!(before > 0) || !(after > 0)) return 1;
    return Math.min(
      MAX_NOTCHES,
      Math.max(1, Math.round(Math.abs(Math.log2(after / before)))),
    );
  }
  if (e.aiValue === null || NOT_GIVEN.has(e.aiValue)) return 1;
  const order = ORDER[e.field];
  const a = order?.indexOf(e.aiValue) ?? -1;
  const b = order?.indexOf(e.newValue) ?? -1;
  if (a < 0 || b < 0) return e.aiValue === e.newValue ? 0 : 1;
  return Math.min(MAX_NOTCHES, Math.abs(a - b));
}

export interface TimelineDay {
  /** Midnight (Paris), ms. */
  day: number;
  values: Record<Indicator, number>;
  /** Corrections that day, all indicators. */
  count: number;
}

const DAY = 24 * 60 * 60 * 1000;
const parisDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** The calendar day in Paris, as UTC midnight of that date (same for server and browser). */
export const dayOf = (t: number) =>
  Date.parse(`${parisDay.format(new Date(t))}T00:00:00Z`);

/** Notches corrected per day and indicator over the last `days` days. */
export function correctionsTimeline(
  entries: JournalEntry[],
  now: number,
  days = 60,
): TimelineDay[] {
  const today = dayOf(now);
  const timeline: TimelineDay[] = Array.from({ length: days }, (_, i) => ({
    day: today - (days - 1 - i) * DAY,
    values: { reach: 0, impact: 0, confidence: 0, effort: 0, alignment: 0 },
    count: 0,
  }));
  for (const e of standingCorrections(entries)) {
    const index =
      days - 1 - Math.round((today - dayOf(Date.parse(e.createdAt))) / DAY);
    if (index < 0 || index >= days) continue;
    timeline[index]!.values[INDICATOR_OF[e.field]] += magnitude(e);
    timeline[index]!.count++;
  }
  return timeline;
}

/**
 * Each day: the sum over the `window` days ending that day. Reads as a trend
 * (are the corrections going down?) instead of daily spikes. The first days
 * only sum what is inside the period.
 */
export function rollingTimeline(
  days: TimelineDay[],
  window = 7,
): TimelineDay[] {
  return days.map((d, i) => {
    const slice = days.slice(Math.max(0, i - window + 1), i + 1);
    const values = {
      reach: 0,
      impact: 0,
      confidence: 0,
      effort: 0,
      alignment: 0,
    };
    for (const day of slice)
      for (const k of INDICATORS) values[k] += day.values[k];
    return {
      day: d.day,
      values,
      count: slice.reduce((n, day) => n + day.count, 0),
    };
  });
}
