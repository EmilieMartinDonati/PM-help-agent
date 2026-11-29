import { describe, expect, it } from "vitest";
import { FEEDBACK_CATEGORIES, inCategory } from "@/app/issues/_lib/types";

type Flags = { isBug: boolean; isFeatureRequest: boolean; isUsageQuestion: boolean; isOpinion: boolean; isCritical: boolean; analyzed: boolean };
const f = (over: Partial<Flags>): Flags => ({ isBug: false, isFeatureRequest: false, isUsageQuestion: false, isOpinion: false, isCritical: false, analyzed: false, ...over });
const tabsOf = (flags: Flags) => FEEDBACK_CATEGORIES.filter((c) => inCategory(flags, c));

describe("the tabs of the Issues inbox", () => {
  it("Demandes (and those waiting for an analysis), Bugs, Bugs critiques, Autres", () => {
    expect(inCategory(f({ isFeatureRequest: true }), "requests", true)).toBe(true);
    expect(inCategory(f({ isFeatureRequest: true, analyzed: true }), "requests", true)).toBe(false);
    expect(inCategory(f({ isFeatureRequest: true, analyzed: true }), "requests")).toBe(true);
    // A critical bug is only in Bugs critiques (and in Demandes if it also asks for something).
    expect(tabsOf(f({ isBug: true, isCritical: true, isFeatureRequest: true }))).toEqual(["requests", "critical"]);
    expect(inCategory(f({ isBug: true }), "bugs")).toBe(true);
    expect(inCategory(f({ isBug: true }), "critical")).toBe(false);
    // None of the natures, or not triaged yet: Autres.
    expect(tabsOf(f({}))).toEqual(["other"]);
    expect(inCategory(f({ isBug: true }), "other")).toBe(false);
  });

  it("the natures add up: usage questions and opinions have their own tabs", () => {
    expect(FEEDBACK_CATEGORIES).toEqual(["requests", "bugs", "critical", "usage", "opinions", "other"]);
    expect(tabsOf(f({ isUsageQuestion: true }))).toEqual(["usage"]);
    expect(tabsOf(f({ isOpinion: true, isFeatureRequest: true }))).toEqual(["requests", "opinions"]);
    expect(tabsOf(f({ isOpinion: true, isBug: true }))).toEqual(["bugs", "opinions"]);
  });
});
