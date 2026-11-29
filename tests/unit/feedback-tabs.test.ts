import { describe, expect, it } from "vitest";
import { inCategory } from "@/app/issues/_lib/types";

const f = (over: Partial<{ isBug: boolean; isFeatureRequest: boolean; isCritical: boolean; analyzed: boolean }>) => ({ isBug: false, isFeatureRequest: false, isCritical: false, analyzed: false, ...over });

describe("the tabs of the Issues inbox", () => {
  it("Demandes (and those waiting for an analysis), Bugs, Bugs critiques, Autres", () => {
    expect(inCategory(f({ isFeatureRequest: true }), "requests", true)).toBe(true);
    expect(inCategory(f({ isFeatureRequest: true, analyzed: true }), "requests", true)).toBe(false);
    expect(inCategory(f({ isFeatureRequest: true, analyzed: true }), "requests")).toBe(true);
    // A critical bug is only in Bugs critiques (and in Demandes if it also asks for something).
    const critical = f({ isBug: true, isCritical: true, isFeatureRequest: true });
    expect(["requests", "bugs", "critical", "other"].filter((c) => inCategory(critical, c as never))).toEqual(["requests", "critical"]);
    expect(inCategory(f({ isBug: true }), "bugs")).toBe(true);
    expect(inCategory(f({ isBug: true }), "critical")).toBe(false);
    // Neither, or not triaged yet: Autres.
    expect(inCategory(f({}), "other")).toBe(true);
    expect(inCategory(f({ isBug: true }), "other")).toBe(false);
  });
});
