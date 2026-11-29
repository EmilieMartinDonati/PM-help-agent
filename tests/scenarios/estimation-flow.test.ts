import { describe, expect, it, vi } from "vitest";

// Memory mode, no LLM key: the triage and the grouping use keywords, "Estimer" only dates the estimate.
vi.mock("server-only", () => ({}));

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

async function receive(bodies: { email: string; body: string }[]) {
  const issues = await import("@/app/issues/_lib/store");
  const { triagePending } = await import("@/app/issues/_lib/triage");
  const tag = crypto.randomUUID();
  await issues.insertFeedbacks(
    bodies.map((b, i) => ({
      source: "email" as const, externalId: `${tag}-${i}`, authorName: null, authorEmail: b.email, subject: null, body: b.body,
      rating: null, receivedAt: new Date().toISOString(), sourceUrl: null, raw: null,
    })),
  );
  await triagePending();
}

describe("Grouping and estimation are separate", () => {
  it("grouped without RICE, estimated with 'Estimer', then +N and 'à ré-estimer' when a customer at risk writes", async () => {
    const { runEvolutionAnalysis } = await import("@/app/evolutions/_lib/analysis");
    const { estimateWaiting } = await import("@/app/evolutions/_lib/regroup");
    const { listEvolutions } = await import("@/app/evolutions/_lib/store");
    const { estimateState } = await import("@/app/evolutions/_lib/estimation");
    const darkMode = async () => (await listEvolutions()).find((e) => e.title === "Mode sombre")!;

    await receive([
      { email: "a@agence-a.fr", body: "Pourriez-vous ajouter un mode sombre ? L'écran blanc fatigue l'équipe." },
      { email: "b@studio-b.fr", body: "Un mode sombre serait vraiment apprécié." },
      { email: "e@agence-e.fr", body: "Pourriez-vous prévoir un mode sombre ? On travaille tard." },
    ]);
    await runEvolutionAnalysis("manual");
    expect(estimateState(await darkMode())).toMatchObject({ estimated: false, stale: false });

    // "Estimer" in the banner: everything not estimated yet.
    expect(await estimateWaiting()).toMatchObject({ status: "no_llm", estimated: 1 });
    expect(await darkMode()).toMatchObject({ estimatedRequests: 3 });
    expect(estimateState(await darkMode()).newSources).toHaveLength(0);

    // A new request after the estimate: +1 on 3, not enough to estimate again.
    await pause();
    await receive([{ email: "c@cabinet-c.fr", body: "Pourriez-vous proposer un mode sombre ?" }]);
    await runEvolutionAnalysis("manual");
    expect(estimateState(await darkMode())).toMatchObject({ stale: false });
    expect(estimateState(await darkMode()).newSources).toHaveLength(1);

    // A customer at risk of leaving: à ré-estimer at once.
    await receive([{ email: "d@groupe-d.fr", body: "Un mode sombre est indispensable pour nous, sinon nous allons résilier." }]);
    await runEvolutionAnalysis("manual");
    const state = estimateState(await darkMode());
    expect(state).toMatchObject({ stale: true, reason: "churn" });
    expect(state.newSources).toHaveLength(2);

    // "Estimer" again: estimated on the 5 requests, nothing new any more.
    expect(await estimateWaiting()).toMatchObject({ estimated: 1 });
    expect(await darkMode()).toMatchObject({ estimatedRequests: 5 });
    expect(estimateState(await darkMode())).toMatchObject({ stale: false, newSources: [] });
  });
});
