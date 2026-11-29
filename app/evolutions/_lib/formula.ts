/*
 * Configurable priority formula (Paramétrage → RICE).
 *
 *   score = Reach^a × Impact^b × Confiance^c × Criticité^d × Alignement^e × Churn^g ÷ Effort^f
 *
 * Weights are exponents: 0 ignores a factor, 1 is plain RICE, 0.5 softens it,
 * 2 doubles its influence. Multiplying by a constant would not change the
 * ranking, which is why the weight cannot be a simple "× 0.5".
 * Premium customers weigh inside Reach: a premium request counts N times.
 * Alignment and churn risk are levels, each turned into a coefficient set by
 * the team (×1.5 aligned, ×2 churn from a premium customer…), then raised to
 * their weight like the other factors.
 */

export type FactorKey = "reach" | "impact" | "confidence" | "criticity" | "alignment" | "churn" | "effort";
export type Alignment = "aligned" | "neutral" | "off";
/** none: no request at risk; churn: at least one; premium: at least one from a premium customer. */
export type ChurnLevel = "none" | "churn" | "premium";

export interface FormulaConfig {
  weights: Record<FactorKey, number>;
  /** How many times a request from a premium customer counts in Reach. */
  premiumMultiplier: number;
  alignmentCoefficients: Record<Alignment, number>;
  churnCoefficients: Record<ChurnLevel, number>;
}

export interface FormulaInput {
  requests: number;
  premiumRequests: number;
  impact: number;
  confidence: number;
  effort: number;
  /** Feature criticity from Configuration, 1–10. null = unknown (neutral). */
  criticity: number | null;
  /** null = not classified yet (neutral). */
  alignment: Alignment | null;
  /** Requests from a customer at risk of leaving (flagged by the triage), and those of them from a premium customer. Missing = none. */
  churnRequests?: number;
  premiumChurnRequests?: number;
}

export const WEIGHT_CHOICES = [0, 0.5, 1, 1.5, 2] as const;
export const PREMIUM_CHOICES = [1, 2, 3, 5] as const;

export const FACTORS: { key: FactorKey; label: string; hint: string; divides?: boolean }[] = [
  { key: "reach", label: "Reach", hint: "Nombre de demandes, premium pondérées" },
  { key: "impact", label: "Impact", hint: "Gain pour l'utilisateur (0,25 à 3)" },
  { key: "confidence", label: "Confiance", hint: "Certitude de l'estimation (50 à 100 %)" },
  { key: "criticity", label: "Criticité", hint: "Place de la fonctionnalité dans le produit (Configuration), ramenée autour de 1" },
  { key: "alignment", label: "Alignement", hint: "Avec les priorités du semestre (Configuration → Stratégie)" },
  { key: "churn", label: "Risque de churn", hint: "Au moins une demande d'un client qui menace de partir (repéré au tri), plus fort s'il est premium" },
  { key: "effort", label: "Effort", hint: "Semaines-personne, au dénominateur", divides: true },
];

export const CLASSIC_RICE: FormulaConfig = {
  weights: { reach: 1, impact: 1, confidence: 1, criticity: 0, alignment: 0, churn: 0, effort: 1 },
  premiumMultiplier: 1,
  alignmentCoefficients: { aligned: 1.5, neutral: 1, off: 0.7 },
  churnCoefficients: { none: 1, churn: 1.5, premium: 2 },
};

export const ALIGNMENT_LABELS: Record<Alignment, string> = { aligned: "Alignée", neutral: "Neutre", off: "Hors priorités" };
export const CHURN_LABELS: Record<ChurnLevel, string> = { none: "Aucun risque", churn: "Risque de churn", premium: "Risque de churn premium" };

export function churnLevel(input: Pick<FormulaInput, "churnRequests" | "premiumChurnRequests">): ChurnLevel {
  if ((input.premiumChurnRequests ?? 0) > 0) return "premium";
  return (input.churnRequests ?? 0) > 0 ? "churn" : "none";
}

