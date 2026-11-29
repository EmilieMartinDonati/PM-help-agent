import { describe, expect, it } from "vitest";
import { defaultGoldenDataset } from "@/app/quality/_lib/golden/golden";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { startEvaluation, startReplay } from "@/app/quality/_lib/analysis/version-eval-run";
import { listAnalysisEvals } from "@/app/quality/_lib/analysis/version-eval-store";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

describe("evaluate, re-evaluate, replay (memory store)", () => {
  it("numbers the versions and keeps the answers for a replay", async () => {
    const context = { modules: mockModules, ruleSet: buildRuleSet("analysis", null, []), dataset: defaultGoldenDataset() };

    const first = await startEvaluation({ ...context, models: null, runs: 1 });
    await first.done;
    expect(first.versionNumber).toBe(1);

    // Same inputs: same version, a second measure of it.
    const again = await startEvaluation({ ...context, models: null, runs: 1 });
    await again.done;
    expect(again.versionNumber).toBe(1);

    // A team instruction changes the prompt: a new version.
    const withInstruction = buildRuleSet("analysis", null, [{ id: "r", scope: "analysis", text: "Sois bref.", author: "product_owner", enabled: true, position: 0, createdAt: "", updatedAt: "" }]);
    const second = await startEvaluation({ ...context, ruleSet: withInstruction, models: null, runs: 1 });
    await second.done;
    expect(second.versionNumber).toBe(2);

    // A replay of the first answers with the same rules is the first version again.
    const replay = await startReplay({ ...context, evalId: first.id });
    await replay.done;
    expect(replay.versionNumber).toBe(1);

    const evals = await listAnalysisEvals();
    expect(evals.map((e) => [e.versionNumber, e.mode, e.status])).toEqual([
      [1, "rules", "succeeded"],
      [1, "rules", "succeeded"],
      [2, "rules", "succeeded"],
      [1, "replay", "succeeded"],
    ]);
    expect(evals.at(-1)!.replayOf).toBe(first.id);
    expect(evals[0]!.result!.summary.impact.mean).toBe(0);
  });
});
