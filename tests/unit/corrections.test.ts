import { describe, expect, it } from "vitest";
import { applyAlignment, applyAnalysis, applyPoEdit, inForce, parseOverrides, resolveReview, riceInForce, type CorrectionState } from "@/app/evolutions/_lib/corrections";
import { confidenceFromSignals, impactFromSignals } from "@/app/evolutions/_lib/rice-signals";
import type { RiceSignals } from "@/app/evolutions/_lib/rice-signals";

const ai: RiceSignals = { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" };
const start: CorrectionState = { aiSignals: ai, aiEffortSize: "M", overrides: {}, toReview: [] };

describe("PO corrections", () => {
  it("keeps the AI value apart and puts the PO's in force", () => {
    const { state, event } = applyPoEdit(start, "blocking", "blocking");
    expect(event).toMatchObject({ field: "blocking", action: "edit", aiValue: "comfort", previousValue: "comfort", newValue: "blocking" });
    expect(state.aiSignals.blocking).toBe("comfort");
    expect(inForce(state).signals.blocking).toBe("blocking");
    expect(state.overrides.blocking).toEqual({ value: "blocking", aiValue: "comfort" });
  });

  it("goes back to the AI on null or on the AI's own value, and ignores no-ops", () => {
    const edited = applyPoEdit(start, "effort", "XL").state;
    expect(inForce(edited).effortSize).toBe("XL");
    const back = applyPoEdit(edited, "effort", null);
    expect(back.event).toMatchObject({ action: "revert", previousValue: "XL", newValue: "M" });
    expect(back.state.overrides).toEqual({});
    expect(applyPoEdit(edited, "effort", "M").event?.action).toBe("revert");
    expect(applyPoEdit(start, "effort", null).event).toBeNull();
    expect(applyPoEdit(start, "blocking", "not-a-value").event).toBeNull();
  });

  describe("a new analysis", () => {
    const corrected = applyPoEdit(start, "frequency", "daily").state;

    it("keeps the correction when the AI says the same as before", () => {
      const { state, events } = applyAnalysis(corrected, { signals: ai, effortSize: "M" });
      expect(inForce(state).signals.frequency).toBe("daily");
      expect(state.toReview).toEqual([]);
      expect(events).toEqual([]);
    });

    it("clears the correction when the AI now agrees with the PO", () => {
      const { state, events } = applyAnalysis(corrected, { signals: { ...ai, frequency: "daily" }, effortSize: "M" });
      expect(state.overrides).toEqual({});
      expect(events).toEqual([expect.objectContaining({ field: "frequency", action: "auto_cleared", newValue: "daily" })]);
    });

    it("flags it 'à revoir' when the AI changes its mind, and keeps the PO value in force", () => {
      const { state } = applyAnalysis(corrected, { signals: { ...ai, frequency: "occasional" }, effortSize: "M" });
      expect(state.toReview).toEqual(["frequency"]);
      expect(inForce(state).signals.frequency).toBe("daily");
      expect(state.aiSignals.frequency).toBe("occasional");
      // Back to its first opinion: no longer to review.
      expect(applyAnalysis(state, { signals: ai, effortSize: "M" }).state.toReview).toEqual([]);
    });

    it("flags a correction whose AI value is unknown (older data) as soon as the AI disagrees", () => {
      const old: CorrectionState = { ...start, overrides: { effort: { value: "L", aiValue: null } } };
      expect(applyAnalysis(old, { signals: ai, effortSize: "M" }).state.toReview).toEqual(["effort"]);
    });
  });

  it("answers 'à revoir': keep (until the AI changes again) or take the AI's", () => {
    const flagged = applyAnalysis(applyPoEdit(start, "frequency", "daily").state, { signals: { ...ai, frequency: "occasional" }, effortSize: "M" }).state;

    const kept = resolveReview(flagged, "frequency", "keep");
    expect(kept.event).toMatchObject({ action: "keep", aiValue: "occasional", newValue: "daily" });
    expect(kept.state.toReview).toEqual([]);
    expect(kept.state.overrides.frequency).toEqual({ value: "daily", aiValue: "occasional" });
    expect(applyAnalysis(kept.state, { signals: { ...ai, frequency: "occasional" }, effortSize: "M" }).state.toReview).toEqual([]);

    const taken = resolveReview(flagged, "frequency", "accept_ai");
    expect(taken.event).toMatchObject({ action: "accept_ai", previousValue: "daily", newValue: "occasional" });
    expect(inForce(taken.state).signals.frequency).toBe("occasional");
    expect(taken.state.overrides).toEqual({});
  });

  it("corrects impact and confidence directly: they win over the signals, and follow the same rule", () => {
    const aiImpact = String(impactFromSignals(ai));
    const edited = applyPoEdit({ ...start, companies: 2 }, "impact", "3");
    expect(edited.event).toMatchObject({ field: "impact", action: "edit", aiValue: aiImpact, newValue: "3" });
    expect(riceInForce(edited.state, 2).impact).toBe(3);
    // A corrected signal (A/B test) changes the computed impact, not a direct one.
    const both = applyPoEdit(edited.state, "blocking", "blocking").state;
    expect(riceInForce(both, 2).impact).toBe(3);
    expect(riceInForce(applyPoEdit(both, "impact", null).state, 2).impact).toBe(impactFromSignals({ ...ai, blocking: "blocking" }));
    // The AI's impact changes with new requests → "à revoir".
    expect(applyAnalysis(edited.state, { signals: ai, effortSize: "M", companies: 2 }).state.toReview).toEqual([]);
    expect(applyAnalysis(edited.state, { signals: { ...ai, blocking: "workaround", frequency: "daily" }, effortSize: "M", companies: 2 }).state.toReview).toEqual(["impact"]);
    // Confidence: the AI's value depends on the companies.
    const conf = applyPoEdit({ ...start, companies: 3 }, "confidence", "0.5");
    expect(conf.event?.aiValue).toBe(String(confidenceFromSignals(ai, 3)));
    expect(riceInForce(conf.state, 3).confidence).toBe(0.5);
    expect(applyPoEdit(start, "impact", "7").event).toBeNull();
  });

  it("corrects the alignment with the strategy: same rule, judged again on a new strategy", () => {
    const judged: CorrectionState = { ...start, aiAlignment: "neutral" };
    const edited = applyPoEdit(judged, "alignment", "aligned");
    expect(edited.event).toMatchObject({ field: "alignment", action: "edit", aiValue: "neutral", newValue: "aligned" });
    expect(inForce(edited.state).alignment).toBe("aligned");
    // A new analysis does not touch the alignment.
    expect(applyAnalysis(edited.state, { signals: ai, effortSize: "M" }).state.overrides.alignment).toEqual({ value: "aligned", aiValue: "neutral" });
    // New strategy, same agent judgment: kept. Another one: "à revoir". The PO's one: cleared.
    expect(applyAlignment(edited.state, "neutral").state.toReview).toEqual([]);
    expect(applyAlignment(edited.state, "off").state.toReview).toEqual(["alignment"]);
    const agreed = applyAlignment(edited.state, "aligned");
    expect(agreed.state.overrides).toEqual({});
    expect(agreed.events).toMatchObject([{ field: "alignment", action: "auto_cleared" }]);
    // Corrected before any strategy: the first judgment that differs is to review.
    const early = applyPoEdit(start, "alignment", "off");
    expect(early.event).toMatchObject({ aiValue: "unjudged", newValue: "off" });
    expect(applyAlignment(early.state, "aligned").state.toReview).toEqual(["alignment"]);
  });

  it("reads only valid stored overrides", () => {
    expect(parseOverrides({ blocking: { value: "blocking", aiValue: "comfort" }, effort: { value: "XXL" }, nope: { value: "x" } })).toEqual({ blocking: { value: "blocking", aiValue: "comfort" } });
    expect(parseOverrides({ alignment: { value: "aligned", aiValue: "off" }, effort: { value: "S", aiValue: "M" } })).toEqual({ alignment: { value: "aligned", aiValue: "off" }, effort: { value: "S", aiValue: "M" } });
    expect(parseOverrides(null)).toEqual({});
  });
});
