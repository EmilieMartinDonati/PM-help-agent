import { describe, expect, it } from "vitest";

/* Impact and confidence from the signals, and the combination of the per-request signals. */

describe("RICE signals", () => {
  it("impact comes from the pain on the user side", async () => {
    const { impactFromSignals } = await import("@/app/evolutions/_lib/rice-signals");
    expect(impactFromSignals({ blocking: "blocking", frequency: "daily", breadth: "team" })).toBe(3);
    expect(impactFromSignals({ blocking: "workaround", frequency: "weekly", breadth: "team" })).toBe(1);
    expect(impactFromSignals({ blocking: "comfort", frequency: "occasional", breadth: "individual" })).toBe(0.25);
    // Monthly is like weekly; a costly workaround and a business stake add a step each.
    expect(impactFromSignals({ blocking: "workaround", frequency: "monthly", breadth: "team" })).toBe(1);
    expect(impactFromSignals({ blocking: "workaround", frequency: "monthly", breadth: "team" }, { workaroundCost: "hours_weekly", businessStakes: "none" })).toBe(2);
    expect(impactFromSignals({ blocking: "comfort", frequency: "weekly", breadth: "team" }, { workaroundCost: "hours_weekly", businessStakes: "churn_risk" })).toBe(1);
    // Unknown moves nothing: blocage non précisé = Moyen, no frequency or breadth shift.
    expect(impactFromSignals({ blocking: "unknown", frequency: "unknown", breadth: "unknown" })).toBe(1);
    expect(impactFromSignals({ blocking: "blocking", frequency: "unknown", breadth: "individual" })).toBe(1);
  });

  it("confidence comes from clarity, agreement and distinct companies", async () => {
    const { clarityOf, confidenceFromSignals, countCompanies } = await import("@/app/evolutions/_lib/rice-signals");
    expect(clarityOf(["solution_only", "explicit", null])).toBe("explicit");
    expect(clarityOf(["solution_only", "partial"])).toBe("partial");
    expect(clarityOf([null, undefined])).toBe("partial");
    const known = { blocking: "workaround", frequency: "weekly", breadth: "team" } as const;
    expect(confidenceFromSignals({ ...known, clarity: "explicit", agreement: "same" }, 3)).toBe(1);
    expect(confidenceFromSignals({ ...known, clarity: "partial", agreement: "similar" }, 2)).toBe(0.8);
    expect(confidenceFromSignals({ ...known, clarity: "solution_only", agreement: "mixed" }, 5)).toBe(0.5);
    // One step down per unknown impact signal, never below 50 %.
    expect(confidenceFromSignals({ ...known, frequency: "unknown", clarity: "explicit", agreement: "same" }, 3)).toBe(0.8);
    expect(confidenceFromSignals({ blocking: "unknown", frequency: "unknown", breadth: "team", clarity: "explicit", agreement: "same" }, 3)).toBe(0.5);
    expect(confidenceFromSignals({ blocking: "unknown", frequency: "unknown", breadth: "unknown", clarity: "explicit", agreement: "same" }, 3)).toBe(0.5);
    // Two people from the same company count once; webmails fall back to the name.
    expect(countCompanies([
      { authorEmail: "a@acme.fr", authorName: "A", feedbackId: "1" },
      { authorEmail: "b@acme.fr", authorName: "B", feedbackId: "2" },
      { authorEmail: "c@gmail.com", authorName: "C", feedbackId: "3" },
      { authorEmail: null, authorName: null, feedbackId: "4" },
    ])).toBe(3);
  });

  it("combines the requests: most serious severity, highest cost, median frequency, widest audience, strongest stake", async () => {
    const { combineRequestSignals, legacySignals } = await import("@/app/evolutions/_lib/rice-signals");
    const question = { severity: "unknown", workaroundCost: "none", frequency: "unknown", audience: "unknown", businessStakes: "none" } as const;
    const manual = { severity: "costly_workaround", workaroundCost: "hours_weekly", frequency: "weekly", audience: "team", businessStakes: "none" } as const;
    const monthly = { ...question, frequency: "monthly", audience: "organization", businessStakes: "long_wait" } as const;
    // The recurring tasks: three questions and one "we redo them by hand every week".
    const combined = combineRequestSignals([question, manual, { ...manual, severity: "unknown" }, monthly, { ...question, frequency: "monthly" }]);
    // Two weekly, two monthly: on a tie, the higher one.
    expect(combined).toEqual({ severity: "costly_workaround", workaroundCost: "hours_weekly", frequency: "weekly", audience: "organization", businessStakes: "long_wait" });
    expect(legacySignals(combined)).toEqual({ blocking: "workaround", frequency: "weekly", breadth: "team" });
    expect(legacySignals({ ...combined, frequency: "monthly" }).frequency).toBe("monthly");
    expect(combineRequestSignals([question, null])).toMatchObject({ severity: "unknown", frequency: "unknown", audience: "unknown" });
    // Median of weekly, weekly, monthly: weekly.
    expect(combineRequestSignals([manual, manual, monthly]).frequency).toBe("weekly");
  });
});
