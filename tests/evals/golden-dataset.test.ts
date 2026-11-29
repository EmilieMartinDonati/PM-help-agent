import { describe, expect, it } from "vitest";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { defaultGoldenDataset, needKey } from "@/app/quality/_lib/golden/golden";
import { datasetFromRows, feedbackToRow, needToRow } from "@/app/quality/_lib/golden/golden-rows";
import { evaluateRice } from "@/app/quality/_lib/analysis/rice-eval";
import { evaluateTriage } from "@/app/quality/_lib/triage/triage-eval";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

describe("golden dataset", () => {
  it("goes through database rows unchanged", () => {
    const d = defaultGoldenDataset();
    const back = datasetFromRows(
      d.needs.map((n) => ({ ...needToRow(n), updated_at: "" })),
      d.feedbacks.map((f) => ({ ...feedbackToRow(f), updated_at: "" })),
    );
    expect(back).toEqual({ ...d, filled: [] });
    // Saved before the expected values existed: computed once with the current rules, and reported to be saved.
    const old = datasetFromRows(d.needs.map((n) => ({ ...needToRow(n), expected_impact: null, expected_confidence: null, updated_at: "" })), d.feedbacks.map((f) => ({ ...feedbackToRow(f), updated_at: "" })));
    expect(old.filled).toHaveLength(d.needs.length);
    expect(old.needs.find((n) => n.key === "recurring-tasks")).toMatchObject({ expectedImpact: 2, expectedConfidence: 1 });
  });

  it("makes keys from labels", () => {
    expect(needKey("Tâches récurrentes (hebdo)")).toBe("taches-recurrentes-hebdo");
  });

  it("evaluations follow an edited dataset", async () => {
    const d = defaultGoldenDataset();
    d.feedbacks = d.feedbacks.slice(0, 10);
    const triage = await evaluateTriage(mockModules, buildRuleSet("triage", { criticalThreshold: 8, alwaysCriticalModuleIds: [], blockingKeywords: [] }, []), null, d);
    expect(triage.total).toBe(10);
    d.needs = d.needs.filter((n) => n.key === "mobile-app");
    const rice = await evaluateRice(mockModules, buildRuleSet("analysis", null, []), null, 1, undefined, d);
    expect(rice.topics.map((t) => t.topic)).toEqual(["mobile-app"]);
  });
});
