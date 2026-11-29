import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SlackMessage } from "@/lib/slack";

// The stores are server-only; without Supabase keys they run in memory, without LLM key the triage and grouping use keywords.
vi.mock("server-only", () => ({}));
const sent: SlackMessage[] = [];
vi.mock("@/lib/slack", () => ({
  isSlackConfigured: () => true,
  postToSlack: async (message: SlackMessage) => (sent.push(message), { ok: true }),
}));

const MINUTE = 60 * 1000;

async function receive(reports: { name: string; email: string; body: string }[]) {
  const issues = await import("@/app/issues/_lib/store");
  const { triagePending } = await import("@/app/issues/_lib/triage");
  const tag = crypto.randomUUID();
  await issues.insertFeedbacks(
    reports.map((r, i) => ({
      source: "email" as const, externalId: `${tag}-${i}`, authorName: r.name, authorEmail: r.email, subject: null, body: r.body,
      rating: null, receivedAt: new Date().toISOString(), sourceUrl: null, raw: null,
    })),
  );
  await triagePending();
  return issues.memoryFeedbacks().filter((f) => f.externalId.startsWith(tag));
}

async function alert() {
  const { notifyCriticalBugs } = await import("@/app/issues/_lib/bug-alerts");
  const { getModules } = await import("@/app/configuration/_lib/repository");
  const { getRuleSet } = await import("@/app/agent/_lib/store");
  return notifyCriticalBugs((await getModules()).modules, (await getRuleSet("triage")).settings!);
}

const outage = "Page blanche à l'ouverture de notre projet, impossible de travailler, toute l'équipe est bloquée.";

describe("Bug topics: 5 minutes to gather the reports, then one #dev alert per bug", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("waits, groups the same outage reported twice, sends one alert, then groups later reports with it", async () => {
    const { groupPendingBugs } = await import("@/app/topics/_lib/grouping");
    const { listTopics } = await import("@/app/topics/_lib/store");

    const first = await receive([
      { name: "Julien M.", email: "julien@agence-a.fr", body: outage },
      { name: "Aurélie S.", email: "aurelie@studio-b.fr", body: `Même chose ici : ${outage}` },
    ]);
    expect(first.every((f) => f.isCritical)).toBe(true);
    // The triage ran the bug pass already: too early, nothing grouped, nothing sent.
    expect(await listTopics("bug")).toHaveLength(0);
    expect(sent).toHaveLength(0);

    expect((await groupPendingBugs({ now: Date.now() + 2 * MINUTE })).waiting).toBe(2);
    const stats = await groupPendingBugs({ now: Date.now() + 6 * MINUTE });
    expect(stats).toMatchObject({ grouped: 2, created: 1 });

    expect((await alert()).sent).toBe(1);
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0]!.blocks)).toContain("2 signalements · 2 clients");
    expect(sent[0]!.text).toContain("Bug critique · Projets");
    const [topic] = await listTopics("bug");
    expect(topic).toMatchObject({ critical: true, companies: 2 });
    expect(topic!.alertedAt).not.toBeNull();
    const alerted = first.filter((f) => f.alertedAt);
    expect(alerted).toHaveLength(1);
    expect(first.find((f) => !f.alertedAt)!.alertGroupedWith).toBe(alerted[0]!.id);

    // A third report of the same outage: same topic, no new alert.
    const later = await receive([{ name: "Lucie B.", email: "lucie@startup-c.io", body: outage }]);
    await groupPendingBugs({ force: true });
    expect(await alert()).toMatchObject({ sent: 0, grouped: 1 });
    // Still the first alert only.
    expect(sent).toHaveLength(1);
    expect(later[0]!.alertGroupedWith).toBe(alerted[0]!.id);
    expect((await listTopics("bug"))[0]!.stats.requests).toBe(3);
  });

  it("usage questions and opinions wait for the cron or the button, then become topics", async () => {
    const { groupAllNatures } = await import("@/app/topics/_lib/grouping");
    const { listTopics, countWaiting } = await import("@/app/topics/_lib/store");
    await receive([
      { name: "Sarah B.", email: "sarah@ecom.fr", body: "Bonjour, comment inviter un client externe sur un seul projet ?" },
      { name: "Paul D.", email: "paul@btp.fr", body: "Comment inviter un client externe sur un projet sans qu'il voie le reste ?" },
      { name: "Laura G.", email: "laura@asso.org", body: "Le support m'a répondu en 20 minutes, bravo à l'équipe." },
    ]);
    expect((await countWaiting()).usage).toBe(2);
    await groupAllNatures();
    const usage = await listTopics("usage");
    expect(usage).toHaveLength(1);
    expect(usage[0]!.stats.requests).toBe(2);
    expect((await listTopics("opinion")).map((t) => [t.title, t.tones.positive])).toEqual([["Qualité du support", 1]]);
    expect(await countWaiting()).toMatchObject({ usage: 0, opinion: 0 });
  });
});