export interface FormulaTerm {
  key: FactorKey;
  label: string;
  /** Value before the exponent. */
  base: number;
  weight: number;
  /** base^weight */
  value: number;
  detail: string;
  /** The input was missing, a neutral 1 was used. */
  neutral: boolean;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("fr-FR");

export function formulaTerms(input: FormulaInput, config: FormulaConfig): FormulaTerm[] {
  const reach = input.requests + (config.premiumMultiplier - 1) * input.premiumRequests;
  const bases: Record<FactorKey, { base: number; detail: string; neutral: boolean }> = {
    reach: {
      base: reach,
      detail: input.premiumRequests && config.premiumMultiplier > 1 ? `${input.requests} demandes dont ${input.premiumRequests} premium ×${config.premiumMultiplier}` : `${input.requests} demandes`,
      neutral: false,
    },
    impact: { base: input.impact, detail: fmt(input.impact), neutral: false },
    confidence: { base: input.confidence, detail: `${Math.round(input.confidence * 100)} %`, neutral: false },
    criticity: input.criticity === null ? { base: 1, detail: "inconnue", neutral: true } : { base: input.criticity / 5, detail: `${input.criticity}/10 → ${fmt(input.criticity / 5)}`, neutral: false },
    alignment:
      input.alignment === null
        ? { base: 1, detail: "pas encore classée", neutral: true }
        : { base: config.alignmentCoefficients[input.alignment], detail: `${ALIGNMENT_LABELS[input.alignment]} → ×${fmt(config.alignmentCoefficients[input.alignment])}`, neutral: false },
    churn: churnTerm(input, config),
    effort: { base: input.effort, detail: `${fmt(input.effort)} sem.`, neutral: false },
  };
  return FACTORS.filter((f) => config.weights[f.key] > 0).map((f) => {
    const { base, detail, neutral } = bases[f.key];
    const weight = config.weights[f.key];
    return { key: f.key, label: f.label, base, weight, value: Math.pow(Math.max(base, 0.01), weight), detail, neutral };
  });
}

function churnTerm(input: FormulaInput, config: FormulaConfig): { base: number; detail: string; neutral: boolean } {
  const level = churnLevel(input);
  const coef = config.churnCoefficients[level];
  if (level === "none") return { base: coef, detail: "aucune demande à risque", neutral: false };
  const n = level === "premium" ? (input.premiumChurnRequests ?? 0) : (input.churnRequests ?? 0);
  return { base: coef, detail: `${n} demande${n > 1 ? "s" : ""} à risque${level === "premium" ? " premium" : ""} → ×${fmt(coef)}`, neutral: false };
}

export function formulaScore(input: FormulaInput, config: FormulaConfig): number {
  let score = 1;
  for (const term of formulaTerms(input, config)) score = term.key === "effort" ? score / term.value : score * term.value;
  return Math.round(score * 10) / 10;
}

/** "Reach × Impact × Criticité^0,5 ÷ Effort" */
export function formulaLabel(config: FormulaConfig): string {
  const part = (f: (typeof FACTORS)[number]) => {
    const w = config.weights[f.key];
    const name = f.key === "reach" && config.premiumMultiplier > 1 ? `Reach(premium ×${config.premiumMultiplier})` : f.label;
    return w === 1 ? name : `${name}^${fmt(w)}`;
  };
  const top = FACTORS.filter((f) => !f.divides && config.weights[f.key] > 0).map(part);
  const bottom = FACTORS.filter((f) => f.divides && config.weights[f.key] > 0).map(part);
  return `${top.length ? top.join(" × ") : "1"}${bottom.length ? ` ÷ ${bottom.join(" × ")}` : ""}`;
}

/* ---------- Saved settings ---------- */

const clamp = (n: unknown, min: number, max: number, fallback: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback);
const nearest = (n: number, choices: readonly number[]) => choices.reduce((best, c) => (Math.abs(c - n) < Math.abs(best - n) ? c : best), choices[0]!);

/** Anything read from the database or a form, made valid. Missing = classic RICE. */
export function cleanFormula(input: unknown): FormulaConfig {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<{
    weights: Partial<Record<FactorKey, unknown>>;
    premiumMultiplier: unknown;
    alignmentCoefficients: Partial<Record<Alignment, unknown>>;
    churnCoefficients: Partial<Record<ChurnLevel, unknown>>;
  }>;
  const weights = Object.fromEntries(
    FACTORS.map((f) => [f.key, nearest(clamp(raw.weights?.[f.key], 0, 2, CLASSIC_RICE.weights[f.key]), WEIGHT_CHOICES)]),
  ) as Record<FactorKey, number>;
  // Without Reach or Effort the score stops meaning anything.
  if (weights.reach === 0) weights.reach = 1;
  if (weights.effort === 0) weights.effort = 1;
  const coef = (key: Alignment) => Math.round(clamp(raw.alignmentCoefficients?.[key], 0.1, 3, CLASSIC_RICE.alignmentCoefficients[key]) * 10) / 10;
  const churn = (key: ChurnLevel) => Math.round(clamp(raw.churnCoefficients?.[key], 0.1, 3, CLASSIC_RICE.churnCoefficients[key]) * 10) / 10;
  return {
    weights,
    premiumMultiplier: nearest(clamp(raw.premiumMultiplier, 1, 5, 1), PREMIUM_CHOICES),
    alignmentCoefficients: { aligned: coef("aligned"), neutral: coef("neutral"), off: coef("off") },
    churnCoefficients: { none: churn("none"), churn: churn("churn"), premium: churn("premium") },
  };
}

/* ---------- Applied to an evolution ---------- */

export interface ScoredFields {
  rice: { reach: number | null; impact: number; confidence: number; effort: number };
  stats: { requests: number };
  premiumRequests: number;
  criticity: number | null;
  strategicFit: Alignment | null;
  churnRequests?: number;
  premiumChurnRequests?: number;
}

export function evolutionInput(e: ScoredFields): FormulaInput {
  // A Reach set by the product owner is taken as is: premium weighting applies to counted requests only.
  const manualReach = e.rice.reach !== null;
  return {
    requests: e.rice.reach ?? e.stats.requests,
    premiumRequests: manualReach ? 0 : e.premiumRequests,
    impact: e.rice.impact,
    confidence: e.rice.confidence,
    effort: e.rice.effort,
    criticity: e.criticity,
    alignment: e.strategicFit,
    churnRequests: e.churnRequests ?? 0,
    premiumChurnRequests: e.premiumChurnRequests ?? 0,
  };
}

export function priorityScore(e: ScoredFields, config: FormulaConfig): number {
  return formulaScore(evolutionInput(e), config);
}
